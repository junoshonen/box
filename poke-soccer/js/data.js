// Pokémon data comes straight from the PokeStudy site (same origin on GitHub Pages),
// so anything updated there shows up here without copying.
import { SKILL, PLAY } from './skills.js?v=19';
export const POKESTUDY = (new URLSearchParams(location.search).get('ps')) || '/PokeStudy/content/mon/';

export const DB = { mons: [], byId: new Map(), types: {}, chart: {}, moves: {} };

export async function loadData() {
  const res = await fetch(POKESTUDY + 'mon.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('mon.json ' + res.status);
  const d = await res.json();
  DB.types = d.types || {};
  DB.chart = d.chart || {};
  DB.moves = d.moves || {};
  DB.mons = Object.keys(d.mons).map(Number).sort((a, b) => a - b).map((id) => {
    const m = d.mons[id];
    return { id, n: m.n, en: (m.en || '').toLowerCase(), t: m.t || [1], s: m.s || [60, 60, 60, 60, 60, 60], ht: m.ht || 1, sk: skillOf(id) };
  });
  DB.byId = new Map(DB.mons.map((m) => [m.id, m]));
  return DB;
}

export const img = (id, frame = 0) => POKESTUDY + 'img/' + id + (frame ? '_2' : '') + '.png';
export const typeName = (t) => (DB.types[t] ? DB.types[t].n : '');

// The one skill of a Pokémon: the move that goes off and the playstyle (what he has to do for it). { c, m, t: type, n: name of the move, p: name of the playstyle }
function skillOf(id) {
  const k = SKILL.get(id), mv = k && DB.moves[k.m];
  return mv ? { c: k.c, m: k.m, t: mv.t, n: mv.n, p: PLAY[k.c] } : null;
}

// What the match engine needs for one Pokémon.
export const monLite = (id) => {
  const m = DB.byId.get(id);
  return { id: m.id, n: m.n, t: m.t, s: m.s, ht: m.ht, sk: m.sk && { c: m.sk.c, m: m.sk.m, t: m.sk.t } };
};

export const TYPE_COLORS = {
  normal: '#a8a878', fighting: '#c03028', flying: '#8fa8f0', poison: '#a040a0', ground: '#d8b060', rock: '#b8a038',
  bug: '#a8b820', ghost: '#705898', steel: '#b8b8d0', fire: '#f08030', water: '#6890f0', grass: '#78c850',
  electric: '#f8d030', psychic: '#f85888', ice: '#98d8d8', dragon: '#7038f8', dark: '#705848', fairy: '#ee99ac',
};
export const typeColor = (t) => (DB.types[t] && TYPE_COLORS[DB.types[t].en]) || '#888';
