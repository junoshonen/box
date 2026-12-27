// 선수 교체
import { retire } from './tally.js';
import { OUT } from './core.js';
import { build } from './physique.js';
import { mkPlayer } from './setup.js';
export function askSub(S, t, i, mon) {
  const c = S.subs[t],
    w = S.subQ.some((q) => q.t === t);
  if (i < 0 || i > 10 || S.players[t * 11 + i].st === OUT || S.players[t * 11 + i].red || c.n >= 5 || (!w && c.w >= 3))
    return false;
  const n0 = S.subQ.length;
  S.subQ = S.subQ.filter((q) => q.t !== t || q.i !== i);
  if (!w && S.phase !== 'half') c.w++;
  if (S.subQ.length === n0) c.n++;
  S.subQ.push({ t, i, mon });
  return true;
}

export function makeSubs(S) {
  for (const q of S.subQ) {
    const p = S.players[q.t * 11 + q.i],
      n = mkPlayer(p.id, q.t, q.i, { p: p.pos, r: p.role, u: p.hu, v: p.hv }, q.mon);
    retire(S, p);
    for (const k of ['mid', 'types', 'sks', 'yc']) p[k] = n[k];
    Object.assign(p, build(q.mon));
    S.lost += 0.4;
    S.ev.push(['sb', p.id]);
  }
  S.subQ.length = 0;
}
