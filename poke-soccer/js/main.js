import { loadData } from './data.js?v=1';
import { initLineup } from './lineup.js?v=1';

const $ = (s) => document.querySelector(s);
const show = (id) => { for (const s of document.querySelectorAll('.screen')) s.classList.toggle('hidden', s.id !== id); };

async function boot() {
  try { await loadData(); } catch (e) { $('#lpitch').textContent = '포켓몬 자료를 불러오지 못했습니다'; return; }
  initLineup(() => { show('matching'); $('#mtext').textContent = '경기는 만드는 중'; });
  $('#mcancel').onclick = () => show('lineup');
}
boot();
