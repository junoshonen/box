// Team building: the eleven on the pitch, seven substitutes, the tactics. Tapping a Pokémon shows his card.
import { DB, img, typeName, typeColor } from './data.js?v=38';
import { FORMATIONS, FORMATION_NAMES } from './formations.js?v=38';
import { LEVELS, card, ovr, seg, skillTags } from './card.js?v=38';
import { PLAY_GROUP } from './skills.js?v=38';

const $ = (s) => document.querySelector(s), KEY = 'pokesoccer.lineup.v1', BENCH = 7, level = (v) => ([0, 1, 2].includes(v) ? v : 1);
const blank = () => ({ f: '4-4-2', m: Array(11).fill(null), b: Array(BENCH).fill(null), press: 1, line: 1 });
let state = blank(), slot = -1, sel = -1, move = -1, onStart = null;      // places: 0–10 on the pitch, 11–17 on the bench · sel: whose card is open · move: who is changing places

export const isFull = () => !state.m.some((x) => !x);
export const getLineup = () => ({ ...state, m: state.m.slice(), b: state.b.slice() });
export function drawLineup() { sel = move = -1; draw(); }

const at = (i) => (i < 11 ? state.m[i] : state.b[i - 11]), roleAt = (i) => (i < 11 ? FORMATIONS[state.f][i].r : '');
const put = (i, id) => { if (i < 11) state.m[i] = id; else state.b[i - 11] = id; };
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ } }
const draw = () => { renderForms(); renderPitch(); renderSide(); };
const el = (tag, cls, t) => { const e = document.createElement(tag); if (cls) e.className = cls; if (t !== undefined) e.textContent = t; return e; };

function tap(i) {
  if (move >= 0) { if (move !== i) { const a = at(move); put(move, at(i)); put(i, a); save(); } sel = move = -1; draw(); return; }
  if (!at(i)) { openPicker(i); return; }
  sel = sel === i ? -1 : i; draw();
}

function renderForms() {
  $('#forms').replaceChildren(...FORMATION_NAMES.map((name) => { const b = el('button', 'form' + (name === state.f ? ' on' : ''), name); b.onclick = () => { state.f = name; save(); draw(); }; return b; }));
  const on = state.m.map((id, i) => (id ? ovr(id, roleAt(i)) : 0)).filter(Boolean); $('#tovr').textContent = on.length ? Math.round(on.reduce((a, v) => a + v, 0) / on.length) : '-';
}

// one place: a ring with the Pokémon, his name, and on the pitch his skills
function place(i) {
  const id = at(i), b = el('button', 'slot' + (id ? ' full' : '') + (sel === i || move === i ? ' sel' : '')), ring = el('div', 'ring'), nm = el('div', 'nm');
  if (id) { const im = el('img'); im.src = img(id); im.alt = ''; ring.append(im); nm.textContent = DB.byId.get(id).n; } else ring.textContent = '+';
  b.append(ring, nm); if (id && i < 11) b.append(...skillTags(DB.byId.get(id))); b.onclick = () => tap(i); return b;
}

function renderPitch() {
  const port = innerHeight > innerWidth, pitch = $('#lpitch'); $('#lineup').classList.toggle('port', port);
  const S = FORMATIONS[state.f].map((s, i) => { const b = place(i), along = Math.min(1, s.u / 0.7); return { b, x: port ? 11 + s.v * 78 : 6 + along * 86, y: port ? 90 - along * 80 : 86 - s.v * 76 }; });      // our half is spread over the whole diagram
  pitch.replaceChildren(...S.map((s) => s.b)); const W = pitch.clientWidth, H = pitch.clientHeight; if (!W) return;
  // whoever would cover another one moves aside a little
  for (const s of S) { s.w = Math.max(...[...s.b.children].map((c) => c.offsetWidth)); s.h = s.b.offsetHeight; s.top = -parseFloat(getComputedStyle(s.b).marginTop); s.px = s.x / 100 * W; s.py = s.y / 100 * H; }
  for (let n = 0; n < 60; n++) {
    let any = false;
    for (let a = 0; a < 11; a++) for (let c = a + 1; c < 11; c++) {
      const p = S[a], q = S[c], dx = q.px - p.px, dy = q.py - q.top - (p.py - p.top), ox = (p.w + q.w) / 2 + 2 - Math.abs(dx), oy = (dy > 0 ? p.h : q.h) + 1 - Math.abs(dy); if (ox <= 0 || oy <= 0) continue; any = true;
      if (oy < ox * 1.4) { const m = oy / 2 * (dy > 0 ? 1 : -1); p.py -= m; q.py += m; } else { const m = ox / 2 * (dx > 0 ? 1 : -1); p.px -= m; q.px += m; }
    }
    for (const s of S) { s.px = Math.max(s.w / 2 + 2, Math.min(W - s.w / 2 - 2, s.px)); s.py = Math.max(s.top + 2, Math.min(H - s.h + s.top - 2, s.py)); }
    if (!any) break;
  }
  for (const s of S) { s.b.style.left = s.px / W * 100 + '%'; s.b.style.top = s.py / H * 100 + '%'; }
}

function renderSide() {
  const box = $('#lside');
  if (sel >= 0 && move < 0 && at(sel)) {
    const c = card(at(sel), roleAt(sel)), bt = el('div', 'lbtn'), add = (t, f, cls = '') => { const b = el('button', cls, t); b.onclick = f; bt.append(b); };
    add('포켓몬 바꾸기', () => openPicker(sel), 'pri'); add('자리 바꾸기', () => { move = sel; draw(); }); if (sel > 10) add('빼기', () => { put(sel, null); sel = -1; save(); draw(); }); add('닫기', () => { sel = -1; draw(); });
    box.replaceChildren(c, bt); return;
  }
  const set = (k) => (v) => { state[k] = v; save(); renderSide(); }, bn = el('div', 'bench'); for (let j = 0; j < BENCH; j++) bn.append(place(11 + j));
  const empty = state.m.concat(state.b).some((x) => !x), fill = el('button', 'fillb', '빈자리 채우기'); fill.onclick = () => { fillUp(); draw(); };
  box.replaceChildren(...(move >= 0 ? [] : [seg('압박', LEVELS, state.press, set('press')), seg('수비 라인', LEVELS, state.line, set('line'))]), el('h4', '', move >= 0 ? '바꿀 자리를 누르세요' : '교체 선수'), bn, ...(empty && move < 0 ? [fill] : []));
}

// Empty places get Pokémon whose skill suits the place, about as good as the others.
const FITS = { GK: [4], DF: [3], MF: [1, 2], FW: [0, 2] }, SUBS = ['FW', 'FW', 'MF', 'MF', 'DF', 'DF', 'GK'], sum = (m) => m.s.reduce((a, c) => a + c, 0);
function fillUp() {
  const used = new Set(state.m.concat(state.b).filter(Boolean)), have = [...used].map((id) => sum(DB.byId.get(id))), mean = have.length ? have.reduce((a, c) => a + c, 0) / have.length : 500;
  for (let i = 0; i < 11 + BENCH; i++) if (!at(i)) {
    const r = i < 11 ? roleAt(i) : SUBS[i - 11], fit = DB.mons.filter((m) => !used.has(m.id) && m.sks.some((k) => FITS[r].includes(PLAY_GROUP(k.c)))); let near = fit.filter((m) => Math.abs(sum(m) - mean) < 60); if (near.length < 5) near = fit;
    const m = near[(Math.random() * near.length) | 0]; used.add(m.id); put(i, m.id);
  }
  save();
}

// ---------------------------------------------------------------- picker
const info = (id) => { const same = $('#pinfo').dataset.id === String(id); if (same) return; $('#pinfo').dataset.id = id; $('#pinfo').replaceChildren(...(id ? [card(id, roleAt(slot))] : [])); };
function cell(m) {
  const b = el('button', 'cell'), im = el('img'), ty = el('div', 'ty'); im.loading = 'lazy'; im.src = img(m.id); im.alt = '';
  for (const t of m.t) { const i = el('i', '', typeName(t)); i.style.background = typeColor(t); ty.append(i); }
  b.append(im, el('b', '', m.n), ty); for (const k of m.sks) { const sk = el('div', 'sk', k.n); sk.style.background = typeColor(k.t); b.append(sk, el('div', 'pl', k.p)); }
  b.onclick = () => { put(slot, m.id); sel = -1; save(); closePicker(); draw(); }; b.onpointerenter = (e) => { if (e.pointerType === 'mouse') info(m.id); };
  return b;
}
function renderList() {
  const q = $('#q').value.trim().toLowerCase(), z = q.replace(/ /g, ''), list = $('#plist');
  const hits = q ? DB.mons.filter((m) => m.n.includes(q) || m.en.includes(q) || String(m.id) === q || m.sks.some((k) => k.n.replace(/ /g, '').includes(z) || k.p.replace(/ /g, '').includes(z))) : DB.mons;
  list.replaceChildren(...hits.map(cell)); list.scrollTop = 0; info(at(slot) || (hits[0] && hits[0].id) || 0);
}
function openPicker(i) {
  slot = i; $('#q').value = ''; $('#pinfo').dataset.id = ''; $('#picker').classList.remove('hidden'); renderList();
  if (matchMedia('(pointer: fine)').matches) $('#q').focus();
}
function closePicker() { $('#picker').classList.add('hidden'); $('#q').blur(); }

// what is stored on this device (again after a login has brought another team)
export function readLineup() {
  state = blank(); sel = move = -1; const known = (id) => (DB.byId.has(id) ? id : null);
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && FORMATIONS[s.f] && Array.isArray(s.m) && s.m.length === 11) state = { f: s.f, m: s.m.map(known), b: Array.from({ length: BENCH }, (_, i) => known(Array.isArray(s.b) ? s.b[i] : null)), press: level(s.press), line: level(s.line) };
  } catch (e) { /* first visit */ }
  $('#qm').disabled = false; draw();
}
export function initLineup(startCb) {
  onStart = startCb; readLineup();
  // ?team=143,9,3,...&f=4-3-3 fills the lineup from the address (handy for testing and for sharing a team)
  const qs = new URLSearchParams(location.search), team = (qs.get('team') || '').split(',').map(Number).filter((id) => DB.byId.has(id));
  if (team.length === 11) { state = { ...state, f: FORMATIONS[qs.get('f')] ? qs.get('f') : state.f, m: team }; save(); draw(); }
  $('#q').addEventListener('input', renderList); $('#pclose').onclick = closePicker; $('#qm').onclick = () => onStart(); addEventListener('resize', renderPitch);
}
