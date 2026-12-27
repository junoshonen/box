// 속성 효과: 상성 배수와 속성을 건 조작이 터질 때의 세기
import { clamp } from './core.js';
let EFF = {};

export function setTypeChart(chart) {
  EFF = {};
  for (const a in chart) {
    EFF[a] = {};
    for (const d in chart[a]) EFF[a][d] = chart[a][d] === 0 ? 0.125 : chart[a][d] / 100;
  }
}

// The action's assigned type against all of the defender's types (1/4x ... 4x; an immunity counts as 1/8x).
function typeMult(a, def) {
  let m = 1;
  const row = EFF[a];
  if (row)
    for (const d of def) {
      const e = row[d];
      if (e !== undefined) m *= e;
    }
  return m;
}

// Every Pokémon has one playstyle, tied to one of its moves (sk: { c: playstyle, t: type of the move, m: the move }). Ordinary actions have no
// type at all. Doing the thing its playstyle is about lets the move loose: a bonus on the odds, multiplied by the type chart, and never a penalty.
//  shots  ld low driven (the normal shot) · pw power · fi finesse · ch chip · db dead ball · ac volley · hd header
//  passes tk tiki taka (the normal pass) · pi pinged (driven) · in incisive (through) · lb long ball · wh whipped (crosses)
//  on the ball  ra rapid · tr trickster · ft first touch · qs quick step · te technical · en enforcer
//  defending    an anticipate (standing tackle) · br bruiser (hard tackle) · sl slide · it intercept · bl block · ae aerial fortress
//  keeper       fr far reach · cd 1v1 close down · de deflector · th far throw
// 속성 걸기: 선수마다 조작 몇 개에만 속성을 건다. 건 조작만 강해지고, 상성도 그 조작에만 실린다.
// 자주 쓰는 조작은 조금, 드물게 쓰는 조작은 많이 강해진다. 불리한 상대에게도 보통보다 약해지지는 않는다.
const PW = {
  tk: 2.0,
  pi: 2.6,
  in: 2.4,
  wh: 2.8,
  lb: 2.8,
  ld: 2.1,
  fi: 2.3,
  ch: 3.4,
  pw: 2.7,
  tr: 1.4,
  ra: 1.7,
  an: 2.4,
  br: 2.6,
  sl: 3.2,
  fr: 1.6,
  de: 1.0,
  go: 2.0,
  lt: 2.8,
  dr: 2.6,
  hv: 2.8,
  cl: 2.8,
  fa: 3.0,
  db: 2.6,
};

export const VB = { tk: 1.18, pi: 1.36, in: 1.26, wh: 1.18, lb: 1.4, th: 1, go: 1.2, lt: 1.25, dr: 1.25, cl: 1.15 },
  VS = { ld: 1.22, pw: 1.32, fi: 1.14, ch: 1.05, hv: 1.25, db: 1.22 };

export const skOf = (p, c) => {
  for (const k of p.sks) if (k.c === c) return k;
  return null;
};

export const has1 = (p, c) => skOf(p, c) !== null;

// 속성을 걸었으면 상대와의 상성 배수(1/4~4), 안 걸었으면 0
export const typeEdge = (p, c, foe) => {
  const k = skOf(p, c);
  return k ? typeMult(k.t, foe.types) : 0;
};

export const skMul = (p, c, foe) => {
  const k = skOf(p, c);
  return k ? Math.max(1, (PW[c] || 1.35) * Math.pow(typeMult(k.t, foe.types), 0.75)) : 1;
};

// The move goes off: tell the screens (not again and again for one and the same thing).
export function fire(S, p, c, gap = 45) {
  const k = skOf(p, c);
  if (!k) return false;
  if (S.tick - k.e > gap) {
    S.ev.push(['m', p.id, k.m]);
    S.stats.sk[p.team]++;
    S.stats.how2[c] = (S.stats.how2[c] || 0) + 1;
  }
  k.e = S.tick;
  return true;
}

export const FXK = { pass: 1, through: 2, cross: 3, lob: 3, shoot: 4, power: 5, finesse: 6, chip: 7 };

// Success chance: the multiplier and the stat ratio scale the odds, not the probability.
export function duelP(base, mult, sa, sd) {
  const ratio = clamp(Math.pow((sa + 40) / (sd + 40), 0.7), 0.45, 2.2);
  const o = (base / (1 - base)) * mult * ratio;
  return o / (1 + o);
}
