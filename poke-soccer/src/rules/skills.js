// 개인기: 먼저 속이고(예비 동작), 그다음 누른 방향으로 튀어 나간다. 페이크 슛도 여기 있다
import { duelP, fire, has1, skMul, typeEdge } from './charges.js';
import { OK, clamp, hyp, rnd } from './core.js';

// 방향마다 [이름, 속이는 시간, 튀어 나가는 시간, 빠르기(질주에 대한 비율), 속일 확률]
const MOVES = {
  step: { feint: 0.24, go: 0.3, speed: 1.12, trick: 0.52 }, // 앞: 헛다리 짚고 치고 나가기
  cut: { feint: 0.2, go: 0.26, speed: 0.88, trick: 0.52 }, // 옆: 반대로 기울였다가 꺾기
  drag: { feint: 0.14, go: 0.26, speed: 0.64, trick: 0.42 }, // 뒤: 발바닥으로 끌어 돌아서기
};
const REST = 0.75, // 다시 쓸 수 있을 때까지
  AGAIN = 2.2, // 이 안에 또 쓰면 상대가 덜 속는다
  MOST = 0.78, // 보통은 아무리 좋아도 이만큼만 속는다
  REACH = 3.6; // 이 안에 있는 수비가 속는다

export function skill(S, p, ax, az) {
  const m = hyp(ax, az);
  if (m > 0.25) {
    ax /= m;
    az /= m;
  } else {
    ax = p.fx;
    az = p.fz;
  }
  const c = ax * p.fx + az * p.fz,
    k = c > 0.75 ? 'step' : c < -0.6 ? 'drag' : 'cut',
    M = MOVES[k],
    on = fire(S, p, 'tr'), // 속성을 걸면 속이는 동작이 조금 짧아지고 더 빠르게 나간다
    w = M.feint * (on ? 0.8 : 1),
    side = Math.sign(p.fx * az - p.fz * ax) || (rnd(S) < 0.5 ? 1 : -1);
  p.wk = null;
  p.kT = 0;
  p.sk = { k, t: 0, w, x: ax, z: az, side, on, again: p.skC > 0 };
  p.skT = w + M.go;
  p.cdS = p.skT + (on ? 0.3 : REST);
  p.skC = AGAIN;
  p.en = Math.max(0, p.en - 0.012);
  S.ev.push(['s', p.id, 0]);
}

// 개인기 중에는 방향키 대신 이 움직임을 따른다. 움직였으면 true
export function skillMove(S, p, dt) {
  const q = p.sk;
  if (!q) return false;
  if (p.skT <= 0 || S.ball.owner !== p.id || p.st !== OK) {
    p.sk = null;
    return false;
  }
  const M = MOVES[q.k],
    before = q.t;
  q.t += dt;
  if (q.t < q.w) {
    // 속이기: 달리던 힘은 남기고, 꺾기는 반대쪽으로 살짝 쏠린다
    const slow = Math.exp(-dt * (q.k === 'step' ? 1.2 : 5)),
      lean = q.k === 'cut' ? 16 * dt : 0;
    p.vx = p.vx * slow - q.x * lean;
    p.vz = p.vz * slow - q.z * lean;
  } else {
    const v = p.spr * M.speed * (q.on ? 1.06 : 1) * (q.read ? 0.72 : 1);
    if (before < q.w) {
      p.fx = p.bhx = q.x;
      p.fz = p.bhz = q.z;
      p.want = { x: q.x, z: q.z };
      p.imT = Math.max(p.imT, 0.1);
      if (q.k === 'step') p.bigT = 0.35;
      if (q.on) p.trT = 0.12;
      q.read = wrongFoot(S, p, 'tr', M.trick - (q.again ? 0.25 : 0), -q.x, -q.z);
    }
    const k = Math.min(1, 26 * dt);
    p.vx += (q.x * v - p.vx) * k;
    p.vz += (q.z * v - p.vz) * k;
  }
  p.sprint = true;
  return true;
}

// 가까운 수비가 속으면 (x, z) 쪽으로 몸이 쏠려 잠깐 따라오지 못한다. 안 속은 수비가 있으면 true
function wrongFoot(S, p, c, base, x = 0, z = 0) {
  let read = false;
  for (let i = 1; i < 11; i++) {
    const o = S.players[(1 - p.team) * 11 + i],
      d = hyp(o.x - p.x, o.z - p.z);
    if (o.st !== OK || d > REACH) continue;
    // 달려들던 수비일수록 잘 속는다
    const rush = clamp(-((o.x - p.x) * o.vx + (o.z - p.z) * o.vz) / (d || 1) / 10, 0, 1) * 0.15;
    // 개인기에 속성을 걸면 상성만큼 잘 속는다: 4배면 반드시 속고, 불리해도 안 건 것보다 못하지는 않다
    const edge = c === 'tr' ? typeEdge(p, c, o) : 0,
      mult = c === 'tr' ? (edge ? Math.max(1.15, 1.4 * edge) : 1) : skMul(p, c, o),
      sure = edge >= 4;
    if (rnd(S) >= (sure ? 1 : Math.min(edge >= 2 ? 0.9 : MOST, duelP(base + rush, mult, p.dri, o.tac)))) {
      // 안 속았다: 가는 쪽으로 같이 움직인다
      if (c === 'tr') {
        read = true;
        o.vx = o.vx * 0.3 - x * 7;
        o.vz = o.vz * 0.3 - z * 7;
      }
      continue;
    }
    o.vx = o.vx * 0.15 + x * 3;
    o.vz = o.vz * 0.15 + z * 3;
    o.foolT = sure ? 0.8 : 0.5;
    o.cdT = Math.max(o.cdT, sure ? 1.3 : 0.7);
    o.ctT = 0;
    o.lg = null;
  }
  return read;
}

export function fake(S, p) {
  // shapes to shoot and does not
  const on = has1(p, 'fa'),
    k = on ? 0.75 : 0.25;
  p.wk = null;
  p.kT = 0;
  p.fkT = on ? 0.32 : 0.45;
  p.cdS = on ? 0.8 : 1.5;
  p.vx *= k;
  p.vz *= k;
  wrongFoot(S, p, 'fa', 0.5);
  S.ev.push(['s', p.id, 0]);
  fire(S, p, 'fa');
}
