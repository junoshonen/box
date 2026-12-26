// A simple stand-in player. Used for testing (and for trying the game alone with ?bot=1).
import { L, Wd, K } from './sim.js?v=15';

const hyp = Math.hypot;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function makeBot(seed = 7) { return { r: seed >>> 0, cool: 30 }; }
function rand(m) { m.r = (Math.imul(m.r, 1664525) + 1013904223) >>> 0; return m.r / 4294967296; }

export function botInput(S, t, m) {
  const P = S.players, b = S.ball, me = P[S.ctrl[t]], inp = S.inp[t];
  const d0 = t === 0 ? 1 : -1, gx = t === 0 ? L : 0;
  const own = b.owner >= 0 ? P[b.owner] : null;
  let mx = 0, mz = 0, spr = false, prs = false, act = null;
  if (S.phase === 'kickoff') { if (S.kick === t && S.phaseT < -0.5) inp.acts.push('B1'); return; }
  if (S.phase === 'goal') { inp.acts.push('K'); return; }               // no need to watch it again
  if (S.phase === 'foul') { m.dv = (rand(m) * 3 | 0) - 1; m.wait = 50 + rand(m) * 70; return; }
  if (S.phase === 'fk' || S.phase === 'pk') {
    const s = S.set; inp.mx = 0; inp.mz = m.dv || 0; inp.spr = inp.prs = false;
    if (s.team !== t || --m.wait > 0 || s.run >= 0) return;
    const r = rand(m);
    if (s.type === 'pk') inp.acts.push(r < 0.7 ? 'B3:30' : r < 0.85 ? 'B3d:20' : 'B3r:20');
    else if (s.shot && s.d < 30 * K && r < 0.75) { inp.mz = r < 0.37 ? 1 : -1; inp.acts.push(r < 0.5 ? 'B3d:30' : 'B3:35'); }
    else { inp.mx = d0; inp.mz = (rand(m) - 0.5) * 1.2; inp.acts.push(s.d < 48 * K ? 'B1u:10' : 'B1'); }
    return;
  }
  m.cool--;
  if (b.fl && b.fl.air && b.fl.to === me.id && b.fl.team === t && m.cool <= 0 && hyp(gx - b.fl.tp.x, Wd / 2 - b.fl.tp.z) < 20 * K) { inp.acts.push('B3:15'); m.cool = 40; }      // hit it first time
  if (own && own.id === me.id) {
    const dxg = Math.abs(gx - me.x) / K, dz = (Wd / 2 - me.z) / K, dg = hyp(dxg, dz);   // distances as on a real pitch
    let nd = 1e9, no = null;
    for (let i = 0; i < 11; i++) { const o = P[(1 - t) * 11 + i]; const d = hyp(o.x - me.x, o.z - me.z); if (d < nd) { nd = d; no = o; } }
    let vx = (gx - d0 * 7 * K) - me.x, vz = (Wd / 2 + clamp(me.z - Wd / 2, -9 * K, 9 * K)) - me.z, n = hyp(vx, vz) || 1;
    vx /= n; vz /= n;
    if (no && nd < 5) { vx += (me.x - no.x) / nd * 0.8; vz += (me.z - no.z) / nd * 0.8; n = hyp(vx, vz) || 1; vx /= n; vz /= n; }
    mx = vx; mz = vz; spr = nd > 5;
    if (m.cool <= 0) {
      const r = rand(m), gk = P[(1 - t) * 11], gkOut = Math.abs(gk.x - (t === 0 ? L : 0)) / K;
      if (dg < 23 && Math.abs(dz) < 12 + dxg * 0.5 && (nd < 3.2 || dg < 13 || r < 0.03)) {
        act = dg > 19 ? 'B3r' : gkOut > 4.5 ? 'B3u' : (Math.abs(dz) > 5 && dg > 9) ? 'B3d' : 'B3';
        mz = dz > 0 ? (r < 0.5 ? 1 : -1) : (r < 0.5 ? -1 : 1); m.cool = 25;
      } else if (dxg < 17 && Math.abs(dz) > 15) { act = 'B1u'; mx = d0 * 0.3; mz = Math.sign(dz); m.cool = 30; }
      else if (nd < 2.7) {
        if (r < 0.3 && me.cdS <= 0) act = 'S';
        else if (r < 0.42 && me.cdS <= 0) act = 'B3l';
        else { act = r < 0.7 ? 'B1' : r < 0.8 ? 'B1l' : (r < 0.93 ? 'B2' : 'B2u'); mx = d0; mz = (rand(m) - 0.5) * 1.6; }
        m.cool = 16;
      } else if (r < 0.014) { act = r < 0.009 ? 'B1' : 'B2'; mx = d0; mz = (rand(m) - 0.5) * 1.4; m.cool = 22; }
    }
  } else if (own && own.team !== t) {
    const ogx = t === 0 ? 0 : L;
    let px = own.x + (ogx - own.x) * 0.04, pz = own.z + (Wd / 2 - own.z) * 0.04;
    const dx = px - me.x, dz = pz - me.z, d = hyp(dx, dz) || 1;
    mx = dx / d; mz = dz / d; spr = d > 3.5;
    prs = Math.abs(own.x - ogx) < 55 * K;
    const dOwn = hyp(own.x - me.x, own.z - me.z);
    if (m.cool <= 0 && me.cdT <= 0 && dOwn < 2.3) { act = rand(m) < 0.18 ? 'D3' : 'S'; m.cool = 28; }
    else if (m.cool <= 0 && dOwn > 14 * K && rand(m) < 0.05) { act = 'D1'; m.cool = 40; }
  }
  inp.mx = mx; inp.mz = mz; inp.spr = spr; inp.prs = prs;
  if (act) inp.acts.push(act);
}
