// 경기 중 전술 바꾸기
import { fitTo, readTac, slotsOf } from '../data/tactics.js';

export function takeTactics(S) {
  for (const t of [0, 1]) {
    const inp = S.inp[t];
    if (!inp.acts.some((a) => a[0] === 'Y')) continue;
    for (const a of inp.acts) {
      const q = readTac(a);
      if (q) setTactics(S, t, q);
    }
    inp.acts = inp.acts.filter((a) => a[0] !== 'Y');
  }
}

function setTactics(S, t, q) {
  if (q.f !== S.tac[t].f) {
    const at = (i) => S.players[t * 11 + i],
      sl = slotsOf(q.f);
    fitTo(q.f, (i) => at(i).nat).forEach((i, s) => {
      const p = at(i);
      Object.assign(p, { pos: sl[s].p, role: sl[s].r, hu: sl[s].u, hv: sl[s].v, goT: 0, ovT: 0, rz: null });
    });
  }
  S.tac[t] = q;
  S.ev.push(['tc', t]);
}
