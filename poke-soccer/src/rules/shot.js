// 슛: 방향, 빗나감, 들어갈 확률
import { count, noteShot, shotWas } from './tally.js';
import { FXK, VS, duelP, fire, has1, skMul, skOf } from './charges.js';
import { DOWN, G, GH, GZ0, GZ1, K, Wd, clamp, dir, gauss, hyp, oppGoalX, ownGoalX, rnd } from './core.js';
import { offsideNow } from './fouls.js';
import { launch, spin } from './flight.js';
import { CATCH, goSave, saveNeed, shotPath } from './keeper.js';
import { nearestOpp } from './pass.js';
import { tired } from './physique.js';
import { penSaved } from './penalty.js';
import { setLoose } from './possession.js';

export const OVER = 0.85;

// chance to score with the keeper to beat, same types and stats (1x)
const FAR0 = 0.18,
  FAR1 = 0.75;

function goalBase(dist) {
  const d = dist / K,
    T = [
      [5, 0.68],
      [9, 0.58],
      [12, 0.54],
      [16.5, 0.45],
      [22, 0.28],
      [30, 0.14],
      [40, 0.04],
    ]; // distances as on a real pitch
  if (d <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++)
    if (d <= T[i][0]) {
      const a = T[i - 1],
        c = T[i];
      return a[1] + ((c[1] - a[1]) * (d - a[0])) / (c[0] - a[0]);
    }
  return 0.03;
}

export function doShot(S, p, sub, inp, pw = 0, sp = null) {
  const air = sp && sp.y ? sp : null;
  if (air) sp = null; // met in the air: { k: 'head' | 'volley', y }
  S.ball.off = offsideNow(S, p);
  S.ball.free = 0;
  const b = S.ball,
    t = p.team,
    d0 = dir(t),
    gx = oppGoalX(t),
    gk = S.players[(1 - t) * 11];
  const dxg = Math.abs(gx - p.x),
    d = hyp(dxg, Wd / 2 - p.z);
  const q = clamp((p.sho - 20) / 110, 0, 1);
  // which side of the goal
  // Assisted shooting: it always goes at the goal, whichever way he faces. The stick picks the corner: the one its line runs to,
  // or simply up / down; pointing nowhere in particular means the side the keeper leaves open.
  const fwd = inp.mx * d0,
    zHit = fwd > 0.25 ? p.z + (inp.mz / fwd) * dxg - Wd / 2 : 0;
  let side =
    fwd > 0.25 && Math.abs(inp.mz) > 0.12 && Math.abs(zHit) > 0.6 * K
      ? Math.sign(zHit)
      : fwd <= 0.25 && Math.abs(inp.mz) > 0.3
        ? Math.sign(inp.mz)
        : Math.abs(gk.z - Wd / 2) > 0.25
          ? -Math.sign(gk.z - Wd / 2)
          : rnd(S) < 0.5
            ? -1
            : 1;
  if (sp && sp.k === 'fk') side = sp.side;
  let aimZ = Wd / 2 + side * 2.95 * K;
  const press = !sp && nearestOpp(S, p).d < 1.8;
  const tk = air ? 'hv' : sp && has1(p, 'db') ? 'db' : { shoot: 'ld', power: 'pw', finesse: 'fi', chip: 'ch' }[sub],
    on = has1(p, tk); // the playstyle this shot belongs to
  const errDeg =
    (on ? 0.7 : 1) *
    { shoot: 3.4, power: 4.6, finesse: 2.7, chip: 3.4 }[sub] *
    (1.3 - 0.6 * q) *
    (press ? 1.3 : 1) *
    (p.sprint ? 1.2 : 1) *
    (1 + 0.35 * tired(p)) *
    (1 + d / (70 * K)) *
    (air ? 1.2 : 1);
  const tanE = Math.tan((errDeg * Math.PI) / 180);
  aimZ += gauss(S) * d * tanE;
  let aimY =
    (sub === 'chip'
      ? 1.2 + rnd(S) * 0.9
      : sub === 'power'
        ? 0.5 + rnd(S) * 1.5
        : sub === 'finesse'
          ? 0.8 + rnd(S) * 1.1
          : 0.3 + rnd(S) * 1.2) * K;
  aimY += Math.abs(gauss(S)) * d * tanE * (sub === 'power' ? 0.9 : 0.45);
  // the gauge: a plain tap (0) is the normal shot; filling it adds pace, and past OVER (the red part of the bar) it starts to clear the crossbar
  const vm = 1 + 0.25 * pw;
  if (pw > OVER) aimY += ((pw - OVER) / (1 - OVER)) * GH * (0.2 + 0.75 * rnd(S));
  const pen = sp && sp.k === 'pk'; // a penalty has been aimed already (penalty.js)
  if (pen) {
    aimZ = sp.z;
    aimY = sp.h;
  }
  const onTarget = aimZ > GZ0 + 0.03 && aimZ < GZ1 - 0.03 && aimY < GH - 0.03;

  // let go of the ball
  const tx = gx - b.x,
    tz = aimZ - b.z,
    dh = hyp(tx, tz) || 1;
  const vh = pen
    ? sp.v * (on ? 1.06 : 1)
    : (sub === 'power' ? 54 : sub === 'finesse' ? 38 : sub === 'chip' ? 20 + d * 0.3 : 44) *
      vm *
      (0.9 + 0.2 * clamp((p.pow - 40) / 59, 0, 1)) *
      (sp && sp.k === 'fk' && sub !== 'power' ? 0.84 : 1) *
      (air ? (air.k === 'head' ? 0.8 : 1.12) : 1) *
      (on ? VS[tk] : 1); // a free kick goes up and over the wall
  let T = dh / vh;
  if (sp && sp.k === 'fk')
    for (const id of S.set.wall) {
      // up and over the wall
      const o = S.players[id],
        ox = o.x - b.x,
        oz = o.z - b.z,
        q = (ox * tx + oz * tz) / dh / dh;
      if (q < 0.05 || q > 0.9 || Math.abs(ox * tz - oz * tx) / dh > 1) continue;
      T = Math.max(T, Math.min(1.35, Math.sqrt(Math.max(0, 2.75 - aimY * q) / (0.5 * G * q * (1 - q)))));
    }
  b.owner = -1;
  b.mt = null;
  b.y = air ? air.y : 0.05;
  // 세게 찬 공은 거의 회전이 없어 흔들리고, 보통 슛은 살짝 떨어지고, 칩슛은 뒤 회전으로 떠오른다
  let side1 = 0;
  if (sub === 'finesse') {
    // starts outside the post and bends back in
    side1 = ((on ? 24 : 11) * (tx * (aimZ > Wd / 2 ? -1 : 1) > 0 ? 1 : -1)) / vh;
  }
  const turn = spin(
    side1,
    { shoot: 0.07, power: 0, finesse: 0, chip: -0.12 }[sub],
    sub === 'power' ? (rnd(S) < 0.5 ? 0.34 : 0.1) : 0,
    rnd(S) * 6,
  );
  launch(b, gx, Math.min(aimY, b.y + 34 * T), aimZ, T, turn); // 골문 바로 앞에서는 높이 뜰 수 없다
  b.lastTeam = t;
  b.lastKicker = p.id;
  b.kickT = 0.35;
  p.fx = tx / dh;
  p.fz = tz / dh;
  p.kT = 0.3;
  p.vx *= 0.3;
  p.vz *= 0.3;
  p.skT = p.fkT = 0;
  if (!S.so) S.stats.shots[t]++; // kicks in the shoot-out are not shots of the match
  const n = S.so ? -1 : noteShot(S, p);
  if (on) fire(S, p, tk, 5);
  S.ev.push(['k', sub, 0, p.id]);
  b.fl = {
    k: 'shot',
    n,
    sub,
    team: t,
    by: p.id,
    to: -1,
    tp: { x: gx, z: aimZ },
    air: false,
    rolled: {},
    t: 0,
    px: p.x,
    pz: p.z,
    fix: '', // 페널티킥만 결과를 미리 정한다
    done: false,
    sp: turn,
    sk: on ? tk : '',
    fx: on ? skOf(p, tk).m | (FXK[sub] << 10) : 0,
  };

  // the wall of a free kick; everybody else is met on the way (bodies)
  if (sp && sp.k === 'fk')
    for (const id of S.set.wall) {
      // the wall
      const o = S.players[id],
        ox = o.x - p.x,
        oz = o.z - p.z,
        perp = Math.abs(ox * p.fz - oz * p.fx);
      if (
        perp > 1.1 ||
        rnd(S) > { shoot: 0.42, power: 0.62, finesse: 0.24, chip: 0.1 }[sub] ||
        rnd(S) < duelP(0.35, skMul(p, tk, o) / skMul(o, 'bl', p), p.sho, o.blk)
      )
        continue;
      S.stats.blocks[o.team]++;
      count(S, o, 'block');
      shotWas(S, b.fl, 'block');
      S.ev.push(['b', o.id, 0]);
      fire(S, o, 'bl');
      b.x = o.x - d0 * 0.4;
      b.z = o.z;
      b.y = 1.2;
      b.vx = -d0 * (4 + rnd(S) * 7);
      b.vz = (rnd(S) - 0.5) * 16;
      b.vy = 3 + rnd(S) * 3;
      setLoose(S, o.team, o.id);
      return;
    }
  if (sp && sp.k === 'fk') for (const id of S.set.wall) b.fl.rolled[id] = 1;
  if (!onTarget) return;
  if (!S.so) {
    S.stats.onT[t]++;
    count(S, p, 'onT');
  }
  if (pen) {
    const w = shotPath(S, gk),
      dz = aimZ - gk.z,
      near = sp.dive === Math.sign(Math.round((aimZ - Wd / 2) / 2.6));
    b.fl.fix = penSaved(S, p, gk, aimZ, aimY, vh, sp.dive) ? 'save' : 'goal';
    if (b.fl.fix === 'save') goSave(gk, { ...w.at, T: 9 }, w.at.z);
    else if (near) goSave(gk, w.at, aimZ - (Math.sign(dz) || 1) * 1.2);
    if (gk.sv) gk.sv.T = Math.max(0.2, w.at.T);
    return;
  }
  // the keeper
  let base = goalBase(d) * (sp ? 1.5 : 1);
  const ang = Math.atan2(Math.abs(Wd / 2 - p.z), Math.max(dxg, 0.5));
  base *= Math.max(0.35, Math.pow(Math.cos(ang), 1.2));
  let odds = base / (1 - base);
  const gkOut = Math.abs(gk.x - ownGoalX(1 - t));
  if (sub === 'power') odds *= d > 18 * K ? 1.6 : 1.1;
  else if (sub === 'finesse') odds *= d > 9 * K && d < 23 * K && ang > 0.26 ? 1.4 : 1.0;
  else if (sub === 'chip') odds *= gkOut > 3.5 * K ? 1.9 : 0.45;
  odds *= (1 + 0.6 * Math.min(1, pw / OVER)) * (1 + (p.pow - 70) / 160); // hit harder = harder to stop
  if (press && !air) odds *= 0.8;
  if (air) odds *= air.k === 'head' ? 0.7 : 0.75; // harder to place than a ball on the ground
  odds *= 1.2;
  if (gk.st === DOWN) odds *= 12;
  const nd = saveNeed(S, gk);
  odds *= FAR0 + FAR1 * Math.pow(Math.min(1, nd.m), 1.5); // straight at him is easy, at full stretch is not
  base = clamp(odds / (1 + odds), 0.02, 0.97);
  const goal = duelP(base, skMul(p, tk, gk) / ((d < 11 * K ? 1 : skMul(gk, 'fr', p)) * skMul(gk, 'de', p)), p.sho, gk.blk);
  // 어려운 슛일수록 키퍼가 손 뻗을 자리를 크게 잘못 짚는다. 막히는지는 공이 지날 때 손이 거기 있었는지로 정해진다
  b.fl.gs = 'fr';
  goSave(gk, nd.q, nd.q.z + (gauss(S) * CATCH) / bell(1 - goal / 2));
}

// 표준정규분포에서 아래쪽 넓이가 u인 자리
const bell = (u) => Math.max(0.03, 4.91 * (Math.pow(u, 0.14) - Math.pow(1 - u, 0.14)));
