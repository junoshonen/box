// 경기가 멈춘 뒤 다시 시작하기
import { HOLD, K, L, OK, OUT, Wd, clamp, dir, hyp, oppGoalX, ownGoalX } from './core.js';
import { nextPen } from './penalty.js';

export function dead(S, type, team) {
  const b = S.ball;
  S.phase = 'dead';
  S.phaseT = type === 'throw' ? 0.35 : type === 'corner' ? 0.6 : 0.9;
  S.restart = { type, team, x: b.x, z: b.z };
  b.owner = -1;
  b.fl = null;
  b.off = null; // it rolls on until the boards stop it
  for (const p of S.players) p.wk = null;
}

export function doRestart(S) {
  const r = S.restart,
    b = S.ball,
    P = S.players,
    t = r.team;
  if (r.type === 'so') {
    S.restart = null;
    nextPen(S);
    return;
  }
  S.restart = null;
  S.phase = 'play';
  for (const p of P) {
    if (p.st !== OK && p.st !== HOLD && p.st !== OUT) {
      p.st = OK;
      p.stT = 0;
    }
    p.cdT = 0;
  }
  b.off = null;
  b.free = 3; // no offside straight from a goal kick, throw or corner
  if (r.type === 'goalkick') {
    whistle(
      S,
      { type: 'gk', direct: false, team: t, x: ownGoalX(t) + dir(t) * 5.5 * K, z: Wd / 2 + (r.z < Wd / 2 ? -1 : 1) * 4 * K },
      1.5,
    ); // the keeper puts it down and takes it when told to
    return;
  }
  if (r.type === 'corner')
    whistle(S, { type: 'ck', direct: false, team: t, x: r.x < L / 2 ? 0.4 : L - 0.4, z: r.z < Wd / 2 ? 0.4 : Wd - 0.4 }, 1.9);
  else whistle(S, { type: 'ti', direct: false, team: t, x: clamp(r.x, 2, L - 2), z: r.z < Wd / 2 ? 0.2 : Wd - 0.2 }, 1.1);
}

export function whistle(S, set, secs) {
  S.ball.tkr = -1;
  S.ball.nd = false;
  for (const p of S.players) if (p.st === HOLD) p.st = OK;
  const b = S.ball,
    t = set.team,
    gx = oppGoalX(t);
  S.adv = null;
  if (set.type === 'pk') {
    set.x = gx - dir(t) * 11 * K;
    set.z = Wd / 2;
    S.stats.pk[t]++;
  } else if (set.type === 'fk') {
    set.x = clamp(set.x, 1.5, L - 1.5);
    set.z = clamp(set.z, 1.5, Wd - 1.5);
    S.stats.fk[t]++;
  }
  const d = hyp(gx - set.x, Wd / 2 - set.z);
  set.d = d;
  set.shot = set.type === 'pk' || (set.direct && d < 34 * K && Math.abs(gx - set.x) > 5 * K);
  set.wall = [];
  set.ready = false;
  set.run = -1;
  set.T = secs;
  set.dive = null;
  set.act = null;
  S.set = set;
  S.phase = 'foul';
  S.phaseT = secs;
  S.buf[0] = S.buf[1] = null;
  b.owner = -1;
  b.fl = null;
  b.off = null;
  b.vx *= 0.2;
  b.vz *= 0.2;
  b.vy = 0;
  for (const p of S.players) {
    p.wk = null;
    p.goT = p.ovT = p.dkT = 0;
  }
}
