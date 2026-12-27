// 떠 있는 공: 공기 저항과 회전. 차는 순간의 빠르기는 겨눈 곳에 정해진 시간에 닿도록 거꾸로 구한다
import { DT, G, hyp } from './core.js';

const AIR = 0.0095, // 공기 저항
  WOBBLE = 7; // 무회전 공이 흔들리는 빠르기

// 회전 { s: 옆 회전(+면 규칙 좌표에서 왼쪽으로 휜다), t: 앞 회전(+면 빨리 떨어지고 -면 오래 뜬다), k: 무회전 흔들림, p: 흔들림의 시작 }
export const spin = (s, t = 0, k = 0, p = 0) => ({ s, t, k, p });

// 한 칸 날아간다. o는 { x, y, z, vx, vy, vz }, age는 찬 뒤 지난 시간
export function fly(o, sp, age, dt) {
  const vh = hyp(o.vx, o.vz),
    d = 1 - AIR * hyp(vh, o.vy) * dt;
  if (sp) {
    const s = (sp.s + (sp.k ? sp.k * Math.sin(age * WOBBLE + sp.p) : 0)) * dt,
      vx = o.vx;
    o.vx -= s * o.vz;
    o.vz += s * vx;
    o.vy -= sp.t * vh * dt;
  }
  o.vx *= d;
  o.vy *= d;
  o.vz *= d;
}

export function drop(o, dt) {
  o.vy -= G * dt;
  o.x += o.vx * dt;
  o.y += o.vy * dt;
  o.z += o.vz * dt;
}

const BOUNCE = 0.66, // 떨어지던 빠르기의 이만큼으로 다시 튀어 오른다. 실제 축구장 기준: 2m에서 떨어뜨리면 0.6~1m (여기서는 0.87m)
  REST = 1.5, // 이보다 약하게 떨어지면 그대로 구른다
  GRIP = { top: 0.06, none: 0.13, back: 0.24 }; // 잔디에 걸리는 정도: 세게 떨어질수록 앞 속도를 더 잃는다
// 바닥에 튄다. 앞 회전은 미끄러지듯 나가고 뒤 회전은 조금 멈칫한다. 튀었으면 true
export function ground(o, sp) {
  if (o.y > 0) return false;
  o.y = 0;
  if (o.vy >= -REST) {
    o.vy = 0;
    return false;
  }
  const grip = sp ? (sp.t > 0 ? GRIP.top : sp.t < 0 ? GRIP.back : GRIP.none) : GRIP.none,
    v = hyp(o.vx, o.vz),
    keep = v > 0 ? Math.max(0.65, 1 - (grip * (1 + BOUNCE) * -o.vy) / v) : 1;
  o.vy *= -BOUNCE;
  o.vx *= keep;
  o.vz *= keep;
  return true;
}

// 땅볼: 처음에는 잔디 위를 미끄러지다가(빨리 느려진다) 처음 빠르기의 5/7이 되면 구른다(천천히 느려진다)
const SKID = 9.5,
  ROLL = 1.9,
  TURNS = 5 / 7;
export function roll(b, dt) {
  const v = hyp(b.vx, b.vz);
  if (v <= 0) return;
  if (!b.slide) b.slide = v * TURNS; // 이 빠르기부터 구른다
  const n = Math.max(0, v > b.slide ? Math.max(b.slide - ROLL * dt, v - SKID * dt) : v - ROLL * dt);
  b.vx *= n / v;
  b.vz *= n / v;
}

// v로 찬 땅볼이 t초 동안 간 거리
function rolled(v, t) {
  const skid = ((1 - TURNS) * v) / SKID,
    a = Math.min(t, skid),
    c = Math.min(Math.max(0, t - skid), (TURNS * v) / ROLL);
  return v * a - (SKID * a * a) / 2 + TURNS * v * c - (ROLL * c * c) / 2;
}
const least = (hi, ok) => {
  let lo = 0;
  for (let i = 0; i < 20; i++) {
    const m = (lo + hi) / 2;
    if (ok(m)) hi = m;
    else lo = m;
  }
  return hi;
};
// 거리 D까지 걸리는 시간(99: 닿지 못한다)과, T초에 닿으려면 얼마나 세게 차야 하는지
export const rollTime = (D, v) => (rolled(v, 99) < D ? 99 : least(20, (t) => rolled(v, t) >= D));
export const rollV = (D, T) => least(70, (v) => rolled(v, T) >= D);

// T초 뒤 (x, y, z)에 닿게 찬다. b의 자리에서 시작해 b의 속도를 정한다
export function launch(b, x, y, z, T, sp) {
  const n = Math.max(1, Math.round(T / DT));
  T = n * DT;
  b.vx = (x - b.x) / T;
  b.vz = (z - b.z) / T;
  b.vy = (y - b.y) / T + 0.5 * G * T;
  for (let i = 0; i < 4; i++) {
    const o = { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz };
    for (let k = 0; k < n; k++) {
      fly(o, sp, k * DT, DT);
      drop(o, DT);
    }
    b.vx += (x - o.x) / T;
    b.vy += (y - o.y) / T;
    b.vz += (z - o.z) / T;
  }
}

// 떠 있는 공이 y 높이까지 내려오는 자리와 걸리는 시간
export function landing(b, sp, y) {
  const o = { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz },
    age = b.fl ? b.fl.t : 0;
  let T = 0;
  while (T < 4 && !(o.vy < 0 && o.y <= y)) {
    fly(o, sp, age + T, DT);
    drop(o, DT);
    T += DT;
  }
  return { x: o.x, z: o.z, T };
}
