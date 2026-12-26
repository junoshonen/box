// Match simulation. Pure logic (no DOM): the host runs it, and tests run it headless.
// Team 0 attacks toward +x (its goal is at x=0), team 1 attacks toward -x.
import { FORMATIONS } from './formations.js?v=35';

// The pitch is K times a real one in every direction (goals and boxes too). Players, their speed and their reach are not scaled,
// so K is how much room there is around each player.
export const K = 1.5;
export const L = 105 * K, Wd = 68 * K, GZ0 = Wd / 2 - 3.66 * K, GZ1 = Wd / 2 + 3.66 * K, GH = 2.44 * K, G = 13, DT = 1 / 60;   // heavier gravity: quicker, flatter arcs like football games
export const MATCH_SECONDS = 180;
export const PHASES = ['kickoff', 'play', 'goal', 'dead', 'end', 'half', 'foul', 'fk', 'pk'];
export const REPLAY = 5.8, CELEBRATE = 2.6;                             // seconds after a goal: celebration, then the replay
// player states
export const OK = 0, DOWN = 1, SLIDE = 2, HOLD = 3, DIVE = 4, OUT = 5;                     // OUT: sent off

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
// Every Pokémon has one playstyle, tied to one of its moves (sk: { c: playstyle, t: type of the move, m: the move }). Ordinary actions have no
// type at all. Doing the thing its playstyle is about lets the move loose: a bonus on the odds, multiplied by the type chart, and never a penalty.
//  shots  ld low driven (the normal shot) · pw power · fi finesse · ch chip · db dead ball · ac volley · hd header
//  passes tk tiki taka (the normal pass) · pi pinged (driven) · in incisive (through) · lb long ball · wh whipped (crosses)
//  on the ball  ra rapid · tr trickster · ft first touch · qs quick step · te technical · en enforcer
//  defending    an anticipate (standing tackle) · br bruiser (hard tackle) · sl slide · it intercept · bl block · ae aerial fortress
//  keeper       fr far reach · cd 1v1 close down · de deflector · th far throw
const SKB = 1.35;
const skOf = (p, c) => { for (const k of p.sks) if (k.c === c) return k; return null; };      // a Pokémon has one skill, or two
const has1 = (p, c) => skOf(p, c) !== null;
const skMul = (p, c, foe) => { const k = skOf(p, c); return k ? Math.max(1, SKB * typeMult(k.t, foe.types)) : 1; };
// The move goes off: tell the screens (not again and again for one and the same thing).
function fire(S, p, c, gap = 45) {
  const k = skOf(p, c); if (!k) return false;
  if (S.tick - k.e > gap) { S.ev.push(['m', p.id, k.m]); S.stats.sk[p.team]++; S.stats.how2[c] = (S.stats.how2[c] || 0) + 1; }
  k.e = S.tick; return true;
}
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
// how quickly he gets going and turns: light and fast ones are nimble, big ones heavy
export const nimble = (s, ht) => clamp(0.86 + 0.32 * clamp((s[5] - 20) / 110, 0, 1) - 0.07 * (clamp(ht || 1, 0.2, 4) - 1), 0.72, 1.22);
const loftT = (d) => clamp(0.5 + d / 58, 0.8, 2.0);
const passV = (kind, d) => clamp((kind === 'through' ? 18 : 16) + 0.38 * d, 18, 44);

function mkPlayer(id, team, i, slot, mon) {
  const s = mon.s, sp = speedsOf(s);
  return {
    id, team, i, role: slot.r, hu: slot.u, hv: slot.v,
    x: 0, z: 0, vx: 0, vz: 0, fx: dir(team), fz: 0,
    mid: mon.id, types: mon.t, sks: (mon.sks || []).map((k) => ({ c: k.c, m: k.m, t: k.t, e: -999 })), qsT: 0, qsC: 0, teC: 0, raF: false,
    jog: sp[0], spr: sp[1], nim: nimble(s, mon.ht), mass: 0.6 + 0.4 * clamp(mon.ht || 1, 0.2, 4),
    sho: s[1], pas: s[3], dri: (s[5] + s[0]) / 2, tac: s[2], blk: s[4],
    st: OK, stT: 0, cdT: 0, cdS: 0, skT: 0, fkT: 0, imT: 0, kT: 0, tkQ: 0, goT: 0, ovT: 0, dkT: 0, chT: 0, rz: null, sv: null, ht: clamp(mon.ht || 1, 0.2, 4), bigT: 0, ctT: 0, wk: null, slHit: false, bhx: dir(team), bhz: 0, yc: 0, red: false,
    tx: 0, tz: 0, run: false, sprint: false, ph: id * 1.7, dph: 0,
  };
}

export const blankInput = () => ({ mx: 0, mz: 0, spr: false, prs: false, gk: false, chg: false, sh: false, acts: [] });      // chg: a kick button is being held down, sh: it is the shot

// teams: [{ f: '4-4-2', mons: [{id,t,s,ht} x11] }, ...]
export function createMatch(teams, seed = 1) {
  const S = {
    tick: 0, time: MATCH_SECONDS, phase: 'kickoff', phaseT: 3, count: true, half: 1, score: [0, 0], rng: seed | 0,
    ball: { x: L / 2, y: 0, z: Wd / 2, vx: 0, vy: 0, vz: 0, owner: -1, lastTeam: 0, lastKicker: -1, kickT: 0, fl: null, off: null, free: 0 },
    players: [], ctrl: [0, 11], inp: [blankInput(), blankInput()], buf: [null, null], ev: [], restart: null, kick: 0, set: null, skip: [false, false], shT: [0, 0], eat: [0, 0], adv: null, ck: null, ko: false, gg: false, runC: [60, 60], hum: [false, false], had: 0, hunt: [0, 0],        // hum: a person plays this side. had: who had the ball last
   
    side: 0,                                       // 1: ends have been changed. The match itself always runs with team 0 toward +x; whoever draws it turns the picture round
    stats: { shots: [0, 0], onT: [0, 0], pass: [0, 0], passOk: [0, 0], tk: [0, 0], tkWon: [0, 0], cross: [0, 0], crossOk: [0, 0], blocks: [0, 0], saves: [0, 0], ints: [0, 0], poss: [0, 0], foul: [0, 0], yel: [0, 0], red: [0, 0], offs: [0, 0], pk: [0, 0], fk: [0, 0], adv: 0, back: 0, sk: [0, 0], how: {}, how2: {} },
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
  b.off = null; b.free = 0; S.set = S.adv = S.ck = null;
  for (const p of S.players) {
    if (p.st === OUT) continue;
    const [x, z] = homeXZ(p, true);
    p.x = x; p.z = z; p.vx = p.vz = 0; p.fx = dir(p.team); p.fz = 0;
    p.st = OK; p.stT = 0; p.cdT = p.cdS = p.skT = p.fkT = p.imT = p.kT = p.tkQ = p.goT = p.ovT = p.dkT = p.bigT = 0; p.wk = null; p.sprint = false; p.bhx = p.fx; p.bhz = 0;
    // keep the defending side out of the centre circle
    if (p.team !== team) { const d = hyp(p.x - L / 2, p.z - Wd / 2); if (d < 10 * K) { p.x = L / 2 - dir(p.team) * (10 * K + 0.5); } }
  }
  // two most advanced players of the kicking team take the kick-off
  const mine = S.players.filter((p) => p.team === team && p.role !== 'GK' && p.st !== OUT).sort((a, c) => c.hu - a.hu);
  const k = mine[0], k2 = mine[1];
  k.x = L / 2 - dir(team) * 0.5; k.z = Wd / 2;
  k2.x = L / 2 - dir(team) * 1.5; k2.z = Wd / 2 + 7;
  b.x = L / 2; b.y = 0; b.z = Wd / 2; b.vx = b.vy = b.vz = 0; b.fl = null; b.owner = k.id; b.lastTeam = team; b.lastKicker = -1; b.kickT = 0;
  S.ctrl[team] = k.id;
  S.ctrl[1 - team] = nearestOutfield(S, 1 - team, b.x, b.z, -1);
  S.kick = team; S.buf[0] = S.buf[1] = null;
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
const HUNT = 2.2;             // seconds the nearest ones press after the ball is lost
const GK_HOLD = 15;           // seconds a person has with the ball in the keeper's hands, the same as for a goal kick
// Who is under the thumb without the ball is the person's own choice (the switch button). Only a ball in the air moves it by itself.
const stays = (S, t) => S.hum[t] && S.players[S.ctrl[t]].st !== OUT && S.players[S.ctrl[t]].role !== 'GK';
function control(S, p) {
  const b = S.ball;
  if (b.off && b.off.includes(p.id)) { offside(S, p); return; }
  b.off = null;
  const air = airShot(S, p), recv = !!b.fl && b.fl.team === p.team && b.fl.k !== 'shot';
  if (b.fl && (b.fl.k === 'pass' || b.fl.k === 'through') && b.fl.team === p.team) S.stats.passOk[p.team]++;
  if (b.fl && (b.fl.k === 'cross' || b.fl.k === 'lob') && b.fl.team === p.team) S.stats.crossOk[p.team]++;
  if (S.had !== p.team) { S.hunt[S.had] = p.role === 'GK' ? 0 : HUNT; S.hunt[p.team] = 0; }      // just lost: win it straight back, before he can look up
  b.owner = p.id; b.fl = null; b.y = 0; b.vy = 0; b.lastTeam = S.had = p.team; b.lastKicker = -1;
  p.imT = 0.55; p.goT = 0; p.wk = null; p.lk = null; p.raF = false;
  if (recv && !air && has1(p, 'ft')) { // first touch: away from whoever is closest
    fire(S, p, 'ft'); p.imT = 1.1; p.qsT = 0.45; const o = nearestOpp(S, p);
    if (o.p && o.d < 3.4 && o.p.st === OK && rnd(S) < duelP(0.5, skMul(p, 'ft', o.p), p.dri, o.p.tac)) { o.p.st = DOWN; o.p.stT = 0.5; o.p.cdT = 0.9; }
  }
  if (p.role === 'GK') { // in his hands; outside his box he may not pick it up. A person plays it himself: from the hands, or on the ground like anybody else
    const inb = inBox(p.team, p.x, p.z), hum = S.hum[p.team];
    if (hum) { S.ctrl[p.team] = p.id; S.buf[p.team] = null; }
    if (inb || !hum) { p.st = HOLD; p.stT = hum ? GK_HOLD : inb ? 0.9 : 0.15; }
    p.vx = p.vz = 0; }
  else {
    S.ctrl[p.team] = p.id;
    const inp = S.inp[p.team], m = hyp(inp.mx, inp.mz);
    if (m > 0.3 && !inp.chg && !S.buf[p.team]) { // the first touch already goes where the stick points
      const ux = inp.mx / m, uz = inp.mz / m, v = Math.max(p.jog * 0.75, p.vx * ux + p.vz * uz);
      p.vx = p.vx * 0.25 + ux * v * 0.75; p.vz = p.vz * 0.25 + uz * v * 0.75; p.fx = p.bhx = ux; p.fz = p.bhz = uz;
    } else { p.bhx = p.fx; p.bhz = p.fz; }
    p.dph = 0;
  }
  if (air) { volley(S, p, air); return; }
  // the other side follows with whoever is closest
  const o = 1 - p.team, cur = S.players[S.ctrl[o]];
  const near = nearestOutfield(S, o, p.x, p.z, -1);
  if (!stays(S, o) && (cur.st === DOWN || cur.role === 'GK' || hyp(cur.x - p.x, cur.z - p.z) > hyp(S.players[near].x - p.x, S.players[near].z - p.z) + 5)) S.ctrl[o] = near;
}

// A ball that is met in the air with a shot asked for (pressed beforehand, or the button still held down) is hit first time: a header up
// high, a volley lower down. Returns the shot, or null when it is simply brought under control.
function airShot(S, p) {
  const b = S.ball, t = p.team, q = S.buf[t], inp = S.inp[t];
  if (b.y < 0.4 || p.role === 'GK' || (t === 0 ? p.x : L - p.x) < L * 0.55) return null;
  if (q && q.act[1] === '3' && q.act[0] === 'B' && !q.act.startsWith('B3l')) {
    const v = Number(q.act.split(':')[1]), stick = hyp(inp.mx, inp.mz) > 0.25;
    return { act: q.act.split(':')[0], pw: Number.isFinite(v) ? clamp(v / 100, 0, 1) : 0, mx: stick ? inp.mx : q.mx, mz: stick ? inp.mz : q.mz, y: b.y };
  }
  if (inp.sh && S.eat[t] <= 0) return { act: 'B3', pw: clamp((S.shT[t] / 0.48 - 0.46) / 0.54, 0, 1), mx: inp.mx, mz: inp.mz, y: b.y, held: true };
  return null;
}
function volley(S, p, a) {
  const b = S.ball, head = a.y > 1.45, gx = b.x - p.x, gz = b.z - p.z;
  S.buf[p.team] = null; if (a.held) S.eat[p.team] = 0.4;               // letting go of the button must not shoot again
  p.x += gx * 0.55; p.z += gz * 0.55; b.x = p.x + (b.x - p.x) * 0.4; b.z = p.z + (b.z - p.z) * 0.4; b.y = a.y;
  S.ev.push(['h1', p.id, 0, head ? 1 : 0]);
  doShot(S, p, head ? 'shoot' : { B3: 'shoot', B3u: 'chip', B3d: 'finesse', B3r: 'power' }[a.act], a, a.pw, { k: head ? 'head' : 'volley', y: a.y });
}
// Someone unmarked who is going to volley lets the ball drop to him instead of heading it: where it will be at that height, or null.
function dropPoint(S) {
  const b = S.ball, fl = b.fl; if (!fl || !fl.air || fl.to < 0 || fl.hard) return null;
  const p = S.players[fl.to], t = p.team, q = S.buf[t], inp = S.inp[t];
  if (has1(p, 'hd')) return null;                                       // a header specialist goes up for it
  if (p.st !== OK || !((q && q.act.startsWith('B3') && !q.act.startsWith('B3l')) || (inp.sh && S.eat[t] <= 0)) || (t === 0 ? p.x : L - p.x) < L * 0.55) return null;
  if (b.y < 1.05 && b.vy < 0) return null;
  const T = (b.vy + Math.sqrt(Math.max(0, b.vy * b.vy + 2 * G * (b.y - 1.05)))) / G, x = b.x + b.vx * T, z = b.z + b.vz * T;
  if (x < 2 || x > L - 2 || hyp(x - p.x, z - p.z) > p.spr * T + 1.6) return null;
  for (let i = 0; i < 11; i++) { const o = S.players[(1 - t) * 11 + i]; if (o.st === OK && Math.min(hyp(o.x - x, o.z - z), hyp(o.x - fl.tp.x, o.z - fl.tp.z)) < 3.4) return null; }
  return { x, z };
}

function setLoose(S, team, kicker) {
  const b = S.ball;
  b.owner = -1; b.fl = null; b.lastTeam = team; b.lastKicker = kicker; b.kickT = 0.2;
  for (let t = 0; t < 2; t++) {
    const cur = S.players[S.ctrl[t]];
    const near = nearestOutfield(S, t, b.x + b.vx * 0.4, b.z + b.vz * 0.4, -1);
    if (stays(S, t) && S.had !== t && b.vy < 2.5) continue;
    if (cur.st !== OK || near !== cur.id) S.ctrl[t] = near;
  }
}

// ------------------------------------------------------------------ kicking
// code: which playstyle this pass belongs to
function kickTo(S, p, tp, kind, to, vm = 1, code = '') {
  const on = code !== '' && fire(S, p, code, 5); if (on) vm *= code === 'pi' ? 1.2 : 1.1;
  S.ball.off = S.ball.free > 0 ? null : offsideNow(S, p); S.ball.free = 0;
  const b = S.ball, dx = tp.x - p.x, dz = tp.z - p.z, d = hyp(dx, dz) || 1;
  const ux = dx / d, uz = dz / d;
  b.owner = -1; b.x = p.x + ux * 0.7; b.z = p.z + uz * 0.7; b.y = 0.05;
  const lofted = kind === 'cross' || kind === 'lob' || kind === 'clear';
  if (lofted) {
    const T = loftT(d) / vm;
    b.vx = (tp.x - b.x) / T; b.vz = (tp.z - b.z) / T; b.vy = G * T / 2 + (to >= 0 ? 1.7 / T : 0);      // meant for someone: it comes in at head height
  } else {
    const v0 = passV(kind, d) * vm;
    b.vx = ux * v0; b.vz = uz * v0; b.vy = 0;
  }
  b.fl = { k: kind, team: p.team, by: p.id, to, tp: { x: tp.x, z: tp.z }, air: lofted, rolled: {}, t: 0, sk: on ? code : '', fx: on ? skOf(p, code).m | (FXK[kind] << 10) : 0 };
  b.lastTeam = p.team; b.lastKicker = p.id; b.kickT = 0.3;
  p.fx = ux; p.fz = uz; p.kT = 0.16; p.vx *= 0.5; p.vz *= 0.5; p.skT = p.fkT = 0;
  if (p.st === HOLD) { p.st = OK; p.stT = 0; }
  if (kind === 'pass' || kind === 'through') S.stats.pass[p.team]++;
  if (kind === 'cross' || kind === 'lob') S.stats.cross[p.team]++;
  S.ev.push(['k', kind, 0, p.id]);
  S.had = p.team;
  if (to >= 0 && S.players[to].role !== 'GK') S.ctrl[p.team] = to;
  else if (p.role === 'GK' && S.ctrl[p.team] === p.id) S.ctrl[p.team] = nearestOutfield(S, p.team, tp.x, tp.z, -1);
  // defenders: follow the ball to where it is going
  const o = 1 - p.team;
  if (lofted || !stays(S, o)) {
    const near = nearestOutfield(S, o, tp.x, tp.z, -1), cur = S.players[S.ctrl[o]];
    if (cur.st !== OK || hyp(cur.x - tp.x, cur.z - tp.z) > hyp(S.players[near].x - tp.x, S.players[near].z - tp.z) + 6) S.ctrl[o] = near;
  }
}

// pw: the gauge, 0..1. A plain tap is 0 and gives the normal pass; filling it looks for teammates further away and hits the ball harder.
// Smart assist: how much an opponent standing in the lane between two players spoils a ground pass (0..1)
function laneBlock(S, p, t) {
  const dx = t.x - p.x, dz = t.z - p.z, d = hyp(dx, dz) || 1; let w = 0;
  for (let i = 0; i < 11; i++) {
    const o = S.players[(1 - p.team) * 11 + i];
    if (o.st === DOWN) continue;
    const ox = o.x - p.x, oz = o.z - p.z, al = (ox * dx + oz * dz) / d, pe = Math.abs(ox * dz - oz * dx) / d;
    if (al > 1 && al < d - 0.5 && pe < 3) w += 1 - pe / 3;
  }
  return Math.min(1, w);
}

function pickTarget(S, p, kind, ax, az, pw, any) {
  const d0 = dir(p.team), gx = oppGoalX(p.team);
  const near = (kind === 'pass' ? 14 : kind === 'through' ? 22 : 28) * K, ideal = near + ((kind === 'pass' ? 66 : 80) - near) * pw;
  const maxD = (kind === 'pass' ? 42 : 62) * K, dw = (kind === 'pass' ? 18 : 30) * K * (1 - 0.4 * Math.min(1, pw * 3));
  const offp = S.ball.free > 0 ? null : offsideNow(S, p);
  let best = null, bs = -1e9;
  for (let i = 0; i < 11; i++) {
    const t = S.players[p.team * 11 + i];
    if (t === p || t.st === DOWN) continue;
    const dx = t.x - p.x, dz = t.z - p.z, d = hyp(dx, dz);
    if (d < 3.5 || d > maxD) continue;
    const ang = Math.acos(clamp((dx * ax + dz * az) / d, -1, 1));
    if (!any && ang > 1.45) continue;
    // assisted: the stick picks the man (the direction counts most), the gauge only says near or far
    // Up to about 24 degrees off is as good as meant (arrow keys only know eight directions); beyond that it falls off steeply.
    let s = -ang * 1.7 - Math.max(0, ang - 0.42) * 5.5 - Math.abs(d - ideal) / dw - (nearestOpp(S, t).d < 2.6 ? 0.22 : 0);
    if (t.role === 'GK') s -= kind === 'pass' ? 0.8 : 5;
    if (kind === 'pass' || kind === 'through') s -= 1.5 * laneBlock(S, p, t);
    if (offp && offp.includes(t.id)) s -= 1.1;                          // he is offside right now
    if (kind !== 'pass' && t.goT > 0) s += 0.5;                       // someone is already on the run
    if (kind === 'through' || kind === 'lob') s += 0.3 * (d0 * dx) / d;
    if (kind === 'cross') s += Math.abs(gx - t.x) < 20 * K && Math.abs(t.z - Wd / 2) < 16 * K ? 0.9 : 0;
    if (s > bs) { bs = s; best = t; }
  }
  return best;
}

// ---- timing: a ball along the ground, and a player who has to run for it
const rollTime = (D, v0) => { // seconds until it has rolled D (99: it never gets there)
  let lo = 0, hi = 6; const x = (t) => (v0 + 6.43) / 0.14 * (1 - Math.exp(-0.14 * t)) - 6.43 * t; if (x(Math.log((v0 + 6.43) / 6.43) / 0.14) < D) return 99;
  hi = Math.log((v0 + 6.43) / 6.43) / 0.14; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (x(m) < D) lo = m; else hi = m; } return hi;
};
const rollV = (D, T) => (D + 6.43 * T) * 0.14 / (1 - Math.exp(-0.14 * T)) - 6.43;             // how hard to hit it to be there after T
function runTime(p, x, z) { // from where he is and the way he is going now
  const dx = x - p.x, dz = z - p.z, d = hyp(dx, dz) || 1e-3, v = clamp((p.vx * dx + p.vz * dz) / d, -6, p.spr); return d / p.spr + (p.spr - v) / 60 + 0.05;
}
// how much sooner than any opponent he is at (x, z)
function margin(S, p, x, z) { const t = runTime(p, x, z); let m = 9; for (let i = 0; i < 11; i++) { const o = S.players[(1 - p.team) * 11 + i]; if (o.st === OK) m = Math.min(m, runTime(o, x, z) - (o.role === 'GK' ? 0.25 : 0.1) - t); } return m; }
// A ball into space for r: it is there when he is. (tx, tz) where, T when.
function intoSpace(S, p, r, x, z, kind, code, vm) {
  const D = hyp(x - p.x, z - p.z) - 0.7, T = clamp(runTime(r, x, z), rollTime(D, 46), 3);
  kickTo(S, p, { x, z }, kind, r.id, 1, code);
  const b = S.ball, v = clamp(rollV(D, T) * (vm > 1 ? 1.06 : 1), 15, 50), n = hyp(b.vx, b.vz) || 1; b.vx *= v / n; b.vz *= v / n; if (b.fl) b.fl.timed = true;
}

// style: 1 driven (harder, quicker, further), 2 driven and low (for balls in the air)
// Assisted crossing: from out wide near their goal the ball is aimed at a team-mate in the box, whatever the exact stick direction.
// Stick up / down only says which side of the box is wanted.
const wide = (p) => Math.abs(oppGoalX(p.team) - p.x) < 34 * K && Math.abs(p.z - Wd / 2) > 13 * K;
function crossTarget(S, p, inp) {
  const gx = oppGoalX(p.team), d0 = dir(p.team), side = Math.sign(p.z - Wd / 2) || 1;
  const sm = hyp(inp.mx, inp.mz), on = sm > 0.25 && inp.mx * d0 / sm > 0.8 && hyp(gx - p.x, 0) < 30 * K;
  const aim = sm > 0.25 && !on;                       // a stick that points somewhere is followed here as well. Straight on, toward the goal line, is only the way he is running: nobody means to cross it out of play
  const want = Math.abs(inp.mz) > 0.75 && inp.mz * side > 0 ? 1 : Math.abs(inp.mz) > 0.93 ? -1 : 0;        // 1 near post, -1 far post
  let best = null, bs = -1e9;
  for (let i = 1; i < 11; i++) {
    const t = S.players[p.team * 11 + i];
    if (t === p || t.st === DOWN) continue;
    const x = t.x + t.vx * 0.7, z = t.z + t.vz * 0.7, gd = Math.abs(gx - x), off = (z - Wd / 2) * side;
    if (gd > 24 * K || Math.abs(off) > 17 * K || hyp(t.x - p.x, t.z - p.z) < 7) continue;
    let s = Math.min(nearestOpp(S, t).d, 5) * 0.28 - Math.abs(gd - 8 * K) / (14 * K) - Math.abs(off) / (30 * K) + want * off / (9 * K);
    const ang = aim ? Math.acos(clamp(((x - p.x) * inp.mx + (z - p.z) * inp.mz) / (sm * (hyp(x - p.x, z - p.z) || 1)), -1, 1)) : 0; if (ang > 0.75) continue; s -= Math.max(0, ang - 0.42) * 3;
    if (s > bs) { bs = s; best = t; }
  }
  if (best) return { t: best, x: clamp(best.x + best.vx * 0.9, Math.min(gx, gx - d0 * 18 * K), Math.max(gx - d0 * 4 * K, gx - d0 * 18 * K)), z: clamp(best.z + best.vz * 0.7, Wd / 2 - 15 * K, Wd / 2 + 15 * K) };
  if (aim && Math.abs(Math.atan2(inp.mz, inp.mx) - Math.atan2(Wd / 2 - p.z, gx - d0 * 9 * K - p.x)) > 0.75) return null;       // pointed elsewhere: the ordinary way
  // nobody there yet: hang it up in front of goal and send the closest man
  const x = gx - d0 * 9 * K, z = Wd / 2 + side * (want || -0.4) * 5 * K, id = nearestOutfield(S, p.team, x, z, p.id);
  return id >= 0 ? { t: S.players[id], x, z } : null;
}

function doPass(S, p, kind, inp, pw = 0, style = 0) {
  let ax = inp.mx, az = inp.mz; const m = hyp(ax, az);
  if (m > 0.25) { ax /= m; az /= m; } else { ax = p.fx; az = p.fz; }
  const d0 = dir(p.team), vm = (1 + 0.25 * pw) * (style === 1 ? 1.4 : style === 2 ? 1.35 : 1);
  const stick = m > 0.25, back = stick && ax * d0 < -0.25;              // pulled back on purpose: then the direction decides, not the box
  if (wide(p) && !back && (kind === 'cross' || (kind === 'pass' && style === 1 && (!stick || Math.abs(Wd / 2 - p.z) < 1 || Math.abs(Math.atan2(az, ax) - Math.atan2(Wd / 2 - p.z, oppGoalX(p.team) - d0 * 7 * K - p.x)) < 0.5)))) { // crossing zone: lofted, low (style 2) or along the ground (style 1)
    const c = crossTarget(S, p, inp);
    if (c) {
      kickTo(S, p, { x: c.x, z: c.z }, kind, c.t.id, kind === 'cross' ? (style === 2 ? 1.35 : 1) : 1.35, 'wh');
      if (S.ball.fl) S.ball.fl.hard = style ? 1 : 0;
      return;
    }
  }
  const code = kind === 'pass' ? (style === 1 ? 'pi' : 'tk') : kind === 'through' ? 'in' : 'lb';
  let t = pickTarget(S, p, kind, ax, az, pw);
  if (!t && (kind === 'pass' || kind === 'through')) t = pickTarget(S, p, kind, ax, az, pw, true);   // nobody that way: the best-placed teammate anywhere
  if (!t) { // still nobody: play it into the space, as far as the gauge says
    const far = 22 * K + 34 * pw;
    kickTo(S, p, { x: clamp(p.x + ax * far, 4, L - 4), z: clamp(p.z + az * far, 3, Wd - 3) }, kind, -1, vm, code);
    return;
  }
  const d = hyp(t.x - p.x, t.z - p.z);
  // Nobody stands where the stick points: play it there all the same when somebody of ours can run on to it first.
  const high = kind === 'cross' || kind === 'lob';
  if (stick && ((t.x - p.x) * ax + (t.z - p.z) * az) / d < 0.86) {
    let best = null, bs = 0.12;
    for (const R of high ? [14, 19, 25, 32] : [10, 14, 18, 23]) {
      const x = p.x + ax * R * K, z = p.z + az * R * K; if (x < 3 || x > L - 3 || z < 2 || z > Wd - 2) continue;
      for (let i = 1; i < 11; i++) { const q = S.players[p.team * 11 + i]; if (q === p || q.st !== OK) continue; const rt = runTime(q, x, z); if (rt > (high ? loftT(R * K) / vm + 0.35 : 1.5)) continue; const s = margin(S, q, x, z) - rt * 0.5 - Math.abs(R - (high ? 22 + 10 * pw : kind === 'pass' ? 14 : 18)) * 0.02 + 0.6; if (s > bs && margin(S, q, x, z) > 0.05) { bs = s; best = { q, x, z }; } }
    }
    if (best && high) { kickTo(S, p, { x: best.x, z: best.z }, kind, best.q.id, vm, code); if (style && S.ball.fl) S.ball.fl.hard = 1; best.q.goT = 1.6; return; }
    if (best) { intoSpace(S, p, best.q, best.x, best.z, 'through', code, vm); if (style && S.ball.fl) S.ball.fl.hard = 1; return; }
  }
  const lofted = kind === 'cross' || kind === 'lob';
  const T = lofted ? loftT(d) / vm : d / (passV(kind, d) * vm * 0.85);
  // to feet for a pass, into the space ahead for a through ball; the receiver comes to meet it
  let tx = t.x, tz = t.z;
  if (kind === 'pass') { const ld = clamp(T, 0.15, 0.9) * 0.5; tx += t.vx * ld; tz += t.vz * ld; }      // into the path of a moving receiver
  else if (kind === 'cross') { tx += t.vx * T * 0.5; tz += t.vz * T * 0.5; }
  else if (kind === 'through') { // in front of him, as far as he can be there before anybody else, and no further
    let ux = d0 + ax * 0.5, uz = az * 0.5; const rv = hyp(t.vx, t.vz); if (rv > 4 && t.vx * d0 > -1) { ux += t.vx / rv * 1.2; uz += t.vz / rv * 1.2; } uz += clamp((Wd / 2 - t.z) / Wd, -0.5, 0.5) * 0.3; const un = hyp(ux, uz) || 1; ux /= un; uz /= un;
    let bx = t.x, bz = t.z, bs = -1e9;
    for (const l of [3, 6, 9, 12, 15, 18, 22, 26]) {
      if (l > (13 + 13 * pw)) break;
      const x = t.x + ux * l, z = t.z + uz * l; if (x < 4 || x > L - 4 || z < 3 || z > Wd - 3) break;
      const rt = runTime(t, x, z), late = Math.max(0, rollTime(hyp(x - p.x, z - p.z), 44) - rt), s = Math.min(0.5, margin(S, t, x, z) - late) * 2 + l * (0.035 + 0.05 * pw) - Math.max(0, rt - 1.5) * 0.6;
      if (s > bs) { bs = s; bx = x; bz = z; }
    }
    intoSpace(S, p, t, bx, bz, 'through', code, vm); if (style && S.ball.fl) S.ball.fl.hard = 1; t.goT = 1.6; return;
  }
  else {
    // a lobbed one drops where he will be by then, or a step further
    let room = 26;
    for (let i = 0; i < 11; i++) { const o = S.players[(1 - p.team) * 11 + i], fx = (o.x - t.x) * d0, fz = Math.abs(o.z - t.z); if (o.st !== DOWN && fx > 0 && fz < 5 + fx * 0.35) room = Math.min(room, fx); }
    const run = Math.max(0, t.vx * d0) * T * 0.8 + (5 + 0.2 * d) * (1 + 0.6 * pw) * clamp(room / 18, 0.4, 1.15);
    let ux = d0 + ax * 0.9, uz = az * 0.9; const un = hyp(ux, uz); if (un > 0.3) { ux /= un; uz /= un; } else { ux = 0; uz = Math.sign(az); }      // half where the goal is, half where the stick points
    const far = Math.min(run, t.spr * (T + 0.3)); tx += ux * far; tz += uz * far + t.vz * T * 0.4;
  }
  const edge = kind === 'pass' ? 0.8 : 5;          // balls into space are kept well inside the lines
  kickTo(S, p, { x: clamp(tx, edge, L - edge), z: clamp(tz, Math.min(edge, 3), Wd - Math.min(edge, 3)) }, kind, t.id, vm, code);
  if (style && S.ball.fl) S.ball.fl.hard = 1;
  if (kind === 'through' || kind === 'lob') t.goT = 1.6;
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

const OVER = 0.85;
// chance to score with the keeper to beat, same types and stats (1x)
const FAR0 = 0.18, FAR1 = 0.75;
function goalBase(dist) {
  const d = dist / K, T = [[5, 0.68], [9, 0.58], [12, 0.47], [16.5, 0.36], [22, 0.20], [30, 0.10], [40, 0.04]];   // distances as on a real pitch
  if (d <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++) if (d <= T[i][0]) { const a = T[i - 1], c = T[i]; return a[1] + (c[1] - a[1]) * (d - a[0]) / (c[0] - a[0]); }
  return 0.03;
}

// sp: a shot from a set piece, { k: 'fk' | 'pk', side }
// Where the shot will be when it gets to the keeper, and when it gets to the line (the same steps as stepBall)
function shotPath(S, gk) {
  const b = S.ball, fl = b.fl, d0 = dir(fl.team), gx = oppGoalX(fl.team); let { x, y, z, vx, vy, vz } = b, at = null;
  for (let i = 1; i < 240; i++) {
    vy -= G * DT; x += vx * DT; y += vy * DT; z += vz * DT; if (y <= 0) { y = 0; if (vy < -1.6) { vy = -vy * 0.5; vx *= 0.8; vz *= 0.8; } else vy = 0; }
    if (fl.curve && y > 0) { vx += fl.curve.x * DT; vz += fl.curve.z * DT; }
    if (!at && (x - gk.x) * d0 >= -0.7) at = { T: i * DT, x: gk.x, y, z };
    if ((gx - x) * d0 <= 1.0) return { at: at || { T: i * DT, x: gk.x, y, z }, line: { T: i * DT, x: gx - d0 * 1.0, y, z } };
  }
  return null;
}
// How much of what the keeper can manage this shot asks of him (over 1: he cannot get there) and where he has to go for it.
const REACT = 0.11;
function saveNeed(S, gk) {
  const w = shotPath(S, gk); if (!w) return { m: 9, q: { T: 0.5, x: gk.x, z: gk.z } };
  const a = w.at, l = w.line, slow = gk.st === DOWN ? 0.3 : 1;
  let m = a.y > 3.7 ? 9 : Math.abs(a.z - gk.z) / (1.9 + slow * Math.min(5.0, 17 * Math.max(0, a.T - REACT))), q = a;
  const m2 = hyp(l.x - gk.x, l.z - gk.z) / (1.5 + slow * 8.5 * Math.max(0, l.T - 0.25)); if (m2 < m) { m = m2; q = l; }        // off his line: he may still get back
  return { m, q };
}
// He sets off for it: all the way when he saves it, and visibly short of it when he does not.
function goSave(gk, q, saved, m) {
  let x1 = q.x, z1 = q.z; const dz = q.z - gk.z, far = Math.abs(dz);
  if (saved) z1 -= Math.sign(dz) * Math.min(1.1, far);                 // the hands do the last bit
  if (!saved) { x1 = gk.x + (q.x - gk.x) * 0.6; z1 = gk.z + Math.sign(dz) * Math.max(0, Math.min(far - 1.5, m > 1 ? (far / m) - 1.1 : far)); }
  gk.sv = { x0: gk.x, z0: gk.z, x1, z1, t: 0, T: Math.max(q.T, REACT + 0.05) }; gk.vx = gk.vz = 0;
}
function keepers(S, dt) {
  const fl = S.ball.fl;
  for (const gk of [S.players[0], S.players[11]]) {
    const s = gk.sv; if (!s) continue;
    if (!fl || fl.k !== 'shot' || fl.done || gk.st === DOWN) { gk.sv = null; continue; }
    s.t += dt; const k = clamp((s.t - REACT) / (s.T - REACT), 0, 1); gk.x = s.x0 + (s.x1 - s.x0) * k; gk.z = s.z0 + (s.z1 - s.z0) * k; gk.vx = gk.vz = 0;
    if (k > 0 && Math.abs(s.z1 - s.z0) > 0.9) { gk.st = DIVE; gk.stT = Math.max(gk.stT, 0.35); }
  }
}

function doShot(S, p, sub, inp, pw = 0, sp = null) {
  const air = sp && sp.y ? sp : null; if (air) sp = null;             // met in the air: { k: 'head' | 'volley', y }
  S.ball.off = offsideNow(S, p); S.ball.free = 0;
  const b = S.ball, t = p.team, d0 = dir(t), gx = oppGoalX(t), gk = S.players[(1 - t) * 11];
  const dxg = Math.abs(gx - p.x), d = hyp(dxg, Wd / 2 - p.z);
  const q = clamp((p.sho - 20) / 110, 0, 1);
  // which side of the goal
  // Assisted shooting: it always goes at the goal, whichever way he faces. The stick picks the corner: the one its line runs to,
  // or simply up / down; pointing nowhere in particular means the side the keeper leaves open.
  const fwd = inp.mx * d0, zHit = fwd > 0.25 ? p.z + inp.mz / fwd * dxg - Wd / 2 : 0;
  let side = fwd > 0.25 && Math.abs(inp.mz) > 0.12 && Math.abs(zHit) > 0.6 * K ? Math.sign(zHit) : fwd <= 0.25 && Math.abs(inp.mz) > 0.3 ? Math.sign(inp.mz) : (Math.abs(gk.z - Wd / 2) > 0.25 ? -Math.sign(gk.z - Wd / 2) : (rnd(S) < 0.5 ? -1 : 1));
  if (sp) side = sp.side;
  let aimZ = Wd / 2 + side * (sp && sp.k === 'pk' ? 2.6 : 2.85) * K;
  const press = !sp && nearestOpp(S, p).d < 1.8;
  const tk = air ? (air.k === 'head' ? 'hd' : 'ac') : sp && has1(p, 'db') ? 'db' : { shoot: 'ld', power: 'pw', finesse: 'fi', chip: 'ch' }[sub], on = has1(p, tk);      // the playstyle this shot belongs to
  const errDeg = (on ? 0.7 : 1) * ({ shoot: 2.1, power: 3.0, finesse: 1.6, chip: 2.4 })[sub] * (1.3 - 0.6 * q) * (press ? 1.3 : 1) * (p.sprint ? 1.2 : 1) * (1 + d / (70 * K)) * (sp && sp.k === 'pk' ? 0.55 : 1) * (air ? 1.2 : 1);
  const tanE = Math.tan(errDeg * Math.PI / 180);
  aimZ += gauss(S) * d * tanE;
  let aimY = (sub === 'chip' ? 1.2 + rnd(S) * 0.9 : sub === 'power' ? 0.5 + rnd(S) * 1.5 : sub === 'finesse' ? 0.8 + rnd(S) * 1.1 : 0.3 + rnd(S) * 1.2) * K;
  aimY += Math.abs(gauss(S)) * d * tanE * (sub === 'power' ? 0.9 : 0.45);
  // the gauge: a plain tap (0) is the normal shot; filling it adds pace, and past OVER (the red part of the bar) it starts to clear the crossbar
  const vm = 1 + 0.25 * pw;
  if (pw > OVER) aimY += (pw - OVER) / (1 - OVER) * GH * (0.2 + 0.75 * rnd(S));
  const onTarget = aimZ > GZ0 + 0.03 && aimZ < GZ1 - 0.03 && aimY < GH - 0.03;

  // let go of the ball
  const tx = gx - b.x, tz = aimZ - b.z, dh = hyp(tx, tz) || 1;
  const vh = (sub === 'power' ? 54 : sub === 'finesse' ? 38 : sub === 'chip' ? 20 + d * 0.3 : 44) * vm * (sp && sp.k === 'fk' && sub !== 'power' ? 0.84 : 1) * (air ? (air.k === 'head' ? 0.8 : 1.12) : 1) * (on ? 1.1 : 1);      // a free kick goes up and over the wall
  const T = dh / vh;
  b.owner = -1; b.y = air ? air.y : 0.05;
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
  if (on) fire(S, p, tk, 5);
  S.ev.push(['k', sub, 0, p.id]);
  b.fl = { k: 'shot', sub, team: t, by: p.id, to: -1, tp: { x: gx, z: aimZ }, air: false, rolled: {}, t: 0, out: 'miss', done: false, curve, sk: on ? tk : '', fx: on ? skOf(p, tk).m | (FXK[sub] << 10) : 0 };

  // defenders in the way try to block
  const blockBase = ({ shoot: 0.76, power: 0.66, finesse: 0.80, chip: 0.90 })[sub];
  let tried = 0;
  if (sp && sp.k === 'fk') for (const id of S.set.wall) { // the wall
    const o = S.players[id], ox = o.x - p.x, oz = o.z - p.z, perp = Math.abs(ox * p.fz - oz * p.fx);
    if (perp > 1.1 || rnd(S) > ({ shoot: 0.42, power: 0.62, finesse: 0.24, chip: 0.10 })[sub] || rnd(S) < duelP(0.35, skMul(p, tk, o) / skMul(o, 'bl', p), p.sho, o.blk)) continue;
    S.stats.blocks[o.team]++; S.ev.push(['b', o.id, 0]); fire(S, o, 'bl');
    b.x = o.x - d0 * 0.4; b.z = o.z; b.y = 1.2; b.vx = -d0 * (4 + rnd(S) * 7); b.vz = (rnd(S) - 0.5) * 16; b.vy = 3 + rnd(S) * 3;
    setLoose(S, o.team, o.id); return;
  }
  for (let i = 1; i < 11 && tried < 2 && !sp; i++) {
    const o = S.players[(1 - t) * 11 + i];
    if (o.st !== OK) continue;
    const ox = o.x - p.x, oz = o.z - p.z, along = ox * p.fx + oz * p.fz, perp = Math.abs(ox * p.fz - oz * p.fx);
    if (along < 0.4 || along > 8 || perp > (has1(o, 'bl') ? 1.6 : 0.95)) continue;
    tried++;
    if (rnd(S) > duelP(blockBase, skMul(p, tk, o) / skMul(o, 'bl', p), p.sho, o.blk)) {
      S.stats.blocks[o.team]++;
      S.ev.push(['b', o.id, 0]); fire(S, o, 'bl');
      b.x = o.x - d0 * 0.3; b.z = o.z; b.y = 0.6;
      const a = rnd(S) * Math.PI * 2, sp = 5 + rnd(S) * 5;
      b.vx = Math.cos(a) * sp - d0 * 3; b.vz = Math.sin(a) * sp; b.vy = 3 + rnd(S) * 3;
      setLoose(S, o.team, o.id);
      return;
    }
  }
  if (!onTarget) return;
  S.stats.onT[t]++;
  if (sp && sp.k === 'pk') { b.fl.out = pkGoal(S, p, gk, sub, side, sp.dive, tk, pw) ? 'goal' : 'save'; if (b.fl.out === 'save') goSave(gk, shotPath(S, gk).at, true, 0); return; }
  // the keeper
  let base = goalBase(d) * (sp ? 1.5 : 1.18);
  const ang = Math.atan2(Math.abs(Wd / 2 - p.z), Math.max(dxg, 0.5));
  base *= Math.max(0.35, Math.pow(Math.cos(ang), 1.2));
  let odds = base / (1 - base);
  const gkOut = Math.abs(gk.x - ownGoalX(1 - t));
  if (sub === 'power') odds *= d > 18 * K ? 1.6 : 1.1;
  else if (sub === 'finesse') odds *= (d > 9 * K && d < 23 * K && ang > 0.26) ? 1.4 : 1.0;
  else if (sub === 'chip') odds *= gkOut > 3.5 * K ? 1.9 : 0.45;
  odds *= 1 + 0.6 * Math.min(1, pw / OVER);                 // hit harder = harder to stop
  if (press && !air) odds *= 0.8;
  if (air) odds *= air.k === 'head' ? 0.7 : 0.75;           // harder to place than a ball on the ground
  if (gk.st === DOWN) odds *= 12;
  const nd = saveNeed(S, gk); odds *= FAR0 + FAR1 * Math.pow(Math.min(1, nd.m), 1.5);        // straight at him is easy, at full stretch is not
  base = clamp(odds / (1 + odds), 0.02, 0.97);
  b.fl.out = nd.m > 1 || rnd(S) < duelP(base, skMul(p, tk, gk) / (skMul(gk, d < 11 * K ? 'cd' : 'fr', p) * skMul(gk, 'de', p)), p.sho, gk.blk) ? 'goal' : 'save';
  b.fl.gs = d < 11 * K ? 'cd' : 'fr'; goSave(gk, nd.q, b.fl.out === 'save', nd.m);
}

// ------------------------------------------------------------------ duels on the ball carrier
function tackle(S, def, own, kind) {
  const b = S.ball;
  if (own.imT > 0 || own.st === HOLD) return;
  let base = kind === 'slide' ? 0.42 : kind === 'lunge' ? 0.55 : kind === 'gk' ? 0.45 : def.id === S.ctrl[def.team] ? 0.64 : 0.76;   // carrier keeps it: brushing against somebody rarely costs the ball, a tackle asked for with the button is the real threat
  if (own.sprint) base -= 0.05;
  if (own.wk && own.wk.act === 'B3r') base -= 0.15;               // winding up a power shot
  if (kind === 'hard') base = 0.40 - (own.sprint ? 0.05 : 0);
  if (own.wk && own.wk.act !== 'B3r' || charging(S, own)) base += 0.22;      // the ball is about to leave: harder to get to in time
  if (own.skT > 0) base = Math.max(base, 0.74); else if (own.fkT > 0) base = Math.max(base, 0.68);
  const bx = def.x - own.x, bz = def.z - own.z, dd = hyp(bx, bz) || 1;
  if ((bx * own.fx + bz * own.fz) / dd < -0.4) base += 0.08;       // from behind is harder
  base = clamp(base, 0.08, 0.92);
  const oc = (own.skT > 0 || own.fkT > 0) && has1(own, 'tr') ? 'tr' : own.sprint && has1(own, 'ra') ? 'ra' : 'en', dc = kind === 'slide' ? 'sl' : kind === 'hard' ? 'br' : kind === 'gk' ? 'cd' : 'an';
  const keep = rnd(S) < duelP(base, skMul(own, oc, def) / skMul(def, dc, own), own.dri, def.tac);
  S.stats.tk[def.team]++;
  S.ev.push(['t', keep ? own.id : def.id, 0]); if (keep) fire(S, own, oc); else fire(S, def, dc);
  if (keep) {
    def.st = DOWN; def.stT = kind === 'slide' ? 1.1 : kind === 'gk' || kind === 'hard' ? 0.9 : kind === 'auto' ? 0.35 : 0.55; def.cdT = kind === 'auto' ? 1.0 : 1.3; def.ctT = 0; if (has1(own, 'en')) { def.stT += 0.5; def.cdT += 0.5; } def.vx *= 0.3; def.vz *= 0.3;
    own.imT = 0.9;                 // beaten: the carrier gets a moment before the next challenge
    if (foulRoll(S, def, own, kind, (bx * own.fx + bz * own.fz) / dd < -0.4)) return;
    if (def.id === S.ctrl[def.team] && !stays(S, def.team)) { const n = nearestOutfield(S, def.team, own.x + own.vx * 0.4, own.z + own.vz * 0.4, def.id); if (n >= 0) S.ctrl[def.team] = n; }   // hand over to a team-mate who can still help
    return;
  }
  S.stats.tkWon[def.team]++;
  own.st = DOWN; own.stT = 0.55; own.skT = own.fkT = 0; own.wk = null; own.vx *= 0.3; own.vz *= 0.3;
  def.cdT = 0.6;
  if ((kind === 'slide' || kind === 'hard') && !has1(def, dc)) {
    b.vx = def.fx * 7 + (rnd(S) - 0.5) * 3; b.vz = def.fz * 7 + (rnd(S) - 0.5) * 3; b.vy = 1.5;
    setLoose(S, def.team, def.id);
  } else control(S, def);
}

// Radius of the ring drawn under every player: rings touching = tackle. LUNGE is how far the tackle button reaches.
export const RING = 1.2;
const LUNGE = 3.2;
// Step in and go for the ball: the duel decides who comes away with it.
function standTackle(S, p, own, kind) {
  const dx = own.x - p.x, dz = own.z - p.z, d = hyp(dx, dz) || 1, step = Math.max(0, d - 0.9);
  p.x += dx / d * step; p.z += dz / d * step; p.fx = dx / d; p.fz = dz / d;
  tackle(S, p, own, kind);
}

// A kick is being charged. Good for a moment only: nobody can stand there with the button held and be left alone.
const CHARGE_SAFE = 0.8;
const charging = (S, p) => p.id === S.ctrl[p.team] && !!S.inp[p.team].chg && p.chT < CHARGE_SAFE;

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
    // Standing next to somebody takes nothing off him. A tackle goes in when it is asked for with the button (at once, and a step further), or
    // after a while when the defender is right at the ball, on the side where it can be reached. Nobody but a tackler asked for by hand
    // disturbs a kick that is being charged or is already on its way.
    const asked = q.tkQ > 0, d = hyp(q.x - own.x, q.z - own.z);
    if (!asked) {
      const db = hyp(q.x - b.x, q.z - b.z), at = q.role === 'GK' ? db < 1.5 : d < RING * 2 && db < 1.45 && db < d;
      const into = q.role !== 'GK' && db < 1.0 && d < 1.8 && d > 0.1 && ((q.x - own.x) * own.vx + (q.z - own.z) * own.vz) / d > 4;      // the carrier runs straight into him
      if (!at) { q.ctT = Math.max(0, q.ctT - 1 / 60); continue; }
      if (own.wk || own.skT > 0 || charging(S, own)) continue;
      q.ctT += 1 / 60; if (q.ctT < (q.role === 'GK' ? 0.12 : into ? 0.05 : q.id === S.ctrl[q.team] ? 0.35 : 0.6)) continue;
    }
    if (d < (asked ? LUNGE : RING * 2)) { q.tkQ = 0; standTackle(S, q, own, q.role === 'GK' ? 'gk' : asked ? 'lunge' : 'auto'); }
  }
}

// ------------------------------------------------------------------ player actions (from the pad)
// Attack: B1 pass (u lofted, l driven, r driven and low in the air, d pass and go) · B2 through (u lobbed, d send a run)
//         B3 shoot (u chip, r power, d finesse, l fake; a clearance from our own half) · S skill (u d l r = where to)
// Defence: D1 switch · D3 slide · S tackle (l hard) · the press button is held, so it is part of the input state (prs)
const ATK = new Set(['B1', 'B1u', 'B1l', 'B1r', 'B1d', 'B2', 'B2u', 'B3', 'B3u', 'B3r', 'B3d', 'BC']);
// seconds between letting go of the button and the ball leaving the foot
const WINDUP = { B1: 0.07, B1l: 0.08, B1d: 0.07, B2: 0.07, B1u: 0.1, B1r: 0.1, B2u: 0.1, B3: 0.13, B3u: 0.11, B3d: 0.15, B3r: 0.28, BC: 0.1 };

function handleAct(S, t, raw) {
  const cut = raw.indexOf(':'); let act = cut < 0 ? raw : raw.slice(0, cut);
  let pw = 0;                                      // the gauge, 0..1 ("B3:72"); a plain tap is 0
  if (cut >= 0) { const v = Number(raw.slice(cut + 1)); if (Number.isFinite(v)) pw = clamp(v / 100, 0, 1); }
  const p = S.players[S.ctrl[t]], b = S.ball, inp = S.inp[t], has = b.owner === p.id;
  if (ATK.has(act)) {
    if (act[1] === '3' && S.eat[t] > 0) { S.eat[t] = 0; return; }           // this press has already been hit first time
    const held = p.st === HOLD && S.hum[t];
    if (held && p.stT > GK_HOLD - 0.4) return;                                // a press that was still meant for defending
    if (has && (p.st === OK || held)) {
      if (act[1] === '3' && (t === 0 ? p.x : L - p.x) < L / 2) act = 'BC';      // from our own half the shot button clears it
      if (!p.wk) { p.wk = { act, pw, mx: inp.mx, mz: inp.mz, t: WINDUP[act] }; p.kT = Math.max(p.kT, WINDUP[act]); }
    } else if (b.owner < 0 || S.players[b.owner].team === t) S.buf[t] = { act: raw, ttl: b.fl && b.fl.team === t && b.fl.to >= 0 ? 2.6 : 0.9, mx: inp.mx, mz: inp.mz };   // the ball is on its way: played first time when it arrives
    return;
  }
  if (act === 'B2d') { // send someone on a run
    if (b.owner < 0 || S.players[b.owner].team !== t) return;
    let ax = inp.mx, az = inp.mz; const m = hyp(ax, az); if (m > 0.25) { ax /= m; az /= m; } else { ax = dir(t); az = 0; }
    const r = pickTarget(S, S.players[b.owner], 'lob', ax, az, 0.2);
    if (r) { r.goT = 2.4; S.ev.push(['r', r.id]); }
    return;
  }
  if (p.st !== OK) return;
  if (has) {
    if (act === 'B3l') { if (p.cdS <= 0) fake(S, p); }
    else if (act[0] === 'S' && p.cdS <= 0) {
      const d = { Su: [0, 1], Sd: [0, -1], Sl: [-1, 0], Sr: [1, 0] }[act], s = (t === 0) === !S.side ? 1 : -1;     // swipes are directions on the player's own screen
      skill(S, p, d ? d[0] * s : inp.mx, d ? d[1] * s : inp.mz);
    }
    return;
  }
  // without the ball: defend
  const own = b.owner >= 0 ? S.players[b.owner] : null;
  if (act === 'D1') { // switch player: the best placed one, and never the same again right away
    let best = -1, bs = 1e9; const gx = ownGoalX(t), lx = b.x + b.vx * 0.4, lz = b.z + b.vz * 0.4;
    for (let i = 1; i < 11; i++) {
      const q = S.players[t * 11 + i];
      if (q.id === p.id || q.st === DOWN) continue;
      const s = hyp(q.x - lx, q.z - lz) + (Math.abs(q.x - gx) > Math.abs(lx - gx) + 2 ? 7 : 0);       // goal side of the ball is better
      if (s < bs) { bs = s; best = q.id; }
    }
    if (best >= 0) S.ctrl[t] = best;
  } else if (act === 'S' || act === 'Sl') { // standing tackle with a lunge; swiped left: a hard one, further but slower to recover from
    if (p.cdT > 0 || !own || own.team === t) return;
    const hard = act === 'Sl', reach = hard ? LUNGE + 1.2 : LUNGE;
    if (own && own.team !== t && hyp(own.x - p.x, own.z - p.z) < reach) {
      if (own.imT > 0) p.tkQ = 0.5;               // he has only just got the ball: go in the moment he can be challenged
      else standTackle(S, p, own, hard ? 'hard' : 'lunge');
    } else { p.st = DOWN; p.stT = hard ? 0.5 : 0.28; p.cdT = 0.5; }
  } else if (act === 'D3') { // sliding tackle
    if (p.cdT > 0) return;
    let fx = p.fx, fz = p.fz;
    if (own && own.team !== t && hyp(own.x - p.x, own.z - p.z) < 6) { const dx = b.x + b.vx * 0.15 - p.x, dz = b.z + b.vz * 0.15 - p.z, d = hyp(dx, dz) || 1; fx = dx / d; fz = dz / d; }
    else if (hyp(inp.mx, inp.mz) > 0.3) { const m = hyp(inp.mx, inp.mz); fx = inp.mx / m; fz = inp.mz / m; }
    p.st = SLIDE; p.stT = 0.45; p.slHit = false; p.cdT = 1.3; p.vx = fx * 16; p.vz = fz * 16; p.fx = fx; p.fz = fz;
  }
}

// the ball leaves the foot
function strike(S, p, w) {
  const at = w;
  switch (w.act) {
    case 'B1': doPass(S, p, 'pass', at, w.pw); oneTwo(S, p); break;
    case 'B1l': doPass(S, p, 'pass', at, w.pw, 1); oneTwo(S, p); break;
    case 'B1d': doPass(S, p, 'pass', at, w.pw); p.goT = 2.4; break;
    case 'B1u': doPass(S, p, 'cross', at, w.pw); break;
    case 'B1r': doPass(S, p, 'cross', at, w.pw, 2); break;
    case 'B2': doPass(S, p, 'through', at, w.pw); break;
    case 'B2u': doPass(S, p, 'lob', at, w.pw); break;
    case 'B3': doShot(S, p, 'shoot', at, w.pw); break;
    case 'B3u': doShot(S, p, 'chip', at, w.pw); break;
    case 'B3d': doShot(S, p, 'finesse', at, w.pw); break;
    case 'B3r': doShot(S, p, 'power', at, w.pw); break;
    case 'BC': { // clear it: long and high, toward the furthest team-mate that way if there is one
      let ax = at.mx, az = at.mz; const m = hyp(ax, az), d0 = dir(p.team);
      if (m > 0.25 && ax * d0 > -0.2 * m) { ax /= m; az /= m; } else { ax = d0; az = 0; }
      const r = pickTarget(S, p, 'lob', ax, az, 0.6 + 0.4 * w.pw), far = (38 + 24 * w.pw) * K;
      if (r && hyp(r.x - p.x, r.z - p.z) > 24 * K) kickTo(S, p, { x: clamp(r.x + d0 * 3, 4, L - 4), z: r.z }, 'clear', r.id);
      else kickTo(S, p, { x: clamp(p.x + ax * far, 4, L - 4), z: clamp(p.z + az * far, 4, Wd - 4) }, 'clear', -1);
      break;
    }
  }
}

// Skill moves go where they are pointed: forward = knock it on and burst, back = drag it back, sideways = cut across.
function skill(S, p, ax, az) {
  const m = hyp(ax, az);
  if (m > 0.25) { ax /= m; az /= m; } else { ax = p.fx; az = p.fz; }
  const c = ax * p.fx + az * p.fz;
  p.cdS = 0.85; p.wk = null; p.kT = 0;
  if (c > 0.6) { p.skT = 0.42; p.bigT = 0.5; p.vx = ax * p.spr * 1.12; p.vz = az * p.spr * 1.12; p.dph = 0; }
  else if (c < -0.5) { p.skT = 0.42; p.vx = ax * p.jog * 0.95; p.vz = az * p.jog * 0.95; }
  else { p.skT = 0.45; p.vx = ax * p.spr * 0.9 + p.vx * 0.15; p.vz = az * p.spr * 0.9 + p.vz * 0.15; }
  p.fx = p.bhx = ax; p.fz = p.bhz = az;
  S.ev.push(['s', p.id, 0]);
  if (fire(S, p, 'tr')) { // trickster: whoever stands in front may be sent the wrong way
    p.imT = Math.max(p.imT, 0.35);
    for (let i = 1; i < 11; i++) { const o = S.players[(1 - p.team) * 11 + i]; if (o.st === OK && hyp(o.x - p.x, o.z - p.z) < 3.4 && rnd(S) < duelP(0.45, skMul(p, 'tr', o), p.dri, o.tac)) { o.st = DOWN; o.stT = 0.5; o.cdT = 0.9; } }
  }
}

function fake(S, p) {
  p.wk = null; p.kT = 0; p.fkT = 0.45; p.cdS = 1.5; p.vx *= 0.25; p.vz *= 0.25;
  for (let i = 1; i < 11; i++) {
    const o = S.players[(1 - p.team) * 11 + i];
    if (o.st !== OK || hyp(o.x - p.x, o.z - p.z) > 3.4) continue;
    if (rnd(S) < duelP(0.5, skMul(p, 'tr', o), p.dri, o.tac)) { o.st = DOWN; o.stT = 0.5; o.cdT = 0.9; }
  }
  S.ev.push(['s', p.id, 0]); fire(S, p, 'tr');
}

// ------------------------------------------------------------------ AI
const KX = { DF: 0.62, MF: 0.70, FW: 0.66 }, KZ = { DF: 0.42, MF: 0.36, FW: 0.30 };
const PUSH = { DF: 8 * K, MF: 15 * K, FW: 15 * K }, PULL = { DF: 3 * K, MF: 6 * K, FW: 5 * K };
const DEEP = 21, LINE_UP = 0.85, WIDE_ATK = 1.1, WIDE_DEF = 0.82;          // with the ball: use the whole width. Without it: close together, over on the side where the ball is
const MINX = { DF: 8 * K, MF: 14 * K, FW: 28 * K }, MAXX = { DF: 70 * K, MF: 88 * K, FW: 99 * K };

// Runs that nobody asked for: the passer goes on for the return ball, somebody breaks between two defenders, the full-back goes round the outside.
const busy = (S, t) => { let n = 0; for (let i = 1; i < 11; i++) { const p = S.players[t * 11 + i]; if (p.goT > 0 || p.ovT > 0) n++; } return n; };
function oneTwo(S, p) { if (p.role !== 'GK' && uOf(p.team, p.x) > (p.role === 'DF' ? 0.55 : 0.4) * L && (p.role !== 'DF' || Math.abs(p.hv - 0.5) > 0.2) && busy(S, p.team) < 2) { p.goT = 1.7; p.rz = null; } }
function runs(S, own) {
  const t = own.team, P = S.players, bu = uOf(t, own.x), cz = Wd / 2, sd = Math.sign(own.z - cz) || 1;
  if (--S.runC[t] > 0) return; S.runC[t] = 18;
  if (own.role === 'GK' || own.st !== OK || bu < 0.3 * L || busy(S, t) >= 3) return;
  const r = rnd(S), press = nearestOpp(S, own).d;
  if (Math.abs(own.z - cz) > 11 * K && bu > 0.42 * L && bu < 0.86 * L && r < 0.4) { // overlap
    let fb = null, bd = 26 * K; for (let i = 1; i < 11; i++) { const p = P[t * 11 + i]; if (p === own || p.role !== 'DF' || p.st !== OK || Math.abs(p.hv - 0.5) < 0.2 || (p.z - cz) * sd < 6 * K || uOf(t, p.x) > bu + 3 * K) continue; const d = hyp(p.x - own.x, p.z - own.z); if (d < bd) { bd = d; fb = p; } }
    if (fb) { fb.ovT = 3.2; S.runC[t] = 200; return; }
  }
  if (press < 1.8 || r > 0.9) return;                                   // he has to be able to look up
  const line = offLine(S, t); let best = null, bs = -1e9;
  for (let i = 1; i < 11; i++) {
    const p = P[t * 11 + i]; if (p === own || p.role === 'DF' || p.st !== OK || p.hu < 0.42 || p.goT > 0) continue;
    const u = uOf(t, p.x), d = hyp(p.x - own.x, p.z - own.z); if (u < bu - 3 * K || d < 8 * K || d > 34 * K || u < line - 16 * K) continue;
    for (const k of [-10, -5, 0, 5, 10]) {
      const z = p.z + k * K; if (Math.abs(z - cz) > 25 * K) continue; let gap = 9 * K;
      for (let j = 1; j < 11; j++) { const o = P[(1 - t) * 11 + j]; if (o.st !== OUT && Math.abs(uOf(t, o.x) - line) < 9 * K) gap = Math.min(gap, Math.abs(o.z - z)); }
      const s = gap - Math.abs(k) * 0.3 * K - Math.abs(d - 18 * K) * 0.15 + rnd(S) * 3; if (s > bs) { bs = s; best = { p, z }; }
    }
  }
  if (best) { const p = best.p; p.rz = best.z; p.dkT = p.role === 'FW' && uOf(t, p.x) > line - 5 * K ? 0.55 : 0; p.goT = 2.1 + p.dkT; S.runC[t] = 75; }      // a forward on the line shows for the ball first, then goes
}

function computeAI(S) {
  const b = S.ball, P = S.players, own = b.owner >= 0 ? P[b.owner] : null;
  const poss = own ? own.team : (b.fl ? b.fl.team : b.lastTeam);
  const lineT = own ? own.team : -1, line = own ? offLine(S, lineT) - 0.7 : 0;        // runners wait for the pass on the offside line; forwards sometimes go a step too early
  const hold = (p) => { if (p.team !== lineT || p === own) return; const u = p.team === 0 ? p.tx : L - p.tx, li = line + (p.role === 'FW' || p.goT > 0 ? 7 * Math.max(0, Math.sin(S.tick / 47 + p.ph * 3) - 0.62) : 0); if (u > li) p.tx = p.team === 0 ? li : L - li; };
  let px = b.x + b.vx * 0.35, pz = b.z + b.vz * 0.35;
  if (b.fl && b.fl.air) { px = b.fl.tp.x; pz = b.fl.tp.z; }
  if (own && S.phase === 'play') runs(S, own);
  for (let t = 0; t < 2; t++) {
    const atk = poss === t, d0 = dir(t);
    const bxT = t === 0 ? b.x : L - b.x, bzT = t === 0 ? b.z : Wd - b.z;
    let top = 0; for (let i = 1; i < 11; i++) if (P[t * 11 + i].st !== OUT) top = Math.max(top, P[t * 11 + i].hu);
    for (let i = 1; i < 11; i++) {
      const p = P[t * 11 + i], R = p.role;
      let tX = p.hu * L + (bxT - L / 2) * KX[R] + (atk ? PUSH[R] : -PULL[R]);
      if (R === 'FW' && t === lineT) tX = Math.max(tX, Math.min(line + 2.5, bxT + 20 * K));              // on the last defender's shoulder
      if (!atk && R !== 'DF' && S.hunt[t] <= 0) tX = Math.min(tX, bxT + (p.hu >= top - 0.001 && Math.abs(p.hv - 0.5) < 0.2 ? 20 : R === 'FW' ? 9 : 8) * K);      // everybody behind the ball but one, who stays up for the counter
      if (R === 'FW') { if (atk) tX = Math.max(tX, Math.min(bxT + (10 + 5 * Math.sin(S.tick / 70 + p.ph)) * K, 96 * K)); tX = Math.min(tX, bxT + 28 * K); }
      if (R === 'DF' && !atk && bxT > 38 * K) tX += LINE_UP * Math.max(0, bxT - 20 * K - tX);          // hold a line up the pitch while the ball is far away
      if (R === 'DF' && !atk) tX = Math.min(tX, Math.max(bxT - 6 * K, 9 * K));
      tX = clamp(tX, MINX[R], MAXX[R]);
      let tZ = Wd / 2 + (p.hv - 0.5) * Wd * (atk ? WIDE_ATK : WIDE_DEF) + (bzT - Wd / 2) * KZ[R] * (atk ? 0.75 : 1.3) + 1.8 * K * Math.sin(S.tick / 95 + p.ph * 2);
      let wx = t === 0 ? tX : L - tX, wz = t === 0 ? tZ : Wd - tZ;
      if (!atk) { // lean toward the nearest attacker, staying goal side
        let bd = 9 * K, bo = null;
        for (let j = 1; j < 11; j++) { const o = P[(1 - t) * 11 + j]; const dd = hyp(o.x - wx, o.z - wz); if (dd < bd) { bd = dd; bo = o; } }
        const tight = (t === 0 ? wx : L - wx) < 24 * K ? 0.75 : 0.4;       // near our own goal attackers are marked closely
        if (bo) { wx += (bo.x - d0 * 2 - wx) * (R === 'DF' && tight < 0.5 ? 0.15 : tight); wz += (bo.z - wz) * tight; }
      }
      p.tx = clamp(wx, 1, L - 1); p.tz = clamp(wz, 1.5, Wd - 1.5);
      { const d = hyp(p.tx - p.x, p.tz - p.z); p.run = d > (p.run ? 4 : 7.5); }
      if (p.goT > 0) { // sent on a run: straight at the space behind the defence
        if (!atk) p.goT = p.dkT = 0;
        else if (p.dkT > 0) { p.tx = p.x - d0 * 8 * K; p.tz = p.z; p.run = false; }
        else { p.tx = clamp(p.x + d0 * 16 * K, 4, L - 4); p.tz = clamp(p.rz ? p.rz : p.z + (Wd / 2 - p.z) * 0.12, 3, Wd - 3); p.run = true; }
      } else p.rz = null;
      if (p.ovT > 0) { if (!atk) p.ovT = 0; else { p.tx = clamp(b.x + d0 * 13 * K, 4, L - 4); p.tz = p.z < Wd / 2 ? 4 * K : Wd - 4 * K; p.run = true; } }
    }
    // the back line moves as one: level with each other, a little deeper when nobody is on the ball, closing up when one of them steps out
    if (!atk && bxT > 22 * K) {
      const D = []; for (let i = 1; i < 11; i++) { const p = P[t * 11 + i]; if (p.role === 'DF' && p.st === OK && p.id !== S.ctrl[t]) D.push(p); }
      if (D.length > 2) {
        const us = D.map((p) => uOf(t, p.tx)).sort((a, c) => a - c), li = Math.max(us[us.length >> 1], bxT - DEEP * K) - (own && own.role !== 'GK' && nearestOpp(S, own).d > 6 * K ? 2.5 * K : 0);
        for (const p of D) { const u = uOf(t, p.tx), v = u + (li - u) * 0.85; p.tx = t === 0 ? v : L - v; p.tz += (b.z - p.tz) * 0.08; if (Math.abs(p.tx - p.x) > 1.6 * K) p.run = true; }
      }
    }
    if (own && own.team !== t && own.st === HOLD) { // their keeper has it in his hands: nothing to win there, back off and wait for the ball
      const gx = oppGoalX(t); for (let i = 1; i < 11; i++) { const p = P[t * 11 + i]; if (Math.abs(p.tx - gx) < 24 * K) p.tx = gx - d0 * 24 * K; if (Math.abs(p.x - gx) < 24 * K) p.run = true; }
    } else
    // someone always goes to the ball / presses the carrier
    if (!own || own.team !== t) {
      let cid = -1;
      if (b.fl && b.fl.team === t && b.fl.to >= 0) cid = -1;
      else cid = nearestOutfield(S, t, own ? own.x : px, own ? own.z : pz, S.ctrl[t]);
      if (cid >= 0) {
        const p = P[cid];
        if (own) {
          // Without the press button the nearest team-mate only holds him up, a few steps goal side. With it two of them go in.
          const gx = ownGoalX(t), vx = gx - own.x, vz = Wd / 2 - own.z, n = hyp(vx, vz) || 1, prs = S.inp[t].prs || n < 24 * K || (S.hunt[t] > 0 && n > 34 * K);
          const gap = prs ? 0.6 : 5;
          const lead = prs ? 0.25 : 0.1;
          p.tx = own.x + own.vx * lead + vx / n * gap; p.tz = own.z + own.vz * lead + vz / n * gap; p.run = hyp(p.tx - p.x, p.tz - p.z) > (prs ? 0.5 : 2.5);
          if (S.inp[t].prs || (S.hunt[t] > 0 && n > 34 * K)) {
            let c2 = -1, bd = 1e9;
            for (let i = 1; i < 11; i++) { const q = P[t * 11 + i]; if (q === p || q.id === S.ctrl[t] || q.st !== OK) continue; const d = hyp(q.x - own.x, q.z - own.z); if (d < bd) { bd = d; c2 = q.id; } }
            if (c2 >= 0) { const q = P[c2]; q.tx = own.x + own.vx * 0.35; q.tz = own.z + own.vz * 0.35; q.run = true; }
            if (S.hunt[t] > 0) { // and his nearest ways out are closed: somebody steps in between him and each of them
              const used = new Set([p.id, c2, S.ctrl[t]]), outs = []; for (let i = 1; i < 11; i++) { const o = P[own.team * 11 + i], d = hyp(o.x - own.x, o.z - own.z); if (o !== own && o.st === OK && d < 20 * K) outs.push([d, o]); }
              outs.sort((a, c) => a[0] - c[0]); for (const [, o] of outs.slice(0, 2)) {
                const x = o.x + (own.x - o.x) * 0.22, z = o.z + (own.z - o.z) * 0.22; let bi = -1, d3 = 14 * K; for (let i = 1; i < 11; i++) { const q = P[t * 11 + i]; if (used.has(q.id) || q.st !== OK || q.role === 'DF') continue; const d = hyp(q.x - x, q.z - z); if (d < d3) { d3 = d; bi = q.id; } }
                if (bi >= 0) { used.add(bi); P[bi].tx = x; P[bi].tz = z; P[bi].run = true; }
              }
            }
          }
        } else { p.tx = px; p.tz = pz; p.run = true; }
      }
    }
    // support the carrier: one option ahead, one square
    if (own && own.team === t) {
      const near = [];
      for (let i = 1; i < 11; i++) { const p = P[t * 11 + i]; if (p !== own && p.st === OK && p.goT <= 0) near.push(p); }
      near.sort((a, c) => hyp(a.x - own.x, a.z - own.z) - hyp(c.x - own.x, c.z - own.z));
      if (near[0]) { const s = near[0].z >= own.z ? 1 : -1; near[0].tx = clamp(own.x + d0 * 10 * K, 3, L - 3); near[0].tz = clamp(own.z + s * 8 * K, 3, Wd - 3); }
      if (near[1]) { const s = near[1].z >= own.z ? 1 : -1; near[1].tx = clamp(own.x - d0 * 2 * K, 3, L - 3); near[1].tz = clamp(own.z + s * 11 * K, 3, Wd - 3); }
    }
    // someone out wide near their goal: fill the box (near post, far post, penalty spot)
    if (own && own.team === t && own.role !== 'GK' && wide(own)) {
      const gx = oppGoalX(t), s = Math.sign(own.z - Wd / 2) || 1, spots = [[6, 4], [6.5, -5], [12, 0], [15, 7]], used = new Set([own.id]);
      for (const [dx, dz] of spots) {
        const x = gx - d0 * dx * K, z = Wd / 2 + s * dz * K; let bi = -1, bd = 1e9;
        for (let i = 1; i < 11; i++) { const q = P[t * 11 + i]; if (used.has(q.id) || q.st !== OK || q.role === 'DF') continue; const d = hyp(q.x - x, q.z - z); if (d < bd) { bd = d; bi = q.id; } }
        if (bi >= 0) { const q = P[bi]; used.add(bi); q.tx = x; q.tz = z; q.run = hyp(q.x - x, q.z - z) > 3; }
      }
    }
    if (t === lineT) for (let i = 1; i < 11; i++) hold(P[t * 11 + i]);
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
  if (S.ck) { // a corner is in the air: the runs and their markers
    const c = S.ck; c.T -= DT;
    if (c.T <= 0 || b.owner >= 0 || !b.fl || b.fl.k !== 'cross') S.ck = null;
    else {
      for (const q of c.runs) { const p = P[q.id]; if (b.fl.to === q.id) continue; p.tx = q.x; p.tz = q.z; p.run = true; }
      for (const m in c.mark) { const p = P[m], q = P[c.mark[m]]; p.tx = q.x + q.vx * 0.2 + dir(c.team) * 1.3; p.tz = q.z + q.vz * 0.2; p.run = true; }
    }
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
  if (S.inp[t].gk && !(own && own.team === t) && !(b.fl && b.fl.k === 'shot') && Math.abs(b.x - gx) < 45 * K) { // called out by hand: straight at the ball, as far as a good way out of the box
    [tx, tz] = own ? meetPoint(gk, own.x, own.z, own.vx, own.vz, gk.spr) : meetPoint(gk, b.x, b.z, b.vx * 0.8, b.vz * 0.8, gk.spr);
    tx = gx + d0 * Math.min(32 * K, Math.max(1, (tx - gx) * d0)); run = true;
  }
  gk.tx = tx; gk.tz = tz; gk.run = run;
}

function gkDistribute(S, gk) {
  const P = S.players, t = gk.team, d0 = dir(t);
  let best = null, bs = -1e9;
  for (let i = 1; i < 11; i++) {
    const p = P[t * 11 + i], d = hyp(p.x - gk.x, p.z - gk.z);
    const far = has1(gk, 'th');                                          // far throw: straight to somebody up the pitch
    if (d < 8 * K || d > (far ? 72 : 48) * K) continue;
    const s = Math.min(nearestOpp(S, p).d / K, 12) * (far ? 0.6 : 1) - Math.abs(d / K - (far ? 56 : 22)) / 10 + 0.05 * d0 * (p.x - gk.x) / K;
    if (s > bs) { bs = s; best = p; }
  }
  gk.st = OK; gk.stT = 0;
  if (!best) { kickTo(S, gk, { x: gk.x + d0 * 35 * K, z: Wd / 2 }, 'clear', -1); return; }
  const d = hyp(best.x - gk.x, best.z - gk.z);
  kickTo(S, gk, { x: best.x, z: best.z }, d > 30 * K ? 'cross' : 'pass', best.id, has1(gk, 'th') ? 1.25 : 1, 'th');
}

// ------------------------------------------------------------------ movement
// Legs under the body: at a jog anybody can turn on the spot, the nearer to full speed the wider the turn and the longer it takes to stop.
const heft = (v, jog) => clamp((v - jog) / 4, 0, 1);
function steer(p, tvx, tvz, dt) {
  const acc = 40 * p.nim * (1 - 0.42 * heft(hyp(p.vx, p.vz), p.jog)) * dt;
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

// How a player under the thumb moves. At a jog any change of direction is sharp. At speed he has to lean into it: he goes round in a curve
// and slows down, and to go back the other way he brakes first. The sprint builds up over a second or so.
// (Also used by the guest to move his own player without waiting for the host.)
export function drive(o, ux, uz, m, spr, has, jog, fast, k, dt) {
  const v = hyp(o.vx, o.vz), h = heft(v, jog), nim = o.nim || 1;
  if (m < 0.15) { const n = Math.max(0, v - (52 - 22 * h) * nim * dt); if (v > 0) { o.vx *= n / v; o.vz *= n / v; } return; }
  const top = (spr ? fast * (has ? 0.92 : 1) : jog * (has ? 0.97 : 1)) * (m < 0.5 ? 0.55 : 1) * k;
  if (h > 0.08) {
    const c = clamp((o.vx * ux + o.vz * uz) / v, -1, 1), an = Math.acos(c);
    if (an > 0.12) {
      const n = Math.max(jog, v - (an > 2 ? 30 : 4 + 10 * Math.sin(an)) * nim * dt), w = an > 2 ? 0 : Math.min(an, (has ? 36 : 42) * nim / v * dt) * Math.sign(o.vx * uz - o.vz * ux || 1);
      const cw = Math.cos(w), sw = Math.sin(w), x = o.vx / v, z = o.vz / v; o.vx = (x * cw - z * sw) * n; o.vz = (x * sw + z * cw) * n;
      return;
    }
  }
  let al = o.vx * ux + o.vz * uz, px = o.vx - al * ux, pz = o.vz - al * uz;
  const pe = hyp(px, pz), q = Math.max(0, pe - (has ? 46 : 52) * nim * dt); if (pe > 0) { px *= q / pe; pz *= q / pe; }
  if (al < top) al = Math.min(top, al + (al < 0 ? 60 * nim : al < jog * 0.95 ? 36 * nim : (has ? 5 : 5.8) * nim) * dt); else al = Math.max(top, al - 34 * dt);
  o.vx = ux * al + px; o.vz = uz * al + pz;
}

// A kick has been asked for (button down, waiting for the ball, or winding up): the stick now aims the ball, so the player keeps
// running the way he was for a step or two instead of turning with it. o.lk remembers that direction. Returns [x, z, strength].
export const LOCK = 0.8;
export function aimLock(o, on, dx, dz, m, dt) {
  if (!on) { o.lk = null; return [dx, dz, m]; }
  if (!o.lk) { const v = hyp(o.vx, o.vz); o.lk = { x: v > 1.5 ? o.vx / v : 0, z: v > 1.5 ? o.vz / v : 0, m: v > 1.5 ? 1 : 0, t: 0 }; }
  o.lk.t += dt;
  return o.lk.t > LOCK ? [dx, dz, m] : [o.lk.x, o.lk.z, o.lk.m];
}

// Smart assist on the ball: run past a defender who is in the way instead of into him, and do not run it out of play by accident.
function dribbleAssist(S, p, dx, dz) {
  let bd = 5.5, bo = null;
  for (let i = 1; i < 11; i++) { const o = S.players[(1 - p.team) * 11 + i]; if (o.st === DOWN) continue; const d = hyp(o.x - p.x, o.z - p.z); if (d < bd && ((o.x - p.x) * dx + (o.z - p.z) * dz) / (d || 1) > 0.78) { bd = d; bo = o; } }
  if (bo) {
    const side = (bo.x - p.x) * dz - (bo.z - p.z) * dx, a = (side >= 0 ? 1 : -1) * 0.30 * (1 - bd / 7), c = Math.cos(a), s = Math.sin(a);
    [dx, dz] = [dx * c - dz * s, dx * s + dz * c];
  }
  const near = 1.6 + hyp(p.vx, p.vz) * 0.12;
  if (((p.z < near && dz < 0) || (p.z > Wd - near && dz > 0)) && Math.abs(dz) < 0.9) { dz = 0; dx = Math.sign(dx) || 1; }
  if (((p.x < near && dx < 0) || (p.x > L - near && dx > 0)) && Math.abs(dx) < 0.9 && !(p.z > GZ0 && p.z < GZ1)) { dx = 0; dz = Math.sign(dz) || 1; }
  return [dx, dz];
}

function shouldAssist(S, p) {
  const b = S.ball;
  if (b.owner >= 0) return false;
  if (b.fl && b.fl.k === 'shot') return false;
  if (b.fl && b.fl.team === p.team) return b.fl.to === p.id;   // run onto a pass meant for this player
  return true;                                                  // loose ball: go and get it
}

// Where to step in front of an opponent's ground pass that is about to go by, or null when it is out of reach.
function cutPoint(S, p, inp, m) {
  const b = S.ball, fl = b.fl;
  if (!fl || fl.team === p.team || fl.air || fl.k === 'shot' || fl.k === 'clear' || p.role === 'GK' || fl.rolled[p.id] === 1) return null;
  const v = hyp(b.vx, b.vz); if (v < 4) return null;
  const ux = b.vx / v, uz = b.vz / v, rx = p.x - b.x, rz = p.z - b.z, al = rx * ux + rz * uz, pe = hyp(rx - ux * al, rz - uz * al);
  if (al < 0.5 || pe > 4.5) return null;
  if (al > hyp(fl.tp.x - b.x, fl.tp.z - b.z) + 2) return null;           // it stops before it gets to him
  const lead = Math.min(6, pe * 0.5), t = (al + lead) / v, x = b.x + ux * (al + lead), z = b.z + uz * (al + lead);
  if (Math.max(0, pe - CUT_ME * 0.8) > p.spr * Math.max(0, t - 0.12)) return null;      // too far away to get there in time
  if (m > 0.5 && pe > 0.8 && (inp.mx * (x - p.x) + inp.mz * (z - p.z)) / (m * (hyp(x - p.x, z - p.z) || 1)) < -0.5) return null;      // the stick clearly says no
  if (!fl.need) fl.need = {}; if (!(fl.need[p.id] >= pe)) fl.need[p.id] = pe;       // how far he has to come for it
  return [clamp(x, 0.5, L - 0.5), clamp(z, 0.5, Wd - 0.5)];
}

// Top speed right now: rapid is quicker with the ball, quick step explodes out of the blocks.
function runner(S, p, spr, has) {
  if (spr && !p.sprint && p.qsC <= 0 && has1(p, 'qs')) { fire(S, p, 'qs', 5); p.qsT = 0.75; p.qsC = 3; const v = Math.max(hyp(p.vx, p.vz), 1e-3), k = Math.max(1, p.spr / v); if (v > 1) { p.vx *= k; p.vz *= k; } }
  if (spr && has && !p.raF && has1(p, 'ra')) { p.raF = true; fire(S, p, 'ra', 5); }
  return p.spr * (p.qsT > 0 ? 1.22 : 1) * (has && has1(p, 'ra') ? 1.1 : 1);
}

function movePlayers(S, dt) {
  const b = S.ball, P = S.players;
  for (const p of P) {
    if (p.st === OUT) continue;
    if (p.st === DOWN || p.st === HOLD || p.st === DIVE) {
      p.vx *= 0.82; p.vz *= 0.82; p.sprint = false;
      if (p.st === HOLD && S.hum[p.team]) { const i = S.inp[p.team], m = hyp(i.mx, i.mz); if (m > 0.3) { p.fx += (i.mx / m - p.fx) * 0.2; p.fz += (i.mz / m - p.fz) * 0.2; const n = hyp(p.fx, p.fz) || 1; p.fx /= n; p.fz /= n; } }
    }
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
      const cut = human && !has && !own ? cutPoint(S, p, inp, m) : null;      // their pass is going by within a step or two: go and get it, sprint held or not
      let chase = human && (inp.spr || cut) && !has && !coming && (own ? own.team !== p.team : !(b.fl && b.fl.team === p.team)), cx = 0, cz = 0;
      if (chase) {
        if (own) [cx, cz] = meetPoint(p, own.x, own.z, own.vx, own.vz, p.spr * CHASE);
        else if (b.fl && b.fl.k !== 'shot' && b.fl.team !== p.team) { cx = b.fl.tp.x; cz = b.fl.tp.z; }       // their pass: get to where it is going
        else [cx, cz] = meetPoint(p, b.x, b.z, b.vx * 0.8, b.vz * 0.8, p.spr * CHASE);
        if (cut) [cx, cz] = cut;
        if (m > 0.6) { const dx = cx - p.x, dz = cz - p.z, d = hyp(dx, dz); if (d > 0.5 && (inp.mx * dx + inp.mz * dz) / (m * d) < -0.35) chase = false; }
      }
      if (human && !coming && !chase && (m >= 0.15 || !shouldAssist(S, p))) {
        let dx = inp.mx, dz = inp.mz;
        if (m > 1) { dx /= m; dz /= m; }
        let mm = m; [dx, dz, mm] = aimLock(p, has && (inp.chg || !!p.wk || !!S.buf[p.team]), dx, dz, m, dt);
        if (mm > 0.15) {
          const n = hyp(dx, dz); dx /= n; dz /= n;
          if (has) [dx, dz] = dribbleAssist(S, p, dx, dz);
          else if (!own && !b.fl) { // smart assist: roughly toward a loose ball means go and get it
            const [ax, az] = meetPoint(p, b.x, b.z, b.vx * 0.8, b.vz * 0.8, p.spr), ex = ax - p.x, ez = az - p.z, d = hyp(ex, ez);
            if (d > 0.3 && d < 22 && (ex * dx + ez * dz) / d > 0.6) { dx = ex / d; dz = ez / d; }
          }
        }
        if (has && has1(p, 'te') && p.teC <= 0 && mm > 0.5) { // technical: a sharp turn at speed costs nothing and leaves the defender behind
          const v = hyp(p.vx, p.vz); if (v > 5.5 && (p.vx * dx + p.vz * dz) / v < 0.45) { fire(S, p, 'te', 5); p.teC = 1.6; p.imT = Math.max(p.imT, 0.45); p.vx = dx * v; p.vz = dz * v; p.bhx = dx; p.bhz = dz; p.fx = dx; p.fz = dz; }
        }
        const fast = runner(S, p, inp.spr && mm > 0.5, has);
        drive(p, dx, dz, mm, inp.spr, has, p.jog * (has && has1(p, 'te') ? 1.08 : 1), fast, (p.skT > 0 ? 1.15 : 1) * (p.wk ? (p.wk.act === 'B3r' ? 0.4 : 0.8) : p.kT > 0 ? 0.7 : 1), dt);
        p.sprint = inp.spr && mm > 0.5;
      } else {
        let tx = p.tx, tz = p.tz, run = p.run, drop = null;
        if (human) {
          if (chase) { tx = cx; tz = cz; }
          else if (b.fl && b.fl.to === p.id && b.fl.air && (drop = dropPoint(S))) { tx = drop.x; tz = drop.z; }
          else if (b.fl && b.fl.to === p.id && (b.fl.air || b.fl.k === 'through')) { const far = b.fl.air || hyp(b.x - p.x, b.z - p.z) > 7; tx = far ? b.fl.tp.x : b.x; tz = far ? b.fl.tp.z : b.z; }
          else if (coming) { // meet the ball on its line, leaning the way the stick points
            const s = hyp(b.vx, b.vz), k = s < 3 ? 0 : clamp(((p.x - b.x) * b.vx + (p.z - b.z) * b.vz) / (s * s), 0.08, 2);
            tx = b.x + b.vx * k; tz = b.z + b.vz * k;
            const d = hyp(b.x - p.x, b.z - p.z);
            if (m > 0.3 && d > 5 && s >= 3 && !inp.chg && !S.buf[p.team]) { const al = clamp((inp.mx * b.vx + inp.mz * b.vz) / (m * s), -1, 1) * Math.min(5, d * 0.3); tx += b.vx / s * al; tz += b.vz / s * al; }
          } else { tx = b.x + b.vx * 0.12; tz = b.z + b.vz * 0.12; }     // go to the ball
          run = true;
        }
        const dx = tx - p.x, dz = tz - p.z, d = hyp(dx, dz);
        const fast = human ? runner(S, p, run, has) : has && has1(p, 'ra') ? p.spr * 1.08 : p.spr;
        const top = (run ? fast : p.jog * 0.85) * (has ? 0.95 : 1) * (p.kT > 0 ? 0.55 : 1) * (chase ? CHASE : 1);
        const sp = d < 0.25 ? 0 : chase ? top : Math.min(top, d * 6);     // a chaser does not ease off as he arrives
        steer(p, d > 0 ? dx / d * sp : 0, d > 0 ? dz / d * sp : 0, dt);
        p.sprint = run && sp > p.jog;
      }
    }
    p.x += p.vx * dt; p.z += p.vz * dt;
    const sp = hyp(p.vx, p.vz);
    if (sp > 0.8 && p.st !== SLIDE && p.kT <= 0) { const k = Math.min(1, 22 * dt); p.fx += (p.vx / sp - p.fx) * k; p.fz += (p.vz / sp - p.fz) * k; const n = hyp(p.fx, p.fz) || 1; p.fx /= n; p.fz /= n; }
    else if (sp <= 0.8 && p.st === OK && b.owner !== p.id && p.kT <= 0) { const dx = b.x - p.x, dz = b.z - p.z, n = hyp(dx, dz); if (n > 0.5) { p.fx += (dx / n - p.fx) * 0.1; p.fz += (dz / n - p.fz) * 0.1; const k = hyp(p.fx, p.fz) || 1; p.fx /= k; p.fz /= k; } }
    p.x = clamp(p.x, -2.5, L + 2.5); p.z = clamp(p.z, -2.5, Wd + 2.5);
  }
  // keep bodies apart
  for (let i = 0; i < 22; i++) for (let j = i + 1; j < 22; j++) {
    const a = P[i], c = P[j], dx = c.x - a.x, dz = c.z - a.z, d = hyp(dx, dz);
    if (d < 0.75 && d > 1e-4) { const g = (0.75 - d) / d / (a.mass + c.mass), ka = g * c.mass, kc = g * a.mass; a.x -= dx * ka; a.z -= dz * ka; c.x += dx * kc; c.z += dz * kc; }      // the heavier one stands his ground
  }
}

// ------------------------------------------------------------------ ball
function reachOf(p) { return p.role === 'GK' ? 1.9 : 0.95; }

function nearestToBall(S, maxY, filter, wide = 0) {
  const b = S.ball; let best = null, bd = 1e9;
  for (const p of S.players) {
    if (p.st !== OK && !(p.role === 'GK' && p.st === DIVE)) continue;
    if (b.kickT > 0 && p.id === b.lastKicker) continue;
    if (b.y > (p.role === 'GK' ? Math.max(maxY, 2.3) : maxY)) continue;
    if (filter && !filter(p)) continue;
    const d = hyp(p.x - b.x, p.z - b.z);
    const reach = b.fl && b.fl.to === p.id ? 1.7 : Math.max(wide, reachOf(p));            // the intended receiver takes it in more easily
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
  let att = null, ad = 3.3, def = null, dd = 3.4;
  for (const p of P) {
    if (p.st !== OK) continue;
    if (b.kickT > 0 && p.id === b.lastKicker) continue;
    const d = hyp(p.x - b.x, p.z - b.z), lim = p.id === fl.to ? 3.2 : p.role === 'GK' ? 2.6 : p.team !== fl.team && has1(p, 'ae') ? 3.4 : 2.5;
    if (d > lim) continue;
    if (p.team === fl.team) { if (d < ad) { ad = d; att = p; } }
    else if (p.role === 'GK') { def = p; dd = -1; }
    else if (d < dd) { dd = d; def = p; }
  }
  if (!att && !def) return;
  // whoever is only a step late still gets a challenge in, from a worse position
  let edge = 1;
  if (!att && fl.to >= 0) { const r = P[fl.to]; if (r.st === OK && hyp(r.x - b.x, r.z - b.z) < 5) { att = r; edge = 0.75; } }
  if (!def) { let q = null, bd = 4; for (let i = 1; i < 11; i++) { const o = P[(1 - fl.team) * 11 + i], d = hyp(o.x - b.x, o.z - b.z); if (o.st === OK && d < bd) { bd = d; q = o; } } if (q) { def = q; edge = 1.9; } }
  const kicker = P[fl.by];
  if (att && !def) { control(S, att); return; }
  if (!att) {
    if (def.role === 'GK' || nearestOpp(S, def).d > 6 || fl.k === 'clear') control(S, def); else clearBall(S, def);
    return;
  }
  const wants = att.team === fl.team && ((S.buf[att.team] && S.buf[att.team].act.startsWith('B3')) || S.inp[att.team].sh);
  let base = (fl.k === 'throw' ? 0.78 : fl.ck ? 0.24 : fl.k === 'cross' ? 0.38 : fl.k === 'lob' ? 0.45 : 0.5) + (wants ? 0.10 : 0);        // attacking the ball beats waiting for it
  if (def.role === 'GK') base *= 0.6;
  base = Math.min(0.88, base * edge);
  const mk = fl.sk ? skMul(kicker, fl.sk, def) : 1, win = rnd(S) < duelP(base, mk * skMul(att, 'hd', def) / skMul(def, 'ae', att), kicker.pas, def.tac);
  S.ev.push(['a', win ? att.id : def.id, 0]); if (!win) fire(S, def, 'ae'); else if (!wants) fire(S, att, 'hd');
  if (win) control(S, att);
  else if (def.role === 'GK') control(S, def);
  else clearBall(S, def);
}

const CUT_ME = 1.9, CUT_AI = 1.1, BODY = 0.65;
// It hits somebody who could not bring it under control: it comes off him and lies there for whoever is first.
function bounceOff(S, p) {
  const b = S.ball, v = hyp(b.vx, b.vz), a = Math.atan2(b.vz, b.vx) + (rnd(S) < 0.5 ? -1 : 1) * (0.7 + rnd(S) * 1.1), n = Math.min(11, v * 0.4);
  b.vx = Math.cos(a) * n; b.vz = Math.sin(a) * n; b.vy = Math.min(2.2, v * 0.08);
  setLoose(S, p.team, p.id); S.ev.push(['b', p.id, 0]);
}
function groundContact(S) {
  const b = S.ball, fl = b.fl;
  const cut = (fl.k === 'pass' || fl.k === 'through') && !fl.bounced;
  // Opponents in the passing lane: each one gets a try at the moment the ball is closest to him. The nearer it comes to his body the
  // surer he is to take it, and the player under the thumb reaches further than the rest.
  if (cut) for (let i = 1; i < 11; i++) {
    const p = S.players[(1 - fl.team) * 11 + i];
    if (p.st !== OK || fl.rolled[p.id] === 1 || b.y > 1.3) continue;
    const dx = p.x - b.x, dz = p.z - b.z, d = hyp(dx, dz), mine = p.id === S.ctrl[p.team], reach = (mine ? CUT_ME : CUT_AI) + (has1(p, 'it') ? 0.8 : 0);
    if (dx * b.vx + dz * b.vz > 0 && d > 0.5) { fl.rolled[p.id] = 2; continue; }              // still on its way to him
    if (fl.rolled[p.id] !== 2 || d > reach) continue;                                            // never came by, or out of reach
    fl.rolled[p.id] = 1;
    const body = d < (fl.t < 0.12 ? 0.3 : BODY), kicker = S.players[fl.by], far = clamp((Math.max(d, mine && fl.need ? fl.need[p.id] || 0 : 0) - 0.8) / (mine ? 3.4 : reach - 0.8), 0, 1);
    const base = (mine ? 0.32 + 0.36 * far : 0.76 + 0.12 * far) + (fl.hard ? 0.10 : 0) + (fl.t < 0.12 ? 0.22 : 0);       // the chance that the pass gets through
    if (rnd(S) < duelP(base, (fl.sk ? skMul(kicker, fl.sk, p) : 1) / skMul(p, 'it', kicker), kicker.pas, p.blk)) { if (body) { bounceOff(S, p); return; } p.cdT = Math.max(p.cdT, 0.3); continue; }
    S.stats.ints[p.team]++;
    S.ev.push(['i', p.id, 0]); fire(S, p, 'it');
    control(S, p);
    return;
  }
  const p = nearestToBall(S, 1.3, (q) => !cut || q.team === fl.team || q.role === 'GK');
  if (p) control(S, p);
}

function shotFlight(S) {
  const b = S.ball, fl = b.fl, atk = fl.team, d0 = dir(atk), gx = oppGoalX(atk), gk = S.players[(1 - atk) * 11];
  if (!fl.done && ((b.x - gk.x) * d0 >= -0.7 || (gx - b.x) * d0 <= 1.0)) {
    fl.done = true;
    if (fl.out === 'save' && gk.st !== DOWN && Math.abs(b.z - gk.z) < 2) { // never from further than an arm's length
      S.stats.saves[gk.team]++;
      S.ev.push(['v', gk.id, 0]); if (fl.gs) fire(S, gk, fl.gs); const df = fire(S, gk, 'de');
      gk.z += clamp(b.z - gk.z, -0.4, 0.4); gk.vx = gk.vz = 0;
      const sp = hyp(b.vx, b.vz);
      if (fl.sub === 'chip' || sp < 36 || rnd(S) < 0.4) { gk.st = OK; control(S, gk); }
      else { // parried away
        gk.st = DIVE; gk.stT = 0.45;
        const off = b.z - Wd / 2;
        if (!df && Math.abs(off) > 1.9 * K && rnd(S) < 0.6) { // tipped over the bar
          b.vx = d0 * Math.max(0.2, (gx - b.x) * d0) / 0.42; b.vz = Math.sign(off) * 2; b.vy = 14; setLoose(S, gk.team, gk.id); return;
        }
        b.vx = -d0 * (5 + rnd(S) * 5); b.vz = (rnd(S) < 0.5 ? -1 : 1) * (8 + rnd(S) * 6); b.vy = 3 + rnd(S) * 3;
        setLoose(S, gk.team, gk.id);
        if (df) { // deflector: it is pushed to a team-mate, or at least well out of harm's way
          let q = null, bs = -1e9; for (let i = 1; i < 11; i++) { const o = S.players[gk.team * 11 + i], dd = hyp(o.x - gk.x, o.z - gk.z); if (o.st !== OK || dd > 30) continue; const s = Math.min(nearestOpp(S, o).d, 8) - dd * 0.25; if (s > bs) { bs = s; q = o; } }
          const qx = q ? q.x - b.x : -d0 * 10, qz = q ? q.z - b.z : Math.sign(b.z - Wd / 2 || 1) * 20, n = hyp(qx, qz) || 1; b.vx = qx / n * 20; b.vz = qz / n * 20; b.vy = 3;
        }
      }
      return;
    }
    if (gk.st === OK && Math.abs(b.z - gk.z) < 3) { gk.st = DIVE; gk.stT = 0.5; }
  }
  if (hyp(b.vx, b.vz) < 2 && b.y === 0) b.fl = null;
}

function stepBall(S, dt) {
  const b = S.ball;
  if (b.owner >= 0) {
    const o = S.players[b.owner];
    // dribbling: every touch knocks the ball a little ahead and the player runs onto it again, further apart the faster he goes
    const v = hyp(o.vx, o.vz), fast = o.bigT > 0 || o.sprint;
    o.dph += v * dt / (o.bigT > 0 ? 6 : fast ? 4.2 : 2.3); if (o.dph >= 1) o.dph -= Math.floor(o.dph);
    const f = o.dph < 0.3 ? Math.sin(o.dph / 0.3 * Math.PI / 2) : 1 - (o.dph - 0.3) / 0.7;
    const off = o.st === HOLD ? 1.0 : 0.62 + (o.bigT > 0 ? 1.7 : fast ? 0.95 : 0.35) * f * Math.min(1, v / 4);
    const tk = Math.min(1, 16 * dt); o.bhx += (o.fx - o.bhx) * tk; o.bhz += (o.fz - o.bhz) * tk; const bn = hyp(o.bhx, o.bhz) || 1;
    b.x += (o.x + o.bhx / bn * off - b.x) * 0.55; b.z += (o.z + o.bhz / bn * off - b.z) * 0.55;
    b.y = o.st === HOLD && inBox(o.team, o.x, o.z) ? 1.0 : 0; b.vx = o.vx; b.vz = o.vz; b.vy = 0;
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
    if (fl.k !== 'shot' && fl.k !== 'clear' && !(fl.timed && (fl.tp.x - b.x) * b.vx + (fl.tp.z - b.z) * b.vz > 0) && !(fl.k === 'pass' && fl.to >= 0) && b.y === 0 && b.vy === 0) { // a ball played into space is weighted to slow up around where it was aimed, not run out of play
      const dx = fl.tp.x - b.x, dz = fl.tp.z - b.z, sp = hyp(b.vx, b.vz);
      if (sp > 4 && (hyp(dx, dz) < Math.max(8, sp * 0.35) || dx * b.vx + dz * b.vz < 0)) { const ns = Math.max(4, sp - (6 + 2.2 * sp) * dt); b.vx *= ns / sp; b.vz *= ns / sp; }
    }
    if (fl.k === 'shot') shotFlight(S);
    else if (fl.air) {
      const near = hyp(fl.tp.x - b.x, fl.tp.z - b.z) < 2.2 || (fl.tp.x - b.x) * b.vx + (fl.tp.z - b.z) * b.vz < 0;
      const drop = dropPoint(S);
      let hit = null; if (fl.hard && b.y < 1.7 && fl.t > 0.12) hit = nearestToBall(S, 1.7, (q) => q.team !== fl.team && q.role !== 'GK' && q.id !== fl.to && hyp(q.x - b.x, q.z - b.z) < 0.7);
      if (hit) { if (rnd(S) < 0.35) { S.stats.ints[hit.team]++; S.ev.push(['i', hit.id, 0]); control(S, hit); } else bounceOff(S, hit); }
      else if (!drop && b.y < 2.6 && b.vy < 0 && (fl.to < 0 || near || !fl.hard && nearestToBall(S, 2.2, (q) => q.team !== fl.team && hyp(q.x - b.x, q.z - b.z) < 0.8))) aerial(S);
    }
    else groundContact(S);
    if (b.fl && b.fl.k !== 'shot' && b.owner < 0 && hyp(b.vx, b.vz) < 1.0 && b.y === 0) b.fl = null;
  } else {
    const p = nearestToBall(S, 1.5, null, 1.4);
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
      S.score[team]++; S.phase = 'goal'; S.phaseT = CELEBRATE + REPLAY; S.kick = end; S.skip[0] = S.skip[1] = false;
      const by = b.fl ? b.fl.by : b.lastKicker >= 0 ? b.lastKicker : b.owner;
      S.ev.push(['g', team, by >= 0 && (by / 11 | 0) === team ? by : -1]);
      b.owner = -1; b.fl = null;
      return;
    }
    dead(S, b.lastTeam === end ? 'corner' : 'goalkick', b.lastTeam === end ? 1 - end : end);
  } else if (b.z < 0 || b.z > Wd) dead(S, 'throw', 1 - b.lastTeam);
}

function dead(S, type, team) {
  const b = S.ball;
  S.phase = 'dead'; S.phaseT = type === 'throw' ? 0.35 : type === 'corner' ? 0.6 : 0.9; S.restart = { type, team, x: b.x, z: b.z };
  b.owner = -1; b.fl = null; b.off = null; b.vx = b.vy = b.vz = 0;
  for (const p of S.players) p.wk = null;
}

function doRestart(S) {
  const r = S.restart, b = S.ball, P = S.players, t = r.team;
  S.restart = null; S.phase = 'play';
  for (const p of P) { if (p.st !== OK && p.st !== HOLD && p.st !== OUT) { p.st = OK; p.stT = 0; } p.cdT = 0; }
  b.off = null; b.free = 3;                          // no offside straight from a goal kick, throw or corner
  if (r.type === 'goalkick') {
    whistle(S, { type: 'gk', direct: false, team: t, x: ownGoalX(t) + dir(t) * 5.5 * K, z: Wd / 2 + (r.z < Wd / 2 ? -1 : 1) * 4 * K }, 1.5);      // the keeper puts it down and takes it when told to
    return;
  }
  if (r.type === 'corner') whistle(S, { type: 'ck', direct: false, team: t, x: r.x < L / 2 ? 0.4 : L - 0.4, z: r.z < Wd / 2 ? 0.4 : Wd - 0.4 }, 1.9);
  else whistle(S, { type: 'ti', direct: false, team: t, x: clamp(r.x, 2, L - 2), z: r.z < Wd / 2 ? 0.2 : Wd - 0.2 }, 1.1);
}

// ------------------------------------------------------------------ offside, fouls and set pieces
const uOf = (t, x) => (t === 0 ? x : L - x);                            // how far up the pitch, seen by team t
// The offside line for team t: the second-last opponent, never behind the ball or the halfway line.
function offLine(S, t) {
  let a = -1, c = -1;
  for (let i = 0; i < 11; i++) { const o = S.players[(1 - t) * 11 + i]; if (o.st === OUT) continue; const u = uOf(t, o.x); if (u > a) { c = a; a = u; } else if (u > c) c = u; }
  return Math.max(c, uOf(t, S.ball.x), L / 2);
}
function offsideNow(S, kicker) {
  const t = kicker.team, line = offLine(S, t) + 0.45; let r = null;     // level (and a little more) is onside
  for (let i = 1; i < 11; i++) { const p = S.players[t * 11 + i]; if (p !== kicker && p.st !== OUT && uOf(t, p.x) > line) (r || (r = [])).push(p.id); }
  return r;
}
function offside(S, p) {
  S.stats.offs[p.team]++; S.ev.push(['o', p.id]);
  whistle(S, { type: 'fk', direct: false, team: 1 - p.team, x: p.x, z: p.z }, 1.7);
}

const inBox = (t, x, z) => uOf(t, x) < 16.5 * K && Math.abs(z - Wd / 2) < 20.16 * K;      // team t's own penalty area
// A challenge that did not get the ball may be a foul: likelier the wilder it was and from behind.
function foulRoll(S, def, own, kind, behind) {
  const box = inBox(def.team, own.x, own.z);
  let f = ({ slide: 0.42, hard: 0.38, lunge: 0.13, gk: 0.12, auto: 0.02 })[kind] + (behind ? (kind === 'auto' ? 0.04 : 0.12) : 0);
  if (box) f *= kind === 'slide' || kind === 'hard' ? 1 : 0.9;
  if (rnd(S) >= f) return false;
  // cards
  const gx = ownGoalX(def.team), od = hyp(own.x - gx, own.z - Wd / 2); let clear = od < 38 * K;          // nobody else between him and the keeper
  for (let i = 1; i < 11 && clear; i++) { const o = S.players[def.team * 11 + i]; if (o !== def && o.st !== OUT && hyp(o.x - gx, o.z - Wd / 2) < od) clear = false; }
  const r = rnd(S), yel = ({ slide: 0.42, hard: 0.46, lunge: 0.14, gk: 0.2, auto: 0.06 })[kind] + (behind ? 0.18 : 0) + (clear ? 0.35 : 0);
  let card = r < yel ? 1 : 0;
  if (rnd(S) < (kind === 'slide' || kind === 'hard' ? (behind ? 0.07 : 0.02) + (clear && !box ? 0.4 : 0) : 0)) card = 2;
  if (card === 1 && def.yc) card = 3;                                    // second yellow
  if (def.role === 'GK' && card > 1) card = def.yc ? 0 : 1;              // nobody else can go in goal
  if (card === 1 || card === 3) { def.yc++; S.stats.yel[def.team]++; }
  if (card > 1) { def.red = true; S.stats.red[def.team]++; }
  S.stats.foul[def.team]++;
  // advantage: nobody else near him and room in front, so play goes on; if it comes to nothing it is brought back
  if (!box && card < 2 && !S.adv && uOf(own.team, own.x) > 0.45 * L) {
    let near = 1e9; for (let i = 1; i < 11; i++) { const o = S.players[def.team * 11 + i]; if (o !== def && o.st !== OUT) near = Math.min(near, hyp(o.x - own.x, o.z - own.z)); }
    if (near > 5) { S.adv = { team: own.team, x: own.x, z: own.z, T: 2.4, def: def.id, own: own.id, card }; S.stats.adv++; S.ev.push(['w', own.id]); return false; }
  }
  S.ev.push(['f', def.id, own.id, card, box ? 1 : 0]);
  own.st = DOWN; own.stT = 1.2; own.vx *= 0.3; own.vz *= 0.3;
  whistle(S, { type: box ? 'pk' : 'fk', direct: true, team: own.team, x: own.x, z: own.z }, card ? 2.6 : 1.8);
  return true;
}

function stepAdv(S, dt) {
  const a = S.adv, b = S.ball; if (!a) return; a.T -= dt;
  if ((S.phase === 'play' && b.owner >= 0 && S.players[b.owner].team !== a.team) || (S.phase === 'dead' && S.restart && S.restart.team !== a.team)) {
    S.stats.back++; S.restart = null; S.ev.push(['f', a.def, a.own, a.card, 0]);
    whistle(S, { type: 'fk', direct: true, team: a.team, x: a.x, z: a.z }, a.card ? 2.6 : 1.8); return;
  }
  if (a.T <= 0 || S.phase !== 'play' || (b.fl && b.fl.k === 'shot')) { S.adv = null; if (a.card) S.ev.push(['y', a.def]); }      // the card is shown once the move is over
}

function whistle(S, set, secs) {
  const b = S.ball, t = set.team, gx = oppGoalX(t);
  S.adv = null;
  if (set.type === 'pk') { set.x = gx - dir(t) * 11 * K; set.z = Wd / 2; S.stats.pk[t]++; } else if (set.type === 'fk') { set.x = clamp(set.x, 1.5, L - 1.5); set.z = clamp(set.z, 1.5, Wd - 1.5); S.stats.fk[t]++; }
  const d = hyp(gx - set.x, Wd / 2 - set.z);
  set.d = d; set.shot = set.type === 'pk' || (set.direct && d < 34 * K && Math.abs(gx - set.x) > 5 * K); set.wall = []; set.ready = false; set.run = -1; set.T = secs; set.dive = null; set.act = null;
  S.set = set; S.phase = 'foul'; S.phaseT = secs; S.buf[0] = S.buf[1] = null;
  b.owner = -1; b.fl = null; b.off = null; b.vx *= 0.2; b.vz *= 0.2; b.vy = 0;
  for (const p of S.players) { p.wk = null; p.goT = p.ovT = p.dkT = 0; }
}

// Where everybody stands for it.
function arrange(S) {
  const s = S.set, b = S.ball, P = S.players, t = s.team, o = 1 - t, d0 = dir(t), gx = oppGoalX(t), gk = P[o * 11], cz = Wd / 2;
  for (const p of P) { if (p.red && p.st !== OUT) { p.st = OUT; p.stT = 0; p.x = L / 2; p.z = -400; p.vx = p.vz = 0; } if (p.st !== OUT) { p.st = OK; p.stT = 0; } p.cdT = p.imT = p.skT = p.fkT = p.kT = p.tkQ = 0; }
  const team = (k) => P.filter((p) => p.team === k && p.role !== 'GK' && p.st !== OUT);
  const mine = team(t), foes = team(o), near = (a, c) => hyp(a.x - s.x, a.z - s.z) - hyp(c.x - s.x, c.z - s.z);
  if (s.type === 'ck') { cornerPlaces(S, s, mine, foes); return; }
  const tk = s.type === 'gk' ? P[t * 11] : s.shot ? mine.reduce((a, c) => (c.sho + c.pas * 0.3 + (has1(c, 'db') ? 80 : 0) > a.sho + a.pas * 0.3 + (has1(a, 'db') ? 80 : 0) ? c : a)) : mine.slice().sort(near)[0];
  b.x = s.x; b.z = s.z; b.y = 0; b.vx = b.vy = b.vz = 0;
  const ox = tk.x, oz = tk.z; tk.x = s.x; tk.z = s.z; b.owner = tk.id; computeAI(S); b.owner = -1; tk.x = ox; tk.z = oz;
  s.taker = tk.id; b.lastTeam = t; b.lastKicker = tk.id;
  let ux = gx - s.x, uz = cz - s.z; const n = hyp(ux, uz) || 1; ux /= n; uz /= n; if (!s.shot) { ux = d0; uz = 0; }
  s.ux = ux; s.uz = uz; const back = s.shot || s.type === 'gk' ? 3.2 : 1.3;
  if (s.type === 'ti') { throwPlaces(S, s, mine.filter((p) => p !== tk), foes); tk.tx = s.x; tk.tz = s.z + (s.z < cz ? -0.5 : 0.5); S.ctrl[t] = tk.id; S.ctrl[o] = nearestOutfieldBut(S, o, s.x, s.z, s.wall); s.ready = true; return; }
  if (s.type === 'pk') {
    const line = gx - d0 * 18.5 * K; let k = 0;
    for (const p of mine.concat(foes).sort((a, c) => a.z - c.z)) { if (p === tk) continue; p.tx = line - d0 * (k % 2 ? 2.4 : 0); p.tz = cz + (k - 9) * 2.3; k++; }
    gk.tx = gx - d0 * 0.6; gk.tz = cz;
  } else {
    if (s.shot) { // a wall on the line to the near post, a few runners level with each other, the keeper covering the open side
      const near1 = Math.sign(s.z - cz) || 1, px = gx - s.x, pz = cz + near1 * 1.7 * K - s.z, pn = hyp(px, pz), wx = px / pn, wz = pz / pn, cnt = s.d < 26 * K ? 4 : 3;
      const wall = foes.slice().sort((a, c) => hyp(a.x - s.x - wx * 13, a.z - s.z - wz * 13) - hyp(c.x - s.x - wx * 13, c.z - s.z - wz * 13)).slice(0, cnt), wd = Math.min(9.15 * K, pn * 0.55);
      wall.forEach((p, i) => { const q = (i - (cnt - 1) / 2) * 1.5; p.tx = s.x + wx * wd - wz * q; p.tz = s.z + wz * wd + wx * q; s.wall.push(p.id); });
      gk.tx = gx - d0 * 1.0; gk.tz = cz - near1 * 0.9 * K;
    }
    if (s.d < 48 * K) { // attackers for a ball into the box, each with a marker goal side of him
      const u = clamp(s.d * 0.4, 7 * K, 14 * K), run = mine.filter((p) => p !== tk && p.role !== 'DF').sort((a, c) => c.hu - a.hu).slice(0, 4), free = foes.filter((p) => !s.wall.includes(p.id));
      run.forEach((p, i) => {
        p.tx = gx - d0 * u; p.tz = cz + (i - (run.length - 1) / 2) * 5.2 * K;
        let m = null, bd = 1e9; for (const q of free) { const d = hyp(q.x - p.tx, q.z - p.tz); if (d < bd) { bd = d; m = q; } }
        if (m) { free.splice(free.indexOf(m), 1); m.tx = p.tx + d0 * 1.8; m.tz = p.tz + 0.6; }
      });
    }
    for (const p of foes) if (!s.wall.includes(p.id)) { const dx = p.tx - s.x, dz = p.tz - s.z, d = hyp(dx, dz) || 1; if (d < 9.15 * K) { p.tx = clamp(s.x + dx / d * 9.15 * K, 1, L - 1); p.tz = clamp(s.z + dz / d * 9.15 * K, 1, Wd - 1); } }
    const line = Math.max(...foes.map((p) => uOf(t, p.tx)), L / 2) - 0.4;                                // the attackers start onside
    for (const p of mine) if (p !== tk && uOf(t, p.tx) > line) p.tx = t === 0 ? line : L - line;
  }
  if (s.type === 'gk') { // two defenders split to the corners of the box for the short one; the other side stays out of it
    fill(mine.filter((p) => p.role === 'DF'), [-1, 1].map((k) => [ownGoalX(t) + d0 * 10 * K, cz + k * 19 * K]), (p, q) => { p.tx = q[0]; p.tz = q[1]; });
    for (const p of foes) if (uOf(t, p.tx) < 25 * K) p.tx = ownGoalX(t) + d0 * 25 * K;
  }
  tk.tx = clamp(s.x - ux * back, -2, L + 2); tk.tz = clamp(s.z - uz * back, -2, Wd + 2);
  S.ctrl[t] = tk.id;
  S.ctrl[o] = s.type === 'pk' ? gk.id : nearestOutfieldBut(S, o, s.x, s.z, s.wall);
  s.ready = true;
}
// Each spot is taken by whoever has the shortest way to it.
function fill(list, spots, put) { const free = list.slice(); for (const q of spots) { let m = null, bd = 1e9; for (const p of free) { const d = hyp(p.x - q[0], p.z - q[1]); if (d < bd) { bd = d; m = p; } } if (!m) return free; free.splice(free.indexOf(m), 1); put(m, q); } return free; }

// A throw: a few team-mates come and offer themselves, most of them marked; the thrower stands on the line with the ball over his head.
function throwPlaces(S, s, mine, foes) {
  const d0 = dir(s.team), inn = s.z < Wd / 2 ? 1 : -1, at = (x, z) => [clamp(s.x + d0 * x * K, 3, L - 3), s.z + inn * z * K], got = [];
  s.ux = d0 * 0.45; s.uz = inn * 0.89;
  fill(mine, [at(8, 4.5), at(-1, 9), at(-9, 6), at(19, 6)], (p, q) => { p.tx = q[0]; p.tz = q[1]; got.push(p); });
  const put = (p, m) => { p.tx = m.tx + d0 * 2.4; p.tz = m.tz + inn * 1.6; };
  const rest = foes.slice(); for (const m of [got[0], got[1], got[3]]) if (m) { let b = null, bd = 1e9; for (const f of rest) { const d = hyp(f.x - m.tx, f.z - m.tz); if (d < bd) { bd = d; b = f; } } if (b) { rest.splice(rest.indexOf(b), 1); put(b, m); } }
  for (const p of foes) { const dx = p.tx - s.x, dz = p.tz - s.z, d = hyp(dx, dz) || 1; if (d < 4 * K) { p.tx = clamp(s.x + dx / d * 4 * K, 1, L - 1); p.tz = clamp(s.z + dz / d * 4 * K, 1, Wd - 1); } }
}
// Throws it to the one the stick points at; without the stick, to whoever is free. The gauge is how far he looks.
function throwIn(S, p, a) {
  const b = S.ball, m = hyp(a.mx, a.mz), ax = m > 0.25 ? a.mx / m : 0, az = m > 0.25 ? a.mz / m : 0, ideal = (9 + 19 * a.pw) * K; let best = null, bs = -1e9;
  for (let i = 1; i < 11; i++) {
    const q = S.players[p.team * 11 + i]; if (q === p || q.st !== OK) continue;
    const dx = q.x - p.x, dz = q.z - p.z, d = hyp(dx, dz) || 1; if (d > (24 + 12 * a.pw) * K) continue;
    const v = Math.min(nearestOpp(S, q).d, 8) * (m > 0.25 ? 0.08 : 0.3) - Math.abs(d - ideal) / (9 * K) - (m > 0.25 ? 2.6 * Math.acos(clamp((dx * ax + dz * az) / d, -1, 1)) : 0);
    if (v > bs) { bs = v; best = q; }
  }
  if (!best) best = S.players[nearestOutfield(S, p.team, p.x, p.z, p.id)];
  const o = nearestOpp(S, best), ox = o.p ? best.x - o.p.x : 0, oz = o.p ? best.z - o.p.z : 0, on = hyp(ox, oz) || 1, sh = o.d < 6 ? 1.3 : 0;        // on the side away from his marker
  const tp = { x: clamp(best.x + ox / on * sh, 1, L - 1), z: clamp(best.z + oz / on * sh, 1.2, Wd - 1.2) }, d = hyp(tp.x - b.x, tp.z - b.z), T = 0.32 + d / (21 * K);
  b.free = 3; kickTo(S, p, tp, 'throw', best.id); b.y = 2.4; b.vx = (tp.x - b.x) / T; b.vz = (tp.z - b.z) / T; b.vy = (0.9 - 2.4 + G * T * T / 2) / T; b.fl.air = true;
}

// A corner: runners start outside the six-yard box and attack near post, centre and far post as it is struck, each with a marker.
const CK = [[5.5, 5], [6.5, -5.5], [10, 0.5], [11.5, -3.5], [19, 3]];
function cornerPlaces(S, s, mine, foes) {
  const P = S.players, b = S.ball, t = s.team, o = 1 - t, d0 = dir(t), gx = oppGoalX(t), cz = Wd / 2, sd = Math.sign(s.z - cz), tall = (p) => p.ht * 14 + p.sho * 0.3 + (has1(p, 'hd') ? 60 : 0);
  const byAir = mine.slice().sort((a, c) => tall(c) - tall(a)), keep = byAir.slice(0, 3), deep = mine.filter((p) => !keep.includes(p)).sort((a, c) => a.hu - c.hu);
  const tk = mine.filter((p) => !keep.includes(p)).reduce((a, c) => (c.pas + (has1(c, 'db') || has1(c, 'wh') ? 80 : 0) > a.pas + (has1(a, 'db') || has1(a, 'wh') ? 80 : 0) ? c : a));
  const back = deep.filter((p) => p !== tk).slice(0, 2), box = mine.filter((p) => p !== tk && !back.includes(p));
  b.x = s.x; b.z = s.z; b.y = 0; b.vx = b.vy = b.vz = 0; s.taker = tk.id; b.lastTeam = t; b.lastKicker = tk.id;
  s.ux = d0 * -0.42; s.uz = -sd * 0.9; { const n = hyp(s.ux, s.uz); s.ux /= n; s.uz /= n; }
  s.runs = []; s.spot = {};
  const start = (p, q, k) => { const x = gx - d0 * q[0] * K, z = cz + sd * q[1] * K; p.tx = x - d0 * (k < 4 ? 6.5 : 1) * K; p.tz = z - sd * (k < 4 ? 2.4 * K : 0); s.runs.push({ id: p.id, x, z, k }); if (k < 4) s.spot[k] = p.id; };
  // the best in the air go to the spots the ball can be aimed at
  const left = box.slice(); CK.forEach((q, k) => { let m; if (k < 3) m = keep[k]; else { m = null; let bd = 1e9; for (const p of left) if (!keep.includes(p)) { const d = hyp(p.x - (gx - d0 * q[0] * K), p.z - (cz + sd * q[1] * K)); if (d < bd) { bd = d; m = p; } } } if (m && left.includes(m)) { left.splice(left.indexOf(m), 1); start(m, q, k); } });
  const short = left.shift(); if (short) { short.tx = gx - d0 * 9 * K; short.tz = s.z - sd * 5 * K; s.short = short.id; }
  left.forEach((p, i) => { p.tx = gx - d0 * 26 * K; p.tz = cz + (i ? -1 : 1) * 9 * K; });
  back.forEach((p, i) => { p.tx = L / 2 + d0 * 3 * K; p.tz = cz + (i ? -8 : 8) * K; });
  P[t * 11].tx = ownGoalX(t) + d0 * 12 * K; P[t * 11].tz = cz;
  // defenders: one on the near post, one toward the short corner, a marker each, the rest stay up
  const gk = P[o * 11]; gk.tx = gx - d0 * 1.0; gk.tz = cz - sd * 0.6; let free = foes.slice().sort((a, c) => a.hu - c.hu); const up = free.splice(-1); s.mark = {};
  free = fill(free, s.runs.map((q) => [P[q.id].tx, P[q.id].tz, q.id]), (m, q) => { m.tx = q[0] + d0 * 2; m.tz = q[1]; s.mark[m.id] = q[2]; });
  free = fill(free, [[gx - d0 * 1.2, cz + sd * 3.4 * K], [gx - d0 * 10 * K, s.z - sd * 11 * K]], (m, q) => { m.tx = q[0]; m.tz = q[1]; });
  free.forEach((p, i) => { p.tx = gx - d0 * 14 * K; p.tz = cz + (i ? -4 : 4) * K; }); up.forEach((p) => { p.tx = L / 2 - d0 * 1 * K; p.tz = cz; });
  tk.tx = clamp(s.x - s.ux * 2.6, -2, L + 2); tk.tz = clamp(s.z - s.uz * 2.6, -2, Wd + 2);
  S.ctrl[t] = tk.id; let bi = -1, bd = 1e9; for (const p of foes) { const d = hyp(p.tx - (gx - d0 * 8 * K), p.tz - cz); if (d < bd) { bd = d; bi = p.id; } } S.ctrl[o] = bi;
  s.ready = true;
}
// where it is aimed: 1 near post, 0 centre, -1 far post (the stick, up or down the screen)
export const ckZone = (mz, z) => { const v = mz * Math.sign(z - Wd / 2); return v > 0.33 ? 1 : v < -0.33 ? -1 : 0; };
export const ckSpot = (t, z, zone) => { const q = CK[zone === 1 ? 0 : zone === -1 ? 1 : 2]; return { x: oppGoalX(t) - dir(t) * q[0] * K, z: Wd / 2 + Math.sign(z - Wd / 2) * q[1] * K }; };
function cornerKick(S, s, p, a) {
  S.ball.free = 3;
  if (a.act[1] === '1' && a.act !== 'B1u' && a.act !== 'B1r') {
    const q = s.short !== undefined ? S.players[s.short] : null;
    if (q && hyp(a.mx, a.mz) < 0.25) kickTo(S, p, { x: q.x, z: q.z }, 'pass', q.id, 1, 'tk'); else doPass(S, p, 'pass', a, a.pw);
    return;
  }
  const zone = ckZone(a.mz, s.z), sp = ckSpot(s.team, s.z, zone), id = s.spot[zone === 1 ? 0 : zone === -1 ? 1 : 2], low = a.act === 'B3r' || a.act === 'B1r';
  S.ck = { T: 2.2, team: s.team, runs: s.runs, mark: s.mark };
  kickTo(S, p, sp, 'cross', id === undefined ? nearestOutfield(S, s.team, sp.x, sp.z, p.id) : id, (low ? 1.3 : 1) * (1 + 0.2 * a.pw), has1(p, 'db') ? 'db' : 'wh');
  if (S.ball.fl) { S.ball.fl.ck = true; if (low) S.ball.fl.hard = 1; }
}
function nearestOutfieldBut(S, t, x, z, skip) {
  let best = -1, bd = 1e9;
  for (let i = 1; i < 11; i++) { const p = S.players[t * 11 + i]; if (p.st === OUT || skip.includes(p.id)) continue; const d = hyp(p.tx - x, p.tz - z); if (d < bd) { bd = d; best = p.id; } }
  return best < 0 ? nearestOutfield(S, t, x, z, -1) : best;
}

function stepSet(S, dt) {
  const s = S.set, b = S.ball, P = S.players, t = s.team, o = 1 - t, live = S.phase !== 'foul';
  if (!live && !s.ready) { // the whistle has gone: everyone slows down, then walks into place
    for (const p of P) { if (p.st === OUT) continue; p.vx *= 0.9; p.vz *= 0.9; p.x += p.vx * dt; p.z += p.vz * dt; p.sprint = false; }
    b.vx *= 0.92; b.vz *= 0.92; b.x += b.vx * dt; b.z += b.vz * dt; if (b.y > 0) { b.vy -= G * dt; b.y = Math.max(0, b.y + b.vy * dt); }
    if (s.T - S.phaseT > (s.type === 'ck' || s.type === 'ti' || s.type === 'gk' ? 0.05 : s.T > 2 ? 1.1 : 0.7)) arrange(S);
  }
  if (s.ready) for (const p of P) {
    if (p.st === OUT || (live && p.id === s.taker && s.run >= 0)) continue;
    if (p.st === DIVE) { p.z += p.vz * dt; p.vz *= 0.82; continue; }        // the keeper has gone early
    const dx = p.tx - p.x, dz = p.tz - p.z, d = hyp(dx, dz), v = Math.min(live ? 9 : 34, d * 7);
    p.vx = d > 0.05 ? dx / d * v : 0; p.vz = d > 0.05 ? dz / d * v : 0; p.x += p.vx * dt; p.z += p.vz * dt; p.sprint = false;
    const fx = d > 1 ? dx / d : s.x - p.x, fz = d > 1 ? dz / d : s.z - p.z, n = hyp(fx, fz) || 1; p.fx = fx / n; p.fz = fz / n;
  }
  if (!live) {
    S.inp[0].acts.length = S.inp[1].acts.length = 0;
    if (S.phaseT <= 0) {
      if (!s.ready) arrange(S);
      const all = s.type === 'pk';
      for (const p of P) if (p.st !== OUT && (all || p.id === s.taker || s.wall.includes(p.id))) { p.x = p.tx; p.z = p.tz; p.vx = p.vz = 0; }
      S.phase = s.type === 'pk' ? 'pk' : 'fk'; S.phaseT = s.type === 'ti' ? 6 : s.type === 'gk' ? 15 : 9; if (s.type === 'ti') b.y = 2.4;
    }
    return;
  }
  const tk = P[s.taker], gk = P[o * 11], inp = S.inp[t], op = S.inp[o];
  // the keeper may go early (and give it away); otherwise he goes where the stick points when the ball is struck
  if (s.type === 'pk' && s.dive === null && op.acts.includes('DV')) { s.dive = Math.abs(op.mz) > 0.35 ? Math.sign(op.mz) : 0; diveNow(gk, s.dive); }
  if (s.run < 0) {
    for (const raw of inp.acts) {
      let act = raw.split(':')[0]; const v = Number(raw.split(':')[1]), pw = Number.isFinite(v) ? clamp(v / 100, 0, 1) : 0;
      if (!ATK.has(act)) continue;
      if (s.type === 'pk') { if (act[1] !== '3') continue; } else if (s.type === 'ck' || s.type === 'ti') { /* any button */ } else if (act === 'B1d') act = 'B1'; else if (act[1] === '3' && !s.shot) act = 'BC';
      s.act = { act, pw, mx: inp.mx, mz: inp.mz }; break;
    }
    if (!s.act && S.phaseT <= 0) s.act = s.type === 'pk' ? { act: 'B3', pw: 0.2, mx: 0, mz: rnd(S) < 0.5 ? -1 : 1 } : { act: s.type === 'ck' ? 'B3' : 'B1', pw: 0, mx: 0, mz: 0 };
    if (s.act) { s.run = s.type === 'pk' ? 0.42 : s.type === 'ti' ? 0.14 : s.act.act[1] === '3' ? 0.30 : 0.12; s.T = s.run; s.sx = tk.x; s.sz = tk.z; }
  }
  inp.acts.length = op.acts.length = 0;
  if (s.run < 0) return;
  s.run -= dt;                                                          // the run-up
  const k = 1 - Math.max(0, s.run) / s.T, ex = s.x - s.ux * 0.5, ez = s.z - s.uz * 0.5;
  tk.x = s.sx + (ex - s.sx) * k; tk.z = s.sz + (ez - s.sz) * k; tk.vx = (ex - s.sx) / s.T; tk.vz = (ez - s.sz) / s.T; tk.fx = s.ux; tk.fz = s.uz; tk.sprint = true;
  if (s.run > 0) return;
  tk.sprint = false; tk.vx *= 0.3; tk.vz *= 0.3;
  const a = s.act, sub = { B3: 'shoot', B3u: 'chip', B3d: 'finesse', B3r: 'power' }[a.act];
  S.phase = 'play'; S.phaseT = 0; b.owner = tk.id;
  if (s.type === 'ck' || s.type === 'ti') { if (s.type === 'ck') cornerKick(S, s, tk, a); else throwIn(S, tk, a); S.set = null; return; }
  if (Math.abs(a.mx) + Math.abs(a.mz) < 0.25) { a.mx = s.ux; a.mz = s.uz; if (sub) a.mz = 0; }
  if (sub && s.type === 'pk') {
    if (s.dive === null) { s.dive = Math.abs(op.mz) > 0.35 ? Math.sign(op.mz) : 0; diveNow(gk, s.dive); }
    doShot(S, tk, sub, a, a.pw, { k: 'pk', side: Math.abs(a.mz) > 0.35 ? Math.sign(a.mz) : 0, dive: s.dive });
    S.ctrl[o] = nearestOutfield(S, o, b.x, b.z, -1);
  } else if (sub) doShot(S, tk, sub, a, a.pw, { k: 'fk', side: goalSide(s.ux, s.uz, a.mx, a.mz) || -Math.sign(gk.z - Wd / 2) || 1 });
  else { if (s.type === 'gk') b.free = 3; strike(S, tk, a); if (tk.role === 'GK' && S.ctrl[t] === tk.id) S.ctrl[t] = nearestOutfield(S, t, b.fl ? b.fl.tp.x : b.x, b.fl ? b.fl.tp.z : b.z, -1); }
  S.set = null;
}
// Which side of the goal (in z) a stick means that points left or right of the line from the ball to the goal; 0: neither
export const goalSide = (ux, uz, mx, mz) => { const v = mz * ux - mx * uz; return Math.abs(v) > 0.3 ? Math.sign(v) * Math.sign(ux || 1) : 0; };
function diveNow(gk, side) { if (!side) return; gk.st = DIVE; gk.stT = 0.95; gk.vz = side * 36; gk.vx = 0; }

// A penalty: where it goes against where the keeper goes.
function pkGoal(S, p, gk, sub, side, dive, ty, pw) {
  if (side !== dive) return true;                                     // he went the other way
  let base = side === dive ? ({ shoot: 0.42, power: 0.56, finesse: 0.48, chip: 0.2 })[sub] : ({ shoot: 0.95, power: 0.97, finesse: 0.93, chip: 0.95 })[sub];
  if (side === dive && side === 0) base *= 0.5;
  base = clamp(base + 0.1 * Math.min(1, pw / OVER), 0.03, 0.97);
  return rnd(S) < duelP(base, side === dive ? skMul(p, ty, gk) / (skMul(gk, 'fr', p) * skMul(gk, 'cd', p)) : 1, p.sho, gk.blk);
}

// ------------------------------------------------------------------ one tick
export function step(S) {
  const dt = DT, b = S.ball, P = S.players;
  S.tick++;
  if (S.phase === 'end') return;
  if (S.phase !== 'play') {
    S.phaseT -= dt;
    if (S.phase === 'kickoff') { // the kicking side starts it with the pass button; it starts by itself after a while
      const acts = S.inp[S.kick].acts, go = acts.some((a) => a[0] === 'B');
      if (S.phaseT <= 0 && (go || S.phaseT < -5)) {
        S.phase = 'play'; S.count = false; S.phaseT = 0;
        const k = P[b.owner], s = hyp(S.inp[S.kick].mx, S.inp[S.kick].mz) > 0.3 ? S.inp[S.kick] : { mx: -dir(S.kick) * 0.6, mz: 0.8 };
        doPass(S, k, 'pass', s, 0);
      }
      S.inp[0].acts.length = S.inp[1].acts.length = 0;
      return;
    }
    if (S.phase === 'foul' || S.phase === 'fk' || S.phase === 'pk') { stepSet(S, dt); return; }
    if (S.phase === 'half') { for (const t of [0, 1]) if (S.inp[t].acts.includes('K')) S.skip[t] = true; if (S.skip[0] && S.skip[1]) S.phaseT = 0; }
    if (S.phase === 'goal') { // the replay can be left early when both want to
      for (const t of [0, 1]) if (S.inp[t].acts.includes('K')) S.skip[t] = true;
      if (S.skip[0] && S.skip[1] && S.phaseT <= REPLAY) S.phaseT = 0;
    }
    for (const t of [0, 1]) S.inp[t].acts.length = 0;
    if (S.phase !== 'end') {
      for (const p of P) { p.vx *= 0.9; p.vz *= 0.9; p.x += p.vx * dt; p.z += p.vz * dt; p.sprint = false; }
      if (S.phase === 'goal') { stepBall(S, dt); if (b.x < -1.9 * K) { b.x = -1.9 * K; b.vx = b.vz = 0; } if (b.x > L + 1.9 * K) { b.x = L + 1.9 * K; b.vx = b.vz = 0; } }
    }
    if (S.phaseT <= 0) {
      if (S.phase === 'goal' && S.gg) { S.phase = 'end'; S.ev.push(['e']); }
      else if (S.phase === 'goal') { placeKickoff(S, S.kick); S.phase = 'kickoff'; S.phaseT = 0.6; }
      else if (S.phase === 'half') { S.side = 1; placeKickoff(S, 1); S.phase = 'kickoff'; S.phaseT = 3; S.count = true; }
      else if (S.phase === 'dead') doRestart(S);
    }
    return;
  }
  // timers
  for (const p of P) {
    if (b.owner === p.id && S.inp[p.team].chg) p.chT += dt; else if (p.chT > 0) p.chT = Math.max(0, p.chT - dt);
    if (p.qsT > 0) p.qsT -= dt; if (p.qsC > 0) p.qsC -= dt; if (p.teC > 0) p.teC -= dt;
    if (p.cdT > 0) p.cdT -= dt; if (p.tkQ > 0) p.tkQ -= dt; if (p.goT > 0) p.goT -= dt; if (p.ovT > 0) p.ovT -= dt; if (p.dkT > 0) p.dkT -= dt; if (p.bigT > 0) p.bigT -= dt; if (p.cdS > 0) p.cdS -= dt; if (p.skT > 0) p.skT -= dt; if (p.fkT > 0) p.fkT -= dt; if (p.imT > 0) p.imT -= dt; if (p.kT > 0) p.kT -= dt;
    if (p.st !== OK && p.st !== OUT) {
      p.stT -= dt;
      if (p.stT <= 0) {
        if (p.st === HOLD) { if (b.owner === p.id) gkDistribute(S, p); else p.st = OK; }
        else if (p.st === SLIDE) { p.st = DOWN; p.stT = p.slHit ? 0.45 : 0.9; }
        else p.st = OK;
      }
    }
  }
  for (const p of P) if (p.wk) { const i = S.inp[p.team]; if (p.id === S.ctrl[p.team] && hyp(i.mx, i.mz) > 0.3) { p.wk.mx = i.mx; p.wk.mz = i.mz; }      // the aim can still change until the ball is struck
    if ((p.st !== OK && !(p.st === HOLD && S.hum[p.team])) || b.owner !== p.id) p.wk = null; else if ((p.wk.t -= dt) <= 0) { const w = p.wk; p.wk = null; strike(S, p, w); } }
  if (b.kickT > 0) b.kickT -= dt; if (b.free > 0) b.free -= dt;
  if (b.owner >= 0) S.stats.poss[P[b.owner].team]++;

  for (const t of [0, 1]) if (S.hunt[t] > 0) S.hunt[t] -= dt;
  computeAI(S);
  for (const t of [0, 1]) { if (S.inp[t].sh) S.shT[t] += dt; else { S.shT[t] = 0; } }
  for (const t of [0, 1]) { const acts = S.inp[t].acts; while (acts.length) { const a = acts.shift(); if (S.phase === 'play') handleAct(S, t, a); } }
  for (const t of [0, 1]) if (S.eat[t] > 0 && !S.inp[t].sh) S.eat[t] = Math.max(0, S.eat[t] - dt);
  movePlayers(S, dt);
  keepers(S, dt);
  stepBall(S, dt);
  for (const t of [0, 1]) { // first-time pass or shot that was asked for while the ball was arriving
    const q = S.buf[t];
    if (!q) continue;
    q.ttl -= dt;
    if (q.ttl <= 0 || S.phase !== 'play') { S.buf[t] = null; continue; }
    if (b.owner === S.ctrl[t] && P[b.owner].st === OK) { S.buf[t] = null; if (Math.hypot(S.inp[t].mx, S.inp[t].mz) < 0.25) { S.inp[t].mx = q.mx; S.inp[t].mz = q.mz; } handleAct(S, t, q.act); const k = P[b.owner]; if (k && k.wk) k.wk.t = Math.min(k.wk.t, 0.05); }
  }
  if (S.phase === 'play') autoTackles(S);
  if (S.phase === 'play') checkBounds(S);
  stepAdv(S, dt); if (S.phase === 'foul') return;

  if (S.phase === 'play' || S.phase === 'dead') {
    S.time -= dt;
    const shotOn = b.fl && b.fl.k === 'shot' && !b.fl.done;            // the whistle waits for a shot that is on its way
    if (S.half === 1 && S.time <= MATCH_SECONDS / 2) { if (shotOn) S.time = MATCH_SECONDS / 2; else { S.half = 2; S.time = MATCH_SECONDS / 2; S.phase = 'half'; S.phaseT = 3.5; S.skip[0] = S.skip[1] = false; S.restart = null; S.ev.push(['h']); } }
    if (S.time <= 0) {
      S.time = 0;
      if (!shotOn && S.ko && S.score[0] === S.score[1]) { // a cup match needs a winner: another minute, the next goal decides
        S.ev.push(['h']); S.kick = S.gg ? 1 - S.kick : 0; S.gg = true; S.restart = null; S.time = 60; placeKickoff(S, S.kick); S.phase = 'kickoff'; S.phaseT = 3; S.count = true;
      } else if (!shotOn) { S.phase = 'end'; S.ev.push(['e']); }
    }
  }
}

// ------------------------------------------------------------------ compact state for drawing / sending
// [tick, time*10, phase, score0, score1, kick-off (seconds left, or -1-team when that team may start it), ball x,y,z *100, owner, ctrl0, ctrl1, ball effect, 
//  ends changed, set piece (1 free kick in range, 2 other free kick, 3 penalty, 4 corner, 5 throw-in, 6 goal kick), team that takes it, (x*100, z*100, flags) x22]
export const SNAP_P = 16;
export const setCode = (S) => (!S.set ? 0 : S.set.type === 'pk' ? 3 : S.set.type === 'ck' ? 4 : S.set.type === 'ti' ? 5 : S.set.type === 'gk' ? 6 : S.set.shot ? 1 : 2);
// 256: no tackle can happen with this player right now (just beaten, on the ground, or only just got the ball); his ring is drawn faint
export function flagsOf(S, p) {
  const calm = p.id === S.ball.owner ? p.imT > 0 || p.st === HOLD : p.cdT > 0 || p.st !== OK;
  return p.st | (p.fx > 0 ? 8 : 0) | (hyp(p.vx, p.vz) > 1 ? 16 : 0) | (p.sprint ? 32 : 0) | (p.skT > 0 || p.fkT > 0 ? 64 : 0) | (p.kT > 0 || p.wk ? 128 : 0) | (calm ? 256 : 0);
}
export function snapshot(S) {
  const b = S.ball, a = [S.tick, Math.round(S.time * 10), PHASES.indexOf(S.phase), S.score[0], S.score[1],
    S.phase === 'kickoff' ? (S.phaseT <= 0 ? -1 - S.kick : S.count ? Math.ceil(S.phaseT) : 0) : 0,
    Math.round(b.x * 100), Math.round(b.y * 100), Math.round(b.z * 100), b.owner, S.ctrl[0], S.ctrl[1], b.owner < 0 && b.fl ? b.fl.fx : 0, S.side, setCode(S), S.set ? S.set.team : 0];
  for (const p of S.players) a.push(Math.round(p.x * 100), Math.round(p.z * 100), flagsOf(S, p));
  return a;
}
