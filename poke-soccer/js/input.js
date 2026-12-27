// Touch pad. The stick's base never moves: only the direction from its centre to the thumb counts, however far away the thumb is.
// A button acts on press, on release or the moment it is swiped, and shows the name of what is about to happen.
//   attack:  pass (up lofted, left driven, right driven low ball, down pass and go) · through (up lobbed, down send a run)
//            shoot (up chip, right power, down finesse, left fake; "clear" in our own half) · sprint (tap or swipe = skill, hold = sprint)
//   defence: switch · press (tap = on until the ball changes hands or tapped again, held = while held) · slide · sprint (tap = tackle, swipe left = hard tackle, hold = sprint and chase)
// Kicks charge a gauge from the moment they are pressed. A normal tap is the normal strength (0); beyond that it adds up to 100 ("B3:72").
const $ = (s) => document.querySelector(s);
const TAP_MS = 240, HOLD_MS = 110, HARD_MS = 220, FULL_MS = 480, PEN_MS = 1000, SHIELD_MS = 160, TAP_PART = 0.46;     // the gauge is full after FULL_MS; the first TAP_PART of it is "just a tap"


const KEYS = ['b1', 'b2', 'b3', 'bS'];
const SW = {
  atk: { b1: { u: ['B1u', '띄우기'], l: ['B1l', '드리븐\n패스'], r: ['B1r', '드리븐\n띄우기'], d: ['B1d', '패스 후\n침투'] },
    b2: { u: ['B2u', '로빙\n스루'], d: ['B2d!', '침투\n지시'] },
    b3: { u: ['B3u', '칩 슛'], r: ['B3r', '파워 슛'], d: ['B3d', '감아차기'], l: ['B3l!', '페이크'] },
    bS: { u: ['Su!', '개인기'], d: ['Sd!', '개인기'], l: ['Sl!', '개인기'], r: ['Sr!', '개인기'] } },
  def: { b1: {}, b2: { d: ['GK', '키퍼\n나오기'] }, b3: {}, bS: { l: ['Sl!', '강한\n태클'] } },
  fk: { b1: { u: ['B1u', '띄우기'], l: ['B1l', '드리븐\n패스'], r: ['B1r', '드리븐\n띄우기'] }, b2: { u: ['B2u', '로빙\n스루'] }, b3: { u: ['B3u', '칩 슛'], r: ['B3r', '파워 슛'], d: ['B3d', '감아차기'] }, bS: {} },
  gkh: { b1: {}, b2: {}, b3: {}, bS: {} }, aim: { b1: {}, b2: {}, b3: {}, bS: {} },
  gk: { b1: { u: ['B1u', '띄우기'], l: ['B1l', '드리븐\n패스'], r: ['B1r', '드리븐\n띄우기'] }, b2: { u: ['B2u', '로빙\n스루'] }, b3: {}, bS: {} },
  ck: { b1: {}, b2: {}, b3: { r: ['B3r', '낮고\n빠르게'] }, bS: {} }, ti: { b1: {}, b2: {}, b3: {}, bS: {} },
  pk: { b1: {}, b2: {}, b3: {}, bS: {} }, pkd: { b1: {}, b2: {}, b3: {}, bS: {} },
  ko: { b1: {}, b2: {}, b3: {}, bS: {} }, none: { b1: {}, b2: {}, b3: {}, bS: {} },
};                                                                      // "!" = happens during the swipe, not on release
const LABEL = { atk: { b1: '패스', b2: '스루', b3: '슛', bS: '질주\n&\n스킬' }, def: { b1: '변경', b2: '압박 수비', b3: '슬라이딩', bS: '질주\n&\n태클' }, ko: { b1: '킥오프' }, ck: { b1: '짧은\n패스', b3: '크로스', bS: '자리\n찍기' }, ti: { b1: '던지기' }, gk: { b1: '패스', b2: '스루', b3: '길게\n차기' }, fk: { b1: '패스', b2: '스루', b3: '슛', bS: '자리\n찍기' }, pk: { b3: '슛' }, gkh: { b1: '던지기', b2: '내려\n놓기', b3: '길게\n차기' }, aim: { b3: '크로스', bS: '취소' }, pkd: { bS: '다이빙' }, none: {} };
const KICKS = new Set(['atk', 'fk', 'pk', 'ck', 'ti', 'gk', 'gkh']);                              // modes in which the buttons kick the ball

// the moment the finger really touched, not the moment we got round to it
const when = (e) => { const n = performance.now(); return e.timeStamp > 0 && e.timeStamp <= n && n - e.timeStamp < 1000 ? e.timeStamp : n; };

export class Pad {
  constructor(isRot) {
    this.isRot = isRot;                                                 // () => true when the match screen is turned 90° by CSS
    this.mx = 0; this.mz = 0; this.acts = []; this.keys = new Set(); this.kch = null; this.qAt = 0; this.spAt = 0; this.kd = { x: 0, z: 0, t: 0 }; this.adAt = -1e9; this.lprs = false; this.cAt = 0;
    this.held = new Map();                                              // pointer id -> what it is doing on the buttons
    this.ch = null;                                                     // the kick being charged: { name, t0 }
    this.done = null;                                                   // the last released gauge, still shown for a moment: { v, t, shot }
    this.sprOff = 0;
    this.mode = ''; this.clear = false;
    this.zone = $('#stickzone'); this.stick = $('#stick'); this.knob = $('#knob'); this.arc = $('#arc'); this.stickId = null;
    this.zone.addEventListener('pointerdown', (e) => { if (this.stickId !== null) return; this.stickId = e.pointerId; this.grab(this.zone, e); this.stickMove(e); e.preventDefault(); });
    this.zone.addEventListener('pointermove', (e) => this.stickMove(e));
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) this.zone.addEventListener(ev, (e) => { if (e.pointerId === this.stickId) { this.stickId = null; this.mx = this.mz = 0; this.showStick(); } });
    this.pad = $('#pad'); this.el = {}; for (const k of KEYS) this.el[k] = $('#' + k);
    this.pad.addEventListener('pointerdown', (e) => this.down(e));
    this.pad.addEventListener('pointermove', (e) => this.move(e));
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) this.pad.addEventListener(ev, (e) => this.up(e));
    addEventListener('keydown', (e) => this.key(e, true)); addEventListener('keyup', (e) => this.key(e, false));
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('blur', () => this.reset());
    this.setMode('none', false);
  }
  grab(el, e) { try { el.setPointerCapture(e.pointerId); } catch (x) { /* synthetic pointer */ } }
  reset() { for (const h of this.held.values()) this.el[h.k].classList.remove('down', 'u', 'd', 'l', 'r'); this.held.clear(); this.ch = null; this.keys.clear(); this.kch = null; this.qAt = 0; this.lprs = false; this.acts = []; this.mx = this.mz = 0; this.stickId = null; this.showStick(); this.paint(); }

  // screen delta -> delta in the (possibly turned) match screen
  loc(dx, dy) { return this.isRot() ? [dy, -dx] : [dx, dy]; }
  mid(el) { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }

  // ---------------------------------------------------------------- stick
  stickMove(e) {
    if (e.pointerId !== this.stickId) return;
    const [cx, cy] = this.mid(this.stick), [dx, dy] = this.loc(e.clientX - cx, e.clientY - cy), d = Math.hypot(dx, dy), R = this.stick.offsetWidth * 0.4;
    if (d < R * 0.18) { this.mx = this.mz = 0; } else { const m = Math.min(1, d / R); this.mx = dx / d * m; this.mz = -dy / d * m; }
    this.showStick();
  }
  showStick() {
    const m = Math.hypot(this.mx, this.mz), R = this.stick.offsetWidth * 0.4;
    this.knob.style.transform = m ? `translate(${this.mx * R}px,${-this.mz * R}px)` : '';
    this.arc.style.opacity = m > 0.5 ? 1 : 0;
    if (m) this.arc.style.transform = `translate(${this.mx * R}px,${-this.mz * R}px) rotate(${Math.atan2(-this.mz, this.mx)}rad)`;
  }

  // ---------------------------------------------------------------- buttons
  hit(e) { // the nearest button wins, and a touch a little outside still counts
    let best = null, bs = 1.45;
    for (const k of KEYS) { const el = this.el[k]; if (el.classList.contains('gone')) continue; const [x, y] = this.mid(el), s = Math.hypot(e.clientX - x, e.clientY - y) / (el.offsetWidth / 2); if (s < bs) { bs = s; best = k; } }
    return best;
  }
  down(e) {
    e.preventDefault();
    const k = this.hit(e); if (!k || this.held.has(e.pointerId)) return;
    for (const h of this.held.values()) if (h.k === k) return;
    this.grab(this.pad, e);
    const h = { k, mode: this.mode, x: e.clientX, y: e.clientY, t0: when(e), dir: '', fired: false };
    this.held.set(e.pointerId, h);
    this.el[k].classList.add('down');
    if (this.mode === 'def' && k === 'b2') { h.was = this.lprs; this.lprs = false; }
    if (this.mode === 'def') { if (k === 'b1') { this.acts.push('D1'); h.fired = true; } else if (k === 'b3') { this.acts.push('D3'); h.fired = true; } }
    else if (this.mode === 'ko') { this.acts.push('B1'); h.fired = true; }
    else if (this.mode === 'pkd') { this.acts.push('DV'); h.fired = true; }
    else if (this.mode === 'aim') { this.acts.push(k === 'bS' ? 'R' : 'TA'); h.fired = true; } else if (k === 'bS' && (this.mode === 'fk' || this.mode === 'ck')) { this.acts.push('R'); h.fired = true; }
    else if (KICKS.has(this.mode) && k !== 'bS') this.ch = { name: k, t0: h.t0, h };
  }
  move(e) {
    const h = this.held.get(e.pointerId); if (!h || h.fired && h.k !== 'bS') return;
    const [dx, dy] = this.loc(e.clientX - h.x, e.clientY - h.y), el = this.el[h.k], th = el.offsetWidth * 0.24;
    let v = '';
    if (Math.hypot(dx, dy) > th) v = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'r' : 'l') : (dy < 0 ? 'u' : 'd');
    const set = SW[h.mode][h.k];
    if (!set[v] || (h.k === 'b3' && this.clear)) v = '';
    if (v === h.dir || (h.done && h.done === v)) return;
    if (v && set[v][0].endsWith('!') && !h.done) { // skills, fakes and runs happen at once
      this.acts.push(set[v][0].slice(0, -1)); h.done = v;
      if (h.k !== 'bS') { h.fired = true; if (this.ch && this.ch.h === h) this.ch = null; }
    }
    if (h.k === 'bS' && !v) return;                                     // keep the name up until the finger lifts
    h.dir = v; el.classList.remove('u', 'd', 'l', 'r'); if (v) el.classList.add(v);
    this.paint();
  }
  up(e) {
    const h = this.held.get(e.pointerId); if (!h) return;
    this.held.delete(e.pointerId);
    const el = this.el[h.k], now = when(e); el.classList.remove('down', 'u', 'd', 'l', 'r');
    if (h.k === 'bS') { if (!h.done && now - h.t0 < TAP_MS && e.type === 'pointerup' && (h.mode === 'atk' || h.mode === 'def')) this.acts.push('S'); else this.sprOff = performance.now() + 220; }
    if (h.k === 'b2' && h.mode === 'def' && this.mode === 'def' && !h.was && !h.dir && e.type === 'pointerup' && now - h.t0 < 350) this.lprs = true;
    const mine = this.ch && this.ch.h === h; if (mine) this.ch = null;
    if (!h.fired && mine && e.type === 'pointerup' && KICKS.has(this.mode)) this.kick(h.k, h.dir ? SW[h.mode][h.k][h.dir][0] : 'B' + h.k[1], h.t0, now);
    this.paint();
  }
  kick(k, code, t0, now) {
    if (this.mode === 'pk') { const v = Math.min(1, (now - t0) / PEN_MS); this.acts.push('PK:' + Math.round(v * 100)); this.done = { v, t: performance.now(), shot: true }; return; }
    const raw = Math.min(1, (now - t0) / FULL_MS); this.acts.push(code + ':' + Math.round(Math.max(0, (raw - TAP_PART) / (1 - TAP_PART)) * 100)); this.done = { v: raw, t: performance.now(), shot: k === 'b3' && !this.clear }; }

  // how full the bar is (0..1), or -1 when there is nothing to show; stays up for a moment after the kick
  gauge(now) {
    if (this.ch) return { v: Math.min(1, (now - this.ch.t0) / (this.mode === 'pk' ? PEN_MS : FULL_MS)), shot: this.ch.name === 'b3' && !this.clear, live: true };
    return this.done && now - this.done.t < 700 ? { v: this.done.v, shot: this.done.shot, live: false } : null;
  }

  // Keyboard: arrows move · S pass · A cross · W through · D shoot · E sprint · Shift + arrow skill (penalty: keeper dives) · S while A or D is down: fake
  // held with a kick: Z finesse shot / driven pass / low cross, Q chip / lobbed through / pass and go, C power shot; Q alone (a tap) sends a run
  // C held with the ball: shield it · free kicks and corners: R marks the spot, A puts the ball there · penalties: arrows aim, D held is the gauge
  // defence: arrows move · D go after the ball (with E faster, with C keep goal side of him) or clear it out of the air · S switch · Space tackle (held: hard tackle) · A slide · Q press while held · W keeper comes out while held
  key(e, down) {
    if (e.target && e.target.tagName === 'INPUT') return;
    const c = e.code, m = this.mode, ARROW = c.startsWith('Arrow'), SHIFT = c === 'ShiftLeft' || c === 'ShiftRight';
    if (down && (e.ctrlKey || e.metaKey || e.altKey)) return;
    if (ARROW) e.preventDefault();
    const fresh = down && !this.keys.has(c); if (down) this.keys.add(c); else this.keys.delete(c);
    const shift = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'), dir = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some((k) => this.keys.has(k));
    if (fresh && m === 'pkd' && shift && (this.keys.has('ArrowLeft') || this.keys.has('ArrowRight')) && (ARROW || SHIFT)) { this.acts.push('DV'); return; }
    if (fresh && m === 'atk' && shift && dir && (ARROW || SHIFT)) { this.acts.push('S'); return; }
    if (c === 'Space') { // defending: a tap is a standing tackle, held down it is a hard one (see read)
      if (fresh && m === 'def') this.spAt = when(e); else if (!down) { if (this.spAt && m === 'def') this.acts.push('S'); this.spAt = 0; }
      return;
    }
    if (c === 'KeyR') { if (fresh && (m === 'fk' || m === 'ck' || m === 'aim')) { this.acts.push('R'); this.kch = this.ch = null; } return; }
    if (m === 'aim') { if (fresh && c === 'KeyA') this.acts.push('TA'); return; }
    const now = when(e), MOD = { KeyZ: 'z', KeyQ: 'q', KeyC: 'c' }[c];
    if (MOD) { if (fresh) { if (this.kch) this.kch.mod += MOD; if (MOD === 'q') this.qAt = now; if (MOD === 'c') this.cAt = now; } else if (!down && MOD === 'q') { if (m === 'atk' && this.qAt && now - this.qAt < TAP_MS) this.acts.push('B2d'); this.qAt = 0; } return; }
    if (!['KeyS', 'KeyA', 'KeyW', 'KeyD'].includes(c)) return;
    if (fresh) {
      this.qAt = 0;                                                     // Q was held for this kick, it was not a tap
      if (m === 'def') { if (c === 'KeyS') this.acts.push('D1'); else if (c === 'KeyA') this.acts.push('D3'); else if (c === 'KeyD') this.acts.push('BC'); }
      else if (m === 'ko') this.acts.push('B1'); else if (m === 'atk' && c === 'KeyS' && ((this.kch && this.ch && (this.kch.c === 'KeyA' || this.kch.c === 'KeyD')) || now - this.adAt < 200)) { this.acts.push('B3l'); this.kch = this.ch = null; this.adAt = 0; }      // the shot or cross is called off: a fake
      else if (KICKS.has(m) && (m !== 'pk' || c === 'KeyD')) { this.kch = { c, t0: now, mod: ['z', 'q', 'c'].filter((k) => this.keys.has('Key' + k.toUpperCase())).join('') }; this.ch = { name: c === 'KeyD' || (c === 'KeyA' && m === 'ck') ? 'b3' : c === 'KeyW' ? 'b2' : 'b1', t0: now }; }
    } else if (!down && this.kch && this.kch.c === c) {
      const q = this.kch; this.kch = null; if (c !== 'KeyS' && c !== 'KeyW') this.adAt = now; if (!this.ch || this.ch.h || !KICKS.has(m)) return;
      const k = this.ch.name, z = q.mod.includes('z'), l = q.mod.includes('q'), pw = q.mod.includes('c'); this.ch = null;
      this.kick(k, c === 'KeyS' ? (z ? 'B1l' : l ? 'B1d' : 'B1') : c === 'KeyW' ? (l ? 'B2u' : 'B2') : c === 'KeyA' ? (m === 'ck' ? (z ? 'B3r' : 'B3') : z ? 'B1r' : 'B1u') : m === 'ck' ? (z ? 'B3r' : 'B3') : pw ? 'B3r' : z ? 'B3d' : l ? 'B3u' : 'B3', q.t0, now);
    }
  }

  // mode: 'atk' | 'def' | 'ko' (we may kick off) | 'fk' free kick | 'pk' penalty | 'pkd' keeper at a penalty | 'ck' corner | 'ti' throw-in | 'gk' goal kick | 'none';  clear: the shot button is a clearance here
  setMode(mode, clear) {
    if (this.mode === mode && this.clear === clear) return;
    if (this.mode !== mode && this.ch) { this.ch = null; this.kch = null; }                  // possession changed: whatever was being charged is off
    if (this.mode !== mode) this.lprs = false;
    this.mode = mode; this.clear = clear; this.paint();
  }
  paint() {
    const set = SW[this.mode], lab = LABEL[this.mode]; if (!set) return;
    for (const k of KEYS) {
      const el = this.el[k]; let h = null; for (const x of this.held.values()) if (x.k === k) h = x;
      let text = lab[k] || '';
      if (k === 'b3' && KICKS.has(this.mode) && this.clear) text = '걷어내기';
      if (h && h.dir && SW[h.mode][k][h.dir]) text = SW[h.mode][k][h.dir][1];
      const sp = el.firstElementChild; if (sp.textContent !== text) sp.textContent = text;
      el.classList.toggle('gone', !lab[k]); if (k === 'b2') el.classList.toggle('on', this.lprs);
      el.classList.toggle('small', text.length > 3 && k !== 'bS');
      for (const v of 'udlr') el.classList.toggle('c' + v, !!set[k][v] && !(k === 'b3' && this.clear));
    }
  }

  read() {
    let mx = this.mx, mz = this.mz; const k = this.keys, now = performance.now();
    const kx = (k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0), kz = (k.has('ArrowUp') ? 1 : 0) - (k.has('ArrowDown') ? 1 : 0);
    // Two arrows are never let go at quite the same moment: for a blink after one of them the diagonal still counts, or the ball would go straight.
    const kd = this.kd; let ax = kx, az = kz;
    if (kx && kz) { kd.x = kx; kd.z = kz; kd.t = now; } else if ((kx || kz) && now - kd.t < 130 && (kx === kd.x || kz === kd.z)) { ax = kd.x; az = kd.z; }
    if (ax || az) { const n = Math.hypot(ax, az); mx = ax / n; mz = az / n; }
    if (this.spAt && this.mode !== 'def') this.spAt = 0; if (this.spAt && now - this.spAt > HARD_MS) { this.spAt = 0; this.acts.push('Sl'); }
    let spr = k.has('KeyE'), prs = this.lprs || (this.mode === 'def' && k.has('KeyQ')), gk = this.mode === 'def' && k.has('KeyW');      // gk: the keeper comes out for as long as it is held
    for (const h of this.held.values()) { if (h.k === 'bS' && now - h.t0 > HOLD_MS) spr = true; if (h.k === 'b2' && this.mode === 'def') { if (h.dir === 'd') gk = true; else prs = true; } }
    if (!spr && this.ch && now < this.sprOff) spr = true;               // moving the thumb from sprint to a kick does not slam the brakes on
    const def = this.mode === 'def', thumb = def && [...this.held.values()].some((h) => h.k === 'bS' && now - h.t0 > HOLD_MS);      // the sprint button also goes after the ball
    const fo = !def ? 0 : k.has('KeyD') ? (k.has('KeyC') ? 2 : 1) : thumb ? 1 : 0, shd = this.mode === 'atk' && k.has('KeyC') && !this.ch && now - this.cAt > SHIELD_MS;
    const acts = this.acts; this.acts = [];
    return { mx, mz, spr, prs, gk, fo, shd, chg: !!this.ch, sh: !!this.ch && this.ch.name === 'b3' && !this.clear && this.mode !== 'ck' && this.mode !== 'gk', acts };
  }
}
