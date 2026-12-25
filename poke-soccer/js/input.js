// Touch pad: floating stick on the left; sprint in the middle of the right pad with pass / through / shoot around it.
// Sprint: tap = dribble skill (or tackle when defending), hold = sprint.
// Pass: swipe up = cross.  Through: swipe up = lobbed through.  Shoot: up chip, right power, down finesse, left fake.
// Pass / through / shoot charge a gauge while held; the kick goes on release with that strength ("B3:72" = shoot at 72%).
const $ = (s) => document.querySelector(s);
const TAP_MS = 200, HOLD_MS = 130, CHARGE_MS = 850, SWIPE_MIN = 0.3;   // a full gauge takes CHARGE_MS; a flicked variant is never weaker than SWIPE_MIN

export class Pad {
  constructor(isRot) {
    this.isRot = isRot;               // () => true when the match screen is turned 90° by CSS
    this.mx = 0; this.mz = 0; this.spr = false; this.acts = [];
    this.keys = new Set(); this.kspr = 0;
    this.ch = null; this.kch = null;  // { name, t0 } while a kick button (or key) is held
    this.stickId = null; this.sx = 0; this.sy = 0;
    this.zone = $('#stickzone'); this.stick = $('#stick'); this.knob = $('#knob');
    this.zone.addEventListener('pointerdown', (e) => this.stickDown(e));
    this.zone.addEventListener('pointermove', (e) => this.stickMove(e));
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) this.zone.addEventListener(ev, (e) => this.stickUp(e));
    this.bindSprint($('#bS'));
    this.bindSwipe($('#b1'), 'B1', ['u']);
    this.bindSwipe($('#b2'), 'B2', ['u']);
    this.bindSwipe($('#b3'), 'B3', ['u', 'r', 'd', 'l']);
    addEventListener('keydown', (e) => this.key(e, true));
    addEventListener('keyup', (e) => this.key(e, false));
    addEventListener('contextmenu', (e) => e.preventDefault());
    this.setMode(true);
  }

  // screen delta -> delta in the (possibly turned) match screen
  loc(dx, dy) { return this.isRot() ? [dy, -dx] : [dx, dy]; }

  stickDown(e) {
    if (this.stickId !== null) return;
    this.stickId = e.pointerId; this.zone.setPointerCapture(e.pointerId);
    this.sx = e.clientX; this.sy = e.clientY;
    const r = this.zone.getBoundingClientRect();
    const [lx, ly] = this.isRot() ? [e.clientY - r.top, r.right - e.clientX] : [e.clientX - r.left, e.clientY - r.top];
    const half = this.stick.offsetWidth / 2;
    this.stick.style.left = (lx - half) + 'px'; this.stick.style.top = (ly - half) + 'px'; this.stick.style.bottom = 'auto';
    this.stickMove(e);
  }
  stickMove(e) {
    if (e.pointerId !== this.stickId) return;
    const R = this.stick.offsetWidth * 0.42;
    let [dx, dy] = this.loc(e.clientX - this.sx, e.clientY - this.sy);
    const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    this.knob.style.transform = `translate(${dx}px,${dy}px)`;
    this.mx = dx / R; this.mz = -dy / R;
  }
  stickUp(e) {
    if (e.pointerId !== this.stickId) return;
    this.stickId = null; this.mx = this.mz = 0; this.knob.style.transform = '';
  }

  bindSprint(el) {
    let id = null, t0 = 0, timer = 0;
    el.addEventListener('pointerdown', (e) => {
      if (id !== null) return;
      id = e.pointerId; el.setPointerCapture(id); t0 = performance.now(); el.classList.add('down');
      timer = setTimeout(() => { this.spr = true; }, HOLD_MS);
      e.preventDefault();
    });
    const up = (e) => {
      if (e.pointerId !== id) return;
      id = null; clearTimeout(timer); el.classList.remove('down'); this.spr = false;
      if (e.type === 'pointerup' && performance.now() - t0 < TAP_MS) this.acts.push('S');
    };
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, up);
  }

  // how full the gauge is (0..1) while a kick button is held in attack, otherwise -1
  gauge(now) { return this.ch && this.attack ? Math.min(1, (now - this.ch.t0) / CHARGE_MS) : -1; }
  power(t0, variant) { const p = Math.min(1, (performance.now() - t0) / CHARGE_MS); return Math.round((variant ? Math.max(p, SWIPE_MIN) : p) * 100); }

  bindSwipe(el, name, dirs) {
    let id = null, x0 = 0, y0 = 0, t0 = 0, fired = false;
    el.addEventListener('pointerdown', (e) => {
      if (id !== null || el.classList.contains('off')) return;
      id = e.pointerId; el.setPointerCapture(id); x0 = e.clientX; y0 = e.clientY; t0 = performance.now(); el.classList.add('down');
      fired = !this.attack;                                   // defending: switch / slide at once, nothing to charge
      if (fired) this.acts.push(name); else this.ch = { name, t0 };
      e.preventDefault();
    });
    const up = (e) => {
      if (e.pointerId !== id) return;
      id = null; el.classList.remove('down');
      if (this.ch && this.ch.name === name) this.ch = null;
      if (e.type !== 'pointerup' || fired) return;
      const [dx, dy] = this.loc(e.clientX - x0, e.clientY - y0);
      const th = el.offsetWidth * 0.36;
      let v = '';
      if (Math.hypot(dx, dy) > th) v = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'r' : 'l') : (dy < 0 ? 'u' : 'd');
      if (!dirs.includes(v)) v = '';
      this.acts.push(name + v + ':' + this.power(t0, v !== ''));
    };
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, up);
  }

  // desktop: arrows / WASD move, Shift sprint (tap = skill), J pass, U cross, K through, I lob, L shoot, O chip, P power, ; finesse, M fake
  key(e, down) {
    if (e.target && e.target.tagName === 'INPUT') return;
    const c = e.code;
    if (c === 'ShiftLeft' || c === 'ShiftRight') {
      if (down && !this.kspr) this.kspr = performance.now();
      if (!down) { if (performance.now() - this.kspr < TAP_MS) this.acts.push('S'); this.kspr = 0; }
      return;
    }
    const map = { KeyJ: 'B1', KeyU: 'B1u', KeyK: 'B2', KeyI: 'B2u', KeyL: 'B3', Space: 'B3', KeyO: 'B3u', KeyP: 'B3r', Semicolon: 'B3d', KeyM: 'B3l' };
    if (map[c]) { // held like the buttons: the kick goes when the key comes up
      const a = map[c], name = a.slice(0, 2);
      if (down && !e.repeat) { if (!this.attack) { this.acts.push(a); this.kch = null; } else { this.kch = { c, t0: performance.now() }; this.ch = { name, t0: this.kch.t0 }; } }
      else if (!down && this.kch && this.kch.c === c) { this.acts.push(a + ':' + this.power(this.kch.t0, a.length > 2)); this.kch = null; if (this.ch && this.ch.name === name) this.ch = null; }
      e.preventDefault(); return;
    }
    if (down) this.keys.add(c); else this.keys.delete(c);
    if (c.startsWith('Arrow')) e.preventDefault();
  }

  // attack labels vs defence labels
  setMode(attack) {
    if (this.attack === attack) return;
    this.attack = attack;
    $('#b1 span').textContent = attack ? '패스' : '전환';
    $('#b2 span').textContent = attack ? '스루' : '';
    $('#b3 span').textContent = attack ? '슛' : '슬라이딩';
    $('#b2').classList.toggle('off', !attack);
    $('#b3').classList.toggle('small', !attack);
  }

  read() {
    let mx = this.mx, mz = this.mz, spr = this.spr;
    const k = this.keys;
    const kx = (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0);
    const kz = (k.has('ArrowUp') || k.has('KeyW') ? 1 : 0) - (k.has('ArrowDown') || k.has('KeyS') ? 1 : 0);
    if (kx || kz) { const n = Math.hypot(kx, kz); mx = kx / n; mz = kz / n; }
    if (this.kspr && performance.now() - this.kspr > HOLD_MS) spr = true;
    const acts = this.acts; this.acts = [];
    return { mx, mz, spr, acts };
  }
}
