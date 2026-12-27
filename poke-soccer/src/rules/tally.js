// 선수마다의 경기 기록과 슛이 나온 자리
import { L, Wd, uOf } from './core.js';

export const blank = () => ({
  goal: 0,
  assist: 0,
  shot: 0,
  onT: 0,
  pass: 0,
  passOk: 0,
  tackle: 0,
  cut: 0,
  block: 0,
  save: 0,
  foul: 0,
  yellow: 0,
  red: 0,
  lost: 0,
  secs: 0,
});

export const count = (S, p, key) => S.tally[p.id][key]++;

// 슛 하나를 적는다. 자리는 공격하는 쪽에서 본 0~1, 결과는 나중에 바뀐다
export function noteShot(S, p) {
  count(S, p, 'shot');
  S.shots.push({ t: p.team, u: uOf(p.team, p.x) / L, v: (p.team ? Wd - p.z : p.z) / Wd, r: 'miss' });
  return S.shots.length - 1;
}
export const shotWas = (S, fl, r) => {
  if (fl && S.shots[fl.n]) S.shots[fl.n].r = r;
};

// 공을 받을 때마다 누가 줬는지 기억해 두었다가 골이 되면 도움으로 적는다
export function fed(S, p, by) {
  S.feed = by >= 0 && by !== p.id ? { by, to: p.id } : null;
}
export function noteGoal(S, team, by, fl) {
  if (by < 0 || ((by / 11) | 0) !== team) return -1;
  S.tally[by].goal++;
  if (fl && fl.k === 'shot') shotWas(S, fl, 'goal');
  const a = S.feed && S.feed.to === by ? S.feed.by : -1;
  if (a >= 0 && ((a / 11) | 0) === team) {
    S.tally[a].assist++;
    return a;
  }
  return -1;
}

// 교체되어 나간 선수의 기록은 따로 남긴다
export function retire(S, p) {
  S.gone.push({ id: p.id, rec: S.tally[p.id] });
  S.tally[p.id] = blank();
}
