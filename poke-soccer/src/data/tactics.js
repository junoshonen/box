// 전술: 포메이션, 압박, 수비 라인
import { FORMATIONS } from './formations.js';
import { roleOf } from './positions.js';

export const FORMS = Object.keys(FORMATIONS);
export const DEFAULT = { f: '4-3-3', press: 1, line: 1 };

export const cleanTac = (q) =>
  q && FORMS.includes(q.f) && [0, 1, 2].includes(q.press) && [0, 1, 2].includes(q.line)
    ? { f: q.f, press: q.press, line: q.line }
    : { ...DEFAULT };

// 경기 중에 바꿀 때 보내는 동작 코드: Y + 포메이션 번호, 압박, 수비 라인
export const tacCode = (q) => 'Y' + FORMS.indexOf(q.f) + q.press + q.line;
export const readTac = (a) =>
  /^Y\d{3}$/.test(a) ? cleanTac({ f: FORMS[Number(a[1])], press: Number(a[2]), line: Number(a[3]) }) : null;

export const slotsOf = (f) => FORMATIONS[f] || FORMATIONS[DEFAULT.f];

// 포메이션을 바꾸면 선수들이 자기 포지션에 가장 맞는 자리로 옮겨 간다. posOf(i): i번째 선수의 포지션, 결과: 자리마다 들어갈 선수 번호
const ORDER = { GK: 0, DF: 1, MF: 2, FW: 3 };
export function fitTo(f, posOf) {
  const sl = slotsOf(f),
    out = [0],
    pairs = [];
  for (let s = 1; s < 11; s++)
    for (let i = 1; i < 11; i++) {
      const a = posOf(i),
        b = sl[s].p,
        side = (q) => (q[0] === 'R' ? 1 : q[0] === 'L' ? -1 : 0);
      pairs.push([Math.abs(ORDER[roleOf(a)] - ORDER[sl[s].r]) * 10 + Math.abs(side(a) - side(b)) * 3 + (a === b ? 0 : 1), s, i]);
    }
  pairs.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
  const used = new Set();
  for (const [, s, i] of pairs)
    if (out[s] === undefined && !used.has(i)) {
      out[s] = i;
      used.add(i);
    }
  return out;
}
