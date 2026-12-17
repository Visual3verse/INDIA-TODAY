import React, { useMemo, useRef, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useLang } from '../i18n.jsx';
import { tx } from '../components/Bits.jsx';
import { FMT, FMTS, Periods, build, catTotals, dayLabel, num } from './YouTube.jsx';
import { ViewVideos, useDrill } from './YtDrill.jsx';
import { savePng } from '../components/Charts.jsx';
import { DashTypes } from './YtKinds.jsx';
import { TableBtn, downloadCsv, STable } from './YtTable.jsx';
import { DashSwot } from './YtInsights.jsx';

/** ⤓ PNG for the panel (or list) the button sits in. Buttons and switches are left out of the picture. */
function Png({ list }) {
  const save = e => {
    e.stopPropagation();
    const node = list ? e.currentTarget.closest('.lc')?.parentElement : e.currentTarget.closest('.sx-panel, .hx, .fp-head');
    const title = (node?.querySelector('h2, h3')?.textContent || 'chart').trim();
    savePng(node, title);
  };
  return <button className={'png-b no-export' + (list ? ' small' : '')} onClick={save} title="Download as picture (PNG)">⤓ PNG</button>;
}

export const FINE_RANGE = { '0': [0, 0], '0-5s': [1, 5], '5-10s': [6, 10], '10-15s': [11, 15], '15-30s': [16, 30], '30-45s': [31, 45], '45-60s': [46, 60],
  '1-2m': [61, 120], '2-3m': [121, 180], '3-5m': [181, 300], '5-10m': [301, 600], '10-20m': [601, 1200], '20-30m': [1201, 1800], '30-60m': [1801, 3600], '60m+': [3601, null] };
const lenF = b => ({ len_min: FINE_RANGE[b]?.[0], len_max: FINE_RANGE[b]?.[1] ?? undefined });

/* The simple view: Posts, Likes and Comments, for Shorts, Long videos and Live.
   No ranks: every list is sorted from most to least, Aaj Tak in red. */

const full = v => (v === null || v === undefined ? '–' : Math.round(v).toLocaleString('en-US'));
const fName = (f, lang) => (lang === 'hi' ? FMT[f][1] : FMT[f][0]);
/** [key, label, value from {n: posts, l: likes, c: comments}, show as] */
const per = (a, b) => (b ? a / b : null);
const dec = v => (v === null || v === undefined ? '–' : v.toLocaleString('en-US', { maximumFractionDigits: v < 10 ? 1 : 0 }));
/** Days in the selected period (set by the page before it draws), for the per-day numbers. */
let DAYS = 30;
export const setPeriodDays = n => { DAYS = Math.max(1, n || 1); };
/** The numbers, in this order everywhere. withDay adds views per day. */
export const METRICS = (lang, withDay = false) => [
  ['n', tx(lang, 'Posts', 'पोस्ट'), o => (o?.n ? o.n : null), num],
  ['v', tx(lang, 'Views', 'व्यूज़'), o => (o?.n ? o.v : null), num],
  ['l', tx(lang, 'Likes', 'लाइक'), o => (o?.n ? o.l : null), num],
  ['c', tx(lang, 'Comments', 'कमेंट'), o => (o?.n ? o.c : null), num],
  ['a', tx(lang, 'Likes + Comments', 'लाइक + कमेंट'), o => (o?.n ? o.l + o.c : null), num],
  ['vpp', tx(lang, 'Views per post', 'प्रति पोस्ट व्यूज़'), o => (o ? per(o.v, o.n) : null), num],
  ['lpp', tx(lang, 'Likes per post', 'प्रति पोस्ट लाइक'), o => (o ? per(o.l, o.n) : null), dec],
  ['cpp', tx(lang, 'Comments per post', 'प्रति पोस्ट कमेंट'), o => (o ? per(o.c, o.n) : null), dec],
  ...(withDay ? [['vpd', tx(lang, 'Views per day', 'प्रति दिन व्यूज़'), o => (o?.n ? o.v / DAYS : null), num]] : []),
];
const PERK = new Set(['vpp', 'lpp', 'cpp', 'vpd', 'ppd']);
const exact = (k, v) => (k === 'lpp' || k === 'cpp' || k === 'ppd' ? dec(v) : full(v));

/** Big numbers for Aaj Tak in one format. */
function BigNumbers({ M, compact, drill, metrics }) {
  const { lang } = useLang();
  const drillFn = useDrill();
  const o = M.tot[M.P];
  return (
    <>
    <div className={'sx-big' + (compact ? ' compact' : '') + (!compact && !metrics ? ' nine' : '')}>
      {(metrics || METRICS(lang, !compact)).map(([k, label, get, show]) => (
        <div key={k} className={(PERK.has(k) ? 'per' : '') + (drill ? ' clk' : '')} onClick={drill ? () => drillFn({ ...drill, metric: k }) : undefined}
          title={drill ? tx(lang, 'Click to see how this is calculated and the videos behind it', 'यह कैसे निकला और इसके पीछे के वीडियो देखने के लिए क्लिक करें') : undefined}><span>{compact ? label.replace(/ per post/i, ' / post').replace(/^प्रति पोस्ट (.*)$/, '$1 / पोस्ट') : label}</span><b title={exact(k, get(o))}>{compact || PERK.has(k) ? show(get(o)) : full(get(o))}</b></div>
      ))}
    </div>
    {drill && <div className="sx-vv"><ViewVideos f={drill} /></div>}
    </>
  );
}

/** Show Top 5 / 10 / 15 / All and the order, for any list. keep(row) rows always stay visible (Aaj Tak). */
export function useListCtl({ limit0 = 'all', order0 = 'desc', natural = false, tableOf } = {}) {
  const { lang } = useLang();
  const [limit, setLimit] = useState(limit0);
  const [order, setOrder] = useState(order0);
  const orders = [...(natural ? [['natural', tx(lang, 'Length order', 'लंबाई के क्रम')]] : []),
    ['desc', tx(lang, 'Most first', 'ज़्यादा पहले')], ['asc', tx(lang, 'Least first', 'कम पहले')]];
  const ctl = (
    <div className="lc no-export" onClick={e => e.stopPropagation()}>
      <div className="lc-g">{[5, 10, 15, 'all'].map(x => <button key={x} aria-pressed={limit === x} onClick={() => setLimit(x)}>{x === 'all' ? tx(lang, 'All', 'सभी') : tx(lang, `Top ${x}`, `टॉप ${x}`)}</button>)}</div>
      <div className="lc-g">{orders.map(([k, l]) => <button key={k} aria-pressed={order === k} onClick={() => setOrder(k)}>{l}</button>)}</div>
      {tableOf && <ListTable tableOf={tableOf} />}
      <Png list />
    </div>
  );
  /** rows: [{ name, v, ... }] in their natural order */
  const apply = (rows, keep = () => false) => {
    const ranked = [...rows].sort((a, b) => (b.v ?? -Infinity) - (a.v ?? -Infinity));
    const top = limit === 'all' ? ranked : ranked.slice(0, limit);
    const extra = limit === 'all' ? [] : ranked.slice(limit).filter(keep);
    let pick = [...top, ...extra];
    if (order === 'asc') pick = pick.sort((a, b) => (a.v ?? Infinity) - (b.v ?? Infinity));
    else if (order === 'natural') { const pos = new Map(rows.map((r, i) => [r, i])); pick = pick.sort((a, b) => pos.get(a) - pos.get(b)); }
    return { rows: pick, cut: extra.length ? new Set(extra.map(r => r.name)) : new Set(), hidden: ranked.length - top.length };
  };
  return { ctl, apply, limit, order };
}

/** ⊞ Table for a sorted list: channel and exact value, most first. */
function ListTable({ tableOf }) {
  const { lang } = useLang();
  const { title, rows } = tableOf();
  const r = [...rows].filter(x => x.v !== null && x.v !== undefined).sort((a, b) => b.v - a.v).map((x, i) => ({ i: i + 1, name: x.name, v: x.v }));
  return <TableBtn title={title || 'list'} rows={r} highlight={x => x.name === 'Aaj Tak'}
    columns={[{ k: 'i', label: '#' }, { k: 'name', label: tx(lang, 'Channel', 'चैनल'), num: false }, { k: 'v', label: title || tx(lang, 'Value', 'मान') }]} />;
}

/** Every channel, sorted from most to least. */
function SortedBars({ rows, P, color, limit, show = num, onPick, controls = true, title }) {
  const { lang } = useLang();
  const L = useListCtl({ tableOf: () => ({ title, rows }) });
  const valid = [...rows].filter(r => r.v !== null && r.v !== undefined);
  const res = L.apply(valid, r => r.name === P);
  const sorted = valid.sort((a, b) => b.v - a.v);
  const max = Math.max(1, ...sorted.map(r => r.v));
  const shown = res.rows;
  return (
    <>
    {controls && L.ctl}
    <div className="sx-bars">
      {shown.map(r => (
        <div key={r.name} className={'sx-bar' + (r.name === P ? ' us' : '') + (onPick ? ' pick' : '') + (res.cut.has(r.name) ? ' cut' : '')} onClick={onPick ? () => onPick(r.name) : undefined}
          title={onPick ? 'View videos' : undefined}>
          <span className={'sx-rk r' + Math.min(valid.findIndex(x => x.name === r.name) + 1, 4)}>{valid.findIndex(x => x.name === r.name) + 1}</span>
          <span className="sx-bar-n">{r.name}</span>
          <span className="sx-bar-t"><i style={{ width: `${r.v / max * 100}%`, background: r.name === P ? 'var(--red)' : color }} /></span>
          <span className="sx-bar-v" title={show === num ? full(r.v) : show(r.v)}>{show(r.v)}</span>
        </div>
      ))}
    </div>
    {res.hidden > 0 && <div className="lc-more">{tx(lang, `${res.hidden} more hidden`, `${res.hidden} और छिपे`)}{res.cut.size ? tx(lang, ' · Aaj Tak shown below the line', ' · आज तक रेखा के नीचे') : ''}</div>}
    </>
  );
}

/** Every channel in one format: channel names on the left, every number on the right. Click a header to sort. */
export function ChannelTable({ M, title, rowsOf }) {
  const { lang } = useLang();
  const drill = useDrill();
  const f = M.fmt, P = M.P;
  const ms = METRICS(lang, true);
  const [by, setBy] = useState('n');
  const get = (ms.find(m => m[0] === by) || ms[0])[2];
  const data = rowsOf ? rowsOf() : M.names.map(n => ({ name: n, o: M.tot[n] }));
  const order = [...data].sort((a, b) => (get(b.o) ?? -1) - (get(a.o) ?? -1));
  const max = Object.fromEntries(ms.map(([k, , g]) => [k, Math.max(...data.map(r => g(r.o) ?? -Infinity))]));
  const csvRows = order.map(r => Object.fromEntries([['name', r.name], ...ms.map(([k, , g]) => [k, g(r.o)])]));
  const cols = [{ k: 'name', label: tx(lang, 'Channel', 'चैनल'), num: false }, ...ms.map(([k, label]) => ({ k, label }))];
  return (
    <section className="sx-panel">
      <header className="sx-h"><h2>{title || tx(lang, `Every channel · ${fName(f, lang)}`, `हर चैनल · ${fName(f, lang)}`)}</h2>
        <div className="row no-export" style={{ gap: 8 }}>
          <button className="png-b" onClick={() => downloadCsv(title || `every channel ${FMT[f][0]}`, cols, csvRows)}>⤓ CSV</button><Png /></div></header>
      <div className="sx-sub" style={{ marginBottom: 8 }}>{tx(lang, 'Click a column title to sort; the highest number in each column is green; click a channel to see its videos.', 'क्रम के लिए कॉलम शीर्षक पर क्लिक करें; हर कॉलम का सबसे बड़ा आँकड़ा हरा; वीडियो के लिए चैनल पर क्लिक करें।')}</div>
      <div className="table-wrap" style={{ maxHeight: 'none' }}>
        <table className="ct">
          <thead><tr><th className="n">#</th><th>{tx(lang, 'Channel', 'चैनल')}</th>{ms.map(([k, label]) => <th key={k} className={'n sortable' + (by === k ? ' on' : '')} onClick={() => setBy(k)}>{label}{by === k ? ' ↓' : ''}</th>)}</tr></thead>
          <tbody>{order.map((r, i) => (
            <tr key={r.name} className={r.name === P ? 'ours' : ''}>
              <td className="n"><span className={'sx-rk r' + Math.min(i + 1, 4)}>{i + 1}</span></td>
              <td className="ct-n" onClick={() => drill({ channel: r.name, fmt: f, ...(r.f || {}), title: `${r.name} · ${fName(f, lang)}`, metric: by })}><b>{r.name}</b> <span className="vv-arrow">›</span></td>
              {ms.map(([k, , g, show]) => { const v = g(r.o); return <td key={k} className={'n' + (v !== null && v === max[k] ? ' top-c' : '') + (by === k ? ' on' : '')} title={exact(k, v)}>{k === 'n' ? full(v) : show(v)}</td>; })}
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

/** Posts, Likes and Comments for every channel in one format: three sorted lists. */
export function FormatNumbers({ M }) {
  const { lang } = useLang();
  const drill = useDrill();
  const f = M.fmt, P = M.P;
  return (
    <>
      <section className="sx-panel" style={{ '--fc': FMT[f][2] }}>
        <header className="sx-h"><Png /><h2>{tx(lang, `${P} · ${fName(f, lang)}`, `${P} · ${fName(f, lang)}`)}</h2>
          <span className="sx-sub">{dayLabel(M.start, lang)} – {dayLabel(M.end, lang, { day: 'numeric', month: 'short', year: 'numeric' })}</span></header>
        <BigNumbers M={M} drill={{ channel: P, fmt: f, title: `${P} · ${fName(f, lang)}` }} />
      </section>
      <ChannelTable M={M} />
      <section className="sx-panel">
        <header className="sx-h"><Png /><h2>{tx(lang, `Every channel · ${fName(f, lang)} · charts`, `हर चैनल · ${fName(f, lang)} · चार्ट`)}</h2>
          <span className="sx-sub">{tx(lang, 'Sorted from most to least · click a channel to see its videos', 'सबसे ज़्यादा से सबसे कम · वीडियो देखने के लिए चैनल पर क्लिक करें')}</span></header>
        <div className="sx-3">
          {METRICS(lang).map(([k, label, get, show]) => (
            <div key={k}><h3 className="sx-mh">{fName(f, lang)} · {label}</h3>
              <SortedBars title={`${fName(f, lang)} · ${label}`} rows={M.names.map(n => ({ name: n, v: get(M.tot[n]) }))} P={P} color={FMT[f][2]} show={show}
                onPick={n => drill({ metric: k, channel: n, fmt: f, title: `${n} · ${fName(f, lang)}` })} /></div>
          ))}
        </div>
      </section>
    </>
  );
}

/** Categories in one format: ours sorted, and one click shows every channel in that category. */
export function CategoryNumbers({ M, d, t0 }) {
  const { lang } = useLang();
  const f = M.fmt, P = M.P;
  const [by, setBy] = useState('n');
  const [t, setT0] = useState(t0 || null);
  const setT = k => setT0(k);
  const C = useMemo(() => catTotals(d, M.names, f), [d, M.names, f]);
  const tn = Object.fromEntries((d.topic_names || []).map(([k, en, hi]) => [k, lang === 'hi' ? hi : en]));
  const M5 = METRICS(lang), G = Object.fromEntries(M5.map(([k, , get]) => [k, get]));
  const LC = useListCtl();
  const allKeys = Object.keys(C).filter(k => C[k][P].n);
  const keys = LC.apply(allKeys.map(k => ({ k, name: tn[k] || k, v: G[by](C[k][P]) ?? 0 }))).rows.map(r => r.k);
  const max = k => Math.max(1e-9, ...allKeys.map(x => G[k](C[x][P]) ?? 0));
  const sel = t && C[t] ? t : null;
  if (sel) return <CategoryFocus M={M} d={d} t={sel} name={tn[sel] || sel} C={C[sel]} back={() => setT(null)} />;
  return (
    <section className="sx-panel">
      <header className="sx-h"><Png /><h2>{tx(lang, `${P} · ${fName(f, lang)} by category`, `${P} · कैटेगरी के हिसाब से ${fName(f, lang)}`)}</h2>
        <div className="sx-switch"><span>{tx(lang, 'Sort by', 'क्रम')}</span>{METRICS(lang).map(([k, label]) => <button key={k} aria-pressed={by === k} onClick={() => setBy(k)}>{label}</button>)}</div></header>
      <div className="sx-sub" style={{ marginBottom: 8 }}>{tx(lang, 'Click a category to open it: every channel, day by day, and its videos.', 'कैटेगरी खोलने के लिए क्लिक करें: हर चैनल, दिन-ब-दिन, और उसके वीडियो।')}</div>
      {LC.ctl}
      <div className="sx-cats">
        <div className="sx-cat sx-cat-h"><span>{tx(lang, 'Category', 'कैटेगरी')}</span>{METRICS(lang).map(([k, label]) => <span key={k}>{label}</span>)}</div>
        {keys.map(k => (
          <button key={k} className="sx-cat" onClick={() => setT(k)}>
            <span className="sx-cat-n">{tn[k] || k} <span className="vv-arrow">›</span></span>
            {M5.map(([m, , get, show]) => (
              <span key={m} className="sx-cell"><i style={{ width: `${(get(C[k][P]) ?? 0) / max(m) * 100}%`, background: FMT[f][2] }} /><b title={exact(m, get(C[k][P]))}>{show(get(C[k][P]))}</b></span>
            ))}
          </button>
        ))}
      </div>
    </section>
  );
}

/** One category, in depth: our numbers, every channel (table and charts), day / week / month, videos. */
function CategoryFocus({ M, d, t, name, C, back }) {
  const { lang } = useLang();
  const drill = useDrill();
  const f = M.fmt, P = M.P;
  const MT = useMemo(() => build(d, P, new Set(M.names), t, f), [d, P, M.names, t, f]);
  const headRef = useRef(null);
  React.useEffect(() => {                       // land on the category itself, not the top of the page
    const el = headRef.current;
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 80, behavior: 'smooth' });
  }, [t, f]);
  const share = C[P].n && M.tot[P].n ? (C[P].n / M.tot[P].n * 100).toFixed(1) : null;
  return (
    <>
      <div className="cf-head" ref={headRef} style={{ '--fc': FMT[f][2] }}>
        <button className="btn" onClick={back}>← {tx(lang, 'All categories', 'सभी कैटेगरी')}</button>
        <div><div className="fp-kick">{P} · {fName(f, lang)} · {tx(lang, 'category', 'कैटेगरी')}</div><h2>{name}</h2>
          {share && <div className="fp-def">{tx(lang, `${share}% of our ${fName(f, lang).toLowerCase()} posts`, `हमारी ${fName(f, lang)} पोस्ट का ${share}%`)}</div>}</div>
        <button className="vv" onClick={() => drill({ channel: P, fmt: f, topic: t, title: `${P} · ${name} · ${fName(f, lang)}` })}>{tx(lang, 'Our videos ›', 'हमारे वीडियो ›')}</button>
      </div>
      <section className="sx-panel">
        <header className="sx-h"><Png /><h2>{P} · {name} · {fName(f, lang)}</h2></header>
        <BigNumbers M={{ P, tot: { [P]: C[P] } }} drill={{ channel: P, fmt: f, topic: t, title: `${P} · ${name} · ${fName(f, lang)}` }} />
      </section>
      <SubParts d={d} t={t} f={f} P={P} names={M.names} name={name} />
      <ChannelTable M={M} title={tx(lang, `Every channel · ${name} · ${fName(f, lang)}`, `हर चैनल · ${name} · ${fName(f, lang)}`)}
        rowsOf={() => M.names.map(n => ({ name: n, o: C[n], f: { topic: t } }))} />
      <section className="sx-panel">
        <header className="sx-h"><Png /><h2>{tx(lang, `Every channel · ${name} · charts`, `हर चैनल · ${name} · चार्ट`)}</h2>
          <span className="sx-sub">{tx(lang, 'Click a channel to see its videos in this category', 'इस कैटेगरी में चैनल के वीडियो के लिए क्लिक करें')}</span></header>
        <div className="sx-3">
          {METRICS(lang).map(([k, label, get, show]) => (
            <div key={k}><h3 className="sx-mh">{name} · {label}</h3>
              <SortedBars title={`${name} · ${fName(f, lang)} · ${label}`} rows={M.names.map(n => ({ name: n, v: get(C[n]) }))} P={P} color={FMT[f][2]} show={show}
                onPick={n => drill({ metric: k, channel: n, fmt: f, topic: t, title: `${n} · ${name} · ${fName(f, lang)}` })} /></div>
          ))}
        </div>
      </section>
      <h3 style={{ margin: '6px 0 10px' }}>{tx(lang, `${name}: day, week and month · every channel`, `${name}: दिन, हफ़्ता और महीना · हर चैनल`)}</h3>
      <Periods key={'cf' + t + f} M={MT} m0="n" />
    </>
  );
}

/** Dashboard top: the overall trend for every channel, all formats or one, day by day or week by week. */
const LINE_COLORS = ['#111111', '#3E6FA8', '#C08A2E', '#2F9A7E', '#8A5FA8', '#0EA5E9', '#9333EA', '#65A30D', '#DB2777', '#78716C', '#F59E0B', '#14B8A6'];
function DashTrend({ Ms }) {
  const { lang } = useLang();
  const ref = useRef(null);
  const M0 = Ms.short, P = M0.P;
  const [fs, setFs] = useState('all');
  const [mk, setMk] = useState('v');
  const [g, setG] = useState('day');
  const [hidden, setHidden] = useState(() => new Set());
  const [limit, setLimit] = useState('all');
  const [order, setOrder] = useState('desc');
  const ms = METRICS(lang);
  const [, mlabel, get, show] = ms.find(m => m[0] === mk) || ms[0];
  const chans = [P, ...M0.rivals.slice().sort((a, b) => FMTS.reduce((x, f) => x + (Ms[f].tot[b]?.v || 0), 0) - FMTS.reduce((x, f) => x + (Ms[f].tot[a]?.v || 0), 0))];
  const color = Object.fromEntries(chans.map((n, i) => [n, n === P ? '#CB0F22' : LINE_COLORS[(i - 1) % LINE_COLORS.length]]));
  const days = M0.days.filter(day => M0.names.some(n => FMTS.some(f => Ms[f].byDay[n]?.[day])));
  const periods = g === 'day' ? days.map(day => ({ key: day, label: dayLabel(day, lang), days: [day] }))
    : Array.from({ length: Math.ceil(days.length / 7) }, (_, i) => days.slice(i * 7, i * 7 + 7)).map((ds, i) => ({ key: ds[0], label: `${tx(lang, 'Wk', 'हफ़्ता')} ${i + 1} · ${dayLabel(ds[0], lang)}`, days: ds }));
  const fl = fs === 'all' ? FMTS : [fs];
  const agg = (n, ds) => ds.reduce((o, day) => { fl.forEach(f => { const x = Ms[f].byDay[n]?.[day]; if (x) { o.n += x.n; o.v += x.v; o.l += x.l; o.c += x.c; } }); return o; }, { n: 0, v: 0, l: 0, c: 0 });
  // Top N and order: by each channel's number for the whole period; Aaj Tak always stays
  const allDaysT = periods.flatMap(p => p.days);
  const wholeT = Object.fromEntries(chans.map(n => [n, get(agg(n, allDaysT)) ?? -Infinity]));
  const ranked = [...chans].sort((a, b) => wholeT[b] - wholeT[a]);
  let picked = limit === 'all' ? ranked : ranked.slice(0, limit);
  if (!picked.includes(P)) picked = [...picked, P];
  if (order === 'asc') picked = [...picked].sort((a, b) => wholeT[a] - wholeT[b]);
  const shownCh = picked;
  const rows = periods.map(p => Object.fromEntries([['label', p.label], ...chans.map(n => [n, get(agg(n, p.days))])]));
  const toggle = n => setHidden(h => { const x = new Set(h); x.has(n) ? x.delete(n) : x.add(n); return x; });
  const fname = fs === 'all' ? tx(lang, 'All formats', 'सभी फ़ॉर्मेट') : fName(fs, lang);
  const cols = [{ k: 'label', label: g === 'day' ? tx(lang, 'Day', 'दिन') : tx(lang, 'Week', 'हफ़्ता'), num: false }, ...chans.map(n => ({ k: n, label: n }))];
  return (
    <section className="sx-panel" ref={ref}>
      <header className="sx-h"><h2>{tx(lang, `Overall trend · every channel · ${fname} · ${mlabel}`, `कुल रुझान · हर चैनल · ${fname} · ${mlabel}`)}</h2>
        <div className="row no-export" style={{ gap: 8, alignItems: 'center' }}>
          <div className="sx-switch">{[['all', tx(lang, 'All formats', 'सभी फ़ॉर्मेट')], ...FMTS.map(f => [f, fName(f, lang)])].map(([k, l]) => <button key={k} aria-pressed={fs === k} onClick={() => setFs(k)}>{l}</button>)}</div>
          <div className="sx-switch">{[['day', tx(lang, 'Day', 'दिन')], ['week', tx(lang, 'Week', 'हफ़्ता')]].map(([k, l]) => <button key={k} aria-pressed={g === k} onClick={() => setG(k)}>{l}</button>)}</div>
          <TableBtn title={`${fname} · ${mlabel} · ${g}`} columns={cols} rows={rows} small={false} />
          <Png /></div></header>
      <div className="sx-switch sx-sort no-export">{ms.map(([k, label]) => <button key={k} aria-pressed={mk === k} onClick={() => setMk(k)}>{label}</button>)}</div>
      <div className="lc no-export" style={{ marginTop: 8 }}>
        <div className="lc-g">{[5, 10, 15, 'all'].map(x => <button key={x} aria-pressed={limit === x} onClick={() => setLimit(x)}>{x === 'all' ? tx(lang, 'All', 'सभी') : tx(lang, `Top ${x}`, `टॉप ${x}`)}</button>)}</div>
        <div className="lc-g">{[['desc', tx(lang, 'Most first', 'ज़्यादा पहले')], ['asc', tx(lang, 'Least first', 'कम पहले')]].map(([k, l]) => <button key={k} aria-pressed={order === k} onClick={() => setOrder(k)}>{l}</button>)}</div>
        <span className="sx-sub" style={{ alignSelf: 'center' }}>{tx(lang, `ranked by ${mlabel.toLowerCase()} for the whole period · Aaj Tak always shown`, `पूरी अवधि के ${mlabel} से क्रम · आज तक हमेशा दिखता है`)}</span>
      </div>
      <div className="tr-key">{shownCh.map(n => (
        <button key={n} className={(hidden.has(n) ? 'off' : '') + (n === P ? ' us' : '')} style={{ '--lc': color[n] }} onClick={() => toggle(n)} title={tx(lang, 'Click to hide or show', 'छिपाने या दिखाने के लिए क्लिक करें')}><i />{n}</button>))}
        {hidden.size > 0 && <button className="tr-reset no-export" onClick={() => setHidden(new Set())}>{tx(lang, 'Show all', 'सभी दिखाएँ')}</button>}</div>
      <ResponsiveContainer width="100%" height={340}>
        <LineChart data={rows} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#EEE" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6B7280' }} interval={g === 'day' ? 2 : 0} />
          <YAxis tick={{ fontSize: 11, fill: '#6B7280' }} tickFormatter={v => show(v)} width={56} />
          <Tooltip formatter={(v, name) => [show(v), name]} itemSorter={it => -(it.value || 0)} />
          {shownCh.filter(n => !hidden.has(n)).map(n => <Line key={n} dataKey={n} name={n} stroke={color[n]} strokeWidth={n === P ? 3.5 : 1.6} strokeOpacity={n === P ? 1 : 0.8} dot={false} isAnimationActive={false} />)}
        </LineChart>
      </ResponsiveContainer>
      <TrendTable chans={shownCh} periods={periods} rows={rows} agg={agg} get={get} show={show} mk={mk} P={P} hidden={hidden}
        title={`${fname} · ${mlabel} · ${g}`} g={g} />
      <div className="sx-sub">{tx(lang, 'Each line is one channel’s own videos. Views, likes and comments belong to the videos posted that day or week (counted when the file was made), so the last days look lower.', 'हर रेखा एक चैनल के अपने वीडियो हैं। व्यूज़, लाइक और कमेंट उस दिन या हफ़्ते पोस्ट हुए वीडियो के हैं (फ़ाइल बनने तक), इसलिए आख़िरी दिन कम दिखते हैं।')}</div>
    </section>
  );
}

/** One table for Shorts, Long form and Live: channels on the left, the formats side by side. */
function FormatsTable({ Ms }) {
  const { lang } = useLang();
  const drill = useDrill();
  const ref = useRef(null);
  const M0 = Ms.short, P = M0.P;
  const ms = METRICS(lang);
  const [view, setView] = useState('one');
  const [mk, setMk] = useState('n');
  const [sort, setSort] = useState('short:n');
  const [limit, setLimit] = useState('all');
  const [asc, setAsc] = useState(false);
  const cols = view === 'one' ? FMTS.map(f => [f, mk]) : FMTS.flatMap(f => ms.map(([k]) => [f, k]));
  const getv = (n, f, k) => (ms.find(m => m[0] === k) || ms[0])[2](Ms[f].tot[n]);
  const [sf, sk] = sort.split(':');
  const rankedF = [...M0.names].sort((a, b) => (getv(b, sf, sk) ?? -1) - (getv(a, sf, sk) ?? -1));
  let keepF = limit === 'all' ? rankedF : rankedF.slice(0, limit);
  if (!keepF.includes(P)) keepF = [...keepF, P];
  const order = [P, ...keepF.filter(n => n !== P).sort((a, b) => (asc ? -1 : 1) * ((getv(b, sf, sk) ?? -1) - (getv(a, sf, sk) ?? -1)))];
  const colMax = Object.fromEntries(cols.map(([f, k]) => [`${f}:${k}`, Math.max(...M0.names.map(n => getv(n, f, k) ?? -Infinity))]));
  const label = k => (ms.find(m => m[0] === k) || ms[0])[1];
  const showv = (k, v) => (v === null || v === undefined ? '–' : k === 'n' ? Math.round(v).toLocaleString('en-US') : (ms.find(m => m[0] === k) || ms[0])[3](v));
  const csvCols = [{ k: 'name', label: tx(lang, 'Channel', 'चैनल'), num: false }, ...FMTS.flatMap(f => ms.map(([k, l]) => ({ k: `${f}:${k}`, label: `${FMT[f][0]} · ${l}` })))];
  const csvRows = order.map(n => Object.fromEntries([['name', n], ...FMTS.flatMap(f => ms.map(([k]) => [`${f}:${k}`, getv(n, f, k)]))]));
  return (
    <section className="sx-panel" ref={ref}>
      <header className="sx-h"><h2>{tx(lang, 'Shorts · Long form · Live — every channel', 'शॉर्ट्स · लंबे वीडियो · लाइव — हर चैनल')}</h2>
        <div className="row no-export" style={{ gap: 8 }}>
          <div className="sx-switch">{[['one', tx(lang, 'One number', 'एक आँकड़ा')], ['all', tx(lang, 'All numbers', 'सभी आँकड़े')]].map(([k, l]) => <button key={k} aria-pressed={view === k} onClick={() => setView(k)}>{l}</button>)}</div>
          <button className="png-b" onClick={() => downloadCsv('shorts long form live every channel', csvCols, csvRows)}>⤓ CSV</button><Png /></div></header>
      <div className="lc no-export" style={{ marginBottom: 8 }}>
        <div className="lc-g">{[5, 10, 15, 'all'].map(x => <button key={x} aria-pressed={limit === x} onClick={() => setLimit(x)}>{x === 'all' ? tx(lang, 'All', 'सभी') : tx(lang, `Top ${x}`, `टॉप ${x}`)}</button>)}</div>
        <div className="lc-g">{[[false, tx(lang, 'Most first', 'ज़्यादा पहले')], [true, tx(lang, 'Least first', 'कम पहले')]].map(([k, l]) => <button key={String(k)} aria-pressed={asc === k} onClick={() => setAsc(k)}>{l}</button>)}</div>
        <span className="sx-sub" style={{ alignSelf: 'center' }}>{tx(lang, 'by the sorted column · Aaj Tak always first', 'चुने गए कॉलम से · आज तक हमेशा पहले')}</span>
      </div>
      {view === 'one' && <div className="sx-switch sx-sort no-export">{ms.map(([k, l]) => <button key={k} aria-pressed={mk === k} onClick={() => { setMk(k); setSort(`${sf}:${k}`); }}>{l}</button>)}</div>}
      <div className="sx-sub" style={{ margin: '8px 0' }}>{tx(lang, 'Click a column title to sort; the highest number in each column is green; click a number to see those videos. Live is never part of Long form.', 'क्रम के लिए कॉलम शीर्षक पर क्लिक करें; हर कॉलम का सबसे बड़ा आँकड़ा हरा; वीडियो के लिए नंबर पर क्लिक करें। लाइव कभी लंबे वीडियो में नहीं गिना जाता।')}</div>
      <div className="table-wrap" style={{ maxHeight: 'none' }}>
        <table className={'ct ft' + (view === 'one' ? ' one' : '')}>
          <thead>
            {view === 'all' && <tr><th /><th />{FMTS.map(f => <th key={f} colSpan={ms.length} className="ft-g" style={{ '--fc': FMT[f][2] }}>{fName(f, lang)}</th>)}</tr>}
            <tr><th className="n" title={tx(lang, 'Rank in the sorted column', 'चुने गए कॉलम में रैंक')}>#</th><th className="ct-n">{tx(lang, 'Channel', 'चैनल')}</th>{cols.map(([f, k]) => {
              const id = `${f}:${k}`;
              return <th key={id} className={'n sortable' + (sort === id ? ' on' : '') + (view === 'all' && k === 'n' ? ' ft-first' : '')} style={{ '--fc': FMT[f][2] }} onClick={() => setSort(id)}>
                {view === 'one' ? <span className="ft-fmt"><i />{fName(f, lang)}</span> : label(k)}{sort === id ? ' ↓' : ''}</th>;
            })}</tr>
          </thead>
          <tbody>{order.map(n => (
            <tr key={n} className={n === P ? 'ours' : ''}>
              <td className="n"><span className={'sx-rk r' + Math.min(rankedF.indexOf(n) + 1, 4)}>{rankedF.indexOf(n) + 1}</span></td>
              <td className="ct-n"><b>{n}</b></td>
              {cols.map(([f, k]) => {
                const id = `${f}:${k}`, v = getv(n, f, k), mx = colMax[id];
                return (
                  <td key={id} className={'n pickc' + (v !== null && v === mx ? ' top-c' : '') + (view === 'all' && k === 'n' ? ' ft-first' : '')} title={exact(k, v)}
                    onClick={() => Ms[f].tot[n]?.n && drill({ metric: k, channel: n, fmt: f, title: `${n} · ${fName(f, lang)}` })}>
                    {view === 'one' && <span className="ft-bar"><i style={{ width: `${Math.max(0, v ?? 0) / Math.max(1e-9, mx) * 100}%`, background: n === P ? 'var(--red)' : FMT[f][2] }} /></span>}
                    {showv(k, v)}</td>
                );
              })}
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

/** The trend as a plain table: channels down the left, days or weeks across, whole period at the end.
    Click a column title to sort by it; Most first / Least first flips the order. */
function TrendTable({ chans, periods, rows, agg, get, show, mk, P, hidden, title, g }) {
  const { lang } = useLang();
  const [sortCol, setSortCol] = useState('whole');
  const [desc, setDesc] = useState(true);
  const allDays = periods.flatMap(p => p.days);
  const whole = Object.fromEntries(chans.map(n => [n, get(agg(n, allDays))]));
  const valOf = (n, col) => (col === 'whole' ? whole[n] : rows[col]?.[n]);
  const vis = chans.filter(n => !hidden.has(n)).sort((a, b) => {
    const x = valOf(a, sortCol) ?? -Infinity, y = valOf(b, sortCol) ?? -Infinity;
    return desc ? y - x : x - y;
  });
  const colMax = rows.map(r => Math.max(...vis.map(n => r[n] ?? -Infinity)));
  const wholeMax = Math.max(...vis.map(n => whole[n] ?? -Infinity));
  const fmtCell = v => (v === null || v === undefined ? '–' : mk === 'n' ? Math.round(v).toLocaleString('en-US') : show(v));
  const csvCols = [{ k: 'name', label: tx(lang, 'Channel', 'चैनल'), num: false }, ...rows.map((r, i) => ({ k: 'p' + i, label: r.label })), { k: 'whole', label: tx(lang, 'Whole period', 'पूरी अवधि') }];
  const csvRows = vis.map(n => Object.fromEntries([['name', n], ...rows.map((r, i) => ['p' + i, r[n]]), ['whole', whole[n]]]));
  const th = (col, label, cls = '') => (
    <th key={col} className={'tt2-s ' + cls + (sortCol === col ? ' on' : '')} onClick={() => (sortCol === col ? setDesc(d => !d) : (setSortCol(col), setDesc(true)))}
      title={tx(lang, 'Click to sort by this column', 'इस कॉलम से क्रम लगाने के लिए क्लिक करें')}>{label}{sortCol === col ? (desc ? ' ↓' : ' ↑') : ''}</th>
  );
  return (
    <div className="tt-wrap">
      <div className="tt-h"><b>{tx(lang, 'As a table', 'टेबल के रूप में')}</b>
        <div className="lc-g no-export">{[[true, tx(lang, 'Most first', 'ज़्यादा पहले')], [false, tx(lang, 'Least first', 'कम पहले')]].map(([k, l]) => <button key={String(k)} aria-pressed={desc === k} onClick={() => setDesc(k)}>{l}</button>)}</div>
        <span className="sx-sub">{tx(lang, `Sorted by ${sortCol === 'whole' ? 'the whole period' : rows[sortCol]?.label}. Click any column title to sort by it. Highest in each column in green.`,
          `${sortCol === 'whole' ? 'पूरी अवधि' : rows[sortCol]?.label} से क्रम। किसी भी कॉलम शीर्षक पर क्लिक करके क्रम बदलें। हर कॉलम में सबसे बड़ा हरे रंग में।`)}</span>
        <button className="png-b no-export" onClick={() => downloadCsv(`trend table ${title}`, csvCols, csvRows)}>⤓ CSV</button></div>
      <div className="table-wrap" style={{ maxHeight: 'none' }}>
        <table className="tt2">
          <thead><tr><th className="tt2-n">{tx(lang, 'Channel', 'चैनल')}</th>{rows.map((r, i) => th(i, r.label.replace(/^Wk \d+ · /, '')))}{th('whole', tx(lang, 'Whole period', 'पूरी अवधि'), 'tt2-w')}</tr></thead>
          <tbody>{vis.map(n => (
            <tr key={n} className={n === P ? 'ours' : ''}>
              <td className="tt2-n">{n}</td>
              {rows.map((r, i) => { const v = r[n]; return <td key={i} className={(v !== null && v !== undefined && v === colMax[i] ? 'hi' : '') + (sortCol === i ? ' sc' : '')} title={`${n} · ${r.label}: ${fmtCell(v)}`}>{fmtCell(v)}</td>; })}
              <td className={'tt2-w' + (whole[n] === wholeMax ? ' hi' : '') + (sortCol === 'whole' ? ' sc' : '')}>{fmtCell(whole[n])}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}

/** The dashboard: subscribers, then each format's three numbers and sorted lists, then categories. */
export default function SimpleDashboard({ Ms, d, open, range }) {
  const { lang } = useLang();
  const drill = useDrill();
  const M0 = Ms.short, P = M0.P;
  const subs = [...M0.names].map(n => ({ name: n, v: M0.info[n].subscribers })).filter(x => x.v);
  return (
    <div className="sx">
      <DashTrend Ms={Ms} />
      {range && <DashSwot range={range} P={P} open={open} />}
      <section className="hx">
        <div className="hx-band">
          <div><div className="hx-kick">{P} · YouTube</div><div className="hx-period">{dayLabel(M0.start, lang)} – {dayLabel(M0.end, lang, { day: 'numeric', month: 'short', year: 'numeric' })} · IST</div></div>
          <div className="hx-subs"><b>{full(M0.info[P].subscribers)}</b><span>{tx(lang, 'subscribers', 'सब्सक्राइबर')}</span></div>
        </div>
        <div className="hx-cards">
          {FMTS.map(f => {
            const o = Ms[f].tot[P];
            const ms = METRICS(lang);
            const cell = ([k, label, get, show]) => (
              <div key={k} className={'hx-n clk' + (PERK.has(k) ? ' per' : '')} onClick={() => drill({ metric: k, channel: P, fmt: f, title: `${P} · ${fName(f, lang)} · ${label}` })}
                title={tx(lang, 'Click to see how this is calculated', 'यह कैसे निकला, देखने के लिए क्लिक करें')}><span title={label}>{PERK.has(k) ? label.replace(/ per post/i, ' / post').replace(/^प्रति पोस्ट (.*)$/, '$1 / पोस्ट') : label}</span><b title={exact(k, get(o))}>{show(get(o))}</b></div>
            );
            return (
              <div key={f} className="hx-card" style={{ '--fc': FMT[f][2] }}>
                <div className="hx-card-h">
                  <button className="hx-name" onClick={() => open(f)}>{fName(f, lang)} <span>→</span></button>
                  <ViewVideos small f={{ channel: P, fmt: f, title: `${P} · ${fName(f, lang)}` }} label={tx(lang, 'Videos ›', 'वीडियो ›')} />
                </div>
                <div className="hx-counts">{ms.filter(([k]) => ['n', 'v', 'l', 'c', 'a'].includes(k)).map(cell)}</div>
                <div className="hx-pers">{ms.filter(([k]) => ['vpp', 'lpp', 'cpp'].includes(k)).map(cell)}</div>
              </div>
            );
          })}
        </div>
      </section>

      <DashTypes d={d} Ms={Ms} open={open} />

      <FormatsTable Ms={Ms} />

      <DashCategories Ms={Ms} d={d} open={open} />
      <DashLengths Ms={Ms} d={d} open={open} />
      <div className="sx-sub">{tx(lang, `Subscribers is the only number for the whole channel. Everything else is counted separately for Shorts, Long form and Live. Hover a number to see it in full.`,
        `सब्सक्राइबर ही पूरे चैनल का आँकड़ा है। बाकी सब शॉर्ट्स, लंबे वीडियो और लाइव के लिए अलग गिना गया है। पूरा आँकड़ा देखने के लिए नंबर पर माउस ले जाएँ।`)}</div>
      <section className="sx-panel">
        <header className="sx-h"><Png /><h2>{tx(lang, 'Subscribers · every channel', 'सब्सक्राइबर · हर चैनल')}</h2></header>
        <SortedBars title={tx(lang, 'Subscribers', 'सब्सक्राइबर')} rows={subs} P={P} color="#52525B" />
      </section>
    </div>
  );
}

/* ---------------- video length: seconds, then minutes ---------------- */

const LG = {
  '0': ['0 s (no length: live / premiere)', '0 से. (लंबाई नहीं: लाइव / प्रीमियर)'],
  '0-5s': ['0–5 seconds', '0–5 सेकंड'], '5-10s': ['5–10 seconds', '5–10 सेकंड'], '10-15s': ['10–15 seconds', '10–15 सेकंड'],
  '15-30s': ['15–30 seconds', '15–30 सेकंड'], '30-45s': ['30–45 seconds', '30–45 सेकंड'], '45-60s': ['45–60 seconds', '45–60 सेकंड'],
  '1-2m': ['1–2 minutes', '1–2 मिनट'], '2-3m': ['2–3 minutes', '2–3 मिनट'], '3-5m': ['3–5 minutes', '3–5 मिनट'], '5-10m': ['5–10 minutes', '5–10 मिनट'],
  '10-20m': ['10–20 minutes', '10–20 मिनट'], '20-30m': ['20–30 minutes', '20–30 मिनट'], '30-60m': ['30–60 minutes', '30–60 मिनट'], '60m+': ['1 hour or more', '1 घंटा या ज़्यादा'],
};
export const lgName = (b, lang) => (LG[b] ? LG[b][lang === 'hi' ? 1 : 0] : b);

/** channel -> group -> {n, v, l, c} for one format */
function lengthCube(d, names, f) {
  const out = Object.fromEntries(names.map(n => [n, {}]));
  (d.lengths || []).forEach(([c, b, ff, n, v, l, cm]) => { if (out[c] && ff === f) out[c][b] = { n, v, l, c: cm }; });
  return out;
}

/** Video length × channel: length groups across the top, channels on the left, one number at a time. */
function LengthMatrix({ M, d }) {
  const { lang } = useLang();
  const drill = useDrill();
  const f = M.fmt, P = M.P;
  const ms = METRICS(lang, true);
  const [mk, setMk] = useState('n');
  const [, mlabel, get, show] = ms.find(m => m[0] === mk) || ms[0];
  const L = useMemo(() => lengthCube(d, M.names, f), [d, M.names, f]);
  const groups = (d.length_groups || []).filter(b => M.names.some(n => L[n][b]?.n));
  const order = [P, ...M.rivals.slice().sort((a, b) => (M.tot[b].n || 0) - (M.tot[a].n || 0))];
  const colMax = Object.fromEntries(groups.map(b => [b, Math.max(...M.names.map(n => get(L[n][b]) ?? -Infinity))]));
  const cols = [{ k: 'name', label: tx(lang, 'Channel', 'चैनल'), num: false }, ...groups.map(b => ({ k: b, label: lgName(b, lang) }))];
  const csvRows = order.map(n => Object.fromEntries([['name', n], ...groups.map(b => [b, get(L[n][b])])]));
  return (
    <section className="sx-panel">
      <header className="sx-h"><h2>{tx(lang, `Video length × channel · ${fName(f, lang)} · ${mlabel}`, `वीडियो की लंबाई × चैनल · ${fName(f, lang)} · ${mlabel}`)}</h2>
        <div className="row no-export" style={{ gap: 8 }}>
          <button className="png-b" onClick={() => downloadCsv(`length x channel ${FMT[f][0]} ${mlabel}`, cols, csvRows)}>⤓ CSV</button><Png /></div></header>
      <div className="sx-switch sx-sort no-export">{ms.map(([k, label]) => <button key={k} aria-pressed={mk === k} onClick={() => setMk(k)}>{label}</button>)}</div>
      <div className="sx-sub" style={{ margin: '8px 0' }}>{tx(lang, 'Shortest on the left. The highest number in each length is green. Click a number to see those videos.', 'सबसे छोटे बाईं ओर। हर लंबाई का सबसे बड़ा आँकड़ा हरा। वीडियो देखने के लिए नंबर पर क्लिक करें।')}</div>
      <div className="table-wrap" style={{ maxHeight: 'none' }}>
        <STable className="ct lm">
          <thead><tr><th>{tx(lang, 'Channel', 'चैनल')}</th>{groups.map(b => <th key={b} className="n">{lgName(b, lang).replace(/ \(.*\)/, '')}</th>)}</tr></thead>
          <tbody>{order.map(n => (
            <tr key={n} className={n === P ? 'ours' : ''}><td className="ct-n"><b>{n}</b></td>
              {groups.map(b => {
                const v = get(L[n][b]);
                return <td key={b} className={'n pickc' + (v !== null && v === colMax[b] ? ' top-c' : '')} title={exact(mk, v)}
                  onClick={() => L[n][b]?.n && drill({ metric: mk, channel: n, fmt: f, ...lenF(b), extra: lgName(b, lang), title: `${n} · ${lgName(b, lang)} · ${fName(f, lang)}` })}>{v === null ? '–' : mk === 'n' ? full(v) : show(v)}</td>;
              })}</tr>
          ))}</tbody>
        </STable>
      </div>
    </section>
  );
}

/** Our posts, likes, comments and per-post numbers in each length group; click a group for every channel. */
export function LengthNumbers({ M, d }) {
  const { lang } = useLang();
  const drill = useDrill();
  const f = M.fmt, P = M.P;
  const [sel, setSel] = useState(null);
  const L = useMemo(() => lengthCube(d, M.names, f), [d, M.names, f]);
  const M5 = METRICS(lang);
  const allGroups = (d.length_groups || []).filter(b => M.names.some(n => L[n][b]?.n));
  const [lby, setLby] = useState('n');
  const LG2 = useListCtl({ order0: 'natural', natural: true });
  const lget = (M5.find(m => m[0] === lby) || M5[0])[2];
  const groups = LG2.apply(allGroups.map(b => ({ k: b, name: lgName(b, lang), v: lget(L[P][b]) ?? 0 }))).rows.map(r => r.k);
  const max = Object.fromEntries(M5.map(([k, , get]) => [k, Math.max(1e-9, ...allGroups.map(b => get(L[P][b]) ?? 0))]));
  const ourAll = groups.reduce((a, b) => a + (L[P][b]?.n || 0), 0) || 1;
  return (
    <>
      <LengthMatrix M={M} d={d} />
      <section className="sx-panel">
        <header className="sx-h"><Png /><h2>{tx(lang, `${P} · ${fName(f, lang)} by video length`, `${P} · लंबाई के हिसाब से ${fName(f, lang)}`)}</h2>
          <span className="sx-sub">{tx(lang, 'Click a length to see every channel.', 'हर चैनल देखने के लिए लंबाई पर क्लिक करें।')}</span></header>
        <div className="sx-switch sx-sort no-export"><span>{tx(lang, 'Top / order by', 'टॉप / क्रम')}</span>{M5.map(([k, label]) => <button key={k} aria-pressed={lby === k} onClick={() => setLby(k)}>{label}</button>)}</div>
        <div style={{ margin: '8px 0' }}>{LG2.ctl}</div>
        <div className="sx-cats sx-len">
          <div className="sx-cat sx-cat-h"><span>{tx(lang, 'Video length', 'वीडियो की लंबाई')}</span><span>{tx(lang, 'Share of our posts', 'हमारी पोस्ट में हिस्सा')}</span>{M5.map(([k, label]) => <span key={k}>{label}</span>)}</div>
          {groups.map(b => {
            const o = L[P][b];
            return (
              <button key={b} className={'sx-cat' + (sel === b ? ' on' : '')} onClick={() => setSel(sel === b ? null : b)}>
                <span className="sx-cat-n">{lgName(b, lang)}</span>
                <span className="sx-cell"><b>{((o?.n || 0) / ourAll * 100).toFixed(1)}%</b></span>
                {M5.map(([k, , get, show]) => (
                  <span key={k} className="sx-cell"><i style={{ width: `${(get(o) ?? 0) / max[k] * 100}%`, background: FMT[f][2] }} /><b title={exact(k, get(o))}>{show(get(o))}</b></span>
                ))}
              </button>
            );
          })}
        </div>
      </section>
      {sel && (
        <section className="sx-panel">
          <header className="sx-h"><Png /><h2>{lgName(sel, lang)} · {fName(f, lang)}</h2><button className="sx-x" onClick={() => setSel(null)}>✕</button></header>
          <BigNumbers M={{ P, tot: { [P]: L[P][sel] || { n: 0, l: 0, c: 0 } } }} drill={{ channel: P, fmt: f, ...lenF(sel), extra: lgName(sel, lang), title: `${P} · ${lgName(sel, lang)} · ${fName(f, lang)}` }} />
          <div className="sx-3 sx-5" style={{ marginTop: 14 }}>
            {M5.map(([k, label, get, show]) => (
              <div key={k}><h3 className="sx-mh">{lgName(sel, lang)} · {label}</h3>
                <SortedBars title={`${lgName(sel, lang)} · ${fName(f, lang)} · ${label}`} rows={M.names.map(n => ({ name: n, v: get(L[n][sel]) }))} P={P} color={FMT[f][2]} show={show}
                  onPick={n => drill({ metric: k, channel: n, fmt: f, ...lenF(sel), extra: lgName(sel, lang), title: `${n} · ${lgName(sel, lang)} · ${fName(f, lang)}` })} /></div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

/** Top-level Video length tab: pick a format. */
export function LengthTab({ Ms, d }) {
  const { lang } = useLang();
  const [f, setF] = useState('short');
  return (
    <>
      <div className="fp-head" style={{ '--fc': FMT[f][2] }}>
        <div><div className="fp-kick">{Ms.short.P} · YouTube</div><h2>{tx(lang, 'Video length', 'वीडियो की लंबाई')}</h2>
          <div className="fp-def">{tx(lang, 'Posts, likes and comments by length: seconds first, then minutes.', 'लंबाई के हिसाब से पोस्ट, लाइक और कमेंट: पहले सेकंड, फिर मिनट।')}</div></div>
        <div className="fp-subs">{FMTS.map(x => <button key={x} aria-pressed={f === x} onClick={() => setF(x)}>{fName(x, lang)}</button>)}</div>
      </div>
      <LengthNumbers key={f} M={Ms[f]} d={d} />
    </>
  );
}

/** Format switch for dashboard blocks. */
function Pick({ f, setF }) {
  const { lang } = useLang();
  return <div className="sx-switch no-export">{FMTS.map(x => <button key={x} aria-pressed={f === x} onClick={() => setF(x)} style={f === x ? { background: FMT[x][2] } : null}>{fName(x, lang)}</button>)}</div>;
}

/** A full-width table of our numbers per row (category or length), with bars. */
function OurTable({ rows: rows0, label, f, onRow, onVideos, natural }) {
  const { lang } = useLang();
  const M5 = METRICS(lang);
  const [by, setBy] = useState('n');
  const LC = useListCtl({ order0: natural ? 'natural' : 'desc', natural });
  const bget = (M5.find(m => m[0] === by) || M5[0])[2];
  const rows = LC.apply(rows0.map(r => ({ ...r, v: bget(r.o) ?? 0 }))).rows;
  const max = Object.fromEntries(M5.map(([k, , get]) => [k, Math.max(1e-9, ...rows0.map(r => get(r.o) ?? 0))]));
  return (
    <>
    <div className="sx-switch sx-sort no-export"><span>{tx(lang, 'Top / order by', 'टॉप / क्रम')}</span>{M5.map(([k, l]) => <button key={k} aria-pressed={by === k} onClick={() => setBy(k)}>{l}</button>)}</div>
    <div style={{ margin: '8px 0' }}>{LC.ctl}</div>
    <div className="sx-cats">
      <div className="sx-cat sx-cat-h"><span>{label}</span>{M5.map(([k, l]) => <span key={k}>{l}</span>)}</div>
      {rows.map(r => (
        <div key={r.k} className="sx-cat" role="button" tabIndex={0} onClick={() => onRow(r.k)} onKeyDown={e => e.key === 'Enter' && onRow(r.k)}>
          <span className="sx-cat-n">{r.name}{onVideos && <button className="vv small" onClick={e => { e.stopPropagation(); onVideos(r.k); }}>{tx(lang, 'Videos ›', 'वीडियो ›')}</button>}</span>
          {M5.map(([k, , get, show]) => <span key={k} className="sx-cell"><i style={{ width: `${(get(r.o) ?? 0) / max[k] * 100}%`, background: FMT[f][2] }} /><b title={exact(k, get(r.o))}>{show(get(r.o))}</b></span>)}
        </div>
      ))}
    </div>
    </>
  );
}

/** Sub-part names and totals: d.subs rows are [channel, category, part, format, videos, views, likes, comments]. */
export const subName = (d, t, k, lang) => {
  if (k === 'other') return tx(lang, 'Other', 'अन्य');
  const x = (d.sub_names || []).find(r => r[0] === t && r[1] === k);
  return x ? (lang === 'hi' ? x[3] : x[2]) : k;
};
export function subTotals(d, t, f, chans) {
  const o = {};
  (d.subs || []).forEach(([c, tt, k, ff, n, v, l, cm]) => {
    if (tt !== t || ff !== f || (chans && !chans.includes(c))) return;
    const x = (o[k] = o[k] || { k, n: 0, v: 0, l: 0, c: 0, by: {} });
    x.n += n; x.v += v; x.l += l; x.c += cm; x.by[c] = { n, v, l, c: cm };
  });
  return Object.values(o);
}

function DashCategories({ Ms, d, open }) {
  const { lang } = useLang();
  const [f, setF] = useState('short');
  const [by, setBy] = useState('n');
  const M = Ms[f], P = M.P;
  const [ch, setCh] = useState(P);
  const [openK, setOpenK] = useState(() => new Set());
  const drill = useDrill();
  const C = useMemo(() => catTotals(d, M.names, f), [d, M.names, f]);
  const tn = Object.fromEntries((d.topic_names || []).map(([k, en, hi]) => [k, lang === 'hi' ? hi : en]));
  const MS = METRICS(lang).filter(([k]) => k !== 'vpd');
  const [, byLabel, get, show] = MS.find(m => m[0] === by) || MS[0];
  const LC = useListCtl();
  const all = Object.keys(C).filter(k => C[k][ch]?.n).map(k => ({ k, name: tn[k] || k, o: C[k][ch], v: get(C[k][ch]) ?? 0 }));
  const rows = LC.apply(all).rows;
  const max = Math.max(1e-9, ...all.map(r => r.v));
  const total = all.reduce((a, r) => a + (r.o.n || 0), 0) || 1;
  const parts = k => subTotals(d, k, f, [ch]).map(x => ({ ...x, o: x.by[ch], v: get(x.by[ch]) ?? 0 })).sort((a, b) => b.v - a.v);
  const hasParts = k => (d.sub_names || []).some(r => r[0] === k);
  const toggle = k => setOpenK(o => { const x = new Set(o); x.has(k) ? x.delete(k) : x.add(k); return x; });
  const chans = [P, ...M.names.filter(n => n !== P)];
  return (
    <section className="sx-panel">
      <header className="sx-h"><Png /><h2>{tx(lang, `${ch} · ${fName(f, lang)} by category`, `${ch} · कैटेगरी के हिसाब से ${fName(f, lang)}`)}</h2>
        <div className="row" style={{ gap: 8 }}>
          <select className="sx-select no-export" value={ch} onChange={e => setCh(e.target.value)} aria-label={tx(lang, 'Channel', 'चैनल')}>{chans.map(n => <option key={n}>{n}</option>)}</select>
          <Pick f={f} setF={setF} /><button className="sx-link" onClick={() => open(f, 'categories')}>{tx(lang, 'Open →', 'खोलें →')}</button></div></header>
      <div className="sx-switch sx-sort no-export"><span>{tx(lang, 'Sort by', 'क्रम')}</span>{MS.map(([k, label]) => <button key={k} aria-pressed={by === k} onClick={() => setBy(k)}>{label}</button>)}</div>
      <div className="row no-export" style={{ marginTop: 8, gap: 10, alignItems: 'center' }}>{LC.ctl}
        <button className="sx-link" onClick={() => setOpenK(o => (o.size ? new Set() : new Set(rows.map(r => r.k).filter(hasParts))))}>{openK.size ? tx(lang, 'Close all parts', 'सभी हिस्से बंद करें') : tx(lang, 'Open all parts', 'सभी हिस्से खोलें')}</button></div>
      <div className="sx-sub" style={{ margin: '8px 0 10px' }}>{tx(lang, `Sorted by ${byLabel.toLowerCase()}, most first. “▸ parts” opens what the category is made of (e.g. Crime → Murder, Fraud, Courts). Click a category for every channel; click a part or “Videos ›” for its videos.`,
        `${byLabel} के हिसाब से, सबसे ज़्यादा पहले। “▸ हिस्से” खोलता है कि कैटेगरी किससे बनी है (जैसे अपराध → हत्या, ठगी, अदालत)। हर चैनल के लिए कैटेगरी पर क्लिक करें; वीडियो के लिए हिस्से या “वीडियो ›” पर।`)}</div>
      <div className="cg">
        {rows.map((r, i) => { const isOpen = openK.has(r.k); const ps = isOpen ? parts(r.k) : []; const pmax = Math.max(1e-9, ...ps.map(x => x.v)); return (
          <div key={r.k} className={'cg-wrap' + (isOpen ? ' open' : '')}>
          <div className="cg-row" role="button" tabIndex={0} onClick={() => open(f, 'categories', null, r.k)} onKeyDown={e => e.key === 'Enter' && open(f, 'categories', null, r.k)}>
            <span className="cg-i">{i + 1}</span>
            <div className="cg-main">
              <div className="cg-top">
                <b className="cg-name">{r.name}</b>
                <span className="cg-share">{tx(lang, `${(r.o.n / total * 100).toFixed(1)}% of ${ch === P ? 'our' : ch + '’s'} posts`, `${ch} की पोस्ट का ${(r.o.n / total * 100).toFixed(1)}%`)}</span>
                {hasParts(r.k) && <button className="cg-parts no-export" aria-expanded={isOpen} onClick={e => { e.stopPropagation(); toggle(r.k); }}>{isOpen ? '▾' : '▸'} {tx(lang, 'parts', 'हिस्से')}</button>}
                <button className="vv small" onClick={e => { e.stopPropagation(); drill({ channel: ch, fmt: f, topic: r.k, title: `${ch} · ${r.name} · ${fName(f, lang)}` }); }}>{tx(lang, 'Videos ›', 'वीडियो ›')}</button>
              </div>
              <div className="cg-bar"><i style={{ width: `${r.v / max * 100}%`, background: FMT[f][2] }} /><em title={exact(by, r.v)}>{show(r.v)}</em></div>
              <div className="cg-stats">
                {MS.filter(([k]) => k !== by).map(([k, label, g, sh]) => <span key={k}>{label} <b title={exact(k, g(r.o))}>{sh(g(r.o))}</b></span>)}
              </div>
            </div>
          </div>
          {isOpen && <div className="cg-subs">{ps.length ? ps.map(x => { const nm = subName(d, r.k, x.k, lang); return (
            <button key={x.k} className="cg-sub" onClick={() => drill({ channel: ch, fmt: f, topic: r.k, sub: x.k, title: `${ch} · ${r.name} · ${nm} · ${fName(f, lang)}`, metric: by })}>
              <span className="cg-sn">{nm}</span>
              <span className="cg-sb"><i style={{ width: `${x.v / pmax * 100}%`, background: FMT[f][2] }} /></span>
              <b title={exact(by, x.v)}>{show(x.v)}</b>
              <span className="cg-ss">{(x.o.n / (r.o.n || 1) * 100).toFixed(0)}% {tx(lang, 'of posts', 'पोस्ट')}</span>
              <span className="vv-arrow">›</span>
            </button>); }) : <p className="muted small">{tx(lang, 'Parts are still being worked out; check again in a minute.', 'हिस्से अभी तय हो रहे हैं; एक मिनट बाद देखें।')}</p>}</div>}
          </div>); })}
      </div>
    </section>
  );
}

/** Inside a category: what it is made of, for us and for every channel. */
export function SubParts({ d, t, f, P, names, name }) {
  const { lang } = useLang();
  const drill = useDrill();
  const [by, setBy] = useState('v');
  const MS = METRICS(lang).filter(([k]) => ['n', 'v', 'a', 'vpp'].includes(k));
  const [, byLabel, get, show] = MS.find(m => m[0] === by) || MS[0];
  const rows = subTotals(d, t, f, names).map(x => {
    const us = x.by[P] || { n: 0, v: 0, l: 0, c: 0 };
    const rk = Object.keys(x.by).sort((a, b) => (get(x.by[b]) ?? 0) - (get(x.by[a]) ?? 0));
    return { ...x, us, lead: rk[0], leadV: get(x.by[rk[0]]), rank: us.n ? rk.indexOf(P) + 1 : null, of: rk.length };
  }).sort((a, b) => (get(b) ?? 0) - (get(a) ?? 0));
  if (!rows.length) return null;
  const fn = fName(f, lang);
  return (
    <section className="sx-panel">
      <header className="sx-h"><Png /><h2>{tx(lang, `${name}: what it is made of · ${fn}`, `${name}: किससे बनी है · ${fn}`)}</h2>
        <div className="sx-switch no-export">{MS.map(([k, label]) => <button key={k} aria-pressed={by === k} onClick={() => setBy(k)}>{label}</button>)}</div></header>
      <div className="sx-sub" style={{ marginBottom: 8 }}>{tx(lang, `Each part of ${name}, read from the video titles. ${byLabel} for ${P} and for all channels together, which channel leads it and where we stand. Click a number for its videos.`,
        `${name} का हर हिस्सा, वीडियो के शीर्षक से। ${P} और सभी चैनलों के ${byLabel}, कौन सा चैनल आगे और हम कहाँ। वीडियो के लिए नंबर पर क्लिक करें।`)}</div>
      <div className="table-wrap" style={{ maxHeight: 'none' }}>
        <STable className="ct sp-t">
          <thead><tr><th>{tx(lang, 'Part', 'हिस्सा')}</th><th className="n">{tx(lang, `${P} posts`, `${P} पोस्ट`)}</th><th className="n">{`${P} · ${byLabel}`}</th>
            <th className="n">{tx(lang, `All channels · ${byLabel}`, `सभी चैनल · ${byLabel}`)}</th><th>{tx(lang, 'Leader', 'आगे')}</th><th className="n">{tx(lang, 'Our place', 'हमारी जगह')}</th></tr></thead>
          <tbody>{rows.map(x => { const nm = subName(d, t, x.k, lang); return (
            <tr key={x.k}><td className="ct-n"><b>{nm}</b></td>
              <td className="n pickc" onClick={() => x.us.n && drill({ channel: P, fmt: f, topic: t, sub: x.k, title: `${P} · ${name} · ${nm}`, metric: 'n' })}>{x.us.n.toLocaleString('en-US')}</td>
              <td className="n pickc" onClick={() => x.us.n && drill({ channel: P, fmt: f, topic: t, sub: x.k, title: `${P} · ${name} · ${nm}`, metric: by })}>{x.us.n ? show(get(x.us)) : '–'}</td>
              <td className="n pickc" onClick={() => drill({ fmt: f, topic: t, sub: x.k, title: `${tx(lang, 'All channels', 'सभी चैनल')} · ${name} · ${nm}`, metric: by })}>{show(get(x))}</td>
              <td className={x.lead === P ? 'top-c' : ''}>{x.lead} <span className="muted small">{show(x.leadV)}</span></td>
              <td className="n">{x.rank ? `${x.rank} / ${x.of}` : tx(lang, 'none', 'कोई नहीं')}</td></tr>); })}</tbody>
        </STable>
      </div>
    </section>
  );
}

/** Dashboard block: our numbers per length group, with a format switch. */
export function DashLengths({ Ms, d, open }) {
  const { lang } = useLang();
  const drill = useDrill();
  const [f, setF] = useState('short');
  const P = Ms.short.P;
  const L = lengthCube(d, [P], f)[P];
  const rows = (d.length_groups || []).filter(b => L[b]?.n).map(b => ({ k: b, name: lgName(b, lang), o: L[b] }));
  return (
    <section className="sx-panel">
      <header className="sx-h"><Png /><h2>{tx(lang, `${P} · ${fName(f, lang)} by video length`, `${P} · लंबाई के हिसाब से ${fName(f, lang)}`)}</h2>
        <div className="row" style={{ gap: 8 }}><Pick f={f} setF={setF} /><button className="sx-link" onClick={() => open('length')}>{tx(lang, 'Open →', 'खोलें →')}</button></div></header>
      <div className="sx-sub" style={{ marginBottom: 6 }}>{tx(lang, 'Shortest first: seconds, then minutes. Click a length to compare every channel.', 'सबसे छोटे पहले: सेकंड, फिर मिनट। हर चैनल की तुलना के लिए लंबाई पर क्लिक करें।')}</div>
      <OurTable natural rows={rows} label={tx(lang, 'Video length', 'वीडियो की लंबाई')} f={f} onRow={() => open('length')}
        onVideos={b => drill({ channel: P, fmt: f, ...lenF(b), extra: lgName(b, lang), title: `${P} · ${lgName(b, lang)} · ${fName(f, lang)}` })} />
    </section>
  );
}

/* ---------------- daily: posts, views, likes, comments and per post, day by day ---------------- */

const DAILY = lang => [
  ['n', tx(lang, 'Posts', 'पोस्ट'), o => o.n, 'count'],
  ['v', tx(lang, 'Views', 'व्यूज़'), o => o.v, 'big'],
  ['l', tx(lang, 'Likes', 'लाइक'), o => o.l, 'big'],
  ['c', tx(lang, 'Comments', 'कमेंट'), o => o.c, 'big'],
  ['vpp', tx(lang, 'Views per post', 'प्रति पोस्ट व्यूज़'), o => per(o.v, o.n), 'big'],
  ['lpp', tx(lang, 'Likes per post', 'प्रति पोस्ट लाइक'), o => per(o.l, o.n), 'dec'],
  ['cpp', tx(lang, 'Comments per post', 'प्रति पोस्ट कमेंट'), o => per(o.c, o.n), 'dec'],
];
const showAs = (kind, v) => (v === null || v === undefined ? '–' : kind === 'count' ? full(v) : kind === 'dec' ? dec(v) : num(v));

export function DailyTab({ Ms }) {
  const { lang } = useLang();
  const drill = useDrill();
  const [f, setF] = useState('short');
  const M = Ms[f];
  const [ch, setCh] = useState(M.P);
  const C = M.names.includes(ch) ? ch : M.P;
  const cols = DAILY(lang);
  const days = M.days.filter(day => M.names.some(n => M.byDay[n][day]));
  const rows = days.map(day => ({ day, o: M.byDay[C][day] || { n: 0, v: 0, l: 0, c: 0 } }));
  const max = Object.fromEntries(cols.map(([k, , get]) => [k, Math.max(1e-9, ...rows.map(r => (r.o.n ? get(r.o) : 0) || 0))]));
  const T = M.tot[C];
  const csv = () => {
    const head = ['Date', 'Format', 'Channel', ...cols.map(c => c[1])];
    const lines = rows.map(r => [r.day, FMT[f][0], C, ...cols.map(([k, , get, kind]) => { const v = r.o.n ? get(r.o) : (k === 'n' ? 0 : ''); return v === null || v === '' ? '' : kind === 'dec' ? Math.round(v * 10) / 10 : Math.round(v); })]);
    const text = [head, ...lines].map(l => l.map(x => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv' }));
    a.download = `daily_${C.replace(/\W+/g, '_')}_${f}_${M.start}_${M.end}.csv`;
    a.click();
  };
  return (
    <>
      <div className="fp-head" style={{ '--fc': FMT[f][2] }}>
        <div><div className="fp-kick">YouTube · {tx(lang, 'IST days', 'IST दिन')}</div><h2>{tx(lang, 'Daily', 'रोज़ाना')}</h2>
          <div className="fp-def">{tx(lang, 'Posts, views, likes and comments, and each per post, day by day.', 'दिन-ब-दिन पोस्ट, व्यूज़, लाइक और कमेंट, और हर एक प्रति पोस्ट।')}</div></div>
        <div className="fp-subs">{FMTS.map(x => <button key={x} aria-pressed={f === x} onClick={() => setF(x)}>{fName(x, lang)}</button>)}</div>
      </div>

      <section className="sx-panel">
        <header className="sx-h"><Png />
          <h2>{C} · {fName(f, lang)} · {tx(lang, 'day by day', 'दिन-ब-दिन')}</h2>
          <div className="row" style={{ gap: 8, alignItems: 'center' }}>
            <span className="sx-sub">{tx(lang, 'Channel', 'चैनल')}</span>
            <select className="sx-select" value={C} onChange={e => setCh(e.target.value)}>{[M.P, ...M.rivals].map(n => <option key={n}>{n}</option>)}</select>
            <button className="btn small" onClick={csv}>⤓ CSV</button>
          </div>
        </header>
        <div className="sx-sub" style={{ marginBottom: 8 }}>{tx(lang, 'Click a day to see its videos. ', 'वीडियो देखने के लिए दिन पर क्लिक करें। ')}{tx(lang, 'Views, likes and comments belong to the videos posted that day (counted when the file was made). Per post = that day’s number ÷ that day’s posts.',
          'व्यूज़, लाइक और कमेंट उस दिन पोस्ट हुए वीडियो के हैं (फ़ाइल बनने तक)। प्रति पोस्ट = उस दिन का आँकड़ा ÷ उस दिन की पोस्ट।')}</div>
        <div className="table-wrap" style={{ maxHeight: 'none' }}>
          <STable className="sx-daily">
            <thead><tr><th>{tx(lang, 'Date', 'तारीख़')}</th>{cols.map(([k, label]) => <th key={k} className={k.endsWith('pp') ? 'pp' : ''}>{label}</th>)}</tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.day} className="pick" onClick={() => r.o.n && drill({ channel: C, fmt: f, start: r.day, end: r.day, title: `${C} · ${fName(f, lang)} · ${dayLabel(r.day, lang, { weekday: 'short', day: 'numeric', month: 'short' })}` })}
                  title={tx(lang, 'Click to see this day’s videos', 'इस दिन के वीडियो देखने के लिए क्लिक करें')}>
                  <td className="d">{dayLabel(r.day, lang, { weekday: 'short', day: 'numeric', month: 'short' })} <span className="vv-arrow">›</span></td>
                  {cols.map(([k, , get, kind]) => {
                    const v = r.o.n ? get(r.o) : (k === 'n' ? 0 : null);
                    return <td key={k} className={k.endsWith('pp') ? 'pp' : ''}><i style={{ width: `${(v || 0) / max[k] * 100}%`, background: k.endsWith('pp') ? '#3E6FA8' : FMT[f][2] }} /><b title={v === null ? '' : kind === 'dec' ? dec(v) : full(v)}>{showAs(kind, v)}</b></td>;
                  })}
                </tr>
              ))}
              <tr className="tot">
                <td className="d">{tx(lang, 'Whole period', 'पूरी अवधि')}</td>
                {cols.map(([k, , get, kind]) => <td key={k} className={k.endsWith('pp') ? 'pp' : ''}><b>{showAs(kind, T.n ? get(T) : null)}</b></td>)}
              </tr>
            </tbody>
          </STable>
        </div>
      </section>

      <h3 style={{ margin: '6px 0 10px' }}>{tx(lang, `Every channel · ${fName(f, lang)}`, `हर चैनल · ${fName(f, lang)}`)}</h3>
      <Periods key={f} M={M} m0="n" />
    </>
  );
}

/** Our views per category or length: Top N, order, click for videos. */
function MiniList({ rows: rows0, natural, P, f }) {
  const { lang } = useLang();
  const drill = useDrill();
  const LC = useListCtl({ order0: natural ? 'natural' : 'desc', natural });
  const rows = LC.apply(rows0).rows;
  const max = Math.max(1, ...rows0.map(r => r.v));
  return (
    <>{LC.ctl}<div className="sx-bars">{rows.map(r => (
      <div key={r.k} className="sx-bar pick" onClick={() => drill({ channel: P, fmt: f, ...r.f, title: `${P} · ${r.name} · ${fName(f, lang)}`, extra: r.extra })}>
        <span className="sx-bar-n">{r.name}</span><span className="sx-bar-t"><i style={{ width: `${r.v / max * 100}%`, background: FMT[f][2] }} /></span>
        <span className="sx-bar-v" title={full(r.v)}>{num(r.v)}</span></div>
    ))}</div></>
  );
}

/* ---------------- views: one place for views, views per post and per day ---------------- */

export function ViewsNumbers({ M, d }) {
  const { lang } = useLang();
  const drill = useDrill();
  const f = M.fmt, P = M.P;
  const VM = [
    ['v', tx(lang, 'Views', 'व्यूज़'), o => (o?.n ? o.v : null), num],
    ['vpp', tx(lang, 'Views per post', 'प्रति पोस्ट व्यूज़'), o => (o ? per(o.v, o.n) : null), num],
    ['vpd', tx(lang, 'Views per day', 'प्रति दिन व्यूज़'), o => (o?.n ? o.v / DAYS : null), num],
    ['ppd', tx(lang, 'Posts per day', 'प्रति दिन पोस्ट'), o => (o?.n ? o.n / DAYS : null), dec],
  ];
  const C = useMemo(() => catTotals(d, M.names, f), [d, M.names, f]);
  const tn = Object.fromEntries((d.topic_names || []).map(([k, en, hi]) => [k, lang === 'hi' ? hi : en]));
  const cats = Object.keys(C).filter(k => C[k][P].n).sort((a, b) => C[b][P].v - C[a][P].v);
  const L = useMemo(() => lengthCube(d, M.names, f), [d, M.names, f]);
  const lens = (d.length_groups || []).filter(b => L[P][b]?.n);
  return (
    <>
      <section className="sx-panel" style={{ '--fc': FMT[f][2] }}>
        <header className="sx-h"><Png /><h2>{P} · {fName(f, lang)} · {tx(lang, 'views', 'व्यूज़')}</h2>
          <span className="sx-sub">{tx(lang, `${DAYS} days · ${dayLabel(M.start, lang)} – ${dayLabel(M.end, lang)}`, `${DAYS} दिन · ${dayLabel(M.start, lang)} – ${dayLabel(M.end, lang)}`)}</span></header>
        <BigNumbers M={M} metrics={VM} drill={{ channel: P, fmt: f, title: `${P} · ${fName(f, lang)}` }} />
      </section>
      <section className="sx-panel">
        <header className="sx-h"><Png /><h2>{tx(lang, `Every channel · ${fName(f, lang)} views`, `हर चैनल · ${fName(f, lang)} व्यूज़`)}</h2>
          <span className="sx-sub">{tx(lang, 'Sorted from most to least · click a channel to see its videos', 'सबसे ज़्यादा से सबसे कम · वीडियो देखने के लिए चैनल पर क्लिक करें')}</span></header>
        <div className="sx-3 sx-4">
          {VM.map(([k, label, get, show]) => (
            <div key={k}><h3 className="sx-mh">{fName(f, lang)} · {label}</h3>
              <SortedBars title={`${fName(f, lang)} · ${label}`} rows={M.names.map(n => ({ name: n, v: get(M.tot[n]) }))} P={P} color={FMT[f][2]} show={show}
                onPick={n => drill({ metric: k, channel: n, fmt: f, title: `${n} · ${fName(f, lang)}` })} /></div>
          ))}
        </div>
      </section>
      <div className="sx-cols two">
        <section className="sx-panel">
          <header className="sx-h"><Png /><h2>{tx(lang, 'Our views by category', 'कैटेगरी के हिसाब से हमारे व्यूज़')}</h2></header>
          <MiniList P={P} f={f} rows={cats.map(k => ({ k, name: tn[k] || k, v: C[k][P].v, f: { topic: k } }))} />
        </section>
        <section className="sx-panel">
          <header className="sx-h"><Png /><h2>{tx(lang, 'Our views by video length', 'लंबाई के हिसाब से हमारे व्यूज़')}</h2></header>
          <MiniList natural P={P} f={f} rows={lens.map(b => ({ k: b, name: lgName(b, lang), v: L[P][b].v, f: lenF(b), extra: lgName(b, lang) }))} />
        </section>
      </div>
      <h3 style={{ margin: '6px 0 10px' }}>{tx(lang, `Views day by day · every channel · ${fName(f, lang)}`, `दिन-ब-दिन व्यूज़ · हर चैनल · ${fName(f, lang)}`)}</h3>
      <Periods key={'v' + f} M={M} m0="v" />
    </>
  );
}
