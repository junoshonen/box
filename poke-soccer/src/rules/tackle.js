// 태클
import { count } from './tally.js';
import { duelP, fire, has1, skMul, typeEdge } from './charges.js';
import { DOWN, HOLD, OK, SLIDE, clamp, hyp, rnd } from './core.js';
import { exposed } from './dribble.js';
import { foulRoll } from './fouls.js';
import { control, follow, nearestOutfield, setLoose } from './possession.js';

const BACK = 0.95; // 뒤에서 한 스탠딩 태클에 공을 지킬 확률

// 수비가 뒤에 있나. 몸이 다 돌기 전이라도 가려는 쪽으로 꺾는 순간부터 뒤로 친다
export function isBehind(own, def) {
  const x = def.x - own.x,
    z = def.z - own.z,
    d = hyp(x, z) || 1,
    w = own.want,
    face = (x * own.fx + z * own.fz) / d,
    go = w ? (x * w.x + z * w.z) / d : face;
  return Math.min(face, go) < -0.35 || (go < 0.15 && face - go > 0.5);
}

function tackle(S, def, own, kind) {
  const b = S.ball;
  if (own.imT > 0 || own.st === HOLD) return;
  let base = kind === 'slide' ? 0.42 : kind === 'lunge' ? 0.5 : kind === 'gk' ? 0.45 : def.id === S.ctrl[def.team] ? 0.64 : 0.76; // carrier keeps it: brushing against somebody rarely costs the ball, a tackle asked for with the button is the real threat
  if (own.sprint) base -= 0.05;
  if (own.wk && own.wk.act === 'B3r') base -= 0.15; // winding up a power shot
  if (kind === 'hard') base = 0.4 - (own.sprint ? 0.05 : 0);
  if (own.skT > 0)
    base = Math.max(base, own.sk && own.sk.t < own.sk.w ? 0.64 : 0.72); // 속이는 동안은 빈틈이 있다
  else if (own.fkT > 0) base = Math.max(base, 0.68);
  const bx = def.x - own.x,
    bz = def.z - own.z,
    dd = hyp(bx, bz) || 1;
  const behind = isBehind(own, def),
    magnet = has1(def, 'an') && kind !== 'slide' && kind !== 'hard';
  if (magnet && kind === 'auto') base -= 0.12;
  if (own.shd) base += 0.2 + (own.phy - def.phy) / 260; // 몸으로 공을 가렸다
  if (kind !== 'auto') base -= 0.16 * exposed(S, own);
  base = clamp(base, 0.08, 0.92);
  if (behind && kind !== 'slide' && kind !== 'gk') base = Math.max(base, magnet ? 0.82 : BACK); // 뒤에서는 몸에 막혀 공에 발이 안 닿는다
  const oc =
      own.skT > 0 && has1(own, 'tr') ? 'tr' : own.fkT > 0 && has1(own, 'fa') ? 'fa' : own.sprint && has1(own, 'ra') ? 'ra' : 'en',
    dc = kind === 'slide' ? 'sl' : kind === 'hard' ? 'br' : kind === 'gk' ? 'gk' : 'an';
  const clean = kind === 'slide' && behind && has1(def, 'sl') && rnd(S) < 0.45; // from behind, and still only the ball
  const master = own.skT > 0 && typeEdge(own, 'tr', def) >= 4, // 4배 상성 개인기는 못 막는다
    keep = !clean && (master || rnd(S) < duelP(base, skMul(own, oc, def) / skMul(def, dc, own), own.dri, def.tac));
  S.stats.tk[def.team]++;
  S.ev.push(['t', keep ? own.id : def.id, 0]);
  if (keep) fire(S, own, oc);
  else fire(S, def, dc);
  if (keep) {
    def.st = DOWN;
    def.stT = kind === 'slide' ? 1.1 : kind === 'gk' || kind === 'hard' ? 0.9 : kind === 'auto' ? 0.35 : 0.55;
    def.cdT = kind === 'auto' ? 1.0 : 1.3;
    def.ctT = 0;
    if (has1(own, 'en')) {
      def.stT += 0.5;
      def.cdT += 0.5;
    }
    def.vx *= 0.3;
    def.vz *= 0.3;
    own.imT = 0.9; // beaten: the carrier gets a moment before the next challenge
    if (foulRoll(S, def, own, kind, behind)) return;
    if (def.id === S.ctrl[def.team]) {
      const n = nearestOutfield(S, def.team, own.x + own.vx * 0.4, own.z + own.vz * 0.4, def.id);
      if (n >= 0) follow(S, def.team, n);
    } // hand over to a team-mate who can still help
    return;
  }
  S.stats.tkWon[def.team]++;
  count(S, def, 'tackle');
  count(S, own, 'lost');
  own.st = DOWN;
  own.stT = 0.55;
  own.sk = null;
  own.skT = own.fkT = 0;
  own.wk = null;
  own.vx *= 0.3;
  own.vz *= 0.3;
  def.cdT = 0.6;
  if ((kind === 'slide' || kind === 'hard') && !has1(def, dc)) {
    b.vx = def.fx * 7 + (rnd(S) - 0.5) * 3;
    b.vz = def.fz * 7 + (rnd(S) - 0.5) * 3;
    b.vy = 1.5;
    setLoose(S, def.team, def.id);
  } else control(S, def);
}

// Radius of the ring drawn under every player: rings touching = tackle. LUNGE is how far the tackle button reaches.
const RING = 1.2;

export const LUNGE = 3.2;

// Step in and go for the ball: the duel decides who comes away with it.
export function standTackle(S, p, own, kind) {
  if (hyp(own.x - p.x, own.z - p.z) < REACHES) {
    const dx = own.x - p.x,
      dz = own.z - p.z,
      d = hyp(dx, dz) || 1;
    p.fx = dx / d;
    p.fz = dz / d;
    tackle(S, p, own, kind);
  } else p.lg = { t: 0.34, kind }; // he throws himself at it; it is settled when he gets there
}

const REACHES = 1.6;

export function autoTackles(S) {
  const b = S.ball;
  if (b.owner < 0) return;
  const own = S.players[b.owner];
  if (own.st === HOLD) return;
  for (let i = 0; i < 11; i++) {
    const q = S.players[(1 - own.team) * 11 + i];
    if (b.owner !== own.id) return;
    if (q.lg && q.st === OK) {
      if (hyp(q.x - own.x, q.z - own.z) < REACHES) {
        const k = q.lg.kind;
        q.lg = null;
        if (own.imT <= 0) tackle(S, q, own, k);
      }
      continue;
    }
    if (q.st === SLIDE) {
      if (!q.slHit && hyp(q.x - b.x, q.z - b.z) < 1.25) {
        q.slHit = true;
        tackle(S, q, own, 'slide');
      }
      continue;
    }
    if (q.st !== OK || q.cdT > 0 || own.imT > 0) continue;
    // One rule for everybody: when the two rings on the ground touch and stay touching for a moment, a standing tackle goes in by itself.
    // (A tackle asked for with the button goes in at once and reaches a step further.)
    const asked = q.tkQ > 0,
      d = hyp(q.x - own.x, q.z - own.z),
      mg = has1(q, 'an'),
      own1 = q.id === S.ctrl[q.team] && S.man[q.team],
      touch = own1 && S.inp[q.team].fo !== 1 ? 1.35 : RING * (mg ? 2.5 : 2); // steered by a person: only when he really runs into him, or is sent after him
    if (d >= touch) q.ctT = 0;
    else if (!asked && q.role !== 'GK') {
      q.ctT += 1 / 60;
      if (q.ctT < (q.id === S.ctrl[q.team] ? 0.16 : 0.3) * (mg ? 0.35 : 1)) continue;
    }
    if (!asked && own.wk && own.wk.act !== 'B3r') continue; // the ball is already leaving his foot
    if (d < (asked ? LUNGE + (mg ? 1 : 0) : touch)) {
      q.tkQ = 0;
      standTackle(S, q, own, q.role === 'GK' ? 'gk' : asked ? 'lunge' : 'auto');
    }
  }
}
