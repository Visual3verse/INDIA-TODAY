import React, { useMemo, useState } from 'react';
import { useLang } from '../i18n.jsx';
import { tx } from '../components/Bits.jsx';
import { FMT, FMTS, Periods, catTotals, dayLabel, num } from './YouTube.jsx';
import { ViewVideos, useDrill } from './YtDrill.jsx';
import { savePng } from '../components/Charts.jsx';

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
export const METRICS = lang => [
  ['n', tx(lang, 'Posts', 'पोस्ट'), o => (o?.n ? o.n : null), num],
  ['v', tx(lang, 'Views', 'व्यूज़'), o => (o?.n ? o.v : null), num],
  ['l', tx(lang, 'Likes', 'लाइक'), o => (o?.n ? o.l : null), num],
  ['c', tx(lang, 'Comments', 'कमेंट'), o => (o?.n ? o.c : null), num],
  ['vpp', tx(lang, 'Views per post', 'प्रति पोस्ट व्यूज़'), o => (o ? per(o.v, o.n) : null), num],
  ['lpp', tx(lang, 'Likes per post', 'प्रति पोस्ट लाइक'), o => (o ? per(o.l, o.n) : null), dec],
  ['cpp', tx(lang, 'Comments per post', 'प्रति पोस्ट कमेंट'), o => (o ? per(o.c, o.n) : null), dec],
  ['vpd', tx(lang, 'Views per day', 'प्रति दिन व्यूज़'), o => (o?.n ? o.v / DAYS : null), num],
];
const PERK = new Set(['vpp', 'lpp', 'cpp', 'vpd', 'ppd']);
const exact = (k, v) => (k === 'lpp' || k === 'cpp' || k === 'ppd' ? dec(v) : full(v));

/** Big numbers for Aaj Tak in one format. */
function BigNumbers({ M, compact, drill, metrics }) {
  const { lang } = useLang();
  const o = M.tot[M.P];
  return (
    <>
    <div className={'sx-big' + (compact ? ' compact' : '')}>
      {(metrics || METRICS(lang)).filter(([k]) => !compact || k !== 'vpd').map(([k, label, get, show]) => (
        <div key={k} className={PERK.has(k) ? 'per' : ''}><span>{compact ? label.replace(/ per post/i, ' / post').replace(/^प्रति पोस्ट (.*)$/, '$1 / पोस्ट') : label}</span><b title={exact(k, get(o))}>{compact || PERK.has(k) ? show(get(o)) : full(get(o))}</b></div>
      ))}
    </div>
    {drill && <div className="sx-vv"><ViewVideos f={drill} /></div>}
    </>
  );
}

/** Show Top 5 / 10 / 15 / All and the order, for any list. keep(row) rows always stay visible (Aaj Tak). */
export function useListCtl({ limit0 = 'all', order0 = 'desc', natural = false } = {}) {
  const { lang } = useLang();
  const [limit, setLimit] = useState(limit0);
  const [order, setOrder] = useState(order0);
  const orders = [...(natural ? [['natural', tx(lang, 'Length order', 'लंबाई के क्रम')]] : []),
    ['desc', tx(lang, 'Most first', 'ज़्यादा पहले')], ['asc', tx(lang, 'Least first', 'कम पहले')], ['az', 'A–Z']];
  const ctl = (
    <div className="lc no-export" onClick={e => e.stopPropagation()}>
      <div className="lc-g">{[5, 10, 15, 'all'].map(x => <button key={x} aria-pressed={limit === x} onClick={() => setLimit(x)}>{x === 'all' ? tx(lang, 'All', 'सभी') : tx(lang, `Top ${x}`, `टॉप ${x}`)}</button>)}</div>
      <div className="lc-g">{orders.map(([k, l]) => <button key={k} aria-pressed={order === k} onClick={() => setOrder(k)}>{l}</button>)}</div>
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
    else if (order === 'az') pick = pick.sort((a, b) => String(a.name).localeCompare(String(b.name)));
    else if (order === 'natural') { const pos = new Map(rows.map((r, i) => [r, i])); pick = pick.sort((a, b) => pos.get(a) - pos.get(b)); }
    return { rows: pick, cut: extra.length ? new Set(extra.map(r => r.name)) : new Set(), hidden: ranked.length - top.length };
  };
  return { ctl, apply, limit, order };
}

/** Every channel, sorted from most to least. */
function SortedBars({ rows, P, color, limit, show = num, onPick, controls = true }) {
  const { lang } = useLang();
  const L = useListCtl();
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
      <section className="sx-panel">
        <header className="sx-h"><Png /><h2>{tx(lang, `Every channel · ${fName(f, lang)}`, `हर चैनल · ${fName(f, lang)}`)}</h2>
          <span className="sx-sub">{tx(lang, 'Sorted from most to least · click a channel to see its videos', 'सबसे ज़्यादा से सबसे कम · वीडियो देखने के लिए चैनल पर क्लिक करें')}</span></header>
        <div className="sx-3">
          {METRICS(lang).map(([k, label, get, show]) => (
            <div key={k}><h3 className="sx-mh">{fName(f, lang)} · {label}</h3>
              <SortedBars rows={M.names.map(n => ({ name: n, v: get(M.tot[n]) }))} P={P} color={FMT[f][2]} show={show}
                onPick={n => drill({ channel: n, fmt: f, title: `${n} · ${fName(f, lang)}` })} /></div>
          ))}
        </div>
      </section>
    </>
  );
}

/** Categories in one format: ours sorted, and one click shows every channel in that category. */
export function CategoryNumbers({ M, d, t0 }) {
  const { lang } = useLang();
  const drill = useDrill();
  const f = M.fmt, P = M.P;
  const [by, setBy] = useState('n');
  const [t, setT] = useState(t0 || null);
  const C = useMemo(() => catTotals(d, M.names, f), [d, M.names, f]);
  const tn = Object.fromEntries((d.topic_names || []).map(([k, en, hi]) => [k, lang === 'hi' ? hi : en]));
  const M5 = METRICS(lang), G = Object.fromEntries(M5.map(([k, , get]) => [k, get]));
  const LC = useListCtl();
  const allKeys = Object.keys(C).filter(k => C[k][P].n);
  const keys = LC.apply(allKeys.map(k => ({ k, name: tn[k] || k, v: G[by](C[k][P]) ?? 0 }))).rows.map(r => r.k);
  const max = k => Math.max(1e-9, ...allKeys.map(x => G[k](C[x][P]) ?? 0));
  const sel = t && C[t] ? t : null;
  return (
    <>
      <section className="sx-panel">
        <header className="sx-h"><Png /><h2>{tx(lang, `${P} · ${fName(f, lang)} by category`, `${P} · कैटेगरी के हिसाब से ${fName(f, lang)}`)}</h2>
          <div className="sx-switch"><span>{tx(lang, 'Sort by', 'क्रम')}</span>{METRICS(lang).map(([k, label]) => <button key={k} aria-pressed={by === k} onClick={() => setBy(k)}>{label}</button>)}</div></header>
        <div className="sx-sub" style={{ marginBottom: 8 }}>{tx(lang, 'Click a category to see every channel in it.', 'हर चैनल देखने के लिए कैटेगरी पर क्लिक करें।')}</div>
        {LC.ctl}
        <div className="sx-cats">
          <div className="sx-cat sx-cat-h"><span>{tx(lang, 'Category', 'कैटेगरी')}</span>{METRICS(lang).map(([k, label]) => <span key={k}>{label}</span>)}</div>
          {keys.map(k => (
            <button key={k} className={'sx-cat' + (sel === k ? ' on' : '')} onClick={() => setT(sel === k ? null : k)}>
              <span className="sx-cat-n">{tn[k] || k}</span>
              {M5.map(([m, , get, show]) => (
                <span key={m} className="sx-cell"><i style={{ width: `${(get(C[k][P]) ?? 0) / max(m) * 100}%`, background: FMT[f][2] }} /><b title={exact(m, get(C[k][P]))}>{show(get(C[k][P]))}</b></span>
              ))}
            </button>
          ))}
        </div>
      </section>
      {sel && (
        <section className="sx-panel" id="sx-cat-detail">
          <header className="sx-h"><Png /><h2>{tn[sel]} · {fName(f, lang)}</h2><button className="sx-x" onClick={() => setT(null)}>✕</button></header>
          <BigNumbers M={{ P, tot: { [P]: C[sel][P] } }} drill={{ channel: P, fmt: f, topic: sel, title: `${P} · ${tn[sel]} · ${fName(f, lang)}` }} />
          <div className="sx-3" style={{ marginTop: 14 }}>
            {METRICS(lang).map(([k, label, get, show]) => (
              <div key={k}><h3 className="sx-mh">{tn[sel]} · {label}</h3>
                <SortedBars rows={M.names.map(n => ({ name: n, v: get(C[sel][n]) }))} P={P} color={FMT[f][2]} show={show}
                  onPick={n => drill({ channel: n, fmt: f, topic: sel, title: `${n} · ${tn[sel]} · ${fName(f, lang)}` })} /></div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

/** The dashboard: subscribers, then each format's three numbers and sorted lists, then categories. */
export default function SimpleDashboard({ Ms, d, open }) {
  const { lang } = useLang();
  const drill = useDrill();
  const M0 = Ms.short, P = M0.P;
  const subs = [...M0.names].map(n => ({ name: n, v: M0.info[n].subscribers })).filter(x => x.v);
  return (
    <div className="sx">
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
              <div key={k} className={'hx-n' + (PERK.has(k) ? ' per' : '')}><span title={label}>{PERK.has(k) ? label.replace(/ per post/i, ' / post').replace(/^प्रति पोस्ट (.*)$/, '$1 / पोस्ट') : label}</span><b title={exact(k, get(o))}>{show(get(o))}</b></div>
            );
            return (
              <div key={f} className="hx-card" style={{ '--fc': FMT[f][2] }}>
                <div className="hx-card-h">
                  <button className="hx-name" onClick={() => open(f)}>{fName(f, lang)} <span>→</span></button>
                  <ViewVideos small f={{ channel: P, fmt: f, title: `${P} · ${fName(f, lang)}` }} label={tx(lang, 'Videos ›', 'वीडियो ›')} />
                </div>
                <div className="hx-counts">{ms.filter(([k]) => ['n', 'v', 'l', 'c'].includes(k)).map(cell)}</div>
                <div className="hx-pers">{ms.filter(([k]) => ['vpp', 'lpp', 'cpp'].includes(k)).map(cell)}</div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="sx-cols">
        {FMTS.map(f => {
          const M = Ms[f];
          return (
            <section key={f} className="sx-panel sx-col" style={{ '--fc': FMT[f][2] }}>
              <header className="sx-h"><Png /><h2 style={{ color: FMT[f][2] }}>{fName(f, lang)}</h2><button className="sx-link" onClick={() => open(f)}>{tx(lang, 'Open →', 'खोलें →')}</button></header>
              {METRICS(lang).map(([k, label, get, show]) => (
                <div key={k} className="sx-mini"><h3 className="sx-mh">{fName(f, lang)} · {label}</h3>
                  <SortedBars rows={M.names.map(n => ({ name: n, v: get(M.tot[n]) }))} P={P} color={FMT[f][2]} show={show}
                    onPick={n => drill({ channel: n, fmt: f, title: `${n} · ${fName(f, lang)}` })} /></div>
              ))}
            </section>
          );
        })}
      </div>

      <DashCategories Ms={Ms} d={d} open={open} />
      <DashLengths Ms={Ms} d={d} open={open} />
      <div className="sx-sub">{tx(lang, `Subscribers is the only number for the whole channel. Everything else is counted separately for Shorts, Long videos and Live. Hover a number to see it in full.`,
        `सब्सक्राइबर ही पूरे चैनल का आँकड़ा है। बाकी सब शॉर्ट्स, लंबे वीडियो और लाइव के लिए अलग गिना गया है। पूरा आँकड़ा देखने के लिए नंबर पर माउस ले जाएँ।`)}</div>
      <section className="sx-panel">
        <header className="sx-h"><Png /><h2>{tx(lang, 'Subscribers · every channel', 'सब्सक्राइबर · हर चैनल')}</h2></header>
        <SortedBars rows={subs} P={P} color="#52525B" />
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
                <SortedBars rows={M.names.map(n => ({ name: n, v: get(L[n][sel]) }))} P={P} color={FMT[f][2]} show={show}
                  onPick={n => drill({ channel: n, fmt: f, ...lenF(sel), extra: lgName(sel, lang), title: `${n} · ${lgName(sel, lang)} · ${fName(f, lang)}` })} /></div>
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

function DashCategories({ Ms, d, open }) {
  const { lang } = useLang();
  const [f, setF] = useState('short');
  const [by, setBy] = useState('n');
  const M = Ms[f], P = M.P;
  const drill = useDrill();
  const C = useMemo(() => catTotals(d, M.names, f), [d, M.names, f]);
  const tn = Object.fromEntries((d.topic_names || []).map(([k, en, hi]) => [k, lang === 'hi' ? hi : en]));
  const MS = METRICS(lang).filter(([k]) => k !== 'vpd');
  const [, byLabel, get, show] = MS.find(m => m[0] === by) || MS[0];
  const LC = useListCtl();
  const all = Object.keys(C).filter(k => C[k][P].n).map(k => ({ k, name: tn[k] || k, o: C[k][P], v: get(C[k][P]) ?? 0 }));
  const rows = LC.apply(all).rows;
  const max = Math.max(1e-9, ...all.map(r => r.v));
  const total = rows.reduce((a, r) => a + (r.o.n || 0), 0) || 1;
  return (
    <section className="sx-panel">
      <header className="sx-h"><Png /><h2>{tx(lang, `${P} · ${fName(f, lang)} by category`, `${P} · कैटेगरी के हिसाब से ${fName(f, lang)}`)}</h2>
        <div className="row" style={{ gap: 8 }}><Pick f={f} setF={setF} /><button className="sx-link" onClick={() => open(f, 'categories')}>{tx(lang, 'Open →', 'खोलें →')}</button></div></header>
      <div className="sx-switch sx-sort no-export"><span>{tx(lang, 'Sort by', 'क्रम')}</span>{MS.map(([k, label]) => <button key={k} aria-pressed={by === k} onClick={() => setBy(k)}>{label}</button>)}</div>
      <div style={{ marginTop: 8 }}>{LC.ctl}</div>
      <div className="sx-sub" style={{ margin: '8px 0 10px' }}>{tx(lang, `Sorted by ${byLabel.toLowerCase()}, most first. Click a category for every channel; “Videos ›” lists our videos in it.`,
        `${byLabel} के हिसाब से, सबसे ज़्यादा पहले। हर चैनल के लिए कैटेगरी पर क्लिक करें; “वीडियो ›” उसमें हमारे वीडियो दिखाता है।`)}</div>
      <div className="cg">
        {rows.map((r, i) => (
          <div key={r.k} className="cg-row" role="button" tabIndex={0} onClick={() => open(f, 'categories', null, r.k)} onKeyDown={e => e.key === 'Enter' && open(f, 'categories', null, r.k)}>
            <span className="cg-i">{i + 1}</span>
            <div className="cg-main">
              <div className="cg-top">
                <b className="cg-name">{r.name}</b>
                <span className="cg-share">{tx(lang, `${(r.o.n / total * 100).toFixed(1)}% of our posts`, `हमारी पोस्ट का ${(r.o.n / total * 100).toFixed(1)}%`)}</span>
                <button className="vv small" onClick={e => { e.stopPropagation(); drill({ channel: P, fmt: f, topic: r.k, title: `${P} · ${r.name} · ${fName(f, lang)}` }); }}>{tx(lang, 'Videos ›', 'वीडियो ›')}</button>
              </div>
              <div className="cg-bar"><i style={{ width: `${r.v / max * 100}%`, background: FMT[f][2] }} /><em title={exact(by, r.v)}>{show(r.v)}</em></div>
              <div className="cg-stats">
                {MS.filter(([k]) => k !== by).map(([k, label, g, sh]) => <span key={k}>{label} <b title={exact(k, g(r.o))}>{sh(g(r.o))}</b></span>)}
              </div>
            </div>
          </div>
        ))}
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
          <table className="sx-daily">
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
          </table>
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
              <SortedBars rows={M.names.map(n => ({ name: n, v: get(M.tot[n]) }))} P={P} color={FMT[f][2]} show={show}
                onPick={n => drill({ channel: n, fmt: f, title: `${n} · ${fName(f, lang)}` })} /></div>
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
