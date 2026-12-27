// What the matches count for: the rank of this device, and the sixteen-team knock-out cup. Both live in the browser's storage.
const store = { get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } } };

// ------------------------------------------------------------------ rank
const TIERS = [[0, '몬스터볼'], [1050, '슈퍼볼'], [1200, '하이퍼볼'], [1400, '마스터볼']];
export const cleanRank = (r) => (Number.isFinite(+r) ? Math.max(0, Math.min(4000, Math.round(+r))) : 1000);
export const tier = (r) => TIERS.filter(([m]) => r >= m).pop()[1];
export function getRank() { const q = store.get('pokesoccer.rank', null) || {}; return { r: cleanRank(q.r === undefined ? 1000 : q.r), n: Math.max(0, q.n | 0) }; }
// res 1 win, 0.5 draw, 0 loss. The first ten matches move it faster.
export function settle(foe, res) { const q = getRank(), e = 1 / (1 + 10 ** ((cleanRank(foe) - q.r) / 400)), d = Math.round((q.n < 10 ? 48 : 28) * (res - e)), r = cleanRank(q.r + d); store.set('pokesoccer.rank', { r, n: q.n + 1 }); return { r, d: r - q.r }; }

// ------------------------------------------------------------------ cup
export const ROUNDS = ['16강', '8강', '4강', '결승'];
const NAMES = ['등산가', '낚시꾼', '수영선수', '엘리트', '새 조련사', '벌레잡이', '과학자', '사이킥', '격투왕', '신사', '캠프보이', '피크닉걸', '불놀이꾼', '정원사', '항해사'];
// who can be met when: the opponents get stronger every round
const lvOf = (i) => (i < 2 ? 0 : i < 8 ? 1 : 2);
export const cupLevel = (round) => [0, 1, 1, 2][round];
export const getCup = () => { const c = store.get('pokesoccer.cup', null); return c && Array.isArray(c.teams) && c.teams.length === 16 && Array.isArray(c.rounds) && Array.isArray(c.res) ? c : null; };
export const cupsWon = () => store.get('pokesoccer.cups', 0) | 0;
export function newCup(me, make) {
  const names = NAMES.slice().sort(() => Math.random() - 0.5), teams = [me]; for (let i = 1; i < 16; i++) teams.push({ ...make(lvOf(i)), n: names[i - 1] });
  const c = { teams, rounds: [Array.from({ length: 16 }, (_, i) => i)], res: [], out: false }; store.set('pokesoccer.cup', c); return c;
}
export const wonBy = (s) => (s[2] === undefined ? (s[0] > s[1] ? 0 : 1) : s[2]);      // 0 the first team, 1 the second; the third number tells who won the penalties
export const cupRound = (c) => c.rounds.length - 1;
export const cupFoe = (c) => c.rounds[cupRound(c)][1];                    // the player is always first in the list
export const cupDone = (c) => c.rounds.length === 5;
const goals = (l) => { let n = 0, p = Math.exp(-l), s = p, u = Math.random(); while (u > s && n < 7) { n++; p *= l / n; s += p; } return n; };
function simulate(a, b, power) { const d = (power(a) - power(b)) / 11 / 60, x = goals(1.4 * Math.exp(d * 0.5)), y = goals(1.4 * Math.exp(-d * 0.5)); return x !== y ? [x, y] : Math.random() < 1 / (1 + Math.exp(-d)) ? [x + 1, y] : [x, y + 1]; }
// The player's result is in: the other matches of the round are played, and the whole rest of the cup when he is out.
export function cupResult(c, score, power) {
  let mine = score;
  do {
    const cur = c.rounds[cupRound(c)], res = [], next = [];
    for (let i = 0; i < cur.length; i += 2) { const s = i === 0 && mine ? mine : simulate(c.teams[cur[i]], c.teams[cur[i + 1]], power); res.push(s); next.push(cur[i + wonBy(s)]); }
    if (mine && wonBy(mine) === 1) c.out = true; mine = null; c.res.push(res); c.rounds.push(next);
  } while (c.out && !cupDone(c));
  if (cupDone(c) && !c.out) store.set('pokesoccer.cups', cupsWon() + 1);
  store.set('pokesoccer.cup', c);
}
