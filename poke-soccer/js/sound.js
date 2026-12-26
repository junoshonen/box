// Everything you hear is made on the spot with Web Audio: no sound files to load. Also the phone's vibration.
const A = window.AudioContext || window.webkitAudioContext;
let ac = null, out = null, noise = null, crowd = null, on = true, buzz = true, mood = 0.25, lift = 0, liftT = 0, nextClap = 0, clapN = 0;
const R = Math.random;
const read = (k) => { try { return localStorage.getItem(k) !== '0'; } catch (e) { return true; } }, write = (k, v) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch (e) { /* private mode */ } };
on = read('pokesoccer.sound'); buzz = read('pokesoccer.buzz');
export const soundOn = () => on, buzzOn = () => buzz, canBuzz = () => !!navigator.vibrate;
export function setSound(v) { on = v; write('pokesoccer.sound', v); if (out) out.gain.setTargetAtTime(v ? 0.9 : 0, ac.currentTime, 0.03); }
export function setBuzz(v) { buzz = v; write('pokesoccer.buzz', v); if (v) shake(30); }
export function shake(p) { if (buzz && navigator.vibrate) { try { navigator.vibrate(p); } catch (e) { /* not allowed yet */ } } }

// browsers only let sound start from a touch
export function wakeSound() {
  if (!A) return;
  if (!ac) {
    try { ac = new A(); } catch (e) { return; }
    out = ac.createGain(); out.gain.value = on ? 0.9 : 0;
    const lim = ac.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 8; lim.attack.value = 0.003; lim.release.value = 0.18; out.connect(lim); lim.connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume();
}
document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) ac.suspend(); else ac.resume(); });
const live = () => ac && on && ac.state === 'running';

// ---- building blocks: v volume, t start (s from now), d length
let up = 1;   // evens out the loudness of the different moves
function amp(v, t, a, d, pan) { v *= up; const g = ac.createGain(), T = ac.currentTime + t; g.gain.setValueAtTime(0.0001, T); g.gain.linearRampToValueAtTime(v, T + a); g.gain.exponentialRampToValueAtTime(0.0001, T + d); let o = g; if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = Math.max(-0.8, Math.min(0.8, pan)); g.connect(p); o = p; } o.connect(out); return g; }
function tone(type, f0, f1, v, d, o = {}) { const t = o.t || 0, T = ac.currentTime + t, q = ac.createOscillator(); q.type = type; q.frequency.setValueAtTime(f0, T); q.frequency.exponentialRampToValueAtTime(Math.max(20, f1), T + (o.fd || d)); if (o.vib) { const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = o.vib[0]; lg.gain.value = o.vib[1]; l.connect(lg); lg.connect(q.frequency); l.start(T); l.stop(T + d); } q.connect(amp(v, t, o.a || 0.004, d, o.pan)); q.start(T); q.stop(T + d + 0.02); }
function hiss(type, f0, f1, v, d, o = {}) { const t = o.t || 0, T = ac.currentTime + t, s = ac.createBufferSource(), f = ac.createBiquadFilter(); s.buffer = noise; s.loop = true; f.type = type; f.Q.value = o.q || 0.8; f.frequency.setValueAtTime(f0, T); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), T + d); s.connect(f); f.connect(amp(v, t, o.a || 0.004, d, o.pan)); s.start(T, R() * 2); s.stop(T + d + 0.02); }

// ---- the match
export function kick(power, pan) { if (!live()) return; tone('sine', 150 + power * 40, 48, 0.35 + power * 0.4, 0.12 + power * 0.06, { pan }); hiss('bandpass', 1900, 700, 0.14 + power * 0.22, 0.05, { q: 0.7, pan }); }
export function bounce(v, pan) { if (live()) tone('sine', 120, 60, Math.min(0.25, v), 0.09, { pan }); }
export function tackle(pan) { if (!live()) return; hiss('lowpass', 900, 160, 0.42, 0.16, { pan }); tone('sine', 95, 45, 0.4, 0.13, { pan }); }
export function catchBall(pan) { if (!live()) return; hiss('lowpass', 1500, 300, 0.4, 0.1, { pan }); tone('triangle', 170, 70, 0.3, 0.1, { pan }); }
export function net() { if (!live()) return; hiss('highpass', 2600, 1500, 0.3, 0.45, { a: 0.02 }); hiss('bandpass', 700, 260, 0.35, 0.3); }
function peep(t, d) { for (const f of [2790, 2960]) tone('square', f, f, 0.1, d, { t, vib: [38, 120], a: 0.01 }); hiss('bandpass', 2900, 2900, 0.07, d, { t, q: 6, a: 0.01 }); }
export function whistle(k) { if (!live()) return; if (k === 'end') { peep(0, 0.3); peep(0.42, 0.3); peep(0.84, 1.0); } else if (k === 'half') { peep(0, 0.32); peep(0.46, 0.75); } else if (k === 'foul') peep(0, 0.5); else peep(0, 0.42); }
export function tap() { if (live()) tone('triangle', 660, 520, 0.12, 0.06); }

const UP = { water: 2.2, fire: 1.8, grass: 2.2, flying: 2.4, bug: 1.8, normal: 2.3, fairy: 1.8, poison: 1.5, dark: 1.3, electric: 0.7, ice: 1.2, ghost: 0.75 };
// the sound of a move, by its type
export function move(type, pan) {
  if (!live()) return; const P = { pan }, N = (n, f) => { for (let i = 0; i < n; i++) f(i); };
  const M = {
    fire: () => { hiss('lowpass', 500, 2400, 0.55, 0.5, { a: 0.06, pan }); hiss('bandpass', 220, 90, 0.5, 0.6, { a: 0.03, pan }); N(5, (i) => hiss('highpass', 3000, 2000, 0.12, 0.03, { t: 0.08 + i * 0.07 + R() * 0.03, pan })); },
    water: () => { hiss('bandpass', 500, 1700, 0.5, 0.45, { a: 0.05, q: 1.4, pan }); N(6, (i) => tone('sine', 300 + R() * 500, 900 + R() * 700, 0.1, 0.07, { t: i * 0.06, pan })); },
    electric: () => N(9, (i) => { tone('sawtooth', 700 + R() * 2600, 120 + R() * 400, 0.13, 0.05, { t: i * 0.035 + R() * 0.02, pan }); hiss('highpass', 4200, 2500, 0.14, 0.03, { t: i * 0.035, pan }); }),
    grass: () => N(6, (i) => hiss('bandpass', 5200, 1700, 0.26, 0.09, { t: i * 0.05, q: 1.6, pan })),
    ice: () => { N(7, (i) => tone('sine', 1500 + R() * 2600, 1400 + R() * 2400, 0.09, 0.35, { t: i * 0.045, pan })); hiss('highpass', 5000, 3500, 0.12, 0.4, P); },
    fighting: () => { tone('sine', 190, 45, 0.7, 0.16, P); hiss('lowpass', 2200, 200, 0.5, 0.09, P); },
    poison: () => N(8, (i) => tone('sine', 130 + R() * 160, 330 + R() * 260, 0.16, 0.08, { t: i * 0.055, pan })),
    ground: () => { hiss('lowpass', 180, 60, 0.95, 0.7, { a: 0.03, pan }); tone('sine', 62, 34, 0.6, 0.6, P); },
    rock: () => N(6, (i) => { hiss('lowpass', 700, 140, 0.45, 0.09, { t: i * 0.065, pan }); tone('triangle', 120 + R() * 60, 50, 0.3, 0.08, { t: i * 0.065, pan }); }),
    flying: () => { hiss('bandpass', 420, 1500, 0.5, 0.3, { a: 0.1, q: 1.6, pan }); hiss('bandpass', 1400, 380, 0.4, 0.35, { t: 0.22, a: 0.05, q: 1.6, pan }); },
    psychic: () => { tone('sine', 520, 1250, 0.22, 0.55, { vib: [13, 60], a: 0.06, pan }); tone('sine', 780, 1880, 0.1, 0.55, { vib: [13, 90], a: 0.06, pan }); },
    bug: () => { tone('sawtooth', 210, 260, 0.14, 0.4, { vib: [46, 80], a: 0.03, pan }); tone('sawtooth', 317, 380, 0.09, 0.4, { vib: [51, 90], a: 0.03, pan }); },
    ghost: () => { tone('sine', 420, 110, 0.28, 0.7, { vib: [5, 22], a: 0.1, pan }); tone('sine', 447, 116, 0.22, 0.7, { vib: [6, 24], a: 0.1, pan }); },
    dragon: () => { tone('sawtooth', 120, 62, 0.32, 0.6, { vib: [24, 26], a: 0.05, pan }); hiss('lowpass', 520, 200, 0.4, 0.55, { a: 0.05, pan }); },
    dark: () => { tone('sawtooth', 96, 40, 0.3, 0.45, { a: 0.02, pan }); hiss('bandpass', 900, 160, 0.35, 0.4, { q: 1.2, pan }); },
    steel: () => { for (const f of [523, 1213, 1871, 2740]) tone('triangle', f, f * 0.995, 0.13, 0.6, P); hiss('highpass', 4000, 3000, 0.2, 0.05, P); },
    fairy: () => N(6, (i) => tone('sine', 1100 * Math.pow(1.19, i), 1120 * Math.pow(1.19, i), 0.1, 0.25, { t: i * 0.05, pan })),
    normal: () => { hiss('bandpass', 700, 1900, 0.42, 0.22, { a: 0.05, q: 1.2, pan }); tone('triangle', 330, 660, 0.12, 0.18, P); },
  };
  up = UP[type] || 1; (M[type] || M.normal)(); up = 1;
}

// ---- the crowd: a murmur that grows near goal, swells for a chance, and roars for a goal
function band(f, q, v) { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain(); s.buffer = noise; s.loop = true; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.value = v; l.frequency.value = 0.12 + R() * 0.3; lg.gain.value = v * 0.35; l.connect(lg); lg.connect(g.gain); s.connect(b); b.connect(g); g.connect(crowd.g); s.start(0, R() * 2); l.start(); crowd.all.push(s, l); }
export function crowdStart() { if (!ac || crowd) return; const g = ac.createGain(); g.gain.value = 0; g.connect(out); crowd = { g, all: [] }; band(420, 0.7, 0.5); band(780, 0.9, 0.38); band(1350, 1.1, 0.16); band(240, 0.8, 0.3); mood = 0.25; lift = 0; nextClap = ac.currentTime + 9; }
export function crowdStop() { if (!crowd) return; const c = crowd; crowd = null; c.g.gain.setTargetAtTime(0, ac.currentTime, 0.3); setTimeout(() => { for (const n of c.all) try { n.stop(); } catch (e) { /* already */ } c.g.disconnect(); }, 1500); }
// near: 0 midfield .. 1 on the goal line
export function crowdTick(near, playing) {
  if (!crowd) { if (live()) crowdStart(); return; } if (!live()) return;
  const T = ac.currentTime; if (T > liftT) lift *= 0.985;
  mood += ((playing ? 0.16 + near * near * 0.3 : 0.2) - mood) * 0.02; crowd.g.gain.setTargetAtTime(Math.min(1.1, mood + lift) * 1.5, T, 0.12);
  if (T > nextClap - 0.1) { // hand claps and a drum now and then
    const pat = [0, 0.42, 0.84, 1.05, 1.26, 1.68, 1.89, 2.1, 2.31, 2.73], b = nextClap - T;
    for (const x of pat) { for (let i = 0; i < 3; i++) hiss('bandpass', 1300 + R() * 500, 1000, 0.05, 0.06, { t: b + x + R() * 0.03, q: 1.1, pan: R() * 1.4 - 0.7 }); tone('sine', 105, 55, 0.12, 0.16, { t: b + x }); }
    nextClap = T + (++clapN % 3 ? 3.2 : 16 + R() * 14);
  }
}
export function crowdHush() { if (crowd) crowd.g.gain.setTargetAtTime(0, ac.currentTime, 0.05); }      // the match is paused
export function swell(v, hold = 0.5) { if (!live() || !crowd) return; lift = Math.max(lift, v); liftT = ac.currentTime + hold; }
function voices(n, f0, f1, d, v) { for (let i = 0; i < n; i++) { const f = f0 * (0.8 + R() * 0.55), t = R() * 0.25, T = ac.currentTime + t, q = ac.createOscillator(), b = ac.createBiquadFilter(); q.type = 'sawtooth'; q.frequency.setValueAtTime(f, T); q.frequency.linearRampToValueAtTime(f * f1, T + d * 0.35); q.frequency.linearRampToValueAtTime(f * f1 * 0.86, T + d); b.type = 'bandpass'; b.frequency.value = 650 + R() * 500; b.Q.value = 2.2; q.connect(b); b.connect(amp(v, t, 0.12, d, R() * 1.6 - 0.8)); q.start(T); q.stop(T + d + 0.05); } }
export function roar() { if (!live()) return; swell(1.0, 3.2); voices(12, 210, 1.35, 2.8, 0.085); hiss('bandpass', 700, 1100, 0.4, 3, { a: 0.15, q: 0.5 }); }
export function groan() { if (!live()) return; swell(0.42, 0.5); voices(8, 230, 0.72, 1.1, 0.055); }
