// Team building: pick a formation, tap a slot, search a Pokémon, drop it in.
// Every Pokémon brings its own skill (a move tied to a playstyle), shown with it.
import { DB, img, typeName, typeColor } from './data.js?v=33';
import { FORMATIONS, FORMATION_NAMES } from './formations.js?v=33';

const $ = (s) => document.querySelector(s);
const KEY = 'pokesoccer.lineup.v1';
let state = { f: '4-4-2', m: Array(11).fill(null) };
let pickSlot = -1;
let onStart = null;

export const isFull = () => !state.m.some((x) => !x);
export const drawLineup = () => renderPitch();
export const getLineup = () => ({ f: state.f, m: state.m.slice() });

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
    for (const k of id ? DB.byId.get(id).sks : []) { const sk = document.createElement('div'); sk.className = 'sk'; sk.textContent = k.p; sk.style.background = typeColor(k.t); el.append(sk); }
    el.onclick = () => openPicker(i);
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
  for (const k of m.sks) { const sk = document.createElement('div'); sk.className = 'sk'; sk.textContent = k.n; sk.style.background = typeColor(k.t); const pl = document.createElement('div'); pl.className = 'pl'; pl.textContent = k.p; b.append(sk, pl); }
  b.onclick = () => { state.m[pickSlot] = m.id; save(); closePicker(); renderPitch(); };
  return b;
}

function renderList() {
  const q = $('#q').value.trim().toLowerCase();
  const list = $('#plist');
  list.innerHTML = '';
  const hits = q ? DB.mons.filter((m) => m.n.includes(q) || m.en.includes(q) || String(m.id) === q || m.sks.some((k) => k.n.replace(/ /g, '').includes(q.replace(/ /g, '')) || k.p.replace(/ /g, '').includes(q.replace(/ /g, '')))) : DB.mons;
  const frag = document.createDocumentFragment();
  for (const m of hits) frag.appendChild(cell(m));
  list.appendChild(frag);
  list.scrollTop = 0;
}

function openPicker(i) {
  pickSlot = i;
  $('#q').value = '';
  $('#picker').classList.remove('hidden');
  renderList();
  if (matchMedia('(pointer: fine)').matches) $('#q').focus();
}
function closePicker() { $('#picker').classList.add('hidden'); $('#q').blur(); }

// what is stored on this device (again after a login has brought another team)
export function readLineup() {
  state = { f: '4-4-2', m: Array(11).fill(null) };
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && FORMATIONS[s.f] && Array.isArray(s.m) && s.m.length === 11) {
      state = { f: s.f, m: s.m.map((id) => (DB.byId.has(id) ? id : null)) };
    }
  } catch (e) { /* first visit */ }
  renderForms(); renderPitch();
}

export function initLineup(startCb) {
  onStart = startCb; readLineup();
  // ?team=143,9,3,...&f=4-3-3 fills the lineup from the address (handy for testing and for sharing a team)
  const qs = new URLSearchParams(location.search), team = (qs.get('team') || '').split(',').map(Number).filter((id) => DB.byId.has(id));
  if (team.length === 11) { state = { f: FORMATIONS[qs.get('f')] ? qs.get('f') : state.f, m: team }; save(); }
  renderForms();
  renderPitch();
  $('#q').addEventListener('input', renderList);
  $('#pclose').onclick = closePicker;
  $('#qm').onclick = () => onStart();
  addEventListener('resize', renderPitch);
}
