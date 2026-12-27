// 공 없는 선수끼리의 협력: 뒤에서 받아 주기, 뚫렸을 때 메우기, 서로 겹치지 않기
import { K, L, OK, Wd, clamp, dir, hyp, ownGoalX, uOf } from './core.js';
import { nearestOpp } from './pass.js';

// 막혔을 때 돌려줄 수 있게 한 명은 뒤에서 받아 준다
export function backPass(S, own, d0) {
  if (own.role === 'GK' || nearestOpp(S, own).d > 5) return;
  let best = null,
    bd = 26 * K;
  for (let i = 1; i < 11; i++) {
    const p = S.players[own.team * 11 + i];
    if (p === own || p.st !== OK || p.goT > 0 || p.ovT > 0 || (p.x - own.x) * d0 > -2) continue;
    const d = hyp(p.x - own.x, p.z - own.z);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  if (!best) return;
  const side = Math.sign(best.z - own.z) || 1;
  best.tx = clamp(own.x - d0 * 8 * K, 3, L - 3);
  best.tz = clamp(own.z + side * 6 * K, 3, Wd - 3);
}

// 공 가진 상대에게 한 명이 붙으면, 다른 한 명은 그 뒤에서 골대로 가는 길을 막는다
export function cover(S, t, own) {
  const gx = ownGoalX(t) - own.x,
    gz = Wd / 2 - own.z,
    n = hyp(gx, gz) || 1;
  if (n < 14 * K || n > 62 * K) return;
  const x = own.x + (gx / n) * 8 * K,
    z = own.z + (gz / n) * 8 * K;
  let near = 1e9,
    first = -1,
    best = null,
    bd = 13 * K;
  for (let i = 1; i < 11; i++) {
    const p = S.players[t * 11 + i],
      d = hyp(p.x - own.x, p.z - own.z);
    if (p.st === OK && d < near) {
      near = d;
      first = p.id;
    }
  }
  if (near > 9 * K) return;
  for (let i = 1; i < 11; i++) {
    const p = S.players[t * 11 + i],
      d = hyp(p.x - x, p.z - z);
    if (p.id === first || p.id === S.ctrl[t] || p.st !== OK || p.role === 'FW' || uOf(t, p.x) > uOf(t, own.x) || d >= bd)
      continue;
    bd = d;
    best = p;
  }
  if (!best) return;
  best.tx += (x - best.tx) * 0.7;
  best.tz += (z - best.tz) * 0.7;
  best.run = hyp(best.tx - best.x, best.tz - best.z) > 4;
}

// 같은 자리로 몰리지 않게, 가려는 곳이 가까운 두 명은 서로 벌어진다
const ROOM = 9 * K;
export function spread(S, t, own) {
  const P = S.players;
  for (let i = 1; i < 11; i++)
    for (let j = i + 1; j < 11; j++) {
      const a = P[t * 11 + i],
        c = P[t * 11 + j];
      if (a === own || c === own || a.st !== OK || c.st !== OK) continue;
      const dx = c.tx - a.tx,
        dz = c.tz - a.tz,
        d = hyp(dx, dz);
      if (d >= ROOM) continue;
      const k = ((ROOM - d) / 2) * 0.7,
        uz = d > 0.5 ? dz / d : c.hv > a.hv ? dir(t) : -dir(t),
        ux = d > 0.5 ? (dx / d) * 0.5 : 0;
      if (a.goT <= 0) {
        a.tx = clamp(a.tx - ux * k, 1, L - 1);
        a.tz = clamp(a.tz - uz * k, 1.5, Wd - 1.5);
      }
      if (c.goT <= 0) {
        c.tx = clamp(c.tx + ux * k, 1, L - 1);
        c.tz = clamp(c.tz + uz * k, 1.5, Wd - 1.5);
      }
    }
}
