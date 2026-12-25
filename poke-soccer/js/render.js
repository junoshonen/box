// Broadcast-style 3D pitch with upright 2D Pokémon (three.js).
import * as THREE from '../vendor/three.module.min.js';
import { img } from './data.js?v=2';
import { L, Wd, GZ0, GZ1, GH, DOWN, SLIDE, DIVE, HOLD } from './sim.js?v=2';

const BLUE = 0x2a6cf0, RED = 0xe63a33, YEL = 0xffe640;
const BALL_R = 0.24;

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, repeat) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

function pitchTexture() {
  const W = 2048, H = Math.round(W * Wd / L), c = canvas(W, H), g = c.getContext('2d'), s = W / L;
  for (let i = 0; i < 20; i++) { g.fillStyle = i % 2 ? '#2b8a32' : '#36a03d'; g.fillRect(Math.floor(i * W / 20), 0, Math.ceil(W / 20) + 1, H); }
  for (let i = 0; i < 26000; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.045)'; g.fillRect(Math.random() * W, Math.random() * H, 2, 1 + Math.random() * 3); }
  const Y = (z) => (Wd - z) * s, X = (x) => x * s;
  g.strokeStyle = 'rgba(248,252,248,.95)'; g.fillStyle = 'rgba(248,252,248,.95)'; g.lineWidth = 0.2 * s;
  const lw = g.lineWidth / 2;
  g.strokeRect(lw, lw, W - 2 * lw, H - 2 * lw);
  g.beginPath(); g.moveTo(X(L / 2), 0); g.lineTo(X(L / 2), H); g.stroke();
  g.beginPath(); g.arc(X(L / 2), Y(Wd / 2), 9.15 * s, 0, 7); g.stroke();
  g.beginPath(); g.arc(X(L / 2), Y(Wd / 2), 0.32 * s, 0, 7); g.fill();
  for (const [gx, d] of [[0, 1], [L, -1]]) {
    g.strokeRect(Math.min(X(gx), X(gx + d * 16.5)) + (d > 0 ? lw : 0), Y(54.16), 16.5 * s - lw, 40.32 * s);
    g.strokeRect(Math.min(X(gx), X(gx + d * 5.5)) + (d > 0 ? lw : 0), Y(43.16), 5.5 * s - lw, 18.32 * s);
    g.beginPath(); g.arc(X(gx + d * 11), Y(Wd / 2), 0.3 * s, 0, 7); g.fill();
    const a = Math.acos(5.5 / 9.15);
    g.beginPath(); g.arc(X(gx + d * 11), Y(Wd / 2), 9.15 * s, d > 0 ? -a : Math.PI - a, d > 0 ? a : Math.PI + a); g.stroke();
    for (const z of [0, Wd]) { g.beginPath(); g.arc(X(gx), Y(z), 1 * s, 0, 7); g.stroke(); }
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

export class View {
  constructor(cv) {
    this.cv = cv;
    this.r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
    this.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a0e1a);
    this.cam = new THREE.PerspectiveCamera(17, 2, 1, 900);
    this.camX = L / 2; this.camZ = Wd / 2;
    this.mirror = false;
    this.players = [];
    this.v3 = new THREE.Vector3();
    this.buildStadium();
    this.buildBall();
  }

  buildStadium() {
    const sc = this.scene;
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(400, 300), new THREE.MeshBasicMaterial({ color: 0x1d5a26 }));
    apron.rotation.x = -Math.PI / 2; apron.position.set(L / 2, -0.03, -Wd / 2); sc.add(apron);
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(L, Wd), new THREE.MeshBasicMaterial({ map: pitchTexture() }));
    pitch.rotation.x = -Math.PI / 2; pitch.position.set(L / 2, 0, -Wd / 2); sc.add(pitch);

    // stands: far side and both ends
    const crowd = crowdTexture(), rows = 70, rise = 0.42 * rows, run = 0.8 * rows, slope = Math.hypot(rise, run);
    const farZ = -(Wd + 6.5), x0 = -70, x1 = L + 70, endX = 5.5;
    const mk = (a, b, c2, d, wid) => { const m = quad(a, b, c2, d, tex(crowd, [wid / 29.7, slope / 28.9])); m.material.color.setScalar(0.78); sc.add(m); };
    mk([x0, 1.35, farZ], [x1, 1.35, farZ], [x1, 1.35 + rise, farZ - run], [x0, 1.35 + rise, farZ - run], x1 - x0);
    mk([L + endX, 1.35, 40], [L + endX, 1.35, farZ], [L + endX + run, 1.35 + rise, farZ], [L + endX + run, 1.35 + rise, 40], 40 - farZ);
    mk([-endX, 1.35, farZ], [-endX, 1.35, 40], [-endX - run, 1.35 + rise, 40], [-endX - run, 1.35 + rise, farZ], 40 - farZ);
    sc.add(quad([x0, 0, farZ], [x1, 0, farZ], [x1, 1.35, farZ], [x0, 1.35, farZ], null, 0x161b2a));
    sc.add(quad([L + endX, 0, 40], [L + endX, 0, farZ], [L + endX, 1.35, farZ], [L + endX, 1.35, 40], null, 0x10141f));
    sc.add(quad([-endX, 0, farZ], [-endX, 0, 40], [-endX, 1.35, 40], [-endX, 1.35, farZ], null, 0x10141f));
    // LED boards
    const bt = boardTexture(), bz = -(Wd + 3.6);
    sc.add(quad([-4, 0, bz], [L + 4, 0, bz], [L + 4, 1.05, bz], [-4, 1.05, bz], tex(bt, [3.36, 1])));
    sc.add(quad([L + 3.6, 0, 8], [L + 3.6, 0, bz], [L + 3.6, 1.05, bz], [L + 3.6, 1.05, 8], tex(bt, [2.37, 1])));
    sc.add(quad([-3.6, 0, bz], [-3.6, 0, 8], [-3.6, 1.05, 8], [-3.6, 1.05, bz], tex(bt, [2.37, 1])));

    // goals
    const white = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    const nt = netTexture();
    for (const [gx, d] of [[0, -1], [L, 1]]) {
      const post = (z) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, GH, 10), white); m.position.set(gx, GH / 2, -z); sc.add(m); };
      post(GZ0); post(GZ1);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, GZ1 - GZ0 + 0.18, 10), white);
      bar.rotation.x = Math.PI / 2; bar.position.set(gx, GH, -Wd / 2); sc.add(bar);
      const bx = gx + d * 2.0, tx = gx + d * 0.9;
      const net = (a, b, c2, e, ru, rv) => { const m = quad(a, b, c2, e, tex(nt, [ru, rv])); m.material.transparent = true; m.material.opacity = 0.55; m.material.depthWrite = false; sc.add(m); };
      net([bx, 0, -GZ0], [bx, 0, -GZ1], [tx, GH, -GZ1], [tx, GH, -GZ0], 24, 9);        // back
      net([gx, GH, -GZ0], [gx, GH, -GZ1], [tx, GH, -GZ1], [tx, GH, -GZ0], 24, 3);       // top
      net([gx, 0, -GZ0], [bx, 0, -GZ0], [tx, GH, -GZ0], [gx, GH, -GZ0], 6, 8);          // near side
      net([gx, 0, -GZ1], [bx, 0, -GZ1], [tx, GH, -GZ1], [gx, GH, -GZ1], 6, 8);          // far side
    }
    for (const [x, z] of [[0, 0], [L, 0], [0, Wd], [L, Wd]]) { // corner flags
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.6, 6), white); pole.position.set(x, 0.8, -z); sc.add(pole);
      const flag = quad([x, 1.6, -z], [x + (x ? -0.7 : 0.7), 1.38, -z], [x, 1.15, -z], [x, 1.15, -z], null, YEL); sc.add(flag);
    }
  }

  buildBall() {
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 18, 12), new THREE.MeshBasicMaterial({ map: tex(ballTexture()) }));
    this.scene.add(this.ball);
    this.ballSh = new THREE.Mesh(new THREE.CircleGeometry(0.34, 20), new THREE.MeshBasicMaterial({ color: 0x001000, transparent: true, opacity: 0.4, depthWrite: false }));
    this.ballSh.rotation.x = -Math.PI / 2; this.ballSh.position.y = 0.035; this.ballSh.renderOrder = 2; this.scene.add(this.ballSh);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.98, 1.22, 40), new THREE.MeshBasicMaterial({ color: YEL, transparent: true, opacity: 0.96, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 0.05; this.ring.renderOrder = 3; this.scene.add(this.ring);
  }

  // teams: [[{id, ht} x11], [...]], myTeam: 0 | 1 (team 1 sees the pitch turned round so it also attacks to the right)
  async setTeams(teams, myTeam) {
    this.mirror = myTeam === 1;
    for (const p of this.players) { this.scene.remove(p.g); p.mat.dispose(); for (const t of p.tx) t.dispose(); }
    this.players = [];
    const shTex = tex(shadowTexture());
    const cache = new Map();
    const get = (id) => {
      if (!cache.has(id)) cache.set(id, Promise.all([loadImage(img(id, 0)), loadImage(img(id, 1))]).then((ims) => ({ ims, box: alphaBox(ims) })).catch(() => null));
      return cache.get(id);
    };
    for (let t = 0; t < 2; t++) for (let i = 0; i < 11; i++) {
      const mon = teams[t][i], sp = await get(mon.id);
      const g = new THREE.Group();
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6), new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false }));
      sh.rotation.x = -Math.PI / 2; sh.position.y = 0.02; sh.renderOrder = 1; g.add(sh);
      const rg = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.8, 28), new THREE.MeshBasicMaterial({ color: t === myTeam ? BLUE : RED, transparent: true, opacity: 0.92, depthWrite: false }));
      rg.rotation.x = -Math.PI / 2; rg.position.y = 0.04; rg.renderOrder = 2; g.add(rg);
      const h = Math.min(4.4, Math.max(2.1, 1.7 + 1.0 * Math.sqrt(mon.ht || 1)));   // drawn larger than life so they read on a phone
      let tx = [], w = h * 0.8, crop = null;
      if (sp) {
        const [x0, y0, x1, y1] = sp.box, W = sp.ims[0].width, H = sp.ims[0].height;
        crop = { u: x0 / W, v: 1 - y1 / H, w: (x1 - x0) / W, h: (y1 - y0) / H };
        w = h * (x1 - x0) / (y1 - y0);
        tx = sp.ims.map((im) => { const tt = new THREE.Texture(im); tt.colorSpace = THREE.SRGBColorSpace; tt.magFilter = THREE.NearestFilter; tt.minFilter = THREE.LinearFilter; tt.generateMipmaps = false; tt.needsUpdate = true; return tt; });
      }
      const mat = new THREE.SpriteMaterial({ map: tx[0] || null, color: sp ? 0xffffff : (t === myTeam ? BLUE : RED), alphaTest: 0.5, transparent: false });
      const s = new THREE.Sprite(mat);
      s.center.set(0.5, 0); s.scale.set(w, h, 1); g.add(s);
      this.scene.add(g);
      this.players.push({ g, s, mat, tx, crop, h, right: null, frame: 0, ft: Math.random() * 0.3 });
    }
  }

  setFlip(p, right) {
    if (!p.crop || p.right === right) return;
    p.right = right;
    for (const t of p.tx) { // sprites are drawn facing left; mirror the crop when moving right
      if (right) { t.repeat.set(-p.crop.w, p.crop.h); t.offset.set(p.crop.u + p.crop.w, p.crop.v); } else { t.repeat.set(p.crop.w, p.crop.h); t.offset.set(p.crop.u, p.crop.v); }
    }
  }

  resize(w, h) {
    this.r.setSize(w, h, false);
    this.w = w; this.h = h;
    const aspect = w / h;
    this.cam.aspect = aspect;
    this.cam.fov = Math.min(27, Math.max(13.5, 2 * Math.atan(Math.tan(15.5 * Math.PI / 180) / aspect) * 180 / Math.PI));
    this.cam.updateProjectionMatrix();
  }

  vx(x) { return this.mirror ? L - x : x; }
  vz(z) { return this.mirror ? Wd - z : z; }

  // vs: { bx, by, bz, owner, ctrl, px[22], pz[22], pf[22] }
  draw(vs, dt, now) {
    const P = this.players;
    for (let i = 0; i < P.length; i++) {
      const p = P[i], f = vs.pf[i], st = f & 7, x = this.vx(vs.px[i]), z = this.vz(vs.pz[i]);
      p.g.position.set(x, 0, -z);
      let right = (f & 8) !== 0; if (this.mirror) right = !right;
      this.setFlip(p, right);
      const moving = (f & 16) !== 0;
      let y = 0, rot = 0;
      if (moving && st === 0) { p.ft += dt * ((f & 32) ? 1.5 : 1); if (p.ft > 0.17) { p.ft = 0; p.frame ^= 1; if (p.tx.length > 1) p.mat.map = p.tx[p.frame]; } y = Math.abs(Math.sin(now * 0.012 + i)) * 0.14; }
      if (st === DOWN) rot = (right ? -1 : 1) * 1.25; else if (st === SLIDE) rot = (right ? -1 : 1) * 0.95; else if (st === DIVE) rot = (i % 2 ? 1 : -1) * 1.0; else if (f & 64) rot = Math.sin(now * 0.035) * 0.3;
      if (st === HOLD) y = 0.1;
      p.s.position.y = y + (st === DOWN || st === SLIDE ? 0.25 : 0);
      p.mat.rotation = rot;
    }
    // ball
    const bx = this.vx(vs.bx), bz = this.vz(vs.bz);
    const dx = bx - this.ball.position.x, dz = -bz - this.ball.position.z;
    this.ball.position.set(bx, vs.by + BALL_R, -bz);
    if (Math.abs(dx) + Math.abs(dz) < 3) { this.ball.rotation.z -= dx / BALL_R; this.ball.rotation.x += dz / BALL_R; }
    this.ballSh.position.set(bx + vs.by * 0.25, 0.035, -bz); this.ballSh.scale.setScalar(Math.max(0.45, 1 - vs.by * 0.12));
    // marker under the player I control
    const me = vs.ctrl;
    if (me >= 0 && P[me]) { this.ring.visible = true; this.ring.position.set(P[me].g.position.x, 0.05, P[me].g.position.z); } else this.ring.visible = false;

    // camera: slides along the touchline with the ball, a touch behind it
    const k = 1 - Math.exp(-dt * 3.2);
    this.camX += (Math.min(L - 22, Math.max(22, bx)) - this.camX) * k;
    this.camZ += (bz - this.camZ) * k;
    this.cam.position.set(this.camX, 34, 72 - (this.camZ - Wd / 2) * 0.12);
    this.cam.lookAt(this.camX + (bx - this.camX) * 0.35, 0, -(30 + (this.camZ - Wd / 2) * 0.28));
    this.r.render(this.scene, this.cam);
  }

  // screen position (in canvas CSS pixels) of a point above a player's head
  headOf(i) {
    const p = this.players[i];
    if (!p) return null;
    this.v3.set(p.g.position.x, p.h + 0.35, p.g.position.z).project(this.cam);
    return { x: (this.v3.x * 0.5 + 0.5) * this.w, y: (-this.v3.y * 0.5 + 0.5) * this.h };
  }
}
