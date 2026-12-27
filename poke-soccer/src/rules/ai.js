// 조종하지 않는 선수들의 자리와 침투
import { DT, K, L, OK, Wd, clamp, dir, hyp, oppGoalX, ownGoalX, uOf } from './core.js';
import { offLine } from './fouls.js';
import { gkAI } from './keeper.js';
import { assign, mayBite, stepUp } from './marking.js';
import { nearestOpp, wide } from './pass.js';
import { runs } from './runs.js';
import { backPass, cover, spread } from './support.js';
import { nearestOutfield } from './possession.js';
const KX = { DF: 0.62, MF: 0.7, FW: 0.66 },
  KZ = { DF: 0.42, MF: 0.36, FW: 0.3 };

const PUSH = { DF: 6 * K, MF: 10 * K, FW: 13 * K },
  PULL = { DF: 3 * K, MF: 6 * K, FW: 5 * K };

const LINE_UP = 0.85;

const MINX = { DF: 8 * K, MF: 14 * K, FW: 28 * K },
  MAXX = { DF: 70 * K, MF: 88 * K, FW: 99 * K };

export function computeAI(S) {
  const b = S.ball,
    P = S.players,
    own = b.owner >= 0 ? P[b.owner] : null;
  const poss = own ? own.team : b.fl ? b.fl.team : b.lastTeam;
  const lineT = own ? own.team : -1,
    line = own ? offLine(S, lineT) - 0.7 : 0; // runners wait for the pass on the offside line; forwards sometimes go a step too early
  const hold = (p) => {
    if (p.team !== lineT || p === own) return;
    const u = p.team === 0 ? p.tx : L - p.tx,
      li = line + (p.role === 'FW' || p.goT > 0 ? 7 * Math.max(0, Math.sin(S.tick / 47 + p.ph * 3) - 0.62) : 0);
    if (u > li) p.tx = p.team === 0 ? li : L - li;
  };
  let px = b.x + b.vx * 0.35,
    pz = b.z + b.vz * 0.35;
  if (b.fl && b.fl.air) {
    px = b.fl.tp.x;
    pz = b.fl.tp.z;
  }
  for (const t of [0, 1]) S.since[t] = poss === t ? 0 : Math.min(99, S.since[t] + DT);
  if (own && S.phase === 'play') runs(S, own);
  for (let t = 0; t < 2; t++) {
    const atk = poss === t,
      d0 = dir(t),
      man = atk ? null : assign(S, t, own),
      up = own && own.team !== t ? stepUp(S, t, own) : 0;
    const bxT = t === 0 ? b.x : L - b.x,
      bzT = t === 0 ? b.z : Wd - b.z;
    for (let i = 1; i < 11; i++) {
      const p = P[t * 11 + i],
        R = p.role;
      let tX = p.hu * L + (bxT - L / 2) * KX[R] + (atk ? PUSH[R] : -PULL[R]);
      if (R === 'FW' && t === lineT) tX = Math.max(tX, Math.min(line + 2.5, bxT + 20 * K)); // on the last defender's shoulder
      if (R === 'FW') {
        if (atk) tX = Math.max(tX, Math.min(bxT + (10 + 5 * Math.sin(S.tick / 70 + p.ph)) * K, 96 * K));
        tX = Math.min(tX, bxT + 28 * K);
      }
      if (R !== 'FW') tX += (S.tac[t].line - 1) * (R === 'DF' ? 5.5 : 4) * K * clamp((bxT - 24 * K) / (20 * K), 0, 1); // 수비 라인: 공이 우리 골대 가까이 오면 모두 똑같아진다
      if (R === 'DF' && !atk && bxT > 38 * K) tX += LINE_UP * Math.max(0, bxT - 20 * K - tX); // hold a line up the pitch while the ball is far away
      if (R === 'DF') tX += up;
      if (R === 'DF' && !atk) tX = Math.min(tX, Math.max(bxT - 6 * K, 9 * K));
      tX = clamp(tX, MINX[R], MAXX[R]);
      let tZ = p.hv * Wd + (bzT - Wd / 2) * KZ[R] + 1.8 * K * Math.sin(S.tick / 95 + p.ph * 2);
      let wx = t === 0 ? tX : L - tX,
        wz = t === 0 ? tZ : Wd - tZ;
      if (!atk) {
        // lean toward the nearest attacker, staying goal side
        const bo = man[p.id];
        const tight = (t === 0 ? wx : L - wx) < [34, 24, 24][S.tac[t].line] * K ? 0.75 : 0.4; // near our own goal attackers are marked closely
        if (bo) {
          wx += (bo.x - d0 * 2 - wx) * tight;
          wz += (bo.z - wz) * tight;
        }
      }
      p.tx = clamp(wx, 1, L - 1);
      p.tz = clamp(wz, 1.5, Wd - 1.5);
      p.run = hyp(p.tx - p.x, p.tz - p.z) > 10;
      if (p.goT > 0) {
        // sent on a run: straight at the space behind the defence
        if (!atk) p.goT = p.dkT = 0;
        else if (p.dkT > 0) {
          p.tx = p.x - d0 * 8 * K;
          p.tz = p.z;
          p.run = false;
        } else {
          p.tx = clamp(p.x + d0 * 16 * K, 4, L - 4);
          p.tz = clamp(p.rz ? p.rz : p.z + (Wd / 2 - p.z) * 0.12, 3, Wd - 3);
          p.run = true;
        }
      } else p.rz = null;
      if (p.ovT > 0) {
        if (!atk) p.ovT = 0;
        else {
          p.tx = clamp(b.x + d0 * 13 * K, 4, L - 4);
          p.tz = p.z < Wd / 2 ? 4 * K : Wd - 4 * K;
          p.run = true;
        }
      }
    }
    // the back line moves as one: level with each other, a little deeper when nobody is on the ball, closing up when one of them steps out
    if (!atk && own && own.role !== 'GK' && bxT > 27 * K) {
      const D = [];
      for (let i = 1; i < 11; i++) {
        const p = P[t * 11 + i];
        if (p.role === 'DF' && p.st === OK && p.id !== S.ctrl[t]) D.push(p);
      }
      if (D.length > 2) {
        const us = D.map((p) => uOf(t, p.tx)).sort((a, c) => a - c),
          li = us[us.length >> 1] - (nearestOpp(S, own).d > 6 * K ? 2.5 * K : 0);
        for (const p of D) {
          const u = uOf(t, p.tx),
            v = u + (li - u) * 0.6;
          p.tx = t === 0 ? v : L - v;
          p.tz += (own.z - p.tz) * 0.08;
        }
      }
    }
    // someone always goes to the ball / presses the carrier
    if (!own || own.team !== t) {
      let cid = -1;
      if (b.fl && b.fl.team === t && b.fl.to >= 0) cid = -1;
      else cid = nearestOutfield(S, t, own ? own.x : px, own ? own.z : pz, S.ctrl[t]);
      if (cid >= 0) {
        const p = P[cid];
        if (own) {
          const T = S.tac[t].press,
            hunt = S.since[t] < [0, 1.2, 3.5][T] || (T === 2 && uOf(t, own.x) > 62 * K); // 막 뺏겼거나, 높은 압박일 때 상대 진영이면 바로 달려든다
          // Without the press button the nearest team-mate only holds him up, a few steps goal side. With it two of them go in.
          const gx = ownGoalX(t),
            vx = gx - own.x,
            vz = Wd / 2 - own.z,
            n = hyp(vx, vz) || 1,
            prs = S.inp[t].prs || n < [19, 24, 40][T] * K || hunt;
          const bite = mayBite(S, t, own, p);
          const gap = prs && bite ? 0.6 : bite ? [4, 2.6, 1.8][T] : [7, 5, 3.5][T];
          const lead = prs ? 0.25 : 0.1;
          p.tx = own.x + own.vx * lead + (vx / n) * gap;
          p.tz = own.z + own.vz * lead + (vz / n) * gap;
          p.run = hyp(p.tx - p.x, p.tz - p.z) > (prs ? 0.5 : 2.5);
          if (S.inp[t].prs || (T === 2 && hunt)) {
            let c2 = -1,
              bd = 1e9;
            for (let i = 1; i < 11; i++) {
              const q = P[t * 11 + i];
              if (q === p || q.id === S.ctrl[t] || q.st !== OK) continue;
              const d = hyp(q.x - own.x, q.z - own.z);
              if (d < bd) {
                bd = d;
                c2 = q.id;
              }
            }
            if (c2 >= 0) {
              const q = P[c2];
              q.tx = own.x + own.vx * 0.35;
              q.tz = own.z + own.vz * 0.35;
              q.run = true;
            }
          }
        } else {
          p.tx = px;
          p.tz = pz;
          p.run = true;
        }
      }
    }
    // support the carrier: one option ahead, one square
    if (own && own.team === t) {
      const near = [];
      for (let i = 1; i < 11; i++) {
        const p = P[t * 11 + i];
        if (p !== own && p.st === OK && p.goT <= 0) near.push(p);
      }
      near.sort((a, c) => hyp(a.x - own.x, a.z - own.z) - hyp(c.x - own.x, c.z - own.z));
      if (near[0]) {
        const s = near[0].z >= own.z ? 1 : -1;
        near[0].tx = clamp(own.x + d0 * 10 * K, 3, L - 3);
        near[0].tz = clamp(own.z + s * 8 * K, 3, Wd - 3);
      }
      if (near[1]) {
        const s = near[1].z >= own.z ? 1 : -1;
        near[1].tx = clamp(own.x - d0 * 2 * K, 3, L - 3);
        near[1].tz = clamp(own.z + s * 11 * K, 3, Wd - 3);
      }
    }
    if (own && own.team === t) backPass(S, own, d0);
    if (own && own.team !== t) cover(S, t, own);
    // someone out wide near their goal: fill the box (near post, far post, penalty spot)
    if (own && own.team === t && own.role !== 'GK' && wide(own)) {
      const gx = oppGoalX(t),
        s = Math.sign(own.z - Wd / 2) || 1,
        spots = [
          [6, 4],
          [6.5, -5],
          [12, 0],
          [15, 7],
        ],
        used = new Set([own.id]);
      for (const [dx, dz] of spots) {
        const x = gx - d0 * dx * K,
          z = Wd / 2 + s * dz * K;
        let bi = -1,
          bd = 1e9;
        for (let i = 1; i < 11; i++) {
          const q = P[t * 11 + i];
          if (used.has(q.id) || q.st !== OK || q.role === 'DF') continue;
          const d = hyp(q.x - x, q.z - z);
          if (d < bd) {
            bd = d;
            bi = q.id;
          }
        }
        if (bi >= 0) {
          const q = P[bi];
          used.add(bi);
          q.tx = x;
          q.tz = z;
          q.run = hyp(q.x - x, q.z - z) > 3;
        }
      }
    }
    if (t === lineT && !wide(own)) spread(S, t, own);
    if (t === lineT) for (let i = 1; i < 11; i++) hold(P[t * 11 + i]);
    // the receiver goes to meet the pass
    if (b.fl && b.fl.team === t && b.fl.to >= 0 && b.owner < 0) {
      const p = P[b.fl.to];
      if (b.fl.air || b.fl.k === 'through') {
        const far = hyp(b.x - p.x, b.z - p.z) > 8 || b.fl.air;
        p.tx = far ? b.fl.tp.x : b.x;
        p.tz = far ? b.fl.tp.z : b.z;
      } else {
        const s = hyp(b.vx, b.vz);
        if (s < 3) {
          p.tx = b.x;
          p.tz = b.z;
        } else {
          const k = Math.max(0, ((p.x - b.x) * b.vx + (p.z - b.z) * b.vz) / (s * s));
          p.tx = b.x + b.vx * k;
          p.tz = b.z + b.vz * k;
        }
      }
      p.run = true;
    }
    gkAI(S, P[t * 11]);
  }
  if (S.ck) {
    // a corner is in the air: the runs and their markers
    const c = S.ck;
    c.T -= DT;
    if (c.T <= 0 || b.owner >= 0 || !b.fl || b.fl.k !== 'cross') S.ck = null;
    else {
      for (const q of c.runs) {
        const p = P[q.id];
        if (b.fl.to === q.id) continue;
        p.tx = q.x;
        p.tz = q.z;
        p.run = true;
      }
      for (const m in c.mark) {
        const p = P[m],
          q = P[c.mark[m]];
        p.tx = q.x + q.vx * 0.2 + dir(c.team) * 1.3;
        p.tz = q.z + q.vz * 0.2;
        p.run = true;
      }
    }
  }
}
