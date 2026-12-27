// 골이 들어간 뒤: 넣은 선수는 코너 쪽으로 달려가고 동료는 모여들고, 먹힌 팀은 걸어서 돌아간다
import { L, OK, OUT, REPLAY, Wd, clamp, hyp, oppGoalX } from './core.js';

const RUN = 2.3; // 넣은 선수가 달리는 시간

export function celebrate(S, dt) {
  const c = S.party;
  if (!c || S.phaseT < REPLAY) return;
  c.t += dt;
  const P = S.players,
    star = c.by >= 0 ? P[c.by] : null,
    gx = oppGoalX(c.team),
    side = star ? Math.sign(star.z - Wd / 2) || 1 : 1;
  for (const p of P) {
    if (p.st === OUT || p.st === 2) continue;
    if (p.st !== OK && (p.stT -= dt) <= 0) p.st = OK;
    let x = p.x,
      z = p.z,
      v = 0;
    if (p === star) {
      if (c.t < RUN) {
        x = gx + (gx ? -7 : 7);
        z = Wd / 2 + side * (Wd / 2 - 6);
        v = p.spr0 * 0.72;
      }
    } else if (p.team === c.team && p.role !== 'GK' && star) {
      // 자리를 나눠 둥글게 모인다
      const a = (p.i / 10) * Math.PI * 2;
      x = star.x + Math.cos(a) * 3.3;
      z = star.z + Math.sin(a) * 3.3;
      v = c.t > 0.35 + (p.i % 4) * 0.15 ? p.spr0 * 0.8 : 0;
    } else if (p.team !== c.team && p.role !== 'GK' && c.t > 0.8) {
      x = L / 2 + (x - L / 2) * 0.6;
      v = 1.7;
    }
    const dx = clamp(x, 1, L - 1) - p.x,
      dz = clamp(z, 1, Wd - 1) - p.z,
      d = hyp(dx, dz) || 1,
      go = p.st === OK ? Math.min(v, d * 3) : 0,
      k = Math.min(1, 7 * dt);
    p.vx += ((dx / d) * go - p.vx) * k;
    p.vz += ((dz / d) * go - p.vz) * k;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    const n = hyp(p.vx, p.vz);
    p.sprint = n > p.jog0;
    if (n > 0.6) {
      p.fx = p.vx / n;
      p.fz = p.vz / n;
    }
  }
}
