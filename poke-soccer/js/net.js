// Quick match over WebRTC (PeerJS): the two devices talk directly, a public PeerJS server only introduces them.
// Matching uses a few well-known ids as "rooms": whoever gets the id first waits there as host, the next one joins.
/* global Peer */
const PREFIX = 'junoshonen-pokesoccer-2-q', ROOM = 'junoshonen-pokesoccer-2-r';
const SLOTS = 5;

// a few public STUN servers (to find a direct path) and PeerJS's public relay as the fallback
const ICE = { iceServers: [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
  { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478', 'turn:eu-0.turn.peerjs.com:3478?transport=tcp', 'turn:us-0.turn.peerjs.com:3478?transport=tcp'], username: 'peerjs', credential: 'peerjsp' },
], sdpSemantics: 'unified-plan' };

function peerOptions() {
  const q = new URLSearchParams(location.search);
  if (q.get('ph')) return { host: q.get('ph'), port: Number(q.get('pp') || 9000), path: q.get('ppath') || '/', secure: q.get('psec') === '1', debug: 0 };
  return { debug: 0, config: ICE };
}

// ?debug=1 shows what the connection is doing in a corner of the screen
const DEBUG = new URLSearchParams(location.search).get('debug') === '1';
const T0 = performance.now();
function log(...a) {
  if (!DEBUG) return;
  let el = document.querySelector('#dbg');
  if (!el) { el = document.createElement('div'); el.id = 'dbg'; el.className = 'dbg'; document.body.appendChild(el); }
  const lines = (el.textContent ? el.textContent.split('\n') : []).concat(((performance.now() - T0) / 1000).toFixed(1) + ' ' + a.join(' ')).slice(-14);
  el.textContent = lines.join('\n');
}
// debug only: which kinds of paths this device found, and which one the match ended up on
function candSummary(pc) {
  const sdp = (pc.localDescription && pc.localDescription.sdp) || '', n = {};
  for (const m of sdp.matchAll(/a=candidate:\S+ \d+ (\S+) \d+ \S+ \d+ typ (\S+)/g)) { const k = m[2] + '/' + m[1].toLowerCase(); n[k] = (n[k] || 0) + 1; }
  return Object.keys(n).map((k) => k + ' ' + n[k]).join(', ') || 'none';
}
async function logPath(pc, tag) {
  try {
    const st = await pc.getStats(); let pair = null;
    st.forEach((r) => { if (r.type === 'candidate-pair' && r.state === 'succeeded' && (r.nominated || r.selected) && !pair) pair = r; });
    if (!pair) return;
    const l = st.get(pair.localCandidateId), r = st.get(pair.remoteCandidateId);
    log(tag, 'path', (l && l.candidateType) + '>' + (r && r.candidateType), (l && (l.relayProtocol || l.protocol)) || '', Math.round((pair.currentRoundTripTime || 0) * 1000) + 'ms');
  } catch (e) { /* no stats */ }
}
function watch(c, tag) {
  let n = 0;
  const t = setInterval(() => {
    const pc = c.peerConnection;
    if (pc && !pc.__w) {
      pc.__w = 1;
      pc.addEventListener('iceconnectionstatechange', () => { log(tag, 'ice', pc.iceConnectionState); if (pc.iceConnectionState === 'connected') setTimeout(() => logPath(pc, tag), 400); });
      pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') log(tag, 'found', candSummary(pc)); });
      log(tag, 'pc', pc.iceConnectionState);
      if (pc.iceGatheringState === 'complete') log(tag, 'found', candSummary(pc));
      if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') setTimeout(() => logPath(pc, tag), 400);
    }
    if (++n > 40 || (pc && pc.__w)) clearInterval(t);
  }, 100);
}

export const newCode = () => String(1000 + Math.floor(Math.random() * 9000));

export class Net {
  // on: { matched(role), data(msg), closed() }
  constructor(on) { this.on = on; this.peer = null; this.conn = null; this.role = null; this.dead = false; this.timer = 0; this.rtt = 0; }

  // A room of one's own: the code goes to a friend, who joins with it. on.status: 'open' waiting, 'none' no such room, 'full'
  openRoom(code) {
    this.dead = false; const peer = this.peer = new Peer(ROOM + code, peerOptions());
    peer.on('open', () => { if (this.on.status) this.on.status('open', code); peer.on('connection', (c) => { if (this.conn) { c.on('open', () => { try { c.send('["busy"]'); } catch (e) { /* gone */ } setTimeout(() => c.close(), 300); }); return; } this.attach(c, 'host'); }); });
    peer.on('disconnected', () => { if (!this.dead && !peer.destroyed) { try { peer.reconnect(); } catch (e) { /* ignore */ } } });
    peer.on('error', (e) => { if (this.dead || this.peer !== peer || this.conn) return; peer.destroy(); this.retry(() => this.openRoom(e.type === 'unavailable-id' ? newCode() : code), e.type === 'unavailable-id' ? 50 : 1500); });
  }
  joinRoom(code, tries = 0) {
    this.dead = false; const peer = this.peer = new Peer(undefined, peerOptions()); let done = false;
    const fail = (why) => { if (done || this.dead) return; done = true; clearTimeout(this.timer); try { peer.destroy(); } catch (e) { /* ignore */ } if (why === 'again' && tries < 2) this.retry(() => this.joinRoom(code, tries + 1), 300); else if (this.on.status) this.on.status(why === 'again' ? 'fail' : why); };
    peer.on('open', () => { const c = peer.connect(ROOM + code, { reliable: false, serialization: 'raw' }); this.timer = setTimeout(() => fail('again'), 10000); c.on('open', () => { if (done) return; clearTimeout(this.timer); this.attach(c, 'guest', () => fail('full')); }); c.on('error', () => fail('again')); });
    peer.on('error', (e) => { if (this.peer === peer && !this.conn) fail(e.type === 'peer-unavailable' ? 'none' : 'again'); });
  }

  quickMatch() { this.dead = false; this.host(0); }

  host(i) {
    if (this.dead) return;
    const slot = i % SLOTS;
    log('host try', slot);
    const peer = this.peer = new Peer(PREFIX + slot, peerOptions());
    peer.on('open', () => {
      log('host waiting in', slot);
      peer.on('connection', (c) => {
        log('incoming', c.peer); if (DEBUG) watch(c, 'host');
        if (this.conn) { c.on('open', () => { try { c.send('["busy"]'); } catch (e) { /* gone */ } setTimeout(() => c.close(), 300); }); return; }
        this.attach(c, 'host');
      });
    });
    peer.on('disconnected', () => { if (!this.dead && !peer.destroyed) { try { peer.reconnect(); } catch (e) { /* ignore */ } } });
    peer.on('error', (e) => {
      log('host err', e.type);
      if (this.dead || this.peer !== peer) return;
      if (e.type === 'unavailable-id') { peer.destroy(); this.join(slot); }
      else if (!this.conn) { peer.destroy(); this.retry(() => this.host(slot), 1500); }
    });
  }

  join(slot, tries = 0) {
    if (this.dead) return;
    const peer = this.peer = new Peer(undefined, peerOptions());
    let done = false;
    const next = (failed) => {
      if (done || this.dead) return; done = true; clearTimeout(this.timer); try { peer.destroy(); } catch (e) { /* ignore */ }
      if (failed === true && tries < 2) { if (this.on.status) this.on.status('retry'); this.retry(() => this.join(slot, tries + 1), 300); return; }
      this.retry(() => this.host(slot + 1), slot + 1 >= SLOTS ? 1200 : 50);
    };
    log('join', slot);
    peer.on('open', (id) => {
      log('my id', id, '-> connecting');
      const c = peer.connect(PREFIX + slot, { reliable: false, serialization: 'raw' });
      if (DEBUG) watch(c, 'guest');
      this.timer = setTimeout(() => { log('join timeout'); next(true); }, 10000);
      c.on('open', () => { log('channel open'); if (done) return; clearTimeout(this.timer); this.attach(c, 'guest', next); });
      c.on('error', (e) => { log('conn err', e && e.type); next(true); });
    });
    peer.on('error', (e) => { log('join err', e.type); if (this.peer === peer && !this.conn) next(); });
  }

  retry(fn, ms) { clearTimeout(this.timer); this.timer = setTimeout(fn, ms); }

  attach(c, role, onBusy) {
    this.conn = c; this.role = role;
    let ready = c.open;
    let went = false;
    const go = () => { if (went) return; went = true; log('matched as', role); if (this.dead) return; this.on.matched(role); };
    c.on('data', (d) => {
      let m; try { m = typeof d === 'string' ? JSON.parse(d) : JSON.parse(new TextDecoder().decode(d)); } catch (e) { return; }
      if (m[0] === 'busy') { this.conn = null; try { c.close(); } catch (e) { /* ignore */ } if (onBusy) onBusy(); return; }
      if (m[0] === 'p') { this.send(['q', m[1]]); return; }
      if (m[0] === 'q') { this.heard = performance.now(); const r = performance.now() - m[1]; this.rtt = this.rtt ? this.rtt * 0.8 + r * 0.2 : r; return; }
      this.on.data(m);
    });
    c.on('close', () => { if (this.conn === c) { this.conn = null; if (!this.dead) this.on.closed(); } });
    c.on('error', () => { if (this.conn === c) { this.conn = null; if (!this.dead) this.on.closed(); } });
    if (ready) go(); else c.on('open', go);
    this.pinger = setInterval(() => this.send(['p', performance.now()]), 1000);
  }

  send(m) { const c = this.conn; if (c && c.open) { try { c.send(JSON.stringify(m)); } catch (e) { /* dropped */ } } }

  close() {
    this.dead = true; clearTimeout(this.timer); clearInterval(this.pinger);
    try { if (this.conn) this.conn.close(); } catch (e) { /* ignore */ }
    try { if (this.peer) this.peer.destroy(); } catch (e) { /* ignore */ }
    this.conn = null; this.peer = null;
  }
}
