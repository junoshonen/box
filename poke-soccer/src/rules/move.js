// 달리기: 가속, 드리블, 쫓아가기(D), 거리 두고 막기(C+D)
import { skillMove } from './skills.js';
import { isBehind } from './tackle.js';
import { CUT_ME } from './bodies.js';
import { fire, has1 } from './charges.js';
import { DIVE, DOWN, GZ0, GZ1, HOLD, K, L, OK, OUT, SLIDE, Wd, clamp, hyp, ownGoalX } from './core.js';
import { reachable } from './dribble.js';
import { looseAt } from './loose.js';
import { approach, settling } from './meet.js';
import { nearestOpp } from './pass.js';
import { giveWay } from './physique.js';
import { dropPoint } from './possession.js';
function steer(p, tvx, tvz, acc) {
  let ax = tvx - p.vx,
    az = tvz - p.vz;
  const a = hyp(ax, az);
  if (a > acc) {
    ax *= acc / a;
    az *= acc / a;
  }
  p.vx += ax;
  p.vz += az;
}

// Where a runner at speed v can meet something moving from (x, z) at (vx, vz).
export const CHASE = 1.04;

export function meetPoint(p, x, z, vx, vz, v) {
  const rx = x - p.x,
    rz = z - p.z,
    a = vx * vx + vz * vz - v * v,
    bq = 2 * (rx * vx + rz * vz),
    c = rx * rx + rz * rz;
  let t = -1;
  if (Math.abs(a) < 1e-3) {
    if (bq < -1e-6) t = -c / bq;
  } else {
    const disc = bq * bq - 4 * a * c;
    if (disc >= 0) {
      const q = Math.sqrt(disc),
        t1 = (-bq - q) / (2 * a),
        t2 = (-bq + q) / (2 * a);
      t = Math.min(t1 > 0 ? t1 : 1e9, t2 > 0 ? t2 : 1e9);
      if (t > 1e8) t = -1;
    }
  }
  if (t < 0 || t > 1.6) t = Math.min(1.6, Math.sqrt(c) / v); // cannot cut it off: run for where it will be shortly
  return [clamp(x + vx * t, 0.5, L - 0.5), clamp(z + vz * t, 0.5, Wd - 0.5)];
}

// How a player under the thumb moves. Any change of direction is sharp, jogging pace is there at once, and the sprint builds up on top of it.
// (Also used by the guest to move his own player without waiting for the host.)
// With the ball he is slowest as he touches it and quickest just before he has caught up with it again.
const surge = (p) => {
  const q = p.dph,
    h = q < 0.7 ? -Math.cos((Math.PI * q) / 0.7) : Math.cos((Math.PI * (q - 0.7)) / 0.3);
  return 1 + (p.sprint ? 0.085 : 0.05) * h;
};

// How quickly a body gets going and stops, from the same footage (about 12 m/s2 on a real pitch, times the scale of this one).
const GO = 30,
  STOP = 21,
  SWING = 25,
  brake = (v) => 12 + 2.4 * v; // 빠를수록 세게 멈춘다

function drive(o, ux, uz, m, spr, has, jog, fast, k, dt) {
  if (m < 0.15) {
    const v = hyp(o.vx, o.vz),
      n = Math.max(0, v - brake(v) * dt);
    if (v > 0) {
      o.vx *= n / v;
      o.vz *= n / v;
    }
    return;
  }
  const top = (spr ? fast * (has ? 0.92 : 1) : jog * (has ? 0.97 : 1)) * (m < 0.5 ? 0.55 : 1) * k;
  let al = o.vx * ux + o.vz * uz,
    px = o.vx - al * ux,
    pz = o.vz - al * uz;
  const pe = hyp(px, pz),
    q = Math.max(0, pe - (has ? SWING : SWING + 3) * o.turn * dt);
  if (pe > 0) {
    px *= q / pe;
    pz *= q / pe;
  }
  if (al < top) al = Math.min(top, al + (al < 0 ? STOP + 6 : (has ? GO * 0.9 : GO) * o.go * Math.max(0.05, 1 - al / (top * 1.08))) * dt);
  else al = Math.max(top, al - brake(al) * 0.6 * dt);
  o.vx = ux * al + px;
  o.vz = uz * al + pz;
}

// A kick has been asked for (button down, waiting for the ball, or winding up): the stick now aims the ball, so the player keeps
// running the way he was for a step or two instead of turning with it. o.lk remembers that direction. Returns [x, z, strength].
const LOCK = 0.8;

function aimLock(o, on, dx, dz, m, dt) {
  if (!on) {
    o.lk = null;
    return [dx, dz, m];
  }
  if (!o.lk) {
    const v = hyp(o.vx, o.vz);
    o.lk = { x: v > 1.5 ? o.vx / v : 0, z: v > 1.5 ? o.vz / v : 0, m: v > 1.5 ? 1 : 0, t: 0 };
  }
  o.lk.t += dt;
  return o.lk.t > LOCK ? [dx, dz, m] : [o.lk.x, o.lk.z, o.lk.m];
}

// Smart assist on the ball: run past a defender who is in the way instead of into him, and do not run it out of play by accident.
function dribbleAssist(S, p, dx, dz) {
  let bd = 5.5,
    bo = null;
  for (let i = 1; i < 11; i++) {
    const o = S.players[(1 - p.team) * 11 + i];
    if (o.st === DOWN) continue;
    const d = hyp(o.x - p.x, o.z - p.z);
    if (d < bd && ((o.x - p.x) * dx + (o.z - p.z) * dz) / (d || 1) > 0.78) {
      bd = d;
      bo = o;
    }
  }
  if (bo) {
    const side = (bo.x - p.x) * dz - (bo.z - p.z) * dx,
      a = (side >= 0 ? 1 : -1) * 0.3 * (1 - bd / 7),
      c = Math.cos(a),
      s = Math.sin(a);
    [dx, dz] = [dx * c - dz * s, dx * s + dz * c];
  }
  const near = 1.6 + hyp(p.vx, p.vz) * 0.12;
  if (((p.z < near && dz < 0) || (p.z > Wd - near && dz > 0)) && Math.abs(dz) < 0.9) {
    dz = 0;
    dx = Math.sign(dx) || 1;
  }
  if (((p.x < near && dx < 0) || (p.x > L - near && dx > 0)) && Math.abs(dx) < 0.9 && !(p.z > GZ0 && p.z < GZ1)) {
    dx = 0;
    dz = Math.sign(dz) || 1;
  }
  return [dx, dz];
}

function shouldAssist(S, p) {
  const b = S.ball;
  if (b.owner >= 0) return false;
  if (b.fl && b.fl.k === 'shot') return false;
  if (b.fl && b.fl.team === p.team) return b.fl.to === p.id; // run onto a pass meant for this player
  return true; // loose ball: go and get it
}

// Where to step in front of an opponent's ground pass that is about to go by, or null when it is out of reach.
function cutPoint(S, p, inp, m) {
  const b = S.ball,
    fl = b.fl;
  if (!fl || fl.team === p.team || fl.air || fl.k === 'shot' || fl.k === 'clear' || p.role === 'GK' || fl.rolled[p.id] === 1)
    return null;
  const v = hyp(b.vx, b.vz);
  if (v < 4) return null;
  const ux = b.vx / v,
    uz = b.vz / v,
    rx = p.x - b.x,
    rz = p.z - b.z,
    al = rx * ux + rz * uz,
    pe = hyp(rx - ux * al, rz - uz * al);
  if (al < 0.5 || pe > 4.5) return null;
  if (al > hyp(fl.tp.x - b.x, fl.tp.z - b.z) + 2) return null; // it stops before it gets to him
  const lead = Math.min(6, pe * 0.5),
    t = (al + lead) / v,
    x = b.x + ux * (al + lead),
    z = b.z + uz * (al + lead);
  if (Math.max(0, pe - CUT_ME * 0.8) > p.spr * Math.max(0, t - 0.12)) return null; // too far away to get there in time
  if (m > 0.5 && pe > 0.8 && (inp.mx * (x - p.x) + inp.mz * (z - p.z)) / (m * (hyp(x - p.x, z - p.z) || 1)) < -0.5) return null; // the stick clearly says no
  if (!fl.need) fl.need = {};
  if (!(fl.need[p.id] >= pe)) fl.need[p.id] = pe; // how far he has to come for it
  return [clamp(x, 0.5, L - 0.5), clamp(z, 0.5, Wd - 0.5)];
}

// Top speed right now: rapid is quicker with the ball, quick step explodes out of the blocks.
function runner(S, p, spr, has) {
  if (spr && !p.sprint && p.qsC <= 0 && has1(p, 'qs')) {
    fire(S, p, 'qs', 5);
    p.qsT = 0.75;
    p.qsC = 3;
    const v = Math.max(hyp(p.vx, p.vz), 1e-3),
      k = Math.max(1, p.spr / v);
    if (v > 1) {
      p.vx *= k;
      p.vz *= k;
    }
  }
  if (spr && has && !p.raF && has1(p, 'ra')) {
    p.raF = true;
    fire(S, p, 'ra', 5);
  }
  return p.spr * (p.qsT > 0 ? 1.22 : 1) * (has && has1(p, 'ra') ? 1.1 : 1);
}

// 바로 옆에서 어깨로 미는 수비가 있으면 느려진다. 몸싸움이 세면 거의 안 느려진다
function leanedOn(S, p) {
  const o = nearestOpp(S, p);
  if (o.d > 1.5 || o.p.st !== OK || isBehind(p, o.p)) return 1; // 뒤에 붙은 수비는 못 늦춘다
  return 1 - clamp(0.06 + (o.p.phy - p.phy) / 260, 0, 0.17);
}
// 공 지키기: 가장 가까운 상대에게 등을 돌려 공을 몸 뒤로 숨긴다
function turnAway(S, p, dt) {
  const o = nearestOpp(S, p);
  if (o.d > 7) return;
  const x = (p.x - o.p.x) / (o.d || 1),
    z = (p.z - o.p.z) / (o.d || 1),
    k = Math.min(1, 9 * dt);
  p.fx += (x - p.fx) * k;
  p.fz += (z - p.fz) * k;
  const n = hyp(p.fx, p.fz) || 1;
  p.fx /= n;
  p.fz /= n;
}

export function movePlayers(S, dt) {
  const b = S.ball,
    P = S.players;
  for (const p of P) {
    if (p.st === OUT) continue;
    if (p.st === HOLD && S.man[p.team] && b.owner === p.id && p.upT <= 0 && !p.rl && !S.inp[p.team].chg) {
      // he may walk about with it inside his box
      const q = S.inp[p.team],
        m = hyp(q.mx, q.mz),
        v = m > 0.2 ? p.jog * 0.62 : 0;
      steer(p, m > 0.2 ? (q.mx / m) * v : 0, m > 0.2 ? (q.mz / m) * v : 0, 30 * dt);
      p.sprint = false;
      const gx = ownGoalX(p.team),
        nx = p.x + p.vx * dt,
        nz = p.z + p.vz * dt;
      if (Math.abs(nx - gx) > 15.8 * K || Math.abs(nx - gx) < 0.5) p.vx = 0;
      if (Math.abs(nz - Wd / 2) > 19.4 * K) p.vz = 0;
    } else if (p.lg && b.owner >= 0) {
      const o = P[b.owner],
        dx = o.x + o.vx * 0.06 - p.x,
        dz = o.z + o.vz * 0.06 - p.z,
        d = hyp(dx, dz) || 1,
        v = 18;
      steer(p, (dx / d) * v, (dz / d) * v, 190 * dt);
      p.fx = dx / d;
      p.fz = dz / d;
      p.sprint = true;
    } else if (p.st === DOWN || p.st === HOLD || p.st === DIVE) {
      p.vx *= 0.82;
      p.vz *= 0.82;
      p.sprint = false;
    } else if (p.st === SLIDE) {
      p.vx *= 0.965;
      p.vz *= 0.965;
      p.sprint = false;
    } else if (b.mt && b.mt.id === p.id && p.st === OK) approach(S, p, dt);
    else if (p.foolT > 0) {
      // 속아서 몸이 쏠렸다
      p.vx *= 0.93;
      p.vz *= 0.93;
      p.sprint = false;
    } else if (!skillMove(S, p, dt)) {
      const has = b.owner === p.id;
      const human = p.id === S.ctrl[p.team];
      const inp = S.inp[p.team];
      const m = human ? hyp(inp.mx, inp.mz) : 0;
      p.shd = human && has && inp.shd && p.role !== 'GK' && !p.wk && p.skT <= 0;
      const own = b.owner >= 0 ? P[b.owner] : null;
      const coming = b.owner < 0 && b.fl && b.fl.team === p.team && b.fl.to === p.id; // a pass on its way to this player
      // Defending with sprint held: the player goes after the ball by himself, cutting the carrier off rather than trailing him.
      // Pushing the stick the other way hands the steering back.
      // A person's man goes only where the stick points. Held D sends him after the ball (with sprint: faster), C and D together keep him goal side, a couple of steps off.
      const me = human && S.man[p.team],
        fo = me && !has ? inp.fo : 0;
      p.jk = false;
      const cut = human && !has && !own && (!me || fo) ? cutPoint(S, p, inp, m) : null; // their pass is going by within a step or two: go and get it, sprint held or not
      const lz = human && S.loose && S.man[p.team];
      let chase =
          lz ||
          (human &&
            ((me ? fo : inp.spr) || cut) &&
            !has &&
            !coming &&
            (own ? own.team !== p.team : !(b.fl && b.fl.team === p.team))),
        cx = 0,
        cz = 0;
      if (chase) {
        if (own) [cx, cz] = meetPoint(p, own.x, own.z, own.vx, own.vz, p.spr * CHASE);
        else if (b.fl && b.fl.k !== 'shot' && b.fl.team !== p.team) {
          cx = b.fl.tp.x;
          cz = b.fl.tp.z;
        } // their pass: get to where it is going
        else [cx, cz] = meetPoint(p, b.x, b.z, b.vx * 0.8, b.vz * 0.8, p.spr * CHASE);
        if (lz) [cx, cz] = looseAt(S, p);
        else if (cut) [cx, cz] = cut;
        if (fo === 2 && own && !cut) {
          // shadowing him: between the man and the goal
          const gx = ownGoalX(p.team) - own.x,
            gz = Wd / 2 - own.z,
            n = hyp(gx, gz) || 1,
            k = Math.min(2.7, n * 0.5);
          cx = own.x + own.vx * 0.22 + (gx / n) * k + inp.mx * 1.1;
          cz = own.z + own.vz * 0.22 + (gz / n) * k + inp.mz * 1.1;
          p.jk = true;
        }
        if (m > 0.6 && !fo) {
          const dx = cx - p.x,
            dz = cz - p.z,
            d = hyp(dx, dz);
          if (d > 0.5 && (inp.mx * dx + inp.mz * dz) / (m * d) < -0.35) chase = false;
        }
      }
      if (human && !coming && !chase && (m >= 0.15 || !shouldAssist(S, p))) {
        let dx = inp.mx,
          dz = inp.mz;
        if (m > 1) {
          dx /= m;
          dz /= m;
        }
        let mm = m;
        // 공을 어느 쪽으로 찰지: 누른 방향이 먼저다
        if (has) {
          const n = hyp(dx, dz);
          p.want = n > 0.15 ? { x: dx / n, z: dz / n } : null;
        }
        if (has && !reachable(S, p)) {
          // 차 놓은 공이 아직 발에 안 닿는다: 닿을 때까지 공 쪽으로 간다
          const n = hyp(b.x - p.x, b.z - p.z) || 1,
            ux = (b.x - p.x) / n,
            uz = (b.z - p.z) / n;
          if (m < 0.15 || (dx * ux + dz * uz) / (hyp(dx, dz) || 1) < 0.7) {
            dx = ux;
            dz = uz;
            mm = 1;
          }
        }
        [dx, dz, mm] = aimLock(p, has && (inp.chg || !!p.wk || !!S.buf[p.team]), dx, dz, mm, dt);
        if (mm > 0.15) {
          const n = hyp(dx, dz);
          dx /= n;
          dz /= n;
          if (has) [dx, dz] = dribbleAssist(S, p, dx, dz);
          else if (!own && !b.fl) {
            // smart assist: roughly toward a loose ball means go and get it
            const [ax, az] = meetPoint(p, b.x, b.z, b.vx * 0.8, b.vz * 0.8, p.spr),
              ex = ax - p.x,
              ez = az - p.z,
              d = hyp(ex, ez);
            if (d > 0.3 && d < 22 && (ex * dx + ez * dz) / d > 0.6) {
              dx = ex / d;
              dz = ez / d;
            }
          }
        }
        if (has && has1(p, 'te') && p.teC <= 0 && mm > 0.5) {
          // technical: a sharp turn at speed costs nothing and leaves the defender behind
          const v = hyp(p.vx, p.vz);
          if (v > 5.5 && (p.vx * dx + p.vz * dz) / v < 0.45) {
            fire(S, p, 'te', 5);
            p.teC = 1.6;
            p.imT = Math.max(p.imT, 0.45);
            p.vx = dx * v;
            p.vz = dz * v;
            p.bhx = dx;
            p.bhz = dz;
            p.fx = dx;
            p.fz = dz;
          }
        }
        const fast = runner(S, p, inp.spr && mm > 0.5 && !p.shd, has);
        drive(
          p,
          dx,
          dz,
          mm,
          inp.spr && !p.shd,
          has,
          p.jog * (has && has1(p, 'te') ? 1.08 : 1),
          fast,
          (p.trT > 0 ? 1.3 : 1) *
            (p.shd ? 0.55 : has ? leanedOn(S, p) : 1) *
            (p.wk ? (p.wk.act === 'B3r' ? 0.4 : 0.8) : p.kT > 0 ? 0.7 : 1) *
            (has ? (settling(S, p) ? 0.35 : surge(p)) : 1),
          dt,
        );
        p.sprint = inp.spr && mm > 0.5 && !p.shd;
      } else {
        let tx = p.tx,
          tz = p.tz,
          run = p.run,
          drop = null;
        if (human) {
          if (chase) {
            tx = cx;
            tz = cz;
          } else if (b.fl && b.fl.to === p.id && b.fl.air && (drop = dropPoint(S))) {
            tx = drop.x;
            tz = drop.z;
          } else if (b.fl && b.fl.to === p.id && (b.fl.air || b.fl.k === 'through')) {
            const far = b.fl.air || hyp(b.x - p.x, b.z - p.z) > 7;
            tx = far ? b.fl.tp.x : b.x;
            tz = far ? b.fl.tp.z : b.z;
          } else if (coming) {
            // meet the ball on its line, leaning the way the stick points
            const s = hyp(b.vx, b.vz),
              k = s < 3 ? 0 : clamp(((p.x - b.x) * b.vx + (p.z - b.z) * b.vz) / (s * s), 0.08, 2);
            tx = b.x + b.vx * k;
            tz = b.z + b.vz * k;
            const d = hyp(b.x - p.x, b.z - p.z);
            if (m > 0.3 && d > 5 && s >= 3 && !inp.chg && !S.buf[p.team]) {
              const al = clamp((inp.mx * b.vx + inp.mz * b.vz) / (m * s), -1, 1) * Math.min(5, d * 0.3);
              tx += (b.vx / s) * al;
              tz += (b.vz / s) * al;
            }
          } else {
            tx = b.x + b.vx * 0.12;
            tz = b.z + b.vz * 0.12;
          } // go to the ball
          run = true;
        }
        const dx = tx - p.x,
          dz = tz - p.z,
          d = hyp(dx, dz);
        const fast = human
          ? runner(S, p, run, has)
          : (has && has1(p, 'ra') ? p.spr * 1.08 : p.spr) *
            (p.goB > 0 ? 1.22 : 1) *
            (run && p.role === 'GK' && has1(p, 'cd') ? 1.4 : 1);
        const top =
          (run ? fast : p.jog * clamp(0.4 + d / 18, 0.45, 0.95)) *
          (has ? 0.95 * surge(p) : 1) *
          (p.kT > 0 ? 0.55 : 1) *
          (chase ? CHASE : 1) *
          (fo && !lz && !inp.spr ? Math.max(0.8, (p.jog * 1.18) / fast) : 1);
        // Off the ball he eases into place and then stands there until his place has moved off by a good step: no stopping and starting.
        const ai = !human && !(b.fl && b.fl.to === p.id),
          gkm = ai && p.role === 'GK';
        if (!ai) p.rs = false;
        else if (p.rs ? d > (gkm ? 0.8 : 2.2) : d < 0.3) p.rs = !p.rs;
        const sp = p.rs
          ? 0
          : ai && !(own && d < 4 && run)
            ? Math.min(top, d * 2.8 + (run ? 1.6 : 0.7))
            : d < 0.25
              ? 0
              : chase && !p.jk
                ? top
                : Math.min(top, d * 6); // a chaser does not ease off as he arrives
        steer(
          p,
          d > 0 ? (dx / d) * sp : 0,
          d > 0 ? (dz / d) * sp : 0,
          (p.role === 'GK' ? 40 : SWING * 0.5 * (p.go + p.turn) * (human ? 1 : 1.45 - 0.85 * Math.min(1, hyp(p.vx, p.vz) / p.spr))) * dt,
        );
        p.sprint = run && sp > p.jog;
      }
    }
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    const sp = hyp(p.vx, p.vz);
    if ((b.mt && b.mt.id === p.id) || settling(S, p)) {
      /* 공을 보고 받는다 */
    } else if (sp > 0.8 && p.st !== SLIDE && p.kT <= 0) {
      const k = Math.min(1, 22 * dt);
      p.fx += (p.vx / sp - p.fx) * k;
      p.fz += (p.vz / sp - p.fz) * k;
      const n = hyp(p.fx, p.fz) || 1;
      p.fx /= n;
      p.fz /= n;
    } else if (sp <= 0.8 && p.st === OK && b.owner !== p.id && p.kT <= 0) {
      const dx = b.x - p.x,
        dz = b.z - p.z,
        n = hyp(dx, dz);
      if (n > 0.5) {
        p.fx += (dx / n - p.fx) * 0.1;
        p.fz += (dz / n - p.fz) * 0.1;
        const k = hyp(p.fx, p.fz) || 1;
        p.fx /= k;
        p.fz /= k;
      }
    }
    if (p.shd) turnAway(S, p, dt);
    if (p.jk) {
      const dx = b.x - p.x,
        dz = b.z - p.z,
        n = hyp(dx, dz) || 1;
      p.fx = dx / n;
      p.fz = dz / n;
    }
    p.x = clamp(p.x, -2.5, L + 2.5);
    p.z = clamp(p.z, -2.5, Wd + 2.5);
  }
  // keep bodies apart
  for (let i = 0; i < 22; i++)
    for (let j = i + 1; j < 22; j++) {
      const a = P[i],
        c = P[j],
        dx = c.x - a.x,
        dz = c.z - a.z,
        d = hyp(dx, dz);
      const nr = a.team === c.team && a.st === OK && c.st === OK ? 1.7 : a.shd || c.shd ? 1.15 : 0.75;
      if (d < nr && d > 1e-4) {
        const k = ((nr - d) / d) * (nr > 1 ? 0.25 : 1),
          w = giveWay(a, c); // 몸싸움이 센 쪽이 덜 밀린다
        a.x -= dx * k * w;
        a.z -= dz * k * w;
        c.x += dx * k * (1 - w);
        c.z += dz * k * (1 - w);
      }
    }
}
