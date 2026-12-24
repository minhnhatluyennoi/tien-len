/* Card = 0..51. rank = c>>2 (0 is "3", 11 is "A", 12 is "2"). suit = c&3 (spade, club, diamond, heart). */
const R = c => c >> 2, S = c => c & 3, BLACK2 = [48, 49];
const asc = (a, b) => a - b;

/* ---------- combinations ---------- */
function classify(cs) {
  const c = [...cs].sort(asc), n = c.length, top = c[n - 1];
  if (!n) return null;
  if (c.every(x => R(x) === R(c[0]))) return n > 4 ? null : { t: ['', 'single', 'pair', 'triple', 'quad'][n], n, top, cards: c };
  if (R(top) === 12 || n < 3) return null;
  if (c.every((x, i) => !i || R(x) === R(c[i - 1]) + 1)) return { t: 'run', n, top, cards: c };
  if (n >= 6 && n % 2 === 0 && c.every((x, i) => R(x) === R(c[0]) + (i >> 1))) return { t: 'pairs', n, top, cards: c };
  return null;
}
const isBomb = m => m.t === 'quad' || m.t === 'pairs';
const isTwos = m => R(m.top) === 12;
function beats(a, b) {
  if (a.t === b.t && a.n === b.n) return a.top > b.top;
  if (a.t === 'pairs') {
    if (a.n === 6) return b.t === 'single' && isTwos(b);
    return (isTwos(b) && b.n <= 2) || b.t === 'quad' || (b.t === 'pairs' && b.n < a.n);
  }
  if (a.t === 'quad') return (isTwos(b) && b.n <= 2) || (b.t === 'pairs' && b.n === 6);
  return false;
}
/* Every useful play from a hand. With a table, only plays that beat it. */
function moves(hand, table, must) {
  const by = Array.from({ length: 13 }, () => []), out = [];
  for (const c of [...hand].sort(asc)) by[R(c)].push(c);
  const add = (t, cards) => {
    const m = { t, n: cards.length, top: cards[cards.length - 1], cards };
    if ((!table || beats(m, table)) && (!must || cards.includes(0))) out.push(m);
  };
  const want = t => !table || table.t === t, twos = table && isTwos(table), T = table ? table.t : '';
  for (let r = 0; r < 13; r++) {
    const b = by[r], k = b.length;
    if (!k) continue;
    if (want('single')) for (const c of b) add('single', [c]);
    if (want('pair')) for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) add('pair', [b[i], b[j]]);
    if (k > 2 && want('triple')) for (let x = k - 1; x >= 0; x--) if (k === 4 || x === 0) add('triple', k === 4 ? b.filter((_, i) => i !== x) : b);
    if (k === 4 && (!table || twos || T === 'quad' || T === 'pairs')) add('quad', b);
  }
  if (want('run')) for (let a = 0; a < 10; a++) {
    const low = [];
    for (let r = a; r < 12 && by[r].length; r++) {
      if (low.length > 1 && (!table || table.n === low.length + 1)) for (const c of by[r]) add('run', [...low, c]);
      low.push(by[r][0]);
    }
  }
  if (!table || twos || T === 'quad' || T === 'pairs') for (let a = 0; a < 10; a++) {
    const low = [];
    for (let r = a; r < 12 && by[r].length > 1; r++) {
      if (low.length > 3) for (let i = 1; i < by[r].length; i++) add('pairs', [...low, by[r][0], by[r][i]]);
      low.push(by[r][0], by[r][1]);
    }
  }
  return out;
}
/* Four consecutive pairs may cut in even after passing. */
const cutIn = (hand, table) => hand.length > 7 && (isTwos(table) || isBomb(table)) && moves(hand, table).some(m => m.t === 'pairs' && m.n >= 8);

/* ---------- game state (plain JSON) ---------- */
function shuffled(a, rnd = Math.random) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function instant(h) {
  const n = Array(13).fill(0); h.forEach(c => n[R(c)]++);
  if (n[12] === 4) return 'Tứ quý heo';
  if (n.slice(0, 12).every(Boolean)) return 'Sảnh rồng';
  let run = 0; for (let r = 0; r < 12; r++) { run = n[r] > 1 ? run + 1 : 0; if (run === 5) return '5 đôi thông'; }
  if (n.reduce((s, k) => s + (k >> 1), 0) === 6) return '6 đôi';
  return '';
}
function deal(leader, rnd) {
  const d = shuffled([...Array(52).keys()], rnd), hands = [0, 1, 2, 3].map(p => d.slice(p * 13, p * 13 + 13).sort(asc));
  const s = { hands, turn: leader ?? hands.findIndex(h => h.includes(0)), must: leader == null, table: null, passed: [false, false, false, false],
    order: [], cong: [], acted: [false, false, false, false], seen: [], pts: [0, 0, 0, 0], chop: null, over: false, white: '' };
  for (let i = 0; i < 4; i++) {
    const p = (s.turn + i) % 4, w = instant(hands[p]);
    if (w) { s.white = w; s.over = true; s.order = [p, ...[1, 2, 3].map(k => (p + k) % 4)]; s.pts = s.pts.map((_, q) => q === p ? 6 : -2); break; }
  }
  return s;
}
const active = (s, p) => !s.order.includes(p) && !s.cong.includes(p);
const twoValue = cs => cs.reduce((v, c) => v + (R(c) === 12 ? (S(c) > 1 ? 2 : 1) : 0), 0);
const worth = m => m.t === 'quad' ? 3 : m.t === 'pairs' ? (m.n === 6 ? 2 : 4) : twoValue(m.cards);
function settle(s) { if (s.chop) { s.pts[s.chop.from] -= s.chop.amt; s.pts[s.chop.to] += s.chop.amt; s.chop = null; } }
function finish(s) {
  settle(s);
  for (let p = 0; p < 4; p++) if (active(s, p)) s.order.push(p);
  s.order.push(...s.cong);
  s.order.forEach((p, i) => { s.pts[p] += [2, 1, -1, -2][i]; });
  for (const p of s.cong) { s.pts[p] -= 2; s.pts[s.order[0]] += 2; }
  const last = s.order[3], v = twoValue(s.hands[last]);
  s.pts[last] -= v; s.pts[s.order[2]] += v;
  s.over = true;
}
function act(s, m) {
  const p = s.turn, ev = { p, m };
  if (m) {
    if (s.table && isBomb(m) && (isTwos(s.table) || isBomb(s.table))) {
      s.chop = { amt: (s.chop ? s.chop.amt : 0) + worth(s.table), from: s.table.by, to: p };
      ev.chop = { ...s.chop };
    }
    s.hands[p] = s.hands[p].filter(c => !m.cards.includes(c));
    s.seen.push(...m.cards); s.acted[p] = true; s.must = false; s.table = { ...m, by: p };
    if (!s.hands[p].length) {
      s.order.push(p); ev.out = s.order.length;
      if (s.order.length === 1) { s.cong = [0, 1, 2, 3].filter(q => q !== p && !s.acted[q]); ev.cong = s.cong; }
    }
  } else s.passed[p] = true;
  if ([0, 1, 2, 3].filter(q => active(s, q)).length < 2) { finish(s); return ev; }
  const owner = s.table.by;
  for (let i = 1; i < 4; i++) {
    const q = (p + i) % 4;
    if (q === owner) break;
    if (active(s, q) && (!s.passed[q] || cutIn(s.hands[q], s.table))) { s.turn = q; return ev; }
  }
  settle(s); s.table = null; s.passed = [false, false, false, false]; ev.clear = true;
  s.turn = owner; while (!active(s, s.turn)) s.turn = (s.turn + 1) % 4;
  return ev;
}

/* ---------- bots ---------- */
/* How far a hand is from empty: best split into groups, where weak groups cost most. */
const memo = new Map();
function split(n, from) {
  let r = from; while (r < 12 && !n[r]) r++;
  if (r === 12) return 0;
  let key = 0; for (let i = r; i < 12; i++) key = key * 5 + n[i];
  key = key * 12 + r;
  const hit = memo.get(key); if (hit !== undefined) return hit;
  const k = n[r]; let best = 99;
  const tryIt = (cost, take, len) => {
    for (let i = r; i < r + len; i++) n[i] -= take;
    const v = cost + split(n, r); if (v < best) best = v;
    for (let i = r; i < r + len; i++) n[i] += take;
  };
  tryIt(1.05 - .045 * r, 1, 1);
  if (k > 1) tryIt(1 - .04 * r, 2, 1);
  if (k > 2) tryIt(.75 - .03 * r, 3, 1);
  if (k > 3) tryIt(-.6, 4, 1);
  for (let L = 1; r + L <= 12 && n[r + L - 1] > 0; L++) if (L > 2) tryIt(.8 - .02 * (r + L) - .02 * L, 1, L);
  for (let L = 1; r + L <= 12 && n[r + L - 1] > 1; L++) if (L > 2) tryIt(L === 3 ? -.3 : -.9, 2, L);
  if (memo.size > 400000) memo.clear();
  memo.set(key, best); return best;
}
function cost(h) {
  const n = Array(12).fill(0); let v = 0;
  for (const c of h) if (c > 47) v -= S(c) > 1 ? .35 : .1; else n[c >> 2]++;
  return v + split(n, 0);
}
const without = (h, m) => h.filter(c => !m.cards.includes(c));
const least = (s, p) => Math.min(...[0, 1, 2, 3].filter(q => q !== p && active(s, q)).map(q => s.hands[q].length));

/* Level 3: plans the whole hand, saves twos and bombs. */
function planner(s, p, ms) {
  const h = s.hands[p], base = cost(h), near = least(s, p), lead = !s.table;
  let best = null, bs = lead ? -99 : (near < 4 || h.length < 5 ? -.6 : 0);
  for (const m of ms) {
    if (m.n === h.length) return m;
    const d = base - cost(without(h, m));
    let v = lead ? d + .12 * m.n - .03 * R(m.top) : d;
    if (near === 1 && m.t === 'single') v += lead ? -2 + .05 * m.top : .03 * m.top;
    v -= .0004 * m.top;
    if (v > bs) { bs = v; best = m; }
  }
  return best;
}
/* Level 4: also counts cards, so it knows which plays nobody can beat. */
function counter(s, p, ms) {
  const h = s.hands[p], gone = new Set([...s.seen, ...h]), rest = [];
  for (let c = 0; c < 52; c++) if (!gone.has(c)) rest.push(c);
  const others = [0, 1, 2, 3].filter(q => q !== p && active(s, q)), big = Math.max(...others.map(q => s.hands[q].length));
  const boss = m => !moves(rest, m).some(x => x.n <= big);
  for (const m of ms) if (m.n === h.length) return m;
  if (h.length < 9) {
    for (const m of ms) if (classify(without(h, m)) && boss(m)) return m;
    for (const m of ms) { const l = without(h, m); if (l.length < 7 && boss(m) && moves(l, null).some(x => boss(x) && x.n < l.length && classify(without(l, x)))) return m; }
  }
  return planner(s, p, ms);
}
/* Level 5: imagines the hidden hands many times and plays each option out. It never sees real hands. */
function thinker(s, p, ms) {
  const h = s.hands[p], base = cost(h);
  let c = ms.map(m => ({ m, v: base - cost(without(h, m)) + .1 * m.n - .02 * R(m.top), sum: 0, k: 0 })).sort((a, b) => b.v - a.v).slice(0, 10);
  const pick = counter(s, p, ms);
  if (pick && !c.some(x => x.m === pick)) c.push({ m: pick, sum: 0, k: 0 });
  if (s.table) c.push({ m: null, sum: 0, k: 0 });
  const fav = c.find(x => x.m === pick) || c[0]; fav.sum = .15;
  const gone = new Set([...s.seen, ...h]), rest = [];
  for (let x = 0; x < 52; x++) if (!gone.has(x)) rest.push(x);
  let rounds = 0;
  const round = () => {
    shuffled(rest); let at = 0;
    const hands = s.hands.map((g, q) => q === p ? h : rest.slice(at, at += g.length));
    for (const x of c) {
      const t = { ...s, hands: [...hands], passed: [...s.passed], order: [...s.order], cong: [...s.cong], acted: [...s.acted], seen: [], pts: [0, 0, 0, 0], chop: s.chop && { ...s.chop } };
      act(t, x.m);
      for (let i = 0; !t.over && i < 200; i++) { const o = moves(t.hands[t.turn], t.table, t.must); act(t, o.length ? planner(t, t.turn, o) : null); }
      x.sum += t.pts[p]; x.k++;
    }
    if (++rounds === 24 && c.length > 5) c = c.sort((a, b) => b.sum / b.k - a.sum / a.k).slice(0, 5);
  };
  return { single: c.length === 1, step(ms) { const e = performance.now() + ms; do round(); while (performance.now() < e); return rounds; },
    run(n) { while (rounds < n) round(); }, best: () => c.reduce((a, b) => b.sum / b.k > a.sum / a.k ? b : a).m };
}
function quick(s, p, level) {
  const ms = moves(s.hands[p], s.table, s.must);
  if (!ms.length) return null;
  if (level === 1) return s.table && Math.random() < .4 ? null : ms[Math.floor(Math.random() * ms.length)];
  if (level === 2) {
    if (s.table) return ms.reduce((a, b) => b.top < a.top ? b : a);
    const lo = Math.min(...ms.map(m => m.cards[0])), o = ms.filter(m => m.cards[0] === lo);
    return o[Math.floor(Math.random() * o.length)];
  }
  return level === 3 ? planner(s, p, ms) : counter(s, p, ms);
}

export { R, S, classify, isTwos, isBomb, beats, moves, deal, act, active, twoValue, cost, without, planner, thinker, quick };
