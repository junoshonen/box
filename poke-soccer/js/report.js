// After the match: the summary, a mark for everybody who played, and where the shots came from.
import { DB, img } from './data.js?v=38';

const WORTH = { goal: 1.15, assist: 0.8, onT: 0.18, shot: -0.05, passOk: 0.025, tackle: 0.22, cut: 0.16, block: 0.18, save: 0.32, foul: -0.12, yellow: -0.35, red: -1.5, lost: -0.08 };
function rate(r, role, against, won) {
  let v = 6.1 + won * 0.25; for (const k in WORTH) v += WORTH[k] * r[k]; v -= 0.05 * (r.pass - r.passOk);
  if (role === 'GK' || role === 'DF') v += against ? -0.22 * against : 0.6; if (v > 8) v = 8 + (v - 8) * 0.5; return Math.max(3, Math.min(10, Math.round(v * 10) / 10));
}
// everybody who played, best first
function ratings(G) {
  const S = G.S, won = (t) => (S.win < 0 ? 0 : S.win === t ? 1 : -1), row = (mon, id, r) => { const t = (id / 11) | 0, p = S.players[id]; return { t, m: DB.byId.get(mon), r, pos: p.pos, v: rate(r, p.role, S.score[1 - t], won(t)) }; };
  return [...S.players.map((p) => row(G.on[p.team][p.i], p.id, S.tally[p.id])), ...S.gone.map((g, i) => (G.past[i] ? row(G.past[i], g.id, g.rec) : null)).filter(Boolean)].sort((a, b) => b.v - a.v);
}
const deeds = (r) => [r.goal && `골 ${r.goal}`, r.assist && `도움 ${r.assist}`, r.save && `선방 ${r.save}`].filter(Boolean).join(', '), tone = (v) => (v >= 7.5 ? '#2ee6a6' : v >= 6 ? '#fff' : '#ff7a5c');

function summary(G) {
  const S = G.S, my = G.my, q = S.stats, v = (k, t) => q[k][t] || 0, pc = (a, b) => (b ? Math.round((100 * a) / b) : 0), P = v('poss', 0) + v('poss', 1), two = (f) => [f(0), f(1)], b = ratings(G)[0];
  const rows = [['슛(유효)', two((t) => v('shots', t)), two((t) => `${v('shots', t)}(${v('onT', t)})`)], ['볼 점유율', two((t) => pc(v('poss', t), P)), null, '%'], ['패스 성공률', two((t) => pc(v('passOk', t), v('pass', t))), null, '%'], ['태클 성공', two((t) => v('tkWon', t))], ['패스 차단', two((t) => v('ints', t))], ['선방', two((t) => v('saves', t))], ['파울', two((t) => v('foul', t))], ['경고 / 퇴장', two((t) => v('yel', t) + v('red', t)), two((t) => `${v('yel', t)} / ${v('red', t)}`)], ['오프사이드', two((t) => v('offs', t))]];
  return `<div class="rbest"><span>최우수 선수</span><img src="${img(b.m.id)}" alt=""><b>${b.m.n}</b><em>${deeds(b.r)}</em><strong>${b.v.toFixed(1)}</strong></div><div class="rrows">${rows.map(([n, x, s, u]) => { const mx = Math.max(1, x[0], x[1]), f = (t) => (s ? s[t] : x[t] + (u || '')), w = (t) => Math.round((100 * x[t]) / mx); return `<div><i style="--w:${w(my)}%"></i><b>${f(my)}</b><span>${n}</span><b>${f(1 - my)}</b><i style="--w:${w(1 - my)}%"></i></div>`; }).join('')}</div>`;
}
function marks(G) {
  const L = ratings(G), col = (t) => { const q = L.filter((x) => x.t === t); return `<div class="rcol" style="--n:${Math.max(11, q.length)}">${q.map(({ m, r, v, pos }) => `<div><span>${pos}</span><img src="${img(m.id)}" alt=""><b>${m.n}</b><em>${deeds(r)}</em><strong style="color:${tone(v)}">${v.toFixed(1)}</strong></div>`).join('')}</div>`; };
  return col(G.my) + col(1 - G.my);
}
// mine go to the right, the other side's to the left
function shotMap(G) {
  const W = 1050, H = 680, dot = (s) => {
    const mine = s.t === G.my, x = (mine ? s.u : 1 - s.u) * W, y = (mine ? 1 - s.v : s.v) * H, c = mine ? '#3b7cff' : '#f0453d';
    return s.r === 'goal' ? `<circle cx="${x}" cy="${y}" r="17" fill="${c}" stroke="#fff" stroke-width="6"/>` : s.r === 'save' ? `<circle cx="${x}" cy="${y}" r="13" fill="${c}"/>` : s.r === 'block' ? `<rect x="${x - 11}" y="${y - 11}" width="22" height="22" fill="${c}"/>` : `<circle cx="${x}" cy="${y}" r="11" fill="rgba(0,0,0,.35)" stroke="${c}" stroke-width="6"/>`;
  };
  return `<div class="rmap"><svg viewBox="-20 -8 1090 696"><rect width="${W}" height="${H}" fill="#2f8f37"/><g fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="4"><path d="M0 0H${W}V${H}H0zM${W / 2} 0V${H}M0 138H165V542H0M${W} 138H885V542H${W}M0 248H55V432H0M${W} 248H995V432H${W}"/><circle cx="${W / 2}" cy="${H / 2}" r="91"/><path d="M0 303H-14V377H0M${W} 303H${W + 14}V377H${W}" stroke-opacity="1"/></g>${G.S.shots.map(dot).join('')}</svg><div class="rkey"><span><i class="k-goal"></i>골</span><span><i class="k-save"></i>선방</span><span><i class="k-block"></i>막힘</span><span><i class="k-miss"></i>빗나감</span></div></div>`;
}
const TABS = [['요약', 'sum', summary], ['평점', 'mark', marks], ['슛 위치', 'map', shotMap]];
export function report(G, tabs, box) {
  const open = (k) => { [...tabs.children].forEach((b, i) => b.classList.toggle('on', i === k)); box.className = 'rstats ' + TABS[k][1]; box.innerHTML = TABS[k][2](G); };
  tabs.replaceChildren(...TABS.map(([n], k) => { const b = document.createElement('button'); b.className = 'form'; b.textContent = n; b.onclick = () => open(k); return b; })); open(0);
}
