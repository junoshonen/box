// 한 칸(1/60초) 진행과 경기 시계
import { celebrate } from './celebrate.js';
import { handleAct, strike } from './actions.js';
import { computeAI } from './ai.js';
import { checkBounds, netHold, rollOn, stepBall } from './ball.js';
import { DOWN, DT, HOLD, MATCH_SECONDS, OK, OUT, REPLAY, SLIDE, clamp, dir, hyp, ownGoalX, rnd } from './core.js';
import { stepAdv } from './fouls.js';
import { gkDistribute, keepers, release } from './keeper.js';
import { looseBall } from './loose.js';
import { settling } from './meet.js';
import { movePlayers } from './move.js';
import { doPass } from './pass.js';
import { breather, tire } from './physique.js';
import { nextPen, stepPen } from './penalty.js';
import { dead, doRestart } from './restart.js';
import { stepSet } from './setpiece.js';
import { placeKickoff } from './setup.js';
import { makeSubs } from './subs.js';
import { takeTactics } from './tactics.js';
import { autoTackles } from './tackle.js';
export function step(S) {
  const dt = DT,
    b = S.ball,
    P = S.players;
  S.tick++;
  if (S.phase === 'end') return;
  takeTactics(S);
  if (S.subQ.length && S.phase !== 'play') makeSubs(S);
  if (S.so && S.phase === 'play') {
    keepers(S, dt);
    stepPen(S, dt);
    return;
  }
  if (S.phase !== 'play') {
    S.phaseT -= dt;
    if (S.phase === 'kickoff') {
      // the kicking side starts it with the pass button; it starts by itself after a while
      const acts = S.inp[S.kick].acts,
        go = acts.some((a) => a[0] === 'B');
      if (S.phaseT <= 0 && (go || (S.phaseT < -5 && !S.man[S.kick]) || (S.net && S.phaseT < -15))) {
        S.phase = 'play';
        S.count = false;
        S.phaseT = 0;
        b.tkr = b.owner;
        b.nd = false;
        const k = P[b.owner],
          s = hyp(S.inp[S.kick].mx, S.inp[S.kick].mz) > 0.3 ? S.inp[S.kick] : { mx: -dir(S.kick) * 0.6, mz: 0.8 };
        doPass(S, k, 'pass', s, 0);
      }
      S.inp[0].acts.length = S.inp[1].acts.length = 0;
      return;
    }
    if (S.phase === 'foul' || S.phase === 'fk' || S.phase === 'pk') {
      stepSet(S, dt);
      return;
    }
    if (S.phase === 'half') {
      for (const t of [0, 1]) if (S.inp[t].acts.includes('K')) S.skip[t] = true;
      if (S.skip[0] && S.skip[1]) S.phaseT = 0;
    }
    if (S.phase === 'goal') {
      // the replay can be left early when both want to
      for (const t of [0, 1]) if (S.inp[t].acts.includes('K')) S.skip[t] = true;
      if (S.skip[0] && S.skip[1] && S.phaseT <= REPLAY) S.phaseT = 0;
    }
    for (const t of [0, 1]) S.inp[t].acts.length = 0;
    if (S.phase === 'goal') celebrate(S, dt);
    if (S.phase !== 'end') {
      if (S.phase !== 'goal')
        for (const p of P) {
          p.vx *= 0.9;
          p.vz *= 0.9;
          p.x += p.vx * dt;
          p.z += p.vz * dt;
          p.sprint = false;
        }
      if (S.phase === 'goal' || (S.phase === 'dead' && b.owner < 0)) {
        if (S.phase === 'goal') {
          stepBall(S, dt);
          netHold(S, dt);
        } else rollOn(S, dt);
      }
    }
    if (S.phaseT <= 0) {
      if (S.phase === 'goal') {
        placeKickoff(S, S.kick);
        S.phase = 'kickoff';
        S.phaseT = 0.6;
      } else if (S.phase === 'half' && S.so) nextPen(S);
      else if (S.phase === 'half') {
        S.side = S.next.side;
        placeKickoff(S, S.next.kick);
        S.phase = 'kickoff';
        S.phaseT = 3;
        S.count = true;
      } else if (S.phase === 'dead') doRestart(S);
    }
    return;
  }
  // timers
  for (const p of P) {
    if (p.lg) {
      p.lg.t -= dt;
      if (p.st !== OK) p.lg = null;
      else if (p.lg.t <= 0 || b.owner < 0 || P[b.owner].team === p.team) {
        const h = p.lg.kind === 'hard',
          au = p.lg.kind === 'auto';
        p.lg = null;
        if (au) p.cdT = 0.25;
        else if (p.role !== 'GK') {
          p.st = DOWN;
          p.stT = h ? 0.5 : 0.28;
          p.cdT = 0.5;
        }
      }
    }
    if (p.rl) {
      if (p.st !== HOLD || b.owner !== p.id) p.rl = null;
      else {
        const i = S.inp[p.team];
        if (hyp(i.mx, i.mz) > 0.3) {
          p.rl.mx = i.mx;
          p.rl.mz = i.mz;
        }
        if ((p.rl.t -= dt) <= 0) {
          const q = p.rl;
          p.rl = null;
          release(S, p, q.act, q.pw, q);
          continue;
        }
      }
    }
    if (p.acT > 0) {
      p.acT -= dt;
      if (p.st === OK && b.owner !== p.id) {
        p.st = DOWN;
        p.stT = p.acT;
        p.acT = 0;
      }
    }
    if (p.upT > 0) p.upT -= dt;
    if (p.qsT > 0) p.qsT -= dt;
    if (p.qsC > 0) p.qsC -= dt;
    if (p.teC > 0) p.teC -= dt;
    if (p.cdT > 0) p.cdT -= dt;
    if (p.tkQ > 0) p.tkQ -= dt;
    if (p.goT > 0) p.goT -= dt;
    if (p.ovT > 0) p.ovT -= dt;
    if (p.dkT > 0) p.dkT -= dt;
    if (p.bigT > 0) p.bigT -= dt;
    if (p.trT > 0) p.trT -= dt;
    if (p.goB > 0) p.goB -= dt;
    if (p.cdS > 0) p.cdS -= dt;
    if (p.skT > 0) p.skT -= dt;
    if (p.skC > 0) p.skC -= dt;
    if (p.foolT > 0) p.foolT -= dt;
    if (p.fkT > 0) p.fkT -= dt;
    if (p.imT > 0) p.imT -= dt;
    if (p.kT > 0) p.kT -= dt;
    if (p.st !== OK && p.st !== OUT) {
      p.stT -= dt;
      if (p.stT <= 0) {
        if (p.st === HOLD) {
          if (b.owner !== p.id) p.st = OK;
          else if (!S.man[p.team]) gkDistribute(S, p);
          else {
            S.ev.push(['gk8', p.id]);
            b.x = p.x;
            b.z = p.z;
            p.st = OK;
            dead(S, 'corner', 1 - p.team);
            S.restart.x = ownGoalX(p.team);
            return;
          }
        } // held on to it for too long: a corner
        else if (p.st === SLIDE) {
          p.st = DOWN;
          p.stT = p.slHit ? 0.45 : 0.9;
        } else p.st = OK;
      }
    }
  }
  for (const p of P)
    if (p.wk) {
      const i = S.inp[p.team];
      if (p.id === S.ctrl[p.team] && hyp(i.mx, i.mz) > 0.3) {
        p.wk.mx = i.mx;
        p.wk.mz = i.mz;
      } // the aim can still change until the ball is struck
      if (p.st !== OK || b.owner !== p.id) p.wk = null;
      else if ((p.wk.t -= dt) <= 0) {
        const w = p.wk;
        p.wk = null;
        strike(S, p, w);
      }
    }
  if (b.kickT > 0) b.kickT -= dt;
  if (b.free > 0) b.free -= dt;
  if (b.owner >= 0) S.stats.poss[P[b.owner].team]++;

  computeAI(S);
  for (const t of [0, 1]) {
    if (S.inp[t].sh) S.shT[t] += dt;
    else {
      S.shT[t] = 0;
    }
  }
  for (const t of [0, 1]) {
    const acts = S.inp[t].acts;
    while (acts.length) {
      const a = acts.shift();
      if (S.phase === 'play') handleAct(S, t, a);
    }
  }
  for (const t of [0, 1]) if (S.eat[t] > 0 && !S.inp[t].sh) S.eat[t] = Math.max(0, S.eat[t] - dt);
  looseBall(S, dt);
  movePlayers(S, dt);
  tire(S, dt);
  keepers(S, dt);
  stepBall(S, dt);
  for (const t of [0, 1]) {
    // first-time pass or shot that was asked for while the ball was arriving
    const q = S.buf[t];
    if (!q) continue;
    q.ttl -= dt;
    if (q.ttl <= 0 || S.phase !== 'play') {
      S.buf[t] = null;
      continue;
    }
    if (b.owner === S.ctrl[t] && P[b.owner].st === OK && !settling(S, P[b.owner])) {
      S.buf[t] = null;
      if (Math.hypot(S.inp[t].mx, S.inp[t].mz) < 0.25) {
        S.inp[t].mx = q.mx;
        S.inp[t].mz = q.mz;
      }
      handleAct(S, t, q.act);
      const k = P[b.owner];
      if (k && k.wk) k.wk.t = Math.min(k.wk.t, 0.05);
    }
  }
  if (S.phase === 'play') autoTackles(S);
  if (S.phase === 'play') checkBounds(S);
  stepAdv(S, dt);
  if (S.phase === 'foul') return;

  if (S.phase === 'play' && !S.so) clockOn(S, dt);
}

// The clock. Each half runs over by the time that goals, cards and changes took; a cup match that is level goes to extra time and then to penalties.
export const MIN = MATCH_SECONDS / 90; // one minute on the match clock, in seconds

function clockOn(S, dt) {
  const b = S.ball,
    end = S.half === 1 ? MATCH_SECONDS / 2 : S.half === 3 ? 15 * MIN : 0;
  S.time -= dt;
  if (S.time > end) return;
  if (!S.addT) {
    S.addT = clamp(Math.round(S.lost * 0.8 + (S.half < 3 ? 1 : 0) + rnd(S) * 0.8), S.half < 3 ? 1 : 0, 7) || 0.01;
    if (S.addT >= 1) S.ev.push(['at', S.addT]);
  }
  if (S.time > end - S.addT * MIN || (b.fl && b.fl.k === 'shot' && !b.fl.done)) return; // the whistle waits for a shot that is on its way
  const level = S.score[0] === S.score[1];
  S.restart = null;
  S.addT = 0;
  S.lost = 0;
  if (S.half === 1) {
    S.half = 2;
    S.time = end;
    S.next = { kick: 1, side: 1 };
  } else if (S.half === 2 && S.ko && level) {
    S.half = 3;
    S.time = 30 * MIN;
    S.next = { kick: 0, side: 0 };
  } else if (S.half === 3) {
    S.half = 4;
    S.time = end;
    S.next = { kick: 1, side: 1 };
  } else if (S.half === 4 && level) {
    S.so = { r: [[], []], t: rnd(S) < 0.5 ? 0 : 1, T: 0 };
    S.next = null;
  } else {
    S.win = level ? -1 : S.score[0] > S.score[1] ? 0 : 1;
    S.phase = 'end';
    S.ev.push(['e']);
    return;
  }
  breather(S, 0.3);
  S.phase = 'half';
  S.phaseT = 3.5;
  S.skip[0] = S.skip[1] = false;
  S.ev.push(['h']);
}
