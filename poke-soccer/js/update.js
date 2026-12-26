// A newer version on the site is picked up by itself: the page loads again as soon as nobody is in the middle of something.
const MINE = Number(new URL(import.meta.url).searchParams.get('v')) || 0, KEY = 'pokesoccer.update';
let newest = MINE, last = 0, idle = () => false, before = () => {};
const mem = { get() { try { return JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }, set(o) { try { sessionStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* private mode */ } } };

async function look() {
  if (Date.now() - last < 20000) return; last = Date.now();
  try { const r = await fetch('version.json?t=' + last, { cache: 'no-store' }); if (r.ok) newest = Math.max(newest, Number((await r.json()).v) || 0); } catch (e) { /* offline: next time */ }
  apply();
}
function apply() {
  if (newest <= MINE || !idle()) return;
  const m = mem.get(); if (m.v === newest && Date.now() - m.at < 120000) return;      // tried a moment ago and still got the old page: not over and over
  mem.set({ v: newest, at: Date.now(), open: before() });
  const u = new URL(location.href); u.searchParams.set('u', newest); location.replace(u.href);      // an address of its own, so that no old copy comes back
}
// canGo() says whether the page may load again now; where() names the screen to come back to. Returns that name after such a reload.
export function initUpdate(canGo, where) {
  idle = canGo; before = where;
  const u = new URL(location.href), back = u.searchParams.has('u') ? mem.get().open || '' : '';
  if (u.searchParams.has('u')) { u.searchParams.delete('u'); history.replaceState(null, '', u.href); }
  look(); setInterval(() => { if (!document.hidden) look(); }, 60000); setInterval(apply, 2000); document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); });
  return back;
}
