// 수비의 판단: 누가 누구를 막을지 나누기, 달려들지 늦출지, 라인을 언제 올릴지
import { K, L, OK, Wd, dir, hyp, ownGoalX, uOf } from './core.js';
import { nearestOpp } from './pass.js';

// 골대에 가까운 공격수부터 가장 가까운 수비수 한 명씩에게 맡긴다. 자리를 넘어가면 옆 수비수가 넘겨받는다
export function assign(S, t, carrier) {
  const mine = [],
    foes = [],
    man = {};
  for (let i = 1; i < 11; i++) {
    const p = S.players[t * 11 + i],
      o = S.players[(1 - t) * 11 + i];
    if (p.st === OK && p.role !== 'FW' && p.id !== S.ctrl[t]) mine.push(p);
    if (o.st === OK && o !== carrier && uOf(t, o.x) < L * 0.62) foes.push(o);
  }
  foes.sort((a, c) => uOf(t, a.x) + Math.abs(a.z - Wd / 2) * 0.3 - uOf(t, c.x) - Math.abs(c.z - Wd / 2) * 0.3);
  for (const o of foes) {
    let best = -1,
      bd = 12 * K;
    mine.forEach((p, i) => {
      // 지금 막던 사람은 조금 더 계속 맡는다
      const d = hyp(p.x - o.x, p.z - o.z) + (uOf(t, p.x) > uOf(t, o.x) + 2 ? 4 * K : 0) - (p.mark === o.id ? 2.5 * K : 0);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    if (best >= 0) {
      const p = mine.splice(best, 1)[0];
      p.mark = o.id;
      man[p.id] = o;
    }
  }
  return man;
}

// 공 가진 상대에게 지금 달려들어도 되는지. 아니면 골대 쪽에서 거리를 두고 늦춘다
export function mayBite(S, t, own, p) {
  const gx = ownGoalX(t) - own.x,
    gz = Wd / 2 - own.z,
    n = hyp(gx, gz) || 1,
    face = (own.fx * gx + own.fz * gz) / n;
  if (n < 17 * K) return true; // 슛할 수 있는 자리다
  if (face < 0.1) return true; // 등을 지고 있다
  if (own.dph > 0.2 && own.dph < 0.6 && own.sprint) return true; // 공을 길게 찼다
  // 뒤를 받쳐 줄 동료가 있나
  for (let i = 1; i < 11; i++) {
    const q = S.players[t * 11 + i];
    if (q === p || q.st !== OK) continue;
    const dx = q.x - own.x,
      dz = q.z - own.z,
      d = hyp(dx, dz);
    if (d < 11 * K && (dx * gx + dz * gz) / (d * n || 1) > 0.5) return true;
  }
  return false;
}

// 상대가 등을 지고 눌렸거나 뒤로 돌릴 때 수비 라인이 함께 올라간다
export function stepUp(S, t, own) {
  return own.fx * dir(t) > 0.3 && nearestOpp(S, own).d < 5 ? 5 * K : 0;
}
