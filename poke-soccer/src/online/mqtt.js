// 메시지 서버(MQTT) 접속
import { rnd } from './link.js';

export const E = new TextEncoder(),
  DE = new TextDecoder(),
  now = () => performance.now(),
  str = (s) => {
    const b = E.encode(s);
    return [b.length >> 8, b.length & 255, ...b];
  };

const pk = (h, head, body) => {
  const b = body || new Uint8Array(0);
  let n = head.length + b.length;
  const v = [];
  do {
    let d = n & 127;
    n >>= 7;
    if (n) d |= 128;
    v.push(d);
  } while (n);
  const o = new Uint8Array(1 + v.length + head.length + b.length);
  o[0] = h;
  o.set(v, 1);
  o.set(head, 1 + v.length);
  o.set(b, 1 + v.length + head.length);
  return o;
};

// MQTT 3.1.1에서 꼭 필요한 만큼만. 끊기면 스스로 다시 붙는다
export class Hub {
  constructor(url, sub, msg, gap) {
    this.gap = gap;
    this.tok = 4;
    this.tt = 0;
    this.url = url;
    this.sub = sub;
    this.msg = msg;
    this.up = false;
    this.n = 0;
    this.open();
  }
  open() {
    let w;
    this.buf = new Uint8Array(0);
    try {
      w = this.w = new WebSocket(this.url, 'mqtt');
    } catch {
      return this.again();
    }
    w.binaryType = 'arraybuffer';
    const lim = setTimeout(() => {
      if (!this.up) w.close();
    }, 9000);
    w.onopen = () => w.send(pk(0x10, [...str('MQTT'), 4, 2, 0, 60, ...str('es' + rnd(12))]));
    w.onclose = () => {
      clearTimeout(lim);
      clearInterval(this.k);
      this.up = false;
      this.again();
    };
    w.onerror = () => {};
    w.onmessage = (e) => {
      const d = new Uint8Array(e.data),
        b = new Uint8Array(this.buf.length + d.length);
      b.set(this.buf);
      b.set(d, this.buf.length);
      let p = 0;
      for (;;) {
        let n = 0,
          m = 1,
          i = p + 1,
          ok = false;
        while (i < b.length && i < p + 5) {
          const v = b[i++];
          n += (v & 127) * m;
          m *= 128;
          if (!(v & 128)) {
            ok = true;
            break;
          }
        }
        if (!ok || i + n > b.length) break;
        this.got(b[p], b.subarray(i, i + n));
        p = i + n;
      }
      this.buf = b.slice(p);
    };
  }
  got(h, b) {
    const k = h >> 4;
    if (k === 2) {
      if (b[1] === 0) this.w.send(pk(0x82, [0, 1, ...str(this.sub), 0]));
    } else if (k === 9) {
      this.up = true;
      this.n = 0;
      this.k = setInterval(() => this.w.readyState === 1 && this.w.send(new Uint8Array([0xc0, 0])), 25000);
    } else if (k === 3) {
      const t = b[0] * 256 + b[1];
      this.msg(b.slice(2 + t));
    }
  }
  again() {
    if (!this.dead) this.r = setTimeout(() => this.open(), Math.min(8000, 500 * 2 ** this.n++));
  }
  // 보낼 수 있는 몫(tok)이 있을 때만 보낸다. need: 남겨 둘 몫
  may(need) {
    const t = now();
    this.tok = Math.min(4, this.tok + (t - this.tt) / this.gap);
    this.tt = t;
    return this.up && this.w.readyState === 1 && this.tok >= 1 + need;
  }
  pub(t, b) {
    this.tok -= 1;
    this.w.send(pk(0x30, str(t), b));
  }
  close() {
    this.dead = true;
    clearTimeout(this.r);
    clearInterval(this.k);
    try {
      this.w.close();
    } catch {}
  }
}
