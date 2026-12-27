// One match being played: the stick and buttons become input for the rules (js/sim.js), alone against the computer or in step with
// another person. Online both sides calculate the same match and only the pressed buttons travel; when they differ the host's state counts.
import * as sim from './sim.js?v=38';
import { Lock, hash, pack, unpack } from './online.js?v=38';

const { L, Wd, K } = sim, PHASES = ['kickoff', 'play', 'goal', 'dead', 'end', 'half', 'foul', 'fk', 'pk'];
export const flipOf = (G) => { const S = G.S; return S.so ? S.side === 1 : (S.side === 1) !== (G.my === 1); };
const setNo = (S) => (S.set ? { pk: 3, ck: 4, ti: 5, gk: 6 }[S.set.type] || (S.set.shot ? 1 : 2) : 0);

// what the picture needs, k seconds after the last step
export function readState(G, k = 0) {
  const S = G.S, vs = G.vs, b = S.ball; if (S.phase !== 'play') k = 0;
  vs.bx = b.x + b.vx * k; vs.bz = b.z + b.vz * k; vs.by = b.vy !== 0 && b.y > 0 ? Math.max(0, b.y + b.vy * k) : b.y;
  vs.owner = b.owner; vs.ctrl = S.ctrl[G.my]; vs.opc = S.ctrl[1 - G.my]; vs.fx = b.owner < 0 && b.fl ? b.fl.fx : 0; vs.flip = flipOf(G);
  vs.meet = b.mt && b.mt.part === 'head' && b.mt.T - b.mt.t < 0.3 ? b.mt.id : -1;      // about to jump for a header
  for (let i = 0; i < 22; i++) { const p = S.players[i]; vs.px[i] = p.x + p.vx * k; vs.pz[i] = p.z + p.vz * k; vs.pf[i] = sim.flagsOf(S, p); }
  G.set = setNo(S); G.setTeam = S.set ? S.set.team : 0; G.time = S.time; G.phase = PHASES.indexOf(S.phase); G.score[0] = S.score[0]; G.score[1] = S.score[1]; G.half = S.half;
  G.cd = S.phase === 'kickoff' ? (S.phaseT <= 0 ? -1 - S.kick : S.count ? Math.ceil(S.phaseT) : 0) : 0;
}

// ------------------------------------------------------------------ set pieces that are aimed
// Free kicks and corners: R (or the button) turns the stick into a mark on the pitch, the cross button puts the ball there.
function aimSpot(G, r, dt) {
  const S = G.S, st = S.set, ok = S.phase === 'fk' && st && st.team === G.my && (st.type === 'ck' || st.type === 'fk') && st.run < 0, gx = G.my ? 0 : L, s = G.my ? 1 : -1; let kick = false;
  r.acts = r.acts.filter((a) => {
    if (a === 'R') { G.aim = ok && !G.aim && Math.abs(st.x - gx) < 80 * K ? { x: gx + s * 10 * K, z: Wd / 2 } : null; return false; }
    if (a === 'TA') { kick = true; return false; } return true;
  });
  if (!ok && !(st && st.run >= 0)) G.aim = null;
  const a = G.vs.top = G.aim; if (!a) return;
  const f = flipOf(G) ? -1 : 1, v = 24 * K * dt;
  if (ok) {
    a.x = Math.max(1, Math.min(L - 1, a.x + r.mx * f * v)); a.z = Math.max(1, Math.min(Wd - 1, a.z + r.mz * f * v)); if (s * (a.x - gx) > 45 * K) a.x = gx + s * 45 * K;
    a.r = sim.crossErr(S.players[st.taker], a.x, a.z); if (kick) r.acts.push('T' + Math.round(a.x * 10) + ':' + Math.round(a.z * 10));
  }
  r.mx = r.mz = 0; r.sh = r.chg = false;
}
// Penalties: the mark glides wherever it is steered, also past the posts; the gauge is how hard it is hit.
function aimPen(G, r, dt) {
  const S = G.S, st = S.set; if (!(S.phase === 'pk' && st && st.team === G.my)) { G.pen = null; r.acts = r.acts.filter((a) => !a.startsWith('PK')); return; }
  const a = G.pen || (G.pen = { z: 0, y: 1.5, vz: 0, vy: 0 }), k = 1 - Math.exp(-dt * 9), side = G.my ? 1 : -1;
  if (st.run < 0) { a.vz += (r.mx * side * 9 - a.vz) * k; a.vy += (r.mz * 6.3 - a.vy) * k; a.z = Math.max(-sim.PEN.z, Math.min(sim.PEN.z, a.z + a.vz * dt)); a.y = Math.max(sim.PEN.low, Math.min(sim.PEN.high, a.y + a.vy * dt)); }
  r.acts = r.acts.map((q) => (q.startsWith('PK:') ? sim.penCode(a.z, a.y, Number(q.slice(3)) / 100) : q)); r.mx = r.mz = 0;
}
export function aim(G, r, dt) { aimSpot(G, r, dt); aimPen(G, r, dt); }

// ------------------------------------------------------------------ steps
// r: what the pad says (already turned to the picture) · on(event) · sub(team, i, j): bring on a substitute
export function advance(G, dt, r, on, sub) {
  const f = flipOf(G) ? -1 : 1, q = G.lock; let S = G.S, n = 0;
  for (const a of r.acts) G.acts.push(a);
  if (!q) {
    G.acc += dt;
    while (G.acc >= sim.DT && n < 6) {
      G.acc -= sim.DT; n++;
      const a = S.inp[0]; a.acts.push(...G.acts); G.acts.length = 0;
      a.mx = r.mx * f; a.mz = r.mz * f; a.spr = r.spr; a.prs = r.prs; a.chg = r.chg; a.sh = r.sh; a.gk = r.gk; a.fo = r.fo; a.shd = r.shd;
      sim.botInput(S, 1, G.bot); sim.step(S); for (const e of S.ev) on(e); S.ev.length = 0;
    }
    if (n === 6) G.acc = 0;
  } else {
    const now = performance.now(), lim = dt > 0.12 ? 40 : 6; G.acc += dt * q.rate();
    while (G.acc >= sim.DT && n < lim) {
      if (!q.can()) { // the other one's buttons have not arrived yet
        G.acc = sim.DT * 0.98; if (!G.waitAt) G.waitAt = now; if (G.heard) q.late(now); break;
      }
      G.waitAt = 0; G.heard = true; G.acc -= sim.DT; n++;
      if (!q.thin(now)) { q.put(pack({ ...r, mx: r.mx * f, mz: r.mz * f, acts: G.acts })); G.acts.length = 0; }
      together(G, on, sub, true);
    }
    q.flush(); if (n === lim) G.acc = 0; S = G.S;
  }
  readState(G, G.acc);
}

function together(G, on, sub, live) {
  const q = G.lock, S = G.S, fr = q.frames();
  for (const t of [0, 1]) { const p = S.inp[t]; unpack(fr[t], p); p.acts = p.acts.filter((a) => { if (a[0] !== 'X') return true; const [i, j] = a.slice(1).split(':').map(Number); sub(t, i, j); return false; }); }
  sim.step(S); q.n++;
  for (const e of S.ev) if (live || e[0] === 'sb' || e[0] === 'tc' || e[0] === 'at') on(e); S.ev.length = 0;
  if (q.n % 60 === 0) { const h = hash(S); if (G.my === 0) q.l.send(['h', q.n, h]); else { q.hs.set(q.n, h); same(G, q.n); } if (q.hs.size > 30) q.hs.delete(q.hs.keys().next().value); }
}
function same(G, n) {
  const q = G.lock; if (!q.hs.has(n) || !q.oh.has(n)) return; const ok = q.hs.get(n) === q.oh.get(n); q.oh.delete(n);
  if (!ok && performance.now() - q.asked > 1500) { q.asked = performance.now(); q.bad = (q.bad || 0) + 1; q.l.send(['need']); }
}
// The host's state from step n on: everything since then is calculated again.
function resync(G, n, j, on, sub) {
  const q = G.lock, to = q.n; if (!Number.isInteger(n) || n > q.op.length || n > q.my.length || to - n > 1800) return;
  let S; try { S = JSON.parse(j); if (S.players.length !== 22) return; } catch (e) { return; }
  G.S = S; q.n = n; while (q.n < to && q.can()) together(G, on, sub, false);
}
export const lockOn = (G, link, D) => { G.lock = new Lock(link, G.my, D); };
export function onMatchData(G, m, on, sub) {
  const q = G.lock; if (!q) return;
  if (m[0] === 'slow') q.slower(performance.now()); else if (m[0] === 'h' && G.my === 1) { q.oh.set(m[1], m[2]); same(G, m[1]); }
  else if (m[0] === 'need' && G.my === 0) q.l.send(['S', q.n, JSON.stringify(G.S)]); else if (m[0] === 'S' && G.my === 1) resync(G, m[1], m[2], on, sub);
}
