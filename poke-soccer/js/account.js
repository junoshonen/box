// Google login. The trainer's name, team, results, rank and cup go with the account, so a phone and a computer share them.
// It uses the same Firebase project as PokeStudy, but keeps to a document of its own: users/{uid}/game/poke-soccer (only its owner can read it).
const V = '10.12.5', CONFIG = { apiKey: 'AIzaSyD1dC8HdBX0dwFErKEI9VBUQk8JkuUlX5E', authDomain: 'daily-anatomy-3c048.firebaseapp.com', projectId: 'daily-anatomy-3c048', appId: '1:198192584485:web:aef7a9b79d7de143a52ccc', messagingSenderId: '198192584485' };
const KEYS = ['lineup.v1', 'name', 'record', 'rank', 'cup', 'cups'], P = 'pokesoccer.';
const get = (k) => { try { return localStorage.getItem(P + k); } catch (e) { return null; } }, put = (k, v) => { try { if (v === null || v === undefined) localStorage.removeItem(P + k); else localStorage.setItem(P + k, v); } catch (e) { /* private mode */ } };
const pack = () => { const o = {}; for (const k of KEYS) { const v = get(k); if (v !== null) o[k] = v; } return JSON.stringify(o); };
function unpack(s) { let o; try { o = JSON.parse(s); } catch (e) { return false; } if (!o || typeof o !== 'object') return false; for (const k of KEYS) put(k, typeof o[k] === 'string' ? o[k] : null); return true; }

let fb = null, user = null, on = {}, sent = '', seen = pack(), pending = false, timer = 0, loading = null;      // pending: the account has newer data, waiting for a quiet moment to bring it in
export const signedIn = () => !!user;
export const hasLibrary = () => !!fb;

// on: { changed() the account or its data changed, name() a new trainer needs a name, idle() may the data be replaced now }
export function initAccount(cb) { on = cb; load().catch(() => {}); addEventListener('visibilitychange', () => { if (document.hidden) push(); }); }
function load() {
  if (fb) return Promise.resolve();
  return loading || (loading = (async () => {
    const u = (n) => `https://www.gstatic.com/firebasejs/${V}/firebase-${n}.js`, [A, AU, F] = await Promise.all([import(u('app')), import(u('auth')), import(u('firestore-lite'))]);
    const app = A.initializeApp(CONFIG, 'poke-soccer');                 // a name of its own: logging out here does not log out of PokeStudy
    fb = { AU, F, auth: AU.getAuth(app), db: F.getFirestore(app) };
    await new Promise((ok) => { const off = AU.onAuthStateChanged(fb.auth, (x) => { off(); user = x; ok(); }); });
    if (user) await sync(false); on.changed();
  })().catch((e) => { loading = null; throw e; }));
}
const ref = () => fb.F.doc(fb.db, 'users', user.uid, 'game', 'poke-soccer');

// The account's data meets what is on this device. The account wins, unless this device already belongs to it and has something newer.
async function sync(fresh) {
  let d = null; const before = pack();
  try { const s = await fb.F.getDoc(ref()); d = s.exists() ? s.data() : null; } catch (e) { console.error(e); return false; }
  const theirs = d && typeof d.data === 'string', newer = get('uid') === user.uid && !pending && Number(get('at') || 0) > (Number(d && d.at) || 0);
  if (theirs && !newer) {
    if (!fresh && !(before === pack() && on.idle())) { pending = true; return true; }
    unpack(d.data); put('at', String(Number(d.at) || 0)); sent = seen = pack();
  } else sent = '';
  pending = false; put('uid', user.uid); await write();
  if (!d) on.name();
  return true;
}
async function write() {
  const s = pack(), at = Date.now(); if (!user || pending || s === sent) return true;
  try { await fb.F.setDoc(ref(), { v: 1, at, data: s }); sent = s; put('at', String(at)); return true; } catch (e) { console.error(e); return false; }
}
// called whenever something may have changed; it is sent a moment later, and only when it really is different
export function saveSoon() { const s = pack(); if (s !== seen) { seen = s; if (get('uid')) put('at', String(Date.now())); } if (user) { clearTimeout(timer); timer = setTimeout(push, 1200); } }
async function push() { clearTimeout(timer); if (!user) return true; if (pending) { if (!on.idle()) return true; const ok = await sync(false); if (!pending) on.changed(); return ok; } return write(); }

// returns '' or what went wrong
export async function login() {
  try { await load(); } catch (e) { return '인터넷 연결을 확인해 주세요'; }
  if (user) return '';
  try { user = (await fb.AU.signInWithPopup(fb.auth, new fb.AU.GoogleAuthProvider())).user; }
  catch (e) { const c = String((e && e.code) || ''); return /closed-by-user|cancelled/.test(c) ? '' : /popup-blocked/.test(c) ? '팝업을 허용해 주세요' : /KAKAOTALK|Instagram|NAVER|FBAN|FBAV/i.test(navigator.userAgent) ? '크롬에서 열어 주세요' : '로그인하지 못했습니다'; }
  const ok = await sync(true); on.changed(); return ok ? '' : '저장된 정보를 불러오지 못했습니다';
}
export async function logout() {
  if (!user) return ''; if (!(await push())) return '저장하지 못해 로그아웃하지 않았습니다';
  try { await fb.AU.signOut(fb.auth); } catch (e) { return '로그아웃하지 못했습니다'; }
  user = null; sent = ''; pending = false; for (const k of KEYS.concat('uid', 'at')) put(k, null); seen = pack();      // it is all kept in the account
  on.changed(); return '';
}
