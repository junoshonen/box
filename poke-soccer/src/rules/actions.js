// 누른 키를 동작으로 바꾸기, 개인기와 페이크
import { oneTwo } from './runs.js';
import { has1 } from './charges.js';
import { DOWN, HOLD, K, L, OK, SLIDE, Wd, clamp, dir, hyp, ownGoalX } from './core.js';
import { release } from './keeper.js';
import { doPass, kickTo, pickTarget } from './pass.js';
import { settling } from './meet.js';
import { doShot } from './shot.js';
import { fake, skill } from './skills.js';
import { LUNGE, standTackle } from './tackle.js';
// Attack: B1 pass (u lofted, l driven, r driven and low in the air, d pass and go) · B2 through (u lobbed, d send a run)
//         B3 shoot (u chip, r power, d finesse, l fake; a clearance from our own half) · S skill (u d l r = where to)
// Defence: D1 switch · D3 slide · S tackle (l hard) · the press button is held, so it is part of the input state (prs)
export const ATK = new Set(['B1', 'B1u', 'B1l', 'B1r', 'B1d', 'B2', 'B2u', 'B3', 'B3u', 'B3r', 'B3d', 'BC']);

// seconds between letting go of the button and the ball leaving the foot
const WINDUP = {
  B1: 0.07,
  B1l: 0.08,
  B1d: 0.07,
  B2: 0.07,
  B1u: 0.1,
  B1r: 0.1,
  B2u: 0.1,
  B3: 0.13,
  B3u: 0.11,
  B3d: 0.15,
  B3r: 0.5,
  BC: 0.1,
};

const windup = (p, act) => (act === 'B3r' && has1(p, 'pw') ? 0.09 : WINDUP[act]); // a power shot takes a big swing, unless it is charged with an element

export function handleAct(S, t, raw) {
  const cut = raw.indexOf(':');
  let act = cut < 0 ? raw : raw.slice(0, cut);
  let pw = 0; // the gauge, 0..1 ("B3:72"); a plain tap is 0
  if (cut >= 0) {
    const v = Number(raw.slice(cut + 1));
    if (Number.isFinite(v)) pw = clamp(v / 100, 0, 1);
  }
  const p = S.players[S.ctrl[t]],
    b = S.ball,
    inp = S.inp[t],
    has = b.owner === p.id;
  if (has && p.st === HOLD) {
    // he winds up first: rolls it, throws it, or drops it on his foot
    if (!ATK.has(act) || p.rl || p.upT > 0 || p.stT > 7.75) return;
    if (act[1] === '2') release(S, p, act, pw, inp);
    else {
      const long = act[1] === '3' || act === 'B1u' || act === 'B1r' || act === 'BC',
        c = long ? 'dk' : pw > 0.45 ? 'th' : 'ro',
        T = { dk: 0.75, th: 0.6, ro: 0.5 }[c];
      p.rl = { act, pw, mx: inp.mx, mz: inp.mz, c, t: T, T };
    }
    return;
  }
  if (ATK.has(act)) {
    if (act === 'BC' && !has && !(b.owner < 0 && (b.y > 0.8 || (b.fl && b.fl.air)))) return; // off the ball it only clears what is in the air
    if (act[1] === '3' && S.eat[t] > 0) {
      S.eat[t] = 0;
      return;
    } // this press has already been hit first time
    if (has && settling(S, p))
      S.buf[t] = { act: raw, ttl: 0.9, mx: inp.mx, mz: inp.mz }; // 공이 발밑에 떨어지면 바로 찬다
    else if (has && p.st === OK) {
      if (act[1] === '3' && (t === 0 ? p.x : L - p.x) < L / 2) act = 'BC'; // from our own half the shot button clears it
      if (!p.wk) {
        p.wk = { act, pw, mx: inp.mx, mz: inp.mz, t: windup(p, act) };
        p.kT = Math.max(p.kT, windup(p, act));
      }
    } else if (b.owner < 0 || S.players[b.owner].team === t)
      S.buf[t] = { act: raw, ttl: b.fl && b.fl.team === t && b.fl.to >= 0 ? 2.6 : 0.9, mx: inp.mx, mz: inp.mz }; // the ball is on its way: played first time when it arrives
    return;
  }
  if (act === 'B2d') {
    // send someone on a run
    if (b.owner < 0 || S.players[b.owner].team !== t) return;
    let ax = inp.mx,
      az = inp.mz;
    const m = hyp(ax, az);
    if (m > 0.25) {
      ax /= m;
      az /= m;
    } else {
      ax = dir(t);
      az = 0;
    }
    const r = pickTarget(S, S.players[b.owner], 'lob', ax, az, 0.2);
    if (r) {
      r.goT = 2.4;
      S.ev.push(['r', r.id]);
    }
    return;
  }
  if (p.st !== OK) return;
  if (has) {
    if (act === 'B3l') {
      if (p.cdS <= 0) fake(S, p);
    } else if (act[0] === 'S' && p.cdS <= 0) {
      const d = { Su: [0, 1], Sd: [0, -1], Sl: [-1, 0], Sr: [1, 0] }[act],
        s = (t === 0) === !S.side ? 1 : -1; // swipes are directions on the player's own screen
      skill(S, p, d ? d[0] * s : inp.mx, d ? d[1] * s : inp.mz);
    }
    return;
  }
  // without the ball: defend
  const own = b.owner >= 0 ? S.players[b.owner] : null;
  if (act === 'D1') {
    // switch player: the best placed one, and never the same again right away
    let best = -1,
      bs = 1e9;
    const gx = ownGoalX(t),
      lx = b.x + b.vx * 0.4,
      lz = b.z + b.vz * 0.4;
    for (let i = 1; i < 11; i++) {
      const q = S.players[t * 11 + i];
      if (q.id === p.id || q.st === DOWN) continue;
      const s = hyp(q.x - lx, q.z - lz) + (Math.abs(q.x - gx) > Math.abs(lx - gx) + 2 ? 7 : 0); // goal side of the ball is better
      if (s < bs) {
        bs = s;
        best = q.id;
      }
    }
    if (best >= 0) S.ctrl[t] = best;
  } else if (act === 'S' || act === 'Sl') {
    // standing tackle with a lunge; swiped left: a hard one, further but slower to recover from
    if (p.cdT > 0 || !own || own.team === t) return;
    const hard = act === 'Sl',
      reach = (hard ? LUNGE + 1.2 : LUNGE) + (has1(p, 'an') ? 1 : 0);
    if (own && own.team !== t && hyp(own.x - p.x, own.z - p.z) < reach) {
      if (own.imT > 0)
        p.tkQ = 0.5; // he has only just got the ball: go in the moment he can be challenged
      else standTackle(S, p, own, hard ? 'hard' : 'lunge');
    } else {
      p.st = DOWN;
      p.stT = hard ? 0.5 : 0.28;
      p.cdT = 0.5;
    }
  } else if (act === 'D3') {
    // sliding tackle
    if (p.cdT > 0) return;
    let fx = p.fx,
      fz = p.fz;
    if (own && own.team !== t && hyp(own.x - p.x, own.z - p.z) < 6) {
      const dx = b.x + b.vx * 0.15 - p.x,
        dz = b.z + b.vz * 0.15 - p.z,
        d = hyp(dx, dz) || 1;
      fx = dx / d;
      fz = dz / d;
    } else if (hyp(inp.mx, inp.mz) > 0.3) {
      const m = hyp(inp.mx, inp.mz);
      fx = inp.mx / m;
      fz = inp.mz / m;
    }
    p.st = SLIDE;
    p.stT = 0.45;
    p.slHit = false;
    p.cdT = 1.3;
    p.vx = fx * 16;
    p.vz = fz * 16;
    p.fx = fx;
    p.fz = fz;
  }
}

// the ball leaves the foot
export function strike(S, p, w) {
  const at = w;
  switch (w.act) {
    case 'B1':
      doPass(S, p, 'pass', at, w.pw);
      oneTwo(S, p);
      break;
    case 'B1l':
      doPass(S, p, 'pass', at, w.pw, 1);
      oneTwo(S, p);
      break;
    case 'B1d':
      doPass(S, p, 'pass', at, w.pw, 0, 'go');
      p.goT = 2.4;
      if (has1(p, 'go')) p.goB = 1.8;
      break;
    case 'B1u':
      doPass(S, p, 'cross', at, w.pw);
      break;
    case 'B1r':
      doPass(S, p, 'cross', at, w.pw, 2);
      break;
    case 'B2':
      doPass(S, p, 'through', at, w.pw);
      break;
    case 'B2u':
      doPass(S, p, 'lob', at, w.pw);
      break;
    case 'B3':
      doShot(S, p, 'shoot', at, w.pw);
      break;
    case 'B3u':
      doShot(S, p, 'chip', at, w.pw);
      break;
    case 'B3d':
      doShot(S, p, 'finesse', at, w.pw);
      break;
    case 'B3r':
      doShot(S, p, 'power', at, w.pw);
      break;
    case 'BC': {
      // clear it: long and high, toward the furthest team-mate that way if there is one
      let ax = at.mx,
        az = at.mz;
      const m = hyp(ax, az),
        d0 = dir(p.team);
      if (m > 0.25 && ax * d0 > -0.2 * m) {
        ax /= m;
        az /= m;
      } else {
        ax = d0;
        az = 0;
      }
      const r = pickTarget(S, p, 'lob', ax, az, 0.6 + 0.4 * w.pw),
        far = (38 + 24 * w.pw) * K;
      if (r && hyp(r.x - p.x, r.z - p.z) > 24 * K) kickTo(S, p, { x: clamp(r.x + d0 * 3, 4, L - 4), z: r.z }, 'clear', r.id);
      else kickTo(S, p, { x: clamp(p.x + ax * far, 4, L - 4), z: clamp(p.z + az * far, 4, Wd - 4) }, 'clear', -1);
      break;
    }
  }
}
