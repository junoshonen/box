// 골대: 기둥과 크로스바에 맞고 튀기
import { GH, GZ0, GZ1, L, hyp, rnd } from './core.js';
import { setLoose } from './possession.js';

const R = 0.3, // 공과 기둥의 반지름을 합친 것
  KEEP = 0.62;

// 한 칸 움직인 길(px, py, pz에서 지금 자리까지)이 골대에 닿았으면 튕긴다
export function woodwork(S, px, py, pz) {
  const b = S.ball,
    gx = b.x < L / 2 ? 0 : L;
  if (Math.min(Math.abs(b.x - gx), Math.abs(px - gx)) > 1.2 || b.z < GZ0 - 1 || b.z > GZ1 + 1 || b.y > GH + 1) return false;
  const hit =
    (b.y < GH + 0.1 && (circle(b, px, pz, 'z', gx, GZ0) || circle(b, px, pz, 'z', gx, GZ1))) ||
    (b.z > GZ0 && b.z < GZ1 && circle(b, px, py, 'y', gx, GH));
  if (!hit) return false;
  S.ev.push(['wd', b.lastKicker, 0]);
  b.vx += (rnd(S) - 0.5) * 1.5;
  setLoose(S, b.lastTeam, b.lastKicker);
  b.kickT = 0.12;
  return true;
}

// 기둥은 위에서 본 원(축 z), 크로스바는 옆에서 본 원(축 y)
function circle(b, px, pa, axis, gx, ga) {
  const v = 'v' + axis,
    dx = b.x - px,
    da = b[axis] - pa,
    fx = px - gx,
    fa = pa - ga,
    A = dx * dx + da * da,
    B = fx * dx + fa * da,
    C = fx * fx + fa * fa - R * R;
  if (A < 1e-9 || B >= 0) return false;
  const D = B * B - A * C;
  if (D < 0) return false;
  const u = (-B - Math.sqrt(D)) / A;
  if (u > 1 || u < -0.2) return false;
  const x = px + dx * u,
    a = pa + da * u,
    n = hyp(x - gx, a - ga) || 1,
    nx = (x - gx) / n,
    na = (a - ga) / n,
    vn = b.vx * nx + b[v] * na;
  if (vn >= 0) return false;
  b.vx = (b.vx - (1 + KEEP) * vn * nx) * 0.96;
  b[v] = (b[v] - (1 + KEEP) * vn * na) * 0.96;
  b.x = x + nx * 0.01;
  b[axis] = a + na * 0.01;
  return true;
}
