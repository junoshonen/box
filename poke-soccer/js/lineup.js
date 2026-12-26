// Team building: pick a formation, tap a slot, search a Pokémon, drop it in.
// A Pokémon with two types also gets a type for each action (shoot / pass / cross / dribble).
import { DB, img, typeName, typeColor } from './data.js?v=12';
import { FORMATIONS, FORMATION_NAMES } from './formations.js?v=12';

const $ = (s) => document.querySelector(s);
const KEY = 'pokesoccer.lineup.v1';
const ACTIONS = ['슛', '패스', '크로스', '드리블'];
const noA = () => [0, 0, 0, 0];
let state = { f: '4-4-2', m: Array(11).fill(null), a: Array.from({ length: 11 }, noA) };
let pickSlot = -1;
let onStart = null;

export const isFull = () => !state.m.some((x) => !x);
export const drawLineup = () => renderPitch();
export const getLineup = () => ({ f: state.f, m: state.m.slice(), a: state.a.map((x) => x.slice()) });

function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ } }

function renderForms() {
  const box = $('#forms');
  box.innerHTML = '';
  for (const name of FORMATION_NAMES) {
    const b = document.createElement('button');
    b.className = 'form' + (name === state.f ? ' on' : '');
    b.textContent = name;
    b.onclick = () => { state.f = name; save(); renderForms(); renderPitch(); };
    box.appendChild(b);
  }
}

function renderPitch() {
  const port = innerHeight > innerWidth;
  $('#lineup').classList.toggle('port', port);
  const pitch = $('#lpitch');
  pitch.innerHTML = '';
  FORMATIONS[state.f].forEach((s, i) => {
    const el = document.createElement('button');
    const id = state.m[i];
    el.className = 'slot' + (id ? ' full' : '');
    const along = Math.min(1, s.u / 0.70);          // spread our half over the whole diagram
    if (port) { el.style.left = (11 + s.v * 78) + '%'; el.style.top = (90 - along * 80) + '%'; }
    else { el.style.left = (6 + along * 86) + '%'; el.style.top = (86 - s.v * 76) + '%'; }
    const ring = document.createElement('div');
    ring.className = 'ring';
    const nm = document.createElement('div');
    nm.className = 'nm';
    if (id) {
      const im = document.createElement('img');
      im.src = img(id); im.alt = '';
      ring.appendChild(im);
      nm.textContent = DB.byId.get(id).n;
    } else ring.textContent = '+';
    el.append(ring, nm);
    el.onclick = () => { if (id && DB.byId.get(id).t.length > 1) openEditor(i); else openPicker(i); };
    pitch.appendChild(el);
  });
  $('#qm').disabled = false;
}

// ---------------------------------------------------------------- picker
function cell(m) {
  const b = document.createElement('button');
  b.className = 'cell';
  const im = document.createElement('img');
  im.loading = 'lazy'; im.src = img(m.id); im.alt = '';
  const nm = document.createElement('b');
  nm.textContent = m.n;
  const ty = document.createElement('div');
  ty.className = 'ty';
  for (const t of m.t) { const i = document.createElement('i'); i.textContent = typeName(t); i.style.background = typeColor(t); ty.appendChild(i); }
  b.append(im, nm, ty);
  b.onclick = () => {
    state.m[pickSlot] = m.id; state.a[pickSlot] = noA(); save(); closePicker(); renderPitch();
    if (m.t.length > 1) openEditor(pickSlot);
  };
  return b;
}

function renderList() {
  const q = $('#q').value.trim().toLowerCase();
  const list = $('#plist');
  list.innerHTML = '';
  const hits = q ? DB.mons.filter((m) => m.n.includes(q) || m.en.includes(q) || String(m.id) === q) : DB.mons;
  const frag = document.createDocumentFragment();
  for (const m of hits) frag.appendChild(cell(m));
  list.appendChild(frag);
  list.scrollTop = 0;
}

function openPicker(i) {
  pickSlot = i;
  $('#q').value = '';
  $('#editor').classList.add('hidden');
  $('#picker').classList.remove('hidden');
  renderList();
  if (matchMedia('(pointer: fine)').matches) $('#q').focus();
}
function closePicker() { $('#picker').classList.add('hidden'); $('#q').blur(); }

// ---------------------------------------------------------------- type per action
function openEditor(i) {
  pickSlot = i;
  const m = DB.byId.get(state.m[i]);
  $('#edimg').src = img(m.id);
  $('#edname').textContent = m.n;
  const rows = $('#edrows');
  rows.innerHTML = '';
  ACTIONS.forEach((label, k) => {
    const row = document.createElement('div');
    row.className = 'edrow';
    const lb = document.createElement('span');
    lb.textContent = label;
    row.appendChild(lb);
    m.t.forEach((t, j) => {
      const b = document.createElement('button');
      b.className = 'tchip' + (state.a[i][k] === j ? ' on' : '');
      b.textContent = typeName(t);
      b.style.setProperty('--c', typeColor(t));
      b.onclick = () => { state.a[i][k] = j; save(); openEditor(i); };
      row.appendChild(b);
    });
    rows.appendChild(row);
  });
  $('#editor').classList.remove('hidden');
}

export function initLineup(startCb) {
  onStart = startCb;
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && FORMATIONS[s.f] && Array.isArray(s.m) && s.m.length === 11) {
      state = { f: s.f, m: s.m.map((id) => (DB.byId.has(id) ? id : null)),
        a: Array.from({ length: 11 }, (_, i) => (Array.isArray(s.a) && Array.isArray(s.a[i]) ? [0, 1, 2, 3].map((k) => (s.a[i][k] === 1 ? 1 : 0)) : noA())) };
    }
  } catch (e) { /* first visit */ }
  // ?team=143,9,3,...&f=4-3-3 fills the lineup from the address (handy for testing and for sharing a team)
  const qs = new URLSearchParams(location.search), team = (qs.get('team') || '').split(',').map(Number).filter((id) => DB.byId.has(id));
  if (team.length === 11) { state = { f: FORMATIONS[qs.get('f')] ? qs.get('f') : state.f, m: team, a: Array.from({ length: 11 }, noA) }; save(); }
  renderForms();
  renderPitch();
  $('#q').addEventListener('input', renderList);
  $('#pclose').onclick = closePicker;
  $('#edok').onclick = () => $('#editor').classList.add('hidden');
  $('#edswap').onclick = () => openPicker(pickSlot);
  $('#qm').onclick = () => onStart();
  addEventListener('resize', renderPitch);
}
