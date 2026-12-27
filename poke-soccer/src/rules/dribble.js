// 드리블: 발로 한 번 차 놓은 공이 잔디 위를 굴러가고, 따라잡아 다시 찬다
import { duelP } from './charges.js';
import { settle, settling } from './meet.js';
import { G, HOLD, OK, clamp, hyp, inBox, rnd } from './core.js';

const FOOT = 0.62, // 몸에서 발 앞까지
  REACH = 1.9, // 발을 뻗어 닿는 거리
  // [공이 발보다 앞서 나가는 거리, 다시 닿을 때까지 걸리는 시간]. FC 영상에서 잰 값
  JOG = [0.85, 0.74],
  RUN = [1.25, 0.95],
  KNOCK = [2.2, 1.1], // 길게 치고 달리기
  STOP = [0, 0.22],
  TURN = [0.1, 0.45];

const inHand = (o) => o.st === HOLD || o.role === 'GK';
// 개인기, 공 지키기, 킥 준비처럼 공을 발밑에 두는 동작
const close = (o) => o.st !== OK || o.shd || !!o.wk || o.skT > 0 || o.fkT > 0;

export const reachable = (S, o) => inHand(o) || close(o) || S.ball.y > 0.2 || hyp(S.ball.x - o.x, S.ball.z - o.z) < REACH;

// 방향을 바꿀 때는 가려는 쪽(o.want)으로 찬다
function touch(b, o, [lead, time], keep) {
  const v = hyp(o.vx, o.vz),
    pace = Math.min(1, v / ((o.sprint ? o.spr : o.jog) * 0.82)),
    L = lead * keep * (0.35 + 0.65 * pace ** 4), // 속도가 다 붙은 뒤에야 길게 친다
    q = Math.min(1, v / 4),
    drag = (8 * L * q) / (time * time), // 이만큼 느려지면 정해진 시간에 다시 발 앞에 온다
    w = o.want || { x: o.fx, z: o.fz },
    along = o.vx * w.x + o.vz * w.z,
    sx = o.vx - w.x * along,
    sz = o.vz - w.z * along,
    side = hyp(sx, sz),
    // 공이 다시 발에 닿을 때 몸이 어디쯤 있을지: 가려는 쪽으로는 빨라지고, 옆으로 밀리던 것은 멈춘다
    top = (o.sprint ? o.spr * 0.92 : o.jog) * time,
    go = Math.min(along > v * 0.8 ? along * time : along * time + 9 * o.go * time * time, Math.max(top, along * time)),
    slip = Math.min(side * time, (side * side) / (48 * o.turn)) / (side || 1),
    dx = o.x + w.x * (go + FOOT) + sx * slip - b.x,
    dz = o.z + w.z * (go + FOOT) + sz * slip - b.z,
    d = hyp(dx, dz) || 1,
    sp = d / time + (drag * time) / 2;
  b.vx = (dx / d) * sp;
  b.vz = (dz / d) * sp;
  o.dph = 0;
  o.tc = { t: 0, T: time, drag, x: w.x, z: w.z };
}

// 받는 순간: 센 공은 발에서 튀어 나가고 몸도 밀린다. 약한 공은 발밑에 선다. 볼 컨트롤이 좋으면 덜 튄다
export function cushion(S, o, v) {
  const b = S.ball,
    hard = clamp((v - 8) / 26, 0, 1);
  if (o.role === 'GK' || hard < 0.08) return;
  const run = hyp(o.vx, o.vz),
    out = hard * clamp(1.75 - o.ctl / 85, 0.45, 1.25) * (run > 3 ? 1.1 : 0.6),
    T = 0.26 + 0.2 * out,
    dx = o.x + o.fx * (FOOT + out) + o.vx * T * 0.85 - b.x,
    dz = o.z + o.fz * (FOOT + out) + o.vz * T * 0.85 - b.z,
    d = hyp(dx, dz) || 1,
    sp = Math.min(16, (2 * d) / T),
    end = Math.min(run * 0.8, sp);
  b.vx = (dx / d) * sp;
  b.vz = (dz / d) * sp;
  b.vy = 2.4 * hard;
  o.vx *= 1 - 0.2 * hard;
  o.vz *= 1 - 0.2 * hard;
  o.tc = { t: 0, T, drag: (sp - end) / T, x: o.fx, z: o.fz, soft: true };
}

// 공을 발밑에 붙여 둔다
function glue(b, o, k) {
  const off = inHand(o) && o.st === HOLD ? 0.45 : FOOT + 0.05;
  b.x += (o.x + o.fx * off - b.x) * k;
  b.z += (o.z + o.fz * off - b.z) * k;
  b.vx = o.vx;
  b.vz = o.vz;
  o.dph = 0;
  o.tc = null;
}

export function carry(S, o, dt) {
  const b = S.ball;
  const hands = o.st === HOLD && inBox(o.team, o.x, o.z) ? 1 : 0;
  if (inHand(o)) {
    b.y += (hands - b.y) * (hands ? 0.2 : 0.35);
    b.vy = 0;
  } else if (settling(S, o) || (b.y > 0 && !o.tc)) {
    settle(b, o, FOOT, dt);
    return;
  } else if (b.y > 0 || b.vy > 0) {
    b.vy -= G * dt;
    b.y = Math.max(0, b.y + b.vy * dt);
    if (b.y === 0) b.vy = 0;
  }
  if (inHand(o)) glue(b, o, 0.55);
  else if (close(o)) glue(b, o, 0.3);
  else roll(S, o, dt);
  const n = hyp(b.x - o.x, b.z - o.z) || 1;
  o.bhx = (b.x - o.x) / n;
  o.bhz = (b.z - o.z) / n;
}

function roll(S, o, dt) {
  const b = S.ball,
    v = hyp(o.vx, o.vz),
    big = o.bigT > 0,
    keep = clamp(1.45 - o.ctl / 160, 0.8, 1.25), // 볼 컨트롤이 좋을수록 짧게 친다
    way = big ? KNOCK : o.sprint ? RUN : JOG,
    far = hyp(b.x - o.x, b.z - o.z),
    near = far < REACH;
  let c = o.tc;
  if (!c) {
    touch(b, o, way, keep);
    c = o.tc;
  }
  c.t += dt;
  const w = o.want || { x: o.fx, z: o.fz },
    ahead = (b.x - o.x) * o.fx + (b.z - o.z) * o.fz,
    turned = c.x * w.x + c.z * w.z < 0.9,
    slow = v < 1.5;
  if (c.soft && c.t < c.T) {
    /* 받은 공이 튀어 나가는 중 */
  } else if (near && slow) touch(b, o, STOP, 0);
  else if (near && turned && c.t > 0.07) touch(b, o, TURN, keep);
  else if (near && ((c.t > c.T * 0.6 && ahead < FOOT + 0.06) || (c.t > 0.07 && ahead < 0.3) || c.t > c.T * 1.4))
    touch(b, o, way, keep);
  else if (!near && c.t > c.T * 1.5) {
    // 너무 멀어졌다: 발끝으로 끌어온다
    b.vx += (o.x + o.fx * FOOT - b.x) * 0.6;
    b.vz += (o.z + o.fz * FOOT - b.z) * 0.6;
  }
  const s = hyp(b.vx, b.vz),
    n = Math.max(0, s - (o.tc.drag + (far > 2.4 && !big ? 26 : 0)) * dt); // 너무 멀어지는 공은 잔디에 걸려 금방 느려진다
  if (s > 0) {
    b.vx *= n / s;
    b.vz *= n / s;
  }
  b.x += b.vx * dt;
  b.z += b.vz * dt;
  o.dph = clamp(o.tc.t / o.tc.T, 0, 0.99);
}

// 공이 발에서 떨어진 순간 상대가 먼저 닿을 수 있으면 그 선수, 아니면 null
export function poach(S, o) {
  const b = S.ball,
    mine = hyp(b.x - o.x, b.z - o.z);
  if (inHand(o) || close(o) || o.imT > 0 || mine < 1.6 || !o.tc || o.tc.tried) return null;
  for (let i = 1; i < 11; i++) {
    const q = S.players[(1 - o.team) * 11 + i];
    if (q.st !== OK || q.jk || q.cdT > 0 || hyp(q.x - b.x, q.z - b.z) > Math.min(0.7, mine - 0.4)) continue;
    o.tc.tried = true; // 한 번 찬 공에 한 번만 겨룬다
    return rnd(S) < duelP(0.2, 1, q.tac, o.dri) ? q : null;
  }
  return null;
}
// 공이 발에서 멀수록 태클이 잘 걸린다
export const exposed = (S, o) => clamp((hyp(S.ball.x - o.x, S.ball.z - o.z) - 1.1) / 0.9, 0, 1);
