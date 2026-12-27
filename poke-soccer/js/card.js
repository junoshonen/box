// A Pokémon as a footballer: his twelve abilities, how good he is in a role, and the card that shows it.
import { DB, STATS, bodyOf, img, typeColor, typeName } from './data.js?v=38';

const WEIGHT = {
  GK: [0.5, 0.2, 0, 0.2, 1, 1, 0.5, 2, 0.5, 6, 1, 0.3], DF: [1, 1.2, 0, 0, 0.8, 0.5, 0.6, 0.6, 3.5, 3, 2, 1],
  MF: [1, 0.8, 1, 0.5, 3.5, 1.5, 2.5, 1.2, 1, 0.3, 0.6, 1.5], FW: [2, 2, 3.5, 1.5, 0.8, 0.1, 2, 1.5, 0, 0, 0.7, 0.4],
};
const memo = new Map(), abilities = (id) => { if (!memo.has(id)) memo.set(id, bodyOf(DB.byId.get(id)).s); return memo.get(id); };
// how good he is in a role; without a role, in the one that suits him best
export function ovr(id, role) {
  if (!role) return Math.max(...Object.keys(WEIGHT).map((r) => ovr(id, r)));
  const s = abilities(id), w = WEIGHT[role]; return Math.round(s.reduce((a, v, i) => a + v * w[i], 0) / w.reduce((a, v) => a + v, 0));
}
const el = (tag, cls, t) => { const e = document.createElement(tag); if (cls) e.className = cls; if (t !== undefined) e.textContent = t; return e; };
export const skillTags = (m, key = 'p') => m.sks.map((k) => { const e = el('div', 'sk', k[key]); e.style.background = typeColor(k.t); return e; });

export function card(id, role) {
  const m = DB.byId.get(id), c = el('div', 'pcard'), hd = el('div', 'pchd'), im = el('img'), who = el('div'), ty = el('div', 'ty'), st = el('div', 'pcst');
  im.src = img(id); im.alt = ''; for (const t of m.t) { const i = el('i', '', typeName(t)); i.style.background = typeColor(t); ty.append(i); }
  who.append(el('b', '', m.n), ty, el('span', '', `${m.ht}m ${m.wt}kg`)); hd.append(im, who, el('strong', '', ovr(id, role)));
  abilities(id).forEach((v, i) => { const r = el('div'), b = el('i'); b.style.setProperty('--v', Math.min(100, v / 1.2) + '%'); r.append(el('span', '', STATS[i]), b, el('b', '', v)); st.append(r); });
  const sk = el('div', 'pcsk'); for (const k of m.sks) { const r = el('div'), t = el('div', 'sk', k.n); t.style.background = typeColor(k.t); r.append(t, el('span', '', k.p)); sk.append(r); }
  c.append(hd, st, sk); return c;
}

// a row of choices: seg('압박', ['낮게', '보통', '높게'], 1, (i) => …)
export function seg(name, names, on, pick) {
  const d = el('div', 'segr'), s = el('div', 'seg'); names.forEach((n, i) => { const b = el('button', i === on ? 'on' : '', n); b.onclick = () => pick(i); s.append(b); }); d.append(el('span', '', name), s); return d;
}
export const LEVELS = ['낮게', '보통', '높게'];
