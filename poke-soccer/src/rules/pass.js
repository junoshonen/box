// 패스, 스루패스, 크로스: 받을 사람 고르기와 차기
import { count } from './tally.js';
import { BODY } from './bodies.js';
import { FXK, VB, fire, has1, skOf } from './charges.js';
import { DOWN, HOLD, K, L, OK, Wd, clamp, dir, gauss, hyp, oppGoalX } from './core.js';
import { launch, rollTime, rollV, spin } from './flight.js';
import { offsideNow } from './fouls.js';
import { tired } from './physique.js';
import { follow, nearestOutfield } from './possession.js';

const HOP = 18; // 이보다 먼 땅볼은 살짝 떠서 튀며 간다
const loftT = (d) => clamp(0.5 + d / 58, 0.8, 3.9);

const passV = (kind, d) => clamp((kind === 'through' ? 20 : 18.5) + 0.4 * d, 20, 47);
// code: which playstyle this pass belongs to
// 패스 실력만큼 겨눈 자리에서 벗어난다: 가까운 패스는 패스, 뜬 공은 긴 패스 능력치
function spray(S, p, tp, lofted) {
  const q = clamp(((lofted ? p.lon : p.pas) - 40) / 59, 0, 1),
    rush = (nearestOpp(S, p).d < 1.8 ? 1.3 : 1) * (p.sprint ? 1.15 : 1) * (1 + 0.4 * tired(p)),
    e = hyp(tp.x - p.x, tp.z - p.z) * (0.008 + 0.032 * (1 - q)) * rush;
  return { x: clamp(tp.x + gauss(S) * e, 0.5, L - 0.5), z: clamp(tp.z + gauss(S) * e, 0.5, Wd - 0.5) };
}

// exact: 벗어난 정도를 이미 계산해서 준 자리
export function kickTo(S, p, tp, kind, to, vm = 1, code = '', exact = false) {
  const on = code !== '' && fire(S, p, code, 5);
  if (on) vm *= VB[code] || 1.1;
  S.ball.off = S.ball.free > 0 ? null : offsideNow(S, p);
  S.ball.free = 0;
  const lofted = kind === 'cross' || kind === 'lob' || kind === 'clear';
  if (!exact) tp = spray(S, p, tp, lofted);
  const b = S.ball,
    dx = tp.x - p.x,
    dz = tp.z - p.z,
    d = hyp(dx, dz) || 1;
  const ux = dx / d,
    uz = dz / d;
  b.owner = -1;
  if (b.y < 0.5 || p.role === 'GK' || S.phase !== 'play') {
    b.x = p.x + ux * 0.7;
    b.z = p.z + uz * 0.7;
    b.y = 0.05;
  } // 뜬 공을 바로 걷어낼 때는 닿은 자리에서 나간다
  b.mt = null;
  b.slide = 0;
  let turn = null;
  if (lofted) {
    const T = loftT(d) / vm;
    let side = 0;
    if (kind === 'cross' && code === 'wh') {
      // whipped: it swings out, away from the keeper
      side = ((on ? 13 : 5) * (uz * dir(p.team) > 0 ? 1 : -1) * T) / d;
    }
    turn = spin(side, kind === 'cross' ? 0 : -0.1); // 띄운 패스는 뒤 회전이라 떨어진 자리에서 멈칫한다
    launch(b, tp.x, to >= 0 ? 2.1 : 0.05, tp.z, T, turn); // meant for someone: it comes in at head height
  } else {
    const v0 = passV(kind, d) * vm;
    b.vx = ux * v0;
    b.vz = uz * v0;
    const far = clamp((d - HOP) / 28, 0, 1);
    b.vy = far > 0 ? 2 + 1.35 * far : 0;
  }
  b.fl = {
    k: kind,
    team: p.team,
    by: p.id,
    to,
    tp: { x: tp.x, z: tp.z },
    air: lofted,
    hop: !lofted && d > HOP,
    sp: turn,
    rolled: {},
    t: 0,
    px: p.x,
    pz: p.z,
    sk: on ? code : '',
    fx: on ? skOf(p, code).m | (FXK[kind] << 10) : 0,
  };
  b.lastTeam = p.team;
  b.lastKicker = p.id;
  b.kickT = 0.3;
  p.fx = ux;
  p.fz = uz;
  p.kT = 0.16;
  p.vx *= 0.5;
  p.vz *= 0.5;
  p.skT = p.fkT = 0;
  if (p.st === HOLD) {
    p.st = OK;
    p.stT = 0;
  }
  if (kind === 'pass' || kind === 'through') {
    S.stats.pass[p.team]++;
    count(S, p, 'pass');
  }
  if (kind === 'cross' || kind === 'lob') S.stats.cross[p.team]++;
  S.ev.push(['k', kind, 0, p.id]);
  if (to >= 0 && S.players[to].role !== 'GK') S.ctrl[p.team] = to;
  else if (p.role === 'GK' && S.ctrl[p.team] === p.id) S.ctrl[p.team] = nearestOutfield(S, p.team, tp.x, tp.z, -1);
  // defenders: follow the ball to where it is going
  const o = 1 - p.team;
  if (S.players[S.ctrl[o]].st !== OK || kind !== 'clear') {
    const near = nearestOutfield(S, o, tp.x, tp.z, -1),
      cur = S.players[S.ctrl[o]];
    if (
      cur.st !== OK ||
      hyp(cur.x - tp.x, cur.z - tp.z) > hyp(S.players[near].x - tp.x, S.players[near].z - tp.z) + (lofted ? 2 : 6)
    )
      follow(S, o, near, lofted);
  }
}

// pw: the gauge, 0..1. A plain tap is 0 and gives the normal pass; filling it looks for teammates further away and hits the ball harder.
// Smart assist: how much an opponent standing in the lane between two players spoils a ground pass (0..1)
function laneBlock(S, p, t) {
  const dx = t.x - p.x,
    dz = t.z - p.z,
    d = hyp(dx, dz) || 1;
  let w = 0;
  for (let i = 0; i < 11; i++) {
    const o = S.players[(1 - p.team) * 11 + i];
    if (o.st === DOWN) continue;
    const ox = o.x - p.x,
      oz = o.z - p.z,
      al = (ox * dx + oz * dz) / d,
      pe = Math.abs(ox * dz - oz * dx) / d;
    if (al < 0.2 || al > d - 0.3) continue;
    if (pe < BODY + 0.3) return 2.2; // a body is in the way: it will not get through
    if (al > 1 && pe < 3) w += 1 - pe / 3;
  }
  return Math.min(1, w);
}

export function pickTarget(S, p, kind, ax, az, pw, any) {
  const d0 = dir(p.team),
    gx = oppGoalX(p.team);
  const near = (kind === 'pass' ? 14 : kind === 'through' ? 22 : 28) * K,
    ideal = near + ((kind === 'pass' ? 66 : 80) - near) * pw;
  const maxD = (kind === 'pass' ? 42 : kind === 'cross' && has1(p, 'lb') ? 80 : 62) * K,
    dw = (kind === 'pass' ? 18 : 30) * K * (1 - 0.4 * Math.min(1, pw * 3));
  const offp = S.ball.free > 0 ? null : offsideNow(S, p);
  let best = null,
    bs = -1e9;
  for (let i = 0; i < 11; i++) {
    const t = S.players[p.team * 11 + i];
    if (t === p || t.st === DOWN) continue;
    const dx = t.x - p.x,
      dz = t.z - p.z,
      d = hyp(dx, dz);
    if (d < 3.5 || d > maxD) continue;
    const ang = Math.acos(clamp((dx * ax + dz * az) / d, -1, 1));
    if (!any && ang > 1.45) continue;
    // assisted: the stick picks the man (the direction counts most), the gauge only says near or far
    // Up to about 24 degrees off is as good as meant (arrow keys only know eight directions); beyond that it falls off steeply.
    let s = -ang * 1.7 - Math.max(0, ang - 0.42) * 5.5 - Math.abs(d - ideal) / dw - (nearestOpp(S, t).d < 2.6 ? 0.22 : 0);
    if (t.role === 'GK') s -= kind === 'pass' ? 0.8 : 5;
    if (kind === 'pass' || kind === 'through') s -= 1.15 * laneBlock(S, p, t);
    if (offp && offp.includes(t.id)) s -= 1.1; // he is offside right now
    if (kind !== 'pass' && t.goT > 0) s += 0.5; // someone is already on the run
    if (kind === 'through' || kind === 'lob') s += (0.3 * (d0 * dx)) / d;
    if (kind === 'cross') s += Math.abs(gx - t.x) < 20 * K && Math.abs(t.z - Wd / 2) < 16 * K ? 0.9 : 0;
    if (s > bs) {
      bs = s;
      best = t;
    }
  }
  return best;
}
export function runTime(p, x, z) {
  // from where he is and the way he is going now
  const dx = x - p.x,
    dz = z - p.z,
    d = hyp(dx, dz) || 1e-3,
    v = clamp((p.vx * dx + p.vz * dz) / d, -6, p.spr);
  return d / p.spr + (p.spr - v) / (60 * p.go) + 0.05;
}

// how much sooner than any opponent he is at (x, z)
function margin(S, p, x, z) {
  const t = runTime(p, x, z);
  let m = 9;
  for (let i = 0; i < 11; i++) {
    const o = S.players[(1 - p.team) * 11 + i];
    if (o.st === OK) m = Math.min(m, runTime(o, x, z) - (o.role === 'GK' ? 0.25 : 0.1) - t);
  }
  return m;
}

// A ball into space for r: it is there when he is. (tx, tz) where, T when.
function intoSpace(S, p, r, x, z, kind, code, vm) {
  const D = hyp(x - p.x, z - p.z) - 0.7,
    T = clamp(runTime(r, x, z), rollTime(D, 46), 3);
  kickTo(S, p, { x, z }, kind, r.id, 1, code);
  const b = S.ball,
    v = clamp(rollV(D, T) * (vm > 1 ? 1.06 : 1), 15, 50),
    n = hyp(b.vx, b.vz) || 1;
  b.vx *= v / n;
  b.vz *= v / n;
  if (b.fl) b.fl.timed = true;
}

// style: 1 driven (harder, quicker, further), 2 driven and low (for balls in the air)
// Assisted crossing: from out wide near their goal the ball is aimed at a team-mate in the box, whatever the exact stick direction.
// Stick up / down only says which side of the box is wanted.
export const wide = (p) => Math.abs(oppGoalX(p.team) - p.x) < 34 * K && Math.abs(p.z - Wd / 2) > 13 * K;

function crossTarget(S, p, inp) {
  const gx = oppGoalX(p.team),
    d0 = dir(p.team),
    side = Math.sign(p.z - Wd / 2) || 1;
  const sm = hyp(inp.mx, inp.mz),
    on = sm > 0.25 && (inp.mx * d0) / sm > 0.8 && Math.abs(gx - p.x) < 30 * K, // 골라인 쪽으로 곧장: 달리던 방향일 뿐, 밖으로 올리라는 뜻이 아니다
    aim = sm > 0.25 && !on; // a stick that points somewhere is followed here as well
  const want = Math.abs(inp.mz) > 0.75 && inp.mz * side > 0 ? 1 : Math.abs(inp.mz) > 0.93 ? -1 : 0; // 1 near post, -1 far post
  let best = null,
    bs = -1e9;
  for (let i = 1; i < 11; i++) {
    const t = S.players[p.team * 11 + i];
    if (t === p || t.st === DOWN) continue;
    const x = t.x + t.vx * 0.7,
      z = t.z + t.vz * 0.7,
      gd = Math.abs(gx - x),
      off = (z - Wd / 2) * side;
    if (gd > 24 * K || Math.abs(off) > 17 * K || hyp(t.x - p.x, t.z - p.z) < 7) continue;
    let s =
      Math.min(nearestOpp(S, t).d, 5) * 0.28 -
      Math.abs(gd - 8 * K) / (14 * K) -
      Math.abs(off) / (30 * K) +
      (want * off) / (9 * K);
    const ang = aim
      ? Math.acos(clamp(((x - p.x) * inp.mx + (z - p.z) * inp.mz) / (sm * (hyp(x - p.x, z - p.z) || 1)), -1, 1))
      : 0;
    if (ang > 0.75) continue;
    s -= Math.max(0, ang - 0.42) * 3;
    if (s > bs) {
      bs = s;
      best = t;
    }
  }
  if (best)
    return {
      t: best,
      x: clamp(best.x + best.vx * 0.9, Math.min(gx, gx - d0 * 18 * K), Math.max(gx - d0 * 4 * K, gx - d0 * 18 * K)),
      z: clamp(best.z + best.vz * 0.7, Wd / 2 - 15 * K, Wd / 2 + 15 * K),
    };
  if (aim && Math.abs(Math.atan2(inp.mz, inp.mx) - Math.atan2(Wd / 2 - p.z, gx - d0 * 9 * K - p.x)) > 0.75) return null; // pointed elsewhere: the ordinary way
  // nobody there yet: hang it up in front of goal and send the closest man
  const x = gx - d0 * 9 * K,
    z = Wd / 2 + side * (want || -0.4) * 5 * K,
    id = nearestOutfield(S, p.team, x, z, p.id);
  return id >= 0 ? { t: S.players[id], x, z } : null;
}

export function doPass(S, p, kind, inp, pw = 0, style = 0, own = '') {
  let ax = inp.mx,
    az = inp.mz;
  const m = hyp(ax, az);
  if (m > 0.25) {
    ax /= m;
    az /= m;
  } else {
    ax = p.fx;
    az = p.fz;
  }
  const d0 = dir(p.team),
    vm = (1 + 0.25 * pw) * (style === 1 ? 1.4 : style === 2 ? 1.35 : 1);
  const stick = m > 0.25,
    back = stick && ax * d0 < -0.25; // pulled back on purpose: then the direction decides, not the box
  if (
    wide(p) &&
    !back &&
    (kind === 'cross' ||
      (kind === 'pass' &&
        style === 1 &&
        (!stick ||
          Math.abs(Wd / 2 - p.z) < 1 ||
          Math.abs(Math.atan2(az, ax) - Math.atan2(Wd / 2 - p.z, oppGoalX(p.team) - d0 * 7 * K - p.x)) < 0.5)))
  ) {
    // crossing zone: lofted, low (style 2) or along the ground (style 1)
    const c = crossTarget(S, p, inp);
    if (c) {
      kickTo(
        S,
        p,
        { x: c.x, z: c.z },
        kind,
        c.t.id,
        kind === 'cross' ? (style === 2 ? 1.35 : 1) : 1.35,
        style === 2 ? 'dr' : kind === 'cross' ? 'wh' : 'pi',
      );
      if (S.ball.fl) S.ball.fl.hard = style ? 1 : 0;
      return;
    }
  }
  const code = own
    ? own
    : kind === 'pass'
      ? style === 1
        ? 'pi'
        : 'tk'
      : kind === 'through'
        ? 'in'
        : kind === 'lob'
          ? 'lt'
          : style === 2
            ? 'dr'
            : 'lb';
  let t = pickTarget(S, p, kind, ax, az, pw);
  if (!t && (kind === 'pass' || kind === 'through')) t = pickTarget(S, p, kind, ax, az, pw, true); // nobody that way: the best-placed teammate anywhere
  if (!t) {
    // still nobody: play it into the space, as far as the gauge says
    const far = 22 * K + 34 * pw;
    kickTo(S, p, { x: clamp(p.x + ax * far, 4, L - 4), z: clamp(p.z + az * far, 3, Wd - 3) }, kind, -1, vm, code);
    return;
  }
  const d = hyp(t.x - p.x, t.z - p.z);
  // Nobody stands where the stick points: play it there all the same when somebody of ours can run on to it first.
  const high = kind === 'cross' || kind === 'lob';
  if (stick && ((t.x - p.x) * ax + (t.z - p.z) * az) / d < 0.86) {
    let best = null,
      bs = 0.12;
    for (const R of high ? [14, 19, 25, 32] : [10, 14, 18, 23]) {
      const x = p.x + ax * R * K,
        z = p.z + az * R * K;
      if (x < 3 || x > L - 3 || z < 2 || z > Wd - 2) continue;
      for (let i = 1; i < 11; i++) {
        const q = S.players[p.team * 11 + i];
        if (q === p || q.st !== OK) continue;
        const rt = runTime(q, x, z);
        if (rt > (high ? loftT(R * K) / vm + 0.35 : 1.5)) continue;
        const s = margin(S, q, x, z) - rt * 0.5 - Math.abs(R - (high ? 22 + 10 * pw : kind === 'pass' ? 14 : 18)) * 0.02 + 0.6;
        if (s > bs && margin(S, q, x, z) > 0.05) {
          bs = s;
          best = { q, x, z };
        }
      }
    }
    if (best && high) {
      kickTo(S, p, { x: best.x, z: best.z }, kind, best.q.id, vm, code);
      if (style && S.ball.fl) S.ball.fl.hard = 1;
      best.q.goT = 1.6;
      return;
    }
    if (best) {
      intoSpace(S, p, best.q, best.x, best.z, 'through', code, vm);
      if (style && S.ball.fl) S.ball.fl.hard = 1;
      return;
    }
  }
  const lofted = kind === 'cross' || kind === 'lob';
  const T = lofted ? loftT(d) / vm : d / (passV(kind, d) * vm * 0.8);
  // to feet for a pass, into the space ahead for a through ball; the receiver comes to meet it
  let tx = t.x,
    tz = t.z;
  if (kind === 'pass') {
    const ld = clamp(T, 0.15, 0.9) * 0.5;
    tx += t.vx * ld;
    tz += t.vz * ld;
  } // into the path of a moving receiver
  else if (kind === 'cross') {
    tx += t.vx * T * 0.5;
    tz += t.vz * T * 0.5;
  } else if (kind === 'through') {
    // in front of him, as far as he can be there before anybody else, and no further
    let ux = d0 + ax * 0.5,
      uz = az * 0.5;
    const rv = hyp(t.vx, t.vz);
    if (rv > 4 && t.vx * d0 > -1) {
      ux += (t.vx / rv) * 1.2;
      uz += (t.vz / rv) * 1.2;
    }
    uz += clamp((Wd / 2 - t.z) / Wd, -0.5, 0.5) * 0.3;
    const un = hyp(ux, uz) || 1;
    ux /= un;
    uz /= un;
    let bx = t.x,
      bz = t.z,
      bs = -1e9;
    for (const l of [3, 6, 9, 12, 15, 18, 22, 26]) {
      if (l > 13 + 13 * pw) break;
      const x = t.x + ux * l,
        z = t.z + uz * l;
      if (x < 4 || x > L - 4 || z < 3 || z > Wd - 3) break;
      const rt = runTime(t, x, z),
        late = Math.max(0, rollTime(hyp(x - p.x, z - p.z), 44) - rt),
        s = Math.min(0.5, margin(S, t, x, z) - late) * 2 + l * (0.035 + 0.05 * pw) - Math.max(0, rt - 1.5) * 0.6;
      if (s > bs) {
        bs = s;
        bx = x;
        bz = z;
      }
    }
    intoSpace(S, p, t, bx, bz, 'through', code, vm);
    if (style && S.ball.fl) S.ball.fl.hard = 1;
    t.goT = 1.6;
    return;
  } else {
    // a lobbed one drops where he will be by then, or a step further
    let room = 26;
    for (let i = 0; i < 11; i++) {
      const o = S.players[(1 - p.team) * 11 + i],
        fx = (o.x - t.x) * d0,
        fz = Math.abs(o.z - t.z);
      if (o.st !== DOWN && fx > 0 && fz < 5 + fx * 0.35) room = Math.min(room, fx);
    }
    const run = Math.max(0, t.vx * d0) * T * 0.8 + (5 + 0.2 * d) * (1 + 0.6 * pw) * clamp(room / 18, 0.4, 1.15);
    let ux = d0 + ax * 0.9,
      uz = az * 0.9;
    const un = hyp(ux, uz);
    if (un > 0.3) {
      ux /= un;
      uz /= un;
    } else {
      ux = 0;
      uz = Math.sign(az);
    } // half where the goal is, half where the stick points
    const far = Math.min(run, t.spr * (T + 0.3));
    tx += ux * far;
    tz += uz * far + t.vz * T * 0.4;
  }
  const edge = kind === 'pass' ? 0.8 : 5; // balls into space are kept well inside the lines
  kickTo(S, p, { x: clamp(tx, edge, L - edge), z: clamp(tz, Math.min(edge, 3), Wd - Math.min(edge, 3)) }, kind, t.id, vm, code);
  if (style && S.ball.fl) S.ball.fl.hard = 1;
  if (kind === 'through' || kind === 'lob') t.goT = 1.6;
}

export function nearestOpp(S, p) {
  let bd = 1e9,
    bp = null;
  for (let i = 0; i < 11; i++) {
    const o = S.players[(1 - p.team) * 11 + i];
    const d = hyp(o.x - p.x, o.z - p.z);
    if (d < bd) {
      bd = d;
      bp = o;
    }
  }
  return { d: bd, p: bp };
}
