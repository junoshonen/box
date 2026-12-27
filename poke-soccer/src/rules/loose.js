// 루즈볼: 가장 빨리 닿을 선수로 바꾸고 달려가게 하기
import { landing } from './flight.js';
import { HOLD, L, OK, Wd, clamp } from './core.js';
import { CHASE, meetPoint } from './move.js';
import { runTime } from './pass.js';

// Nobody's ball: not on its way to anybody (any more).
function isLoose(S) {
  const b = S.ball,
    fl = b.fl;
  if (b.owner >= 0 || S.phase !== 'play' || S.so) return false;
  if (!fl) return true;
  if (fl.k === 'shot') return !!fl.done;
  if (fl.k === 'clear' || fl.to < 0) return true;
  return !fl.air && fl.t > 0.3 && (fl.tp.x - b.x) * b.vx + (fl.tp.z - b.z) * b.vz < 0; // it has run past the man it was meant for
}

// A side played by a person then steers whoever gets there first, and he goes and gets it (movePlayers).
export function looseBall(S, dt) {
  const b = S.ball,
    on = (S.loose = isLoose(S));
  if (S.lzT > 0) S.lzT -= dt;
  if (!on) return;
  for (const t of [0, 1]) {
    if (!S.man[t] || S.players[S.ctrl[t]].st === HOLD) continue;
    let bi = -1,
      bt = 1e9,
      ct = 1e9;
    for (let i = 1; i < 11; i++) {
      const p = S.players[t * 11 + i];
      if (p.st !== OK || p.wk) continue;
      const [x, z] = looseAt(S, p),
        T = runTime(p, x, z);
      if (p.id === S.ctrl[t]) ct = T;
      if (T < bt) {
        bt = T;
        bi = p.id;
      }
    }
    if (bi >= 0 && bi !== S.ctrl[t] && ct > bt + 0.12 && !(S.lzT > 0 && ct < 1e9)) {
      S.ctrl[t] = bi;
      S.lzT = 0.25;
    }
  }
}

export function looseAt(S, p) {
  const b = S.ball;
  if (b.y > 1.2 || b.vy > 3) {
    const q = landing(b, b.fl ? b.fl.sp : null, 1);
    return [clamp(q.x, 0.5, L - 0.5), clamp(q.z, 0.5, Wd - 0.5)];
  }
  return meetPoint(p, b.x, b.z, b.vx * 0.8, b.vz * 0.8, p.spr * CHASE);
}
