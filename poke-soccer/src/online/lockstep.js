// 입력 주고받기와 두 컴퓨터 맞추기
import { TICK } from './link.js';

// 입력 한 칸: [mx*100, mz*100, 단추 비트, ...누른 동작]
const N0 = [0, 0, 0],
  i100 = (v) => Math.max(-100, Math.min(100, Math.round(v * 100) || 0));

export const pack = (r) => [
  i100(r.mx),
  i100(r.mz),
  (r.spr ? 1 : 0) |
    (r.prs ? 2 : 0) |
    (r.gk ? 4 : 0) |
    (r.chg ? 8 : 0) |
    (r.sh ? 16 : 0) |
    (((r.fo | 0) & 3) << 5) |
    (r.shd ? 128 : 0),
  ...r.acts.slice(0, 8),
];

const okF = (q) =>
  Array.isArray(q) &&
  q.length < 12 &&
  q.slice(0, 3).every((v) => Number.isInteger(v) && Math.abs(v) <= 255) &&
  q.slice(3).every((a) => typeof a === 'string' && /^[A-Za-z0-9:]{1,10}$/.test(a));

export function unpack(q, inp) {
  let x = q[0] / 100,
    z = q[1] / 100;
  const n = Math.hypot(x, z);
  if (n > 1) {
    x /= n;
    z /= n;
  }
  inp.mx = x;
  inp.mz = z;
  const f = q[2];
  inp.spr = !!(f & 1);
  inp.prs = !!(f & 2);
  inp.gk = !!(f & 4);
  inp.chg = !!(f & 8);
  inp.sh = !!(f & 16);
  inp.fo = (f >> 5) & 3;
  inp.shd = !!(f & 128);
  inp.acts = q.slice(3);
}

// 최근 왕복 시간 중 느린 편(80%)의 절반에 한 칸을 더해 입력을 늦춘다
export const delayOf = (l) => {
  const a = [...l.sm].sort((x, y) => x - y);
  return Math.max(2, Math.min(24, Math.ceil(((a[(a.length * 0.8) | 0] ?? (l.way ? 80 : 250)) / 2 + 5) / TICK) + (l.way ? 1 : 8)));
};

export class Lock {
  constructor(link, me, D) {
    this.l = link;
    this.me = me;
    this.n = 0;
    this.my = [];
    this.op = [];
    for (let i = 0; i < D; i++) {
      this.my.push(N0);
      this.op.push(N0);
    }
    this.ack = D;
    this.ahead = 0;
    this.hs = new Map();
    this.oh = new Map();
    this.wait = 0;
    this.told = 0;
    this.asked = 0;
    this.up = 0;
    this.stalls = 0;
  }
  // 길이 빨라지면 입력 지연도 한 칸씩 줄인다
  // 상대가 알려 준 여유(sp)가 남으면 그만큼 줄인다
  thin(t) {
    if (this.cutN > 0 && this.D > 2) {
      this.cutN--;
      return true;
    }
    if (t - (this.th || 0) < 2600 || this.sp === undefined) return false;
    const x = this.sp - (this.l.way ? 1 : 3);
    this.th = t;
    if (x > 0 && this.D > 2) {
      this.cutN = x > 5 ? x >> 1 : 0;
      return true;
    }
    return false;
  }
  get D() {
    return this.my.length - this.n;
  }
  can() {
    return this.n < this.op.length && this.n < this.my.length;
  }
  put(q) {
    this.my.push(q);
  }
  frames() {
    const e = this.op.length - this.n - 1;
    this.mn = Math.min(this.mn ?? e, e);
    if (this.n % 90 === 0) {
      this.sl = this.n > 90 ? this.mn : undefined;
      this.mn = e;
    }
    return this.me ? [this.op[this.n], this.my[this.n]] : [this.my[this.n], this.op[this.n]];
  }
  flush() {
    const a = Math.max(this.ack, this.my.length - 150);
    this.l.fast(['i', a, this.my.slice(a), this.op.length, this.n, this.sl, +this.ahead.toFixed(2)]);
  }
  recv(m) {
    const [, a, fs, ack, n, sp, oa] = m;
    if (typeof oa === 'number' && Math.abs(oa) < 200) this.oa = oa;
    if (Number.isInteger(sp)) this.sp = sp;
    if (!Number.isInteger(a) || !Array.isArray(fs) || !Number.isInteger(ack) || a > this.op.length) return;
    for (let i = 0; i < fs.length; i++)
      if (a + i === this.op.length && this.op.length < this.n + 240) this.op.push(okF(fs[i]) ? fs[i] : N0);
    if (ack > this.ack && ack <= this.my.length) this.ack = ack;
    if (Number.isInteger(n)) {
      const d = this.n - (n + this.l.rtt / 2 / TICK);
      this.ahead += (d - this.ahead) * 0.08;
    }
  }
  // 앞서가는 쪽이 아주 조금 늦춰 나란히 간다
  rate() {
    const d = (this.ahead - (this.oa || 0)) / 2;
    return d > 0.6 ? 1 - Math.min(0.06, (d - 0.6) * 0.02) : d < -1 ? 1.015 : 1;
  }
  // 상대 입력이 늦어 멈췄다: 자주 그러면 상대에게 여유를 한 칸 늘려 달라고 한다
  late(now) {
    this.stalls++;
    if (now - this.told > 1500 && ++this.wait >= 3) {
      this.told = now;
      this.wait = 0;
      this.l.send(['slow']);
    }
  }
  slower(now) {
    if (now - this.up > (this.l.way ? 1200 : 500) && this.D < 30) {
      this.up = now;
      this.th = now + 3000;
      this.cutN = 0;
      this.sp = undefined;
      this.th = now + 5000;
      const q = this.my[this.my.length - 1] || N0;
      this.my.push(q.slice(0, 3));
    }
  }
}

const mix = (h, v) => Math.imul(h ^ v, 16777619);

export function hash(S) {
  let h = mix(2166136261, S.rng | 0);
  h = mix(h, Math.round(S.ball.x * 50));
  h = mix(h, Math.round(S.ball.z * 50));
  h = mix(h, S.score[0] * 16 + S.score[1]);
  for (const p of S.players) {
    h = mix(h, Math.round(p.x * 50));
    h = mix(h, Math.round(p.z * 50));
  }
  return h | 0;
}
