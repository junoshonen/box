// 친구와 연결: 서버로 먼저 잇고 직접 연결로 갈아타기
import { clock } from './clock.js';
import { DE, E, Hub, now } from './mqtt.js';
// 친구 매치 연결. 공개 메시지 서버(MQTT)로 먼저 확실히 잇고, 뒤에서 두 컴퓨터를 직접(WebRTC) 이어 더 빠른 길로 갈아탄다.
// 직접 이은 길이 끊기면 서버 쪽 길로 돌아가므로 경기가 끝나지 않는다. 내용은 방 코드로 만든 열쇠로 잠근다.
// 경기는 양쪽이 똑같이 계산하고 누른 키만 주고받는다(Lock). 어긋나면 방장의 상태로 다시 맞춘다.
export const VER = SIMV,
  TICK = 1000 / 60;

const qs = new URLSearchParams(location.search); // 첫 서버는 빠르지만 한 사람이 1초에 10개까지만 보낼 수 있다. 그 안에서 묶어 보낸다. 둘째는 느리지만 자주 보낼 수 있다
export const HUBS = qs.get('mq') ? qs.get('mq').split(',') : ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const GAP = [112, 45],
  ONLY = qs.get('relay') === '1',
  ICE = { iceServers: qs.get('mq') ? [] : [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };

export const AB = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789',
  rnd = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((v) => AB[v % AB.length]).join('');

const newCode = () => rnd(6);

export const cleanCode = (s) =>
  String(s || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);

const sha = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', E.encode(s))),
  hex = (b) => [...b].map((v) => v.toString(16).padStart(2, '0')).join('');

export class Link {
  // on: state(s) s = open 기다림 | on 연결됨 | none 방 없음 | full 꽉 참 | fail 연결 실패 | bye 상대가 나감 ; msg(m) ; fast(m) ; way(직접 연결인지)
  constructor(on) {
    this.on = on;
    this.dead = false;
    this.live = false;
    this.role = '';
    this.id = rnd(8);
    this.op = '';
    this.sm = [];
    this.rtt = 0;
    this.hubs = [];
    this.t0 = now();
    this.fresh();
  }
  fresh() {
    this.out = [];
    this.seq = 0;
    this.want = 0;
    this.box = new Map();
    this.sm = [];
    this.rtt = 0;
  }
  say(s) {
    if (!this.dead) this.on.state(s);
  }
  host(code = newCode()) {
    this.role = 'host';
    this.start(code);
  }
  join(code) {
    this.role = 'guest';
    this.start(code);
  }
  async start(code) {
    this.code = code;
    const h = hex((await sha('ps-room-' + VER + code)).slice(0, 12));
    this.key = await crypto.subtle.importKey('raw', await sha('ps-key-' + VER + code), 'AES-GCM', false, ['encrypt', 'decrypt']);
    if (this.dead) return;
    const H = this.role === 'host',
      a = 'ps' + VER + '/' + h;
    this.to = a + (H ? '/g' : '/h');
    HUBS.forEach((u, i) => this.hubs.push(new Hub(u, a + (H ? '/h' : '/g'), (b) => this.open(b), GAP[i])));
    this.last = now();
    this.tm = clock(150, () => this.beat());
  }
  get way() {
    return !!(this.dc && this.dc.readyState === 'open');
  }
  async relay(m, all) {
    const k = m[0] === 'i' ? 1 : 0,
      to = this.hubs.filter((h) => h.may(k));
    if (!to.length) return;
    const iv = crypto.getRandomValues(new Uint8Array(12)),
      c = new Uint8Array(
        await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, E.encode(JSON.stringify([this.id, this.op, m]))),
      ),
      b = new Uint8Array(12 + c.length);
    b.set(iv);
    b.set(c, 12);
    for (const h of to) if (h.w.readyState === 1) h.pub(this.to, b);
  }
  raw(m, all) {
    if (this.way) {
      try {
        this.dc.send(JSON.stringify(m));
        return;
      } catch {}
    }
    this.relay(m, all);
  }
  fast(m) {
    if (this.live) this.raw(m);
  }
  send(m) {
    if (!this.live) return;
    const q = { s: this.seq++, m, t: now() };
    this.out.push(q);
    this.raw(['r', q.s, m], true);
  }
  async open(b) {
    let q;
    try {
      q = JSON.parse(DE.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, this.key, b.slice(12))));
    } catch {
      return;
    }
    if (this.dead || !Array.isArray(q)) return;
    const [from, to, m] = q;
    if (typeof from !== 'string' || !Array.isArray(m)) return;
    if (m[0] === 'hi') {
      if (this.role !== 'host') return;
      if (this.op && this.op !== from) {
        const q = now() - this.heard;
        if (q < 1500) return this.relay(['full', from], true);
        if (q < 5000) return;
        this.gone();
      }
      if (!this.live) {
        this.op = from;
        this.meet();
      }
      this.relay(['ok', from], true);
      return;
    }
    if (this.role === 'guest' && !this.live) {
      if (m[1] !== this.id) return;
      if (m[0] === 'ok') {
        this.op = from;
        this.meet();
        this.dial();
      } else if (m[0] === 'full' || m[0] === 'ver') {
        const s = m[0];
        this.stop();
        this.on.state(s);
      }
      return;
    }
    if (from === this.op && to === this.id) this.take(m);
  }
  meet() {
    this.fresh();
    this.live = true;
    this.heard = now();
    this.say('on');
  }
  take(m) {
    if (this.dead || !this.live) return;
    this.heard = now();
    const k = m[0];
    if (k === 'p') this.raw(['q', m[1], this.want]);
    else if (k === 'q') {
      const r = this.heard - m[1];
      if (r >= 0 && r < 8000 && m[1] !== this.lq) {
        this.lq = m[1];
        this.sm.push(r);
        if (this.sm.length > 16) this.sm.shift();
        this.rtt = this.rtt ? this.rtt * 0.8 + r * 0.2 : r;
      }
      this.acked(m[2]);
    } else if (k === 'r') {
      const s = m[1];
      if (Number.isInteger(s) && s >= this.want && s < this.want + 400) this.box.set(s, m[2]);
      while (this.live && this.box.has(this.want)) {
        const v = this.box.get(this.want);
        this.box.delete(this.want++);
        this.inner(v);
      }
      if (this.live) this.raw(['a', this.want]);
    } else if (k === 'a') this.acked(m[1]);
    else if (k === 'bye') this.gone();
    else this.on.fast(m);
  }
  acked(n) {
    if (Number.isInteger(n)) while (this.out.length && this.out[0].s < n) this.out.shift();
  }
  inner(m) {
    if (!Array.isArray(m)) return;
    if (m[0] === 'rtc') this.rtc(m[1], m[2]).catch(() => {});
    else this.on.msg(m);
  }
  beat() {
    const t = now(),
      gap = t - this.last;
    this.last = t;
    if (gap > 1500 && this.heard) this.heard += gap;
    const up = this.hubs.some((h) => h.up);
    if (this.role === 'host') {
      if (up && !this.said) {
        this.said = true;
        if (!this.live) this.say('open');
      } else if (!up && !this.said && t - this.t0 > 20000) {
        this.stop();
        return this.on.state('fail');
      }
    }
    if (!this.live) {
      if (this.role === 'guest') {
        if (!up && t - this.t0 > 20000) {
          this.stop();
          return this.on.state('fail');
        }
        if (up) {
          this.h0 = this.h0 || t;
          if (!this.hi || t - this.hi > 600) {
            this.hi = t;
            this.relay(['hi', VER], true);
          }
          if (t - this.h0 > 9000) {
            this.stop();
            return this.on.state('none');
          }
        }
      }
      return;
    }
    if (t - this.heard > 30000) return this.gone();
    const W = this.way;
    if (W !== this.was) {
      this.was = W;
      this.sm = [];
      this.rtt = 0;
      this.on.way && this.on.way(W);
    }
    // 직접 이은 길이 조용하면 서버 쪽으로 돌아간다
    if (W && t - this.heard > 2500) this.cut();
    if (!this.pg || t - this.pg > (W ? 250 : 900)) {
      this.pg = t;
      this.raw(['p', t]);
    }
    const re = Math.max(W ? 200 : 700, this.rtt * 1.6);
    for (const q of this.out.slice(0, 30))
      if (t - q.t > re) {
        q.t = t;
        this.raw(['r', q.s, q.m], true);
      }
    if (this.role === 'guest' && !W && !ONLY && this.tries < 6 && t - this.dt > 9000) this.dial();
  }
  cut() {
    const p = this.pc;
    this.pc = this.dc = null;
    if (p)
      try {
        p.close();
      } catch {}
  }
  mk() {
    this.cut();
    const p = (this.pc = new RTCPeerConnection(ICE)),
      d = p.createDataChannel('g', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
    this.ice = [];
    d.onopen = () => {
      if (this.pc === p) {
        this.dc = d;
        this.heard = now();
      }
    };
    d.onclose = () => {
      if (this.pc === p) this.cut();
    };
    d.onmessage = (e) => {
      if (this.pc !== p) return;
      let m;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      if (Array.isArray(m)) this.take(m);
    };
    p.onconnectionstatechange = () => {
      if (p.connectionState === 'failed' && this.pc === p) this.cut();
    };
    p.onicecandidate = (e) => {
      if (e.candidate && this.pc === p) this.send(['rtc', 'c', e.candidate.toJSON()]);
    };
    return p;
  }
  async dial() {
    if (ONLY || !window.RTCPeerConnection) return;
    this.tries = (this.tries || 0) + 1;
    this.dt = now();
    const p = this.mk();
    await p.setLocalDescription(await p.createOffer());
    if (this.pc === p) this.send(['rtc', 'o', p.localDescription.sdp]);
  }
  async rtc(k, v) {
    if (ONLY) return;
    let p = this.pc;
    if (k === 'o' && this.role === 'host') {
      p = this.mk();
      await p.setRemoteDescription({ type: 'offer', sdp: v });
      await p.setLocalDescription(await p.createAnswer());
      if (this.pc === p) this.send(['rtc', 's', p.localDescription.sdp]);
    } else if (k === 's' && p && this.role === 'guest') await p.setRemoteDescription({ type: 'answer', sdp: v });
    else if (k === 'c' && p) {
      if (p.remoteDescription) await p.addIceCandidate(v).catch(() => {});
      else this.ice.push(v);
      return;
    } else return;
    const q = this.ice;
    this.ice = [];
    for (const c of q) await p.addIceCandidate(c).catch(() => {});
  }
  gone() {
    if (!this.live) return;
    this.live = false;
    this.cut();
    this.op = '';
    this.fresh();
    this.say('bye');
    if (this.role === 'guest') this.stop();
  }
  stop() {
    this.dead = true;
    this.tm && this.tm();
    this.cut();
    for (const h of this.hubs) h.close();
  }
  close() {
    if (this.dead) return;
    if (this.live) {
      this.raw(['bye']);
      this.relay(['bye'], true);
    }
    this.dead = true;
    this.tm && this.tm();
    setTimeout(() => this.stop(), 400);
  }
}
