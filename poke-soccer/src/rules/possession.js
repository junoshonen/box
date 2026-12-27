// 공을 누가 갖나: 잡기, 조종 선수 바뀌기
import { count, fed } from './tally.js';
import { duelP, fire, has1, skMul } from './charges.js';
import { DOWN, HOLD, L, OK, OUT, clamp, dir, hyp, inBox, rnd } from './core.js';
import { cushion } from './dribble.js';
import { landing } from './flight.js';
import { offside } from './fouls.js';
import { nearestOpp } from './pass.js';
import { tired } from './physique.js';
import { doShot } from './shot.js';

export function nearestOutfield(S, team, x, z, except) {
  let best = -1,
    bd = 1e9;
  for (let i = 1; i < 11; i++) {
    const p = S.players[team * 11 + i];
    if (p.id === except || p.st === DOWN) continue;
    const d = hyp(p.x - x, p.z - z);
    if (d < bd) {
      bd = d;
      best = p.id;
    }
  }
  return best < 0 ? team * 11 + 1 : best;
}
// Who a team steers changes by itself only for a side that asks for it. A person changes his defender with the switch button and in no other way.
// (A ball in the air is the exception: whoever is under it takes over.)
export function follow(S, t, id, air) {
  const c = S.players[S.ctrl[t]];
  if (id >= 0 && (air || !(S.man[t] && c.st !== OUT && c.role !== 'GK'))) S.ctrl[t] = id;
}

// pop: 뜬 공을 받은 부위에서 튀어 오르는 빠르기
export function control(S, p, pop = 0) {
  const b = S.ball,
    high = b.y > 0.35 && p.role !== 'GK',
    hit = hyp(b.vx - p.vx, b.vz - p.vz);
  b.mt = null;
  if (b.off && b.off.includes(p.id)) {
    offside(S, p);
    return;
  }
  b.off = null;
  const air = airShot(S, p),
    recv = !!b.fl && b.fl.team === p.team && b.fl.k !== 'shot';
  if (b.fl && (b.fl.k === 'pass' || b.fl.k === 'through') && b.fl.team === p.team) {
    S.stats.passOk[p.team]++;
    count(S, S.players[b.fl.by], 'passOk');
  }
  fed(S, p, recv ? b.fl.by : -1);
  if (b.fl && (b.fl.k === 'cross' || b.fl.k === 'lob') && b.fl.team === p.team) S.stats.crossOk[p.team]++;
  const back =
    b.fl &&
    b.fl.team === p.team &&
    b.fl.by !== p.id &&
    (b.fl.k === 'pass' || b.fl.k === 'through' || b.fl.k === 'throw' || b.fl.k === 'lob'); // played to him on purpose by a team-mate
  if (p.id !== b.tkr) {
    b.tkr = -1;
    b.nd = false;
  }
  if (recv && !air && heavyTouch(S, p)) return;
  b.owner = p.id;
  b.fl = null;
  b.vy = high ? pop : 0;
  b.lastTeam = p.team;
  b.lastKicker = -1;
  p.imT = 0.55;
  p.goT = 0;
  p.wk = null;
  p.lk = null;
  p.raF = false;
  if (recv && !air && has1(p, 'ft')) {
    // first touch: away from whoever is closest
    fire(S, p, 'ft');
    p.imT = 1.1;
    p.qsT = 0.45;
    const o = nearestOpp(S, p);
    if (o.p && o.d < 3.4 && o.p.st === OK && rnd(S) < duelP(0.5, skMul(p, 'ft', o.p), p.dri, o.p.tac)) {
      o.p.st = DOWN;
      o.p.stT = 0.5;
      o.p.cdT = 0.9;
    }
  }
  if (p.role === 'GK' && !back && inBox(p.team, p.x, p.z)) {
    p.st = HOLD;
    p.stT = S.man[p.team] ? 8 : 0.9;
    p.vx = p.vz = 0;
    S.ctrl[p.team] = p.id;
  } // in his hands: eight seconds
  else if (p.role === 'GK') {
    p.st = OK;
    p.vx = p.vz = 0;
    p.bhx = p.fx = dir(p.team);
    p.bhz = p.fz = 0;
    p.dph = 0;
    p.tc = null;
    S.ctrl[p.team] = p.id;
  } // a back-pass, or outside his box: feet only
  else {
    S.ctrl[p.team] = p.id;
    const inp = S.inp[p.team],
      m = hyp(inp.mx, inp.mz);
    if (high) {
      // 공이 발밑에 떨어질 때까지는 공을 보고 선다
      p.vx *= 0.55;
      p.vz *= 0.55;
      p.bhx = p.fx;
      p.bhz = p.fz;
    } else if (m > 0.3 && !inp.chg && !S.buf[p.team]) {
      // the first touch already goes where the stick points
      const ux = inp.mx / m,
        uz = inp.mz / m,
        v = Math.max(p.jog * 0.75, p.vx * ux + p.vz * uz);
      p.vx = p.vx * 0.25 + ux * v * 0.75;
      p.vz = p.vz * 0.25 + uz * v * 0.75;
      p.fx = p.bhx = ux;
      p.fz = p.bhz = uz;
    } else {
      p.bhx = p.fx;
      p.bhz = p.fz;
    }
    p.dph = 0;
    p.tc = null;
    if (!high && !air) cushion(S, p, hit);
  }
  if (air) {
    volley(S, p, air);
    return;
  }
  // the other side follows with whoever is closest
  const o = 1 - p.team,
    cur = S.players[S.ctrl[o]];
  const near = nearestOutfield(S, o, p.x, p.z, -1);
  if (cur.st === DOWN || hyp(cur.x - p.x, cur.z - p.z) > hyp(S.players[near].x - p.x, S.players[near].z - p.z) + 5)
    follow(S, o, near);
}

// 첫 터치: 공이 빠르고, 뜬 공이고, 뛰는 중이고, 지쳤을수록 볼 컨트롤이 약한 선수는 공이 튄다
function heavyTouch(S, p) {
  if (p.role === 'GK' || has1(p, 'ft')) return false;
  const b = S.ball,
    v = hyp(b.vx, b.vz),
    risk =
      (clamp((v - 17) / 34, 0, 1) * 0.17 + (b.fl.k === 'cross' || b.fl.k === 'lob' ? 0.035 : 0) + (p.sprint ? 0.015 : 0)) *
      clamp((108 - p.ctl) / 40, 0.15, 1.6) *
      (1 + 0.5 * tired(p));
  if (rnd(S) >= risk) return false;
  const i = S.inp[p.team],
    a = Math.atan2(b.vz, b.vx) + (rnd(S) - 0.5) * 1.5,
    out = 5 + 4 * rnd(S);
  b.vx = Math.cos(a) * out + i.mx * 2;
  b.vz = Math.sin(a) * out + i.mz * 2;
  b.vy = 2;
  S.ev.push(['ht', p.id]);
  count(S, p, 'lost');
  setLoose(S, p.team, p.id);
  b.kickT = 0.28;
  return true;
}

// A ball that is met in the air with a shot asked for (pressed beforehand, or the button still held down) is hit first time: a header up
// high, a volley lower down. Returns the shot, or null when it is simply brought under control.
export const wantsShot = (S, p) => !!airShot(S, p, true);
function airShot(S, p, soon) {
  const b = S.ball,
    t = p.team,
    q = S.buf[t],
    inp = S.inp[t];
  if ((b.y < 0.4 && !soon) || p.role === 'GK' || (t === 0 ? p.x : L - p.x) < L * 0.55) return null;
  if (q && q.act[1] === '3' && q.act[0] === 'B' && !q.act.startsWith('B3l')) {
    const v = Number(q.act.split(':')[1]),
      stick = hyp(inp.mx, inp.mz) > 0.25;
    return {
      act: q.act.split(':')[0],
      pw: Number.isFinite(v) ? clamp(v / 100, 0, 1) : 0,
      mx: stick ? inp.mx : q.mx,
      mz: stick ? inp.mz : q.mz,
      y: b.y,
    };
  }
  if (inp.sh && S.eat[t] <= 0)
    return { act: 'B3', pw: clamp((S.shT[t] / 0.48 - 0.46) / 0.54, 0, 1), mx: inp.mx, mz: inp.mz, y: b.y, held: true };
  return null;
}

function volley(S, p, a) {
  const b = S.ball,
    head = a.y > 1.7;
  S.buf[p.team] = null;
  if (a.held) S.eat[p.team] = 0.4; // letting go of the button must not shoot again
  b.y = a.y;
  S.ev.push(['h1', p.id, 0, head ? 1 : 0]);
  doShot(S, p, head ? 'shoot' : { B3: 'shoot', B3u: 'chip', B3d: 'finesse', B3r: 'power' }[a.act], a, a.pw, {
    k: head ? 'head' : 'volley',
    y: a.y,
  });
}

// Someone unmarked who is going to volley lets the ball drop to him instead of heading it: where it will be at that height, or null.
export function dropPoint(S) {
  const b = S.ball,
    fl = b.fl;
  if (!fl || !fl.air || fl.to < 0 || fl.hard) return null;
  const p = S.players[fl.to],
    t = p.team,
    q = S.buf[t],
    inp = S.inp[t];
  if (has1(p, 'hd')) return null; // a header specialist goes up for it
  if (
    p.st !== OK ||
    !((q && q.act.startsWith('B3') && !q.act.startsWith('B3l')) || (inp.sh && S.eat[t] <= 0)) ||
    (t === 0 ? p.x : L - p.x) < L * 0.55
  )
    return null;
  if (b.y < 1.05 && b.vy < 0) return null;
  const { x, z, T } = landing(b, fl.sp, 1.05);
  if (x < 2 || x > L - 2 || hyp(x - p.x, z - p.z) > p.spr * T + 1.6) return null;
  for (let i = 0; i < 11; i++) {
    const o = S.players[(1 - t) * 11 + i];
    if (o.st === OK && Math.min(hyp(o.x - x, o.z - z), hyp(o.x - fl.tp.x, o.z - fl.tp.z)) < 3.4) return null;
  }
  return { x, z };
}

export function setLoose(S, team, kicker) {
  const b = S.ball;
  b.owner = -1;
  b.fl = null;
  b.mt = null;
  b.slide = 0;
  b.lastTeam = team;
  b.lastKicker = kicker;
  b.kickT = 0.2;
  if (kicker !== b.tkr) {
    b.tkr = -1;
    b.nd = false;
  }
  for (let t = 0; t < 2; t++) {
    const cur = S.players[S.ctrl[t]];
    const near = nearestOutfield(S, t, b.x + b.vx * 0.4, b.z + b.vz * 0.4, -1);
    if (cur.st !== OK || near !== cur.id) follow(S, t, near);
  }
}
