// 오프사이드, 파울, 어드밴티지
import { count } from './tally.js';
import { has1 } from './charges.js';
import { DOWN, K, L, OUT, Wd, hyp, inBox, ownGoalX, rnd, uOf } from './core.js';
import { whistle } from './restart.js';

// The offside line for team t: the second-last opponent, never behind the ball or the halfway line.
export function offLine(S, t) {
  let a = -1,
    c = -1;
  for (let i = 0; i < 11; i++) {
    const o = S.players[(1 - t) * 11 + i];
    if (o.st === OUT) continue;
    const u = uOf(t, o.x);
    if (u > a) {
      c = a;
      a = u;
    } else if (u > c) c = u;
  }
  return Math.max(c, uOf(t, S.ball.x), L / 2);
}

export function offsideNow(S, kicker) {
  const t = kicker.team,
    line = offLine(S, t) + 0.45;
  let r = null; // level (and a little more) is onside
  for (let i = 1; i < 11; i++) {
    const p = S.players[t * 11 + i];
    if (p !== kicker && p.st !== OUT && uOf(t, p.x) > line) (r || (r = [])).push(p.id);
  }
  return r;
}

export function offside(S, p) {
  S.stats.offs[p.team]++;
  S.ev.push(['o', p.id]);
  whistle(S, { type: 'fk', direct: false, team: 1 - p.team, x: p.x, z: p.z }, 1.7);
}

// A challenge that did not get the ball may be a foul: likelier the wilder it was and from behind.
export function foulRoll(S, def, own, kind, behind) {
  const box = inBox(def.team, own.x, own.z);
  let f =
    { slide: 0.42, hard: 0.38, lunge: 0.13, gk: 0.12, auto: 0.02 }[kind] +
    (behind ? ({ auto: 0.03, lunge: 0 }[kind] ?? 0.12) : 0);
  if (kind === 'slide' && has1(def, 'sl')) f *= 0.45;
  else if (kind === 'hard' && has1(def, 'br')) f *= 0.65;
  if (box) f *= kind === 'slide' || kind === 'hard' ? 1 : 0.9;
  if (rnd(S) >= f) return false;
  // cards
  const gx = ownGoalX(def.team),
    od = hyp(own.x - gx, own.z - Wd / 2);
  let clear = od < 38 * K; // nobody else between him and the keeper
  for (let i = 1; i < 11 && clear; i++) {
    const o = S.players[def.team * 11 + i];
    if (o !== def && o.st !== OUT && hyp(o.x - gx, o.z - Wd / 2) < od) clear = false;
  }
  const r = rnd(S),
    yel = { slide: 0.42, hard: 0.46, lunge: 0.14, gk: 0.2, auto: 0.06 }[kind] + (behind ? 0.18 : 0) + (clear ? 0.35 : 0);
  let card = r < yel ? 1 : 0;
  if (rnd(S) < (kind === 'slide' || kind === 'hard' ? (behind ? 0.07 : 0.02) + (clear && !box ? 0.4 : 0) : 0)) card = 2;
  if (card === 1 && def.yc) card = 3; // second yellow
  if (def.role === 'GK' && card > 1) card = def.yc ? 0 : 1; // nobody else can go in goal
  if (card === 1 || card === 3) {
    def.yc++;
    S.stats.yel[def.team]++;
    count(S, def, 'yellow');
  }
  if (card > 1) {
    def.red = true;
    S.stats.red[def.team]++;
    count(S, def, 'red');
  }
  S.stats.foul[def.team]++;
  count(S, def, 'foul');
  // advantage: nobody else near him and room in front, so play goes on; if it comes to nothing it is brought back
  if (!box && card < 2 && !S.adv && uOf(own.team, own.x) > 0.45 * L) {
    let near = 1e9;
    for (let i = 1; i < 11; i++) {
      const o = S.players[def.team * 11 + i];
      if (o !== def && o.st !== OUT) near = Math.min(near, hyp(o.x - own.x, o.z - own.z));
    }
    if (near > 5) {
      S.adv = { team: own.team, x: own.x, z: own.z, T: 2.4, def: def.id, own: own.id, card };
      S.stats.adv++;
      S.ev.push(['w', own.id]);
      return false;
    }
  }
  S.lost += card ? 0.6 : 0.25;
  S.ev.push(['f', def.id, own.id, card, box ? 1 : 0]);
  own.st = DOWN;
  own.stT = 1.2;
  own.vx *= 0.3;
  own.vz *= 0.3;
  whistle(S, { type: box ? 'pk' : 'fk', direct: true, team: own.team, x: own.x, z: own.z }, card ? 2.6 : 1.8);
  return true;
}

export function stepAdv(S, dt) {
  const a = S.adv,
    b = S.ball;
  if (!a) return;
  a.T -= dt;
  if (
    (S.phase === 'play' && b.owner >= 0 && S.players[b.owner].team !== a.team) ||
    (S.phase === 'dead' && S.restart && S.restart.team !== a.team)
  ) {
    S.stats.back++;
    S.restart = null;
    S.ev.push(['f', a.def, a.own, a.card, 0]);
    whistle(S, { type: 'fk', direct: true, team: a.team, x: a.x, z: a.z }, a.card ? 2.6 : 1.8);
    return;
  }
  if (a.T <= 0 || S.phase !== 'play' || (b.fl && b.fl.k === 'shot')) {
    S.adv = null;
    if (a.card) S.ev.push(['y', a.def]);
  } // the card is shown once the move is over
}
