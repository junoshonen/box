import { loadData, DB, monLite, img, typeColor } from './data.js?v=34';
import { getRank, settle, tier, cleanRank, ROUNDS, getCup, newCup, cupRound, cupFoe, cupDone, cupResult, cupLevel, cupsWon } from './modes.js?v=34';
import { initUpdate } from './update.js?v=34';
import * as snd from './sound.js?v=34';
import { initHowto } from './howto.js?v=34';
import { initAccount, login, logout, signedIn, saveSoon } from './account.js?v=34';
import { initLineup, readLineup, getLineup, isFull, drawLineup } from './lineup.js?v=34';
import { FORMATIONS, FORMATION_NAMES } from './formations.js?v=34';
import { PLAY_GROUP } from './skills.js?v=34';
import * as sim from './sim.js?v=34';
import { makeBot, botInput } from './bot.js?v=34';
import { View } from './render.js?v=34';
import { Pad } from './input.js?v=34';
import { Net, newCode } from './net.js?v=34';

const $ = (s) => document.querySelector(s);
const QS = new URLSearchParams(location.search);
const FAST = QS.get('fast') === '1';                 // tests: skip everything before the kick-off
const TMS = 1000 / 60, DELAY = 3;                    // guest draws the others 3 ticks (50 ms) behind the newest state
const show = (id) => { $('#stage').classList.toggle('hidden', !['home', 'matching', 'game'].includes(id)); for (const s of document.querySelectorAll('.screen')) s.classList.toggle('hidden', s.id !== id); };
const $$ = (q) => [...document.querySelectorAll(q)];
const store = { get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } } };

let view = null, pad = null, net = null, G = null, raf = 0, gameRot = false, myTeam = null, wake = null, searchT = 0;

const typing = () => { const e = document.activeElement; return !!e && (e.id === 'nick' || e.id === 'tname') && matchMedia('(pointer: coarse)').matches; };
function fitGame() {
  if (typing()) return;                                                 // the on-screen keyboard must not squeeze everything
  const w = innerWidth, h = innerHeight;
  gameRot = h > w && !matchMedia('(pointer: fine)').matches;             // a phone held upright gets the picture turned; a computer window does not
  $('#app').classList.toggle('rot', gameRot);
  const gw = gameRot ? h : w, gh = gameRot ? w : h;
  document.documentElement.style.setProperty('--gw', gw + 'px');
  document.documentElement.style.setProperty('--gh', gh + 'px');
  document.documentElement.style.setProperty('--u', Math.min(gh, gw / 1.7) / 100 + 'px');      // windows that are nearly square get smaller lettering, so that everything still fits
  if (view) view.resize(gw, gh);
}

function goLandscape() {
  if (!matchMedia('(pointer: coarse)').matches) return;
  try {
    const el = document.documentElement, p = el.requestFullscreen && !document.fullscreenElement ? el.requestFullscreen({ navigationUI: 'hide' }) : null;
    if (p && p.then) p.then(() => { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {}); }).catch(() => {});
  } catch (e) { /* not supported */ }
  try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then((w) => { wake = w; }).catch(() => {}); } catch (e) { /* ignore */ }
}

// ------------------------------------------------------------------ teams
const cleanName = (n) => (typeof n === 'string' ? n.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 8) : '') || '트레이너';
const cleanTeam = (l) => ({
  n: cleanName(l && l.n),
  f: FORMATION_NAMES.includes(l && l.f) ? l.f : '4-4-2',
  m: Array.from({ length: 11 }, (_, i) => (l && Array.isArray(l.m) && DB.byId.has(l.m[i]) ? l.m[i] : 1)),
});
// The practice opponent: better Pokémon at a higher level, and on hard everybody's skill suits his position.
const LV = [[0, 420], [400, 520], [490, 999]], FITS = { GK: [4], DF: [3], MF: [1, 2], FW: [0, 2] };
function randomTeam(lv) {
  const f = FORMATION_NAMES[(Math.random() * FORMATION_NAMES.length) | 0], pool = DB.mons.filter((m) => { const q = total(m.id); return q >= LV[lv][0] && q <= LV[lv][1]; }), used = new Set();
  return { n: '연습 상대', f, m: FORMATIONS[f].map((slot) => {
    let c = pool.filter((m) => !used.has(m.id) && (lv < 2 || m.sks.some((k) => FITS[slot.r].includes(PLAY_GROUP(k.c))))); if (!c.length) c = pool;
    const id = c[(Math.random() * c.length) | 0].id; used.add(id); return id;
  }) };
}
const total = (id) => DB.byId.get(id).s.reduce((a, c) => a + c, 0);
const aceOf = (t) => t.m.filter(Boolean).reduce((a, c) => (total(c) > total(a) ? c : a), t.m.find(Boolean));

// ------------------------------------------------------------------ the ground behind the first screens
let lob = { key: '', kind: '', ace: -1, last: 0 };
function lobby(kind) {
  if (!view) return;
  const l = getLineup(), ids = l.m.filter(Boolean), key = ids.join();
  lob.kind = kind; lob.ace = ids.indexOf(aceOf(l));
  if (key !== lob.key) { lob.key = key; view.setTeams([ids.map(monLite)], 0); }
  cancelAnimationFrame(raf); raf = requestAnimationFrame(lobbyFrame);
}
function lobbyFrame(now) {
  if (!lob.kind || (G && G.ready)) return;
  raf = requestAnimationFrame(lobbyFrame);
  if (now - lob.last < 30) return;                                      // 30 pictures a second are plenty here
  const dt = Math.min(0.1, (now - lob.last) / 1000); lob.last = now;
  view.lobby(lob.kind, lob.ace, now, dt);
}

// ------------------------------------------------------------------ account
let sayT = 0;
function say(t) { clearTimeout(sayT); $('#say').textContent = t; if (t) sayT = setTimeout(() => { $('#say').textContent = ''; }, 5000); }
function askName() {
  const n = store.get('pokesoccer.name', ''); $('#tname').value = n === '트레이너' ? '' : n; $('#tok').disabled = !$('#tname').value.trim(); $('#namebox').classList.remove('hidden');
  if (matchMedia('(pointer: fine)').matches) $('#tname').focus();
}
function initLogin() {
  const home0 = () => !G && !net && !$('#home').classList.contains('hidden');
  $('#acct').onclick = async () => { const b = $('#acct'); if (b.disabled) return; b.disabled = true; say(''); const e = await (signedIn() ? logout() : login()); b.disabled = false; if (e) say(e); };
  $('#tname').addEventListener('input', () => { $('#tok').disabled = !$('#tname').value.trim(); });
  $('#nform').addEventListener('submit', (e) => { e.preventDefault(); if (!$('#tname').value.trim()) return; store.set('pokesoccer.name', cleanName($('#tname').value)); $('#tname').blur(); $('#namebox').classList.add('hidden'); fitGame(); home(); });
  $('#tname').addEventListener('blur', () => setTimeout(fitGame, 300));
  initAccount({ idle: home0, name: askName, changed: () => { if (!home0()) return; readLineup(); home(); } });
}

// ------------------------------------------------------------------ first screen
function home() {
  const l = getLineup(), rec = store.get('pokesoccer.record', { w: 0, d: 0, l: 0, last: [] });
  $('#nick').value = store.get('pokesoccer.name', '트레이너');
  $('#hform').textContent = l.f;
  $('#hrec').innerHTML = `<div><b>${rec.w | 0}</b>승</div><div><b>${rec.d | 0}</b>무</div><div><b>${rec.l | 0}</b>패</div>`;
  $('#hlast').innerHTML = (Array.isArray(rec.last) ? rec.last : []).slice(-5).map((x) => (x === 'w' ? '<i class="w">승</i>' : x === 'l' ? '<i class="l">패</i>' : '<i>무</i>')).join('');
  const rk = getRank(); $('#hrank').textContent = rk.n ? `${tier(rk.r)} ${rk.r}` : ''; for (const id of ['#levels', '#plays', '#room', '#cup']) $(id).classList.add('hidden');
  $('#acct').textContent = signedIn() ? '로그아웃' : '구글 로그인'; saveSoon();
  show('home'); lobby('home');
}
const editTeam = () => { lob.kind = ''; show('lineup'); drawLineup(); };
// cup: the cup this match belongs to
function start(solo, lv = 1, cup = null) {
  if (!isFull()) { editTeam(); return; }
  myTeam = cleanTeam({ ...getLineup(), n: store.get('pokesoccer.name', '트레이너') });
  goLandscape();
  if (cup) { cup.teams[0] = myTeam; const r = cupRound(cup); startMatch('solo', [myTeam, cleanTeam(cup.teams[cupFoe(cup)])], (Math.random() * 2 ** 31) | 0, cupLevel(r), { cup }); return; }
  if (solo) { startMatch('solo', [myTeam, randomTeam(lv)], (Math.random() * 2 ** 31) | 0, lv); return; }
  search();
}

// ------------------------------------------------------------------ matching
function search() {
  show('matching'); lobby('search'); $('#matching').classList.remove('found'); $('#mtext').textContent = '상대 찾는 중'; $('#mcancel').style.visibility = 'visible';
  const t0 = performance.now(), tick = () => { const s = ((performance.now() - t0) / 1000) | 0; $('#mtime').textContent = String((s / 60) | 0).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  clearInterval(searchT); tick(); searchT = setInterval(tick, 250);
  net = new Net({
    matched: (role) => { if (role === 'guest') net.send(['hello', myTeam, getRank().r]); },
    data: onNet,
    closed: () => { if (G && !G.over) finish('연결이 끊겼습니다'); else if (!G) { net.close(); search(); } },
    status: (s) => { if (s === 'retry') $('#mtext').textContent = '연결 다시 시도 중...'; },
  });
  net.ranked = true; net.quickMatch();
}

// ------------------------------------------------------------------ playing a friend: one opens a room, the other types its four digits
let typed = '';
function openRoomScreen(msg = '') {
  if (!isFull()) { editTeam(); return; }
  if (net) { net.on.closed = () => {}; net.close(); net = null; }
  typed = ''; $('#room').classList.remove('hidden'); $('#rmsg').textContent = msg; $('#rcode').textContent = ''; $('#rmake').disabled = false; showTyped();
}
function showTyped() { $('#rtyped').replaceChildren(...[0, 1, 2, 3].map((i) => { const e = document.createElement('b'); e.textContent = typed[i] || ''; return e; })); }
function roomNet(join) {
  if (net) { net.on.closed = () => {}; net.close(); }
  myTeam = cleanTeam({ ...getLineup(), n: store.get('pokesoccer.name', '트레이너') });
  const n = net = new Net({
    matched: (role) => { $('#rmsg').textContent = '연결됨'; if (role === 'guest') n.send(['hello', myTeam, getRank().r]); }, data: onNet,
    closed: () => { if (net !== n) return; if (G && !G.over) finish('연결이 끊겼습니다'); else if (!G) openRoomScreen('연결이 끊겼습니다'); },
    status: (s, code) => { if (net !== n) return; if (s === 'open') { $('#rcode').textContent = code; $('#rmsg').textContent = '친구를 기다리는 중'; } else { typed = ''; showTyped(); $('#rmsg').textContent = s === 'none' ? '없는 방입니다' : s === 'full' ? '이미 시작한 방입니다' : '연결하지 못했습니다'; } },
  });
  n.ranked = false; goLandscape(); if (join) { $('#rcode').textContent = ''; $('#rmsg').textContent = '연결 중'; $('#rmake').disabled = false; n.joinRoom(join); } else { $('#rmsg').textContent = '방 만드는 중'; $('#rmake').disabled = true; n.openRoom(newCode()); }
}
function initRoom() {
  $('#rkeys').replaceChildren(...['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '←'].map((k) => { const b = document.createElement('button'); b.textContent = k; b.className = k ? 'wh' : 'wh none'; b.onclick = () => { if (!k) return; if (k === '←') typed = typed.slice(0, -1); else if (typed.length < 4) typed += k; showTyped(); if (typed.length === 4 && k !== '←') roomNet(typed); }; return b; }));
  $('#rmake').onclick = () => roomNet(''); $('#rclose').onclick = () => { if (net) { net.on.closed = () => {}; net.close(); net = null; } $('#room').classList.add('hidden'); };
}

// ------------------------------------------------------------------ the cup
const power = (t) => t.m.reduce((a, id) => a + total(id), 0);
function openCup() {
  if (!isFull()) { editTeam(); return; }
  const me = cleanTeam({ ...getLineup(), n: store.get('pokesoccer.name', '트레이너') }); let c = getCup(); if (!c) c = newCup(me, randomTeam); c.teams = c.teams.map(cleanTeam); c.teams[0] = me;
  const chip = (r, i) => { // team i of round r (r = 4: the winner)
    const d = document.createElement('div'), id = c.rounds[r] ? c.rounds[r][i] : undefined, s = c.res[r]; d.className = 'cc'; if (id === undefined) return d;
    const t = c.teams[id], im = document.createElement('img'), b = document.createElement('b'); im.src = img(aceOf(t)); b.textContent = t.n; d.append(im, b); if (id === 0) d.classList.add('me');
    if (s) { const q = s[i >> 1], e = document.createElement('i'); e.textContent = q[i & 1]; d.append(e); if (q[i & 1] < q[1 - (i & 1)]) d.classList.add('lost'); } return d;
  };
  const col = (r, a, b) => { const e = document.createElement('div'); e.className = 'ccol r' + r; for (let i = a; i < b; i += 2) { const p = document.createElement('div'); p.className = 'cpair'; p.append(chip(r, i)); if (r < 4 && i + 1 < b) p.append(chip(r, i + 1)); e.append(p); } return e; };
  const mid = document.createElement('div'); mid.className = 'cmidc'; const w = chip(4, 0); w.classList.add('win'); mid.append(w, chip(3, 0), chip(3, 1));
  $('#cbr').replaceChildren(col(0, 0, 8), col(1, 0, 4), col(2, 0, 2), mid, col(2, 2, 4), col(1, 4, 8), col(0, 8, 16));
  const done = cupDone(c), r = cupRound(c), n = cupsWon();
  $('#ctitle').textContent = done ? (c.out ? `${ROUNDS[c.res.findIndex((x, k) => c.rounds[k][0] === 0 && x[0][0] < x[0][1])]} 탈락` : '우승!') : ROUNDS[r]; $('#cwon').textContent = n ? `우승 ${n}회` : '';
  $('#cgo').textContent = done ? '새 대회' : '경기 시작'; $('#cgo').onclick = () => { if (done) { store.set('pokesoccer.cup', null); openCup(); } else start(true, 0, c); };
  $('#cup').classList.remove('hidden');
}

function onNet(m) {
  if (m[0] === 'hello' && net.role === 'host' && !G) {
    const teams = [myTeam, cleanTeam(m[1])], seed = (Math.random() * 2 ** 31) | 0, ranks = [getRank().r, cleanRank(m[2])];
    net.send(['start', seed, teams, ranks]);
    startMatch('host', teams, seed, 1, { ranked: net.ranked, ranks });
  } else if (m[0] === 'start' && net.role === 'guest' && !G) startMatch('guest', [cleanTeam(m[2][0]), cleanTeam(m[2][1])], m[1], 1, { ranked: net.ranked, ranks: Array.isArray(m[3]) ? m[3].map(cleanRank) : [1000, 1000] });
  else if (!G) return;
  else if (m[0] === 'skip') { G.skipOp = true; trySkip(); }
  else if (m[0] === 'bye') { if (!G.over) finish('상대가 나갔습니다'); }
  else if (m[0] === 'i' && G.S) { G.lastNet = performance.now();
    const g = G.gin; g.mx = +m[1] || 0; g.mz = +m[2] || 0; g.spr = (m[3] & 1) !== 0; g.prs = (m[3] & 2) !== 0; g.chg = (m[3] & 4) !== 0; g.sh = (m[3] & 8) !== 0; g.gk = (m[3] & 16) !== 0;
    if (Array.isArray(m[4])) for (const a of m[4]) if (typeof a === 'string' && a.length < 12 && G.S.inp[1].acts.length < 8) G.S.inp[1].acts.push(a);
  } else if (m[0] === 's' && !G.S) {
    G.lastNet = performance.now();
    if (m[2]) for (const e of m[2]) onEvent(e);
    if (m[3]) G.stats = m[3];
    const sn = G.snaps;
    if (!sn.length && G.intro) G.skip();                               // the host has started: so do we
    // the channel is unordered: ignore states older than the newest one
    if (sn.length && m[1][0] <= sn[sn.length - 1].tick) return;
    sn.push({ tick: m[1][0], at: performance.now(), a: m[1] });
    if (sn.length > 60) sn.shift();
  }
}

// ------------------------------------------------------------------ before the kick-off
const wait = (g, ms) => new Promise((ok) => { if (g.skipped) { ok(); return; } const t = setTimeout(ok, ms); g.wake = () => { clearTimeout(t); ok(); }; });
function trySkip() {
  if (!G || !G.intro) return;
  $('#skip').textContent = G.role === 'solo' || !(G.skipMe || G.skipOp) ? '»' : '» 1/2';
  if (G.role === 'solo' ? G.skipMe : G.skipMe && G.skipOp) G.skip();
}

async function prematch(g, teams, loaded) {
  const me = teams[g.my], op = teams[1 - g.my], ok = () => G === g && !g.skipped, set = (id, t) => { $(id).src = img(aceOf(t)); };
  $('#skip').textContent = '»';
  if (g.role !== 'solo') { clearInterval(searchT); $('#mtext').textContent = '상대를 찾았습니다'; $('#matching').classList.add('found'); $('#mcancel').style.visibility = 'hidden'; await wait(g, 1100); if (!ok()) return; }
  // the two trainers
  for (const [id, t] of [['#vL', me], ['#vR', op]]) { const el = $(id), a = aceOf(t); el.style.setProperty('--c', typeColor(DB.byId.get(a).t[0])); el.querySelector('img').src = img(a); el.querySelector('b').textContent = t.n; el.querySelector('.vr').textContent = g.ranked ? `${tier(g.ranks[t === teams[0] ? 0 : 1])} ${g.ranks[t === teams[0] ? 0 : 1]}` : g.cup ? (t === me ? '' : ROUNDS[cupRound(g.cup)]) : ''; }
  $('.cbar span').textContent = g.ranked ? '랭크 대전' : g.cup ? '토너먼트 ' + ROUNDS[cupRound(g.cup)] : g.role === 'solo' ? '연습 경기' : '친구 대전';
  show('versus'); $('#versus').appendChild($('#skip')); $('#skip').classList.remove('hidden');
  for (let n = 4; n > 0; n--) { $('#vcount').textContent = n; $('#vcount').style.setProperty('--p', n * 25 + '%'); await wait(g, 900); if (!ok()) return; }
  // how they compare
  set('#ci0', me); set('#ci1', op); $('#cn0').textContent = me.n; $('#cn1').textContent = op.n; $('#cf0').textContent = me.f; $('#cf1').textContent = op.f;
  $('.cme em').textContent = g.my === 0 ? '홈' : '어웨이'; $('.cop em').textContent = g.my === 0 ? '어웨이' : '홈';
  show('compare'); $('#compare').appendChild($('#skip'));
  await wait(g, 3000); await loaded; if (!ok()) return;
  // the ground, then both teams
  show('game'); fitGame(); $('#game').appendChild($('#skip'));
  g.scene = { k: 'stadium', side: 0, t0: performance.now(), ms: 3200 }; await wait(g, 3200); if (!ok()) return;
  for (const side of [g.my, 1 - g.my]) {
    const t = teams[side]; g.scene = { k: 'team', side, t0: performance.now(), ms: 4400 };
    await wait(g, 1100); if (!ok()) return;
    drawBoard(t, side !== g.my); await wait(g, 3300); $('#board').classList.add('hidden'); if (!ok()) return;
  }
}

function drawBoard(t, op) {
  const el = $('#board'); el.classList.toggle('op', op);
  $('#bpitch').replaceChildren(...FORMATIONS[t.f].map((s, i) => {
    const d = document.createElement('div'), im = document.createElement('img'), n = document.createElement('span'), m = DB.byId.get(t.m[i]);
    d.className = 'bp'; d.style.left = (10 + (1 - s.v) * 80) + '%'; d.style.top = (87 - Math.min(1, s.u / 0.68) * 73) + '%'; d.style.setProperty('--c', typeColor(m.t[0])); im.src = img(m.id); n.textContent = m.n; d.append(im, n); return d;
  }));
  $('#bimg').src = img(aceOf(t)); $('#bname').textContent = t.n; $('#bform').textContent = t.f; el.classList.remove('hidden');
}

// ------------------------------------------------------------------ match
async function startMatch(role, teams, seed, lv = 1, x = {}) {
  const lite = teams.map((t) => ({ f: t.f, mons: t.m.map(monLite) }));
  const my = role === 'guest' ? 1 : 0, S0 = sim.createMatch(lite, seed); if (x.cup) S0.ko = true;
  const g = G = {
    cup: x.cup || null, ranked: !!x.ranked, ranks: x.ranks || [1000, 1000],
    role, my, teams, S: role === 'guest' ? null : S0, bot: role === 'solo' ? makeBot(seed, lv) : null,
    names: lite.map((t) => t.mons.map((m) => m.n)), speeds: lite.flatMap((t) => t.mons.map((m) => [...sim.speedsOf(m.s), sim.nimble(m.s, m.ht)])),
    acc: 0, last: performance.now(), snaps: [], offs: [], gin: { mx: 0, mz: 0, spr: false, prs: false }, evq: [], sendAt: 0, lastIn: '',
    pred: { id: -1, x: 0, z: 0, vx: 0, vz: 0, fx: 1, fz: 0 },
    vs: { bx: sim.L / 2, by: 0, bz: sim.Wd / 2, owner: -1, ctrl: -1, opc: -1, press: -1, flip: my === 1, target: null, sp: null, fx: 0, aim: null, cele: -1, px: new Float32Array(22), pz: new Float32Array(22), pf: new Uint16Array(22) },
    time: sim.MATCH_SECONDS, phase: 0, cd: 3, score: [0, 0], lastTeam: my, over: false, endAt: 0, ready: false, lastNet: performance.now() + 60000, scorer: -1, goalAt: 0, stats: null, kicker: -1, set: 0, setTeam: 0, call: null, mv: [0, 1, 2].map(() => ({ id: -1, t: -1e9, m: null })), rec: [], replay: false, rSkip: false, kickT: 0, frames: 0,
    intro: true, skipped: false, skipMe: false, skipOp: false, wake: null, scene: null, mode: '',
    skip() { this.skipped = true; if (this.wake) this.wake(); },
  };
  if (!view) view = new View($('#cv'), DB);
  pad.reset(); fitGame();
  for (const [k, t] of [[0, teams[my]], [1, teams[1 - my]]]) { const a = img(aceOf(t)); for (const p of ['s', 'l', 'r']) { $(`#${p}i${k}`).src = a; $(`#${p}n${k}`).textContent = t.n; } }
  $('#myform').textContent = teams[my].f;
  resetHud();
  if (role === 'solo' && FAST) g.skipped = true;
  readState(S0);
  const loaded = view.setTeams(lite.map((t) => t.mons), my);
  loaded.then(() => { if (G === g) { lob.key = ''; g.ready = true; if (g.intro && !g.scene) g.scene = { k: 'search', side: my, t0: performance.now(), ms: 1e9, ace: teams[my].m.indexOf(aceOf(teams[my])) + my * 11 }; g.last = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); } });
  if (!(FAST && role === 'solo')) await prematch(g, teams, loaded);
  await loaded;
  if (G !== g || g.over) return;
  $('#board').classList.add('hidden'); $('#skip').classList.add('hidden');
  g.intro = false; g.scene = null; g.last = performance.now(); g.acc = 0; g.lastNet = performance.now() + 6000;
  $('#game').appendChild($('#skip')); view.ready(); show('game'); fitGame();
}

// what the match sounds and feels like
const POW = { shoot: 0.75, power: 1, finesse: 0.6, chip: 0.5, clear: 0.8, cross: 0.55, lob: 0.55, through: 0.35, pass: 0.25 };
function hear(e) {
  const k = e[0], my = G.my, id = k === 'k' ? e[3] : e[1], pan = id >= 0 && id < 22 && Number.isInteger(id) ? ((G.vs.px[id] / sim.L) * 2 - 1) * (G.vs.flip ? -0.6 : 0.6) : 0, mine = ((id / 11) | 0) === my, me = id === G.vs.ctrl;
  if (k === 'k' && e[1] === 'throw') return;
  if (k === 'k') { const p = POW[e[1]] || 0.3; snd.kick(p, pan); if (['shoot', 'power', 'finesse', 'chip'].includes(e[1])) { snd.swell(0.5, 0.7); if (mine) snd.shake(e[1] === 'power' ? 35 : 22); } else if (mine) snd.shake(10); }
  else if (k === 't') { snd.tackle(pan); if (me || mine) snd.shake(mine ? 25 : [20, 30, 20]); }
  else if (k === 'b') { snd.tackle(pan); snd.groan(); }
  else if (k === 'v') { snd.catchBall(pan); snd.groan(); if (mine) snd.shake(30); }
  else if (k === 'i') { snd.catchBall(pan); if (mine) snd.shake(18); }
  else if (k === 'm' && DB.moves[e[2]]) { const t = DB.types[DB.moves[e[2]].t]; snd.move(t ? t.en : 'normal', pan); if (mine) snd.shake(28); }
  else if (k === 'f') { snd.whistle('foul'); snd.swell(0.35, 0.8); snd.shake([40, 40, 40]); }
  else if (k === 'o') snd.whistle('foul');
  else if (k === 'g') { snd.net(); snd.roar(); snd.shake(e[1] === my ? [90, 60, 90, 60, 260] : [180]); }
  else if (k === 'h') snd.whistle('half');
  else if (k === 'e') { snd.whistle('end'); snd.swell(0.7, 2); }
}
// every frame: the crowd follows the ball, the ball is heard when it lands, the referee starts the match
function listen() {
  const vs = G.vs, q = G.ear || (G.ear = { y: 0, vy: 0, ph: -1 }), vy = vs.by - q.y;
  if (q.vy < -0.05 && vy > 0.01 && vs.by < 0.8 && vs.owner < 0) snd.bounce(Math.min(0.25, -q.vy), 0);
  if (G.phase === 0 && G.cd < 0 && q.cd >= 0) snd.whistle('start');
  q.cd = G.cd; q.y = vs.by; q.vy = vy; q.ph = G.phase;
  snd.crowdTick(Math.abs(vs.bx / sim.L * 2 - 1), G.phase === 1);
}

function onEvent(e) {
  if (!(G && G.intro)) hear(e);
  if (view && !(G && G.intro)) view.event(e);
  if (e[0] === 'm' && Number.isInteger(e[1]) && e[1] >= 0 && e[1] < 22 && DB.moves[e[2]]) { // a skill goes off: its move is named over his head for a moment
    const L3 = G.mv, k = L3.findIndex((q) => q.id === e[1]); const q = k >= 0 ? L3[k] : L3.reduce((a, c) => (c.t < a.t ? c : a)); q.id = e[1]; q.t = performance.now(); q.m = DB.moves[e[2]];
  }
  if (e[0] === 'k' && G.vs.behind && ['shoot', 'power', 'finesse', 'chip'].includes(e[1])) G.behindTill = performance.now() + 1500;
  if (e[0] === 'f' || e[0] === 'o') { // whistle: what for, who, and the card
    const id = Number.isInteger(e[1]) && e[1] >= 0 && e[1] < 22 ? e[1] : 0, c = e[0] === 'f' ? e[3] : 0;
    G.call = { text: e[0] === 'o' ? '오프사이드' : e[4] ? '페널티킥' : '파울', who: G.names[(id / 11) | 0][id % 11], card: c === 1 ? 'y' : c === 2 ? 'r' : c === 3 ? 'y yr' : '' };
  }
  if (e[0] === 'w' || e[0] === 'y') { const id = Number.isInteger(e[1]) && e[1] >= 0 && e[1] < 22 ? e[1] : 0; G.note = { t: performance.now(), s: e[0] === 'w' ? '어드밴티지' : G.names[(id / 11) | 0][id % 11], y: e[0] === 'y' }; }
  if (e[0] === 'g') { G.scorer = Number.isInteger(e[2]) && e[2] >= 0 && e[2] < 22 ? e[2] : -1; G.goalTeam = e[1] === 1 ? 1 : 0; G.goalAt = performance.now(); }
}

function readState(S) {
  const vs = G.vs, b = S.ball;
  vs.bx = b.x; vs.by = b.y; vs.bz = b.z; vs.owner = b.owner; vs.ctrl = S.ctrl[G.my]; vs.opc = S.ctrl[1 - G.my]; vs.fx = b.owner < 0 && b.fl ? b.fl.fx : 0;
  vs.flip = (G.my === 1) !== (S.side === 1); G.set = sim.setCode(S); G.setTeam = S.set ? S.set.team : 0;
  for (let i = 0; i < 22; i++) { const p = S.players[i]; vs.px[i] = p.x; vs.pz[i] = p.z; vs.pf[i] = sim.flagsOf(S, p); }
  G.time = S.time; G.phase = sim.PHASES.indexOf(S.phase); G.score[0] = S.score[0]; G.score[1] = S.score[1];
  G.cd = S.phase === 'kickoff' ? (S.phaseT <= 0 ? -1 - S.kick : S.count ? Math.ceil(S.phaseT) : 0) : 0; G.half = S.half;
}

function hostFrame(dt, r) {
  const S = G.S;
  G.acc += dt;
  for (const act of r.acts) S.inp[G.my].acts.push(act);      // fast screens draw more often than the match is calculated: presses wait here for the next step
  let n = 0;
  while (G.acc >= sim.DT && n < 6) {
    G.acc -= sim.DT; n++;
    const a = S.inp[G.my], f = (G.my === 1) !== (S.side === 1) ? -1 : 1;      // after half time the picture is turned round, and the stick with it
    a.mx = r.mx * f; a.mz = r.mz * f; a.spr = r.spr; a.prs = r.prs; a.chg = r.chg; a.sh = r.sh; a.gk = r.gk;
    S.hum[G.my] = true; S.hum[1 - G.my] = !G.bot;
    if (G.bot) botInput(S, 1, G.bot);
    else { const g = G.gin, o = S.inp[1]; o.mx = g.mx; o.mz = g.mz; o.spr = g.spr; o.prs = g.prs; o.chg = g.chg; o.sh = g.sh; o.gk = !!g.gk; }
    sim.step(S);
    for (const e of S.ev) { onEvent(e); G.evq.push(e); }
    S.ev.length = 0;
    if (net && G.role === 'host') { const m = ['s', sim.snapshot(S), G.evq.length ? G.evq : 0]; if (S.phase === 'end') m.push(shortStats(S)); net.send(m); G.evq = []; } else G.evq.length = 0;
  }
  if (n === 6) G.acc = 0;
  readState(S);
  // between two steps everything is moved on a little, so that it stays smooth on fast screens
  const vs = G.vs, k = G.acc;
  if (S.phase === 'play' && k > 0) { for (let i = 0; i < 22; i++) { const p = S.players[i]; vs.px[i] += p.vx * k; vs.pz[i] += p.vz * k; } const b = S.ball; vs.bx += b.vx * k; vs.bz += b.vz * k; if (b.owner < 0 && b.y > 0) vs.by = Math.max(0, vs.by + b.vy * k); }
  if (S.phase === 'end') G.stats = shortStats(S);
}
const shortStats = (S) => { const s = S.stats; return ['shots', 'onT', 'poss', 'pass', 'passOk', 'tkWon', 'ints', 'saves', 'foul', 'yel', 'red', 'offs'].map((k) => [s[k][0], s[k][1]]); };

function guestFrame(now, dt, r) {
  // send what I am doing (my view is turned round, so flip it back)
  const f = G.vs.flip ? -1 : 1, mx = f * Math.round(r.mx * 100) / 100, mz = f * Math.round(r.mz * 100) / 100, fl = (r.spr ? 1 : 0) | (r.prs ? 2 : 0) | (r.chg ? 4 : 0) | (r.sh ? 8 : 0) | (r.gk ? 16 : 0), key = mx + ',' + mz + ',' + fl;
  if (r.acts.some((a) => a[0] === 'B')) G.kickT = now + 120;
  if (r.acts.length || key !== G.lastIn || now > G.sendAt) { net.send(['i', mx, mz, fl, r.acts]); G.lastIn = key; G.sendAt = now + 50; }
  const sn = G.snaps, vs = G.vs;
  if (!sn.length) return;
  const last = sn[sn.length - 1];
  G.offs.push(last.at - last.tick * TMS); if (G.offs.length > 90) G.offs.shift();
  const off = Math.min(...G.offs);
  const rt = (now - off) / TMS - DELAY;
  let i = sn.length - 1; while (i > 0 && sn[i].tick > rt) i--;
  const A = sn[i].a, B = (sn[i + 1] || sn[i]).a;
  const k = B === A ? 0 : Math.min(1, Math.max(0, (rt - A[0]) / (B[0] - A[0])));
  const lerp = (j) => (A[j] + (B[j] - A[j]) * k) / 100;
  const N = k > 0.5 ? B : A, La = last.a;
  vs.bx = lerp(6); vs.by = lerp(7); vs.bz = lerp(8); vs.owner = N[9]; vs.ctrl = La[11]; vs.opc = La[10]; vs.fx = N[12]; vs.flip = N[13] !== 1; G.set = La[14]; G.setTeam = La[15];
  for (let p = 0; p < 22; p++) { const j = sim.SNAP_P + p * 3; vs.px[p] = lerp(j); vs.pz[p] = lerp(j + 1); vs.pf[p] = N[j + 2]; }
  G.time = La[1] / 10; G.phase = La[2]; G.score[0] = La[3]; G.score[1] = La[4]; G.cd = La[5];
  // my own player answers the stick at once; the host's version pulls it back into line
  const me = La[11], j = sim.SNAP_P + me * 3, ax = La[j] / 100, az = La[j + 1] / 100, st = La[j + 2] & 7, pr = G.pred;
  const m = Math.hypot(mx, mz);
  // (not while the host is moving him for me: meeting a pass, chasing with sprint held, going for a loose ball)
  const ownerTeam = La[9] >= 0 ? ((La[9] / 11) | 0) : -1, auto = La[9] < 0 || (r.spr && ownerTeam !== G.my);
  if (pr.id !== me || st !== 0 || G.phase !== 1 || m < 0.15 || auto || (r.chg && !pr.live)) { pr.lk = null; pr.id = me; pr.x = vs.px[me]; pr.z = vs.pz[me]; pr.vx = pr.vz = 0; pr.live = false; }
  else {
    if (!pr.live) { pr.x = ax; pr.z = az; pr.live = true; }
    const sp = G.speeds[me]; pr.nim = sp[2]; const has = La[9] === me, n = Math.max(1e-6, m);
    const [dx, dz, mm] = sim.aimLock(pr, has && (r.chg || now < G.kickT), mx / n, mz / n, m, dt);      // while a kick is being asked for the stick aims the ball, not the player
    sim.drive(pr, dx, dz, mm, r.spr, has, sp[0], sp[1], La[j + 2] & 128 ? 0.8 : 1, dt);
    pr.x += pr.vx * dt; pr.z += pr.vz * dt;
    const ex = ax - pr.x, ez = az - pr.z, e = Math.hypot(ex, ez);
    if (e > 3.5) { pr.x = ax; pr.z = az; } else { const c = 1 - Math.exp(-dt * 4); pr.x += ex * c; pr.z += ez * c; }
    const v = Math.hypot(pr.vx, pr.vz);
    if (v > 0.8) { pr.fx = pr.vx / v; pr.fz = pr.vz / v; }
    const ox = vs.bx - vs.px[me], oz = vs.bz - vs.pz[me];
    vs.px[me] = pr.x; vs.pz[me] = pr.z; vs.pf[me] = (vs.pf[me] & ~(8 | 16)) | (pr.fx > 0 ? 8 : 0) | (v > 1 ? 16 : 0);
    if (vs.owner === me) { vs.bx = pr.x + ox; vs.bz = pr.z + oz; vs.by = 0; }
  }
}

// ------------------------------------------------------------------ on-screen information
function drawMini() {
  const c = $('#mini'), g = c.getContext('2d'), W = c.width, H = c.height, m = 6, w = W - 2 * m, h = H - 2 * m, vs = G.vs, mir = vs.flip;
  const X = (x) => m + (mir ? sim.L - x : x) / sim.L * w, Y = (z) => m + (1 - (mir ? sim.Wd - z : z) / sim.Wd) * h;
  g.clearRect(0, 0, W, H); g.fillStyle = 'rgba(30,62,22,.62)'; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 2; g.strokeRect(m, m, w, h);
  g.beginPath(); g.moveTo(m + w / 2, m); g.lineTo(m + w / 2, m + h); g.stroke();
  g.beginPath(); g.arc(m + w / 2, m + h / 2, 9.15 / 105 * w, 0, 7); g.stroke();
  for (const x of [m, m + w - w * (16.5 / 105)]) g.strokeRect(x, m + h * (13.84 / 68), w * (16.5 / 105), h * (40.32 / 68));
  for (let i = 0; i < 22; i++) {
    if ((vs.pf[i] & 7) === sim.OUT) continue;
    const mine = ((i / 11) | 0) === G.my, x = X(vs.px[i]), y = Y(vs.pz[i]);
    g.beginPath();
    if (mine) { g.arc(x, y, 7.5, 0, 7); g.fillStyle = i === vs.ctrl ? '#27f0dc' : '#fff'; g.fill(); g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 1.5; g.stroke(); }
    else { g.moveTo(x, y - 9.5); g.lineTo(x + 9.5, y + 7.5); g.lineTo(x - 9.5, y + 7.5); g.closePath(); g.fillStyle = '#15203c'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
  }
  const bx = X(vs.bx), by = Y(vs.bz);
  for (const [lw, col] of [[9, '#1c1600'], [4.5, '#ffe21c']]) { g.strokeStyle = col; g.lineWidth = lw; const q = lw > 5 ? 11.5 : 9.5; g.beginPath(); g.moveTo(bx - q, by); g.lineTo(bx + q, by); g.moveTo(bx, by - q); g.lineTo(bx, by + q); g.stroke(); }
}

let H = {};
const text = (id, v) => { if (H[id] !== v) { H[id] = v; $(id).textContent = v; } };
const flag = (id, cls, on) => { const k = id + cls; if (H[k] !== on) { H[k] = on; $(id).classList.toggle(cls, on); } };
const put = (id, p, dx = '-50%', dy = '-100%') => { const el = $(id), on = !!p; if (H[id + 'v'] !== on) { H[id + 'v'] = on; el.style.visibility = on ? 'visible' : 'hidden'; } if (p) el.style.transform = `translate(${p.x}px,${p.y}px) translate(${dx},${dy})`; };
function resetHud() { H = {}; for (const id of ['#goal', '#lower', '#bigno', '#pause', '#board', '#call', '#note', '#rlabel']) $(id).classList.add('hidden'); $('#game').classList.add('pre'); $('#gauge').classList.remove('on'); text('#clock', '00:00'); text('#sc0', '0'); text('#sc1', '0'); }

// Played with a keyboard the touch controls are out of sight; a finger on the screen brings them back.
let keyboard = false;
function setKeyboard(v) { if (keyboard !== v) { keyboard = v; $('#app').classList.toggle('kb', v); } }
// the keys that set off each playstyle
const KEYS_FOR = { ld: 'D', pw: 'C+D', fi: 'Z+D', ch: 'Q+D', db: 'D', ac: 'D', hd: 'D', tk: 'S', pi: 'Z+S', in: 'W', lb: 'Q+W', wh: 'A', ra: 'E', tr: 'Shift', qs: 'E', an: 'Space', br: 'Space 꾹', sl: 'A' };
// the name under a player, with his playstyle in the colour of the move
function nameTag(id, i) {
  const kb = id === '#tagname' && keyboard; if (H[id] === i + (kb ? 'k' : '')) return; H[id] = i + (kb ? 'k' : ''); const el = $(id);
  el.firstElementChild.textContent = G.names[(i / 11) | 0][i % 11]; el.lastElementChild.replaceChildren(...DB.byId.get(G.teams[(i / 11) | 0].m[i % 11]).sks.map((k) => { const e = document.createElement('i'); e.textContent = k.p + (kb && KEYS_FOR[k.c] ? '  ' + KEYS_FOR[k.c] : ''); e.style.background = typeColor(k.t); return e; }));
}
// The button that sets off the move of the player under the thumb: [mode, button, direction ('' = just press)]
const SPOT = {
  ld: [['atk', 'b3', ''], ['fk', 'b3', '']], pw: [['atk', 'b3', 'r'], ['fk', 'b3', 'r']], fi: [['atk', 'b3', 'd'], ['fk', 'b3', 'd']], ch: [['atk', 'b3', 'u'], ['fk', 'b3', 'u']], db: [['fk', 'b3', ''], ['pk', 'b3', ''], ['ck', 'b3', '']], ac: [['air', 'b3', '']], hd: [['air', 'b3', '']],
  tk: [['atk', 'b1', ''], ['fk', 'b1', '']], pi: [['atk', 'b1', 'l'], ['fk', 'b1', 'l']], in: [['atk', 'b2', ''], ['fk', 'b2', '']], lb: [['atk', 'b2', 'u'], ['fk', 'b1', 'u']], wh: [['ck', 'b3', ''], ['wide', 'b1', 'u']],
  ra: [['atk', 'bS', '']], tr: [['atk', 'bS', 'u']], qs: [['atk', 'bS', ''], ['def', 'bS', '']], an: [['def', 'bS', '']], br: [['def', 'bS', 'l']], sl: [['def', 'b3', '']],
};
function hint(mode, me) {
  const vs = G.vs, gx = G.my === 0 ? sim.L : 0, on = {}; let key = '';
  if (me >= 0 && ((me / 11) | 0) === G.my) {
    const deep = Math.abs(gx - vs.px[me]) / sim.K, side = Math.abs(vs.pz[me] - sim.Wd / 2) / sim.K, own = deep > 52.5;
    for (const k of DB.byId.get(G.teams[G.my].m[me % 11]).sks) {
      const hit = (SPOT[k.c] || []).find(([m, b]) => (m === 'air' ? mode === 'atk' && vs.owner < 0 && vs.by > 0.6 && !own : m === 'wide' ? mode === 'atk' && deep < 34 && side > 13 : m === mode && !(b === 'b3' && m === 'atk' && own) && !(b === 'b3' && m === 'fk' && G.set !== 1)));
      if (hit && !on[hit[1]]) { on[hit[1]] = { k, d: hit[2] }; key += k.m + hit[1] + hit[2]; }
    }
  }
  if (H.hint === key) return; H.hint = key;
  for (const b of ['b1', 'b2', 'b3', 'bS']) { const el = $('#' + b), q = on[b], c = el.querySelector('.mvc'); el.classList.toggle('sk1', !!q); c.className = 'mvc' + (q ? ' at' + (q.d || 'c') : ''); if (q) { el.style.setProperty('--s', typeColor(q.k.t)); c.textContent = q.k.n; } }
}

function hud(now) {
  const vs = G.vs, my = G.my, gs = Math.floor(Math.max(0, sim.MATCH_SECONDS - G.time) * (5400 / sim.MATCH_SECONDS));
  const gold = G.S && G.S.gg; if (gold) text('#clock', '골든골'); else text('#clock', String(Math.floor(gs / 60)).padStart(2, '0') + ':' + String(gs % 60).padStart(2, '0'));
  text('#sc0', G.score[my]); text('#sc1', G.score[1 - my]); text('#ls0', G.score[my]); text('#ls1', G.score[1 - my]);
  text('#ping', net && net.rtt ? Math.round(net.rtt) + 'ms' : '');
  // count-down, half time and full time use the strip at the bottom
  const counting = G.phase === 0 && G.cd > 0, brk = G.phase === 5, end = G.phase === 4;
  flag('#game', 'pre', counting || brk || end || G.phase === 2);
  flag('#bigno', 'hidden', !counting); if (counting) text('#bigno', G.cd);
  flag('#lower', 'hidden', !(counting || brk || end)); text('#lsub', brk ? '전반 종료' : end ? '경기 종료' : gold ? '골든골' : gs < 60 ? '포켓 스타디움' : '후반 시작');
  // goal
  const cele = G.phase === 2 && now - G.goalAt > 500 && !G.replay;
  flag('#rlabel', 'hidden', !G.replay); if (!G.intro) { const canSkip = G.replay || (brk && !G.over); flag('#skip', 'hidden', !canSkip); if (canSkip) text('#skip', G.rSkip && G.role !== 'solo' ? '» 1/2' : '»'); }
  // the whistle
  const wh = G.phase === 6; flag('#call', 'hidden', !wh);
  if (wh) { const c = G.call || { text: ['프리킥', '프리킥', '프리킥', '페널티킥', '코너킥', '스로인', '골킥'][G.set] || '프리킥', who: '', card: '' }; text('#ctext', c.text); text('#cwho', c.card ? c.who : ''); if (H.card !== c.card) { H.card = c.card; $('#ccard').className = 'ccard ' + c.card; } } else G.call = null;
  const nt = G.note && now - G.note.t < 1600 && G.phase === 1; flag('#note', 'hidden', !nt); if (nt) { text('#ntext', G.note.s); flag('#ncard', 'hidden', !G.note.y); }
  vs.cele = cele ? G.scorer : -1;
  if (cele && G.goalCard !== G.goalAt) {
    G.goalCard = G.goalAt; const s = G.scorer, t = s >= 0 ? (s / 11) | 0 : G.goalTeam, id = s >= 0 ? G.teams[t].m[s % 11] : aceOf(G.teams[t]);
    $('#gimg').src = img(id); $('#gimg').style.visibility = s >= 0 ? 'visible' : 'hidden'; $('#goal').classList.toggle('op', G.goalTeam !== my);
  }
  flag('#goal', 'hidden', !cele);
  // names and the gauge belong to the feet, the marker floats over the head
  const inPlay = G.phase === 1 || G.phase === 0 || G.phase === 3 || G.phase === 7 || G.phase === 8, me = vs.ctrl, fm = me >= 0 && inPlay ? view.footOf(me) : null, fo = vs.opc >= 0 && inPlay ? view.footOf(vs.opc) : null;
  put('#tag', fm ? view.headOf(me) : null);
  put('#tag2', vs.press >= 0 && inPlay && view.footOf(vs.press) ? view.headOf(vs.press) : null);          // the team-mate who is pressing for me
  for (let i = 0; i < 3; i++) { const q = G.mv[i], on = q.m && now - q.t < 1100 && !G.replay, h = on && view.footOf(q.id) ? view.headOf(q.id) : null; if (h) { text('#mv' + i, q.m.n); if (H['mc' + i] !== q.m.t) { H['mc' + i] = q.m.t; $('#mv' + i).style.background = typeColor(q.m.t); } h.y -= Math.min(1, (now - q.t) / 140) * 8 + 8; } put('#mv' + i, h); }
  const ga = pad.gauge(now); if (ga && ga.live) G.kicker = me; const gf = ga && G.kicker >= 0 && inPlay ? view.footOf(G.kicker) : null;
  flag('#gauge', 'on', !!gf);
  if (gf) { put('#gauge', gf, '-50%', '0'); const st = $('#gauge').firstChild.style; st.clipPath = `inset(0 ${(100 - ga.v * 100).toFixed(1)}% 0 0)`; st.background = ga.v < 0.2 ? '#4fe02a' : ga.v < 0.52 ? '#b4f02a' : ga.v < 0.66 ? '#f2e01f' : ga.v < 0.8 ? '#f6a51c' : ga.v < 0.92 ? '#ff6a1c' : '#ff2f24'; }
  if (fm) { nameTag('#tagname', me); if (gf && G.kicker === me) fm.y += view.h * 0.026; }
  if (fo) nameTag('#opname', vs.opc);
  put('#tagname', fm, '-50%', '0'); const near = fm && fo && Math.abs(fm.x - fo.x) < view.h * 0.16 && Math.abs(fm.y - fo.y) < view.h * 0.085; put('#opname', near ? view.headOf(vs.opc) : fo, '-50%', near ? '-100%' : '0');   // the two names never cover each other
  if (vs.owner >= 0) G.lastTeam = (vs.owner / 11) | 0;
  // what the buttons do right now
  const mineX = my === 1 ? sim.L - vs.bx : vs.bx;
  let mode = 'none'; if (G.phase === 0) { if (G.cd === -1 - my) mode = 'ko'; } else if (G.phase === 1) mode = vs.owner === my * 11 && (vs.pf[vs.owner] & 7) === sim.HOLD ? 'gk' : G.lastTeam === my ? 'atk' : 'def';
  else if (G.phase === 7 || G.phase === 8) { G.lastTeam = G.setTeam; mode = G.phase === 8 ? (G.setTeam === my ? 'pk' : 'pkd') : G.setTeam === my ? (G.set === 4 ? 'ck' : G.set === 5 ? 'ti' : G.set === 6 ? 'gk' : 'fk') : 'none'; }
  pad.setMode(mode, mode === 'fk' ? G.set !== 1 : mode === 'atk' && mineX < sim.L / 2);
  // free kicks in range and penalties: a closer camera, and a mark in the goal where the stick is pointing
  vs.target = null; const gx = G.setTeam === 0 ? sim.L : 0;
  if (mode === 'pk' || mode === 'pkd' || (mode === 'fk' && G.set === 1)) { const f = vs.flip ? -1 : 1, ex = gx - vs.bx, ez = mode === 'fk' ? sim.Wd / 2 - vs.bz : 0, en = Math.hypot(ex, ez) || 1, side = vs.aim ? sim.goalSide(ex / en, ez / en, vs.aim.mx * f, vs.aim.mz * f) : 0; if (side || mode !== 'fk') vs.target = { x: gx, y: side ? 1.7 : 2.0, z: sim.Wd / 2 + side * (mode === 'fk' ? 2.85 : 2.6) * sim.K }; }
  if (mode === 'ck') { const q = sim.ckSpot(G.setTeam, vs.bz, sim.ckZone(vs.aim ? vs.aim.mz * (vs.flip ? -1 : 1) : 0, vs.bz)); vs.target = { x: q.x, y: 1.4, z: q.z }; }
  if (G.phase === 7 && G.set === 4) vs.sp = { x: gx + (G.setTeam === 0 ? -13 : 13) * sim.K, z: sim.Wd / 2 + (vs.bz - sim.Wd / 2) * 0.2, d: 158, until: now + 1300 };   // the whole penalty area
  // free kicks anywhere near the goal and penalties are taken from behind the ball; a shot is watched from there until it is over
  if (G.phase === 8 || (G.phase === 7 && (G.set === 1 || (G.set === 2 && Math.hypot(gx - vs.bx, sim.Wd / 2 - vs.bz) < 50 * sim.K)))) { if (!vs.behind) vs.behind = { x: vs.bx, z: vs.bz, gx }; G.behindTill = now + 150; }
  else if (vs.behind) { if (vs.owner >= 0 && G.phase === 1) G.behindTill = Math.min(G.behindTill, now + 450); if (now > G.behindTill || (G.phase !== 1 && G.phase !== 2 && G.phase !== 3)) vs.behind = null; }
  if (vs.sp && now > vs.sp.until) vs.sp = null;
  flag('#game', 'behind', !!vs.behind);
  // the press button is on: show who is closing the ball down
  vs.press = -1;
  if (mode === 'def' && G.prs && vs.owner >= 0 && ((vs.owner / 11) | 0) !== my) {
    let bd = 1e9; for (let i = 1; i < 11; i++) { const q = my * 11 + i, d = Math.hypot(vs.px[q] - vs.px[vs.owner], vs.pz[q] - vs.pz[vs.owner]); if (q !== vs.ctrl && (vs.pf[q] & 7) === 0 && d < bd) { bd = d; vs.press = q; } }
  }
  hint(mode, me);
  drawMini();
}

function frame(now) {
  if (!G) return;
  raf = requestAnimationFrame(frame);
  if (!G.ready) return;
  const dt = Math.min(0.1, (now - G.last) / 1000); G.last = now;
  if (G.intro) { const s = G.scene; if (s && s.k === 'search') view.lobby('search', s.ace, now, dt); else if (s) view.intro(s.k, s.side, Math.min(1, (now - s.t0) / s.ms), now, dt); return; }
  if (G.role === 'solo' && !$('#pause').classList.contains('hidden')) { // the menu stops the match (not against a person: the other side plays on)
    if (!G.stopAt) { G.stopAt = now; snd.crowdHush(); }
    view.draw(G.shown || G.vs, 0, G.stopAt); return;
  }
  if (G.stopAt) { const d = now - G.stopAt; G.stopAt = 0; pad.reset(); G.goalAt += d; if (G.endAt) G.endAt += d; if (G.note) G.note.t += d; for (const q of G.mv) q.t += d; for (const q of G.rec) q.t += d; if (G.vs.sp) G.vs.sp.until += d; }      // clocks that run on real time
  const r = pad.read(); G.prs = r.prs;
  if (G.vs.behind && (G.phase === 7 || G.phase === 8)) { // seen from behind the kicker: up is toward the goal, left and right are left and right of it
    const q = G.vs.behind, f = G.vs.flip ? -1 : 1; let ux = (q.gx - q.x) * f, uz = (sim.Wd / 2 - q.z) * f; const n = Math.hypot(ux, uz) || 1; ux /= n; uz /= n;
    const mx = r.mz * ux + r.mx * uz, mz = r.mz * uz - r.mx * ux; r.mx = mx; r.mz = mz;
  }
  G.vs.aim = r;
  if (G.S) hostFrame(dt, r); else guestFrame(now, dt, r);
  const again = record(now); listen();
  hud(now);
  G.shown = again; view.draw(again || G.vs, dt, now);
  if (G.phase === 4 && !G.over) { if (!G.endAt) G.endAt = now + 2200; else if (now > G.endAt) finish(''); }
  if (net && G.role !== 'solo' && !G.over && now - G.lastNet > 6000) finish('연결이 끊겼습니다');   // nothing heard from the other side
}

// The last few seconds are kept so that a goal can be shown again from close by.
const BEFORE = 3600, AFTER = 700, SLOW = 0.75;
function record(now) {
  const vs = G.vs, R = G.rec, ph = G.phase;
  if (ph === 2 && G.lastPh !== 2) { if (now - G.goalAt > 1500) { G.goalAt = now; G.scorer = -1; G.goalTeam = vs.bx > sim.L / 2 ? 0 : 1; } G.rSkip = false; }
  if (ph === 5) { if (G.lastPh !== 5) G.rSkip = false; if (G.rSkip && G.frames % 15 === 0) pad.acts.push('K'); }
  G.lastPh = ph; G.replay = false; G.frames++;
  if (ph === 0 || ph === 5 || ph === 6) { R.length = 0; return null; }
  const t0 = G.goalAt + sim.CELEBRATE * 1000;
  if (ph !== 2 || now < G.goalAt + AFTER) {
    R.push({ t: now, bx: vs.bx, by: vs.by, bz: vs.bz, fx: vs.fx, owner: vs.owner, px: vs.px.slice(), pz: vs.pz.slice(), pf: vs.pf.slice() });
    while (R.length && R[0].t < now - BEFORE - AFTER - 300) R.shift();
  } else if (now >= t0 && R.length > 10) {
    G.replay = true; if (G.rSkip && G.frames % 15 === 0) pad.acts.push('K');
    const t = Math.min(R[R.length - 1].t, Math.max(R[0].t, G.goalAt - BEFORE) + (now - t0) * SLOW);
    let i = G.ri || 0; if (i >= R.length || R[i].t > t) i = 0; while (i < R.length - 2 && R[i + 1].t <= t) i++; G.ri = i;
    const A = R[i], B = R[i + 1], k = Math.min(1, Math.max(0, (t - A.t) / Math.max(1, B.t - A.t))), q = G.rvs || (G.rvs = { px: new Float32Array(22), pz: new Float32Array(22), pf: new Uint16Array(22) }), mix = (a, b) => a + (b - a) * k;
    q.bx = mix(A.bx, B.bx); q.by = mix(A.by, B.by); q.bz = mix(A.bz, B.bz); q.fx = A.fx; q.owner = A.owner; q.ctrl = -1; q.cele = -1; q.aim = null; q.press = -1; q.flip = vs.flip; q.behind = null; q.target = q.sp = null; q.replay = { x: G.goalTeam === 0 ? sim.L : 0 };
    for (let j = 0; j < 22; j++) { const far = Math.abs(A.px[j] - B.px[j]) + Math.abs(A.pz[j] - B.pz[j]) > 5; q.px[j] = far ? A.px[j] : mix(A.px[j], B.px[j]); q.pz[j] = far ? A.pz[j] : mix(A.pz[j], B.pz[j]); q.pf[j] = A.pf[j]; }
    return q;
  }
  return null;
}

function finish(why) {
  if (!G || G.over) return;
  G.over = true; G.skip(); snd.crowdStop(); $('#pause').classList.add('hidden');
  const a = G.score[G.my], b = G.score[1 - G.my], res = a > b ? 'w' : a < b ? 'l' : 'd';
  text('#r0', a); text('#r1', b);
  text('#rtext', why || (res === 'w' ? '승리' : res === 'l' ? '패배' : '무승부'));
  if (!why && G.role !== 'solo') { const rec = store.get('pokesoccer.record', { w: 0, d: 0, l: 0, last: [] }); rec[res] = (rec[res] | 0) + 1; rec.last = (Array.isArray(rec.last) ? rec.last : []).concat(res).slice(-5); store.set('pokesoccer.record', rec); }
  text('#rrank', '');
  if (G.ranked && !G.intro && (!why || why === '상대가 나갔습니다')) { const q = settle(G.ranks[1 - G.my], why || res === 'w' ? 1 : res === 'd' ? 0.5 : 0); text('#rrank', `${tier(q.r)} ${q.r} (${q.d < 0 ? '−' : '+'}${Math.abs(q.d)})`); }
  if (G.cup && !why) { cupResult(G.cup, [a, b], power); text('#rrank', G.cup.out ? ROUNDS[G.cup.res.findIndex((r, k) => G.cup.rounds[k][0] === 0 && r[0][0] < r[0][1])] + ' 탈락' : cupDone(G.cup) ? '우승!' : ROUNDS[cupRound(G.cup)] + ' 진출'); }
  const st = G.stats, el = $('#rstats'); el.replaceChildren();
  if (st) {
    const m = G.my, v = (k, t) => +st[k][t] || 0, pc = (x, y) => (y ? Math.round(100 * x / y) : 0), P = v(2, 0) + v(2, 1);
    const rows = [['슛(유효)', [0, 1].map((t) => v(0, t)), [0, 1].map((t) => `${v(0, t)}(${v(1, t)})`)], ['볼 점유율', [0, 1].map((t) => pc(v(2, t), P)), null, '%'], ['패스 성공률', [0, 1].map((t) => pc(v(4, t), v(3, t))), null, '%'], ['태클 성공', [0, 1].map((t) => v(5, t))], ['패스 차단', [0, 1].map((t) => v(6, t))], ['선방', [0, 1].map((t) => v(7, t))], ['파울', [0, 1].map((t) => v(8, t))], ['경고 / 퇴장', [0, 1].map((t) => v(9, t) + v(10, t)), [0, 1].map((t) => `${v(9, t)} / ${v(10, t)}`)], ['오프사이드', [0, 1].map((t) => v(11, t))]];
    el.innerHTML = rows.map(([n, x, s, u]) => { const mx = Math.max(1, x[0], x[1]), f = (t) => (s ? s[t] : x[t] + (u || '')); return `<div><i style="--w:${Math.round(100 * x[m] / mx)}%"></i><b>${f(m)}</b><span>${n}</span><b>${f(1 - m)}</b><i style="--w:${Math.round(100 * x[1 - m] / mx)}%"></i></div>`; }).join('');
  }
  show('result'); saveSoon();
}

function leave() { snd.crowdStop();
  cancelAnimationFrame(raf); clearInterval(searchT);
  if (G) G.skip(); const cup = !!(G && G.cup), room = !!(G && G.role !== 'solo' && !G.ranked);
  if (G && !G.over && G.ranked && !G.intro) settle(G.ranks[1 - G.my], 0);   // walking out of a ranked match is a defeat
  if (net) { const n = net; net = null; if (G && !G.over) n.send(['bye']); n.on.closed = () => {}; setTimeout(() => n.close(), G && !G.over ? 150 : 0); }
  if (wake) { try { wake.release(); } catch (e) { /* ignore */ } wake = null; }
  if (pad) pad.reset();
  G = null; home(); if (cup) openCup(); else if (room) openRoomScreen();
}

async function boot() {
  fitGame(); addEventListener('resize', fitGame);
  try { await loadData(); } catch (e) { show('lineup'); $('#lpitch').textContent = '포켓몬 자료를 불러오지 못했습니다'; return; }
  sim.setTypeChart(DB.chart);
  pad = new Pad(() => gameRot); try { view = new View($('#cv'), DB); } catch (e) { view = null; }       // no 3D right now: the first screens still work
  fitGame();
  initLineup(home);
  $('#nick').addEventListener('change', () => { const n = cleanName($('#nick').value); store.set('pokesoccer.name', n); $('#nick').value = n; saveSoon(); });
  initLogin(); $('#nick').addEventListener('blur', () => setTimeout(fitGame, 300));
  initHowto();
  $('#toteam').onclick = editTeam; initRoom(); const ply = $('#plays'); $('#play').onclick = () => { if (FAST) { start(false); return; } if (!isFull()) { editTeam(); return; } lvl.classList.add('hidden'); ply.classList.toggle('hidden'); }; $('#pranked').onclick = () => { ply.classList.add('hidden'); start(false); }; $('#pfriend').onclick = () => { ply.classList.add('hidden'); openRoomScreen(); }; const lvl = $('#levels'); // practice: pick a level first
  $('#solo').onclick = () => { if (FAST) { start(true, Number(QS.get('lv') || 1)); return; } if (!isFull()) { editTeam(); return; } lvl.classList.toggle('hidden'); };
  $('#pcup').onclick = () => { lvl.classList.add('hidden'); openCup(); }; $('#cclose').onclick = () => $('#cup').classList.add('hidden');
  lvl.querySelectorAll('button:not(#pcup)').forEach((b, i) => { b.onclick = () => { lvl.classList.add('hidden'); start(true, i); }; });
  $('#home').addEventListener('pointerdown', (e) => { if (!e.target.closest('#levels, #solo')) lvl.classList.add('hidden'); if (!e.target.closest('#plays, #play')) ply.classList.add('hidden'); });
  $('#mcancel').onclick = leave; $('#again').onclick = leave; $('#quit').onclick = leave;
  // the space bar presses whatever leads on: carry on, next, skip
  const space = (e) => {
    if (e.code !== 'Space' || e.target.tagName === 'INPUT') return; e.preventDefault(); if (e.type === 'keyup' || e.repeat) return;
    const b = ['#resume', '#again', '#skip'].map($).find((x) => !x.classList.contains('hidden') && x.offsetParent !== null); if (b) b.click();
  };
  addEventListener('keydown', space); addEventListener('keyup', space);
  setKeyboard(matchMedia('(pointer: fine)').matches);
  addEventListener('keydown', (e) => { if (e.target.tagName !== 'INPUT') setKeyboard(true); }, true); addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') setKeyboard(false); }, true);
  // sound and vibration
  const lab = () => { $$('.sndb').forEach((b) => { b.textContent = snd.soundOn() ? '소리 켬' : '소리 끔'; b.classList.toggle('off', !snd.soundOn()); }); $$('.bzb').forEach((b) => { b.textContent = snd.buzzOn() ? '진동 켬' : '진동 끔'; b.classList.toggle('off', !snd.buzzOn()); b.classList.toggle('hidden', !snd.canBuzz()); }); };
  $$('.sndb').forEach((b) => { b.onclick = () => { snd.setSound(!snd.soundOn()); lab(); }; }); $$('.bzb').forEach((b) => { b.onclick = () => { snd.setBuzz(!snd.buzzOn()); lab(); }; }); lab();
  addEventListener('pointerdown', () => snd.wakeSound(), true); addEventListener('pointerup', () => snd.wakeSound(), true); addEventListener('click', (e) => { if (e.target.closest('button')) snd.tap(); }, true);
  $('#menu').onclick = () => $('#pause').classList.remove('hidden'); $('#resume').onclick = () => $('#pause').classList.add('hidden');
  $('#skip').onclick = () => { if (G && !G.intro && (G.replay || G.phase === 5)) { if (!G.rSkip) { G.rSkip = true; pad.acts.push('K'); } return; } if (!G || !G.intro || G.skipMe) return; G.skipMe = true; if (net) net.send(['skip']); trySkip(); };
  home();
  // a new version comes in by itself, but never during a match, a search, a login, or while a team is being put together
  const open = (id) => !$(id).classList.contains('hidden');
  const back = initUpdate(() => !G && !net && open('#home') && !open('#namebox') && !open('#howto') && !$('#acct').disabled && !(document.activeElement && document.activeElement.tagName === 'INPUT'), () => (open('#cup') ? 'cup' : open('#room') ? 'room' : ''));
  if (back === 'cup') openCup(); else if (back === 'room') openRoomScreen();
}
window.__dbg = { get G() { return G; }, get pad() { return pad; }, get net() { return net; } };   // for automated tests
boot();
