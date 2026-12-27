// 화면 쪽에서 쓰는 것을 모두 여기서 내보낸다. tools/build.mjs가 js/sim.js로 묶는다
import { HOLD, OK, hyp } from './rules/core.js';
export * from './rules/index.js';
export { CELEBRATE, DIVE, DOWN, GH, GZ0, GZ1, MATCH_SECONDS, OK, SLIDE } from './rules/core.js';
export { botInput, makeBot } from './rules/bot.js';
export { FORMATIONS } from './data/formations.js';
export { DEFAULT, FORMS, cleanTac, fitTo, slotsOf, tacCode } from './data/tactics.js';
export { BENCH, roleOf } from './data/positions.js';
export const RING = 1.2; // 발밑 원의 크기 (어느 팀인지만 보여 준다)

// 그림에 필요한 선수 상태를 숫자 하나로: 아래 3비트는 상태, 8 오른쪽, 16 움직임, 32 질주, 64 개인기, 128 차는 중, 256 공을 뺏기지 않는 동안, 512 등지기, 1024 뜬 공 받기
export function flagsOf(S, p) {
  const b = S.ball,
    calm = p.id === b.owner ? p.imT > 0 || p.st === HOLD : p.cdT > 0 || p.st !== OK;
  return (
    p.st |
    (p.fx > 0 ? 8 : 0) |
    (hyp(p.vx, p.vz) > 1 ? 16 : 0) |
    (p.sprint ? 32 : 0) |
    (p.skT > 0 || p.fkT > 0 ? 64 : 0) |
    (p.kT > 0 || p.wk || p.rl ? 128 : 0) |
    (calm ? 256 : 0) |
    (p.shd ? 512 : 0) |
    (b.mt && b.mt.id === p.id && b.mt.part !== 'foot' ? 1024 : 0)
  );
}
