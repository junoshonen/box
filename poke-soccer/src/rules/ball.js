// 공의 움직임, 골과 아웃 판정, 그물
import { count, noteGoal, shotWas } from './tally.js';
import { meetBall, tall } from './meet.js';
import { BODY, CUT_AI, CUT_ME, bodies, comeOff, passing, shielded } from './bodies.js';
import { duelP, fire, has1, skMul } from './charges.js';
import { CELEBRATE, DIVE, DOWN, G, GH, GZ0, GZ1, K, L, OK, REPLAY, SLIDE, Wd, clamp, dir, hyp, oppGoalX, rnd } from './core.js';
import { carry, poach } from './dribble.js';
import { drop, fly, ground, roll } from './flight.js';
import { CATCH, handOf } from './keeper.js';
import { nearestOpp } from './pass.js';
import { control, setLoose } from './possession.js';
import { dead } from './restart.js';
import { woodwork } from './woodwork.js';
function reachOf(p) {
  return p.role === 'GK' ? 1.9 : 0.95;
}

function nearestToBall(S, maxY, filter) {
  const b = S.ball;
  let best = null,
    bd = 1e9;
  for (const p of S.players) {
    if (p.st !== OK && !(p.role === 'GK' && p.st === DIVE)) continue;
    if ((b.kickT > 0 && p.id === b.lastKicker) || p.id === b.tkr) continue;
    if (b.y > (p.role === 'GK' ? Math.max(maxY, 2.3) : maxY)) continue;
    if (filter && !filter(p)) continue;
    const d = hyp(p.x - b.x, p.z - b.z);
    const reach = b.fl && b.fl.to === p.id ? 1.35 : reachOf(p); // the intended receiver takes it in more easily
    // 발이 닿는 데까지 왔거나, 가장 가까워진 순간에 받는다
    const closing = (b.x - p.x) * (b.vx - p.vx) + (b.z - p.z) * (b.vz - p.vz) < 0;
    if (d < reach && d < bd && (d < 0.85 || !closing)) {
      bd = d;
      best = p;
    }
  }
  return best;
}

function groundContact(S) {
  const b = S.ball,
    fl = b.fl;
  const cut = (fl.k === 'pass' || fl.k === 'through') && !fl.bounced;
  // Opponents in the passing lane: each one gets a try at the moment the ball is closest to him. The nearer it comes to his body the
  // surer he is to take it, and the player under the thumb reaches further than the rest.
  if (cut)
    for (let i = 1; i < 11; i++) {
      const p = S.players[(1 - fl.team) * 11 + i];
      if (p.st !== OK && p.st !== SLIDE) continue;
      const mine = p.id === S.ctrl[p.team],
        reach = (mine ? CUT_ME : CUT_AI) + (has1(p, 'it') ? 0.8 : 0),
        d = passing(S, p);
      if (d < 0 || d > reach || b.y > tall(p) * 0.86) continue;
      const kicker = S.players[fl.by],
        mk = (fl.sk ? skMul(kicker, fl.sk, p) : 1) / skMul(p, 'it', kicker),
        v = hyp(b.vx, b.vz);
      if (d > BODY) {
        // he has to stick a leg out: the further, the likelier it gets through
        const far = clamp((Math.max(d, mine && fl.need ? fl.need[p.id] || 0 : 0) - BODY) / (mine ? 3.4 : reach - BODY), 0, 1);
        const base = (mine ? 0.2 : 0.35) + 0.48 * far + (fl.hard ? 0.08 : 0) + (fl.t < 0.12 ? 0.12 : 0);
        if (rnd(S) < duelP(base, mk, kicker.pas, p.blk)) {
          p.cdT = Math.max(p.cdT, 0.3);
          continue;
        }
      }
      S.stats.ints[p.team]++;
      count(S, p, 'cut');
      fire(S, p, 'it');
      // Against his body it never gets through. Hit hard or from close by it comes off him instead of staying at his feet.
      if (p.st === SLIDE || rnd(S) < duelP(clamp((v - 14) / 40 + (fl.t < 0.15 ? 0.35 : 0), 0.05, 0.75), mk, kicker.pas, p.blk)) {
        S.ev.push(['bp', p.id, 0]);
        comeOff(S, p, 0.3);
        return;
      }
      S.ev.push(['i', p.id, 0]);
      control(S, p);
      return;
    }
  const p = nearestToBall(S, 0.5, (q) => (!cut || q.team === fl.team || q.role === 'GK') && !shielded(S, q));
  if (p) control(S, p);
}

function shotFlight(S) {
  const b = S.ball,
    fl = b.fl,
    atk = fl.team,
    d0 = dir(atk),
    gx = oppGoalX(atk),
    gk = S.players[(1 - atk) * 11];
  if (!fl.done && ((b.x - gk.x) * d0 >= -0.7 || (gx - b.x) * d0 <= 1.0)) {
    fl.done = true;
    const miss = Math.abs(b.z - handOf(gk));
    if (gk.st !== DOWN && fl.fix !== 'goal' && fl.fix !== 'free' && miss <= CATCH) {
      if (!S.so) {
        S.stats.saves[gk.team]++;
        count(S, gk, 'save');
      }
      shotWas(S, fl, 'save');
      S.ev.push(['v', gk.id, 0]);
      if (fl.gs) fire(S, gk, fl.gs);
      const df = fire(S, gk, 'de');
      gk.z += clamp(b.z - gk.z, -0.4, 0.4);
      gk.vx = gk.vz = 0;
      const sp = hyp(b.vx, b.vz);
      if (fl.sub === 'chip' || ((sp < 36 || rnd(S) < 0.4) && miss < CATCH * 0.7)) {
        const dv = gk.st === DIVE;
        gk.st = OK;
        control(S, gk);
        if (dv) gk.upT = 0.7;
      } else {
        // parried away
        gk.st = DIVE;
        gk.stT = 0.45;
        const off = b.z - Wd / 2;
        if (!df && Math.abs(off) > 1.9 * K && rnd(S) < 0.6) {
          // tipped over the bar
          b.vx = (d0 * Math.max(0.2, (gx - b.x) * d0)) / 0.42;
          b.vz = Math.sign(off) * 2;
          b.vy = 14;
          setLoose(S, gk.team, gk.id);
          return;
        }
        b.vx = -d0 * (5 + rnd(S) * 5);
        b.vz = (rnd(S) < 0.5 ? -1 : 1) * (8 + rnd(S) * 6);
        b.vy = 3 + rnd(S) * 3;
        setLoose(S, gk.team, gk.id);
        if (df) {
          // deflector: it is pushed to a team-mate, or at least well out of harm's way
          let q = null,
            bs = -1e9;
          for (let i = 1; i < 11; i++) {
            const o = S.players[gk.team * 11 + i],
              dd = hyp(o.x - gk.x, o.z - gk.z);
            if (o.st !== OK || dd > 30) continue;
            const s = Math.min(nearestOpp(S, o).d, 8) - dd * 0.25;
            if (s > bs) {
              bs = s;
              q = o;
            }
          }
          const qx = q ? q.x - b.x : -d0 * 10,
            qz = q ? q.z - b.z : Math.sign(b.z - Wd / 2 || 1) * 20,
            n = hyp(qx, qz) || 1;
          b.vx = (qx / n) * 20;
          b.vz = (qz / n) * 20;
          b.vy = 3;
        }
      }
      return;
    }
    if (gk.st !== DOWN && !fl.fix && miss < CATCH + 0.3 && rnd(S) < 0.5) {
      // 손끝에 스쳤다: 방향이 조금 꺾인다
      b.vz += Math.sign(b.z - handOf(gk)) * (3 + 6 * rnd(S));
      b.vx *= 0.85;
      b.lastTeam = gk.team;
      S.ev.push(['tip', gk.id, 0]);
    }
    if (gk.st === OK && Math.abs(b.z - gk.z) < 3) {
      gk.st = DIVE;
      gk.stT = 0.5;
    }
  }
  if (hyp(b.vx, b.vz) < 2 && b.y === 0) b.fl = null;
}

export function stepBall(S, dt) {
  const b = S.ball;
  if (b.owner >= 0) {
    b.slide = 0;
    const o = S.players[b.owner];
    carry(S, o, dt);
    const q = S.phase === 'play' ? poach(S, o) : null;
    if (q) {
      // 길게 친 공에 상대가 먼저 닿았다
      S.stats.ints[q.team]++;
      count(S, q, 'cut');
      count(S, o, 'lost');
      S.ev.push(['i', q.id, 0]);
      control(S, q);
    }
    return;
  }
  const { x: px, y: py, z: pz } = b,
    sp = b.fl && !b.fl.bounced ? b.fl.sp : null;
  if (b.y > 0 || b.vy > 0) fly(b, sp, b.fl ? b.fl.t : 0, dt);
  drop(b, dt);
  if (ground(b, sp) && b.fl && !b.fl.hop) {
    b.fl.air = false;
    b.fl.bounced = true;
  }
  if (S.phase === 'play' && woodwork(S, px, py, pz)) return;
  if (b.y === 0 && b.vy === 0) roll(b, dt);
  else if (b.y > 0.3 && !(b.fl && b.fl.hop)) b.slide = hyp(b.vx, b.vz) * 0.9; // 떨어질 때는 거의 구르고 있다
  if (S.phase !== 'play') return;
  const fl = b.fl;
  if (fl) {
    fl.t += dt;
    if (fl.k === 'pass' && fl.to >= 0 && !fl.air) {
      // assisted passing: the ball bends a little toward the receiver and does not die short
      const r = S.players[fl.to],
        dx = r.x - b.x,
        dz = r.z - b.z,
        d = hyp(dx, dz);
      let s = hyp(b.vx, b.vz);
      if (d > 0.6 && s > 1 && dx * b.vx + dz * b.vz > 0) {
        let da = Math.atan2(dz, dx) - Math.atan2(b.vz, b.vx);
        if (da > Math.PI) da -= 2 * Math.PI;
        else if (da < -Math.PI) da += 2 * Math.PI;
        const a = Math.atan2(b.vz, b.vx) + clamp(da, -0.9 * dt, 0.9 * dt);
        if (s < 5) s = 5;
        b.vx = Math.cos(a) * s;
        b.vz = Math.sin(a) * s;
      }
    }
    if (
      fl.k !== 'shot' &&
      fl.k !== 'clear' &&
      !(fl.timed && (fl.tp.x - b.x) * b.vx + (fl.tp.z - b.z) * b.vz > 0) &&
      !(fl.k === 'pass' && fl.to >= 0) &&
      b.y === 0 &&
      b.vy === 0
    ) {
      // a ball played into space is weighted to slow up around where it was aimed, not run out of play
      const dx = fl.tp.x - b.x,
        dz = fl.tp.z - b.z,
        sp = hyp(b.vx, b.vz);
      if (sp > 4 && (hyp(dx, dz) < Math.max(8, sp * 0.35) || dx * b.vx + dz * b.vz < 0)) {
        const ns = Math.max(4, sp - (6 + 2.2 * sp) * dt);
        b.vx *= ns / sp;
        b.vz *= ns / sp;
      }
    }
    if ((fl.k === 'shot' || (fl.air && !b.mt)) && bodies(S)) return;
    if (meetBall(S, dt)) {
      if (b.fl) {
        b.fl.px = b.x;
        b.fl.pz = b.z;
      }
      return;
    }
    if (fl.k === 'shot') shotFlight(S);
    else if (!fl.air) groundContact(S);
    if (b.fl) {
      b.fl.px = b.x;
      b.fl.pz = b.z;
    }
    if (b.fl && b.fl.k !== 'shot' && b.owner < 0 && hyp(b.vx, b.vz) < 1.0 && b.y === 0) b.fl = null;
  } else if (!meetBall(S, dt)) {
    const p = nearestToBall(S, 0.5, null);
    if (p) control(S, p);
  }
}
export const OVERL = 0.27; // all of the ball has to be over the line

export function checkBounds(S) {
  const b = S.ball;
  if (b.x < -OVERL || b.x > L + OVERL) {
    const end = b.x < 0 ? 0 : 1; // which team's goal line
    const back = Math.abs(b.vx) > 1e-6 ? (b.x - (end ? L : 0)) / b.vx : 0,
      zc = b.z - b.vz * back,
      yc = b.y - b.vy * back; // where it actually crossed the line
    if (zc > GZ0 && zc < GZ1 && yc < GH) {
      const team = 1 - end,
        own = b.tkr >= 0 && ((b.tkr / 11) | 0) === end;
      if (own || (b.tkr >= 0 && b.nd)) {
        dead(S, own ? 'corner' : 'goalkick', own ? team : end);
        return;
      } // straight from a throw or an indirect free kick, or into his own goal: no goal
      S.lost += 1;
      const how = b.owner >= 0 ? 'carried' : b.fl ? b.fl.k : 'loose';
      S.stats.how[how] = (S.stats.how[how] || 0) + 1;
      S.score[team]++;
      S.phase = 'goal';
      S.phaseT = CELEBRATE + REPLAY;
      S.kick = end;
      S.skip[0] = S.skip[1] = false;
      const by = b.fl ? b.fl.by : b.lastKicker >= 0 ? b.lastKicker : b.owner;
      const who = by >= 0 && ((by / 11) | 0) === team ? by : -1;
      S.ev.push(['g', team, who, noteGoal(S, team, who, b.fl)]);
      S.party = { team, by: who, t: 0 };
      b.owner = -1;
      b.fl = null;
      return;
    }
    dead(S, b.lastTeam === end ? 'corner' : 'goalkick', b.lastTeam === end ? 1 - end : end);
  } else if (b.z < -OVERL || b.z > Wd + OVERL) dead(S, 'throw', 1 - b.lastTeam);
}

// In the net: the back, the sides and the roof give way like cloth and push back, and the ball drops.
export function netHold(S, dt) {
  const b = S.ball,
    e = b.x < L / 2 ? -1 : 1,
    x = (b.x - (e < 0 ? 0 : L)) * e,
    r = 0.27;
  if (x < 0) return;
  const back = (2 - 1.1 * clamp(b.y / GH, 0, 1)) * K,
    d = x + r - back;
  let vx = b.vx * e;
  if (d > 0) {
    vx -= (d * 95 + Math.max(0, vx) * 11) * dt;
    b.vy *= 1 - 2 * dt;
    b.vz *= 1 - 3 * dt;
    if (d > 2.2) {
      vx = Math.min(vx, 0);
      b.x -= (d - 2.2) * e;
    }
  }
  if (vx < 0) vx *= 1 - 6 * dt;
  if (x < 0.5 && vx < 0) vx = 0;
  b.vx = vx * e;
  for (const [g, k] of [
    [GZ0, -1],
    [GZ1, 1],
  ]) {
    const q = (b.z - g) * k + r;
    if (q > 0) {
      b.vz -= k * (q * 95 + Math.max(0, b.vz * k) * 11) * dt;
      if (q > 1.2) b.z -= k * (q - 1.2);
    }
  }
  const up = b.y + r - GH;
  if (up > 0) b.vy -= (up * 95 + Math.max(0, b.vy) * 9) * dt;
}

// Out of play it does not freeze: it runs on and comes back off the boards.
export function rollOn(S, dt) {
  const b = S.ball;
  b.vy -= G * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
  if (b.y <= 0 && !ground(b, null)) {
    const v = hyp(b.vx, b.vz),
      n = Math.max(0, v - (1 + 0.5 * v) * dt);
    if (v > 0) {
      b.vx *= n / v;
      b.vz *= n / v;
    }
  }
  if (S.so) netHold(S, dt);
  if (b.y < 1.1) {
    const X = 6.7 * K,
      Z = 4.7 * K;
    if (b.x < -X || b.x > L + X) {
      b.vx *= -0.35;
      b.x = clamp(b.x, -X, L + X);
    }
    if (b.z < -Z || b.z > Wd + Z) {
      b.vz *= -0.35;
      b.z = clamp(b.z, -Z, Wd + Z);
    }
  }
  // 광고판을 넘어간 공은 관중석 앞에서 멈춘다
  const F = 11 * K;
  if (b.x < -F || b.x > L + F) b.vx *= -0.2;
  if (b.z < -F || b.z > Wd + F) b.vz *= -0.2;
  b.x = clamp(b.x, -F, L + F);
  b.z = clamp(b.z, -F, Wd + F);
}
