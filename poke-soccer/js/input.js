// Touch pad. The stick's base never moves: only the direction from its centre to the thumb counts, however far away the thumb is.
// A button acts on press, on release or the moment it is swiped, and shows the name of what is about to happen.
//   attack:  pass (up lofted, left driven, right driven low ball, down pass and go) · through (up lobbed, down send a run)
//            shoot (up chip, right power, down finesse, left fake; "clear" in our own half) · sprint (tap or swipe = skill, hold = sprint)
//   defence: switch · press (tap = on until the ball changes hands or tapped again, held = while held) · slide · sprint (tap = tackle, swipe left = hard tackle, hold = sprint and chase)
// Kicks charge a gauge from the moment they are pressed. A normal tap is the normal strength (0); beyond that it adds up to 100 ("B3:72").
const $ = (s) => document.querySelector(s);
const TAP_MS = 240, HOLD_MS = 110, FULL_MS = 480, TAP_PART = 0.46;     // the gauge is full after FULL_MS; the first TAP_PART of it is "just a tap"


const KEYS = ['b1', 'b2', 'b3', 'bS'];
const SW = {
  atk: { b1: { u: ['B1u', '띄우기'], l: ['B1l', '드리븐\n패스'], r: ['B1r', '드리븐\n띄우기'], d: ['B1d', '패스 후\n침투'] },
    b2: { u: ['B2u', '로빙\n스루'], d: ['B2d!', '침투\n지시'] },
    b3: { u: ['B3u', '칩 슛'], r: ['B3r', '파워 슛'], d: ['B3d', '감아차기'], l: ['B3l!', '페이크'] },
    bS: { u: ['Su!', '개인기'], d: ['Sd!', '개인기'], l: ['Sl!', '개인기'], r: ['Sr!', '개인기'] } },
  def: { b1: {}, b2: {}, b3: {}, bS: { l: ['Sl!', '강한\n태클'] } },
  fk: { b1: { u: ['B1u', '띄우기'], l: ['B1l', '드리븐\n패스'], r: ['B1r', '드리븐\n띄우기'] }, b2: { u: ['B2u', '로빙\n스루'] }, b3: { u: ['B3u', '칩 슛'], r: ['B3r', '파워 슛'], d: ['B3d', '감아차기'] }, bS: {} },
  ck: { b1: {}, b2: {}, b3: { r: ['B3r', '낮고\n빠르게'] }, bS: {} }, ti: { b1: {}, b2: {}, b3: {}, bS: {} },
  pk: { b1: {}, b2: {}, b3: { u: ['B3u', '칩 슛'], r: ['B3r', '파워 슛'], d: ['B3d', '감아차기'] }, bS: {} }, pkd: { b1: {}, b2: {}, b3: {}, bS: {} },
  ko: { b1: {}, b2: {}, b3: {}, bS: {} }, none: { b1: {}, b2: {}, b3: {}, bS: {} },
};                                                                      // "!" = happens during the swipe, not on release
const LABEL = { atk: { b1: '패스', b2: '스루', b3: '슛', bS: '질주\n&\n스킬' }, def: { b1: '변경', b2: '압박 수비', b3: '슬라이딩', bS: '질주\n&\n태클' }, ko: { b1: '킥오프' }, ck: { b1: '짧은\n패스', b3: '크로스' }, ti: { b1: '던지기' }, fk: { b1: '패스', b2: '스루', b3: '슛' }, pk: { b3: '슛' }, pkd: { bS: '다이빙' }, none: {} };
const KICKS = new Set(['atk', 'fk', 'pk', 'ck', 'ti']);                              // modes in which the buttons kick the ball

// the moment the finger really touched, not the moment we got round to it
const when = (e) => { const n = performance.now(); return e.timeStamp > 0 && e.timeStamp <= n && n - e.timeStamp < 1000 ? e.timeStamp : n; };

export class Pad {
  constructor(isRot) {
    this.isRot = isRot;                                                 // () => true when the match screen is turned 90° by CSS
    this.mx = 0; this.mz = 0; this.acts = []; this.keys = new Set(); this.kspr = 0; this.kprs = false; this.lprs = false;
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
  reset() { for (const h of this.held.values()) this.el[h.k].classList.remove('down', 'u', 'd', 'l', 'r'); this.held.clear(); this.ch = null; this.keys.clear(); this.kspr = 0; this.kprs = this.lprs = false; this.acts = []; this.mx = this.mz = 0; this.stickId = null; this.showStick(); this.paint(); }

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
    if (h.k === 'b2' && h.mode === 'def' && this.mode === 'def' && !h.was && e.type === 'pointerup' && now - h.t0 < 350) this.lprs = true;
    const mine = this.ch && this.ch.h === h; if (mine) this.ch = null;
    if (!h.fired && mine && e.type === 'pointerup' && KICKS.has(this.mode)) this.kick(h.k, h.dir ? SW[h.mode][h.k][h.dir][0] : 'B' + h.k[1], h.t0, now);
    this.paint();
  }
  kick(k, code, t0, now) { const raw = Math.min(1, (now - t0) / FULL_MS); this.acts.push(code + ':' + Math.round(Math.max(0, (raw - TAP_PART) / (1 - TAP_PART)) * 100)); this.done = { v: raw, t: performance.now(), shot: k === 'b3' && !this.clear }; }

  // how full the bar is (0..1), or -1 when there is nothing to show; stays up for a moment after the kick
  gauge(now) {
    if (this.ch) return { v: Math.min(1, (now - this.ch.t0) / FULL_MS), shot: this.ch.name === 'b3' && !this.clear, live: true };
    return this.done && now - this.done.t < 700 ? { v: this.done.v, shot: this.done.shot, live: false } : null;
  }

  // desktop: arrows / WASD move, Shift sprint (tap = skill or tackle), J pass, U loft, H driven, N pass and go, K through (defence: press), I lob,
  // G send a run, L or Space shoot (defence: slide), O chip, P power, ; finesse, M fake
  key(e, down) {
    if (e.target && e.target.tagName === 'INPUT') return;
    const c = e.code, now = when(e);
    if (c === 'ShiftLeft' || c === 'ShiftRight') { if (down && !this.kspr) this.kspr = now; if (!down) { if (now - this.kspr < TAP_MS) this.acts.push('S'); this.kspr = 0; } return; }
    const map = { KeyJ: 'B1', KeyU: 'B1u', KeyH: 'B1l', KeyN: 'B1d', KeyK: 'B2', KeyI: 'B2u', KeyG: 'B2d', KeyL: 'B3', Space: 'B3', KeyO: 'B3u', KeyP: 'B3r', Semicolon: 'B3d', KeyM: 'B3l' };
    if (map[c]) {
      const a = map[c], k = 'b' + a[1]; e.preventDefault();
      if (down && !e.repeat) {
        if (this.mode === 'ko') this.acts.push('B1');
        else if (this.mode === 'def') { if (k === 'b1') this.acts.push('D1'); else if (k === 'b2') this.kprs = true; else this.acts.push('D3'); }
        else if (this.mode === 'pkd') this.acts.push('DV');
        else if (a === 'B3l' || a === 'B2d') this.acts.push(a);
        else if (KICKS.has(this.mode)) { this.kch = { c, t0: now }; this.ch = { name: k, t0: now }; }
      } else if (!down) {
        if (k === 'b2') this.kprs = false;
        if (this.kch && this.kch.c === c) { if (this.ch && KICKS.has(this.mode)) this.kick(k, a, this.kch.t0, now); this.kch = null; this.ch = null; }
      }
      return;
    }
    if (down) this.keys.add(c); else this.keys.delete(c);
    if (c.startsWith('Arrow')) e.preventDefault();
  }

  // mode: 'atk' | 'def' | 'ko' (we may kick off) | 'fk' free kick | 'pk' penalty | 'pkd' keeper at a penalty | 'ck' corner | 'ti' throw-in | 'none';  clear: the shot button is a clearance here
  setMode(mode, clear) {
    if (this.mode === mode && this.clear === clear) return;
    if (this.mode !== mode && this.ch) this.ch = null;                  // possession changed: whatever was being charged is off
    if (this.mode !== mode) this.lprs = false;
    this.mode = mode; this.clear = clear; this.paint();
  }
  paint() {
    const set = SW[this.mode], lab = LABEL[this.mode]; if (!set) return;
    for (const k of KEYS) {
      const el = this.el[k]; let h = null; for (const x of this.held.values()) if (x.k === k) h = x;
      let text = lab[k] || '';
      if (k === 'b3' && KICKS.has(this.mode) && this.clear) text = '클리어';
      if (h && h.dir && SW[h.mode][k][h.dir]) text = SW[h.mode][k][h.dir][1];
      const sp = el.firstElementChild; if (sp.textContent !== text) sp.textContent = text;
      el.classList.toggle('gone', !lab[k]); if (k === 'b2') el.classList.toggle('on', this.lprs);
      el.classList.toggle('small', text.length > 3 && k !== 'bS');
      for (const v of 'udlr') el.classList.toggle('c' + v, !!set[k][v] && !(k === 'b3' && this.clear));
    }
  }

  read() {
    let mx = this.mx, mz = this.mz; const k = this.keys, now = performance.now();
    const kx = (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0), kz = (k.has('ArrowUp') || k.has('KeyW') ? 1 : 0) - (k.has('ArrowDown') || k.has('KeyS') ? 1 : 0);
    if (kx || kz) { const n = Math.hypot(kx, kz); mx = kx / n; mz = kz / n; }
    let spr = this.kspr > 0 && now - this.kspr > HOLD_MS, prs = this.kprs || this.lprs;
    for (const h of this.held.values()) { if (h.k === 'bS' && now - h.t0 > HOLD_MS) spr = true; if (h.k === 'b2' && this.mode === 'def') prs = true; }
    if (!spr && this.ch && now < this.sprOff) spr = true;               // moving the thumb from sprint to a kick does not slam the brakes on
    const acts = this.acts; this.acts = [];
    return { mx, mz, spr, prs, chg: !!this.ch, sh: !!this.ch && this.ch.name === 'b3' && !this.clear && this.mode !== 'ck', acts };
  }
}
