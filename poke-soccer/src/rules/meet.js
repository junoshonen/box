// 뜬 공을 몸으로 만나기: 공이 갈 길을 내다보고, 어느 부위가 언제 어디서 닿을지 먼저 정한 뒤 그 자리로 움직인다
import { clearBall, contest } from './aerial.js';
import { fire } from './charges.js';
import { DT, G, OK, clamp, dir, hyp, inBox, oppGoalX, Wd } from './core.js';
import { drop, fly, ground } from './flight.js';
import { nearestOpp } from './pass.js';
import { control, dropPoint, setLoose, wantsShot } from './possession.js';
import { shielded } from './bodies.js';

const R = 0.27; // 공 반지름. 규칙의 공 높이는 공 바닥이 기준이다
// 화면 속 선수의 키(m). 경기장처럼 사람도 약 1.5배다
export const tall = (p) => p.cm * 0.0149;
// 부위마다 [키에 대한 높이, 더할 높이, 몸 가운데에서 공까지 앞으로 떨어진 거리]
const PART = {
  head: [0.87, 0.02, 0.72],
  chest: [0.68, 0, 0.52],
  thigh: [0.5, 0.38, 0.34],
  foot: [0.26, 0.3, 0.82],
  hands: [0.95, 0.2, 0.42],
};
const JUMP = 0.75, // 뛰어서 더 닿는 높이
  AHEAD = 34; // 이만큼 앞까지 내다본다(칸)
const heightOf = (p, k) => PART[k][0] * tall(p) + PART[k][1] - R;

function foresee(b) {
  const o = { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz },
    out = [];
  let sp = b.fl && !b.fl.bounced ? b.fl.sp : null;
  for (let i = 1; i <= AHEAD; i++) {
    if (o.y > 0 || o.vy > 0) fly(o, sp, (b.fl ? b.fl.t : 0) + i * DT, DT);
    drop(o, DT);
    if (ground(o, sp)) sp = null;
    out.push({ ...o, T: i * DT });
  }
  return out;
}

const unit = (x, z, d) => {
  const n = hyp(x, z);
  return n > 1e-6 ? [x / n, z / n] : d;
};

// 공을 맞을 때 볼 쪽: 받을 때는 공이 오는 쪽으로 돌아서고, 차거나 헤딩할 때는 보낼 쪽으로 반쯤 돌린다
function facing(p, how, o) {
  const v = hyp(o.vx, o.vz),
    [ix, iz] = v > 3 ? [-o.vx / v, -o.vz / v] : unit(o.x - p.x, o.z - p.z, [p.fx, p.fz]);
  if (how === 'trap' || how === 'nod') return [ix, iz];
  const [gx, gz] = how === 'shot' ? unit(oppGoalX(p.team) - p.x, Wd / 2 - p.z, [dir(p.team), 0]) : [dir(p.team), 0];
  return unit(ix + gx * 1.1, iz + gz * 1.1, [gx, gz]);
}

// 그 부위로 이 순간 만날 수 있으면 접촉 계획, 아니면 null
function tryPart(p, k, how, o) {
  const [fx, fz] = facing(p, how, o),
    off = PART[k][2],
    lead = Math.min(o.T, 0.25) * 0.8,
    d = hyp(o.x - fx * off - p.x - p.vx * lead, o.z - fz * off - p.z - p.vz * lead);
  if (o.T < 0.05 || d > 0.4 + p.spr * 0.85 * Math.max(0, o.T - 0.08)) return null;
  const turn = Math.acos(clamp(p.fx * fx + p.fz * fz, -1, 1));
  if (k !== 'hands' && turn > 0.7 + 11 * o.T) return null; // 돌아설 틈이 없다
  return { id: p.id, part: k, how, t: 0, T: o.T, x: o.x, y: o.y, z: o.z, fx, fz, off };
}

function plan(S, p, how, path, contested) {
  if (p.role === 'GK' && inBox(p.team, p.x, p.z)) {
    for (const o of path) {
      const m = o.y < heightOf(p, 'hands') + JUMP && o.y > 0.5 && tryPart(p, 'hands', how, o);
      if (m) return m;
    }
    return null;
  }
  const up = heightOf(p, 'head');
  if (contested || how === 'clear')
    for (const o of path) {
      const m = o.y < up + JUMP && o.y > up - 0.45 && tryPart(p, 'head', how, o);
      if (m) return m;
    }
  // 여유가 있으면 발, 급하면 가슴. 가파르게 떨어지는 공은 허벅지로도 받는다
  const last = path[path.length - 1],
    steep = -last.vy / (hyp(last.vx, last.vz) + 1),
    free = nearestOpp(S, p).d,
    order =
      how === 'shot' || how === 'clear'
        ? ['foot', 'head']
        : free > 6 && steep > 0.5
          ? ['foot', 'thigh', 'chest', 'head']
          : steep > 0.75
            ? ['thigh', 'chest', 'foot', 'head']
            : ['chest', 'thigh', 'foot', 'head'];
  for (const k of order) {
    if (how === 'trap' && free > 2.5 && k === 'head' && last.y < heightOf(p, 'head')) continue;
    const y = heightOf(p, k),
      lo = k === 'foot' ? 0.05 : y - 0.22,
      hi = k === 'head' ? y + JUMP * 0.6 : y + 0.12;
    let best = null,
      bd = 1e9;
    for (const o of path) {
      if (o.y < lo || o.y > hi) continue;
      const e = Math.abs(o.y - y) + (o.T < 0.12 ? 0.3 : 0);
      if (e >= bd) continue;
      const m = tryPart(p, k, how, o);
      if (m) {
        best = m;
        bd = e;
      }
    }
    if (best && k === 'head' && how === 'trap' && free > 2.5 && best.T > 0.2) return null; // 여유가 있으면 더 내려오기를 기다린다
    if (best) return best;
  }
  return null;
}

// 띄워 보낸 공: 누가 이기는지 먼저 겨루고, 이긴 선수가 만날 자리를 정한다
function lofted(S, path) {
  const b = S.ball,
    fl = b.fl;
  if (fl.wait > fl.t) return;
  const wait = dropPoint(S);
  if (wait) {
    // 아무도 없으면 떨어질 때까지 기다렸다가 발리로 찬다
    const p = S.players[fl.to],
      y = heightOf(p, 'foot'),
      o = path.find((q) => q.vy < 0 && q.y <= y);
    if (o) b.mt = tryPart(p, 'foot', 'shot', o);
    if (b.mt || !o || o.T > 0.2) return;
  }
  let q = path.find((o) => o.vy < 0 && o.y <= 3.05);
  if (!q) return;
  // 받을 선수가 있으면 그 선수에게 가장 가까워지는 자리
  const r0 = fl.to >= 0 ? S.players[fl.to] : null;
  if (r0) {
    let bd = 1e9;
    for (const o of path) {
      if (o.vy >= 0 || o.y > 3.05) continue;
      const d = hyp(r0.x + r0.vx * Math.min(o.T, 0.3) - o.x, r0.z + r0.vz * Math.min(o.T, 0.3) - o.z);
      if (d < bd) {
        bd = d;
        q = o;
      }
    }
  }
  const gone = (fl.tp.x - q.x) * b.vx + (fl.tp.z - q.z) * b.vz < 0;
  const near = !r0 || gone || hyp(fl.tp.x - q.x, fl.tp.z - q.z) < 3;
  if (
    !near &&
    (fl.hard || !S.players.some((p) => p.team !== fl.team && p.st === OK && q.y < 2.4 && hyp(p.x - q.x, p.z - q.z) < 0.9))
  )
    return;
  const r = contest(S, q);
  if (!r) return;
  const how = r.how === 'trap' && wantsShot(S, r.p) ? 'shot' : r.how;
  b.mt = plan(S, r.p, how, path, r.contested);
  if (!b.mt) fl.wait = fl.t + 0.08;
}

// 튀었거나 흘러나온 공: 가장 먼저 닿을 수 있는 선수
function dropped(S, path) {
  const b = S.ball;
  for (const p of S.players) {
    if (p.st !== OK || (b.kickT > 0 && p.id === b.lastKicker) || p.id === b.tkr) continue;
    if (hyp(p.x - b.x, p.z - b.z) > 9 || shielded(S, p)) continue;
    const m = plan(S, p, wantsShot(S, p) ? 'shot' : 'trap', path, false);
    if (m && (!b.mt || m.T < b.mt.T)) b.mt = m;
  }
}

// 준비 못 한 몸에 맞았다: 맞고 떨어진다
function bump(S) {
  const b = S.ball;
  for (const p of S.players) {
    if (p.st !== OK || b.y > tall(p) * 0.86 || (b.kickT > 0 && p.id === b.lastKicker)) continue;
    const dx = b.x - p.x,
      dz = b.z - p.z,
      d = hyp(dx, dz),
      in_ = dx * (b.vx - p.vx) + dz * (b.vz - p.vz);
    if (d > 0.5 || in_ >= 0) continue;
    const [nx, nz] = unit(dx, dz, [-p.fx, -p.fz]),
      v = -((b.vx - p.vx) * nx + (b.vz - p.vz) * nz);
    b.vx += nx * v * 1.35;
    b.vz += nz * v * 1.35;
    b.vx = p.vx * 0.4 + (b.vx - p.vx * 0.4) * 0.6;
    b.vz = p.vz * 0.4 + (b.vz - p.vz * 0.4) * 0.6;
    S.ev.push(['bp', p.id, 0]);
    setLoose(S, p.team, p.id);
    return true;
  }
  return false;
}

// 떠 있는 공을 한 칸 처리한다. 이 공을 다른 규칙이 건드리면 안 되면 true
export function meetBall(S, dt) {
  const b = S.ball;
  if (b.mt) {
    const m = b.mt,
      p = S.players[m.id];
    m.t += dt;
    if (p.st !== OK || hyp(b.vx, b.vz) > 70) b.mt = null;
    else if (m.t < m.T - 1e-6) return true;
    else {
      b.mt = null;
      if (hyp(p.x + m.fx * m.off - b.x, p.z + m.fz * m.off - b.z) < 0.8) {
        touchIt(S, p, m);
        return true;
      }
      if (b.fl) b.fl.wait = b.fl.t + 0.15; // 못 맞췄다
    }
  }
  if (b.y < 0.35 && Math.abs(b.vy) < 3.5) return false;
  if (b.fl && b.fl.k === 'shot') return false;
  if (bump(S)) return true;
  const path = foresee(b);
  if (b.fl && b.fl.air) lofted(S, path);
  else dropped(S, path);
  return true;
}

function touchIt(S, p, m) {
  const b = S.ball;
  p.fx = m.fx;
  p.fz = m.fz;
  if (m.how === 'clear' && !(b.off && b.off.includes(p.id))) {
    if (p.role !== 'GK' && fire(S, p, 'cl') && m.part === 'foot') {
      S.ev.push(['ac', p.id]); // 곡예 걷어내기
      p.acT = 1.5;
    }
    S.ev.push(['h1', p.id, 0, m.part === 'head' ? 1 : 0]);
    clearBall(S, p);
    return;
  }
  // 받은 부위에 따라 살짝 튀어 오르거나 죽는다
  const pop = { head: 1, chest: 1, thigh: 1.9, foot: 0, hands: 0 }[m.part];
  control(S, p, pop);
}

// 만날 자리로 간다: 정해진 시간에 그 부위가 공에 닿도록
export function approach(S, p, dt) {
  const m = S.ball.mt,
    left = Math.max(dt, m.T - m.t),
    dx = m.x - m.fx * m.off - p.x,
    dz = m.z - m.fz * m.off - p.z,
    top = p.spr * 1.2;
  let vx = dx / left,
    vz = dz / left;
  const v = hyp(vx, vz);
  if (v > top) {
    vx *= top / v;
    vz *= top / v;
  }
  const ax = vx - p.vx,
    az = vz - p.vz,
    a = hyp(ax, az),
    k = Math.min(1, (75 * dt) / (a || 1));
  p.vx += ax * k;
  p.vz += az * k;
  const cur = Math.atan2(p.fz, p.fx);
  let da = Math.atan2(m.fz, m.fx) - cur;
  da = Math.atan2(Math.sin(da), Math.cos(da));
  const to = cur + clamp(da, -13 * dt, 13 * dt);
  p.fx = Math.cos(to);
  p.fz = Math.sin(to);
  p.sprint = false;
}

// 받은 공이 발밑까지 떨어지는 동안: 몸 앞에서 떨어진다
export const settling = (S, o) => S.ball.y > 0.35 && S.ball.owner === o.id && o.role !== 'GK';

export function settle(b, o, foot, dt) {
  const T = (b.vy + Math.sqrt(b.vy * b.vy + 2 * G * b.y)) / G,
    left = Math.max(T, dt * 2),
    k = Math.min(1, 10 * dt);
  b.vx += ((o.x + o.fx * foot + o.vx * T - b.x) / left - b.vx) * (T < 0.12 ? 1 : k * 3);
  b.vz += ((o.z + o.fz * foot + o.vz * T - b.z) / left - b.vz) * (T < 0.12 ? 1 : k * 3);
  b.vy -= G * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
  if (b.y <= 0) {
    b.y = 0;
    b.vy = b.vy < -5 ? -b.vy * 0.2 : 0;
  }
  o.dph = 0;
  o.tc = null;
}
