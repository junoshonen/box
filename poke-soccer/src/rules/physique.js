// 몸: 능력치와 키, 몸무게가 달리기, 몸싸움, 공중볼에 어떻게 쓰이는지와 체력
import { OK, OUT, clamp, hyp } from './core.js';

const part = (v) => clamp((v - 20) / 110, 0, 1);

// 능력치 12가지: [가속, 최고 속도, 슛, 슛 파워, 패스, 긴 패스, 볼 컨트롤, 민첩성, 태클, 블록, 몸싸움, 체력]
export function build(mon) {
  const [acc, spd, sho, pow, pas, lon, ctl, agi, tac, blk, phy, sta] = mon.s,
    cm = mon.cm || 185,
    heavy = (mon.kg || 78) - 80, // 무거우면 잘 안 밀리는 대신 굼뜨다
    phy1 = phy + heavy * 0.22;
  const o = {
    jog0: 6.4 + 1.8 * part(spd),
    spr0: 9.4 + 3 * part(spd),
    go0: 0.6 + 0.62 * part(acc - heavy * 0.12) * 1.3,
    turn: 0.7 + 0.5 * part(agi - heavy * 0.1) * 1.2,
    sho,
    pow,
    pas,
    lon,
    ctl,
    dri: ctl * 0.45 + agi * 0.35 + phy1 * 0.2,
    tac: tac * 0.8 + phy1 * 0.2,
    blk,
    phy: phy1,
    air: 62 + (cm - 185) * 0.8 + (phy1 - 65) * 0.45, // 공중볼: 키와 몸싸움
    sta,
    cm,
    en: 1, // 남은 체력
  };
  return Object.assign(o, { jog: o.jog0, spr: o.spr0, go: o.go0 });
}

const TIRED = 0.55, // 체력이 이 아래로 떨어지면 느려지기 시작한다
  SLOW = 0.2,
  PRESS = [0.88, 1, 1.18]; // 압박을 세게 할수록 빨리 지친다
export const tired = (p) => clamp((TIRED - p.en) / TIRED, 0, 1);

// 뛴 만큼 지친다. 빠르기는 반 초마다 새로 계산한다
export function tire(S, dt) {
  const now = S.tick % 30 === 0;
  for (const p of S.players) {
    if (p.st === OUT) continue;
    const v = hyp(p.vx, p.vz) / p.spr0,
      gk = p.role === 'GK' ? 0.5 : 1,
      cost = 0.001 + 0.0042 * v * v + (p.sprint ? 0.0014 : 0) + (p.shd ? 0.002 : 0);
    p.en = Math.max(0, p.en - cost * gk * PRESS[S.tac[p.team].press] * (1.75 - p.sta / 80) * dt);
    S.tally[p.id].secs += dt;
    if (now) pace(p);
  }
}
export function pace(p) {
  const t = tired(p);
  p.spr = p.spr0 * (1 - SLOW * t);
  p.jog = p.jog0 * (1 - SLOW * 0.5 * t);
  p.go = p.go0 * (1 - 0.3 * t);
}
export function breather(S, k) {
  for (const p of S.players) {
    p.en = Math.min(1, p.en + (1 - p.en) * k);
    pace(p);
  }
}

// 둘이 부딪혔을 때 a가 밀려나는 몫 (0.2~0.8)
export const giveWay = (a, c) =>
  a.team === c.team || a.st !== OK || c.st !== OK ? 0.5 : clamp(0.5 + (c.phy - a.phy) / 110, 0.2, 0.8);
