// Two people in one match: finding each other, the room, and what is sent. The link itself is in src/online (js/online.js):
// it starts over a public message server, moves to a direct line when there is one, and falls back again when that breaks.
import { Link, seek } from './online.js?v=37';

export const newCode = () => String(1000 + ((crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) * 9000 | 0));

export class Net {
  // on: matched(role 'host' | 'guest') · data(message) · fast(inputs) · closed() · status('open' | 'retry' | 'none' | 'full' | 'fail', code)
  constructor(on) { this.on = on; this.role = ''; this.link = null; this.find = null; this.dead = false; this.met = false; this.ranked = false; }
  get rtt() { return this.link ? this.link.rtt : 0; }
  get live() { return !!(this.link && this.link.live); }
  quickMatch() { this.find = seek((code, host) => { this.find = null; if (!this.dead) this.open(code, host, true); }, () => { this.on.status('retry'); setTimeout(() => { if (!this.dead) this.quickMatch(); }, 1500); }); }
  openRoom(code) { this.open(code, true, false); }
  joinRoom(code) { this.open(code, false, false); }
  open(code, host, again) {
    const l = this.link = new Link({
      state: (s) => {
        if (this.dead || this.link !== l) return;
        if (s === 'on') { this.met = true; this.role = host ? 'host' : 'guest'; this.on.matched(this.role); }
        else if (s === 'bye') { if (this.met) this.on.closed(); }
        else if (s === 'open') { if (!again) this.on.status('open', code); }
        else if (again) { this.on.status('retry'); this.link = null; this.quickMatch(); }      // the one we had found is gone: look on
        else this.on.status(s);
      },
      msg: (m) => { if (!this.dead) this.on.data(m); }, fast: (m) => { if (!this.dead) this.on.fast(m); },
    });
    if (host) { l.host(code); if (again) setTimeout(() => { if (!this.dead && this.link === l && !this.met) { l.close(); this.link = null; this.on.status('retry'); this.quickMatch(); } }, 11000); } else l.join(code);
  }
  send(m) { if (this.link) this.link.send(m); }
  close() { this.dead = true; if (this.find) this.find.stop(); if (this.link) this.link.close(); }
}
