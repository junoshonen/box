// During the match: bringing on a substitute and changing the tactics (from the menu).
import { DB, img } from './data.js?v=38';
import { FORMATIONS, FORMATION_NAMES } from './formations.js?v=38';
import * as sim from './sim.js?v=38';
import { canSub } from './subs.js?v=38';
import { LEVELS, ovr, seg } from './card.js?v=38';

const $ = (s) => document.querySelector(s), el = (tag, cls, t) => { const e = document.createElement(tag); if (cls) e.className = cls; if (t !== undefined) e.textContent = t; return e; };
let out = -1, G = null, ask = null, was = '';
const energy = (e) => (e > 0.55 ? '#2ee6a6' : e > 0.3 ? '#ffd72e' : '#ff5a34');

function row(id, role, note, en, on, off, tap) {
  const b = el('button', 'sbr' + (on ? ' on' : '')), im = el('img'), bar = el('i'), e = el('em'); im.src = img(id); im.alt = ''; b.disabled = off;
  bar.style.width = Math.round(en * 100) + '%'; bar.style.background = energy(en); e.append(bar); b.append(im, el('strong', '', ovr(id, role)), el('b', '', DB.byId.get(id).n), el('span', '', note), e); b.onclick = tap; return b;
}
export function drawSubs() {
  if (!G) return; const S = G.S, my = G.my, c = S.subs[my], pl = S.players.slice(my * 11, my * 11 + 11);
  const key = JSON.stringify([out, c, [...G.used], Object.keys(G.coming), pl.map((p) => [p.pos, Math.round(p.en * 20), p.st === sim.OUT, G.on[my][p.i]])]); if (key === was) return; was = key;      // only when something is different: a click must not hit a row that is being replaced
  $('#sbn').textContent = `남은 교체 ${5 - c.n}명, 기회 ${3 - c.w}번`;
  $('#sbl').replaceChildren(...pl.map((p, i) => { const q = G.coming[my * 11 + i], gone = p.st === sim.OUT || p.red; return row(G.on[my][i], p.role, gone ? '퇴장' : q ? DB.byId.get(q.id).n + ' 준비' : p.pos, p.en, out === i, gone, () => { out = out === i ? -1 : i; drawSubs(); }); }));
  const role = out >= 0 ? pl[out].role : '', B = G.bench[my], any = B.some(Boolean);
  $('#sbr').replaceChildren(...(any ? B.map((id, j) => { if (!id) return null; const used = G.used.has(my + ':' + j); return row(id, role, used ? (Object.values(G.coming).some((q) => q.k === my + ':' + j) ? '준비' : '교체 완료') : '', 1, false, used || out < 0 || !canSub(G, my, out, j), () => { if (canSub(G, my, out, j)) ask(out, j); out = -1; was = ''; drawSubs(); }); }).filter(Boolean) : [el('p', '', '팀 편성에서 교체 선수를 넣을 수 있습니다')]));
}
export function openSubs(g, askSub) { G = g; ask = askSub; out = -1; was = ''; $('#subs').classList.remove('hidden'); drawSubs(); }

export function tactics(box, q, change) {
  box.replaceChildren(seg('포메이션', FORMATION_NAMES, FORMATION_NAMES.indexOf(q.f), (i) => change({ ...q, f: FORMATION_NAMES[i] })), seg('압박', LEVELS, q.press, (i) => change({ ...q, press: i })), seg('수비 라인', LEVELS, q.line, (i) => change({ ...q, line: i })));
}
export function openTactics(g, send) {
  const S = g.S, q = g.want || S.tac[g.my], set = (n) => { g.want = n; send(sim.tacCode(n)); draw(n); };
  const draw = (n) => { tactics($('#tcrows'), n, set); $('#tcpitch').replaceChildren(...FORMATIONS[n.f].map((s) => { const d = el('i', '', s.p); d.style.left = 7 + Math.min(1, s.u / 0.7) * 84 + '%'; d.style.top = 88 - s.v * 76 + '%'; return d; })); };
  draw(q); $('#tact').classList.remove('hidden');
}
