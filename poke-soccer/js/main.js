import { loadData, DB, monLite } from './data.js?v=7';
import { initLineup } from './lineup.js?v=7';
import { FORMATION_NAMES } from './formations.js?v=7';
import * as sim from './sim.js?v=7';
import { makeBot, botInput } from './bot.js?v=7';
import { View } from './render.js?v=7';
import { Pad } from './input.js?v=7';
import { Net } from './net.js?v=7';

const $ = (s) => document.querySelector(s);
const QS = new URLSearchParams(location.search);
const BOT = QS.get('bot') === '1';          // try the match alone against a stand-in opponent
const TMS = 1000 / 60, DELAY = 3;           // guest draws the others 3 ticks (50 ms) behind the newest state
const show = (id) => { for (const s of document.querySelectorAll('.screen')) s.classList.toggle('hidden', s.id !== id); };

let view = null, pad = null, net = null, G = null, raf = 0, gameRot = false, myLineup = null, wake = null;

function fitGame() {
  const w = innerWidth, h = innerHeight;
  gameRot = h > w;
  $('#game').classList.toggle('rot', gameRot);
  const gw = gameRot ? h : w, gh = gameRot ? w : h;
  document.documentElement.style.setProperty('--gw', gw + 'px');
  document.documentElement.style.setProperty('--gh', gh + 'px');
  if (view) view.resize(gw, gh);
}

function goLandscape() {
  if (!matchMedia('(pointer: coarse)').matches) return;
  try {
    const el = document.documentElement, p = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : null;
    if (p && p.then) p.then(() => { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {}); }).catch(() => {});
  } catch (e) { /* not supported */ }
  try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then((w) => { wake = w; }).catch(() => {}); } catch (e) { /* ignore */ }
}

const cleanLineup = (l) => ({
  f: FORMATION_NAMES.includes(l && l.f) ? l.f : '4-4-2',
  m: Array.from({ length: 11 }, (_, i) => (l && Array.isArray(l.m) && DB.byId.has(l.m[i]) ? l.m[i] : 1)),
  a: Array.from({ length: 11 }, (_, i) => [0, 1, 2, 3].map((k) => (l && Array.isArray(l.a) && Array.isArray(l.a[i]) && l.a[i][k] === 1 ? 1 : 0))),
});
const randomLineup = () => ({ f: FORMATION_NAMES[(Math.random() * FORMATION_NAMES.length) | 0], m: Array.from({ length: 11 }, () => DB.mons[(Math.random() * DB.mons.length) | 0].id), a: Array.from({ length: 11 }, () => [0, 1, 2, 3].map(() => (Math.random() < 0.5 ? 0 : 1))) });

// ------------------------------------------------------------------ matching
function quickMatch(lineup) {
  myLineup = lineup;
  goLandscape();
  if (BOT) { startMatch('solo', [lineup, randomLineup()], (Math.random() * 2 ** 31) | 0); return; }
  show('matching'); $('#mtext').textContent = '상대 찾는 중';
  net = new Net({
    matched: (role) => { if (role === 'guest') net.send(['hello', myLineup]); },
    data: onNet,
    closed: () => { if (G && !G.over) finish('연결이 끊겼습니다'); else if (!G) { net.close(); quickMatch(myLineup); } },
    status: (s) => { if (s === 'retry') $('#mtext').textContent = '연결 다시 시도 중'; },
  });
  net.quickMatch();
}

function onNet(m) {
  if (m[0] === 'hello' && net.role === 'host' && !G) {
    const teams = [myLineup, cleanLineup(m[1])], seed = (Math.random() * 2 ** 31) | 0;
    net.send(['start', seed, teams]);
    startMatch('host', teams, seed);
  } else if (m[0] === 'start' && net.role === 'guest' && !G) startMatch('guest', [cleanLineup(m[2][0]), cleanLineup(m[2][1])], m[1]);
  else if (!G) return;
  else if (m[0] === 'i' && G.S) { G.lastNet = performance.now(); const g = G.gin; g.mx = +m[1] || 0; g.mz = +m[2] || 0; g.spr = !!m[3]; if (Array.isArray(m[4])) for (const a of m[4]) if (typeof a === 'string' && G.S.inp[1].acts.length < 8) G.S.inp[1].acts.push(a); }
  else if (m[0] === 's' && !G.S) {
    G.lastNet = performance.now();
    if (m[2]) for (const e of m[2]) onEvent(e);
    const sn = G.snaps;                       // the channel is unordered: ignore states older than the newest one
    if (sn.length && m[1][0] <= sn[sn.length - 1].tick) return;
    sn.push({ tick: m[1][0], at: performance.now(), a: m[1] }); if (sn.length > 60) sn.shift();
  }
}

// ------------------------------------------------------------------ match
async function startMatch(role, teams, seed) {
  const lite = teams.map((t) => ({ f: t.f, mons: t.m.map((id, i) => ({ ...monLite(id), a: (t.a && t.a[i]) || [0, 0, 0, 0] })) }));
  const my = role === 'guest' ? 1 : 0;
  G = {
    role, my, S: role === 'guest' ? null : sim.createMatch(lite, seed), bot: role === 'solo' ? makeBot(seed) : null,
    names: lite.map((t) => t.mons.map((m) => m.n)), speeds: lite.flatMap((t) => t.mons.map((m) => sim.speedsOf(m.s))),
    acc: 0, last: performance.now(), snaps: [], offs: [], gin: { mx: 0, mz: 0, spr: false }, evq: [], sendAt: 0, lastIn: '',
    pred: { id: -1, x: 0, z: 0, vx: 0, vz: 0, fx: 1, fz: 0 },
    vs: { bx: sim.L / 2, by: 0, bz: sim.Wd / 2, owner: -1, ctrl: -1, fx: 0, px: new Float32Array(22), pz: new Float32Array(22), pf: new Uint8Array(22) },
    time: sim.MATCH_SECONDS, phase: 0, score: [0, 0], lastTeam: my, over: false, endAt: 0, bannerAt: 0, ready: false, lastNet: performance.now() + 4000,
  };
  if (!view) { view = new View($('#cv'), DB.types); pad = new Pad(() => gameRot); addEventListener('resize', fitGame); }
  show('game'); fitGame();
  $('#banner').classList.add('hidden'); $('#clock').textContent = '00:00'; $('#sc0').textContent = '0'; $('#sc1').textContent = '0'; $('#tag').style.visibility = 'hidden';
  await view.setTeams(lite.map((t) => t.mons), my);
  if (!G) return;
  G.ready = true; G.last = performance.now();
  cancelAnimationFrame(raf); raf = requestAnimationFrame(frame);
}

function onEvent(e) {
  if (view) view.event(e);
  if (e[0] === 'g') { const b = $('#banner'); b.textContent = 'GOAL'; b.classList.remove('hidden'); b.style.color = e[1] === G.my ? '#fff' : '#ff6a5e'; G.bannerAt = performance.now() + 1700; }
}

function fromSim() {
  const S = G.S, vs = G.vs, b = S.ball;
  vs.bx = b.x; vs.by = b.y; vs.bz = b.z; vs.owner = b.owner; vs.ctrl = S.ctrl[G.my]; vs.fx = b.owner < 0 && b.fl ? b.fl.fx : 0;
  for (let i = 0; i < 22; i++) {
    const p = S.players[i], sp = Math.hypot(p.vx, p.vz);
    vs.px[i] = p.x; vs.pz[i] = p.z;
    vs.pf[i] = p.st | (p.fx > 0 ? 8 : 0) | (sp > 1 ? 16 : 0) | (p.sprint ? 32 : 0) | (p.skT > 0 || p.fkT > 0 ? 64 : 0) | (p.kT > 0 ? 128 : 0);
  }
  G.time = S.time; G.phase = sim.PHASES.indexOf(S.phase); G.score[0] = S.score[0]; G.score[1] = S.score[1];
}

function hostFrame(dt, r) {
  const S = G.S;
  G.acc += dt;
  let n = 0;
  while (G.acc >= sim.DT && n < 6) {
    G.acc -= sim.DT; n++;
    const a = S.inp[G.my];
    a.mx = r.mx; a.mz = r.mz; a.spr = r.spr;
    if (n === 1) for (const act of r.acts) a.acts.push(act);
    if (G.bot) botInput(S, 1, G.bot);
    else { const g = G.gin, o = S.inp[1]; o.mx = g.mx; o.mz = g.mz; o.spr = g.spr; }
    sim.step(S);
    for (const e of S.ev) { onEvent(e); G.evq.push(e); }
    S.ev.length = 0;
    if (net && G.role === 'host') { net.send(['s', sim.snapshot(S), G.evq.length ? G.evq : 0]); G.evq = []; } else G.evq.length = 0;
  }
  if (n === 6) G.acc = 0;
  fromSim();
}

function guestFrame(now, dt, r) {
  // send what I am doing (my view is turned round, so flip it back)
  const mx = -Math.round(r.mx * 100) / 100, mz = -Math.round(r.mz * 100) / 100, key = mx + ',' + mz + ',' + (r.spr ? 1 : 0);
  if (r.acts.length || key !== G.lastIn || now > G.sendAt) { net.send(['i', mx, mz, r.spr ? 1 : 0, r.acts]); G.lastIn = key; G.sendAt = now + 50; }
  const sn = G.snaps, vs = G.vs;
  if (!sn.length) return;
  const last = sn[sn.length - 1];
  G.offs.push(last.at - last.tick * TMS); if (G.offs.length > 90) G.offs.shift();
  const off = Math.min(...G.offs);
  const rt = (now - off) / TMS - DELAY;
  let i = sn.length - 1;
  while (i > 0 && sn[i].tick > rt) i--;
  const A = sn[i].a, B = (sn[i + 1] || sn[i]).a;
  const k = B === A ? 0 : Math.min(1, Math.max(0, (rt - A[0]) / (B[0] - A[0])));
  const lerp = (j) => (A[j] + (B[j] - A[j]) * k) / 100;
  const N = k > 0.5 ? B : A, La = last.a;
  vs.bx = lerp(5); vs.by = lerp(6); vs.bz = lerp(7); vs.owner = N[8]; vs.ctrl = La[10]; vs.fx = N[11];
  for (let p = 0; p < 22; p++) { const j = sim.SNAP_P + p * 3; vs.px[p] = lerp(j); vs.pz[p] = lerp(j + 1); vs.pf[p] = N[j + 2]; }
  G.time = La[1] / 10; G.phase = La[2]; G.score[0] = La[3]; G.score[1] = La[4];

  // my own player answers the stick at once; the host's version pulls it back into line
  const me = La[10], j = sim.SNAP_P + me * 3, ax = La[j] / 100, az = La[j + 1] / 100, st = La[j + 2] & 7, pr = G.pred;
  const m = Math.hypot(mx, mz);
  // (not while the host is moving him for me: meeting a pass, chasing with sprint held, going for a loose ball)
  const ownerTeam = La[8] >= 0 ? ((La[8] / 11) | 0) : -1, auto = La[8] < 0 || (r.spr && ownerTeam !== G.my);
  if (pr.id !== me || st !== 0 || G.phase !== 1 || m < 0.15 || auto) { pr.id = me; pr.x = vs.px[me]; pr.z = vs.pz[me]; pr.vx = pr.vz = 0; pr.live = false; }
  else {
    if (!pr.live) { pr.x = ax; pr.z = az; pr.live = true; }
    const sp = G.speeds[me], has = La[8] === me, top = (r.spr ? sp[1] : sp[0]) * (has ? (r.spr ? 0.90 : 0.95) : 1), n = Math.max(1, m);
    let dvx = mx / n * top - pr.vx, dvz = mz / n * top - pr.vz; const a = Math.hypot(dvx, dvz), acc = (r.spr ? (has ? 26 : 32) : 50) * dt;
    if (a > acc) { dvx *= acc / a; dvz *= acc / a; }
    pr.vx += dvx; pr.vz += dvz; pr.x += pr.vx * dt; pr.z += pr.vz * dt;
    const ex = ax - pr.x, ez = az - pr.z, e = Math.hypot(ex, ez);
    if (e > 3.5) { pr.x = ax; pr.z = az; } else { const c = 1 - Math.exp(-dt * 4); pr.x += ex * c; pr.z += ez * c; }
    const v = Math.hypot(pr.vx, pr.vz);
    if (v > 0.8) { pr.fx = pr.vx / v; pr.fz = pr.vz / v; }
    vs.px[me] = pr.x; vs.pz[me] = pr.z;
    vs.pf[me] = (vs.pf[me] & ~(8 | 16)) | (pr.fx > 0 ? 8 : 0) | (v > 1 ? 16 : 0);
    if (vs.owner === me) { vs.bx = pr.x + pr.fx * 0.85; vs.bz = pr.z + pr.fz * 0.85; vs.by = 0; }
  }
}

const mini = () => $('#mini');
function drawMini() {
  const c = mini(), g = c.getContext('2d'), W = c.width, H = c.height, m = 9, w = W - 2 * m, h = H - 2 * m, vs = G.vs, mir = G.my === 1;
  const X = (x) => m + (mir ? sim.L - x : x) / sim.L * w, Y = (z) => m + (1 - (mir ? sim.Wd - z : z) / sim.Wd) * h;
  g.clearRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 2;
  g.strokeRect(m, m, w, h);
  g.beginPath(); g.moveTo(m + w / 2, m); g.lineTo(m + w / 2, m + h); g.stroke();
  g.beginPath(); g.arc(m + w / 2, m + h / 2, 9.15 / 105 * w, 0, 7); g.stroke();
  g.strokeRect(m, m + h * (13.84 / 68), w * (16.5 / 105), h * (40.32 / 68));
  g.strokeRect(m + w - w * (16.5 / 105), m + h * (13.84 / 68), w * (16.5 / 105), h * (40.32 / 68));
  for (let i = 0; i < 22; i++) {
    const mine = ((i / 11) | 0) === G.my, x = X(vs.px[i]), y = Y(vs.pz[i]);
    if (i === vs.ctrl) { g.beginPath(); g.arc(x, y, 11, 0, 7); g.strokeStyle = '#ffe640'; g.lineWidth = 3; g.stroke(); }
    g.beginPath(); g.arc(x, y, 6.2, 0, 7); g.fillStyle = mine ? '#3b7cff' : '#f0453d'; g.fill();
  }
  g.beginPath(); g.arc(X(vs.bx), Y(vs.bz), 4.2, 0, 7); g.fillStyle = '#fff'; g.fill();
}

let hudClock = '', hudS0 = -1, hudS1 = -1, hudName = '', hudGauge = '';
function hud(now) {
  const vs = G.vs, el = Math.max(0, sim.MATCH_SECONDS - G.time), gs = Math.floor(el * (5400 / sim.MATCH_SECONDS));
  const clock = String(Math.floor(gs / 60)).padStart(2, '0') + ':' + String(gs % 60).padStart(2, '0');
  if (clock !== hudClock) { hudClock = clock; $('#clock').textContent = clock; }
  const s0 = G.score[G.my], s1 = G.score[1 - G.my];
  if (s0 !== hudS0) { hudS0 = s0; $('#sc0').textContent = s0; }
  if (s1 !== hudS1) { hudS1 = s1; $('#sc1').textContent = s1; }
  const tag = $('#tag'), h = vs.ctrl >= 0 ? view.headOf(vs.ctrl) : null;
  if (h) {
    const nm = G.names[(vs.ctrl / 11) | 0][vs.ctrl % 11];
    if (nm !== hudName) { hudName = nm; $('#tagname').textContent = nm; }
    tag.style.transform = `translate(${h.x}px,${h.y}px) translate(-50%,-100%)`;
    tag.style.visibility = 'visible';
  } else tag.style.visibility = 'hidden';
  // the gauge fills over the player's head while a kick button is held
  const gp = pad.gauge(now), ge = $('#gauge'), cls = gp < 0 ? 'gauge' : pad.ch.name === 'B3' ? 'gauge on shot' : 'gauge on';
  if (cls !== hudGauge) { hudGauge = cls; ge.className = cls; }
  if (gp >= 0) ge.firstChild.style.clipPath = `inset(0 ${(100 - gp * 100).toFixed(1)}% 0 0)`;
  if (vs.owner >= 0) G.lastTeam = (vs.owner / 11) | 0;
  pad.setMode(G.lastTeam === G.my);
  if (G.bannerAt && now > G.bannerAt) { G.bannerAt = 0; $('#banner').classList.add('hidden'); }
  drawMini();
}

function frame(now) {
  if (!G) return;
  raf = requestAnimationFrame(frame);
  if (!G.ready) return;
  const dt = Math.min(0.1, (now - G.last) / 1000); G.last = now;
  const r = pad.read();
  if (G.my === 1) { /* guest: stick stays in view space, flipped when sent */ }
  if (G.S) hostFrame(dt, r); else guestFrame(now, dt, r);
  view.draw(G.vs, dt, now);
  hud(now);
  if (G.phase === 4 && !G.over) { if (!G.endAt) G.endAt = now + 1300; else if (now > G.endAt) finish(''); }
  if (net && G.role !== 'solo' && !G.over && now - G.lastNet > 6000) finish('연결이 끊겼습니다');   // nothing heard from the other side
}

function finish(text) {
  if (!G || G.over) return;
  G.over = true;
  $('#r0').textContent = G.score[G.my]; $('#r1').textContent = G.score[1 - G.my]; $('#rtext').textContent = text;
  show('result');
}

function leave() {
  cancelAnimationFrame(raf);
  if (net) { net.close(); net = null; }
  if (wake) { try { wake.release(); } catch (e) { /* ignore */ } wake = null; }
  G = null; hudClock = ''; hudS0 = hudS1 = -1; hudName = ''; hudGauge = '';
  show('lineup');
}

async function boot() {
  try { await loadData(); } catch (e) { $('#lpitch').textContent = '포켓몬 자료를 불러오지 못했습니다'; return; }
  sim.setTypeChart(DB.chart);
  initLineup(quickMatch);
  $('#mcancel').onclick = leave;
  $('#again').onclick = leave;
}
window.__dbg = { get G() { return G; }, get pad() { return pad; } };   // for automated tests
boot();
