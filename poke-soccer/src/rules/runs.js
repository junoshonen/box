// 부르지 않아도 하는 침투: 주고 달리기, 수비 사이로 파고들기, 측면 수비수의 오버래핑
import { K, L, OK, OUT, Wd, hyp, rnd, uOf } from './core.js';
import { offLine } from './fouls.js';
import { nearestOpp } from './pass.js';

// Runs that nobody asked for: the passer goes on for the return ball, somebody breaks between two defenders, the full-back goes round the outside.
const busy = (S, t) => {
  let n = 0;
  for (let i = 1; i < 11; i++) {
    const p = S.players[t * 11 + i];
    if (p.goT > 0 || p.ovT > 0) n++;
  }
  return n;
};

export function oneTwo(S, p) {
  if (
    p.role !== 'GK' &&
    uOf(p.team, p.x) > (p.role === 'DF' ? 0.55 : 0.4) * L &&
    (p.role !== 'DF' || Math.abs(p.hv - 0.5) > 0.2) &&
    busy(S, p.team) < 2
  ) {
    p.goT = 1.7;
    p.rz = null;
  }
}

export function runs(S, own) {
  const t = own.team,
    P = S.players,
    bu = uOf(t, own.x),
    cz = Wd / 2,
    sd = Math.sign(own.z - cz) || 1;
  // 공 가진 사람이 킥 단추를 누르기 시작하면 그 순간에 맞춰 뛰어 들어간다
  const cue = S.man[t] && S.inp[t].chg;
  if (cue && S.runC[t] > 6 && busy(S, t) < 1) S.runC[t] = 6;
  if (--S.runC[t] > 0) return;
  S.runC[t] = 18;
  if (own.role === 'GK' || own.st !== OK || bu < 0.3 * L || busy(S, t) >= 2) return;
  const r = rnd(S) * (cue ? 0.75 : 1),
    press = nearestOpp(S, own).d;
  if (Math.abs(own.z - cz) > 11 * K && bu > 0.42 * L && bu < 0.86 * L && r < 0.4) {
    // overlap
    let fb = null,
      bd = 26 * K;
    for (let i = 1; i < 11; i++) {
      const p = P[t * 11 + i];
      if (
        p === own ||
        p.role !== 'DF' ||
        p.st !== OK ||
        Math.abs(p.hv - 0.5) < 0.2 ||
        (p.z - cz) * sd < 6 * K ||
        uOf(t, p.x) > bu + 3 * K
      )
        continue;
      const d = hyp(p.x - own.x, p.z - own.z);
      if (d < bd) {
        bd = d;
        fb = p;
      }
    }
    if (fb) {
      fb.ovT = 3.2;
      S.runC[t] = 200;
      return;
    }
  }
  if (press < 2.4 || r > 0.75) return; // he has to be able to look up
  const line = offLine(S, t);
  let best = null,
    bs = -1e9;
  for (let i = 1; i < 11; i++) {
    const p = P[t * 11 + i];
    if (p === own || p.role === 'DF' || p.st !== OK || p.hu < 0.42 || p.goT > 0) continue;
    const u = uOf(t, p.x),
      d = hyp(p.x - own.x, p.z - own.z);
    if (u < bu - 3 * K || d < 8 * K || d > 34 * K || u < line - 16 * K) continue;
    for (const k of [-10, -5, 0, 5, 10]) {
      const z = p.z + k * K;
      if (Math.abs(z - cz) > 25 * K) continue;
      let gap = 9 * K;
      for (let j = 1; j < 11; j++) {
        const o = P[(1 - t) * 11 + j];
        if (o.st !== OUT && Math.abs(uOf(t, o.x) - line) < 9 * K) gap = Math.min(gap, Math.abs(o.z - z));
      }
      const s = gap - Math.abs(k) * 0.3 * K - Math.abs(d - 18 * K) * 0.15 + rnd(S) * 3;
      if (s > bs) {
        bs = s;
        best = { p, z };
      }
    }
  }
  if (best) {
    const p = best.p;
    p.rz = best.z;
    p.dkT = p.role === 'FW' && uOf(t, p.x) > line - 5 * K ? 0.55 : 0;
    p.goT = 2.1 + p.dkT;
    S.runC[t] = 130;
  } // a forward on the line shows for the ball first, then goes
}
