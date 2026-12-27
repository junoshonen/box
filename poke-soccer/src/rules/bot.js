// 컴퓨터 상대. 사람과 같은 키를 누른다
import { anyPen } from './penalty.js';
import { K, L, Wd } from './core.js';

const hyp = Math.hypot;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function makeBot(seed = 7, level = 1) {
  return { r: seed >>> 0, cool: 30, level, lag: 0, mx: 0, mz: 0, spr: false };
}

function rand(m) {
  m.r = (Math.imul(m.r, 1664525) + 1013904223) >>> 0;
  return m.r / 4294967296;
}

export function botInput(S, t, m) {
  const P = S.players,
    b = S.ball,
    me = P[S.ctrl[t]],
    inp = S.inp[t];
  const d0 = t === 0 ? 1 : -1,
    gx = t === 0 ? L : 0;
  const own = b.owner >= 0 ? P[b.owner] : null;
  let mx = 0,
    mz = 0,
    spr = false,
    prs = false,
    act = null;
  if (S.phase === 'kickoff') {
    if (S.kick === t && S.phaseT < -0.5) inp.acts.push('B1');
    return;
  }
  if (S.phase === 'goal' || S.phase === 'half') {
    inp.acts.push('K');
    return;
  } // no need to watch it again
  if (S.phase === 'foul') {
    m.dv = ((rand(m) * 3) | 0) - 1;
    m.wait = (S.set && S.set.type === 'ti' ? 15 : 50) + rand(m) * 70;
    return;
  }
  if (S.phase === 'fk' || S.phase === 'pk') {
    const s = S.set;
    inp.mx = 0;
    inp.mz = m.dv || 0;
    inp.spr = inp.prs = false;
    if (s.team !== t || --m.wait > 0 || s.run >= 0) return;
    const r = rand(m);
    if (s.type === 'ck') {
      inp.mz = [-1, 0, 1][(r * 3) | 0];
      inp.acts.push(rand(m) < 0.12 ? 'B1' : rand(m) < 0.25 ? 'B3r:20' : 'B3:20');
    } else if (s.type === 'gk') {
      inp.mx = d0;
      inp.mz = (rand(m) - 0.5) * 1.6;
      inp.acts.push(r < 0.5 ? 'B1:20' : 'B3:20');
    } else if (s.type === 'ti') {
      inp.mx = inp.mz = 0;
      if (r < 0.4) inp.mx = d0;
      inp.acts.push('B1:' + ((rand(m) * 50) | 0));
    } else if (s.type === 'pk') inp.acts.push(anyPen(() => rand(m)));
    else if (s.shot && s.d < 30 * K && r < 0.75) {
      inp.mz = r < 0.37 ? 1 : -1;
      inp.acts.push(r < 0.5 ? 'B3d:30' : 'B3:35');
    } else {
      inp.mx = d0;
      inp.mz = (rand(m) - 0.5) * 1.2;
      inp.acts.push(s.d < 48 * K ? 'B1u:10' : 'B1');
    }
    return;
  }
  m.cool--;
  if (
    m.level > 0 &&
    b.fl &&
    b.fl.air &&
    b.fl.to === me.id &&
    b.fl.team === t &&
    m.cool <= 0 &&
    hyp(gx - b.fl.tp.x, Wd / 2 - b.fl.tp.z) < 20 * K
  ) {
    inp.acts.push('B3:15');
    m.cool = 40;
  } // hit it first time
  if (m.level === 2) {
    hard(S, t, m);
    return;
  }
  const easy = m.level === 0;
  if (own && own.id === me.id) {
    const dxg = Math.abs(gx - me.x) / K,
      dz = (Wd / 2 - me.z) / K,
      dg = hyp(dxg, dz); // distances as on a real pitch
    let nd = 1e9,
      no = null;
    for (let i = 0; i < 11; i++) {
      const o = P[(1 - t) * 11 + i];
      const d = hyp(o.x - me.x, o.z - me.z);
      if (d < nd) {
        nd = d;
        no = o;
      }
    }
    let vx = gx - d0 * 7 * K - me.x,
      vz = Wd / 2 + clamp(me.z - Wd / 2, -9 * K, 9 * K) - me.z,
      n = hyp(vx, vz) || 1;
    vx /= n;
    vz /= n;
    if (no && nd < 5) {
      vx += ((me.x - no.x) / nd) * 0.8;
      vz += ((me.z - no.z) / nd) * 0.8;
      n = hyp(vx, vz) || 1;
      vx /= n;
      vz /= n;
    }
    mx = vx;
    mz = vz;
    spr = nd > 5;
    if (m.cool <= 0) {
      const r = rand(m),
        gk = P[(1 - t) * 11],
        gkOut = Math.abs(gk.x - (t === 0 ? L : 0)) / K;
      if (dg < 23 && Math.abs(dz) < 12 + dxg * 0.5 && (nd < 3.2 || dg < 13 || r < 0.03)) {
        act = dg > 19 ? 'B3r' : gkOut > 4.5 ? 'B3u' : Math.abs(dz) > 5 && dg > 9 ? 'B3d' : 'B3';
        mz = dz > 0 ? (r < 0.5 ? 1 : -1) : r < 0.5 ? -1 : 1;
        m.cool = 25;
      } else if (dxg < 17 && Math.abs(dz) > 15) {
        act = 'B1u';
        mx = d0 * 0.3;
        mz = Math.sign(dz);
        m.cool = 30;
      } else if (nd < 2.7) {
        if (r < 0.3 && me.cdS <= 0) act = 'S';
        else if (r < 0.42 && me.cdS <= 0) act = 'B3l';
        else {
          act = r < 0.7 ? 'B1' : r < 0.8 ? 'B1l' : r < 0.93 ? 'B2' : 'B2u';
          mx = d0;
          mz = (rand(m) - 0.5) * 1.6;
        }
        m.cool = 16;
      } else if (r < 0.014) {
        act = r < 0.009 ? 'B1' : 'B2';
        mx = d0;
        mz = (rand(m) - 0.5) * 1.4;
        m.cool = 22;
      }
    }
  } else if (own && own.team !== t) {
    const ogx = t === 0 ? 0 : L;
    let px = own.x + (ogx - own.x) * 0.04,
      pz = own.z + (Wd / 2 - own.z) * 0.04;
    const dx = px - me.x,
      dz = pz - me.z,
      d = hyp(dx, dz) || 1;
    mx = dx / d;
    mz = dz / d;
    spr = d > 3.5;
    prs = Math.abs(own.x - ogx) < 55 * K;
    const dOwn = hyp(own.x - me.x, own.z - me.z);
    if (m.cool <= 0 && me.cdT <= 0 && dOwn < 2.3) {
      act = rand(m) < 0.18 ? 'D3' : 'S';
      m.cool = 28;
    } else if (m.cool <= 0 && dOwn > 14 * K && rand(m) < 0.05) {
      act = 'D1';
      m.cool = 40;
    }
  }
  if (easy) {
    // a beginner: decides three times a second, seldom sprints, leaves the tackling to chance
    prs = false;
    if (act === 'S' || act === 'D3') act = own && own.team !== t && rand(m) < 0.25 ? act : null;
    if (act && act[1] === '3' && act !== 'D3') {
      act = act === 'B3l' ? null : 'B3';
      if (rand(m) < 0.4) act = null;
    }
    if (act) m.cool = Math.max(m.cool, 45);
    if (--m.lag <= 0 || act) {
      m.lag = 20;
      const e = (rand(m) - 0.5) * 0.9,
        c = Math.cos(e),
        k = Math.sin(e);
      m.mx = mx * c - mz * k;
      m.mz = mx * k + mz * c;
      m.spr = spr && rand(m) < 0.35;
    }
    mx = m.mx;
    mz = m.mz;
    spr = m.spr;
    if (own && own.team !== t) {
      mx *= 0.75;
      mz *= 0.75;
    }
  }
  inp.mx = mx;
  inp.mz = mz;
  inp.spr = spr;
  inp.prs = prs;
  if (act) inp.acts.push(act);
}
const BASE = [
  [5, 0.68],
  [9, 0.55],
  [12, 0.45],
  [16, 0.32],
  [20, 0.22],
  [25, 0.13],
  [30, 0.07],
  [40, 0.02],
];

const goalAt = (d) => {
  for (let i = 0; i < BASE.length; i++)
    if (d <= BASE[i][0]) {
      if (!i) return BASE[0][1];
      const [a, p] = BASE[i - 1],
        [c, q] = BASE[i];
      return p + ((q - p) * (d - a)) / (c - a);
    }
  return 0.01;
};

function hard(S, t, m) {
  const P = S.players,
    b = S.ball,
    me = P[S.ctrl[t]],
    inp = S.inp[t],
    d0 = t === 0 ? 1 : -1,
    gx = t === 0 ? L : 0,
    cz = Wd / 2;
  const own = b.owner >= 0 ? P[b.owner] : null,
    foes = P.slice((1 - t) * 11, (1 - t) * 11 + 11).filter((o) => o.st !== 5),
    gk = foes[0];
  inp.prs = false;
  inp.spr = false;
  inp.mx = inp.mz = 0;
  if (own && own.id === me.id) {
    if (me.wk || me.st !== 0) {
      inp.mx = m.mx;
      inp.mz = m.mz;
      return;
    }
    const near = (x, z) => {
      let d = 1e9;
      for (const o of foes) if (o.role !== 'GK') d = Math.min(d, hyp(o.x + o.vx * 0.25 - x, o.z + o.vz * 0.25 - z));
      return d;
    };
    const dxg = Math.abs(gx - me.x) / K,
      dzg = Math.abs(cz - me.z) / K,
      dg = hyp(dxg, dzg),
      nd = near(me.x, me.z),
      u = (x) => (t === 0 ? x : L - x);
    const worth = (x, z) => {
      const a = Math.abs(gx - x) / K,
        c = Math.abs(cz - z) / K;
      return goalAt(hyp(a, c)) * Math.max(0.3, Math.cos(Math.atan2(c, Math.max(a, 0.5))));
    };
    if (m.cool <= 0) {
      m.cool = 7;
      // shoot?
      const body = foes.some((o) => {
        if (o.role === 'GK') return false;
        const ax = gx - me.x,
          az = cz - me.z,
          n = hyp(ax, az),
          ox = o.x - me.x,
          oz = o.z - me.z,
          al = (ox * ax + oz * az) / n;
        return al > 0.4 && al < 8 && Math.abs(ox * az - oz * ax) / n < 1.1;
      });
      const shot = worth(me.x, me.z) * (body ? 0.55 : 1) * (nd < 1.8 ? 0.8 : 1),
        bar = dg < 12 ? 0.22 : dg < 20 ? 0.2 : 0.17;
      if (shot > bar || (dg < 24 && shot > 0.1 && nd < 3 && rand(m) < 0.25)) {
        const has = (c) => me.sks.some((k) => k.c === c),
          open = Math.abs(gk.z - cz) > 0.4 ? -Math.sign(gk.z - cz) : rand(m) < 0.5 ? 1 : -1,
          out = Math.abs(gk.x - gx) / K;
        const k = has('pw')
          ? 'B3r'
          : has('fi')
            ? 'B3d'
            : has('ch') && out > 2
              ? 'B3u'
              : has('ld')
                ? 'B3'
                : out > 4.5
                  ? 'B3u'
                  : dg > 21
                    ? 'B3r'
                    : dzg > 5 && dg > 9
                      ? 'B3d'
                      : 'B3';
        inp.mx = m.mx = 0;
        inp.mz = m.mz = open;
        inp.acts.push(k + ':' + ((35 + rand(m) * 35) | 0));
        m.cool = 24;
        return;
      }
      // out wide near the line: cross when somebody is in there
      const box = P.filter((p) => p.team === t && p !== me && Math.abs(gx - p.x) < 16 * K && Math.abs(p.z - cz) < 13 * K).length;
      if (dxg < 18 && dzg > 14 && box > 0) {
        inp.mx = m.mx = d0 * 0.4;
        inp.mz = m.mz = 0;
        inp.acts.push(rand(m) < 0.65 ? 'B1u:10' : 'B1l:10');
        m.cool = 24;
        return;
      }
      // the best pass
      let line = -1,
        last = -1;
      for (const o of foes) {
        const q = u(o.x);
        if (q > last) {
          line = last;
          last = q;
        } else if (q > line) line = q;
      }
      line = Math.max(line, u(me.x), L / 2);
      const here = worth(me.x, me.z) + (0.35 * u(me.x)) / L;
      const behind = clamp((L - line) / K - 36, 0, 22) / 22; // 상대 수비가 올라와 있으면 뒷공간을 노린다
      // 이 선수가 받으면 그다음에 누구에게 이어 줄 수 있나: 지금보다 얼마나 좋아지는지
      const gain = (p) => worth(p.x, p.z) + (0.35 * u(p.x)) / L,
        cut = (p, q, d) =>
          foes.some((o) => {
            const ox = o.x - p.x,
              oz = o.z - p.z,
              al = (ox * (q.x - p.x) + oz * (q.z - p.z)) / d;
            return al > 1 && al < d && Math.abs(ox * (q.z - p.z) - oz * (q.x - p.x)) / d < 2;
          }),
        // 한 번 거쳐서만 갈 수 있는 더 좋은 자리가 있을 때 그만큼 더 쳐준다
        next = (p, direct) => {
          let top = 0;
          for (let i = 1; i < 11; i++) {
            const q = P[t * 11 + i],
              d = hyp(q.x - p.x, q.z - p.z);
            if (q === p || q.st !== 0 || u(q.x) > line + 0.3 || d < 6 || d > 34 * K) continue;
            const v = gain(q) - Math.max(gain(p), direct);
            if (v > top && !cut(p, q, d)) top = v;
          }
          return top;
        };
      let direct = here;
      for (let i = 1; i < 11; i++) {
        const q = P[t * 11 + i],
          d = hyp(q.x - me.x, q.z - me.z);
        if (q !== me && d > 6 && d < 38 * K && gain(q) > direct && !cut(me, q, d)) direct = gain(q);
      }
      let best = null,
        bs = 0;
      for (let i = 1; i < 11; i++) {
        const p = P[t * 11 + i];
        if (p === me || p.st !== 0 || u(p.x) > line + 0.3) continue;
        const dx = p.x - me.x,
          dz = p.z - me.z,
          d = hyp(dx, dz);
        if (d < 6 || d > 38 * K) continue;
        let lane = 9;
        for (const o of foes) {
          const ox = o.x - me.x,
            oz = o.z - me.z,
            al = (ox * dx + oz * dz) / d;
          if (al > 1 && al < d + 1) lane = Math.min(lane, Math.abs(ox * dz - oz * dx) / d - al * 0.03);
        }
        if (lane < 2.2) continue;
        const room = Math.min(near(p.x, p.z), 9),
          ahead = near(p.x + d0 * 9, p.z),
          deep = behind > 0 && ahead > 5 && u(p.x) > line - 11 * K && u(p.x) > u(me.x),
          s =
            0.45 * next(p, direct) +
            worth(p.x, p.z) +
            (0.35 * u(p.x)) / L +
            room * 0.012 +
            Math.min(lane, 5) * 0.012 +
            (deep ? 0.16 * behind : 0) -
            here;
        if (s > bs) {
          bs = s;
          best = { dx: dx / d, dz: dz / d, d, run: deep || (ahead > 7 && u(p.x) > L * 0.45) };
        }
      }
      const need = nd < 2.6 ? -1 : nd < 4.5 ? 0.09 : 0.16;
      if (best && bs > need && rand(m) < (nd < 3 ? 0.5 : 0.3)) {
        inp.mx = m.mx = best.dx;
        inp.mz = m.mz = best.dz;
        // 이대일: 주고 앞의 빈 곳으로 뛴다
        const wall = !best.run && best.d < 16 * K && nd < 6 && near(me.x + d0 * 10, me.z) > 5 && u(me.x) > L * 0.4;
        inp.acts.push((best.run ? 'B2' : wall ? 'B1d' : 'B1') + ':' + (best.d > 26 * K ? 40 : best.d > 18 * K ? 15 : 0));
        m.cool = 18;
        return;
      }
      if (nd < 2.9 && me.cdS <= 0 && rand(m) < 0.6) {
        inp.acts.push('S');
        inp.mx = m.mx;
        inp.mz = m.mz;
        m.cool = 10;
        return;
      }
    }
    // dribble where there is room, toward goal
    let bx = d0,
      bz = 0,
      bs = -1e9;
    const tx = gx - d0 * 8 * K - me.x,
      tz = cz + clamp(me.z - cz, -8 * K, 8 * K) - me.z,
      tn = hyp(tx, tz) || 1;
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8,
        x = Math.cos(a),
        z = Math.sin(a),
        e1 = near(me.x + x * 3, me.z + z * 3),
        e2 = near(me.x + x * 7, me.z + z * 7),
        px = me.x + x * 5,
        pz = me.z + z * 5;
      const s =
        ((x * tx + z * tz) / tn) * 1.25 -
        Math.max(0, 3.4 - e1) * 0.75 -
        Math.max(0, 4.5 - e2) * 0.22 +
        (x * m.mx + z * m.mz) * 0.18 -
        (pz < 1.5 || pz > Wd - 1.5 || px < 1 || px > L - 1 ? 3 : 0);
      if (s > bs) {
        bs = s;
        bx = x;
        bz = z;
      }
    }
    inp.mx = m.mx = bx;
    inp.mz = m.mz = bz;
    inp.spr = near(me.x + bx * 5, me.z + bz * 5) > 3.2;
    return;
  }
  if (own && own.team !== t) {
    const ogx = t === 0 ? 0 : L,
      d = hyp(own.x - me.x, own.z - me.z),
      goalSide = Math.abs(me.x - ogx) < Math.abs(own.x - ogx) + 1;
    inp.prs = Math.abs(own.x - ogx) < 75 * K;
    if (d > 3.2 || !goalSide)
      inp.spr = true; // sprint without the stick runs him down by itself
    else {
      const dx = own.x + (ogx - own.x) * 0.02 - me.x,
        dz = own.z - me.z,
        n = hyp(dx, dz) || 1;
      inp.mx = dx / n;
      inp.mz = dz / n;
    }
    if (m.cool <= 0) {
      if (d < 3.0 && me.cdT <= 0 && own.imT <= 0 && own.st !== 3) {
        const has = (c) => me.sks.some((k) => k.c === c),
          inB = Math.abs(own.x - ogx) < 17 * K && Math.abs(own.z - cz) < 21 * K;
        inp.acts.push(has('sl') && !inB ? 'D3' : has('br') && !inB ? 'Sl' : 'S');
        m.cool = 14 + rand(m) * 14;
      } else if (d > 9 * K || (!goalSide && d > 4 * K)) {
        inp.acts.push('D1');
        m.cool = 35;
      }
    }
    return;
  }
  if (!own) inp.spr = !(b.fl && b.fl.team === t); // win the loose ball, cut out the pass
}
