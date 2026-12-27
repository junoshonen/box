// 랭크 상대 찾기: 찾는 사람끼리 같은 곳에 계속 알리고, 서로를 고르면 둘만의 방 코드를 만든다
import { clock } from './clock.js';
import { HUBS, VER, rnd } from './link.js';
import { DE, E, Hub, now } from './mqtt.js';

const SAY = 700, // 알리는 간격
  FRESH = 3200; // 이보다 오래 소식이 없으면 떠난 사람

// found(code, host): 둘이 만났다. host면 방을 만들고, 아니면 들어간다. fail(): 서버에 붙지 못했다
export function seek(found, fail) {
  const id = rnd(8),
    seen = new Map(), // 상대 id -> { at, want }
    topic = 'ps' + VER + '/find',
    t0 = now();
  let done = false,
    want = '',
    since = 0;
  const hear = (b) => {
    let q;
    try {
      q = JSON.parse(DE.decode(b));
    } catch {
      return;
    }
    if (done || !Array.isArray(q) || q[0] === id || !q.slice(0, 2).every((v) => typeof v === 'string' && v.length < 9)) return;
    if (seen.size < 200 || seen.has(q[0])) seen.set(q[0], { at: now(), want: q[1] });
    look();
  };
  const hubs = HUBS.map((u) => new Hub(u, topic, hear, 200));
  const say = () => {
    const b = E.encode(JSON.stringify([id, want]));
    for (const h of hubs) if (h.may(0)) h.pub(topic, b);
  };
  function look() {
    if (done) return;
    const t = now();
    for (const [k, v] of seen) if (t - v.at > FRESH) seen.delete(k);
    const w = seen.get(want);
    // 고른 사람이 떠났거나 다른 사람을 골라 놓고 오래 안 바꾸면 다시 고른다
    if (!w || ((w.want && w.want !== id && Math.random() < 0.5) || t - since > 5000)) {
      const mine = [...seen].filter(([, v]) => v.want === id).map(([k]) => k),
        free = [...seen].filter(([, v]) => !v.want).map(([k]) => k),
        q = (mine.length ? mine : free).sort();
      const next = q.length ? q[(Math.random() * Math.min(q.length, 3)) | 0] : '';
      if (next !== want) {
        want = next;
        since = t;
        say();
      } else since = t;
    }
    if (want && seen.get(want) && seen.get(want).want === id) {
      done = true;
      say();
      setTimeout(say, 250);
      setTimeout(say, 600);
      setTimeout(stop, 900);
      const host = id < want;
      found((host ? id + want : want + id).slice(0, 16), host);
    }
  }
  const tick = clock(SAY, () => {
    if (done) return;
    if (!hubs.some((h) => h.up) && now() - t0 > 20000) {
      stop();
      fail();
      return;
    }
    look();
    say();
  });
  function stop() {
    done = true;
    tick();
    for (const h of hubs) h.close();
  }
  return { stop };
}
