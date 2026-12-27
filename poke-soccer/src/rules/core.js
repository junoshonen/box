// 경기장 크기, 상태 번호, 어디서나 쓰는 계산
// The pitch is K times a real one in every direction (goals and boxes too). Players, their speed and their reach are not scaled,
// so K is how much room there is around each player.
export const K = 1.5;

export const L = 105 * K,
  Wd = 68 * K,
  GZ0 = Wd / 2 - 3.66 * K,
  GZ1 = Wd / 2 + 3.66 * K,
  GH = 2.44 * K,
  G = 14.7,
  DT = 1 / 60; // heavier gravity: quicker, flatter arcs like football games

export const MATCH_SECONDS = 180;

export const REPLAY = 5.8,
  CELEBRATE = 3.8; // seconds after a goal: celebration, then the replay

// player states
export const OK = 0,
  DOWN = 1,
  SLIDE = 2,
  HOLD = 3,
  DIVE = 4,
  OUT = 5; // OUT: sent off

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export const hyp = Math.hypot;

export const dir = (t) => (t === 0 ? 1 : -1);

export const ownGoalX = (t) => (t === 0 ? 0 : L);

export const oppGoalX = (t) => (t === 0 ? L : 0);
export function rnd(S) {
  S.rng = (S.rng + 0x6d2b79f5) | 0;
  let t = S.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const gauss = (S) => (rnd(S) + rnd(S) + rnd(S) + rnd(S) - 2) * 1.732;
export const uOf = (t, x) => (t === 0 ? x : L - x); // how far up the pitch, seen by team t

export const inBox = (t, x, z) => uOf(t, x) < 16.5 * K && Math.abs(z - Wd / 2) < 20.16 * K; // team t's own penalty area
