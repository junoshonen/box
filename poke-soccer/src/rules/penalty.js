// 페널티킥과 승부차기
import { OVERL, stepBall } from './ball.js';
import { duelP, has1, skMul } from './charges.js';
import { DIVE, DOWN, GH, GZ0, GZ1, L, Wd, clamp, gauss, hyp, rnd } from './core.js';
import { diveNow } from './keeper.js';
import { whistle } from './restart.js';
import { doShot } from './shot.js';

// 조준은 골대 가운데에서 z(옆)와 y(높이)로 적는다. 골대 밖도 노릴 수 있다
const HALF = GZ1 - Wd / 2;
export const PEN = { z: HALF + 1.6, low: 0.15, high: GH + 1.3, safe: 0.72 }; // safe: 게이지가 이보다 차면 공이 뜨고 흔들린다
const pad = (v, n) => String(Math.round(v)).padStart(n, '0');

// 조준과 세기를 동작 코드 하나로: P + z 세 자리 + y 두 자리 + 세기 세 자리
export const penCode = (z, y, pw) =>
  'P' + pad((clamp(z, -PEN.z, PEN.z) + 10) * 10, 3) + pad(clamp(y, PEN.low, PEN.high) * 10, 2) + pad(clamp(pw, 0, 1) * 100, 3);
export function readPen(raw) {
  if (!/^P\d{8}$/.test(raw)) return null;
  const z = Number(raw.slice(1, 4)) / 10 - 10,
    y = Number(raw.slice(4, 6)) / 10,
    pw = Number(raw.slice(6)) / 100;
  return { act: 'PK', z: clamp(z, -PEN.z, PEN.z), y: clamp(y, PEN.low, PEN.high), pw: clamp(pw, 0, 1), mx: 0, mz: 0 };
}
// 컴퓨터나 시간이 다 된 사람: 구석 하나를 고른다. r은 0~1을 돌려주는 함수
export const anyPen = (r) => penCode((r() < 0.5 ? -1 : 1) * (2.2 + r() * 3.4), 0.3 + r() * 3.2, 0.35 + r() * 0.45);

export function takePen(S, s, p, a, op) {
  const gk = S.players[(1 - s.team) * 11],
    over = Math.max(0, a.pw - PEN.safe) / (1 - PEN.safe),
    skill = clamp((p.sho - 40) / 59, 0, 1),
    on = has1(p, 'ld'),
    e = (0.1 + 0.42 * (1 - skill) + 1.1 * over * over) * (on ? 0.7 : 1);
  if (s.dive === null) {
    s.dive = Math.abs(op.mz) > 0.35 ? Math.sign(op.mz) : 0;
    diveNow(gk, s.dive);
  }
  const z = a.z + gauss(S) * e,
    y = Math.max(0.12, a.y + gauss(S) * e * 0.6 + over * (0.5 + 2.4 * rnd(S))),
    v = (30 + 26 * a.pw) * (0.94 + 0.12 * clamp((p.pow - 40) / 59, 0, 1));
  doShot(S, p, 'shoot', a, 0, { k: 'pk', z: Wd / 2 + z, h: y, v, dive: s.dive });
}
// 키퍼가 간 쪽에서 손이 닿는 거리와 공의 빠르기로 막는지 정한다
export function penSaved(S, p, gk, z, y, v, dive) {
  const d = hyp(z - Wd / 2 - dive * 3.3, (y - (dive ? 1.3 : 1.6)) * 0.85),
    slow = clamp((44 - v) / 14, 0, 1);
  let base = clamp(1.12 - d / 2.5 + slow * 0.3 - clamp((v - 44) / 12, 0, 1) * 0.28, 0, 0.95);
  if (!dive) base *= d < 1.4 ? 1 : 0.5;
  if (base <= 0.02) return false;
  return rnd(S) < duelP(base, skMul(gk, 'fr', p) / skMul(p, 'ld', gk), gk.blk, p.sho);
}
export function nextPen(S) {
  const q = S.so,
    a = q.r[0],
    c = q.r[1],
    n = (x) => x.filter(Boolean).length,
    d = n(a) - n(c),
    la = Math.max(0, 5 - a.length),
    lc = Math.max(0, 5 - c.length);
  if ((a.length <= 5 && c.length <= 5 && (d > lc || -d > la)) || (a.length === c.length && a.length >= 5 && d)) {
    S.win = d > 0 ? 0 : 1;
    S.phase = 'end';
    S.ev.push(['e']);
    return;
  }
  if (a.length + c.length) q.t = 1 - q.t;
  S.side = q.t;
  // 첫 번째만 걸어서 자리를 잡고, 그다음부터는 바로 이어 간다
  const first = !(a.length + c.length);
  whistle(S, { type: 'pk', direct: true, so: true, quick: !first, team: q.t, x: 0, z: 0 }, first ? 2.2 : 0.6);
}

export function stepPen(S, dt) {
  const q = S.so,
    b = S.ball,
    P = S.players;
  q.T += dt;
  S.inp[0].acts.length = S.inp[1].acts.length = 0;
  for (const p of P) {
    p.vx *= 0.88;
    p.vz *= 0.88;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    if (p.kT > 0) p.kT -= dt;
    if (p.st === DIVE && (p.stT -= dt) <= 0) p.st = DOWN;
  }
  if (b.kickT > 0) b.kickT -= dt;
  stepBall(S, dt);
  let res = null;
  const over = b.x < -OVERL || b.x > L + OVERL;
  if (over) {
    const zc = b.z,
      yc = b.y;
    res = zc > GZ0 && zc < GZ1 && yc < GH;
  } else if (b.owner >= 0 || (!b.fl && q.T > 0.3 && b.vx * (b.x - L / 2) <= 0) || q.T > 4 || Math.abs(b.z - Wd / 2) > HALF + 8)
    res = false;
  if (res === null) return;
  q.r[q.t].push(res);
  q.T = 0;
  S.ev.push(['so', q.t, res ? 1 : 0]);
  S.phase = 'dead';
  S.phaseT = 1.5;
  S.restart = { type: 'so', team: q.t, x: b.x, z: b.z };
  b.fl = null;
}
