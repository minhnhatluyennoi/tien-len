/* Online rooms. The server holds every hand, checks every play and runs the bots.
   Players poll with POST /api/room; nothing runs while nobody is looking. */
import { getStore } from '@netlify/blobs';
import { randomInt, randomUUID } from 'node:crypto';
import { classify, beats, moves, deal, act, planner, thinker, quick } from '../../public/engine.js';

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', TURN = 45000, BOT = 900;
const store = () => getStore({ name: 'rooms', consistency: 'strong' });
const pickLetter = () => LETTERS[randomInt(LETTERS.length)];
const dayLetter = ago => LETTERS[(Math.floor(Date.now() / 864e5) - ago) % LETTERS.length];
const cleanName = n => String(n ?? '').replace(/[<>&"'`\u0000-\u001f]/g, '').trim().slice(0, 12) || 'Khách';
const seatFor = name => ({ name: cleanName(name), token: randomUUID(), miss: 0, away: false });
class Oops extends Error { constructor(status, code) { super(code); this.status = status; } }

const human = (r, p) => r.seats[p] && !r.seats[p].away;
const schedule = (r, now, extra = 0) => { r.nextAt = now + (human(r, r.s.turn) ? TURN : BOT) + extra; };

function play(r, m, now) {
  const p = r.s.turn, ev = act(r.s, m);
  r.log = [...r.log, { q: ++r.seq, p, m: m && m.cards, chop: ev.chop, cong: ev.cong?.length ? ev.cong : undefined }].slice(-8);
  if (m) r.last = { p, cards: m.cards };
  if (r.s.over) close(r); else schedule(r, now, ev.clear ? 600 : 0);
}
function close(r) { r.phase = 'over'; r.total = r.total.map((t, p) => t + r.s.pts[p]); }
function begin(r, now) {
  r.s = deal(r.s ? r.s.order[0] : null); r.phase = 'play'; r.last = null; r.round++; r.log = [];
  if (r.s.over) close(r); else schedule(r, now, 800);
}
function botMove(s, level) {
  const ms = moves(s.hands[s.turn], s.table, s.must);
  if (!ms.length) return null;
  if (level < 4) return quick(s, s.turn, level);
  const t = thinker(s, s.turn, ms); if (t.single) return ms[0];
  const goal = level === 4 ? 12 : 150, end = Date.now() + 500;
  while (t.step(10) < goal && Date.now() < end);
  return t.best();
}
/* Moves the game on if a bot is due or a player ran out of time. */
function tick(r, now) {
  if (r.phase !== 'play' || now < r.nextAt) return false;
  const p = r.s.turn, seat = r.seats[p];
  if (seat && !seat.away) {
    if (++seat.miss > 1) seat.away = true;
    play(r, r.s.table ? null : planner(r.s, p, moves(r.s.hands[p], null, r.s.must)), now);
  } else play(r, botMove(r.s, r.level), now);
  return true;
}
/* What one player may see, turned so that they sit at seat 0. */
function view(r, me, now) {
  const to = p => (p - me + 4) % 4, turned = a => a.map((_, i) => a[(i + me) % 4]), s = r.s;
  return {
    code: r.code, v: r.v, phase: r.phase, level: r.level, round: r.round, me, total: turned(r.total),
    seats: turned(r.seats).map(x => x && { name: x.name, away: x.away }),
    left: r.phase === 'play' && human(r, s.turn) ? Math.max(0, r.nextAt - now) : 0,
    last: r.last && { p: to(r.last.p), cards: r.last.cards },
    log: r.log.map(e => ({ q: e.q, p: to(e.p), chop: e.chop && { amt: e.chop.amt, from: to(e.chop.from), to: to(e.chop.to) }, cong: e.cong?.map(to) })),
    s: s && {
      hands: turned(s.hands).map((h, i) => i && !s.over ? h.map(() => -1) : h), turn: to(s.turn), must: s.must,
      table: s.table && { ...s.table, by: to(s.table.by) }, passed: turned(s.passed), order: s.order.map(to), cong: s.cong.map(to),
      acted: turned(s.acted), pts: turned(s.pts), seen: s.seen, over: s.over, white: s.white, chop: null
    }
  };
}

const actions = {
  state: (r, me) => { const x = r.seats[me]; if (!x.away) return false; x.away = false; x.miss = 0; if (r.phase === 'play' && r.s.turn === me) schedule(r, Date.now()); return true; },
  start: (r, me, b, now) => { if (r.phase === 'play') return false; begin(r, now); return true; },
  level: (r, me, b) => { const l = Math.floor(b.level); if (!(l >= 1 && l <= 5)) throw new Oops(400, 'bad'); r.level = l; return true; },
  play: (r, me, b, now) => {
    const s = r.s; if (r.phase !== 'play' || s.turn !== me) throw new Oops(409, 'turn');
    let m = null;
    if (b.cards) {
      const cs = b.cards; if (!Array.isArray(cs) || new Set(cs).size !== cs.length || !cs.every(c => s.hands[me].includes(c))) throw new Oops(400, 'cards');
      m = classify(cs); if (!m || (s.table && !beats(m, s.table)) || (s.must && !cs.includes(0))) throw new Oops(400, 'cards');
    } else if (!s.table) throw new Oops(400, 'lead');
    Object.assign(r.seats[me], { miss: 0, away: false }); play(r, m, now); return true;
  },
  leave: (r, me, b, now) => { r.seats[me] = null; if (r.phase === 'play' && r.s.turn === me) schedule(r, now); return true; }
};

async function create(b, now) {
  const st = store(), { blobs } = await st.list(), keep = [dayLetter(0), dayLetter(1)];
  const old = blobs.filter(x => !keep.includes(x.key[0]));
  await Promise.all(old.slice(0, 50).map(x => st.delete(x.key)));
  if (blobs.length - old.length > 500) throw new Oops(503, 'busy');
  const seat = seatFor(b.name);
  const r = { v: 1, phase: 'lobby', level: Math.min(5, Math.max(1, Math.floor(b.level) || 3)), seats: [seat, null, null, null], total: [0, 0, 0, 0], round: 0, s: null, last: null, log: [], seq: 0, nextAt: 0 };
  for (let i = 0; i < 5; i++) {
    r.code = dayLetter(0) + pickLetter() + pickLetter() + pickLetter() + pickLetter();
    if ((await st.setJSON(r.code, r, { onlyIfNew: true })).modified) return { token: seat.token, ...view(r, 0, now) };
  }
  throw new Oops(503, 'busy');
}

async function handle(b) {
  if (b.do === 'create') return create(b, Date.now());
  const code = String(b.code ?? '').toUpperCase(); if (!/^[A-Z2-9]{5}$/.test(code)) throw new Oops(404, 'room');
  const st = store();
  for (let i = 0; i < 8; i++) {
    const now = Date.now(), got = await st.getWithMetadata(code, { type: 'json' });
    if (!got) throw new Oops(404, 'room');
    const r = got.data; let me, token, changed;
    if (b.do === 'join') {
      me = r.seats.findIndex(x => !x); if (me < 0) throw new Oops(409, 'full');
      const seat = seatFor(b.name); r.seats[me] = seat; r.total[me] = 0; token = seat.token; changed = true;
      if (r.phase === 'play' && r.s.turn === me) schedule(r, now);
    } else {
      me = typeof b.token === 'string' ? r.seats.findIndex(x => x && x.token === b.token) : -1;
      if (me < 0) throw new Oops(403, 'seat');
      if (!Object.hasOwn(actions, b.do)) throw new Oops(400, 'bad');
      changed = actions[b.do](r, me, b, now);
      if (b.do === 'state') changed = tick(r, now) || changed;
    }
    if (!changed) return b.v === r.v ? { same: true } : view(r, me, now);
    r.v++;
    if ((await st.setJSON(code, r, { onlyIfMatch: got.etag })).modified) return { ...(token && { token }), ...view(r, me, now) };
    await new Promise(ok => setTimeout(ok, 20 + randomInt(80))); // someone else saved first: read again
  }
  throw new Oops(503, 'busy');
}

export default async req => {
  const send = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  if (req.method !== 'POST') return send({ error: 'bad' }, 405);
  try {
    const text = await req.text(); if (text.length > 2000) return send({ error: 'bad' }, 413);
    const b = JSON.parse(text); if (!b || typeof b !== 'object') return send({ error: 'bad' }, 400);
    return send(await handle(b));
  } catch (e) {
    if (e instanceof Oops) return send({ error: e.message }, e.status);
    if (e instanceof SyntaxError) return send({ error: 'bad' }, 400);
    console.error(e); return send({ error: 'server' }, 500);
  }
};
export const config = { path: '/api/room' };
