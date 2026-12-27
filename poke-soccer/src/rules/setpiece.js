// 프리킥, 코너킥, 스로인, 골킥
import { ATK, strike } from './actions.js';
import { computeAI } from './ai.js';
import { has1 } from './charges.js';
import { DIVE, G, K, L, OK, OUT, Wd, clamp, dir, gauss, hyp, oppGoalX, ownGoalX, rnd, uOf } from './core.js';
import { launch } from './flight.js';
import { diveNow } from './keeper.js';
import { doPass, kickTo, nearestOpp, runTime } from './pass.js';
import { anyPen, readPen, takePen } from './penalty.js';
import { nearestOutfield } from './possession.js';
import { doShot } from './shot.js';

// Where everybody stands for it.
function arrange(S) {
  const s = S.set,
    b = S.ball,
    P = S.players,
    t = s.team,
    o = 1 - t,
    d0 = dir(t),
    gx = oppGoalX(t),
    gk = P[o * 11],
    cz = Wd / 2;
  for (const p of P) {
    if (p.red && p.st !== OUT) {
      p.st = OUT;
      p.stT = 0;
      p.x = L / 2;
      p.z = -400;
      p.vx = p.vz = 0;
    }
    if (p.st !== OUT) {
      p.st = OK;
      p.stT = 0;
    }
    p.sk = null;
    p.cdT = p.imT = p.skC = p.foolT = p.skT = p.fkT = p.kT = p.tkQ = 0;
  }
  for (const k of [0, 1])
    if (P.filter((p) => p.team === k && p.st === OUT).length > 4) {
      S.score[k] = 0;
      S.score[1 - k] = Math.max(3, S.score[1 - k]);
      S.win = 1 - k;
      S.phase = 'end';
      S.ev.push(['e']);
      s.ready = true;
      s.taker = k * 11;
      return;
    } // fewer than seven left: forfeited
  const team = (k) => P.filter((p) => p.team === k && p.role !== 'GK' && p.st !== OUT);
  const mine = team(t),
    foes = team(o),
    near = (a, c) => hyp(a.x - s.x, a.z - s.z) - hyp(c.x - s.x, c.z - s.z);
  if (s.type === 'ck') {
    cornerPlaces(S, s, mine, foes);
    return;
  }
  const tk =
    s.type === 'gk'
      ? P[t * 11]
      : s.so
        ? mine.slice().sort((a, c) => c.sho - a.sho)[S.so.r[t].length % mine.length]
        : s.shot
          ? mine.reduce((a, c) =>
              c.sho + c.pas * 0.3 + (has1(c, 'db') ? 80 : 0) > a.sho + a.pas * 0.3 + (has1(a, 'db') ? 80 : 0) ? c : a,
            )
          : mine.slice().sort(near)[0];
  b.x = s.x;
  b.z = s.z;
  b.y = 0;
  b.vx = b.vy = b.vz = 0;
  const ox = tk.x,
    oz = tk.z;
  tk.x = s.x;
  tk.z = s.z;
  b.owner = tk.id;
  computeAI(S);
  b.owner = -1;
  tk.x = ox;
  tk.z = oz;
  s.taker = tk.id;
  b.lastTeam = t;
  b.lastKicker = tk.id;
  let ux = gx - s.x,
    uz = cz - s.z;
  const n = hyp(ux, uz) || 1;
  ux /= n;
  uz /= n;
  if (!s.shot) {
    ux = d0;
    uz = 0;
  }
  s.ux = ux;
  s.uz = uz;
  const back = s.shot || s.type === 'gk' ? 3.2 : 1.3;
  if (s.type === 'ti') {
    throwPlaces(
      S,
      s,
      mine.filter((p) => p !== tk),
      foes,
    );
    tk.tx = s.x;
    tk.tz = s.z + (s.z < cz ? -0.5 : 0.5);
    S.ctrl[t] = tk.id;
    S.ctrl[o] = nearestOutfieldBut(S, o, s.x, s.z, s.wall);
    s.ready = true;
    return;
  }
  if (s.so) {
    // everybody else waits in the centre circle; each man takes one before anybody takes a second
    let k = 0;
    for (const p of mine.concat(foes)) {
      if (p === tk) continue;
      p.tx = L / 2 + (p.team === t ? -d0 : d0) * 1.5;
      p.tz = cz + ((k++ % 10) - 4.5) * 1.6;
    }
    P[t * 11].tx = L / 2 - d0 * 8;
    P[t * 11].tz = cz + 12;
    gk.tx = gx - d0 * 0.6;
    gk.tz = cz;
    s.wall = [];
    for (const p of P)
      if (p.st !== OUT && p !== tk && p !== gk) {
        p.x = p.tx;
        p.z = p.tz;
        p.vx = p.vz = 0;
      }
  } else if (s.type === 'pk') {
    const line = gx - d0 * 18.5 * K;
    let k = 0;
    for (const p of mine.concat(foes).sort((a, c) => a.z - c.z)) {
      if (p === tk) continue;
      p.tx = line - d0 * (k % 2 ? 2.4 : 0);
      p.tz = cz + (k - 9) * 2.3;
      k++;
    }
    gk.tx = gx - d0 * 0.6;
    gk.tz = cz;
  } else {
    if (s.shot) {
      // a wall on the line to the near post, a few runners level with each other, the keeper covering the open side
      const near1 = Math.sign(s.z - cz) || 1,
        px = gx - s.x,
        pz = cz + near1 * 1.7 * K - s.z,
        pn = hyp(px, pz),
        wx = px / pn,
        wz = pz / pn,
        cnt = s.d < 26 * K ? 4 : 3;
      const wall = foes
          .slice()
          .sort((a, c) => hyp(a.x - s.x - wx * 13, a.z - s.z - wz * 13) - hyp(c.x - s.x - wx * 13, c.z - s.z - wz * 13))
          .slice(0, cnt),
        wd = Math.min(9.15 * K, pn * 0.55);
      wall.forEach((p, i) => {
        const q = (i - (cnt - 1) / 2) * 1.5;
        p.tx = s.x + wx * wd - wz * q;
        p.tz = s.z + wz * wd + wx * q;
        s.wall.push(p.id);
      });
      gk.tx = gx - d0 * 1.0;
      gk.tz = cz - near1 * 0.9 * K;
    }
    if (s.d < 48 * K) {
      // attackers for a ball into the box, each with a marker goal side of him
      const u = clamp(s.d * 0.4, 7 * K, 14 * K),
        run = mine
          .filter((p) => p !== tk && p.role !== 'DF')
          .sort((a, c) => c.hu - a.hu)
          .slice(0, 4),
        free = foes.filter((p) => !s.wall.includes(p.id));
      run.forEach((p, i) => {
        p.tx = gx - d0 * u;
        p.tz = cz + (i - (run.length - 1) / 2) * 5.2 * K;
        let m = null,
          bd = 1e9;
        for (const q of free) {
          const d = hyp(q.x - p.tx, q.z - p.tz);
          if (d < bd) {
            bd = d;
            m = q;
          }
        }
        if (m) {
          free.splice(free.indexOf(m), 1);
          m.tx = p.tx + d0 * 1.8;
          m.tz = p.tz + 0.6;
        }
      });
    }
    for (const p of foes)
      if (!s.wall.includes(p.id)) {
        const dx = p.tx - s.x,
          dz = p.tz - s.z,
          d = hyp(dx, dz) || 1;
        if (d < 9.15 * K) {
          p.tx = clamp(s.x + (dx / d) * 9.15 * K, 1, L - 1);
          p.tz = clamp(s.z + (dz / d) * 9.15 * K, 1, Wd - 1);
        }
      }
    const line = Math.max(...foes.map((p) => uOf(t, p.tx)), L / 2) - 0.4; // the attackers start onside
    for (const p of mine) if (p !== tk && uOf(t, p.tx) > line) p.tx = t === 0 ? line : L - line;
  }
  if (s.type === 'gk') {
    // two defenders split to the corners of the box for the short one; the other side stays out of it
    fill(
      mine.filter((p) => p.role === 'DF'),
      [-1, 1].map((k) => [ownGoalX(t) + d0 * 10 * K, cz + k * 19 * K]),
      (p, q) => {
        p.tx = q[0];
        p.tz = q[1];
      },
    );
    for (const p of foes) if (uOf(t, p.tx) < 25 * K) p.tx = ownGoalX(t) + d0 * 25 * K;
  }
  tk.tx = clamp(s.x - ux * back, -2, L + 2);
  tk.tz = clamp(s.z - uz * back, -2, Wd + 2);
  S.ctrl[t] = tk.id;
  S.ctrl[o] = s.type === 'pk' ? gk.id : nearestOutfieldBut(S, o, s.x, s.z, s.wall);
  s.ready = true;
}

// Each spot is taken by whoever has the shortest way to it.
function fill(list, spots, put) {
  const free = list.slice();
  for (const q of spots) {
    let m = null,
      bd = 1e9;
    for (const p of free) {
      const d = hyp(p.x - q[0], p.z - q[1]);
      if (d < bd) {
        bd = d;
        m = p;
      }
    }
    if (!m) return free;
    free.splice(free.indexOf(m), 1);
    put(m, q);
  }
  return free;
}

// A throw: a few team-mates come and offer themselves, most of them marked; the thrower stands on the line with the ball over his head.
function throwPlaces(S, s, mine, foes) {
  const d0 = dir(s.team),
    inn = s.z < Wd / 2 ? 1 : -1,
    at = (x, z) => [clamp(s.x + d0 * x * K, 3, L - 3), s.z + inn * z * K],
    got = [];
  s.ux = d0 * 0.45;
  s.uz = inn * 0.89;
  fill(mine, [at(8, 4.5), at(-1, 9), at(-9, 6), at(19, 6)], (p, q) => {
    p.tx = q[0];
    p.tz = q[1];
    got.push(p);
  });
  const put = (p, m) => {
    p.tx = m.tx + d0 * 2.4;
    p.tz = m.tz + inn * 1.6;
  };
  const rest = foes.slice();
  for (const m of [got[0], got[1], got[3]])
    if (m) {
      let b = null,
        bd = 1e9;
      for (const f of rest) {
        const d = hyp(f.x - m.tx, f.z - m.tz);
        if (d < bd) {
          bd = d;
          b = f;
        }
      }
      if (b) {
        rest.splice(rest.indexOf(b), 1);
        put(b, m);
      }
    }
  for (const p of foes) {
    const dx = p.tx - s.x,
      dz = p.tz - s.z,
      d = hyp(dx, dz) || 1;
    if (d < 4 * K) {
      p.tx = clamp(s.x + (dx / d) * 4 * K, 1, L - 1);
      p.tz = clamp(s.z + (dz / d) * 4 * K, 1, Wd - 1);
    }
  }
}

// Throws it to the one the stick points at; without the stick, to whoever is free. The gauge is how far he looks.
function throwIn(S, p, a) {
  const b = S.ball,
    m = hyp(a.mx, a.mz),
    ax = m > 0.25 ? a.mx / m : 0,
    az = m > 0.25 ? a.mz / m : 0,
    ideal = (9 + 19 * a.pw) * K;
  let best = null,
    bs = -1e9;
  for (let i = 1; i < 11; i++) {
    const q = S.players[p.team * 11 + i];
    if (q === p || q.st !== OK) continue;
    const dx = q.x - p.x,
      dz = q.z - p.z,
      d = hyp(dx, dz) || 1;
    if (d > (24 + 12 * a.pw) * K) continue;
    const v =
      Math.min(nearestOpp(S, q).d, 8) * (m > 0.25 ? 0.08 : 0.3) -
      Math.abs(d - ideal) / (9 * K) -
      (m > 0.25 ? 2.6 * Math.acos(clamp((dx * ax + dz * az) / d, -1, 1)) : 0);
    if (v > bs) {
      bs = v;
      best = q;
    }
  }
  if (!best) best = S.players[nearestOutfield(S, p.team, p.x, p.z, p.id)];
  const o = nearestOpp(S, best),
    ox = o.p ? best.x - o.p.x : 0,
    oz = o.p ? best.z - o.p.z : 0,
    on = hyp(ox, oz) || 1,
    sh = o.d < 6 ? 1.3 : 0; // on the side away from his marker
  const tp = { x: clamp(best.x + (ox / on) * sh, 1, L - 1), z: clamp(best.z + (oz / on) * sh, 1.2, Wd - 1.2) },
    d = hyp(tp.x - b.x, tp.z - b.z),
    T = 0.32 + d / (21 * K);
  b.free = 3;
  kickTo(S, p, tp, 'throw', best.id);
  b.y = 2.4;
  launch(b, tp.x, 0.9, tp.z, T, null);
  b.fl.air = true;
}

// A corner: runners start outside the six-yard box and attack near post, centre and far post as it is struck, each with a marker.
const CK = [
  [5.5, 5],
  [6.5, -5.5],
  [10, 0.5],
  [11.5, -3.5],
  [19, 3],
];

function cornerPlaces(S, s, mine, foes) {
  const P = S.players,
    b = S.ball,
    t = s.team,
    o = 1 - t,
    d0 = dir(t),
    gx = oppGoalX(t),
    cz = Wd / 2,
    sd = Math.sign(s.z - cz),
    tall = (p) => p.air + p.sho * 0.3 + (has1(p, 'hd') ? 60 : 0);
  const byAir = mine.slice().sort((a, c) => tall(c) - tall(a)),
    keep = byAir.slice(0, 3),
    deep = mine.filter((p) => !keep.includes(p)).sort((a, c) => a.hu - c.hu);
  const tk = mine
    .filter((p) => !keep.includes(p))
    .reduce((a, c) =>
      c.lon + (has1(c, 'db') || has1(c, 'wh') ? 80 : 0) > a.lon + (has1(a, 'db') || has1(a, 'wh') ? 80 : 0) ? c : a,
    );
  const back = deep.filter((p) => p !== tk).slice(0, 2),
    box = mine.filter((p) => p !== tk && !back.includes(p));
  b.x = s.x;
  b.z = s.z;
  b.y = 0;
  b.vx = b.vy = b.vz = 0;
  s.taker = tk.id;
  b.lastTeam = t;
  b.lastKicker = tk.id;
  s.ux = d0 * -0.42;
  s.uz = -sd * 0.9;
  {
    const n = hyp(s.ux, s.uz);
    s.ux /= n;
    s.uz /= n;
  }
  s.runs = [];
  s.spot = {};
  const start = (p, q, k) => {
    const x = gx - d0 * q[0] * K,
      z = cz + sd * q[1] * K;
    p.tx = x - d0 * (k < 4 ? 6.5 : 1) * K;
    p.tz = z - sd * (k < 4 ? 2.4 * K : 0);
    s.runs.push({ id: p.id, x, z, k });
    if (k < 4) s.spot[k] = p.id;
  };
  // the best in the air go to the spots the ball can be aimed at
  const left = box.slice();
  CK.forEach((q, k) => {
    let m;
    if (k < 3) m = keep[k];
    else {
      m = null;
      let bd = 1e9;
      for (const p of left)
        if (!keep.includes(p)) {
          const d = hyp(p.x - (gx - d0 * q[0] * K), p.z - (cz + sd * q[1] * K));
          if (d < bd) {
            bd = d;
            m = p;
          }
        }
    }
    if (m && left.includes(m)) {
      left.splice(left.indexOf(m), 1);
      start(m, q, k);
    }
  });
  const short = left.shift();
  if (short) {
    short.tx = gx - d0 * 9 * K;
    short.tz = s.z - sd * 5 * K;
    s.short = short.id;
  }
  left.forEach((p, i) => {
    p.tx = gx - d0 * 26 * K;
    p.tz = cz + (i ? -1 : 1) * 9 * K;
  });
  back.forEach((p, i) => {
    p.tx = L / 2 + d0 * 3 * K;
    p.tz = cz + (i ? -8 : 8) * K;
  });
  P[t * 11].tx = ownGoalX(t) + d0 * 12 * K;
  P[t * 11].tz = cz;
  // defenders: one on the near post, one toward the short corner, a marker each, the rest stay up
  const gk = P[o * 11];
  gk.tx = gx - d0 * 1.0;
  gk.tz = cz - sd * 0.6;
  let free = foes.slice().sort((a, c) => a.hu - c.hu);
  const up = free.splice(-1);
  s.mark = {};
  free = fill(
    free,
    s.runs.map((q) => [P[q.id].tx, P[q.id].tz, q.id]),
    (m, q) => {
      m.tx = q[0] + d0 * 2;
      m.tz = q[1];
      s.mark[m.id] = q[2];
    },
  );
  free = fill(
    free,
    [
      [gx - d0 * 1.2, cz + sd * 3.4 * K],
      [gx - d0 * 10 * K, s.z - sd * 11 * K],
    ],
    (m, q) => {
      m.tx = q[0];
      m.tz = q[1];
    },
  );
  free.forEach((p, i) => {
    p.tx = gx - d0 * 14 * K;
    p.tz = cz + (i ? -4 : 4) * K;
  });
  up.forEach((p) => {
    p.tx = L / 2 - d0 * 1 * K;
    p.tz = cz;
  });
  tk.tx = clamp(s.x - s.ux * 2.6, -2, L + 2);
  tk.tz = clamp(s.z - s.uz * 2.6, -2, Wd + 2);
  S.ctrl[t] = tk.id;
  let bi = -1,
    bd = 1e9;
  for (const p of foes) {
    const d = hyp(p.tx - (gx - d0 * 8 * K), p.tz - cz);
    if (d < bd) {
      bd = d;
      bi = p.id;
    }
  }
  S.ctrl[o] = bi;
  s.ready = true;
}

// where it is aimed: 1 near post, 0 centre, -1 far post (the stick, up or down the screen)
export const ckZone = (mz, z) => {
  const v = mz * Math.sign(z - Wd / 2);
  return v > 0.33 ? 1 : v < -0.33 ? -1 : 0;
};

export const ckSpot = (t, z, zone) => {
  const q = CK[zone === 1 ? 0 : zone === -1 ? 1 : 2];
  return { x: oppGoalX(t) - dir(t) * q[0] * K, z: Wd / 2 + Math.sign(z - Wd / 2) * q[1] * K };
};

// How far from the marked spot his cross may come down (one standard deviation): his passing, the distance, and the crossing charge
export function crossErr(p, x, z) {
  const q = clamp((p.lon - 40) / 59, 0, 1);
  return hyp(x - p.x, z - p.z) * (0.014 + 0.05 * (1 - q)) * (has1(p, 'wh') ? 0.65 : 1);
}

function spotCross(S, s, p, a) {
  const e = crossErr(p, a.x, a.z),
    r = Math.min(2.2, Math.abs(gauss(S))) * e,
    w = rnd(S) * Math.PI * 2,
    sp = { x: clamp(a.x + Math.cos(w) * r, 0.5, L - 0.5), z: clamp(a.z + Math.sin(w) * r, 0.5, Wd - 0.5) };
  let to = -1,
    bd = 1e9;
  for (let i = 1; i < 11; i++) {
    const q = S.players[s.team * 11 + i];
    if (q === p || q.st !== OK) continue;
    const T = runTime(q, sp.x, sp.z);
    if (T < bd) {
      bd = T;
      to = q.id;
    }
  }
  if (s.type === 'ck') {
    S.ball.free = 3;
    S.ck = { T: 2.2, team: s.team, runs: s.runs, mark: s.mark };
  }
  kickTo(S, p, sp, 'cross', to, 1, 'wh', true);
  if (S.ball.fl && s.type === 'ck') S.ball.fl.ck = true;
}

function cornerKick(S, s, p, a) {
  S.ball.free = 3;
  if (a.act[1] === '1' && a.act !== 'B1u' && a.act !== 'B1r') {
    const q = s.short !== undefined ? S.players[s.short] : null;
    if (q && hyp(a.mx, a.mz) < 0.25) kickTo(S, p, { x: q.x, z: q.z }, 'pass', q.id, 1, 'tk');
    else doPass(S, p, 'pass', a, a.pw);
    return;
  }
  const zone = ckZone(a.mz, s.z),
    sp = ckSpot(s.team, s.z, zone),
    id = s.spot[zone === 1 ? 0 : zone === -1 ? 1 : 2],
    low = a.act === 'B3r' || a.act === 'B1r';
  S.ck = { T: 2.2, team: s.team, runs: s.runs, mark: s.mark };
  kickTo(
    S,
    p,
    sp,
    'cross',
    id === undefined ? nearestOutfield(S, s.team, sp.x, sp.z, p.id) : id,
    (low ? 1.3 : 1) * (1 + 0.2 * a.pw),
    has1(p, 'db') ? 'db' : 'wh',
  );
  if (S.ball.fl) {
    S.ball.fl.ck = true;
    if (low) S.ball.fl.hard = 1;
  }
}

function nearestOutfieldBut(S, t, x, z, skip) {
  let best = -1,
    bd = 1e9;
  for (let i = 1; i < 11; i++) {
    const p = S.players[t * 11 + i];
    if (p.st === OUT || skip.includes(p.id)) continue;
    const d = hyp(p.tx - x, p.tz - z);
    if (d < bd) {
      bd = d;
      best = p.id;
    }
  }
  return best < 0 ? nearestOutfield(S, t, x, z, -1) : best;
}

export function stepSet(S, dt) {
  const s = S.set,
    b = S.ball,
    P = S.players,
    t = s.team,
    o = 1 - t,
    live = S.phase !== 'foul';
  if (!live && !s.ready && s.quick) {
    arrange(S);
    for (const p of P)
      if (p.st !== OUT) {
        p.x = p.tx;
        p.z = p.tz;
        p.vx = p.vz = 0;
      }
  } else if (!live && !s.ready) {
    // the whistle has gone: everyone slows down, then walks into place
    for (const p of P) {
      if (p.st === OUT) continue;
      p.vx *= 0.9;
      p.vz *= 0.9;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.sprint = false;
    }
    b.vx *= 0.92;
    b.vz *= 0.92;
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    if (b.y > 0) {
      b.vy -= G * dt;
      b.y = Math.max(0, b.y + b.vy * dt);
    }
    if (s.T - S.phaseT > (s.type === 'ck' || s.type === 'ti' || s.type === 'gk' ? 0.05 : s.T > 2 ? 1.1 : 0.7)) arrange(S);
  }
  if (s.ready)
    for (const p of P) {
      if (p.st === OUT || (live && p.id === s.taker && s.run >= 0)) continue;
      if (p.st === DIVE) {
        p.z += p.vz * dt;
        p.vz *= 0.82;
        continue;
      } // the keeper has gone early
      const dx = p.tx - p.x,
        dz = p.tz - p.z,
        d = hyp(dx, dz),
        v = Math.min(live ? 9 : 34, d * 7);
      p.vx = d > 0.05 ? (dx / d) * v : 0;
      p.vz = d > 0.05 ? (dz / d) * v : 0;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.sprint = false;
      const fx = d > 1 ? dx / d : s.x - p.x,
        fz = d > 1 ? dz / d : s.z - p.z,
        n = hyp(fx, fz) || 1;
      p.fx = fx / n;
      p.fz = fz / n;
    }
  if (!live) {
    S.inp[0].acts.length = S.inp[1].acts.length = 0;
    if (S.phaseT <= 0) {
      if (!s.ready) arrange(S);
      const all = s.type === 'pk';
      for (const p of P)
        if (p.st !== OUT && (all || p.id === s.taker || s.wall.includes(p.id))) {
          p.x = p.tx;
          p.z = p.tz;
          p.vx = p.vz = 0;
        }
      S.phase = s.type === 'pk' ? 'pk' : 'fk';
      S.phaseT = s.type === 'ti' ? 6 : s.type === 'gk' ? 15 : 9;
      if (s.type === 'ti') b.y = 2.4;
    }
    return;
  }
  const tk = P[s.taker],
    gk = P[o * 11],
    inp = S.inp[t],
    op = S.inp[o];
  // the keeper may go early (and give it away); otherwise he goes where the stick points when the ball is struck
  if (s.type === 'pk' && s.dive === null && op.acts.includes('DV')) {
    s.dive = Math.abs(op.mz) > 0.35 ? Math.sign(op.mz) : 0;
    diveNow(gk, s.dive);
  }
  if (s.run < 0) {
    for (const raw of inp.acts) {
      if (raw[0] === 'T' && (s.type === 'ck' || s.type === 'fk')) {
        const [x, z] = raw.slice(1).split(':').map(Number);
        if (x >= 0 && z >= 0) {
          s.act = { act: 'TX', pw: 0, mx: 0, mz: 0, x: clamp(x / 10, 1, L - 1), z: clamp(z / 10, 1, Wd - 1) };
          break;
        }
        continue;
      } // a spot marked on the pitch
      if (s.type === 'pk') {
        s.act = readPen(raw);
        if (s.act) break;
        continue;
      }
      let act = raw.split(':')[0];
      const v = Number(raw.split(':')[1]),
        pw = Number.isFinite(v) ? clamp(v / 100, 0, 1) : 0;
      if (!ATK.has(act)) continue;
      if (s.type === 'ck' || s.type === 'ti') {
        /* any button */
      } else if (act === 'B1d') act = 'B1';
      else if (act[1] === '3' && !s.shot) act = 'BC';
      s.act = { act, pw, mx: inp.mx, mz: inp.mz };
      break;
    }
    if (!s.act && ((S.phaseT <= 0 && !S.man[t]) || (S.net && S.phaseT < -15)))
      s.act = s.type === 'pk' ? readPen(anyPen(() => rnd(S))) : { act: s.type === 'ck' ? 'B3' : 'B1', pw: 0, mx: 0, mz: 0 };
    if (s.act) {
      s.run = s.type === 'pk' ? 0.42 : s.type === 'ti' ? 0.14 : s.act.act[1] === '3' || s.act.act === 'TX' ? 0.3 : 0.12;
      s.T = s.run;
      s.sx = tk.x;
      s.sz = tk.z;
    }
  }
  inp.acts.length = op.acts.length = 0;
  if (s.run < 0) return;
  s.run -= dt; // the run-up
  const k = 1 - Math.max(0, s.run) / s.T,
    ex = s.x - s.ux * 0.5,
    ez = s.z - s.uz * 0.5;
  tk.x = s.sx + (ex - s.sx) * k;
  tk.z = s.sz + (ez - s.sz) * k;
  tk.vx = (ex - s.sx) / s.T;
  tk.vz = (ez - s.sz) / s.T;
  tk.fx = s.ux;
  tk.fz = s.uz;
  tk.sprint = true;
  if (s.run > 0) return;
  tk.sprint = false;
  tk.vx *= 0.3;
  tk.vz *= 0.3;
  const a = s.act,
    sub = { B3: 'shoot', B3u: 'chip', B3d: 'finesse', B3r: 'power' }[a.act];
  S.phase = 'play';
  S.phaseT = 0;
  b.owner = tk.id;
  b.tkr = tk.id;
  b.nd = s.type === 'ti' || (s.type === 'fk' && !s.direct);
  if (a.act === 'TX') {
    spotCross(S, s, tk, a);
    S.set = null;
    return;
  }
  if (s.type === 'ck' || s.type === 'ti') {
    if (s.type === 'ck') cornerKick(S, s, tk, a);
    else throwIn(S, tk, a);
    S.set = null;
    return;
  }
  if (Math.abs(a.mx) + Math.abs(a.mz) < 0.25) {
    a.mx = s.ux;
    a.mz = s.uz;
    if (sub) a.mz = 0;
  }
  if (s.type === 'pk') {
    takePen(S, s, tk, a, op);
    S.ctrl[o] = nearestOutfield(S, o, b.x, b.z, -1);
  } else if (sub)
    doShot(S, tk, sub, a, a.pw, { k: 'fk', side: goalSide(s.ux, s.uz, a.mx, a.mz) || -Math.sign(gk.z - Wd / 2) || 1 });
  else {
    if (s.type === 'gk') b.free = 3;
    strike(S, tk, a);
    if (tk.role === 'GK' && S.ctrl[t] === tk.id)
      S.ctrl[t] = nearestOutfield(S, t, b.fl ? b.fl.tp.x : b.x, b.fl ? b.fl.tp.z : b.z, -1);
  }
  S.set = null;
}

// Which side of the goal (in z) a stick means that points left or right of the line from the ball to the goal; 0: neither
export const goalSide = (ux, uz, mx, mz) => {
  const v = mz * ux - mx * uz;
  return Math.abs(v) > 0.3 ? Math.sign(v) * Math.sign(ux || 1) : 0;
};
