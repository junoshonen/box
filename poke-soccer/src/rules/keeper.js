// 골키퍼: 자리 잡기, 막기, 잡은 공 내보내기
import { fire, has1 } from './charges.js';
import { drop, fly, ground } from './flight.js';
import { DIVE, DOWN, DT, GZ0, GZ1, K, L, OK, Wd, clamp, dir, hyp, oppGoalX, ownGoalX } from './core.js';
import { meetPoint } from './move.js';
import { kickTo, nearestOpp, pickTarget } from './pass.js';

// sp: a shot from a set piece, { k: 'fk' | 'pk', side }
// Where the shot will be when it gets to the keeper, and when it gets to the line (the same steps as stepBall)
export function shotPath(S, gk) {
  const b = S.ball,
    fl = b.fl,
    d0 = dir(fl.team),
    gx = oppGoalX(fl.team);
  const o = { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz };
  let at = null,
    bounced = false;
  for (let i = 1; i < 240; i++) {
    if (o.y > 0 || o.vy > 0) fly(o, bounced ? null : fl.sp, fl.t + i * DT, DT);
    drop(o, DT);
    if (ground(o, bounced ? null : fl.sp)) bounced = true;
    const { x, y, z } = o;
    if (!at && (x - gk.x) * d0 >= -0.7) at = { T: i * DT, x: gk.x, y, z };
    if ((gx - x) * d0 <= 1.0) return { at: at || { T: i * DT, x: gk.x, y, z }, line: { T: i * DT, x: gx - d0 * 1.0, y, z } };
  }
  return null;
}

// How much of what the keeper can manage this shot asks of him (over 1: he cannot get there) and where he has to go for it.
const REACT = 0.11,
  reactOf = (gk) => (has1(gk, 'fr') ? 0.02 : REACT); // charged: he is off the ground sooner

export function saveNeed(S, gk) {
  const w = shotPath(S, gk);
  if (!w) return { m: 9, q: { T: 0.5, x: gk.x, z: gk.z } };
  const a = w.at,
    l = w.line,
    slow = gk.st === DOWN ? 0.3 : 1;
  let m = a.y > 3.7 ? 9 : Math.abs(a.z - gk.z) / (1.9 + slow * Math.min(5.0, 17 * Math.max(0, a.T - reactOf(gk)))),
    q = a;
  const m2 = hyp(l.x - gk.x, l.z - gk.z) / (1.5 + slow * 8.5 * Math.max(0, l.T - 0.25));
  if (m2 < m) {
    m = m2;
    q = l;
  } // off his line: he may still get back
  return { m, q };
}

// 손: 몸에서 뻗은 만큼 앞에 있다. 공이 지나가는 순간 손에서 CATCH 안에 있으면 막는다
export const CATCH = 0.62;
const ARM = 1.1;
export const handOf = (gk) => (gk.sv ? gk.sv.hand : gk.z);

// hand: 손을 뻗으려는 자리. 갈 수 있는 데까지만 간다
export function goSave(gk, q, hand) {
  const time = Math.max(0, q.T - reactOf(gk)),
    slow = gk.st === DOWN ? 0.3 : 1,
    reach = ARM + 0.8 + slow * Math.min(5, 17 * time),
    h = gk.z + clamp(hand - gk.z, -reach, reach),
    arm = clamp(h - gk.z, -ARM, ARM);
  gk.sv = {
    x0: gk.x,
    z0: gk.z,
    x1: q.x,
    z1: h - arm,
    arm,
    hand: gk.z,
    t: 0,
    T: Math.max(q.T, reactOf(gk) + 0.05),
  };
  gk.vx = gk.vz = 0;
}

export function keepers(S, dt) {
  const fl = S.ball.fl;
  for (const gk of [S.players[0], S.players[11]]) {
    const s = gk.sv;
    if (!s) continue;
    if (!fl || fl.k !== 'shot' || fl.done || gk.st === DOWN) {
      gk.sv = null;
      continue;
    }
    s.t += dt;
    const k0 = clamp((s.t - reactOf(gk)) / (s.T - reactOf(gk)), 0, 1),
      k = k0 * k0 * (3 - 2 * k0) * 0.6 + k0 * 0.4;
    gk.x = s.x0 + (s.x1 - s.x0) * k;
    gk.z = s.z0 + (s.z1 - s.z0) * k;
    s.hand = gk.z + s.arm * k;
    gk.vx = gk.vz = 0;
    if (k > 0 && Math.abs(s.z1 - s.z0) > 0.6) {
      gk.st = DIVE;
      gk.stT = Math.max(gk.stT, 0.35);
    }
  }
}

export function gkAI(S, gk) {
  if (gk.st !== OK) return;
  const t = gk.team,
    d0 = dir(t),
    gx = ownGoalX(t),
    b = S.ball,
    P = S.players;
  const own = b.owner >= 0 ? P[b.owner] : null;
  // while a pass is on its way he already moves to where it is going, not to where it was
  let ex = own ? own.x : b.x,
    ez = own ? own.z : b.z;
  if (!own && b.fl && b.fl.team !== t && b.fl.k !== 'shot' && b.fl.tp && Math.abs(b.fl.tp.x - gx) < 40 * K) {
    ex = b.fl.tp.x;
    ez = b.fl.tp.z;
  }
  const dist = hyp(ex - gx, ez - Wd / 2) || 1;
  const r = clamp(dist * 0.1, 1.0 * K, 5.0 * K);
  let tx = gx + ((ex - gx) / dist) * r,
    tz = clamp(Wd / 2 + ((ez - Wd / 2) / dist) * r, GZ0 - 1.2, GZ1 + 1.2),
    run = false;
  if (dist < 32 * K && hyp(tx - gk.x, tz - gk.z) > (gk.run ? 0.5 : 1.3)) run = true; // near his goal he hurries into position
  if (Math.abs(tx - gx) < 1.0) tx = gx + d0 * 1.0;
  if (own && own.team !== t) {
    const od = hyp(own.x - gx, own.z - Wd / 2);
    if (od < 15 * K && Math.abs(own.z - Wd / 2) < 16 * K) {
      // one on one: come out
      let nd = 1e9;
      for (let i = 1; i < 11; i++) {
        const q = P[t * 11 + i];
        if (q.st !== DOWN) nd = Math.min(nd, hyp(q.x - own.x, q.z - own.z));
      }
      gk.out = nd > (gk.out ? 2.2 : 4.5); // once he has made up his mind he sticks to it
      if (gk.out) {
        const rr = Math.min(od - 1.0, 11 * K);
        tx = gx + ((own.x - gx) / od) * rr;
        tz = Wd / 2 + ((own.z - Wd / 2) / od) * rr;
        run = hyp(tx - gk.x, tz - gk.z) > (gk.run ? 0.5 : 1.3);
      }
    } else gk.out = false;
  } else if (!own && !(b.fl && b.fl.k === 'shot')) {
    const px = b.fl && b.fl.air ? b.fl.tp.x : b.x + b.vx * 0.4,
      pz = b.fl && b.fl.air ? b.fl.tp.z : b.z + b.vz * 0.4;
    const tHit = Math.abs(b.vx) > 1.5 && (gx - b.x) * b.vx > 0 ? (gx - b.x) / b.vx : -1,
      zHit = b.z + b.vz * tHit;
    // a pass that somebody will meet on the way is not a shot: he covers the man, not the spot where the ball would cross the line
    let met = false;
    if (b.fl && b.fl.k !== 'shot' && tHit > 0.35)
      for (const q of P) {
        if (q === gk || q.st !== OK) continue;
        const s2 = b.vx * b.vx + b.vz * b.vz || 1,
          u = clamp(((q.x - b.x) * b.vx + (q.z - b.z) * b.vz) / s2, 0, tHit);
        if (hyp(b.x + b.vx * u - q.x, b.z + b.vz * u - q.z) < 1.2 + 9 * u && u < tHit - 0.2) {
          met = true;
          break;
        }
      }
    if (!met && tHit > 0 && tHit < 1.8 && zHit > GZ0 - 2 && zHit < GZ1 + 2) {
      tx = gx + d0 * 1.2;
      tz = clamp(zHit, GZ0, GZ1);
      run = true;
    } // heading for the goal mouth: get in the way
    else if (Math.abs(px - gx) < 15.5 * K && Math.abs(pz - Wd / 2) < 19 * K) {
      // loose in the box and the keeper is first
      const dg = hyp(px - gk.x, pz - gk.z);
      let nearer = false;
      for (const q of P) {
        if (q === gk || q.st === DOWN) continue;
        if (hyp(px - q.x, pz - q.z) < dg - 0.5) {
          nearer = true;
          break;
        }
      }
      if (!nearer) {
        tx = px;
        tz = pz;
        run = true;
      }
    }
  }
  if (S.inp[t].gk && !(own && own.team === t) && !(b.fl && b.fl.k === 'shot') && Math.abs(b.x - gx) < 45 * K) {
    // called out by hand: straight at the ball, as far as a good way out of the box
    [tx, tz] = own
      ? meetPoint(gk, own.x, own.z, own.vx, own.vz, gk.spr)
      : meetPoint(gk, b.x, b.z, b.vx * 0.8, b.vz * 0.8, gk.spr);
    tx = gx + d0 * Math.min(32 * K, Math.max(1, (tx - gx) * d0));
    run = true;
  }
  if (own && own.team !== t && !S.inp[t].gk) {
    const k = 0.14;
    if (hyp(tx - gk.tx, tz - gk.tz) < 9) {
      tx = gk.tx + (tx - gk.tx) * k;
      tz = gk.tz + (tz - gk.tz) * k;
    }
  } // smooth: he does not answer every touch of the ball
  gk.tx = tx;
  gk.tz = tz;
  gk.run = run;
  if (run && hyp(tx - gk.x, tz - gk.z) > 4) fire(S, gk, 'cd', 180);
}

// The keeper lets it go when told to: S throws it, W puts it down at his feet, A and D kick it long.
export function release(S, gk, act, pw, inp) {
  const t = gk.team,
    d0 = dir(t),
    m = hyp(inp.mx, inp.mz),
    ax = m > 0.25 ? inp.mx / m : d0,
    az = m > 0.25 ? inp.mz / m : 0;
  gk.st = OK;
  gk.stT = 0;
  S.buf[t] = null;
  if (act[1] === '2') {
    gk.imT = 0.3;
    gk.fx = gk.bhx = ax;
    gk.fz = gk.bhz = az;
    return;
  }
  if (act[1] === '1' && act !== 'B1u' && act !== 'B1r') {
    const q = pickTarget(S, gk, 'pass', ax, az, pw) || pickTarget(S, gk, 'pass', ax, az, pw, true),
      th = has1(gk, 'th');
    if (!q) {
      kickTo(S, gk, { x: clamp(gk.x + ax * 20 * K, 3, L - 3), z: clamp(gk.z + az * 20 * K, 3, Wd - 3) }, 'pass', -1, 1, 'th');
      return;
    }
    const d = hyp(q.x - gk.x, q.z - gk.z);
    kickTo(
      S,
      gk,
      { x: clamp(q.x + q.vx * 0.4, 1, L - 1), z: clamp(q.z + q.vz * 0.4, 1, Wd - 1) },
      d > 26 * K ? 'cross' : 'pass',
      q.id,
      th ? 1.25 : 1,
      'th',
    );
    return;
  }
  const r = pickTarget(S, gk, 'lob', ax, az, 0.5 + 0.5 * pw),
    far = (44 + 22 * pw) * K;
  if (r && hyp(r.x - gk.x, r.z - gk.z) > 24 * K) kickTo(S, gk, { x: clamp(r.x + d0 * 2, 4, L - 4), z: r.z }, 'clear', r.id);
  else kickTo(S, gk, { x: clamp(gk.x + ax * far, 4, L - 4), z: clamp(gk.z + az * far, 4, Wd - 4) }, 'clear', -1);
}

export function gkDistribute(S, gk) {
  const P = S.players,
    t = gk.team,
    d0 = dir(t);
  let best = null,
    bs = -1e9;
  for (let i = 1; i < 11; i++) {
    const p = P[t * 11 + i],
      d = hyp(p.x - gk.x, p.z - gk.z);
    const far = has1(gk, 'th'); // far throw: straight to somebody up the pitch
    if (d < 8 * K || d > (far ? 72 : 48) * K) continue;
    const s =
      Math.min(nearestOpp(S, p).d / K, 12) * (far ? 0.6 : 1) -
      Math.abs(d / K - (far ? 56 : 22)) / 10 +
      (0.05 * d0 * (p.x - gk.x)) / K;
    if (s > bs) {
      bs = s;
      best = p;
    }
  }
  gk.st = OK;
  gk.stT = 0;
  if (!best) {
    kickTo(S, gk, { x: gk.x + d0 * 35 * K, z: Wd / 2 }, 'clear', -1);
    return;
  }
  const d = hyp(best.x - gk.x, best.z - gk.z);
  kickTo(S, gk, { x: best.x, z: best.z }, d > 30 * K ? 'cross' : 'pass', best.id, has1(gk, 'th') ? 1.25 : 1, 'th');
}

export function diveNow(gk, side) {
  if (!side) return;
  gk.st = DIVE;
  gk.stT = 0.95;
  gk.vz = side * 36;
  gk.vx = 0;
}
