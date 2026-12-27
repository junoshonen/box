// 공중볼 다툼과 걷어내기
import { duelP, fire, has1, skMul } from './charges.js';
import { K, L, OK, Wd, clamp, dir, hyp, rnd } from './core.js';
import { kickTo, nearestOpp } from './pass.js';

export function clearBall(S, p) {
  const d0 = dir(p.team);
  kickTo(
    S,
    p,
    { x: clamp(p.x + d0 * (18 + rnd(S) * 12) * K, 2, L - 2), z: clamp(p.z + (rnd(S) - 0.5) * 26 * K, 2, Wd - 2) },
    'clear',
    -1,
    1,
    'cl',
  );
}

// The defender under the thumb asked for a clearance (the shot button while the ball is in the air).
const asked = (S, p) => S.ctrl[p.team] === p.id && !!S.buf[p.team] && S.buf[p.team].act.startsWith('BC');

// 띄워 보낸 공이 떨어질 자리 q에서 누가 이기나: { p, how: 'trap' 받기 | 'nod' 다투며 머리로 떨구기 | 'clear' 걷어내기 } 또는 null
export function contest(S, q) {
  const b = S.ball,
    fl = b.fl,
    P = S.players;
  let att = null,
    ad = 3.3,
    def = null,
    dd = 4;
  // 그때 어디쯤 있을지로 잰다
  const far = (p) => {
    const t = Math.min(q.T, 0.3) * 0.7;
    return hyp(p.x + p.vx * t - q.x, p.z + p.vz * t - q.z);
  };
  for (const p of P) {
    if (p.st !== OK) continue;
    if ((b.kickT > 0 && p.id === b.lastKicker) || p.id === b.tkr) continue;
    const d = far(p),
      lim = p.id === fl.to ? 3.2 : p.role === 'GK' ? 2.6 : p.team !== fl.team && has1(p, 'cl') ? 4 : 2.5;
    if (d > lim) continue;
    if (p.team === fl.team) {
      if (d < ad) {
        ad = d;
        att = p;
      }
    } else if (p.role === 'GK') {
      def = p;
      dd = -1;
    } else if (d < dd) {
      dd = d;
      def = p;
    }
  }
  if (!att && !def) return null;
  // whoever is only a step late still gets a challenge in, from a worse position
  let edge = 1;
  if (!att && fl.to >= 0) {
    const r = P[fl.to];
    if (r.st === OK && far(r) < 5) {
      att = r;
      edge = 0.75;
    }
  }
  if (!def) {
    let n = null,
      bd = 4;
    for (let i = 1; i < 11; i++) {
      const o = P[(1 - fl.team) * 11 + i],
        d = far(o);
      if (o.st === OK && d < bd) {
        bd = d;
        n = o;
      }
    }
    if (n) {
      def = n;
      edge = 1.9;
    }
  }
  const kicker = P[fl.by];
  if (att && !def) {
    return { p: att, how: 'trap' };
  }
  if (!att) return { p: def, how: def.role === 'GK' || nearestOpp(S, def).d > 6 || fl.k === 'clear' ? 'trap' : 'clear' };
  const wants = att.team === fl.team && ((S.buf[att.team] && S.buf[att.team].act.startsWith('B3')) || S.inp[att.team].sh);
  let base = (fl.k === 'throw' ? 0.78 : fl.ck ? 0.24 : fl.k === 'cross' ? 0.38 : fl.k === 'lob' ? 0.45 : 0.5) + (wants ? 0.1 : 0); // attacking the ball beats waiting for it
  if (def.role === 'GK') base *= 0.6;
  base = Math.min(0.88, base * edge);
  const mk = fl.sk ? skMul(kicker, fl.sk, def) : 1,
    win =
      rnd(S) <
      duelP(
        base,
        (mk * skMul(att, 'hv', def)) / (skMul(def, 'cl', att) * (asked(S, def) ? 1.5 : 1)),
        kicker.lon * 0.3 + att.air * 0.7,
        def.air,
      );
  S.ev.push(['a', win ? att.id : def.id, 0]);
  if (win) {
    if (!wants) fire(S, att, 'hv');
    return { p: att, how: 'trap', contested: true };
  }
  return { p: def, how: def.role === 'GK' ? 'trap' : 'clear', contested: true };
}
