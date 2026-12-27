// Pokémon data comes straight from the PokeStudy site (same origin on GitHub Pages),
// so anything updated there shows up here without copying.
import { SKILL, PLAY } from './skills.js?v=38';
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
    return { id, n: m.n, en: (m.en || '').toLowerCase(), t: m.t || [1], s: m.s || [60, 60, 60, 60, 60, 60], ht: m.ht || 1, wt: m.wt || 30, sks: skillsOf(id) };
  });
  DB.byId = new Map(DB.mons.map((m) => [m.id, m]));
  return DB;
}

export const img = (id, frame = 0) => POKESTUDY + 'img/' + id + (frame ? '_2' : '') + '.png';
export const typeName = (t) => (DB.types[t] ? DB.types[t].n : '');

// The one skill of a Pokémon: the move that goes off and the playstyle (what he has to do for it). { c, m, t: type, n: name of the move, p: name of the playstyle }
function skillsOf(id) { // one, or two for a Pokémon with two abilities
  return (SKILL.get(id) || []).filter((k) => DB.moves[k.m]).map((k) => { const mv = DB.moves[k.m]; return { c: k.c, m: k.m, t: mv.t, n: mv.n, p: PLAY[k.c] }; });
}

// The engine's names for the playstyles that are called something else there.
const AS = { ac: ['hv'], hd: ['hv', 'hd'], ae: ['cl'], lb: ['lb', 'lt'], wh: ['wh', 'dr'] };

// The twelve abilities on the pitch, from the six of the games: they are drawn together a little, so that a small Pokémon can pass a ball too.
export const STATS = ['가속', '최고 속도', '슛', '슛 파워', '패스', '긴 패스', '볼 컨트롤', '민첩성', '태클', '블록', '몸싸움', '체력'];
const lim = (v, a, b) => Math.round(Math.min(b, Math.max(a, v)));
export function bodyOf(m) {
  const [hp, atk, def, spa, spd, spe] = m.s, f = (v) => lim(48 + 0.4 * v, 45, 112), q = (v) => lim(34 + 0.58 * v, 38, 125);
  return {
    s: [q(spe * 0.8 + atk * 0.2), q(spe), f(atk), f(atk * 0.8 + hp * 0.2), f(spa * 0.8 + spe * 0.2), f(spa * 0.8 + atk * 0.2), f((spa + spe) / 2), q(spe * 0.8 + spa * 0.2), f(def * 0.8 + atk * 0.2), f(spd * 0.7 + def * 0.3), f(hp * 0.5 + def * 0.3 + atk * 0.2), f(hp * 0.7 + spd * 0.3)],
    cm: lim((1.7 + Math.sqrt(m.ht)) / 0.0149, 145, 225), kg: lim(78 + 16 * Math.log2(m.wt / 30), 45, 150),
  };
}

// What the match engine needs for one Pokémon.
export const monLite = (id) => {
  const m = DB.byId.get(id);
  return { id: m.id, n: m.n, t: m.t, ht: m.ht, ...bodyOf(m), sks: m.sks.flatMap((k) => (AS[k.c] || [k.c]).map((c) => ({ c, m: k.m, t: k.t }))) };
};

export const TYPE_COLORS = {
  normal: '#a8a878', fighting: '#c03028', flying: '#8fa8f0', poison: '#a040a0', ground: '#d8b060', rock: '#b8a038',
  bug: '#a8b820', ghost: '#705898', steel: '#b8b8d0', fire: '#f08030', water: '#6890f0', grass: '#78c850',
  electric: '#f8d030', psychic: '#f85888', ice: '#98d8d8', dragon: '#7038f8', dark: '#705848', fairy: '#ee99ac',
};
export const typeColor = (t) => (DB.types[t] && TYPE_COLORS[DB.types[t].en]) || '#888';
