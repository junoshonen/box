// Broadcast-style 3D pitch with upright 2D Pokémon (three.js).
import * as THREE from '../vendor/three.module.min.js';
import { styleOf } from './movefx.js?v=38';
import { img } from './data.js?v=38';
import { L, Wd, K, RING, GZ0, GZ1, GH, DOWN, SLIDE, DIVE, HOLD, OUT } from './sim.js?v=38';

const BLUE = 0x2a6cf0, RED = 0xe63a33, YEL = 0xffe640;
const BALL_R = 0.36;   // drawn larger than a real ball so it reads on a phone
// camera: distance to the spot it looks at, how steeply it looks down, how far past the goal line / touchlines it may show
const CAM_D = 138, CAM_TILT = 38 * Math.PI / 180, CAM_OUT = 10, CAM_NEAR = 8, CAM_FAR = 12;

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, repeat) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

function pitchTexture() {
  const W = 3072, H = Math.round(W * Wd / L), c = canvas(W, H), g = c.getContext('2d'), s = W / L, N = 24;
  for (let i = 0; i < N; i++) { g.fillStyle = i % 2 ? '#2b8a32' : '#36a03d'; g.fillRect(Math.floor(i * W / N), 0, Math.ceil(W / N) + 1, H); }
  for (let i = 0; i < 52000; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.045)'; g.fillRect(Math.random() * W, Math.random() * H, 2, 1 + Math.random() * 3); }
  const Y = (z) => (Wd - z) * s, X = (x) => x * s, m = (v) => v * K * s;      // m(): a real-pitch length in texture pixels
  g.strokeStyle = 'rgba(248,252,248,.95)'; g.fillStyle = 'rgba(248,252,248,.95)'; g.lineWidth = 0.27 * s;
  const lw = g.lineWidth / 2;
  g.strokeRect(lw, lw, W - 2 * lw, H - 2 * lw);
  g.beginPath(); g.moveTo(X(L / 2), 0); g.lineTo(X(L / 2), H); g.stroke();
  g.beginPath(); g.arc(X(L / 2), Y(Wd / 2), m(9.15), 0, 7); g.stroke();
  g.beginPath(); g.arc(X(L / 2), Y(Wd / 2), 0.45 * s, 0, 7); g.fill();
  for (const [gx, d] of [[0, 1], [L, -1]]) {
    g.strokeRect(Math.min(X(gx), X(gx + d * 16.5 * K)) + (d > 0 ? lw : 0), Y(Wd / 2) - m(20.16), m(16.5) - lw, m(40.32));
    g.strokeRect(Math.min(X(gx), X(gx + d * 5.5 * K)) + (d > 0 ? lw : 0), Y(Wd / 2) - m(9.16), m(5.5) - lw, m(18.32));
    g.beginPath(); g.arc(X(gx + d * 11 * K), Y(Wd / 2), 0.42 * s, 0, 7); g.fill();
    const a = Math.acos(5.5 / 9.15);
    g.beginPath(); g.arc(X(gx + d * 11 * K), Y(Wd / 2), m(9.15), d > 0 ? -a : Math.PI - a, d > 0 ? a : Math.PI + a); g.stroke();
    for (const z of [0, Wd]) { g.beginPath(); g.arc(X(gx), Y(z), m(1), 0, 7); g.stroke(); }
  }
  return tex(c);
}

function crowdTexture() {
  const W = 1024, H = 512, c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#151a2b'; g.fillRect(0, 0, W, H);
  const shirts = ['#b3312c', '#b3312c', '#2756b8', '#2756b8', '#c9ccd6', '#c9ccd6', '#1b2033', '#1b2033', '#1b2033', '#c9a52a', '#6f7584', '#8e2222'];
  const skins = ['#d9b094', '#b98a6a', '#8a5e45', '#5a3f30', '#e3c3ab'];
  for (let r = 0; r < 32; r++) for (let i = 0; i < 51; i++) {
    if (Math.random() < 0.06) continue;
    const x = 10 + i * 20 + (Math.random() - 0.5) * 3, y = H - r * 16 - 2, k = 0.62 + Math.random() * 0.3;
    g.globalAlpha = k;
    g.fillStyle = shirts[(Math.random() * shirts.length) | 0];
    g.beginPath(); g.ellipse(x, y - 5, 8, 7, 0, 0, 7); g.fill();
    g.fillStyle = skins[(Math.random() * skins.length) | 0];
    g.beginPath(); g.arc(x, y - 12.5, 3.6, 0, 7); g.fill();
  }
  g.globalAlpha = 1;
  return c;
}

function boardTexture() {
  const cols = ['#f2f4fa', '#1a59d9', '#e62933', '#fac71a', '#141a29', '#1a9e6b'], words = ['MATCH DAY', 'KICK OFF', 'GOAL LINE', 'FULL TIME', 'NIGHT LEAGUE', 'HOME & AWAY'];
  const W = 2048, H = 64, c = canvas(W, H), g = c.getContext('2d'), seg = W / 6;
  g.font = '700 40px Impact, "Arial Narrow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 6; i++) { g.fillStyle = cols[i]; g.fillRect(i * seg, 0, seg + 1, H); g.fillStyle = (i === 0 || i === 3) ? '#101624' : '#fff'; g.fillText(words[i], i * seg + seg / 2, H / 2 + 2); }
  return c;
}

function netTexture() {
  const c = canvas(64, 64), g = c.getContext('2d');
  g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 3; g.strokeRect(0, 0, 64, 64);
  return c;
}

function shadowTexture() {
  const c = canvas(128, 128), g = c.getContext('2d');
  g.translate(64, 64);
  for (const a of [0.5, 2.64, 3.64, 5.78]) { // four floodlights
    g.save(); g.rotate(a); const gr = g.createRadialGradient(26, 0, 0, 26, 0, 30); gr.addColorStop(0, 'rgba(0,10,0,.30)'); gr.addColorStop(1, 'rgba(0,10,0,0)');
    g.fillStyle = gr; g.scale(1, 0.3); g.beginPath(); g.arc(26, 0, 30, 0, 7); g.fill(); g.restore();
  }
  const gr = g.createRadialGradient(0, 0, 2, 0, 0, 20); gr.addColorStop(0, 'rgba(0,10,0,.50)'); gr.addColorStop(1, 'rgba(0,10,0,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 20, 0, 7); g.fill();
  return c;
}

function ballTexture() {
  const c = canvas(128, 64), g = c.getContext('2d');
  g.fillStyle = '#f6f7fa'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#14161c';
  for (const [x, y] of [[16, 16], [48, 44], [80, 18], [112, 46], [32, 60], [96, 2], [64, 30]]) { g.beginPath(); g.arc(x, y, 7.5, 0, 7); g.fill(); }
  return c;
}

function quad(a, b, c2, d, map, color) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c2, ...d], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: map || null, color: color === undefined ? 0xffffff : color, side: THREE.DoubleSide }));
}

// crop box of the visible pixels of both animation frames
function alphaBox(images) {
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (const im of images) {
    const c = canvas(im.width, im.height), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(im, 0, 0);
    let d;
    try { d = g.getImageData(0, 0, im.width, im.height).data; } catch (e) { return [0, 0, im.width, im.height]; }
    for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width; x++) if (d[(y * im.width + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return [0, 0, images[0].width, images[0].height];
  return [x0, y0, x1 + 1, y1 + 1];
}
const loadImage = (src) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('img ' + src)); im.src = src; });


const picture = (id) => Promise.all([loadImage(img(id, 0)), loadImage(img(id, 1))]).then((ims) => ({ ims, box: alphaBox(ims) })).catch(() => null);

// ------------------------------------------------------------------ type-themed effects
// All particles are one draw call. Colours are premultiplied so glowing (additive) and solid particles can mix.
function fxAtlas() {
  const S = 128, c = canvas(S * 4, S * 4), g = c.getContext('2d');
  const cell = (i, fn) => { g.save(); g.translate((i % 4) * S + S / 2, Math.floor(i / 4) * S + S / 2); g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round'; fn(); g.restore(); };
  const soft = (r0, a0 = 1, mid = 0.55) => { const r = g.createRadialGradient(0, 0, 0, 0, 0, r0); r.addColorStop(0, `rgba(255,255,255,${a0})`); r.addColorStop(0.35, `rgba(255,255,255,${a0 * mid})`); r.addColorStop(1, 'rgba(255,255,255,0)'); return r; };
  cell(0, () => { g.fillStyle = soft(60); g.beginPath(); g.arc(0, 0, 60, 0, 7); g.fill(); });                                                 // glow
  cell(1, () => { for (const a of [0, Math.PI / 2]) { g.save(); g.rotate(a); g.beginPath(); g.moveTo(-56, 0); g.quadraticCurveTo(0, -8, 56, 0); g.quadraticCurveTo(0, 8, -56, 0); g.fill(); g.restore(); } g.beginPath(); g.arc(0, 0, 9, 0, 7); g.fill(); });   // spark
  cell(2, () => { g.shadowColor = '#fff'; g.shadowBlur = 10; g.lineWidth = 7; g.beginPath(); g.moveTo(-50, -40); g.lineTo(-18, -8); g.lineTo(-30, 6); g.lineTo(8, 10); g.lineTo(-6, 30); g.lineTo(50, 44); g.stroke(); g.lineWidth = 3.5; g.beginPath(); g.moveTo(-18, -8); g.lineTo(14, -34); g.moveTo(8, 10); g.lineTo(40, -6); g.stroke(); });   // bolt
  cell(3, () => { g.fillStyle = soft(58, 1, 0.8); g.beginPath(); g.moveTo(0, -56); g.bezierCurveTo(30, -18, 40, 10, 26, 34); g.bezierCurveTo(14, 54, -14, 54, -26, 34); g.bezierCurveTo(-40, 10, -30, -18, 0, -56); g.fill(); });   // flame
  cell(4, () => { g.beginPath(); g.moveTo(0, -50); g.bezierCurveTo(26, -10, 34, 10, 22, 30); g.bezierCurveTo(12, 46, -12, 46, -22, 30); g.bezierCurveTo(-34, 10, -26, -10, 0, -50); g.fill(); });   // drop
  cell(5, () => { g.beginPath(); g.moveTo(-52, 0); g.quadraticCurveTo(0, -36, 52, 0); g.quadraticCurveTo(0, 36, -52, 0); g.fill(); g.globalCompositeOperation = 'destination-out'; g.lineWidth = 4; g.beginPath(); g.moveTo(-40, 0); g.lineTo(40, 0); g.stroke(); });   // leaf
  cell(6, () => { g.lineWidth = 6; for (let k = 0; k < 3; k++) { g.save(); g.rotate(k * Math.PI / 3); g.beginPath(); g.moveTo(-50, 0); g.lineTo(50, 0); for (const q of [-1, 1]) { g.moveTo(q * 30, 0); g.lineTo(q * 42, -12); g.moveTo(q * 30, 0); g.lineTo(q * 42, 12); } g.stroke(); g.restore(); } });   // flake
  cell(7, () => { g.beginPath(); g.moveTo(-40, -10); g.lineTo(-8, -46); g.lineTo(38, -22); g.lineTo(44, 18); g.lineTo(6, 46); g.lineTo(-36, 28); g.closePath(); g.fill(); });   // shard
  cell(8, () => { g.lineWidth = 9; g.beginPath(); g.arc(0, 0, 48, 0, 7); g.stroke(); });                                                       // ring
  cell(9, () => { for (const [x, y, r0] of [[-14, 6, 34], [16, -8, 30], [4, 16, 28], [-6, -16, 26]]) { g.save(); g.translate(x, y); g.fillStyle = soft(r0, 0.75, 0.7); g.beginPath(); g.arc(0, 0, r0, 0, 7); g.fill(); g.restore(); } });   // smoke
  cell(10, () => { g.scale(1, 0.16); g.fillStyle = soft(60); g.beginPath(); g.arc(0, 0, 60, 0, 7); g.fill(); });                               // streak
  cell(11, () => { g.lineWidth = 5; g.beginPath(); g.arc(0, 0, 40, 0, 7); g.stroke(); g.globalAlpha = 0.3; g.beginPath(); g.arc(0, 0, 40, 0, 7); g.fill(); g.globalAlpha = 1; g.beginPath(); g.arc(-14, -14, 8, 0, 7); g.fill(); });   // bubble
  cell(12, () => { g.beginPath(); for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8, r0 = k % 2 ? 22 : 56; g.lineTo(Math.cos(a) * r0, Math.sin(a) * r0); } g.closePath(); g.fill(); });   // impact
  cell(13, () => { g.beginPath(); g.moveTo(-54, 6); g.quadraticCurveTo(-10, -30, 54, -8); g.quadraticCurveTo(0, 14, -54, 6); g.fill(); });   // feather
  cell(14, () => { g.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; g.lineTo(Math.cos(a) * 44, Math.sin(a) * 44); } g.closePath(); g.fill(); });   // hexagon
  cell(15, () => { g.beginPath(); g.arc(0, 0, 30, 0, 7); g.fill(); });                                                                        // dot
  return c;
}

// c colours · tex shapes · add 1 glowing..0 solid · g gravity · up rise · sp scatter · life s · size start→end (m) · spin · tip: drawn upright
const FXT = {
  normal:   { c: [0xfffbe8, 0xe9e2c4, 0xffffff], tex: [10, 0, 15], add: 1,    g: 0,   up: 0,   sp: 1.2, life: [0.22, 0.42], size: [0.75, 0.2], spin: 0 },
  fighting: { c: [0xff8a3d, 0xe04a2b, 0xffd9a8], tex: [12, 1],     add: 1,    g: 0,   up: 0.5, sp: 2.4, life: [0.18, 0.36], size: [0.95, 0.3], spin: 4 },
  flying:   { c: [0xdcecff, 0xffffff, 0xa9c8ff], tex: [13, 10],    add: 0.7,  g: -1,  up: 0.6, sp: 2.0, life: [0.35, 0.65], size: [0.85, 0.5], spin: 5 },
  poison:   { c: [0xb45ad6, 0x8a2fb0, 0xe3a3ff], tex: [11, 9],     add: 0.5,  g: 0,   up: 1.4, sp: 1.0, life: [0.4, 0.8],   size: [0.5, 0.95], spin: 0 },
  ground:   { c: [0xdcb46c, 0xb38c4c, 0x8c6c3c], tex: [9, 7, 15],  add: 0,    g: 7,   up: 2.0, sp: 2.6, life: [0.35, 0.7],  size: [0.6, 1.0], spin: 3 },
  rock:     { c: [0xcbb86c, 0x92876a, 0x6d644f], tex: [7, 7, 15],  add: 0,    g: 12,  up: 2.6, sp: 2.4, life: [0.4, 0.7],   size: [0.6, 0.45], spin: 8 },
  bug:      { c: [0xc2e03c, 0x94b824, 0xecfa98], tex: [1, 15, 5],  add: 0.8,  g: 0,   up: 0.3, sp: 3.2, life: [0.18, 0.4],  size: [0.55, 0.15], spin: 9 },
  ghost:    { c: [0x6d45d0, 0x43248f, 0xa98cf4], tex: [9, 0],      add: 0.15,  g: 0,   up: 0.9, sp: 0.9, life: [0.45, 0.9],  size: [0.7, 1.3], spin: 1 },
  steel:    { c: [0xe6ecf5, 0xaeb8c8, 0xffffff], tex: [14, 1, 1],  add: 0.9,  g: 3,   up: 0.4, sp: 2.2, life: [0.2, 0.45],  size: [0.5, 0.2], spin: 6 },
  fire:     { c: [0xff8a1c, 0xff4410, 0xffc640], tex: [3, 3, 0],   add: 0.3,    g: 0,   up: 3.4, sp: 1.3, life: [0.3, 0.6],   size: [1.05, 0.25], spin: 0, tip: 1 },
  water:    { c: [0x4caaff, 0xa3d6ff, 0xffffff], tex: [4, 11, 15], add: 0.35, g: 9,   up: 2.2, sp: 2.4, life: [0.35, 0.65], size: [0.5, 0.3], spin: 0, tip: 1 },
  grass:    { c: [0xb9f552, 0xe2ff8e, 0x8ae03a], tex: [5, 5, 5],   add: 0,    g: 2.5, up: 1.0, sp: 2.2, life: [0.5, 0.9],   size: [0.7, 0.5], spin: 7 },
  electric: { c: [0xfff36e, 0xffe420, 0xffffff], tex: [2, 2, 2, 1], add: 0.45,   g: 0,   up: 0,   sp: 2.6, life: [0.10, 0.26], size: [1.9, 1.3], spin: 0 },
  psychic:  { c: [0xff5fa2, 0xff93c4, 0xc05cff], tex: [8, 0],      add: 0.35,    g: 0,   up: 0.2, sp: 0.6, life: [0.3, 0.55],  size: [0.4, 1.5], spin: 0 },
  ice:      { c: [0xc8f6ff, 0xffffff, 0x8ad8f4], tex: [6, 1, 0],   add: 0.3,  g: 1.5, up: 0.2, sp: 1.6, life: [0.4, 0.8],   size: [0.65, 0.3], spin: 3 },
  dragon:   { c: [0x7350ff, 0x4526dc, 0xff7c5e], tex: [3, 0, 1],   add: 0.3,    g: 0,   up: 2.4, sp: 1.6, life: [0.3, 0.6],   size: [1.05, 0.3], spin: 0, tip: 1 },
  dark:     { c: [0x3a2f47, 0x1c1722, 0x8f62b3], tex: [9, 9, 0],   add: 0.15, g: 0,   up: 0.6, sp: 1.1, life: [0.4, 0.8],   size: [0.7, 1.4], spin: 1 },
  fairy:    { c: [0xffa6c9, 0xffd6ea, 0xffffff], tex: [1, 0],      add: 1,    g: 0,   up: 0.6, sp: 1.6, life: [0.3, 0.6],   size: [0.5, 0.2], spin: 5 },
};
const TRAIL_RATE = [0, 55, 65, 80, 120, 190, 130, 95];
const GLOW = new Map();
function FXT_GLOW(P) { if (!GLOW.has(P)) GLOW.set(P, { c: [P.c[0]], tex: [0], add: Math.max(0.25, P.add * 0.7), g: 0, up: 0, sp: 0, life: [0.05, 0.09], size: [1.7, 1.4], spin: 0, tip: 1 }); return GLOW.get(P); }   // by kind: pass, through, cross, shot, power, finesse, chip

// one-off shapes tinted like the move's type
const SHAPED = new Map();
const shaped = (key, make) => (P) => { let m = SHAPED.get(P); if (!m) SHAPED.set(P, m = {}); return m[key] || (m[key] = make(P)); };
const FXT_RING = shaped('ring', (P) => ({ c: [P.c[0], P.c[P.c.length - 1]], tex: [8], add: Math.max(0.3, P.add), g: 0, up: 0, sp: 0, life: [0.28, 0.34], size: [0.8, 3.4], spin: 0 }));
const FXT_HEX = shaped('hex', (P) => ({ c: P.c, tex: [14], add: 0.35, g: 0, up: 0, sp: 0, life: [0.4, 0.6], size: [0.75, 0.35], spin: 0.6 }));
const FXT_HIT = shaped('hit', (P) => ({ c: [P.c[P.c.length - 1]], tex: [12], add: 1, g: 0, up: 0, sp: 0, life: [0.16, 0.2], size: [1.4, 2.8], spin: 1 }));
const FXT_BLADE = shaped('blade', (P) => ({ ...P, g: 0, life: [0.32, 0.55], size: [Math.max(1.05, P.size[0] * 1.3), Math.max(0.75, P.size[1] * 1.3)], spin: Math.max(9, P.spin) }));
const DUST = { c: [0xffffff, 0xdfe8d8], tex: [9, 15], add: 0, g: 3, up: 1, sp: 1.4, life: [0.2, 0.4], size: [0.3, 0.55], spin: 1 };

class FX {
  constructor(scene) {
    const N = this.N = 1800;
    this.n = 0; this.acc = 0;
    this.pos = new Float32Array(N * 3); this.col = new Float32Array(N * 4); this.inf = new Float32Array(N * 3); this.rot = new Float32Array(N);
    this.vel = new Float32Array(N * 3); this.life = new Float32Array(N); this.max = new Float32Array(N); this.grav = new Float32Array(N);
    this.s0 = new Float32Array(N); this.s1 = new Float32Array(N); this.spin = new Float32Array(N); this.a0 = new Float32Array(N);
    const geo = this.geo = new THREE.BufferGeometry();
    const attr = (arr, n) => { const a = new THREE.BufferAttribute(arr, n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    geo.setAttribute('position', attr(this.pos, 3)); geo.setAttribute('aCol', attr(this.col, 4)); geo.setAttribute('aInfo', attr(this.inf, 3)); geo.setAttribute('aRot', attr(this.rot, 1));
    const at = tex(fxAtlas()); at.minFilter = THREE.LinearFilter; at.generateMipmaps = false;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: at }, uScale: { value: 1000 } },
      vertexShader: `attribute vec4 aCol; attribute vec3 aInfo; attribute float aRot; uniform float uScale; varying vec4 vCol; varying vec2 vCell; varying float vAdd; varying float vRot;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aInfo.x * uScale / -mv.z; vCol = aCol; vAdd = aInfo.z; vRot = aRot; vCell = vec2(mod(aInfo.y, 4.0), floor(aInfo.y / 4.0)); }`,
      fragmentShader: `uniform sampler2D uTex; varying vec4 vCol; varying vec2 vCell; varying float vAdd; varying float vRot;
        void main(){ vec2 p = gl_PointCoord - 0.5; float c = cos(vRot), s = sin(vRot); p = vec2(c * p.x - s * p.y, s * p.x + c * p.y) * 1.25 + 0.5;
          if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) discard;
          vec2 uv = (vCell + p) / 4.0; float a = texture2D(uTex, vec2(uv.x, 1.0 - uv.y)).a * vCol.a;
          gl_FragColor = vec4(vCol.rgb * a, a * (1.0 - vAdd)); }`,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.pts = new THREE.Points(geo, this.mat); this.pts.frustumCulled = false; this.pts.renderOrder = 10;
    scene.add(this.pts);
  }

  spawn(P, x, y, z, vx, vy, vz, k = 1) {
    if (this.n >= this.N) return;
    const i = this.n++, R = Math.random, col = P.c[(R() * P.c.length) | 0], life = (P.life[0] + R() * (P.life[1] - P.life[0])) * 1.35;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 4] = (col >> 16 & 255) / 255; this.col[i * 4 + 1] = (col >> 8 & 255) / 255; this.col[i * 4 + 2] = (col & 255) / 255; this.col[i * 4 + 3] = 1;
    this.inf[i * 3 + 1] = P.tex[(R() * P.tex.length) | 0]; this.inf[i * 3 + 2] = P.add;
    this.life[i] = this.max[i] = life; this.grav[i] = P.g; this.a0[i] = 0.75 + R() * 0.25;
    const sz = (0.75 + R() * 0.5) * k * 2.3; this.s0[i] = P.size[0] * sz; this.s1[i] = P.size[1] * sz;   // sized to be seen from the broadcast camera
    this.rot[i] = P.tip ? (R() - 0.5) * 0.5 : R() * 6.283; this.spin[i] = P.spin * (R() - 0.5) * 2;
  }

  // particles shed along a moving point (the ball)
  trail(P, x, y, z, vx, vy, vz, rate, dt) {
    this.acc += rate * dt;
    const R = Math.random;
    while (this.acc >= 1) {
      this.acc -= 1;
      const t = R() * dt, ox = (R() - 0.5) * 0.5, oy = (R() - 0.5) * 0.4, oz = (R() - 0.5) * 0.5;
      this.spawn(P, x - vx * t + ox, Math.max(0.1, y - vy * t + oy), z - vz * t + oz, vx * 0.06 + (R() - 0.5) * P.sp, P.up * (0.5 + R()) + (R() - 0.5) * P.sp * 0.6, vz * 0.06 + (R() - 0.5) * P.sp);
    }
  }

  // a puff going outward from a spot
  burst(P, x, y, z, n, pow = 1) {
    const R = Math.random;
    for (let j = 0; j < n; j++) {
      const a = R() * 6.283, sp = (1.5 + R() * 3.5) * pow;
      this.spawn(P, x + Math.cos(a) * 0.3, y + R() * 0.8, z + Math.sin(a) * 0.3, Math.cos(a) * sp, P.up * 0.6 + R() * 2.2 * pow + (P.g ? 2 : 0), Math.sin(a) * sp, 1.15);
    }
  }

  update(dt) {
    let n = this.n;
    const { pos, vel, col, inf, rot, life, max, grav, s0, s1, spin, a0 } = this;
    for (let i = 0; i < n; i++) {
      life[i] -= dt;
      if (life[i] <= 0) { // drop it: move the last one into its place
        const l = --n;
        if (i !== l) {
          for (let k = 0; k < 3; k++) { pos[i * 3 + k] = pos[l * 3 + k]; vel[i * 3 + k] = vel[l * 3 + k]; inf[i * 3 + k] = inf[l * 3 + k]; }
          for (let k = 0; k < 4; k++) col[i * 4 + k] = col[l * 4 + k];
          rot[i] = rot[l]; life[i] = life[l]; max[i] = max[l]; grav[i] = grav[l]; s0[i] = s0[l]; s1[i] = s1[l]; spin[i] = spin[l]; a0[i] = a0[l];
        }
        i--; continue;
      }
      vel[i * 3 + 1] -= grav[i] * dt;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      if (pos[i * 3 + 1] < 0.05) { pos[i * 3 + 1] = 0.05; vel[i * 3 + 1] *= -0.3; }
      const t = 1 - life[i] / max[i];
      inf[i * 3] = s0[i] + (s1[i] - s0[i]) * t;
      col[i * 4 + 3] = a0[i] * Math.min(1, (1 - t) * 2.2);
      rot[i] += spin[i] * dt;
    }
    this.n = n;
    const g = this.geo;
    g.attributes.position.needsUpdate = g.attributes.aCol.needsUpdate = g.attributes.aInfo.needsUpdate = g.attributes.aRot.needsUpdate = true;
    g.setDrawRange(0, n);
  }
}

export class View {
  constructor(cv, db) {
    const types = db.types; this.moves = db.moves || {}; this.cv = cv;
    this.tn = {}; for (const id in (types || {})) this.tn[id] = types[id].en;
    this.r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
    this.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a0e1a);
    this.cam = new THREE.PerspectiveCamera(17, 2, 1, 900);
    this.far = CAM_D; this.camX = L / 2; this.camZ = Wd / 2; this.camD = CAM_D; this.snap = true; this.tanH = Math.tan(15.5 * Math.PI / 180);
    this.mirror = false;
    this.players = [];
    this.v3 = new THREE.Vector3();
    this.buildStadium();
    this.buildArena();
    this.buildBall();
    this.fx = new FX(this.scene);
    this.pb = { x: 0, y: 0, z: 0 };
  }

  preset(type) { return FXT[this.tn[type]] || FXT.normal; }
  look(id) { const m = this.moves[id]; return { P: this.preset(m ? m.t : 1), style: styleOf(id, m) }; }

  // a move goes off around the one who uses it
  cast(p, id) {
    const { P, style } = this.look(id), f = this.fx, x = p.g.position.x, z = p.g.position.z, R = Math.random, h = p.h;
    if (style === 'shield') { // a wall of light
      f.spawn(FXT_RING(P), x, h * 0.5, z, 0, 0, 0, 1); f.spawn(FXT_RING(P), x, h * 0.5, z, 0, 0, 0, 0.7);
      for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283; f.spawn(FXT_HEX(P), x + Math.cos(a) * 1.9, 0.4 + R() * h, z + Math.sin(a) * 1.9, 0, 0.5, 0, 1); }
    } else if (style === 'quake') { // the ground breaks open
      for (let k = 0; k < 2; k++) f.spawn(FXT_RING(P), x, 0.2, z, 0, 0, 0, 1.2 - k * 0.4);
      for (let i = 0; i < 34; i++) { const a = R() * 6.283, v = 5 + R() * 6; f.spawn(P, x + Math.cos(a), 0.15, z + Math.sin(a), Math.cos(a) * v, 2 + R() * 5, Math.sin(a) * v, 1.3); }
    } else if (style === 'strike') { f.spawn(FXT_HIT(P), x, h * 0.45, z, 0, 0, 0, 1); f.burst(P, x, h * 0.4, z, 18, 1.5); }
    else if (style === 'wings') { p.fly = 1; for (let i = 0; i < 26; i++) { const a = R() * 6.283; f.spawn(P, x + Math.cos(a) * 0.8, 0.5 + R() * h, z + Math.sin(a) * 0.8, Math.cos(a) * 3, 2 + R() * 4, Math.sin(a) * 3, 1.3); } }
    else if (style === 'dash') { p.dash = 0.75; f.burst(P, x, 0.3, z, 14, 1.2); }
    else if (style === 'aura') for (let i = 0; i < 30; i++) { const a = i * 0.8, r = 1.3; f.spawn(P, x + Math.cos(a) * r, 0.2 + i / 30 * h, z + Math.sin(a) * r, -Math.sin(a) * 3, 2.4, Math.cos(a) * 3, 1.15); }
    else { f.spawn(FXT_RING(P), x, 0.3, z, 0, 0, 0, 0.7); f.burst(P, x, h * 0.35, z, 16, 1.2); }
  }

  // what travels with the ball
  flight(id, kind, x, y, z, vx, vy, vz, dt, now) {
    const { P, style } = this.look(id), f = this.fx, R = Math.random, v = Math.hypot(vx, vy, vz) || 1, ux = vx / v, uz = vz / v, sx = -uz, sz = ux;
    f.spawn(FXT_GLOW(P), x, y, z, 0, 0, 0, kind >= 4 ? 1.5 : 1.1);
    const n = (rate) => { this.acc2 = (this.acc2 || 0) + rate * dt; const k = Math.floor(this.acc2); this.acc2 -= k; return k; };
    if (style === 'blades') for (let i = n(110); i > 0; i--) { // a swarm that flies beside the ball
      const a = (R() - 0.5) * 3.4, b = 0.2 + R() * 1.9, back = R() * 1.6; f.spawn(FXT_BLADE(P), x + sx * a - ux * back, b + y * 0.6, z + sz * a - uz * back, vx * (0.9 + R() * 0.15) + sx * a * 0.6, vy * 0.6, vz * (0.9 + R() * 0.15) + sz * a * 0.6, 1);
    } else if (style === 'spiral') for (let i = n(170); i > 0; i--) { // two arms winding round its path
      const t = R() * dt, a = (now / 1000 - t) * 17 + (i & 1) * Math.PI, r = 1.25; f.spawn(P, x - vx * t + sx * Math.cos(a) * r, Math.max(0.1, y + 0.7 + Math.sin(a) * r), z - vz * t + sz * Math.cos(a) * r, vx * 0.08, 0, vz * 0.08, 1.05);
    } else if (style === 'beam') for (let i = n(240); i > 0; i--) { const t = R() * dt; f.spawn(P, x - vx * t + (R() - 0.5) * 0.5, Math.max(0.1, y - vy * t + (R() - 0.5) * 0.5), z - vz * t + (R() - 0.5) * 0.5, vx * 0.05 + (R() - 0.5), (R() - 0.3) * 1.2, vz * 0.05 + (R() - 0.5), 1.35); }
    else if (style === 'orb') { f.spawn(FXT_GLOW(P), x, y, z, 0, 0, 0, 2.6); if (R() < dt * 26) f.spawn(FXT_RING(P), x, y, z, vx * 0.5, 0, vz * 0.5, 0.42); f.trail(P, x, y, z, vx, vy, vz, 70, dt); }
    else if (style === 'bolt') for (let i = n(95); i > 0; i--) { const t = R() * dt * 3; f.spawn(P, x - vx * t + (R() - 0.5) * 1.8, Math.max(0.2, y + (R() - 0.4) * 1.6), z - vz * t + (R() - 0.5) * 1.8, 0, 0, 0, 1.1); }
    else f.trail(P, x, y, z, vx, vy, vz, TRAIL_RATE[kind] || 60, dt);
  }

  // afterimages of somebody moving faster than the eye
  ghosts(dt) {
    if (!this.gh) this.gh = Array.from({ length: 14 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, opacity: 0, depthWrite: false })); s.center.set(0.5, 0); s.visible = false; s.life = 0; this.scene.add(s); return s; });
    for (const s of this.gh) if (s.life > 0) { s.life -= dt; s.material.opacity = Math.max(0, s.life / 0.34) * 0.55; if (s.life <= 0) s.visible = false; }
    for (const p of this.players) if (p.dash > 0) {
      p.dash -= dt; p.gt = (p.gt || 0) - dt; if (p.gt > 0) continue; p.gt = 0.045;
      const s = this.gh.find((q) => q.life <= 0); if (!s) continue;
      s.material.map = p.mat.map; s.material.needsUpdate = true; s.scale.copy(p.s.scale); s.position.set(p.g.position.x, p.s.position.y, p.g.position.z - 0.02); s.life = 0.34; s.visible = true;
    }
  }

  // things that happened in the match: ['k', kind, type, player] kick · ['s', player, type] skill · ['t'|'b'|'v'|'i'|'a', player, type] duel won
  event(e) {
    const k = e[0];
    if (k === 'm') { const p = this.players[e[1]]; if (p && this.moves[e[2]]) this.cast(p, e[2]); return; }
    if (k === 'h1') { const p = this.players[e[1]]; if (p) { p.air = 0.42; p.airK = e[3]; if (e[2]) this.fx.burst(this.preset(e[2]), p.g.position.x, e[3] ? 2.2 : 1.1, p.g.position.z, 26); } return; }      // header or volley
    if (k === 'ac') { const p = this.players[e[1]]; if (p) { p.air = 0.42; p.airK = 0; } return; }
    if (k === 'bp' || k === 'tip') { const p = this.players[e[1]]; if (p) this.fx.burst(DUST, p.g.position.x, 0.9, p.g.position.z, 5, 0.8); return; }
    if (k === 'k') { const p = this.players[e[3]]; if (!p) return; if (!e[2]) { this.fx.burst(DUST, p.g.position.x, 0.1, p.g.position.z, e[1] === 'power' ? 9 : 4, 0.8); return; } const shot = e[1] === 'shoot' || e[1] === 'power' || e[1] === 'finesse' || e[1] === 'chip'; this.fx.burst(this.preset(e[2]), p.g.position.x, 0.3, p.g.position.z, shot ? 26 : 11, shot ? 1.5 : 0.9); return; }
    if (k === 's' || k === 't' || k === 'b' || k === 'v' || k === 'i' || k === 'a') { const p = this.players[e[1]]; if (!p) return; if (!e[2]) { if (k !== 'a' && k !== 's') this.fx.burst(DUST, p.g.position.x, 0.2, p.g.position.z, 7, 1); return; } this.fx.burst(this.preset(e[2]), p.g.position.x, k === 'a' ? 1.6 : 0.5, p.g.position.z, k === 'v' ? 28 : k === 's' ? 22 : 16, k === 'v' ? 1.6 : 1.1); }
  }

  buildStadium() {
    const sc = this.scene;
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(400 * K, 300 * K), new THREE.MeshBasicMaterial({ color: 0x1d5a26 }));
    apron.rotation.x = -Math.PI / 2; apron.position.set(L / 2, -0.03, -Wd / 2); sc.add(apron);
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(L, Wd), new THREE.MeshBasicMaterial({ map: pitchTexture() }));
    pitch.rotation.x = -Math.PI / 2; pitch.position.set(L / 2, 0, -Wd / 2); sc.add(pitch);

    // stands: far side and both ends
    const crowd = crowdTexture(), rows = 70, rise = 0.42 * rows, run = 0.8 * rows, slope = Math.hypot(rise, run);
    const farZ = -(Wd + 7.5), x0 = -70, x1 = L + 70, endX = 6.5, nearZ = 46;
    const mk = (a, b, c2, d, wid) => { const m = quad(a, b, c2, d, tex(crowd, [wid / 29.7, slope / 28.9])); m.material.color.setScalar(0.78); sc.add(m); };
    mk([x0, 1.35, farZ], [x1, 1.35, farZ], [x1, 1.35 + rise, farZ - run], [x0, 1.35 + rise, farZ - run], x1 - x0);
    const cz = farZ - 62;                                               // the end stands run on behind the far one so that the corners close
    mk([L + endX, 1.35, nearZ], [L + endX, 1.35, cz], [L + endX + run, 1.35 + rise, cz], [L + endX + run, 1.35 + rise, nearZ], nearZ - cz);
    mk([-endX, 1.35, cz], [-endX, 1.35, nearZ], [-endX - run, 1.35 + rise, nearZ], [-endX - run, 1.35 + rise, cz], nearZ - cz);
    sc.add(quad([x0, 0, farZ], [x1, 0, farZ], [x1, 1.35, farZ], [x0, 1.35, farZ], null, 0x161b2a));
    sc.add(quad([L + endX, 0, nearZ], [L + endX, 0, farZ], [L + endX, 1.35, farZ], [L + endX, 1.35, nearZ], null, 0x10141f));
    sc.add(quad([-endX, 0, farZ], [-endX, 0, nearZ], [-endX, 1.35, nearZ], [-endX, 1.35, farZ], null, 0x10141f));
    // LED boards
    const bt = boardTexture(), bz = -(Wd + 4.2), bh = 1.35, bx = 4.6;
    sc.add(quad([-bx, 0, bz], [L + bx, 0, bz], [L + bx, bh, bz], [-bx, bh, bz], tex(bt, [3.36 * K * 0.8, 1])));
    sc.add(quad([L + bx, 0, 8], [L + bx, 0, bz], [L + bx, bh, bz], [L + bx, bh, 8], tex(bt, [-2.37 * K * 0.8, 1])));
    sc.add(quad([-bx, 0, bz], [-bx, 0, 8], [-bx, bh, 8], [-bx, bh, bz], tex(bt, [-2.37 * K * 0.8, 1])));

    // goals
    const white = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const nt = netTexture();
    for (const [gx, d] of [[0, -1], [L, 1]]) {
      const post = (z) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, GH, 10), white); m.position.set(gx, GH / 2, -z); sc.add(m); };
      post(GZ0); post(GZ1);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, GZ1 - GZ0 + 0.26, 10), white);
      bar.rotation.x = Math.PI / 2; bar.position.set(gx, GH, -Wd / 2); sc.add(bar);
      const bx = gx + d * 2.0 * K, tx = gx + d * 0.9 * K;
      const net = (a, b, c2, e, ru, rv) => { const m = quad(a, b, c2, e, tex(nt, [ru, rv])); m.material.transparent = true; m.material.opacity = 0.55; m.material.depthWrite = false; sc.add(m); };
      net([bx, 0, -GZ0], [bx, 0, -GZ1], [tx, GH, -GZ1], [tx, GH, -GZ0], 24, 9);        // back
      net([gx, GH, -GZ0], [gx, GH, -GZ1], [tx, GH, -GZ1], [tx, GH, -GZ0], 24, 3);       // top
      net([gx, 0, -GZ0], [bx, 0, -GZ0], [tx, GH, -GZ0], [gx, GH, -GZ0], 6, 8);          // near side
      net([gx, 0, -GZ1], [bx, 0, -GZ1], [tx, GH, -GZ1], [gx, GH, -GZ1], 6, 8);          // far side
    }
    for (const [x, z] of [[0, 0], [L, 0], [0, Wd], [L, Wd]]) { // corner flags
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6), white); pole.position.set(x, 1.2, -z); sc.add(pole);
      const flag = quad([x, 2.4, -z], [x + (x ? -1.05 : 1.05), 2.07, -z], [x, 1.72, -z], [x, 1.72, -z], null, YEL); sc.add(flag);
    }
  }

  // Upper tiers, roof and floodlights. The stand on the camera's side only appears in the scenes shot from down on the pitch.
  buildArena() {
    const crowd = crowdTexture(), far = new THREE.Group(), near = new THREE.Group(); this.near = near; near.visible = false; this.scene.add(far, near);
    const strip = (g, P, a, b, v0, y0, v1, y1, c0, c1, map, add) => { // a band along a stand from (v0, y0) to (v1, y1), cut at 45 degrees in the corners, shaded from c0 to c1
      const q = quad(P(a - v0, v0, y0), P(b + v0, v0, y0), P(b + v1, v1, y1), P(a - v1, v1, y1), map), m = q.material, n = q.geometry;
      n.setAttribute('color', new THREE.Float32BufferAttribute([c0, c0, c0, c1].flat(), 3)); m.vertexColors = true;
      if (add) { m.transparent = true; m.blending = THREE.AdditiveBlending; m.depthWrite = false; }
      g.add(q); return q;
    };
    const G3 = (k, t = [1, 1, 1]) => t.map((x) => x * k);
    const glow = canvas(128, 128), gg = glow.getContext('2d'), gr = gg.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.12, 'rgba(226,238,255,.75)'); gr.addColorStop(0.4, 'rgba(150,185,255,.16)'); gr.addColorStop(1, 'rgba(120,160,255,0)'); gg.fillStyle = gr; gg.fillRect(0, 0, 128, 128);
    const gm = new THREE.SpriteMaterial({ map: tex(glow), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: true });
    const lamp = canvas(256, 64), lg = lamp.getContext('2d'); lg.fillStyle = '#10141f'; lg.fillRect(0, 0, 256, 64); lg.fillStyle = '#fff'; for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) { lg.beginPath(); lg.arc(16 + i * 32, 16 + j * 32, 12, 0, 7); lg.fill(); }
    const lt = tex(lamp), lm = new THREE.MeshBasicMaterial({ map: lt, side: THREE.DoubleSide });
    const cone = canvas(64, 256), cg = cone.getContext('2d'), c1 = cg.createLinearGradient(0, 0, 0, 256); c1.addColorStop(0, 'rgba(200,220,255,.55)'); c1.addColorStop(0.5, 'rgba(180,205,255,.13)'); c1.addColorStop(1, 'rgba(160,190,255,0)'); cg.fillStyle = c1; cg.beginPath(); cg.moveTo(27, 0); cg.lineTo(37, 0); cg.lineTo(64, 256); cg.lineTo(0, 256); cg.fill();
    const cm = new THREE.SpriteMaterial({ map: tex(cone), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.5 });
    const board = boardTexture(), ribbon = (back) => tex(board, [back ? -5 : 5, 1]);        // sides whose left end is on the viewer's right carry the lettering the other way round
    const sides = [[far, (u, v, y) => [u, y, -(Wd + 7.5) - v], -6.5, L + 6.5], [near, (u, v, y) => [u, y, 9.5 + v], -6.5, L + 6.5], [far, (u, v, y) => [L + 6.5 + v, y, u], -(Wd + 7.5), 9.5], [far, (u, v, y) => [-6.5 - v, y, u], -(Wd + 7.5), 9.5]];
    for (const s of [1, -1]) { const X = (v) => (s > 0 ? L + 6.5 + v : -6.5 - v), m = quad([X(0), 1.35, 46], [X(0), 1.35, 80], [X(56), 30.75, 80], [X(56), 30.75, 46], tex(crowd, [34 / 29.7, 63 / 28.9])); m.material.color.setScalar(0.78); near.add(m); }
    for (const [i, [g, P, a, b]] of sides.entries()) {
      const back = i === 1 || i === 3;
      const len = b - a, rep = (h) => tex(crowd, [(len + 100) / 29.7, h / 14.45]);
      if (g === near) { strip(g, P, a, b, 0, 0, 0, 1.35, G3(0.09), G3(0.12)); strip(g, P, a, b, 0, 1.35, 56, 30.75, G3(0.85), G3(0.5), rep(63)); strip(g, P, a, b, -1.6, 0, -1.6, 1.35, G3(1), G3(1), ribbon(back)); }
      strip(g, P, a, b, 49, 27.4, 49, 33, G3(0.05), G3(0.1, [0.8, 0.95, 1.5]));                                   // front of the upper tier
      strip(g, P, a, b, 48.8, 30.2, 48.8, 32.2, G3(0.9), G3(0.9), ribbon(back));
      strip(g, P, a, b, 49, 33, 84, 54, G3(0.72), G3(0.34), rep(41));                                               // upper tier
      strip(g, P, a, b, 84, 54, 84, 62, G3(0.03), G3(0.03));
      strip(g, P, a, b, 90, 62, 40, 56, G3(0.045, [0.8, 0.95, 1.5]), G3(0.14, [0.8, 0.95, 1.5]));                    // roof, seen from below
      strip(g, P, a, b, 40, 56, 40, 59.5, G3(0.10, [0.8, 0.95, 1.5]), G3(0.2, [0.8, 0.95, 1.5]));
      strip(g, P, a, b, 39.9, 56, 39.9, 56.5, G3(1.0), G3(1.0));                                                     // light strip on the edge
      const n = Math.round((len + 60) / 30);
      for (let i = 0; i < n; i++) { // floodlights
        const u = a - 30 + (i + 0.5) * (len + 60) / n, p = P(u, 39.4, 54.6), q = P(u + 1, 39.4, 54.6), m = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.6), lm); m.position.set(...p); m.rotation.y = Math.atan2(-(q[2] - p[2]), q[0] - p[0]); g.add(m);
        const s = new THREE.Sprite(gm); s.position.set(...P(u, 38.6, 54.6)); s.scale.set(34, 34, 1); g.add(s);
        const c = new THREE.Sprite(cm); c.center.set(0.5, 1); c.position.set(...P(u, 38, 54.6)); c.scale.set(26, 50, 1); g.add(c);
      }
    }
  }

  buildBall() {
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 18, 12), new THREE.MeshBasicMaterial({ map: tex(ballTexture()) }));
    this.scene.add(this.ball);
    this.ballSh = new THREE.Mesh(new THREE.CircleGeometry(0.34, 20), new THREE.MeshBasicMaterial({ color: 0x001000, transparent: true, opacity: 0.4, depthWrite: false }));
    this.ballSh.rotation.x = -Math.PI / 2; this.ballSh.position.y = 0.035; this.ballSh.renderOrder = 2; this.scene.add(this.ballSh);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(RING - 0.28, RING, 44), new THREE.MeshBasicMaterial({ color: YEL, transparent: true, opacity: 0.96, depthWrite: false }));
    // little arrow on the grass showing where the stick points; green while sprinting
    const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.BufferAttribute(new Float32Array([1.15, 0, 0, -0.55, 0, -0.62, -0.2, 0, 0, 1.15, 0, 0, -0.2, 0, 0, -0.55, 0, 0.62]), 3));
    this.arrow = new THREE.Mesh(ag, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, depthWrite: false })); this.arrow.renderOrder = 3; this.arrow.visible = false; this.scene.add(this.arrow);
    const mc = canvas(128, 128), mg = mc.getContext('2d'); mg.lineWidth = 12; mg.strokeStyle = 'rgba(0,0,0,.45)'; mg.beginPath(); mg.arc(64, 64, 46, 0, 7); mg.stroke(); mg.lineWidth = 8; mg.strokeStyle = '#27f0dc'; mg.beginPath(); mg.arc(64, 64, 46, 0, 7); mg.stroke(); mg.fillStyle = '#27f0dc'; mg.beginPath(); mg.arc(64, 64, 11, 0, 7); mg.fill();
    this.mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(mc), transparent: true, depthTest: false })); this.mark.scale.set(2.6, 2.6, 1); this.mark.renderOrder = 9; this.mark.visible = false; this.scene.add(this.mark);      // where a set-piece shot (or the keeper) is going
    this.spot = new THREE.Group(); this.spot.visible = false; this.spot.rotation.x = -Math.PI / 2; this.scene.add(this.spot);      // where a cross from a set piece is meant to come down, and how far it may miss
    for (const [a, b] of [[0.86, 1], [0, 0.42]]) { const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 40), new THREE.MeshBasicMaterial({ color: 0x27f0dc, transparent: true, opacity: 0.95, depthWrite: false })); m.renderOrder = 3; this.spot.add(m); }
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 0.05; this.ring.renderOrder = 3; this.scene.add(this.ring);
  }

  make(mon, sp, mine, shTex) {
    const g = new THREE.Group();
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6), new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.02; sh.renderOrder = 1; g.add(sh);
    const rg = new THREE.Mesh(new THREE.RingGeometry(RING - 0.28, RING, 40), new THREE.MeshBasicMaterial({ color: mine ? BLUE : RED, transparent: true, opacity: 0.95, depthWrite: false }));   // drawn at the real tackle size
    rg.rotation.x = -Math.PI / 2; rg.position.y = 0.04; rg.renderOrder = 2; g.add(rg);
    const fl = new THREE.Mesh(new THREE.CircleGeometry(RING - 0.28, 32), new THREE.MeshBasicMaterial({ color: mine ? BLUE : RED, transparent: true, opacity: 0.3, depthWrite: false }));
    fl.position.z = -0.005; fl.renderOrder = 2; rg.add(fl);
    const h = Math.min(4.4, Math.max(2.1, 1.7 + 1.0 * Math.sqrt(mon.ht || 1)));   // drawn larger than life so they read on a phone
    let tx = [], w = h * 0.8, crop = null;
    if (sp) {
      const [x0, y0, x1, y1] = sp.box, W = sp.ims[0].width, H = sp.ims[0].height;
      crop = { u: x0 / W, v: 1 - y1 / H, w: (x1 - x0) / W, h: (y1 - y0) / H };
      w = h * (x1 - x0) / (y1 - y0);
      tx = sp.ims.map((im) => { const tt = new THREE.Texture(im); tt.colorSpace = THREE.SRGBColorSpace; tt.magFilter = THREE.NearestFilter; tt.minFilter = THREE.LinearFilter; tt.generateMipmaps = false; tt.needsUpdate = true; return tt; });
    }
    const mat = new THREE.SpriteMaterial({ map: tx[0] || null, color: sp ? 0xffffff : (mine ? BLUE : RED), alphaTest: 0.5, transparent: false });
    const s = new THREE.Sprite(mat);
    s.center.set(0.5, 0); s.scale.set(w, h, 1); g.add(s);
    return ({ g, rg, fl, s, mat, tx, crop, h, right: null, frame: 0, ft: Math.random() * 0.3 });
  }
  // somebody comes on for player i
  async swap(i, mon, mine) {
    const sp = await picture(mon.id), old = this.players[i]; if (!old) return; const p = this.make(mon, sp, mine, this.shTex);
    p.g.position.copy(old.g.position); this.scene.remove(old.g); old.mat.dispose(); for (const t of old.tx) t.dispose(); this.players[i] = p; this.scene.add(p.g);
  }

  // teams: [[{id, ht} x11], [...]], myTeam: 0 | 1 (team 1 sees the pitch turned round so it also attacks to the right)
  async setTeams(teams, myTeam) {
    const turn = this.turn = (this.turn || 0) + 1, list = [];             // the newest call wins; nothing changes on screen until everybody has arrived
    const shTex = this.shTex || (this.shTex = tex(shadowTexture())), cache = new Map(), get = (id) => { if (!cache.has(id)) cache.set(id, picture(id)); return cache.get(id); };
    for (let t = 0; t < teams.length; t++) for (let i = 0; i < teams[t].length; i++) list.push(this.make(teams[t][i], await get(teams[t][i].id), t === myTeam, shTex));
    const drop = (l) => { for (const p of l) { this.scene.remove(p.g); p.mat.dispose(); for (const t of p.tx) t.dispose(); } };
    if (turn !== this.turn) { drop(list); return false; }
    drop(this.players); this.players = list; for (const p of list) this.scene.add(p.g);
    this.mirror = myTeam === 1; this.snap = true;
    return true;
  }

  setFlip(p, right) {
    if (!p.crop || p.right === right) return;
    p.right = right;
    for (const t of p.tx) { // sprites are drawn facing left; mirror the crop when moving right
      if (right) { t.repeat.set(-p.crop.w, p.crop.h); t.offset.set(p.crop.u + p.crop.w, p.crop.v); } else { t.repeat.set(p.crop.w, p.crop.h); t.offset.set(p.crop.u, p.crop.v); }
    }
  }

  // height: 0 low, 1 usual, 2 high · quality: 0 low … 2 high
  setup(height, quality) { this.far = CAM_D * [0.84, 1, 1.18][height]; this.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, [1, 1.5, 2][quality])); if (this.w) this.resize(this.w, this.h); }
  resize(w, h) {
    this.r.setSize(w, h, false);
    this.w = w; this.h = h;
    const aspect = w / h;
    this.cam.aspect = aspect;
    this.cam.fov = Math.min(27, Math.max(13.5, 2 * Math.atan(Math.tan(15.5 * Math.PI / 180) / aspect) * 180 / Math.PI));
    this.cam.updateProjectionMatrix();
    this.tanH = Math.tan(this.cam.fov * Math.PI / 360) * aspect;      // half of what the camera takes in sideways
    this.fx.mat.uniforms.uScale.value = this.r.getDrawingBufferSize(new THREE.Vector2()).y / (2 * Math.tan(this.cam.fov * Math.PI / 360));
  }

  vx(x) { return this.mirror ? L - x : x; }
  vz(z) { return this.mirror ? Wd - z : z; }

  // vs: { bx, by, bz, owner, ctrl, px[22], pz[22], pf[22] }
  draw(vs, dt, now) {
    if (this.mirror !== !!vs.flip) { this.mirror = !!vs.flip; this.snap = true; }      // ends changed
    const P = this.players;
    for (let i = 0; i < P.length; i++) {
      const p = P[i], f = vs.pf[i], st = f & 7, x = this.vx(vs.px[i]), z = this.vz(vs.pz[i]);
      p.g.visible = st !== OUT; p.g.position.set(x, 0, -z);
      p.rg.material.opacity = f & 256 ? 0.2 : 0.95; p.fl.visible = !(f & 256);
      let right = (f & 8) !== 0; if (this.mirror) right = !right;
      this.setFlip(p, right);
      const moving = (f & 16) !== 0;
      let y = 0, rot = 0;
      if (moving && st === 0) { p.ft += dt * ((f & 32) ? 1.5 : 1); if (p.ft > 0.17) { p.ft = 0; p.frame ^= 1; if (p.tx.length > 1) p.mat.map = p.tx[p.frame]; } y = Math.abs(Math.sin(now * 0.012 + i)) * 0.14; }
      if (st === DOWN) rot = (right ? -1 : 1) * 1.25; else if (st === SLIDE) rot = (right ? -1 : 1) * 0.95; else if (st === DIVE) { rot = (i % 2 ? 1 : -1) * 1.0; if (vs.behind) { const m = z - p.lz; if (Math.abs(m) > 0.01) p.dv = Math.sign(m) * (this.vx(vs.behind.gx) > L / 2 ? 1 : -1); rot = (p.dv || 1) * 1.15; y = 0.35; } } else if (f & 64) rot = Math.sin(now * 0.035) * 0.3; else if (f & 512) rot = (right ? -1 : 1) * 0.16;
      else if (f & 128) { rot = (right ? 1 : -1) * 0.30; y += 0.12; }                       // swinging at the ball
      p.lz = z; if (st === HOLD) y = 0.1;
      if (vs.cele === i) { y = Math.abs(Math.sin(now * 0.011)) * 1.1; rot = Math.sin(now * 0.011) * 0.2; }
      p.up = (p.up || 0) + ((vs.meet === i ? 1 : 0) - (p.up || 0)) * Math.min(1, dt * 11); if (p.up > 0.02 && !(p.air > 0)) y += p.up * 0.7;      // rising to meet a high ball
      if (p.air > 0) { p.air -= dt; const q = Math.sin(Math.max(0, p.air) / 0.42 * Math.PI); y += q * (p.fly ? 3.4 : p.airK ? 1.5 : 0.8); if (p.air <= 0) p.fly = 0; rot = (right ? 1 : -1) * q * (p.airK ? 0.35 : -0.9); }      // jumps to head it / swings a leg at it
      p.s.position.y = y + (st === DOWN || st === SLIDE ? 0.25 : 0);
      p.mat.rotation = rot;
    }
    this.ghosts(dt);
    // ball
    const bx = this.vx(vs.bx), bz = this.vz(vs.bz);
    const dx = bx - this.ball.position.x, dz = -bz - this.ball.position.z;
    this.ball.position.set(bx, vs.by + BALL_R, -bz);
    // the assigned type of the kick rides along with the ball
    const by = vs.by + BALL_R, pb = this.pb;
    if (vs.fx && dt > 0 && Math.abs(bx - pb.x) + Math.abs(bz - pb.z) < 4) {
      const kind = vs.fx >> 10, ivx = (bx - pb.x) / dt, ivy = (by - pb.y) / dt, ivz = -(bz - pb.z) / dt;
      this.flight(vs.fx & 1023, kind, bx, by, -bz, ivx, ivy, ivz, dt, now);
    }
    pb.x = bx; pb.y = by; pb.z = bz;
    if (Math.abs(dx) + Math.abs(dz) < 3) { this.ball.rotation.z -= dx / BALL_R; this.ball.rotation.x += dz / BALL_R; }
    this.ballSh.position.set(bx + vs.by * 0.25, 0.035, -bz); this.ballSh.scale.setScalar(Math.max(0.45, 1 - vs.by * 0.12));
    // marker under the player I control
    const me = vs.ctrl;
    if (me >= 0 && P[me]) { this.ring.visible = true; this.ring.material.opacity = vs.pf[me] & 256 ? 0.35 : 0.96; this.ring.position.set(P[me].g.position.x, 0.05, P[me].g.position.z); } else this.ring.visible = false;
    const am = vs.aim ? Math.hypot(vs.aim.mx, vs.aim.mz) : 0;
    if (me >= 0 && P[me] && am > 0.15) {
      const a = Math.atan2(vs.aim.mz, vs.aim.mx), r = RING + 1.15; this.arrow.visible = true; this.arrow.rotation.y = a;
      this.arrow.position.set(P[me].g.position.x + Math.cos(a) * r, 0.06, P[me].g.position.z - Math.sin(a) * r); this.arrow.material.color.setHex(vs.aim.spr ? 0x2bff7a : 0xffffff);
    } else this.arrow.visible = false;

    const tg = vs.target; this.mark.visible = !!tg; if (tg) this.mark.position.set(this.vx(tg.x), tg.y, -this.vz(tg.z));

    const sp0 = vs.top; this.spot.visible = !!sp0; if (sp0) { this.spot.position.set(this.vx(sp0.x), 0.06, -this.vz(sp0.z)); this.spot.children[0].scale.setScalar(Math.max(1, sp0.r * 1.5 || 1)); }

    if (vs.replay) { this.replayCam(vs, bx, bz, dt); return; }
    if (vs.behind) { this.behindCam(vs, bx, bz, dt); return; }
    if (this.inReplay || this.inBehind) { if (this.inBehind) this.cam.updateProjectionMatrix(); this.inReplay = this.inBehind = false; this.snap = true; } this.near.visible = false;
    // camera: high behind the near touchline, looking down at the ball and following it along and across the pitch
    const k = 1 - Math.exp(-dt * 4.2), half = this.far * this.tanH, hero = vs.cele >= 0 && P[vs.cele] ? P[vs.cele].g.position : null;
    let tx = Math.min(L + CAM_OUT - half, Math.max(half - CAM_OUT, bx)), tz = Math.min(Wd - CAM_FAR, Math.max(CAM_NEAR, bz - 5)); if (vs.top) { tx = Math.min(L + CAM_OUT - half, Math.max(half - CAM_OUT, this.vx(vs.top.x))); tz = Math.min(Wd - CAM_FAR, Math.max(CAM_NEAR, this.vz(vs.top.z) - 5)); }
    if (hero) { tx = hero.x - 8; tz = -hero.z; }                      // after a goal: close in on the scorer
    const sp = !hero && !vs.top && vs.sp; if (sp) { tx = this.vx(sp.x); tz = this.vz(sp.z); }          // set pieces near goal: closer
    this.camD += ((hero ? 46 : sp ? sp.d : this.far) - this.camD) * (1 - Math.exp(-dt * (hero || sp ? 2.6 : 5)));
    if (this.snap) { this.camD = this.far; this.camX = tx; this.camZ = tz; this.snap = false; }
    this.camX += (tx - this.camX) * k;
    this.camZ += (tz - this.camZ) * k;
    this.cam.position.set(this.camX, this.camD * Math.sin(CAM_TILT), -this.camZ + this.camD * Math.cos(CAM_TILT));
    this.cam.lookAt(this.camX, 0, -this.camZ);
    this.fx.update(dt);
    this.r.render(this.scene, this.cam);
  }

  // Home and looking for an opponent, down on the pitch. 'home': the team stands there, the ace in front. 'search': the ace dribbles round
  // the ground and the camera runs along on the inside, so the stands go by behind him.
  lobby(kind, ace, now, dt) {
    const P = this.players, c = this.cam, fov = c.fov, cx = L / 2, cz = Wd / 2; this.mark.visible = this.ring.visible = this.arrow.visible = this.spot.visible = false; this.near.visible = true;
    const pose = (p, i) => { p.g.visible = true; p.rg.material.opacity = 0; p.fl.visible = false; p.mat.rotation = 0; p.s.position.y = Math.max(0, Math.sin(now * 0.0032 + i * 1.3)) * 0.07; };
    if (kind === 'home') {
      const f = 0.62 + Math.sin(now * 0.00016) * 0.05, dx = Math.sin(f), dz = -Math.cos(f), rx = Math.cos(f), rz = Math.sin(f), X = L * 0.56, Z = -cz + 19; let j = 0;
      const F0 = 0.62, ax = Math.sin(F0), az = -Math.cos(F0), sx = Math.cos(F0), sz = Math.sin(F0), at = (p, d, s) => p.g.position.set(X + ax * d + sx * s, 0, Z + az * d + sz * s);
      for (let i = 0; i < P.length; i++) {
        const p = P[i]; pose(p, i);
        if (i === ace) { at(p, 13.5, 0); this.setFlip(p, false); this.ball.position.set(p.g.position.x - sx * 1.9 - ax * 0.7, BALL_R, p.g.position.z - sz * 1.9 - az * 0.7); this.ballSh.position.set(this.ball.position.x, 0.035, this.ball.position.z); continue; }
        const k = j >> 1, side = j % 2 ? 1 : -1; j++; at(p, 16.5 + k * 1.5, side * (4.2 + k * 3.1)); this.setFlip(p, side < 0);
      }
      const o = Math.sin(now * 0.00016) * 2.2; c.fov = 33; c.position.set(X - rx * o, 2.5, Z - rz * o); c.updateProjectionMatrix(); c.lookAt(X + ax * 14, 3.05, Z + az * 14);
    } else {
      const v = 11.5; this.lap = (this.lap || 0.7) + dt * v / 46; const t = this.lap, x = cx + 54 * Math.cos(t), z = -cz + 29 * Math.sin(t);
      let hx = -54 * Math.sin(t), hz = 29 * Math.cos(t); const n = Math.hypot(hx, hz); hx /= n; hz /= n;
      const ix = -(29 * Math.cos(t)), iz = -(54 * Math.sin(t)), m = Math.hypot(ix, iz), sway = Math.sin(now * 0.0005);
      const px = x + ix / m * 12.5 + hx * (4 + 2.5 * sway), pz = z + iz / m * 12.5 + hz * (4 + 2.5 * sway);
      for (let i = 0; i < P.length; i++) {
        const p = P[i]; p.g.visible = i === ace; if (i !== ace) continue;
        pose(p, i); p.ft += dt; if (p.ft > 0.13) { p.ft = 0; p.frame ^= 1; if (p.tx.length > 1) p.mat.map = p.tx[p.frame]; }
        p.s.position.y = Math.abs(Math.sin(now * 0.012)) * 0.24; p.mat.rotation = 0; p.g.position.set(x, 0, z);
        const vx = x - px, vz = z - pz; this.setFlip(p, hx * -vz + hz * vx > 0);
      }
      const ph = (now * 0.0021) % 1, off = 2.0 + 1.5 * (ph < 0.3 ? Math.sin(ph / 0.3 * Math.PI / 2) : 1 - (ph - 0.3) / 0.7);
      this.ball.position.set(x + hx * off, BALL_R, z + hz * off); this.ball.rotation.z -= hx * v * dt / BALL_R; this.ball.rotation.x += hz * v * dt / BALL_R; this.ballSh.position.set(x + hx * off, 0.035, z + hz * off); this.ballSh.scale.setScalar(1);
      c.fov = 34; c.position.set(px, 2.3, pz); c.updateProjectionMatrix(); c.lookAt(x + hx * 1.2, 3.3, z + hz * 1.2);
    }
    this.fx.update(dt); this.r.render(this.scene, c); c.fov = fov; c.updateProjectionMatrix(); this.snap = true;
  }

  // Free kicks and penalties: from behind the kicker, straight at the goal. vs.behind: { x, z } where the ball was put down, { gx } the goal it is aimed at
  behindCam(vs, bx, bz, dt) {
    const q = vs.behind, X = this.vx(q.x), Z = -this.vz(q.z), GX = this.vx(q.gx), GZ = -Wd / 2, c = this.cam, dx = GX - X, dz = GZ - Z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
    for (const p of this.players) { const a = (p.g.position.x - X) * ux + (p.g.position.z - Z) * uz; if (a < -4.4) p.g.visible = false; }      // whoever waits behind the kicker would only be in the way
    this.inBehind = true; this.near.visible = true;
    const back = 20, up = 8.5, right = 3.2, fov = c.fov, far = d + back, deg = 180 / Math.PI;
    // from the kicker's feet at the bottom to a little above the crossbar; he stands left of the middle, so the goal stays free
    const lo = Math.atan(up / (back - 4.2)) + 0.05, hi = Math.atan((GH + 1.5 - up) / far) + 0.1, tilt = (hi - lo) / 2, cx = X - ux * back - uz * right, cz = Z - uz * back + ux * right;
    c.fov = Math.max(hi + lo, 2 * Math.atan(13 / far / Math.max(0.5, c.aspect))) * deg; c.position.set(cx, up, cz); c.updateProjectionMatrix();
    const hx = GX - cx, hz = GZ - cz, h = Math.hypot(hx, hz) || 1; c.lookAt(cx + hx / h * 30, up + Math.tan(tilt) * 30, cz + hz / h * 30);
    this.fx.update(dt); this.r.render(this.scene, c); c.fov = fov;      // names are placed with this picture; the lens goes back on the next ordinary one
  }

  // a goal again: from beside the box, following the ball, close enough to see who does what
  replayCam(vs, bx, bz, dt) {
    const gx = this.vx(vs.replay.x), d = gx > L / 2 ? 1 : -1, c = this.cam, fov = c.fov, px = gx - d * 15, pz = -Wd / 2 + 40, py = 10;
    if (!this.inReplay) { this.inReplay = true; this.near.visible = true; this.rx = bx; this.rz = -bz; }
    const k = 1 - Math.exp(-dt * 7); this.rx += (bx - this.rx) * k; this.rz += (-bz - this.rz) * k;
    const far = Math.hypot(this.rx - px, py, this.rz - pz);
    c.fov = Math.min(38, Math.max(13, 2 * Math.atan(8.5 / far) * 180 / Math.PI)); c.position.set(px, py, pz); c.updateProjectionMatrix(); c.lookAt(this.rx, 1.6 + vs.by * 0.4, this.rz);
    this.fx.update(dt); this.r.render(this.scene, c);
    c.fov = fov; c.updateProjectionMatrix();
  }

  // before the match: 'stadium' sweeps over the ground, 'team' looks at one side lined up on the centre spot. t: 0..1
  intro(kind, side, t, now, dt) {
    const P = this.players, cx = L / 2, cz = Wd / 2; this.mark.visible = this.ring.visible = this.arrow.visible = this.spot.visible = false;
    this.near.visible = kind === 'stadium'; let j = 0;
    for (let i = 0; i < P.length; i++) {
      const p = P[i], mine = kind === 'team' ? ((i / 11) | 0) === side : true; p.g.visible = mine; if (!mine) continue;
      p.rg.material.opacity = 0; p.fl.visible = false; p.mat.rotation = 0; p.s.position.y = Math.max(0, Math.sin(now * 0.004 + i)) * 0.08;
      if (kind === 'team') { const back = j >= 5, n = back ? 6 : 5, q = back ? j - 5 : j; p.g.position.set(cx + (q - (n - 1) / 2) * 3.7, 0, -cz - (back ? 2.6 : 0)); this.setFlip(p, q < (n - 1) / 2); j++; }
      else { const s = (i / 11) | 0; p.g.position.set(cx + (s ? 1 : -1) * (3 + (i % 11) * 2.4), 0, -cz + 6); this.setFlip(p, s === 0); }
    }
    this.ball.position.set(cx, BALL_R, -cz + (kind === 'team' ? 2.4 : 0)); this.ballSh.position.set(cx, 0.035, this.ball.position.z);
    const c = this.cam, fov = c.fov, e = t * t * (3 - 2 * t);
    if (kind === 'team') { c.fov = 30; c.position.set(cx - 4 + 8 * e, 3.4, -cz + 25 - 2.5 * e); c.updateProjectionMatrix(); c.lookAt(cx, 3.1, -cz); }
    else { c.fov = 46; const a = -0.34 + e * 0.68; c.position.set(cx + Math.sin(a) * 100, 46 - 26 * e, -cz + Math.cos(a) * 92); c.updateProjectionMatrix(); c.lookAt(cx, 4, -cz - 14); }
    this.fx.update(dt); this.r.render(this.scene, c);
    c.fov = fov; c.updateProjectionMatrix(); this.snap = true;
  }
  ready() { this.near.visible = false; for (const p of this.players) p.g.visible = true; this.snap = true; }

  footOf(i) {
    const p = this.players[i]; if (!p) return null;
    this.v3.set(p.g.position.x, 0, p.g.position.z + RING + 0.25).project(this.cam);
    return { x: (this.v3.x * 0.5 + 0.5) * this.w, y: (-this.v3.y * 0.5 + 0.5) * this.h };
  }

  // screen position (in canvas CSS pixels) of a point above a player's head
  headOf(i) {
    const p = this.players[i];
    if (!p) return null;
    this.v3.set(p.g.position.x, p.h + 0.35, p.g.position.z).project(this.cam);
    return { x: (this.v3.x * 0.5 + 0.5) * this.w, y: (-this.v3.y * 0.5 + 0.5) * this.h };
  }
}
