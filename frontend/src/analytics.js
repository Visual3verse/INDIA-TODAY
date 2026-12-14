// Competitive analysis worked out in the browser from raw per-platform values.
// No sums: every figure is one channel's own value on one platform, or a ratio of two of its own values.

export const PLATS = ['Facebook', 'Instagram', 'Twitter', 'YouTube'];
export const KPIS = ['followers', 'engagement', 'views', 'posts', 'eng_per_post', 'eng_rate', 'views_per_post'];
export const CORE = ['followers', 'engagement', 'views'];

export function median(xs) {
  const a = xs.filter(v => v !== null && v !== undefined).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

const pctDiff = (a, b) => (a === null || a === undefined || !b ? null : Math.round((a - b) / b * 1000) / 10);

/** Competition ranking, highest first: 1, 2, 2, 4 … */
export function ranks(names, get) {
  const have = names.map(n => [n, get(n)]).filter(([, v]) => v !== null && v !== undefined).sort((a, b) => b[1] - a[1]);
  const out = {};
  let last = null, r = 0;
  have.forEach(([n, v], i) => { if (v !== last) { r = i + 1; last = v; } out[n] = r; });
  return { map: out, of: have.length };
}

/**
 * model: the /api/analysis/matrix answer. on: names of competitors switched on.
 * Returns per platform / per measure cells for our channel, plus findings.
 */
export function analyse(model, on) {
  const P = model.primary;
  const names = model.channels.filter(n => n === P || on.has(n));
  const rivals = names.filter(n => n !== P);
  const cur = (n, p, k) => model.cur[n]?.[p]?.[k] ?? null;
  const prev = (n, p, k) => model.prev[n]?.[p]?.[k] ?? null;
  const hasPrev = !!model.prev_month;

  const cells = {};
  PLATS.forEach(p => {
    cells[p] = {};
    KPIS.forEach(k => {
      const r = ranks(names, n => cur(n, p, k));
      const pr = hasPrev ? ranks(names, n => prev(n, p, k)) : { map: {}, of: 0 };
      const board = names.map(n => ({
        name: n, primary: n === P, value: cur(n, p, k), prev: prev(n, p, k),
        change: pctDiff(cur(n, p, k), prev(n, p, k)), rank: r.map[n] ?? null, prevRank: pr.map[n] ?? null,
      })).sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));
      const ranked = board.filter(b => b.rank);
      const leader = ranked[0] || null;
      const us = board.find(b => b.primary) || {};
      const nextBest = ranked.find(b => !b.primary) || null;            // best competitor
      const compVals = board.filter(b => !b.primary).map(b => b.value);
      const compMed = median(compVals);
      const compChangeMed = median(board.filter(b => !b.primary).map(b => b.change));
      cells[p][k] = {
        platform: p, kpi: k, board, of: r.of,
        value: us.value ?? null, prev: us.prev ?? null, change: us.change ?? null,
        rank: us.rank ?? null, prevRank: us.prevRank ?? null,
        leader: leader?.name ?? null, leaderValue: leader?.value ?? null,
        best: nextBest?.name ?? null, bestValue: nextBest?.value ?? null,
        // we lead: our margin over the best competitor; we trail: how much more the leader has
        leadPct: us.rank === 1 ? pctDiff(us.value, nextBest?.value) : null,
        gapPct: us.rank && us.rank > 1 ? pctDiff(leader?.value, us.value) : null,
        median: compMed, vsMedian: pctDiff(us.value, compMed), marketChange: compChangeMed,
      };
    });
  });

  // ---- head-line counts (counts of positions, not sums of data)
  const all = PLATS.flatMap(p => KPIS.map(k => cells[p][k])).filter(c => c.rank);
  const core = PLATS.flatMap(p => CORE.map(k => cells[p][k])).filter(c => c.rank);
  const wins = core.filter(c => c.rank === 1);
  const top3 = core.filter(c => c.rank <= 3);

  // best / weakest platform by how many core measures we are top-3 in
  const platScore = PLATS.map(p => ({ p, top: CORE.filter(k => cells[p][k].rank && cells[p][k].rank <= 3).length,
    best: Math.min(...CORE.map(k => cells[p][k].rank || 99)) }));
  const bestPlat = [...platScore].sort((a, b) => b.top - a.top || a.best - b.best)[0]?.p;
  const weakPlat = [...platScore].sort((a, b) => a.top - b.top || b.best - a.best)[0]?.p;

  // strongest rival: beats us in the most core measures
  const beat = {};
  rivals.forEach(n => { beat[n] = 0; });
  PLATS.forEach(p => CORE.forEach(k => {
    const c = cells[p][k]; const us = c.value;
    if (us === null) return;
    c.board.forEach(b => { if (!b.primary && b.value !== null && b.value > us) beat[b.name]++; });
  }));
  const rival = rivals.sort((a, b) => beat[b] - beat[a])[0] || null;

  // ---- findings for leadership
  const win = [], act = [], watch = [];
  const half = c => Math.ceil(c.of / 2);
  PLATS.forEach(p => {
    const f = cells[p].followers, e = cells[p].engagement, v = cells[p].views, po = cells[p].posts,
      epp = cells[p].eng_per_post, er = cells[p].eng_rate;
    CORE.forEach(k => {
      const c = cells[p][k];
      if (c.rank === 1 && c.leadPct !== null) win.push({ t: 'lead', p, k, pct: c.leadPct, name: c.best, w: c.leadPct });
      if (c.rank && c.rank > 3 && c.gapPct !== null) act.push({ t: 'gap', p, k, rank: c.rank, of: c.of, name: c.leader, x: c.leaderValue / c.value, w: c.gapPct });
      if (c.rank === 1 && c.leadPct !== null && c.leadPct < 15) watch.push({ t: 'thin', p, k, pct: c.leadPct, name: c.best, w: 50 - c.leadPct });
      if (c.rank === 2 && c.gapPct !== null && c.gapPct < 20) win.push({ t: 'reach', p, k, pct: c.gapPct, name: c.leader, w: 20 - c.gapPct });
    });
    if (f.rank && er.rank && f.rank <= 3 && er.rank > half(er)) act.push({ t: 'unengaged', p, r1: f.rank, r2: er.rank, of: er.of, w: 60 });
    if (po.rank && epp.rank && po.rank <= 3 && epp.rank > half(epp)) act.push({ t: 'volume', p, r1: po.rank, r2: epp.rank, of: epp.of, w: 55 });
    if (po.rank && epp.rank && epp.rank <= 3 && po.rank > half(po)) win.push({ t: 'underpost', p, r1: epp.rank, r2: po.rank, of: po.of, w: 40 });
    if (f.rank && v.rank && v.rank - f.rank >= 3) act.push({ t: 'video', p, r1: f.rank, r2: v.rank, of: v.of, w: 45 });
    if (er.rank === 1) win.push({ t: 'loyal', p, w: 35 });
    if (hasPrev) {
      [['followers', f], ['engagement', e]].forEach(([k, c]) => {
        if (c.change !== null && c.marketChange !== null && c.change < c.marketChange - 2)
          watch.push({ t: 'slower', p, k, us: c.change, mkt: c.marketChange, w: c.marketChange - c.change });
        if (c.change !== null && c.marketChange !== null && c.change > c.marketChange + 2)
          win.push({ t: 'faster', p, k, us: c.change, mkt: c.marketChange, w: c.change - c.marketChange });
        const threat = c.board.filter(b => !b.primary && b.change !== null && c.change !== null && b.change > c.change + 5
          && b.value !== null && c.value && b.value >= c.value * 0.75).sort((a, b) => b.change - a.change)[0];
        if (threat) watch.push({ t: 'threat', p, k, name: threat.name, them: threat.change, us: c.change, w: threat.change - c.change });
      });
    }
  });
  const top = (xs, n) => [...xs].sort((a, b) => b.w - a.w).slice(0, n);

  return {
    names, rivals, cells, all, wins, top3, coreCount: core.length, bestPlat, weakPlat, rival, beat,
    win: top(win, 5), act: top(act, 5), watch: top(watch, 5),
    // every finding, for the one-platform pages
    winAll: top(win, 99), actAll: top(act, 99), watchAll: top(watch, 99),
  };
}

/** Head to head: our value vs one rival on each platform measure, as % difference. */
export function headToHead(model, rival, plats = PLATS) {
  const P = model.primary;
  const rows = [];
  const ks = plats.length === 1 ? KPIS : ['followers', 'engagement', 'views', 'posts', 'eng_rate'];
  plats.forEach(p => ks.forEach(k => {
    const a = model.cur[P]?.[p]?.[k], b = model.cur[rival]?.[p]?.[k];
    if (a === null || a === undefined || b === null || b === undefined || !a || !b) return;
    const d = a >= b ? (a / b - 1) * 100 : -(b / a - 1) * 100;      // symmetric: +100 = we have 2x, -100 = they have 2x
    rows.push({ p, k, us: a, them: b, diff: Math.round(d), shown: Math.max(-300, Math.min(300, Math.round(d))) });
  }));
  return rows;
}
