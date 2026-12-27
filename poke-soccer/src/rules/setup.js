// 경기와 선수 만들기, 킥오프 자리
import { blank } from './tally.js';
import { slotsOf } from '../data/tactics.js';
import { K, L, MATCH_SECONDS, OK, OUT, Wd, dir, hyp } from './core.js';
import { nearestOutfield } from './possession.js';
import { build } from './physique.js';

export function mkPlayer(id, team, i, slot, mon) {
  return {
    id,
    team,
    i,
    pos: slot.p,
    nat: slot.p, // 처음 맡은 자리: 포메이션을 바꿀 때 가장 가까운 자리를 찾는 기준
    role: slot.r,
    hu: slot.u,
    hv: slot.v,
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    fx: dir(team),
    fz: 0,
    mid: mon.id,
    types: mon.t,
    sks: (mon.sks || []).map((k) => ({ c: k.c, m: k.m, t: k.t, e: -999 })),
    qsT: 0,
    qsC: 0,
    teC: 0,
    raF: false,
    lg: null,
    rl: null,
    acT: 0,
    upT: 0,
    ...build(mon),
    shd: false,
    st: OK,
    stT: 0,
    cdT: 0,
    cdS: 0,
    skT: 0,
    sk: null, // 하고 있는 개인기
    skC: 0, // 방금 개인기를 썼다
    foolT: 0, // 개인기에 속아 못 움직이는 시간
    fkT: 0,
    imT: 0,
    kT: 0,
    tkQ: 0,
    goT: 0,
    ovT: 0,
    dkT: 0,
    rz: null,
    sv: null,
    bigT: 0,
    ctT: 0,
    wk: null,
    slHit: false,
    bhx: dir(team),
    bhz: 0,
    yc: 0,
    red: false,
    tx: 0,
    tz: 0,
    run: false,
    sprint: false,
    ph: id * 1.7,
    dph: 0,
    want: null, // 드리블하며 가려는 방향
    tc: null, // 드리블에서 마지막으로 공을 찬 순간
  };
}

const blankInput = () => ({
  mx: 0,
  mz: 0,
  spr: false,
  prs: false,
  gk: false,
  chg: false,
  sh: false,
  shd: false,
  fo: 0,
  acts: [],
}); // chg: a kick button is being held down, sh: it is the shot

// teams: [{ f: '4-4-2', press: 0~2, line: 0~2, mons: [{id,t,s,cm,kg} x11] }, ...]
export function createMatch(teams, seed = 1) {
  const S = {
    tick: 0,
    time: MATCH_SECONDS,
    phase: 'kickoff',
    phaseT: 3,
    count: true,
    half: 1,
    score: [0, 0],
    rng: seed | 0,
    ball: {
      x: L / 2,
      y: 0,
      z: Wd / 2,
      vx: 0,
      vy: 0,
      vz: 0,
      owner: -1,
      lastTeam: 0,
      lastKicker: -1,
      kickT: 0,
      fl: null,
      off: null,
      slide: 0, // 땅볼이 구르기 시작하는 빠르기 (0: 아직 모름)
      mt: null, // 누가 언제 어느 부위로 뜬 공에 닿을지 (meet.js)
      free: 0,
      tkr: -1,
      nd: false,
    },
    players: [],
    ctrl: [0, 11],
    inp: [blankInput(), blankInput()],
    buf: [null, null],
    ev: [],
    restart: null,
    kick: 0,
    set: null,
    skip: [false, false],
    shT: [0, 0],
    eat: [0, 0],
    adv: null,
    ck: null,
    ko: false,
    man: [false, false],
    tally: Array.from({ length: 22 }, blank),
    gone: [],
    shots: [],
    feed: null,
    party: null,
    tac: teams.map((q) => ({ f: q.f, press: q.press ?? 1, line: q.line ?? 1 })),
    since: [0, 0], // 공을 뺏긴 뒤 지난 시간
    so: null,
    win: -1,
    lost: 0,
    addT: 0,
    subs: [
      { n: 0, w: 0 },
      { n: 0, w: 0 },
    ],
    subQ: [],
    runC: [60, 60],
    side: 0, // 1: ends have been changed. The match itself always runs with team 0 toward +x; whoever draws it turns the picture round
    stats: {
      shots: [0, 0],
      onT: [0, 0],
      pass: [0, 0],
      passOk: [0, 0],
      tk: [0, 0],
      tkWon: [0, 0],
      cross: [0, 0],
      crossOk: [0, 0],
      blocks: [0, 0],
      saves: [0, 0],
      ints: [0, 0],
      poss: [0, 0],
      foul: [0, 0],
      yel: [0, 0],
      red: [0, 0],
      offs: [0, 0],
      pk: [0, 0],
      fk: [0, 0],
      adv: 0,
      back: 0,
      sk: [0, 0],
      how: {},
      how2: {},
    },
  };
  for (let t = 0; t < 2; t++) {
    const slots = slotsOf(teams[t].f);
    for (let i = 0; i < 11; i++) S.players.push(mkPlayer(t * 11 + i, t, i, slots[i], teams[t].mons[i]));
  }
  placeKickoff(S, 0);
  return S;
}

function homeXZ(p, half) {
  const u = half ? Math.min(p.hu, 0.47) : p.hu;
  return p.team === 0 ? [u * L, p.hv * Wd] : [L - u * L, Wd - p.hv * Wd];
}

export function placeKickoff(S, team) {
  const b = S.ball;
  b.off = null;
  b.free = 0;
  S.set = S.adv = S.ck = null;
  for (const p of S.players) {
    if (p.st === OUT) continue;
    const [x, z] = homeXZ(p, true);
    p.x = x;
    p.z = z;
    p.vx = p.vz = 0;
    p.fx = dir(p.team);
    p.fz = 0;
    p.st = OK;
    p.stT = 0;
    p.sk = null;
    p.cdT =
      p.cdS =
      p.skC =
      p.foolT =
      p.skT =
      p.fkT =
      p.imT =
      p.kT =
      p.tkQ =
      p.goT =
      p.ovT =
      p.dkT =
      p.bigT =
      p.trT =
      p.goB =
      p.upT =
        0;
    p.lg = p.tc = null;
    p.wk = null;
    p.sprint = false;
    p.bhx = p.fx;
    p.bhz = 0;
    // keep the defending side out of the centre circle
    if (p.team !== team) {
      const d = hyp(p.x - L / 2, p.z - Wd / 2);
      if (d < 10 * K) {
        p.x = L / 2 - dir(p.team) * (10 * K + 0.5);
      }
    }
  }
  // two most advanced players of the kicking team take the kick-off
  const mine = S.players.filter((p) => p.team === team && p.role !== 'GK' && p.st !== OUT).sort((a, c) => c.hu - a.hu);
  const k = mine[0],
    k2 = mine[1];
  k.x = L / 2 - dir(team) * 0.5;
  k.z = Wd / 2;
  k2.x = L / 2 - dir(team) * 1.5;
  k2.z = Wd / 2 + 7;
  b.x = L / 2;
  b.y = 0;
  b.z = Wd / 2;
  b.vx = b.vy = b.vz = 0;
  b.fl = null;
  b.owner = k.id;
  b.lastTeam = team;
  b.lastKicker = -1;
  b.kickT = 0;
  S.ctrl[team] = k.id;
  S.ctrl[1 - team] = nearestOutfield(S, 1 - team, b.x, b.z, -1);
  S.kick = team;
  S.buf[0] = S.buf[1] = null;
}
