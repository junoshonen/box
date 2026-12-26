// The controls, shown from the first screen: each button as it looks in the match, with what a swipe in each direction does around it.
const $ = (s) => document.querySelector(s);
const C = { b1: '#3f8cff', b2: '#f0a91e', b3: '#ff5a2a', bS: '#27c98a' };
// k button · n its name · u d l r swipes · tap / hold
const TABS = [
  ['공격', [
    { k: 'b1', n: '패스', u: '띄우기\n크로스', d: '패스 후 침투', l: '드리븐\n패스', r: '드리븐\n띄우기', tap: '기본 패스', hold: '더 세고 멀리' },
    { k: 'b2', n: '스루', u: '로빙 스루', d: '침투 지시', tap: '스루 패스', hold: '더 세고 멀리' },
    { k: 'b3', n: '슛', u: '칩 슛', d: '감아차기', l: '페이크', r: '파워 슛', tap: '기본 슛', hold: '더 세게 (빨간색은 뜰 수 있음)' },
    { k: 'bS', n: '질주\n&\n스킬', u: '개인기', d: '개인기', l: '개인기', r: '개인기', tap: '개인기', hold: '질주' },
  ], ['스틱: 이동, 패스와 슛 방향', '뜬 공이 올 때 슛: 발리, 헤딩', '공이 오기 전에 미리 눌러도 됨', '우리 진영에서 슛: 걷어내기']],
  ['수비', [
    { k: 'b1', n: '변경', tap: '다른 선수로 바꾸기' },
    { k: 'b2', n: '압박\n수비', d: '키퍼\n나오기', tap: '동료가 계속 압박, 다시 누르면 끝', hold: '누르는 동안 압박 (아래로 민 채면 키퍼가 나옴)' },
    { k: 'b3', n: '슬라이딩', tap: '슬라이딩 태클' },
    { k: 'bS', n: '질주\n&\n태클', l: '강한\n태클', tap: '태클', hold: '질주하며 자동 추격' },
  ], ['공이 떠서 올 때만 선수가 자동으로 바뀜', '옆을 지나가는 패스는 자동으로 끊음', '슬라이딩, 강한 태클은 파울 위험']],
  ['프리킥 · 페널티킥', [
    { k: 'b1', n: '패스', u: '띄우기', l: '드리븐\n패스', r: '드리븐\n띄우기', tap: '프리킥에서 패스', hold: '더 세고 멀리' },
    { k: 'b2', n: '스루', u: '로빙 스루', tap: '프리킥에서 스루 패스', hold: '더 세고 멀리' },
    { k: 'b3', n: '슛', u: '칩 슛', d: '감아차기', r: '파워 슛', tap: '슛', hold: '더 세게 (빨간색은 뜰 수 있음)' },
    { k: 'bS', n: '다이빙', tap: '페널티킥 막기' },
  ], ['스틱 좌우: 노리는 쪽', '페널티킥에서 스틱을 놓으면 가운데', '키퍼도 스틱 좌우로 방향 고르기']],
  ['코너킥 · 스로인 · 골킥', [
    { k: 'b1', n: '짧은\n패스', tap: '코너킥에서 가까운 동료에게' },
    { k: 'b3', n: '크로스', r: '낮고\n빠르게', tap: '표시된 곳으로 올리기', hold: '더 빠르게' },
    { k: 'b1', n: '던지기', tap: '스로인', hold: '더 멀리' },
    { k: 'b3', n: '길게\n차기', tap: '골킥, 키퍼가 잡았을 때 (패스, 스루도 됨)', hold: '더 멀리' },
  ], ['코너킥 스틱 위아래: 가까운 쪽, 먼 쪽 (놓으면 가운데)', '올린 뒤 슛을 누르면 헤딩, 발리', '스로인 스틱: 받을 동료 고르기']],
  ['키보드', null, [
    ['공통', [['방향키', '이동'], ['E', '질주'], ['길게', '게이지'], ['Space', '넘기기']]],
    ['공격', [['S', '패스'], ['Z S', '드리븐 패스'], ['Q S', '패스 후 침투'], ['A', '크로스'], ['Z A', '낮고 빠르게'], ['W', '스루 패스'], ['Q W', '로빙 스루'], ['Q', '침투 지시']]],
    ['슛 · 개인기', [['D', '슛'], ['Z D', '감아차기'], ['Q D', '칩 슛'], ['C D', '파워 슛'], ['D S', '페이크'], ['A S', '페이크'], ['Shift 방향키', '개인기']]],
    ['수비', [['S', '선수 변경'], ['Space', '태클'], ['Space 꾹', '강한 태클'], ['A', '슬라이딩'], ['Q', '압박 수비'], ['W 꾹', '키퍼 나오기'], ['Shift ← →', '페널티킥 막기']]],
  ]],
];
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; };

function draw(i) {
  [...$('#httabs').children].forEach((b, j) => b.classList.toggle('on', j === i));
  $('#htcards').classList.toggle('kb', !TABS[i][1]);
  if (!TABS[i][1]) { // the keyboard: a plain list
    $('#htcards').replaceChildren(...TABS[i][2].map(([n, L]) => { const c = el('div', 'htkeys'); c.append(el('b', '', n)); for (const [k, t] of L) { const r = el('div'), q = el('span', 'kk'); q.append(...k.split(' ').map((x) => el('kbd', '', x))); r.append(q, el('span', '', t)); c.append(r); } return c; }));
    $('#httips').replaceChildren(); return;
  }
  $('#htcards').replaceChildren(...TABS[i][1].map((c) => {
    const card = el('div', 'htcard'), pad = el('div', 'htpad'), b = el('div', 'htbtn' + (c.k === 'bS' ? ' big' : ''), c.n);
    card.style.setProperty('--c', C[c.k]); pad.append(b);
    for (const v of 'udlr') if (c[v]) pad.append(el('span', 'ht' + v, c[v]), el('i', 'ha' + v));
    const list = el('div', 'htlist');
    for (const [a, t] of [['톡', c.tap], ['길게', c.hold]]) if (t) { const r = el('div'); r.append(el('b', '', a), el('span', '', t)); list.append(r); }
    card.append(pad, list); return card;
  }));
  $('#httips').replaceChildren(...TABS[i][2].map((t) => el('span', '', t)));
}

export function initHowto() {
  $('#httabs').replaceChildren(...TABS.map(([n], i) => { const b = el('button', 'form', n); b.onclick = () => draw(i); return b; }));
  $('#tohow').onclick = () => { draw(0); $('#howto').classList.remove('hidden'); };
  $('#htclose').onclick = () => $('#howto').classList.add('hidden');
}
