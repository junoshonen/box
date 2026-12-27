// Substitutions (five, at three moments of the match) and what the computer's coach does with them.
import * as sim from './sim.js?v=38';

// may bench player j of team t come on for the one in place i?
export function canSub(G, t, i, j) {
  const S = G.S, c = S.subs[t], p = S.players[t * 11 + i], waiting = S.subQ.some((q) => q.t === t);
  return i >= 0 && i < 11 && j >= 0 && j < 7 && !!G.bench[t][j] && !G.used.has(t + ':' + j) && p.st !== sim.OUT && !p.red && (c.n < 5 || S.subQ.some((q) => q.t === t && q.i === i)) && (waiting || c.w < 3);
}
export function change(G, t, i, j, lite) {
  if (!canSub(G, t, i, j)) return false; const g = t * 11 + i, id = G.bench[t][j]; if (!sim.askSub(G.S, t, i, lite(id))) return false;
  if (G.coming[g]) G.used.delete(G.coming[g].k); G.coming[g] = { id, k: t + ':' + j }; G.used.add(t + ':' + j); return true;
}
// Now and then: tired ones off, and further up the pitch when behind, back when ahead.
export function coach(G, lite) {
  const S = G.S; if (G.lock || S.so || S.half < 2 || S.phase === 'end') return;
  const c = S.subs[1], diff = S.score[1] - S.score[0], plan = Math.sign(diff);
  if (S.time < 25 * sim.MIN && G.plan !== plan) { G.plan = plan; S.inp[1].acts.push(sim.tacCode({ f: S.tac[1].f, press: 1 - plan, line: 1 - plan })); }
  if (c.w >= 3 || c.n >= 5 || S.subQ.some((q) => q.t === 1)) return;
  let n = 0; for (const p of S.players.slice(12).filter((q) => q.st !== sim.OUT && !q.red && q.en < 0.34 && !G.coming[q.id]).sort((a, b) => a.en - b.en)) { if (n === 2) break; const j = G.bench[1].findIndex((_, k) => canSub(G, 1, p.i, k)); if (j >= 0 && change(G, 1, p.i, j, lite)) n++; }
}
