// Match simulation. Pure logic (no DOM): the host runs it, and tests run it headless.
// Team 0 attacks toward +x (its goal is at x=0), team 1 attacks toward -x.
import { FORMATIONS } from './formations.js?v=7';

// The pitch is K times a real one in every direction (goals and boxes too). Players, their speed and their reach are not scaled,
// so K is how much room there is around each player.
export const K = 1.5;
export const L = 105 * K, Wd = 68 * K, GZ0 = Wd / 2 - 3.66 * K, GZ1 = Wd / 2 + 3.66 * K, GH = 2.44 * K, G = 13, DT = 1 / 60;   // heavier gravity: quicker, flatter arcs like football games
export const MATCH_SECONDS = 180;
export const PHASES = ['kickoff', 'play', 'goal', 'dead', 'end'];
// player states
export const OK = 0, DOWN = 1, SLIDE = 2, HOLD = 3, DIVE = 4, WIND = 5;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const hyp = Math.hypot;
const dir = (t) => (t === 0 ? 1 : -1);
const ownGoalX = (t) => (t === 0 ? 0 : L);
const oppGoalX = (t) => (t === 0 ? L : 0);

// ------------------------------------------------------------------ type chart
let EFF = {};
export function setTypeChart(chart) {
  EFF = {};
  for (const a in chart) { EFF[a] = {}; for (const d in chart[a]) EFF[a][d] = chart[a][d] === 0 ? 0.125 : chart[a][d] / 100; }
}
// The action's assigned type against all of the defender's types (1/4x ... 4x; an immunity counts as 1/8x).
export function typeMult(a, def) {
  let m = 1; const row = EFF[a];
  if (row) for (const d of def) { const e = row[d]; if (e !== undefined) m *= e; }
  return m;
}
export const A_SHOOT = 0, A_PASS = 1, A_CROSS = 2, A_DRIB = 3;
const FXK = { pass: 1, through: 2, cross: 3, lob: 3, shoot: 4, power: 5, finesse: 6, chip: 7 };
// Success chance: the multiplier and the stat ratio scale the odds, not the probability.
export function duelP(base, mult, sa, sd) {
  const ratio = clamp(Math.pow((sa + 40) / (sd + 40), 0.7), 0.45, 2.2);
  const o = (base / (1 - base)) * mult * ratio;
  return o / (1 + o);
}

// ------------------------------------------------------------------ random
function rnd(S) {
  S.rng = (S.rng + 0x6D2B79F5) | 0;
  let t = S.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gauss = (S) => (rnd(S) + rnd(S) + rnd(S) + rnd(S) - 2) * 1.732;

// ------------------------------------------------------------------ setup
// running speeds from the Speed stat (game pace, faster than real life)
export function speedsOf(s) { const q = clamp((s[5] - 20) / 110, 0, 1); return [6.4 + 1.8 * q, 9.4 + 3.0 * q]; }
const loftT = (d) => clamp(0.5 + d / 58, 0.8, 2.0);
const passV = (kind, d) => clamp((kind === 'through' ? 17 : 15) + 0.62 * d, 18, 58);

function mkPlayer(id, team, i, slot, mon) {
  const s = mon.s, sp = speedsOf(s);
  return {
    id, team, i, role: slot.r, hu: slot.u, hv: slot.v,
    x: 0, z: 0, vx: 0, vz: 0, fx: dir(team), fz: 0,
    mid: mon.id, types: mon.t, aty: [0, 1, 2, 3].map((k) => mon.t[(mon.a && mon.a[k]) || 0] || mon.t[0]),
    jog: sp[0], spr: sp[1],
    sho: s[1], pas: s[3], dri: (s[5] + s[0]) / 2, tac: s[2], blk: s[4],
    st: OK, stT: 0, cdT: 0, cdS: 0, skT: 0, fkT: 0, imT: 0, kT: 0, tkQ: 0, slHit: false, pend: null,
    tx: 0, tz: 0, run: false, sprint: false, ph: id * 1.7, dph: 0,
  };
}

export const blankInput = () => ({ mx: 0, mz: 0, spr: false, acts: [] });

// teams: [{ f: '4-4-2', mons: [{id,t,s,ht} x11] }, ...]
export function createMatch(teams, seed = 1) {
  const S = {
    tick: 0, time: MATCH_SECONDS, phase: 'kickoff', phaseT: 2.2, score: [0, 0], rng: seed | 0,
    ball: { x: L / 2, y: 0, z: Wd / 2, vx: 0, vy: 0, vz: 0, owner: -1, lastTeam: 0, lastKicker: -1, kickT: 0, fl: null },
    players: [], ctrl: [0, 11], inp: [blankInput(), blankInput()], buf: [null, null], ev: [], restart: null, kick: 0,
    stats: { shots: [0, 0], onT: [0, 0], pass: [0, 0], passOk: [0, 0], tk: [0, 0], tkWon: [0, 0], cross: [0, 0], crossOk: [0, 0], blocks: [0, 0], saves: [0, 0], ints: [0, 0], poss: [0, 0], how: {} },
  };
  for (let t = 0; t < 2; t++) {
    const slots = FORMATIONS[teams[t].f] || FORMATIONS['4-4-2'];
    for (let i = 0; i < 11; i++) S.players.push(mkPlayer(t * 11 + i, t, i, slots[i], teams[t].mons[i]));
  }
  placeKickoff(S, 0);
  return S;
}

function homeXZ(p, half) {
  const u = half ? Math.min(p.hu, 0.47) : p.hu;
  return p.team === 0 ? [u * L, p.hv * Wd] : [L - u * L, Wd - p.hv * Wd];
}

function placeKickoff(S, team) {
  const b = S.ball;
  for (const p of S.players) {
    const [x, z] = homeXZ(p, true);
    p.x = x; p.z = z; p.vx = p.vz = 0; p.fx = dir(p.team); p.fz = 0;
    p.st = OK; p.stT = 0; p.cdT = p.cdS = p.skT = p.fkT = p.imT = p.kT = p.tkQ = 0; p.pend = null; p.sprint = false;
    // keep the defending side out of the centre circle
    if (p.team !== team) { const d = hyp(p.x - L / 2, p.z - Wd / 2); if (d < 10 * K) { p.x = L / 2 - dir(p.team) * (10 * K + 0.5); } }
  }
  // two most advanced players of the kicking team take the kick-off
  const mine = S.players.filter((p) => p.team === team && p.role !== 'GK').sort((a, c) => c.hu - a.hu);
  const k = mine[0], k2 = mine[1];
  k.x = L / 2 - dir(team) * 0.5; k.z = Wd / 2;
  k2.x = L / 2 - dir(team) * 1.5; k2.z = Wd / 2 + 7;
  b.x = L / 2; b.y = 0; b.z = Wd / 2; b.vx = b.vy = b.vz = 0; b.fl = null; b.owner = k.id; b.lastTeam = team; b.lastKicker = -1; b.kickT = 0;
  S.ctrl[team] = k.id;
  S.ctrl[1 - team] = nearestOutfield(S, 1 - team, b.x, b.z, -1);
  S.kick = team;
}

function nearestOutfield(S, team, x, z, except) {
  let best = -1, bd = 1e9;
  for (let i = 1; i < 11; i++) {
    const p = S.players[team * 11 + i];
    if (p.id === except || p.st === DOWN) continue;
    const d = hyp(p.x - x, p.z - z);
    if (d < bd) { bd = d; best = p.id; }
  }
  return best < 0 ? team * 11 + 1 : best;
}

// ------------------------------------------------------------------ possession changes
function control(S, p) {
  const b = S.ball;
  if (b.fl && (b.fl.k === 'pass' || b.fl.k === 'through') && b.fl.team === p.team) S.stats.passOk[p.team]++;
  if (b.fl && (b.fl.k === 'cross' || b.fl.k === 'lob') && b.fl.team === p.team) S.stats.crossOk[p.team]++;
  b.owner = p.id; b.fl = null; b.y = 0; b.vy = 0; b.lastTeam = p.team; b.lastKicker = -1;
  p.imT = 0.35;
  if (p.role === 'GK') { p.st = HOLD; p.stT = 0.9; p.vx = p.vz = 0; }
  else S.ctrl[p.team] = p.id;
  // the other side follows with whoever is closest
  const o = 1 - p.team, cur = S.players[S.ctrl[o]];
  const near = nearestOutfield(S, o, p.x, p.z, -1);
  if (cur.st === DOWN || hyp(cur.x - p.x, cur.z - p.z) > hyp(S.players[near].x - p.x, S.players[near].z - p.z) + 5) S.ctrl[o] = near;
}

function setLoose(S, team, kicker) {
  const b = S.ball;
  b.owner = -1; b.fl = null; b.lastTeam = team; b.lastKicker = kicker; b.kickT = 0.2;
  for (let t = 0; t < 2; t++) {
    const cur = S.players[S.ctrl[t]];
    const near = nearestOutfield(S, t, b.x + b.vx * 0.4, b.z + b.vz * 0.4, -1);
    if (cur.st !== OK || near !== cur.id) S.ctrl[t] = near;
  }
}

// ------------------------------------------------------------------ kicking
function kickTo(S, p, tp, kind, to, vm = 1) {
  const b = S.ball, dx = tp.x - p.x, dz = tp.z - p.z, d = hyp(dx, dz) || 1;
  const ux = dx / d, uz = dz / d;
  b.owner = -1; b.x = p.x + ux * 0.7; b.z = p.z + uz * 0.7; b.y = 0.05;
  const lofted = kind === 'cross' || kind === 'lob' || kind === 'clear';
  if (lofted) {
    const T = loftT(d) / vm;
    b.vx = (tp.x - b.x) / T; b.vz = (tp.z - b.z) / T; b.vy = G * T / 2;
  } else {
    const v0 = passV(kind, d) * vm;
    b.vx = ux * v0; b.vz = uz * v0; b.vy = 0;
  }
  const ty = kind === 'clear' ? 0 : p.aty[lofted ? A_CROSS : A_PASS];
  b.fl = { k: kind, team: p.team, by: p.id, to, tp: { x: tp.x, z: tp.z }, air: lofted, rolled: {}, t: 0, fx: ty ? ty | (FXK[kind] << 5) : 0 };
  b.lastTeam = p.team; b.lastKicker = p.id; b.kickT = 0.3;
  p.fx = ux; p.fz = uz; p.kT = 0.16; p.vx *= 0.5; p.vz *= 0.5; p.skT = p.fkT = 0;
  if (p.st === HOLD) { p.st = OK; p.stT = 0; }
  if (kind === 'pass' || kind === 'through') S.stats.pass[p.team]++;
  if (kind === 'cross' || kind === 'lob') S.stats.cross[p.team]++;
  S.ev.push(['k', kind, ty, p.id]);
  if (to >= 0 && S.players[to].role !== 'GK') S.ctrl[p.team] = to;
  // defenders: follow the ball to where it is going
  const o = 1 - p.team;
  if (S.players[S.ctrl[o]].st !== OK || kind !== 'clear') {
    const near = nearestOutfield(S, o, tp.x, tp.z, -1), cur = S.players[S.ctrl[o]];
    if (cur.st !== OK || hyp(cur.x - tp.x, cur.z - tp.z) > hyp(S.players[near].x - tp.x, S.players[near].z - tp.z) + 6) S.ctrl[o] = near;
  }
}

// pw: how long the button was held (0..1). null when the caller has no gauge (the stand-in player): the usual distance is preferred then.
function pickTarget(S, p, kind, ax, az, pw, any) {
  const d0 = dir(p.team), gx = oppGoalX(p.team);
  const ideal = pw === null ? (kind === 'pass' ? 14 : kind === 'through' ? 22 : 28) * K : kind === 'pass' ? 8 + 58 * pw : kind === 'through' ? 14 + 62 * pw : 22 + 58 * pw;
  const maxD = (kind === 'pass' ? 42 : 62) * K, dw = (kind === 'pass' ? 18 : 30) * K * (pw === null ? 1 : 0.6);
  let best = null, bs = -1e9;
  for (let i = 0; i < 11; i++) {
    const t = S.players[p.team * 11 + i];
    if (t === p || t.st === DOWN) continue;
    const dx = t.x - p.x, dz = t.z - p.z, d = hyp(dx, dz);
    if (d < 3.5 || d > maxD) continue;
    const ang = Math.acos(clamp((dx * ax + dz * az) / d, -1, 1));
    if (!any && ang > 1.45) continue;
    let s = -ang * 2.3 - Math.abs(d - ideal) / dw;
    if (t.role === 'GK') s -= kind === 'pass' ? 0.8 : 5;
    if (kind === 'through' || kind === 'lob') s += 0.7 * (d0 * dx) / d;
    if (kind === 'cross') s += Math.abs(gx - t.x) < 20 * K && Math.abs(t.z - Wd / 2) < 16 * K ? 0.9 : 0;
    if (s > bs) { bs = s; best = t; }
  }
  return best;
}

function doPass(S, p, kind, inp, pw = null) {
  let ax = inp.mx, az = inp.mz; const m = hyp(ax, az);
  if (m > 0.25) { ax /= m; az /= m; } else { ax = p.fx; az = p.fz; }
  const d0 = dir(p.team), vm = pw === null ? 1 : 0.9 + 0.25 * pw;
  let t = pickTarget(S, p, kind, ax, az, pw);
  if (!t && (kind === 'pass' || kind === 'through')) t = pickTarget(S, p, kind, ax, az, pw, true);   // nobody that way: the best-placed teammate anywhere
  if (!t) { // still nobody: play it into the space, as far as the gauge says
    const far = pw === null ? 22 * K : 12 + 55 * pw;
    kickTo(S, p, { x: clamp(p.x + ax * far, 4, L - 4), z: clamp(p.z + az * far, 3, Wd - 3) }, kind, -1, vm);
    return;
  }
  const d = hyp(t.x - p.x, t.z - p.z);
  const lofted = kind === 'cross' || kind === 'lob';
  const T = lofted ? loftT(d) / vm : d / (passV(kind, d) * vm * 0.85);
  // to feet for a pass, into the space ahead for a through ball; the receiver comes to meet it
  let tx = t.x, tz = t.z;
  if (kind === 'pass') { tx += t.vx * 0.2; tz += t.vz * 0.2; }
  else if (kind === 'cross') { tx += t.vx * T * 0.5; tz += t.vz * T * 0.5; }
  else { tx += t.vx * T * 0.8 + d0 * (5 + 0.2 * d) * (pw === null ? 1 : 0.6 + 0.9 * pw); tz += t.vz * T * 0.8 + clamp((Wd / 2 - tz) * 0.12, -3 * K, 3 * K); }
  const edge = kind === 'pass' ? 0.8 : 5;          // balls into space are kept well inside the lines
  kickTo(S, p, { x: clamp(tx, edge, L - edge), z: clamp(tz, Math.min(edge, 3), Wd - Math.min(edge, 3)) }, kind, t.id, vm);
}

function nearestOpp(S, p) {
  let bd = 1e9, bp = null;
  for (let i = 0; i < 11; i++) {
    const o = S.players[(1 - p.team) * 11 + i];
    const d = hyp(o.x - p.x, o.z - p.z);
    if (d < bd) { bd = d; bp = o; }
  }
  return { d: bd, p: bp };
}

// chance to score with the keeper to beat, same types and stats (1x)
function goalBase(dist) {
  const d = dist / K, T = [[5, 0.68], [9, 0.58], [12, 0.47], [16.5, 0.36], [22, 0.20], [30, 0.10], [40, 0.04]];   // distances as on a real pitch
  if (d <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++) if (d <= T[i][0]) { const a = T[i - 1], c = T[i]; return a[1] + (c[1] - a[1]) * (d - a[0]) / (c[0] - a[0]); }
  return 0.03;
}

function doShot(S, p, sub, inp, pw = null) {
  const b = S.ball, t = p.team, d0 = dir(t), gx = oppGoalX(t), gk = S.players[(1 - t) * 11];
  const dxg = Math.abs(gx - p.x), d = hyp(dxg, Wd / 2 - p.z);
  const q = clamp((p.sho - 20) / 110, 0, 1);
  // which side of the goal
  let side = Math.abs(inp.mz) > 0.3 ? Math.sign(inp.mz) : (Math.abs(gk.z - Wd / 2) > 0.25 ? -Math.sign(gk.z - Wd / 2) : (rnd(S) < 0.5 ? -1 : 1));
  let aimZ = Wd / 2 + side * 2.85 * K;
  const press = nearestOpp(S, p).d < 1.8;
  const errDeg = ({ shoot: 2.1, power: 3.0, finesse: 1.6, chip: 2.4 })[sub] * (1.3 - 0.6 * q) * (press ? 1.3 : 1) * (p.sprint ? 1.2 : 1) * (1 + d / (70 * K));
  const tanE = Math.tan(errDeg * Math.PI / 180);
  aimZ += gauss(S) * d * tanE;
  let aimY = (sub === 'chip' ? 1.2 + rnd(S) * 0.9 : sub === 'power' ? 0.5 + rnd(S) * 1.5 : sub === 'finesse' ? 0.8 + rnd(S) * 1.1 : 0.3 + rnd(S) * 1.2) * K;
  aimY += Math.abs(gauss(S)) * d * tanE * (sub === 'power' ? 0.9 : 0.45);
  // the gauge: a soft shot stays low and slow, a full one flies, and past about 85% it starts to clear the bar
  let vm = 1;
  if (pw !== null && sub !== 'chip') {
    vm = 0.72 + 0.4 * pw;
    aimY *= 0.6 + 0.6 * pw;
    const over = sub === 'power' ? 0.75 : sub === 'finesse' ? 0.9 : 0.85;
    if (pw > over) aimY += (pw - over) / (1 - over) * GH * (0.5 + rnd(S));
  }
  const onTarget = aimZ > GZ0 + 0.03 && aimZ < GZ1 - 0.03 && aimY < GH - 0.03;

  // let go of the ball
  const tx = gx - b.x, tz = aimZ - b.z, dh = hyp(tx, tz) || 1;
  const vh = (sub === 'power' ? 54 : sub === 'finesse' ? 38 : sub === 'chip' ? 20 + d * 0.3 : 44) * vm;
  const T = dh / vh;
  b.owner = -1; b.y = 0.05;
  b.vx = tx / dh * vh; b.vz = tz / dh * vh; b.vy = (aimY - b.y) / T + 0.5 * G * T;
  let curve = null;
  if (sub === 'finesse') { // starts outside the post and bends back in
    const c = 11 * (aimZ > Wd / 2 ? -1 : 1), nx = -tz / dh, nz = tx / dh, sgn = nz * c > 0 ? 1 : -1, a = Math.abs(c) * sgn;
    b.vx -= nx * a * T / 2; b.vz -= nz * a * T / 2;
    curve = { x: nx * a, z: nz * a };
  }
  b.lastTeam = t; b.lastKicker = p.id; b.kickT = 0.35;
  p.fx = tx / dh; p.fz = tz / dh; p.kT = 0.3; p.vx *= 0.3; p.vz *= 0.3; p.skT = p.fkT = 0;
  S.stats.shots[t]++;
  const ty = p.aty[A_SHOOT];
  S.ev.push(['k', sub, ty, p.id]);
  b.fl = { k: 'shot', sub, team: t, by: p.id, to: -1, tp: { x: gx, z: aimZ }, air: false, rolled: {}, t: 0, out: 'miss', done: false, curve, fx: ty | (FXK[sub] << 5) };

  // defenders in the way try to block
  const blockBase = ({ shoot: 0.76, power: 0.66, finesse: 0.80, chip: 0.90 })[sub];
  let tried = 0;
  for (let i = 1; i < 11 && tried < 2; i++) {
    const o = S.players[(1 - t) * 11 + i];
    if (o.st !== OK) continue;
    const ox = o.x - p.x, oz = o.z - p.z, along = ox * p.fx + oz * p.fz, perp = Math.abs(ox * p.fz - oz * p.fx);
    if (along < 0.4 || along > 8 || perp > 0.95) continue;
    tried++;
    if (rnd(S) > duelP(blockBase, typeMult(ty, o.types), p.sho, o.blk)) {
      S.stats.blocks[o.team]++;
      S.ev.push(['b', o.id, o.types[0]]);
      b.x = o.x - d0 * 0.3; b.z = o.z; b.y = 0.6;
      const a = rnd(S) * Math.PI * 2, sp = 5 + rnd(S) * 5;
      b.vx = Math.cos(a) * sp - d0 * 3; b.vz = Math.sin(a) * sp; b.vy = 3 + rnd(S) * 3;
      setLoose(S, o.team, o.id);
      return;
    }
  }
  if (!onTarget) return;
  S.stats.onT[t]++;
  // the keeper
  let base = goalBase(d);
  const ang = Math.atan2(Math.abs(Wd / 2 - p.z), Math.max(dxg, 0.5));
  base *= Math.max(0.35, Math.pow(Math.cos(ang), 1.2));
  let odds = base / (1 - base);
  const gkOut = Math.abs(gk.x - ownGoalX(1 - t));
  if (sub === 'power') odds *= d > 18 * K ? 1.6 : 1.1;
  else if (sub === 'finesse') odds *= (d > 9 * K && d < 23 * K && ang > 0.26) ? 1.4 : 1.0;
  else if (sub === 'chip') odds *= gkOut > 3.5 * K ? 1.9 : 0.45;
  if (pw !== null) { // too soft for the distance is easy to hold; struck properly it is harder to stop
    if (sub === 'chip') odds *= clamp(1.15 - 1.5 * Math.abs(pw - 0.5), 0.4, 1.15);
    else { const need = clamp(d / (45 * K), 0.2, 0.75); odds *= pw < need ? 0.35 + 0.65 * pw / need : 1 + 0.25 * Math.min(1, (pw - need) / 0.3); }
  }
  if (press) odds *= 0.8;
  if (gk.st === DOWN) odds *= 12;
  base = clamp(odds / (1 + odds), 0.02, 0.97);
  b.fl.out = rnd(S) < duelP(base, typeMult(ty, gk.types), p.sho, gk.blk) ? 'goal' : 'save';
}

// ------------------------------------------------------------------ duels on the ball carrier
function tackle(S, def, own, kind) {
  const b = S.ball;
  if (own.imT > 0 || own.st === HOLD) return;
  let base = kind === 'slide' ? 0.30 : kind === 'lunge' ? 0.36 : kind === 'gk' ? 0.40 : 0.44;   // carrier keeps it (a tackle timed by hand is a little better than the automatic one)
  if (own.sprint) base -= 0.08;
  if (own.st === WIND) base -= 0.15;
  if (own.skT > 0) base = Math.max(base, 0.74); else if (own.fkT > 0) base = Math.max(base, 0.68);
  const bx = def.x - own.x, bz = def.z - own.z, dd = hyp(bx, bz) || 1;
  if ((bx * own.fx + bz * own.fz) / dd < -0.4) base += 0.08;       // from behind is harder
  base = clamp(base, 0.08, 0.92);
  const keep = rnd(S) < duelP(base, typeMult(own.aty[A_DRIB], def.types), own.dri, def.tac);
  S.stats.tk[def.team]++;
  S.ev.push(['t', keep ? own.id : def.id, keep ? own.aty[A_DRIB] : def.types[0]]);
  if (keep) {
    def.st = DOWN; def.stT = kind === 'slide' ? 1.1 : kind === 'gk' ? 0.9 : 0.55; def.cdT = 1.3; def.vx *= 0.3; def.vz *= 0.3;
    own.imT = 0.45;                 // beaten: the carrier gets a moment before the next challenge
    return;
  }
  S.stats.tkWon[def.team]++;
  own.st = DOWN; own.stT = 0.55; own.skT = own.fkT = 0; own.pend = null; own.vx *= 0.3; own.vz *= 0.3;
  def.cdT = 0.6;
  if (kind === 'slide') {
    b.vx = def.fx * 7 + (rnd(S) - 0.5) * 3; b.vz = def.fz * 7 + (rnd(S) - 0.5) * 3; b.vy = 1.5;
    setLoose(S, def.team, def.id);
  } else control(S, def);
}

// Step in and go for the ball: the duel decides who comes away with it.
function standTackle(S, p, own, kind) {
  const dx = own.x - p.x, dz = own.z - p.z, d = hyp(dx, dz) || 1, step = Math.max(0, d - 0.9);
  p.x += dx / d * step; p.z += dz / d * step; p.fx = dx / d; p.fz = dz / d;
  tackle(S, p, own, kind);
}

function autoTackles(S) {
  const b = S.ball;
  if (b.owner < 0) return;
  const own = S.players[b.owner];
  if (own.st === HOLD) return;
  for (let i = 0; i < 11; i++) {
    const q = S.players[(1 - own.team) * 11 + i];
    if (b.owner !== own.id) return;
    if (q.st === SLIDE) {
      if (!q.slHit && hyp(q.x - b.x, q.z - b.z) < 1.25) { q.slHit = true; tackle(S, q, own, 'slide'); }
      continue;
    }
    if (q.st !== OK || q.cdT > 0 || own.imT > 0) continue;
    // Close enough: a standing tackle goes in by itself. The player chasing with sprint held lunges from a step away,
    // and so does one whose tackle was asked for a moment too early.
    const asked = q.tkQ > 0, keen = asked || (q.id === S.ctrl[q.team] && S.inp[q.team].spr);
    const reach = q.role === 'GK' ? 1.55 : asked ? 2.6 : keen ? 2.0 : 1.2;
    if (hyp(q.x - own.x, q.z - own.z) < reach || hyp(q.x - b.x, q.z - b.z) < reach * 0.8) { q.tkQ = 0; standTackle(S, q, own, q.role === 'GK' ? 'gk' : asked ? 'lunge' : 'auto'); }
  }
}

// ------------------------------------------------------------------ player actions (from the pad)
// B1 pass / B1u cross, B2 through / B2u lobbed through, B3 shoot / B3u chip / B3r power / B3d finesse / B3l fake, S = tap on sprint
function handleAct(S, t, raw) {
  const cut = raw.indexOf(':'), act = cut < 0 ? raw : raw.slice(0, cut);
  let pw = null;                                   // the gauge, 0..1, when the pad sent one ("B3:72")
  if (cut >= 0) { const v = Number(raw.slice(cut + 1)); if (Number.isFinite(v)) pw = clamp(v / 100, 0, 1); }
  const p = S.players[S.ctrl[t]], b = S.ball, inp = S.inp[t];
  if (p.st !== OK) return;
  const has = b.owner === p.id;
  if (!has && b.owner < 0 && b.fl && b.fl.team === t && b.fl.to === p.id && act !== 'S') { S.buf[t] = { act: raw, ttl: 0.9, mx: inp.mx, mz: inp.mz }; return; }
  if (has) {
    switch (act) {
      case 'B1': doPass(S, p, 'pass', inp, pw); break;
      case 'B1u': doPass(S, p, 'cross', inp, pw); break;
      case 'B2': doPass(S, p, 'through', inp, pw); break;
      case 'B2u': doPass(S, p, 'lob', inp, pw); break;
      case 'B3': doShot(S, p, 'shoot', inp, pw); break;
      case 'B3u': doShot(S, p, 'chip', inp, pw); break;
      case 'B3d': doShot(S, p, 'finesse', inp, pw); break;
      case 'B3r': p.st = WIND; p.stT = 0.26; p.pend = { mx: inp.mx, mz: inp.mz, pw }; p.vx *= 0.3; p.vz *= 0.3; break;
      case 'B3l': if (p.cdS <= 0) fake(S, p); break;
      case 'S': if (p.cdS <= 0) skill(S, p, inp); break;
    }
    return;
  }
  // without the ball: defend
  const own = b.owner >= 0 ? S.players[b.owner] : null;
  if (act === 'B1') { // switch player
    const next = nearestOutfield(S, t, b.x, b.z, p.id);
    if (next >= 0) S.ctrl[t] = next;
  } else if (act === 'S') { // standing tackle with a lunge
    if (p.cdT > 0) return;
    if (own && own.team !== t && hyp(own.x - p.x, own.z - p.z) < 2.6) {
      if (own.imT > 0) p.tkQ = 0.5;               // he has only just got the ball: go in the moment he can be challenged
      else standTackle(S, p, own, 'lunge');
    } else { p.st = DOWN; p.stT = 0.28; p.cdT = 0.5; }
  } else if (act === 'B3' || act === 'B3u' || act === 'B3d' || act === 'B3l' || act === 'B3r') { // sliding tackle
    if (p.cdT > 0) return;
    let fx = p.fx, fz = p.fz;
    if (own && own.team !== t && hyp(own.x - p.x, own.z - p.z) < 5) { const dx = b.x - p.x, dz = b.z - p.z, d = hyp(dx, dz) || 1; fx = dx / d; fz = dz / d; }
    p.st = SLIDE; p.stT = 0.45; p.slHit = false; p.cdT = 1.3; p.vx = fx * 15; p.vz = fz * 15; p.fx = fx; p.fz = fz;
  }
}

function skill(S, p, inp) {
  let ax = inp.mx, az = inp.mz; const m = hyp(ax, az);
  if (m > 0.25) { ax /= m; az /= m; } else { ax = p.fx; az = p.fz; }
  p.skT = 0.5; p.cdS = 1.4; p.vx += ax * 5; p.vz += az * 5;
  S.ev.push(['s', p.id, p.aty[A_DRIB]]);
}

function fake(S, p) {
  p.fkT = 0.45; p.cdS = 1.5; p.vx *= 0.25; p.vz *= 0.25;
  for (let i = 1; i < 11; i++) {
    const o = S.players[(1 - p.team) * 11 + i];
    if (o.st !== OK || hyp(o.x - p.x, o.z - p.z) > 3.4) continue;
    if (rnd(S) < duelP(0.5, typeMult(p.aty[A_DRIB], o.types), p.dri, o.tac)) { o.st = DOWN; o.stT = 0.5; o.cdT = 0.9; }
  }
  S.ev.push(['s', p.id, p.aty[A_DRIB]]);
}

// ------------------------------------------------------------------ AI
const KX = { DF: 0.62, MF: 0.70, FW: 0.66 }, KZ = { DF: 0.42, MF: 0.36, FW: 0.30 };
const PUSH = { DF: 6 * K, MF: 10 * K, FW: 13 * K }, PULL = { DF: 3 * K, MF: 6 * K, FW: 5 * K };
const MINX = { DF: 8 * K, MF: 14 * K, FW: 28 * K }, MAXX = { DF: 70 * K, MF: 88 * K, FW: 99 * K };

function computeAI(S) {
  const b = S.ball, P = S.players, own = b.owner >= 0 ? P[b.owner] : null;
  const poss = own ? own.team : (b.fl ? b.fl.team : b.lastTeam);
  let px = b.x + b.vx * 0.35, pz = b.z + b.vz * 0.35;
  if (b.fl && b.fl.air) { px = b.fl.tp.x; pz = b.fl.tp.z; }
  for (let t = 0; t < 2; t++) {
    const atk = poss === t, d0 = dir(t);
    const bxT = t === 0 ? b.x : L - b.x, bzT = t === 0 ? b.z : Wd - b.z;
    for (let i = 1; i < 11; i++) {
      const p = P[t * 11 + i], R = p.role;
      let tX = p.hu * L + (bxT - L / 2) * KX[R] + (atk ? PUSH[R] : -PULL[R]);
      if (R === 'FW') { if (atk) tX = Math.max(tX, Math.min(bxT + (10 + 5 * Math.sin(S.tick / 70 + p.ph)) * K, 96 * K)); tX = Math.min(tX, bxT + 28 * K); }
      if (R === 'DF' && !atk) tX = Math.min(tX, Math.max(bxT - 6 * K, 9 * K));
      tX = clamp(tX, MINX[R], MAXX[R]);
      let tZ = p.hv * Wd + (bzT - Wd / 2) * KZ[R] + 1.8 * K * Math.sin(S.tick / 95 + p.ph * 2);
      let wx = t === 0 ? tX : L - tX, wz = t === 0 ? tZ : Wd - tZ;
      if (!atk) { // lean toward the nearest attacker, staying goal side
        let bd = 9 * K, bo = null;
        for (let j = 1; j < 11; j++) { const o = P[(1 - t) * 11 + j]; const dd = hyp(o.x - wx, o.z - wz); if (dd < bd) { bd = dd; bo = o; } }
        if (bo) { wx += (bo.x - d0 * 2 - wx) * 0.4; wz += (bo.z - wz) * 0.4; }
      }
      p.tx = clamp(wx, 1, L - 1); p.tz = clamp(wz, 1.5, Wd - 1.5);
      p.run = hyp(p.tx - p.x, p.tz - p.z) > 10;
    }
    // someone always goes to the ball / presses the carrier
    if (!own || own.team !== t) {
      let cid = -1;
      if (b.fl && b.fl.team === t && b.fl.to >= 0) cid = -1;
      else cid = nearestOutfield(S, t, own ? own.x : px, own ? own.z : pz, S.ctrl[t]);
      if (cid >= 0) {
        const p = P[cid];
        if (own) {
          const gx = ownGoalX(t), vx = gx - own.x, vz = Wd / 2 - own.z, n = hyp(vx, vz) || 1;
          p.tx = own.x + vx / n * 0.8; p.tz = own.z + vz / n * 0.8; p.run = hyp(p.tx - p.x, p.tz - p.z) > 2;
        } else { p.tx = px; p.tz = pz; p.run = true; }
      }
    }
    // support the carrier: one option ahead, one square
    if (own && own.team === t) {
      const near = [];
      for (let i = 1; i < 11; i++) { const p = P[t * 11 + i]; if (p !== own && p.st === OK) near.push(p); }
      near.sort((a, c) => hyp(a.x - own.x, a.z - own.z) - hyp(c.x - own.x, c.z - own.z));
      if (near[0]) { const s = near[0].z >= own.z ? 1 : -1; near[0].tx = clamp(own.x + d0 * 10 * K, 3, L - 3); near[0].tz = clamp(own.z + s * 8 * K, 3, Wd - 3); }
      if (near[1]) { const s = near[1].z >= own.z ? 1 : -1; near[1].tx = clamp(own.x - d0 * 2 * K, 3, L - 3); near[1].tz = clamp(own.z + s * 11 * K, 3, Wd - 3); }
    }
    // the receiver goes to meet the pass
    if (b.fl && b.fl.team === t && b.fl.to >= 0 && b.owner < 0) {
      const p = P[b.fl.to];
      if (b.fl.air || b.fl.k === 'through') {
        const far = hyp(b.x - p.x, b.z - p.z) > 8 || b.fl.air;
        p.tx = far ? b.fl.tp.x : b.x; p.tz = far ? b.fl.tp.z : b.z;
      } else {
        const s = hyp(b.vx, b.vz);
        if (s < 3) { p.tx = b.x; p.tz = b.z; } else { const k = Math.max(0, ((p.x - b.x) * b.vx + (p.z - b.z) * b.vz) / (s * s)); p.tx = b.x + b.vx * k; p.tz = b.z + b.vz * k; }
      }
      p.run = true;
    }
    gkAI(S, P[t * 11]);
  }
}

function gkAI(S, gk) {
  if (gk.st !== OK) return;
  const t = gk.team, d0 = dir(t), gx = ownGoalX(t), b = S.ball, P = S.players;
  const own = b.owner >= 0 ? P[b.owner] : null;
  const dist = hyp(b.x - gx, b.z - Wd / 2) || 1;
  const r = clamp(dist * 0.10, 1.0 * K, 5.0 * K);
  let tx = gx + (b.x - gx) / dist * r, tz = clamp(Wd / 2 + (b.z - Wd / 2) / dist * r, GZ0 - 1.2, GZ1 + 1.2), run = false;
  if (Math.abs(tx - gx) < 1.0) tx = gx + d0 * 1.0;
  if (own && own.team !== t) {
    const od = hyp(own.x - gx, own.z - Wd / 2);
    if (od < 15 * K && Math.abs(own.z - Wd / 2) < 16 * K) { // one on one: come out
      let nd = 1e9;
      for (let i = 1; i < 11; i++) { const q = P[t * 11 + i]; if (q.st !== DOWN) nd = Math.min(nd, hyp(q.x - own.x, q.z - own.z)); }
      if (nd > 4) { const rr = Math.min(od - 1.0, 11 * K); tx = gx + (own.x - gx) / od * rr; tz = Wd / 2 + (own.z - Wd / 2) / od * rr; run = true; }
    }
  } else if (!own && !(b.fl && b.fl.k === 'shot')) {
    const px = b.fl && b.fl.air ? b.fl.tp.x : b.x + b.vx * 0.4, pz = b.fl && b.fl.air ? b.fl.tp.z : b.z + b.vz * 0.4;
    const tHit = Math.abs(b.vx) > 1.5 && (gx - b.x) * b.vx > 0 ? (gx - b.x) / b.vx : -1, zHit = b.z + b.vz * tHit;
    if (tHit > 0 && tHit < 1.8 && zHit > GZ0 - 2 && zHit < GZ1 + 2) { tx = gx + d0 * 1.2; tz = clamp(zHit, GZ0, GZ1); run = true; }   // heading for the goal mouth: get in the way
    else
    if (Math.abs(px - gx) < 15.5 * K && Math.abs(pz - Wd / 2) < 19 * K) { // loose in the box and the keeper is first
      const dg = hyp(px - gk.x, pz - gk.z); let nearer = false;
      for (const q of P) { if (q === gk || q.st === DOWN) continue; if (hyp(px - q.x, pz - q.z) < dg - 0.5) { nearer = true; break; } }
      if (!nearer) { tx = px; tz = pz; run = true; }
    }
  }
  gk.tx = tx; gk.tz = tz; gk.run = run;
}

function gkDistribute(S, gk) {
  const P = S.players, t = gk.team, d0 = dir(t);
  let best = null, bs = -1e9;
  for (let i = 1; i < 11; i++) {
    const p = P[t * 11 + i], d = hyp(p.x - gk.x, p.z - gk.z);
    if (d < 8 * K || d > 48 * K) continue;
    const s = Math.min(nearestOpp(S, p).d / K, 12) - Math.abs(d / K - 22) / 10 + 0.05 * d0 * (p.x - gk.x) / K;
    if (s > bs) { bs = s; best = p; }
  }
  gk.st = OK; gk.stT = 0;
  if (!best) { kickTo(S, gk, { x: gk.x + d0 * 35 * K, z: Wd / 2 }, 'clear', -1); return; }
  const d = hyp(best.x - gk.x, best.z - gk.z);
  kickTo(S, gk, { x: best.x, z: best.z }, d > 30 * K ? 'cross' : 'pass', best.id);
}

// ------------------------------------------------------------------ movement
function steer(p, tvx, tvz, acc) {
  let ax = tvx - p.vx, az = tvz - p.vz; const a = hyp(ax, az);
  if (a > acc) { ax *= acc / a; az *= acc / a; }
  p.vx += ax; p.vz += az;
}

// Where a runner at speed v can meet something moving from (x, z) at (vx, vz).
const CHASE = 1.04;
function meetPoint(p, x, z, vx, vz, v) {
  const rx = x - p.x, rz = z - p.z, a = vx * vx + vz * vz - v * v, bq = 2 * (rx * vx + rz * vz), c = rx * rx + rz * rz;
  let t = -1;
  if (Math.abs(a) < 1e-3) { if (bq < -1e-6) t = -c / bq; }
  else {
    const disc = bq * bq - 4 * a * c;
    if (disc >= 0) { const q = Math.sqrt(disc), t1 = (-bq - q) / (2 * a), t2 = (-bq + q) / (2 * a); t = Math.min(t1 > 0 ? t1 : 1e9, t2 > 0 ? t2 : 1e9); if (t > 1e8) t = -1; }
  }
  if (t < 0 || t > 1.6) t = Math.min(1.6, Math.sqrt(c) / v);        // cannot cut it off: run for where it will be shortly
  return [clamp(x + vx * t, 0.5, L - 0.5), clamp(z + vz * t, 0.5, Wd - 0.5)];
}

function shouldAssist(S, p) {
  const b = S.ball;
  if (b.owner >= 0) return false;
  if (b.fl && b.fl.k === 'shot') return false;
  if (b.fl && b.fl.team === p.team) return b.fl.to === p.id;   // run onto a pass meant for this player
  return true;                                                  // loose ball: go and get it
}

function movePlayers(S, dt) {
  const b = S.ball, P = S.players;
  for (const p of P) {
    if (p.st === DOWN || p.st === HOLD || p.st === WIND || p.st === DIVE) { p.vx *= 0.82; p.vz *= 0.82; p.sprint = false; }
    else if (p.st === SLIDE) { p.vx *= 0.965; p.vz *= 0.965; p.sprint = false; }
    else {
      const has = b.owner === p.id;
      const human = p.id === S.ctrl[p.team];
      const inp = S.inp[p.team];
      const m = human ? hyp(inp.mx, inp.mz) : 0;
      const own = b.owner >= 0 ? P[b.owner] : null;
      const coming = b.owner < 0 && b.fl && b.fl.team === p.team && b.fl.to === p.id;        // a pass on its way to this player
      // Defending with sprint held: the player goes after the ball by himself, cutting the carrier off rather than trailing him.
      // Pushing the stick the other way hands the steering back.
      let chase = human && inp.spr && !has && !coming && (own ? own.team !== p.team : !(b.fl && b.fl.team === p.team)), cx = 0, cz = 0;
      if (chase) {
        if (own) [cx, cz] = meetPoint(p, own.x, own.z, own.vx, own.vz, p.spr * CHASE);
        else if (b.fl && b.fl.k !== 'shot' && b.fl.team !== p.team) { cx = b.fl.tp.x; cz = b.fl.tp.z; }       // their pass: get to where it is going
        else [cx, cz] = meetPoint(p, b.x, b.z, b.vx * 0.8, b.vz * 0.8, p.spr * CHASE);
        if (m > 0.6) { const dx = cx - p.x, dz = cz - p.z, d = hyp(dx, dz); if (d > 0.5 && (inp.mx * dx + inp.mz * dz) / (m * d) < -0.35) chase = false; }
      }
      if (human && !coming && !chase && (m >= 0.15 || !shouldAssist(S, p))) {
        let dx = inp.mx, dz = inp.mz;
        if (m > 1) { dx /= m; dz /= m; }
        const top = (inp.spr ? p.spr : p.jog) * (has ? (inp.spr ? 0.90 : 0.95) : 1) * (p.skT > 0 ? 1.2 : 1) * (p.kT > 0 ? 0.55 : 1);
        if (m < 0.15) steer(p, 0, 0, 50 * dt); else steer(p, dx * top, dz * top, (inp.spr ? (has ? 26 : 32) : 50) * dt);
        p.sprint = inp.spr && m > 0.5;
      } else {
        let tx = p.tx, tz = p.tz, run = p.run;
        if (human) {
          if (chase) { tx = cx; tz = cz; }
          else if (b.fl && b.fl.to === p.id && (b.fl.air || b.fl.k === 'through')) { const far = b.fl.air || hyp(b.x - p.x, b.z - p.z) > 7; tx = far ? b.fl.tp.x : b.x; tz = far ? b.fl.tp.z : b.z; }
          else { tx = b.x + b.vx * 0.12; tz = b.z + b.vz * 0.12; }     // meet the ball
          run = true;
        }
        const dx = tx - p.x, dz = tz - p.z, d = hyp(dx, dz);
        const top = (run ? p.spr : p.jog * 0.85) * (has ? 0.95 : 1) * (p.kT > 0 ? 0.55 : 1) * (chase ? CHASE : 1);
        const sp = d < 0.25 ? 0 : chase ? top : Math.min(top, d * 6);     // a chaser does not ease off as he arrives
        steer(p, d > 0 ? dx / d * sp : 0, d > 0 ? dz / d * sp : 0, 40 * dt);
        p.sprint = run && sp > p.jog;
      }
    }
    p.x += p.vx * dt; p.z += p.vz * dt;
    const sp = hyp(p.vx, p.vz);
    if (sp > 0.8 && p.st !== SLIDE && p.kT <= 0) { const k = Math.min(1, 14 * dt); p.fx += (p.vx / sp - p.fx) * k; p.fz += (p.vz / sp - p.fz) * k; const n = hyp(p.fx, p.fz) || 1; p.fx /= n; p.fz /= n; }
    else if (sp <= 0.8 && p.st === OK && b.owner !== p.id && p.kT <= 0) { const dx = b.x - p.x, dz = b.z - p.z, n = hyp(dx, dz); if (n > 0.5) { p.fx += (dx / n - p.fx) * 0.1; p.fz += (dz / n - p.fz) * 0.1; const k = hyp(p.fx, p.fz) || 1; p.fx /= k; p.fz /= k; } }
    p.x = clamp(p.x, -2.5, L + 2.5); p.z = clamp(p.z, -2.5, Wd + 2.5);
  }
  // keep bodies apart
  for (let i = 0; i < 22; i++) for (let j = i + 1; j < 22; j++) {
    const a = P[i], c = P[j], dx = c.x - a.x, dz = c.z - a.z, d = hyp(dx, dz);
    if (d < 0.75 && d > 1e-4) { const k = (0.75 - d) / 2 / d; a.x -= dx * k; a.z -= dz * k; c.x += dx * k; c.z += dz * k; }
  }
}

// ------------------------------------------------------------------ ball
function reachOf(p) { return p.role === 'GK' ? 1.9 : 0.95; }

function nearestToBall(S, maxY, filter) {
  const b = S.ball; let best = null, bd = 1e9;
  for (const p of S.players) {
    if (p.st !== OK && !(p.role === 'GK' && p.st === DIVE)) continue;
    if (b.kickT > 0 && p.id === b.lastKicker) continue;
    if (b.y > (p.role === 'GK' ? Math.max(maxY, 2.3) : maxY)) continue;
    if (filter && !filter(p)) continue;
    const d = hyp(p.x - b.x, p.z - b.z);
    const reach = b.fl && b.fl.to === p.id ? 1.7 : reachOf(p);            // the intended receiver takes it in more easily
    if (d < reach && d < bd) { bd = d; best = p; }
  }
  return best;
}

function clearBall(S, p) {
  const d0 = dir(p.team);
  kickTo(S, p, { x: clamp(p.x + d0 * (18 + rnd(S) * 12) * K, 2, L - 2), z: clamp(p.z + (rnd(S) - 0.5) * 26 * K, 2, Wd - 2) }, 'clear', -1);
}

function aerial(S) {
  const b = S.ball, fl = b.fl, P = S.players;
  let att = null, ad = 2.7, def = null, dd = 1.9;
  for (const p of P) {
    if (p.st !== OK) continue;
    if (b.kickT > 0 && p.id === b.lastKicker) continue;
    const d = hyp(p.x - b.x, p.z - b.z), lim = p.role === 'GK' || p.id === fl.to ? 2.6 : 1.9;
    if (d > lim) continue;
    if (p.team === fl.team) { if (d < ad) { ad = d; att = p; } }
    else if (p.role === 'GK') { def = p; dd = -1; }
    else if (d < dd) { dd = d; def = p; }
  }
  if (!att && !def) return;
  const kicker = P[fl.by];
  if (att && !def) { control(S, att); return; }
  if (!att) {
    if (def.role === 'GK' || nearestOpp(S, def).d > 6 || fl.k === 'clear') control(S, def); else clearBall(S, def);
    return;
  }
  let base = fl.k === 'cross' ? 0.35 : fl.k === 'lob' ? 0.45 : 0.5;
  if (def.role === 'GK') base *= 0.6;
  const win = rnd(S) < duelP(base, typeMult(kicker.aty[A_CROSS], def.types), kicker.pas, def.tac);
  S.ev.push(['a', win ? att.id : def.id, win ? kicker.aty[A_CROSS] : def.types[0]]);
  if (win) control(S, att);
  else if (def.role === 'GK') control(S, def);
  else clearBall(S, def);
}

function groundContact(S) {
  const b = S.ball, fl = b.fl;
  const p = nearestToBall(S, 1.3, (q) => !fl.rolled[q.id]);
  if (!p) return;
  if (p.team === fl.team || p.role === 'GK' || (fl.k !== 'pass' && fl.k !== 'through') || fl.bounced) { control(S, p); return; }
  // an opponent in the passing lane tries to cut it out
  fl.rolled[p.id] = 1;
  const kicker = S.players[fl.by];
  const base = fl.k === 'pass' ? 0.80 : 0.72;
  if (rnd(S) < duelP(base, typeMult(kicker.aty[A_PASS], p.types), kicker.pas, p.blk)) { p.cdT = Math.max(p.cdT, 0.3); return; }
  S.stats.ints[p.team]++;
  S.ev.push(['i', p.id, p.types[0]]);
  control(S, p);
}

function shotFlight(S) {
  const b = S.ball, fl = b.fl, atk = fl.team, d0 = dir(atk), gx = oppGoalX(atk), gk = S.players[(1 - atk) * 11];
  if (!fl.done && ((b.x - gk.x) * d0 >= -0.7 || (gx - b.x) * d0 <= 1.0)) {
    fl.done = true;
    if (fl.out === 'save' && gk.st !== DOWN) {
      S.stats.saves[gk.team]++;
      S.ev.push(['v', gk.id, gk.types[0]]);
      gk.z = b.z; gk.vx = gk.vz = 0;
      const sp = hyp(b.vx, b.vz);
      if (fl.sub === 'chip' || sp < 36 || rnd(S) < 0.4) { gk.st = OK; control(S, gk); }
      else { // parried away
        gk.st = DIVE; gk.stT = 0.45;
        b.vx = -d0 * (5 + rnd(S) * 5); b.vz = (rnd(S) < 0.5 ? -1 : 1) * (8 + rnd(S) * 6); b.vy = 3 + rnd(S) * 3;
        setLoose(S, gk.team, gk.id);
      }
      return;
    }
    if (gk.st === OK) { gk.st = DIVE; gk.stT = 0.5; gk.z += clamp((b.z - gk.z) * 0.45, -1.3, 1.3); }
  }
  if (hyp(b.vx, b.vz) < 2 && b.y === 0) b.fl = null;
}

function stepBall(S, dt) {
  const b = S.ball;
  if (b.owner >= 0) {
    const o = S.players[b.owner];
    o.dph += hyp(o.vx, o.vz) * dt * 1.5;                                  // the ball is knocked on and caught up with, touch by touch
    const off = o.st === HOLD ? 0.45 : (o.sprint ? 1.0 : 0.72) * (1 + 0.55 * Math.abs(Math.sin(o.dph)));
    b.x += (o.x + o.fx * off - b.x) * 0.5; b.z += (o.z + o.fz * off - b.z) * 0.5;
    b.y = o.st === HOLD ? 1.0 : 0; b.vx = o.vx; b.vz = o.vz; b.vy = 0;
    return;
  }
  b.vy -= G * dt;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  if (b.y <= 0) {
    b.y = 0;
    if (b.vy < -1.6) { b.vy = -b.vy * 0.5; b.vx *= 0.8; b.vz *= 0.8; if (b.fl && b.fl.air) { b.fl.air = false; b.fl.bounced = true; } }
    else b.vy = 0;
  }
  if (b.y === 0 && b.vy === 0) {
    const s = hyp(b.vx, b.vz);
    if (s > 0) { const ns = Math.max(0, s - (0.9 + 0.14 * s) * dt); b.vx *= ns / s; b.vz *= ns / s; }
  }
  if (S.phase !== 'play') return;
  const fl = b.fl;
  if (fl) {
    fl.t += dt;
    if (fl.curve && b.y > 0) { b.vx += fl.curve.x * dt; b.vz += fl.curve.z * dt; }
    if (fl.k === 'pass' && fl.to >= 0 && !fl.air) { // assisted passing: the ball bends a little toward the receiver and does not die short
      const r = S.players[fl.to], dx = r.x - b.x, dz = r.z - b.z, d = hyp(dx, dz);
      let s = hyp(b.vx, b.vz);
      if (d > 0.6 && s > 1 && dx * b.vx + dz * b.vz > 0) {
        let da = Math.atan2(dz, dx) - Math.atan2(b.vz, b.vx);
        if (da > Math.PI) da -= 2 * Math.PI; else if (da < -Math.PI) da += 2 * Math.PI;
        const a = Math.atan2(b.vz, b.vx) + clamp(da, -2.6 * dt, 2.6 * dt);
        if (s < 8) s = 8;
        b.vx = Math.cos(a) * s; b.vz = Math.sin(a) * s;
      }
    }
    if (fl.k !== 'shot' && fl.k !== 'clear' && !(fl.k === 'pass' && fl.to >= 0) && b.y === 0 && b.vy === 0) { // a ball played into space is weighted to slow up around where it was aimed, not run out of play
      const dx = fl.tp.x - b.x, dz = fl.tp.z - b.z, sp = hyp(b.vx, b.vz);
      if (sp > 4 && (hyp(dx, dz) < Math.max(8, sp * 0.35) || dx * b.vx + dz * b.vz < 0)) { const ns = Math.max(4, sp - (6 + 2.2 * sp) * dt); b.vx *= ns / sp; b.vz *= ns / sp; }
    }
    if (fl.k === 'shot') shotFlight(S);
    else if (fl.air) { if (b.y < 2.35 && b.vy < 0) aerial(S); }
    else groundContact(S);
    if (b.fl && b.fl.k !== 'shot' && b.owner < 0 && hyp(b.vx, b.vz) < 1.0 && b.y === 0) b.fl = null;
  } else {
    const p = nearestToBall(S, 1.1, null);
    if (p) control(S, p);
  }
}

// ------------------------------------------------------------------ restarts
function checkBounds(S) {
  const b = S.ball;
  if (b.x < 0 || b.x > L) {
    const end = b.x < 0 ? 0 : 1;                      // which team's goal line
    const back = Math.abs(b.vx) > 1e-6 ? (b.x - (end ? L : 0)) / b.vx : 0, zc = b.z - b.vz * back, yc = b.y - b.vy * back;   // where it actually crossed the line
    if (zc > GZ0 && zc < GZ1 && yc < GH) {
      const team = 1 - end;
      const how = b.owner >= 0 ? 'carried' : b.fl ? (b.fl.k === 'shot' ? 'shot:' + b.fl.out : b.fl.k) : 'loose';
      S.stats.how[how] = (S.stats.how[how] || 0) + 1;
      S.score[team]++; S.phase = 'goal'; S.phaseT = 2.4; S.kick = end;
      S.ev.push(['g', team]);
      b.owner = -1; b.fl = null;
      return;
    }
    dead(S, b.lastTeam === end ? 'corner' : 'goalkick', b.lastTeam === end ? 1 - end : end);
  } else if (b.z < 0 || b.z > Wd) dead(S, 'throw', 1 - b.lastTeam);
}

function dead(S, type, team) {
  const b = S.ball;
  S.phase = 'dead'; S.phaseT = 0.9; S.restart = { type, team, x: b.x, z: b.z };
  b.owner = -1; b.fl = null; b.vx = b.vy = b.vz = 0;
  for (const p of S.players) { if (p.st === WIND) { p.st = OK; p.pend = null; } }
}

function doRestart(S) {
  const r = S.restart, b = S.ball, P = S.players, t = r.team;
  S.restart = null; S.phase = 'play';
  for (const p of P) { if (p.st !== OK && p.st !== HOLD) { p.st = OK; p.stT = 0; } p.cdT = 0; }
  if (r.type === 'goalkick') {
    const gk = P[t * 11];
    gk.x = ownGoalX(t) + dir(t) * 5.5 * K; gk.z = Wd / 2; gk.vx = gk.vz = 0; gk.st = OK;
    b.x = gk.x; b.z = gk.z; b.y = 0; b.vx = b.vy = b.vz = 0;
    control(S, gk);
    return;
  }
  const bx = r.type === 'corner' ? (r.x < L / 2 ? 0.7 : L - 0.7) : clamp(r.x, 1, L - 1);
  const bz = r.z < Wd / 2 ? 0.6 : Wd - 0.6;
  const k = P[nearestOutfield(S, t, bx, bz, -1)];
  k.x = bx; k.z = bz; k.vx = k.vz = 0;
  const n = hyp(L / 2 - bx, Wd / 2 - bz) || 1; k.fx = (L / 2 - bx) / n; k.fz = (Wd / 2 - bz) / n;
  b.x = bx; b.z = bz; b.y = 0; b.vx = b.vy = b.vz = 0;
  for (let i = 0; i < 11; i++) { // give the taker room
    const o = P[(1 - t) * 11 + i], dx = o.x - bx, dz = o.z - bz, d = hyp(dx, dz);
    if (d < 6 * K) { const kx = d > 0.01 ? dx / d : (L / 2 - bx) / n, kz = d > 0.01 ? dz / d : (Wd / 2 - bz) / n; o.x = clamp(bx + kx * 6 * K, 1, L - 1); o.z = clamp(bz + kz * 6 * K, 1, Wd - 1); }
  }
  control(S, k);
  k.imT = 1.0;
}

// ------------------------------------------------------------------ one tick
export function step(S) {
  const dt = DT, b = S.ball, P = S.players;
  S.tick++;
  if (S.phase === 'end') return;
  if (S.phase !== 'play') {
    S.phaseT -= dt;
    for (const t of [0, 1]) S.inp[t].acts.length = 0;
    if (S.phase === 'goal' || S.phase === 'dead') {
      for (const p of P) { p.vx *= 0.9; p.vz *= 0.9; p.x += p.vx * dt; p.z += p.vz * dt; p.sprint = false; }
      if (S.phase === 'goal') { stepBall(S, dt); if (b.x < -1.9 * K) { b.x = -1.9 * K; b.vx = b.vz = 0; } if (b.x > L + 1.9 * K) { b.x = L + 1.9 * K; b.vx = b.vz = 0; } }
    }
    if (S.phaseT <= 0) {
      if (S.phase === 'kickoff') S.phase = 'play';
      else if (S.phase === 'goal') { placeKickoff(S, S.kick); S.phase = 'kickoff'; S.phaseT = 1.3; }
      else if (S.phase === 'dead') doRestart(S);
    }
    return;
  }
  // timers
  for (const p of P) {
    if (p.cdT > 0) p.cdT -= dt; if (p.tkQ > 0) p.tkQ -= dt; if (p.cdS > 0) p.cdS -= dt; if (p.skT > 0) p.skT -= dt; if (p.fkT > 0) p.fkT -= dt; if (p.imT > 0) p.imT -= dt; if (p.kT > 0) p.kT -= dt;
    if (p.st !== OK) {
      p.stT -= dt;
      if (p.stT <= 0) {
        if (p.st === WIND) { p.st = OK; if (b.owner === p.id) doShot(S, p, 'power', p.pend || S.inp[p.team], p.pend && p.pend.pw !== undefined ? p.pend.pw : null); p.pend = null; }
        else if (p.st === HOLD) { if (b.owner === p.id) gkDistribute(S, p); else p.st = OK; }
        else if (p.st === SLIDE) { p.st = DOWN; p.stT = p.slHit ? 0.25 : 0.6; }
        else p.st = OK;
      }
    }
  }
  if (b.kickT > 0) b.kickT -= dt;
  if (b.owner >= 0) S.stats.poss[P[b.owner].team]++;

  computeAI(S);
  for (const t of [0, 1]) { const acts = S.inp[t].acts; while (acts.length) handleAct(S, t, acts.shift()); }
  movePlayers(S, dt);
  stepBall(S, dt);
  for (const t of [0, 1]) { // first-time pass or shot that was asked for while the ball was arriving
    const q = S.buf[t];
    if (!q) continue;
    q.ttl -= dt;
    if (q.ttl <= 0 || S.phase !== 'play') { S.buf[t] = null; continue; }
    if (b.owner === S.ctrl[t] && P[b.owner].st === OK) { S.buf[t] = null; if (Math.hypot(S.inp[t].mx, S.inp[t].mz) < 0.25) { S.inp[t].mx = q.mx; S.inp[t].mz = q.mz; } handleAct(S, t, q.act); }
  }
  if (S.phase === 'play') autoTackles(S);
  if (S.phase === 'play') checkBounds(S);

  if (S.phase === 'play' || S.phase === 'dead') {
    S.time -= dt;
    if (S.time <= 0) { S.time = 0; S.phase = 'end'; S.ev.push(['e']); }
  }
}

// ------------------------------------------------------------------ compact state for drawing / sending
// [tick, time*10, phase, score0, score1, ball x,y,z *100, owner, ctrl0, ctrl1, ball effect, (x*100, z*100, flags) x22]
export const SNAP_P = 12;
export function snapshot(S) {
  const b = S.ball, a = [S.tick, Math.round(S.time * 10), PHASES.indexOf(S.phase), S.score[0], S.score[1],
    Math.round(b.x * 100), Math.round(b.y * 100), Math.round(b.z * 100), b.owner, S.ctrl[0], S.ctrl[1], b.owner < 0 && b.fl ? b.fl.fx : 0];
  for (const p of S.players) {
    const sp = hyp(p.vx, p.vz);
    a.push(Math.round(p.x * 100), Math.round(p.z * 100), p.st | (p.fx > 0 ? 8 : 0) | (sp > 1 ? 16 : 0) | (p.sprint ? 32 : 0) | (p.skT > 0 || p.fkT > 0 ? 64 : 0) | (p.kT > 0 ? 128 : 0));
  }
  return a;
}
