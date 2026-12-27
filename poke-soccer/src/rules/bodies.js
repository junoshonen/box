// 공이 몸에 닿는 것: 끊기, 막기, 튕기기
import { count, shotWas } from './tally.js';
import { duelP, fire, has1, skMul } from './charges.js';
import { DOWN, OK, OUT, SLIDE, clamp, hyp, inBox, rnd } from './core.js';
import { setLoose } from './possession.js';
import { whistle } from './restart.js';
// stretch, so nothing slips through however fast it goes. Returns how close it came to him (once, as it passes), else -1.
export const BODY = 0.6,
  CUT_ME = 1.9,
  CUT_AI = 1.45;

export function passing(S, p) {
  const b = S.ball,
    fl = b.fl,
    ex = b.x - fl.px,
    ez = b.z - fl.pz,
    len = hyp(ex, ez);
  if (len < 1e-4 || fl.rolled[p.id] === 1) return -1;
  const rx = p.x - fl.px,
    rz = p.z - fl.pz,
    s = (rx * ex + rz * ez) / len;
  if (s > len) {
    fl.rolled[p.id] = 2;
    return -1;
  } // still on its way to him
  if (s < 0 && fl.rolled[p.id] !== 2) {
    fl.rolled[p.id] = 1;
    return -1;
  } // behind it from the start
  fl.rolled[p.id] = 1;
  const q = clamp(s, 0, len) / len;
  return hyp(rx - ex * q, rz - ez * q);
}

// It hits him and comes off him.
export function comeOff(S, o, keep) {
  const b = S.ball,
    v = hyp(b.vx, b.vz) || 1,
    ux = b.vx / v,
    uz = b.vz / v,
    a = (rnd(S) - 0.5) * 2.4,
    c = Math.cos(a),
    n = Math.sin(a),
    sp = clamp(v * keep, 4, 13);
  if (b.y > 0.7 && rnd(S) < 0.05) {
    S.stats.foul[o.team]++;
    count(S, o, 'foul');
    S.ev.push(['hb', o.id, inBox(o.team, o.x, o.z) ? 1 : 0]);
    whistle(S, { type: inBox(o.team, o.x, o.z) ? 'pk' : 'fk', direct: true, team: 1 - o.team, x: o.x, z: o.z }, 1.8);
    return;
  } // it struck his arm
  b.x = o.x - ux * 0.65;
  b.z = o.z - uz * 0.65;
  b.vx = (-ux * c + uz * n) * sp;
  b.vz = (-uz * c - ux * n) * sp;
  b.vy = 1 + rnd(S) * 3;
  o.cdT = Math.max(o.cdT, 0.15);
  setLoose(S, o.team, o.id);
}

// Balls in the air and shots: a body in the way stops them as long as they are not above his head. True when it did.
export function bodies(S) {
  const b = S.ball,
    fl = b.fl,
    shot = fl.k === 'shot';
  for (let i = 1; i < 11; i++) {
    const o = S.players[(1 - fl.team) * 11 + i];
    if (o.st !== OK && o.st !== SLIDE) continue;
    const pe = passing(S, o);
    if (pe < 0) continue;
    const kicker = S.players[fl.by],
      leg = has1(o, 'bl') ? 1.6 : 1.05;
    if (b.y > o.cm * 0.0128 || pe > (shot ? leg : BODY)) continue;
    const mk = fl.sk ? skMul(kicker, fl.sk, o) : 1;
    if (pe > BODY) {
      if (b.y > 1 || rnd(S) < duelP(0.72, mk / skMul(o, 'bl', kicker), kicker.sho, o.blk)) continue;
    } // only a leg can get there
    else if (fl.sk === 'pw' && rnd(S) < duelP(0.3, mk / skMul(o, 'bl', kicker), kicker.sho, o.blk)) {
      o.st = DOWN;
      o.stT = 0.6;
      b.vx *= 0.92;
      b.vz *= 0.92;
      continue;
    } // charged with an element: it knocks him over
    if (shot) {
      S.stats.blocks[o.team]++;
      count(S, o, 'block');
      shotWas(S, fl, 'block');
      S.ev.push(['b', o.id, 0]);
      fire(S, o, 'bl');
    } else S.ev.push(['bp', o.id, 0]);
    comeOff(S, o, 0.28);
    return true;
  }
  return false;
}

// An opponent stands between the ball and him: it has to get past that one first.
export function shielded(S, q) {
  const b = S.ball,
    dx = q.x - b.x,
    dz = q.z - b.z,
    d = hyp(dx, dz);
  if (d < 0.9) return false;
  for (let i = 1; i < 11; i++) {
    const o = S.players[(1 - q.team) * 11 + i];
    if (o.st === DOWN || o.st === OUT) continue;
    const ox = o.x - b.x,
      oz = o.z - b.z,
      al = (ox * dx + oz * dz) / d;
    if (al > 0.1 && al < d - 0.2 && Math.abs(ox * dz - oz * dx) / d < BODY * 0.8) return true;
  }
  return false;
}
