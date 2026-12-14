import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { api } from '../api.js';
import { useLang } from '../i18n.jsx';
import { full, monthLabel, pct } from '../format.js';
import DownloadData from '../components/DownloadData.jsx';
import { ChartCard, Legend } from '../components/Charts.jsx';
import { Delta, NoData, tx, nameW, useNarrow } from '../components/Bits.jsx';
import { KPIS, PLATS, median, ranks } from '../analytics.js';
import { OTHER, PLATFORM_COLOR, RED, SERIES, kHelp, kName, kVal, pName, short } from '../labels.js';
import { AX, Rivals, Tip, rankBg } from './Social.jsx';

const CORE4 = ['followers', 'engagement', 'views', 'posts'];
const growth = (a, b) => (a === null || a === undefined || b === null || b === undefined || !a ? null : Math.round((b - a) / a * 1000) / 10);
const firstLast = arr => {
  const xs = arr.map((v, i) => [i, v]).filter(([, v]) => v !== null && v !== undefined);
  return xs.length ? { first: xs[0][1], last: xs[xs.length - 1][1], fi: xs[0][0], li: xs[xs.length - 1][0] } : null;
};

/** Trends over time: our channel against its competitors, month by month, one platform at a time. No sums. */
export default function Trends({ meta, segKey, view }) {
  const { lang } = useLang();
  const [model, setModel] = useState(null);
  const [on, setOn] = useState(null);
  const [span, setSpan] = useState(null);           // [from index, to index]
  const [k, setK] = useState('followers');
  const p = PLATS.find(x => x.toLowerCase() === String(view || '').toLowerCase()) || 'Facebook';

  useEffect(() => {
    api(`/api/analysis/trends?key=${segKey}`).then(m => {
      setModel(m);
      if (!m.empty) {
        setOn(new Set(m.channels.filter(n => n !== m.primary)));
        setSpan([Math.max(0, m.months.length - 12), m.months.length - 1]);
      }
    });
  }, [segKey]);

  const T = useMemo(() => {
    if (!model || model.empty || !on || !span) return null;
    const P = model.primary;
    const names = model.channels.filter(n => n === P || on.has(n));
    const idx = model.months.map((_, i) => i).filter(i => i >= span[0] && i <= span[1]);
    const v = (n, kk, i) => model.values[n]?.[p]?.[kk]?.[i] ?? null;
    const series = (n, kk) => idx.map(i => v(n, kk, i));
    const rankAt = (kk, i) => ranks(names, n => v(n, kk, i));
    const out = {};
    KPIS.forEach(kk => {
      const us = series(P, kk);
      const fl = firstLast(us);
      const r0 = fl ? rankAt(kk, idx[fl.fi]) : null, r1 = fl ? rankAt(kk, idx[fl.li]) : null;
      const rivalsGrowth = names.filter(n => n !== P).map(n => { const f = firstLast(series(n, kk)); return f && f.li > f.fi ? growth(f.first, f.last) : null; });
      const league = names.map(n => {
        const f = firstLast(series(n, kk));
        return { name: n, primary: n === P, first: f?.first ?? null, last: f?.last ?? null, growth: f && f.li > f.fi ? growth(f.first, f.last) : null };
      }).filter(x => x.growth !== null).sort((a, b) => b.growth - a.growth);
      out[kk] = {
        us, fl, growth: fl && fl.li > fl.fi ? growth(fl.first, fl.last) : null,
        rankStart: r0?.map[P] ?? null, rankEnd: r1?.map[P] ?? null, ofEnd: r1?.of ?? 0,
        mktGrowth: median(rivalsGrowth), league,
        ranks: idx.map(i => rankAt(kk, i).map[P] ?? null),
        rankOf: idx.map(i => rankAt(kk, i).of),
        medians: idx.map(i => median(names.filter(n => n !== P).map(n => v(n, kk, i)))),
        leaders: idx.map(i => { const r = rankAt(kk, i); const n = Object.keys(r.map).find(x => r.map[x] === 1); return n ? { name: n, value: v(n, kk, i) } : null; }),
      };
    });
    return { P, names, idx, v, series, cells: out };
  }, [model, on, span, p]);

  if (meta && !meta.months.length) return <NoData />;
  if (!model) return <div className="loading">…</div>;
  if (model.empty) return <NoData />;
  if (!T) return <div className="loading">…</div>;
  const { P, idx } = T;
  const months = idx.map(i => model.months[i]);
  const segName = lang === 'hi' ? model.name_hi : model.name_en;
  const n = model.months.length;
  const enough = idx.length > 1;

  const flat = () => T.names.flatMap(ch => idx.flatMap(i => KPIS.map(kk => ({
    Month: model.months[i].slice(0, 7), Channel: ch, 'Our channel': ch === P ? 'yes' : '', Platform: p, Measure: kName(kk, 'en'), Value: T.v(ch, kk, i),
  }))));
  const setLast = c => setSpan([Math.max(0, n - c), n - 1]);

  return (
    <>
      <div className="banner" style={{ borderLeftColor: PLATFORM_COLOR[p] }}>
        <div>
          <div className="banner-eyebrow">{tx(lang, 'India Today Group · Trends over time', 'इंडिया टुडे ग्रुप · समय के साथ रुझान')}
            <span className="banner-plat" style={{ background: PLATFORM_COLOR[p] }}>{pName(p, lang)}</span></div>
          <h1 className="banner-title">{tx(lang, 'Social Media Analysis', 'सोशल मीडिया विश्लेषण')}</h1>
          <div className="banner-sub">
            <b>{short(P)}</b> {tx(lang, 'vs', 'बनाम')} {T.names.length - 1} {tx(lang, `${segName} competitors`, `${segName} प्रतिस्पर्धी`)} ·{' '}
            <b>{monthLabel(months[0], lang)} – {monthLabel(months[months.length - 1], lang)}</b> ({idx.length} {tx(lang, 'months', 'महीने')})
          </div>
        </div>
        <div className="actions banner-actions">
          <DownloadData name={`social_media_trends_${short(P).replace(/[^a-z0-9]+/gi, '_')}_${p.toLowerCase()}`} rows={flat} />
        </div>
      </div>

      {/* comparison + platform */}
      <nav className="plattabs" aria-label="Comparison" style={{ '--pc': PLATFORM_COLOR[p] }}>
        {(meta.segments || []).map(s => (
          <a key={s.key} href={`#/trends/${s.key}/${p.toLowerCase()}`} className={s.key === segKey ? 'on' : ''}>
            <i />{short(s.primary)}<span className="small" style={{ fontWeight: 600, opacity: 0.75 }}>{lang === 'hi' ? s.name_hi : s.name_en}</span>
          </a>
        ))}
      </nav>
      <nav className="plattabs" aria-label="Platform" style={{ borderBottomWidth: 1 }}>
        {PLATS.map(x => (
          <a key={x} href={`#/trends/${segKey}/${x.toLowerCase()}`} className={x === p ? 'on' : ''} style={{ '--pc': PLATFORM_COLOR[x] }}>
            <i />{pName(x, lang)}
          </a>
        ))}
      </nav>

      {/* period */}
      <div className="card" style={{ padding: '12px 16px', marginBottom: 16 }}>
        <div className="row" style={{ alignItems: 'center', gap: 8 }}>
          <span className="field" style={{ marginRight: 4 }}>{tx(lang, 'Period', 'अवधि')}</span>
          {[3, 6, 12].filter(c => c < n).map(c => (
            <button key={c} className={'chip' + (span[0] === n - c && span[1] === n - 1 ? ' on' : '')} onClick={() => setLast(c)}>
              {tx(lang, `Last ${c} months`, `पिछले ${c} महीने`)}</button>
          ))}
          <button className={'chip' + (span[0] === 0 && span[1] === n - 1 ? ' on' : '')} onClick={() => setSpan([0, n - 1])}>
            {tx(lang, `All ${n} months`, `सभी ${n} महीने`)}</button>
          <span className="muted small" style={{ marginLeft: 12 }}>{tx(lang, 'From', 'से')}</span>
          <select value={span[0]} onChange={e => setSpan([Math.min(+e.target.value, span[1]), span[1]])}>
            {model.months.map((m, i) => <option key={m} value={i}>{monthLabel(m, lang)}</option>)}</select>
          <span className="muted small">{tx(lang, 'to', 'तक')}</span>
          <select value={span[1]} onChange={e => setSpan([span[0], Math.max(+e.target.value, span[0])])}>
            {model.months.map((m, i) => <option key={m} value={i}>{monthLabel(m, lang)}</option>)}</select>
        </div>
      </div>

      <Rivals model={model} on={on} setOn={setOn} />

      {!enough && (
        <div className="notice" style={{ marginBottom: 16 }}>
          {tx(lang, `Trends need at least two approved months in the period. Approved so far: ${n}. Upload and approve more months (6, 12 or more) to see growth, rank changes and momentum.`,
            `रुझान के लिए अवधि में कम से कम दो मंज़ूर महीने चाहिए। अभी मंज़ूर: ${n}। बढ़त, रैंक में बदलाव और रफ़्तार देखने के लिए और महीने (6, 12 या ज़्यादा) अपलोड और मंज़ूर करें।`)}
        </div>
      )}

      {/* tiles */}
      <div className="grid g4">
        {CORE4.map((kk, i) => <TrendTile key={kk} kk={kk} c={T.cells[kk]} months={months} lead={i === 0} tint={PLATFORM_COLOR[p]} />)}
      </div>

      {enough && <Findings T={T} p={p} />}

      <div className="grid g2" style={{ marginTop: 16 }}>
        <ValueLines model={model} T={T} months={months} k={k} setK={setK} p={p} />
        <IndexLines T={T} months={months} k={k} />
        <RankLines T={T} months={months} />
        <GrowthLeague T={T} k={k} p={p} months={months} />
        <GapLines T={T} months={months} k={k} />
      </div>

      <MonthTable T={T} months={months} k={k} setK={setK} p={p} />
    </>
  );
}

function MeasureSelect({ k, setK }) {
  const { lang } = useLang();
  return <select value={k} onChange={e => setK(e.target.value)} aria-label="Measure">
    {KPIS.map(x => <option key={x} value={x}>{kName(x, lang)}</option>)}</select>;
}

function TrendTile({ kk, c, months, lead, tint }) {
  const { lang } = useLang();
  const last = c.fl?.last ?? null;
  const data = c.us.map((v, i) => ({ m: months[i], v, med: c.medians[i] }));
  return (
    <div className={'kpi' + (lead ? ' lead' : '')} style={{ borderTopColor: tint }} title={kHelp(kk, lang)}>
      <div className="kpi-label">{kName(kk, lang)}</div>
      <div className="kpi-value">{kVal(kk, last, lang)}</div>
      <div className="kpi-row">
        {c.growth !== null ? <>{tx(lang, 'Over the period', 'इस अवधि में')}: <Delta v={c.growth} /></> : <span className="muted">{tx(lang, 'Growth needs 2+ months', 'बढ़त के लिए 2+ महीने')}</span>}
      </div>
      {c.mktGrowth !== null && <div className="kpi-row">{tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी')}: <Delta v={c.mktGrowth} /></div>}
      <div className="row" style={{ gap: 6, marginTop: 6, alignItems: 'center' }}>
        <span className="muted small">{tx(lang, 'Rank', 'रैंक')}</span>
        {c.rankStart !== null && c.fl && c.fl.li > c.fl.fi && <><span className="rankcell" style={rankBg(c.rankStart, c.ofEnd)}>#{c.rankStart}</span><span className="muted">→</span></>}
        <span className="rankcell" style={rankBg(c.rankEnd, c.ofEnd)}>{c.rankEnd ? '#' + c.rankEnd : '–'}</span>
        <span className="muted small">/ {c.ofEnd}</span>
      </div>
      {data.length > 1 && (
        <div style={{ height: 46, marginTop: 6 }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 4, right: 4, left: 4, bottom: 4 }}>
              <YAxis hide domain={['auto', 'auto']} />
              <Line dataKey="med" stroke="#A1A1AA" strokeWidth={1.5} strokeDasharray="3 3" dot={false} isAnimationActive={false} connectNulls />
              <Line dataKey="v" stroke={RED} strokeWidth={2.5} dot={false} isAnimationActive={false} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

function Findings({ T, p }) {
  const { lang } = useLang();
  const P = short(T.P), pl = pName(p, lang);
  const items = [];
  CORE4.forEach(kk => {
    const c = T.cells[kk], m = kName(kk, lang), ml = m.toLowerCase();
    if (c.growth !== null && c.mktGrowth !== null) {
      const ahead = c.growth >= c.mktGrowth;
      items.push({ tone: ahead ? 'win' : 'act', w: Math.abs(c.growth - c.mktGrowth),
        text: tx(lang, `${pl} ${ml}: ${P} ${pct(c.growth)} vs ${pct(c.mktGrowth)} for the typical competitor${ahead ? '.' : '. We are growing slower than the market.'}`,
          `${pl} ${m}: ${P} ${pct(c.growth)}, आम प्रतिस्पर्धी ${pct(c.mktGrowth)}${ahead ? '।' : '। हम बाज़ार से धीमे बढ़ रहे हैं।'}`) });
    }
    if (c.rankStart && c.rankEnd && c.rankStart !== c.rankEnd) {
      const up = c.rankEnd < c.rankStart;
      items.push({ tone: up ? 'win' : 'act', w: 100 + Math.abs(c.rankStart - c.rankEnd) * 10,
        text: tx(lang, `${pl} ${ml}: rank ${up ? 'up' : 'down'} from #${c.rankStart} to #${c.rankEnd}.`,
          `${pl} ${m}: रैंक #${c.rankStart} से #${c.rankEnd} ${up ? '(ऊपर)' : '(नीचे)'}।`) });
    }
    const fastest = c.league.find(x => !x.primary);
    if (fastest && c.growth !== null && fastest.growth > c.growth + 5) {
      items.push({ tone: 'watch', w: fastest.growth - c.growth,
        text: tx(lang, `Fastest-growing on ${pl} ${ml}: ${short(fastest.name)} ${pct(fastest.growth)} (us ${pct(c.growth)}).`,
          `${pl} ${m} में सबसे तेज़: ${short(fastest.name)} ${pct(fastest.growth)} (हम ${pct(c.growth)})।`) });
    }
  });
  const pick = t => items.filter(x => x.tone === t).sort((a, b) => b.w - a.w).slice(0, 5);
  const box = (t, title, color, icon) => (
    <div className="card" style={{ borderTop: `3px solid ${color}` }}>
      <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="tag" style={{ background: color }}>{icon}</span>{title}</h3>
      <ul className="insights">{pick(t).length ? pick(t).map((x, i) => <li key={i}>{x.text}</li>) : <li className="muted">{tx(lang, 'Nothing here for this period.', 'इस अवधि में कुछ नहीं।')}</li>}</ul>
    </div>
  );
  return (
    <div className="grid g3" style={{ marginTop: 16 }}>
      {box('win', tx(lang, 'Gaining', 'बढ़त'), 'var(--green)', '▲')}
      {box('watch', tx(lang, 'Rivals to watch', 'इन पर नज़र रखें'), 'var(--ink)', '◆')}
      {box('act', tx(lang, 'Losing ground', 'पिछड़ रहे हैं'), 'var(--red)', '!')}
    </div>
  );
}

/** Our value and the top 4 competitors, month by month, plus the typical rival (dashed). */
function ValueLines({ model, T, months, k, setK, p }) {
  const { lang } = useLang();
  const c = T.cells[k];
  const lastI = T.idx[T.idx.length - 1];
  const top = T.names.filter(n => n !== T.P).map(n => [n, T.v(n, k, lastI)]).filter(([, v]) => v !== null)
    .sort((a, b) => b[1] - a[1]).slice(0, 4).map(([n]) => n);
  const series = [T.P, ...top];
  const colors = series.map((n, i) => (n === T.P ? RED : SERIES[(i - 1) % SERIES.length]));
  const data = months.map((m, j) => Object.fromEntries([['month', monthLabel(m, lang)], ['median', c.medians[j]],
    ...series.map(n => [n, T.v(n, k, T.idx[j])])]));
  return (
    <ChartCard className="span2" title={`${pName(p, lang)} · ${kName(k, lang)} ${tx(lang, 'month by month', 'महीने दर महीने')}`}
      sub={tx(lang, 'Our channel (red), the 4 biggest competitors now, and the typical (median) competitor (dashed).',
        'हमारा चैनल (लाल), अभी के 4 सबसे बड़े प्रतिस्पर्धी, और आम (मीडियन) प्रतिस्पर्धी (डैश)।')}
      right={<MeasureSelect k={k} setK={setK} />}
      legend={<Legend items={[...series.map((n, i) => ({ label: short(n), color: colors[i], line: true })), { label: tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी'), color: OTHER, line: true }]} />}
      table={{ cols: [{ key: 'month', label: tx(lang, 'Month', 'महीना') }, ...series.map(n => ({ key: n, label: short(n), num: true, fmt: v => full(v) })),
        { key: 'median', label: tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी'), num: true, fmt: v => full(v) }], rows: data }}>
      <ResponsiveContainer width="100%" height={320}>
        <LineChart data={data} margin={{ top: 10, right: 24, left: 8, bottom: 4 }}>
          <CartesianGrid vertical={false} stroke="#EEEEEE" />
          <XAxis dataKey="month" tick={AX} tickLine={false} padding={{ left: 20, right: 20 }} />
          <YAxis tick={AX} tickFormatter={v => kVal(k, v, lang)} axisLine={false} tickLine={false} width={70} />
          <Tooltip content={<Tip render={pl => (<><div className="tt-title">{pl[0].payload.month}</div>
            {[...pl].sort((a, b) => (b.value || 0) - (a.value || 0)).map(x => <div className="tt-row" key={x.dataKey}>
              <span><i style={{ background: x.color }} />{x.dataKey === 'median' ? tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी') : short(x.dataKey)}</span><b>{kVal(k, x.value, lang)}</b></div>)}</>)} />} />
          <Line dataKey="median" stroke={OTHER} strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} connectNulls />
          {series.map((n, i) => <Line key={n} dataKey={n} stroke={colors[i]} strokeWidth={n === T.P ? 3.5 : 2} isAnimationActive={false} connectNulls
            dot={{ r: n === T.P ? 4.5 : 3, fill: colors[i], stroke: '#fff', strokeWidth: 2 }} />)}
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

/** Growth on one scale: every line starts at 100 in the first month. */
function IndexLines({ T, months, k }) {
  const { lang } = useLang();
  const c = T.cells[k];
  const base = (arr) => { const f = arr.find(v => v !== null && v !== undefined); return arr.map(v => (v === null || v === undefined || !f ? null : Math.round(v / f * 1000) / 10)); };
  const us = base(c.us), med = base(c.medians);
  const leaderName = c.leaders[c.leaders.length - 1]?.name;
  const lead = leaderName && leaderName !== T.P ? base(T.series(leaderName, k)) : null;
  const data = months.map((m, j) => ({ month: monthLabel(m, lang), us: us[j], med: med[j], lead: lead ? lead[j] : null }));
  return (
    <ChartCard title={tx(lang, `${kName(k, lang)}: growth index`, `${kName(k, lang)}: बढ़त सूचकांक`)}
      sub={tx(lang, 'First month = 100, so channels of any size can be compared. 120 = 20% higher than at the start.',
        'पहला महीना = 100, ताकि किसी भी आकार के चैनल की तुलना हो सके। 120 = शुरुआत से 20% ज़्यादा।')}
      legend={<Legend items={[{ label: short(T.P), color: RED, line: true }, { label: tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी'), color: OTHER, line: true },
        ...(lead ? [{ label: `${short(leaderName)} (#1)`, color: '#111', line: true }] : [])]} />}
      table={{ cols: [{ key: 'month', label: tx(lang, 'Month', 'महीना') }, { key: 'us', label: short(T.P), num: true },
        { key: 'med', label: tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी'), num: true }, ...(lead ? [{ key: 'lead', label: short(leaderName), num: true }] : [])], rows: data }}>
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={data} margin={{ top: 10, right: 20, left: 0, bottom: 4 }}>
          <CartesianGrid vertical={false} stroke="#EEEEEE" />
          <XAxis dataKey="month" tick={AX} tickLine={false} padding={{ left: 16, right: 16 }} />
          <YAxis tick={AX} axisLine={false} tickLine={false} width={44} domain={['auto', 'auto']} />
          <ReferenceLine y={100} stroke="#111" strokeDasharray="3 3" />
          <Tooltip content={<Tip render={pl => (<><div className="tt-title">{pl[0].payload.month}</div>
            {pl.map(x => <div className="tt-row" key={x.dataKey}><span><i style={{ background: x.color }} />
              {x.dataKey === 'us' ? short(T.P) : x.dataKey === 'med' ? tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी') : short(leaderName)}</span><b>{x.value}</b></div>)}</>)} />} />
          <Line dataKey="med" stroke={OTHER} strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} connectNulls />
          {lead && <Line dataKey="lead" stroke="#111" strokeWidth={2} dot={{ r: 3, fill: '#111', stroke: '#fff', strokeWidth: 2 }} isAnimationActive={false} connectNulls />}
          <Line dataKey="us" stroke={RED} strokeWidth={3.5} dot={{ r: 4.5, fill: RED, stroke: '#fff', strokeWidth: 2 }} isAnimationActive={false} connectNulls />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

/** Our rank each month on the four main measures. #1 at the top. */
function RankLines({ T, months }) {
  const { lang } = useLang();
  const maxOf = Math.max(2, ...CORE4.flatMap(kk => T.cells[kk].rankOf));
  const data = months.map((m, j) => Object.fromEntries([['month', monthLabel(m, lang)], ...CORE4.map(kk => [kk, T.cells[kk].ranks[j]])]));
  return (
    <ChartCard title={tx(lang, `${short(T.P)}: rank over time`, `${short(T.P)}: समय के साथ रैंक`)}
      sub={tx(lang, 'Our position among the channels selected, each month. #1 is at the top.', 'हर महीने चुने गए चैनलों में हमारी जगह। #1 सबसे ऊपर।')}
      legend={<Legend items={CORE4.map((kk, i) => ({ label: kName(kk, lang), color: SERIES[i], line: true }))} />}
      table={{ cols: [{ key: 'month', label: tx(lang, 'Month', 'महीना') }, ...CORE4.map(kk => ({ key: kk, label: kName(kk, lang), num: true, fmt: v => (v ? `#${v}` : '–') }))], rows: data }}>
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={data} margin={{ top: 10, right: 20, left: 0, bottom: 4 }}>
          <CartesianGrid vertical={false} stroke="#EEEEEE" />
          <XAxis dataKey="month" tick={AX} tickLine={false} padding={{ left: 16, right: 16 }} />
          <YAxis reversed domain={[1, maxOf]} allowDecimals={false} tick={AX} tickFormatter={v => `#${v}`} axisLine={false} tickLine={false} width={40} />
          <Tooltip content={<Tip render={pl => (<><div className="tt-title">{pl[0].payload.month}</div>
            {pl.map(x => <div className="tt-row" key={x.dataKey}><span><i style={{ background: x.color }} />{kName(x.dataKey, lang)}</span><b>#{x.value}</b></div>)}</>)} />} />
          {CORE4.map((kk, i) => <Line key={kk} dataKey={kk} stroke={SERIES[i]} strokeWidth={2.5} isAnimationActive={false} connectNulls
            dot={{ r: 4, fill: SERIES[i], stroke: '#fff', strokeWidth: 2 }} />)}
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

/** Every channel's growth over the period on one measure. */
function GrowthLeague({ T, k, p, months }) {
  const { lang } = useLang();
  const narrow = useNarrow();
  const rows = T.cells[k].league.map((x, i) => ({ ...x, label: `${i + 1}. ${short(x.name)}` }));
  return (
    <ChartCard title={tx(lang, `${kName(k, lang)}: who grew fastest`, `${kName(k, lang)}: सबसे तेज़ कौन बढ़ा`)}
      sub={tx(lang, `Change from ${monthLabel(months[0], lang)} to ${monthLabel(months[months.length - 1], lang)}, every channel. Red = us.`,
        `${monthLabel(months[0], lang)} से ${monthLabel(months[months.length - 1], lang)} तक बदलाव, हर चैनल। लाल = हम।`)}
      table={{ cols: [{ key: 'label', label: tx(lang, 'Channel', 'चैनल') }, { key: 'first', label: tx(lang, 'Start', 'शुरुआत'), num: true, fmt: v => full(v) },
        { key: 'last', label: tx(lang, 'End', 'अंत'), num: true, fmt: v => full(v) }, { key: 'growth', label: tx(lang, 'Change', 'बदलाव'), num: true, fmt: v => pct(v) }],
        rows: rows.map(r => ({ ...r, _ours: r.primary })) }}>
      {rows.length ? (
        <ResponsiveContainer width="100%" height={Math.max(160, rows.length * 22 + 30)}>
          <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 56, left: 4, bottom: 4 }} barCategoryGap={4}>
            <CartesianGrid horizontal={false} stroke="#EEEEEE" />
            <XAxis type="number" tick={AX} tickFormatter={v => `${v}%`} />
            <YAxis type="category" dataKey="label" width={nameW(narrow, 160)} interval={0} axisLine={false} tickLine={false}
              tick={pr => (<text x={pr.x - 6} y={pr.y} dy={4} textAnchor="end" fontSize={12} fontWeight={rows[pr.index]?.primary ? 900 : 600}
                fill={rows[pr.index]?.primary ? RED : '#3F3F46'}>{pr.payload.value}</text>)} />
            <ReferenceLine x={0} stroke="#111" />
            <Tooltip cursor={{ fill: '#F3F3F4' }} content={<Tip render={([x]) => (<><div className="tt-title">{x.payload.name}</div>
              <div className="tt-row"><span>{tx(lang, 'Start', 'शुरुआत')}</span><b>{full(x.payload.first)}</b></div>
              <div className="tt-row"><span>{tx(lang, 'End', 'अंत')}</span><b>{full(x.payload.last)}</b></div>
              <div className="tt-row"><span>{tx(lang, 'Change', 'बदलाव')}</span><b>{pct(x.payload.growth)}</b></div></>)} />} />
            <Bar dataKey="growth" maxBarSize={14} radius={2} isAnimationActive={false}>
              {rows.map(r => <Cell key={r.name} fill={r.primary ? RED : PLATFORM_COLOR[p]} fillOpacity={r.primary ? 1 : 0.55} />)}
              <LabelList dataKey="growth" content={({ x, y, width, height, value, index }) => (rows[index].primary || index === 0) ? (
                <text x={value >= 0 ? x + width + 5 : x + width - 5} y={y + height / 2} dy={4} fontSize={11.5} fontWeight={800}
                  textAnchor={value >= 0 ? 'start' : 'end'} fill="#111">{pct(value)}</text>) : null} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      ) : <p className="muted">{tx(lang, 'Needs at least two months.', 'कम से कम दो महीने चाहिए।')}</p>}
    </ChartCard>
  );
}

/** Month by month for our channel on one measure: value, change, rank, leader, gap. */
function MonthTable({ T, months, k, setK, p }) {
  const { lang } = useLang();
  const c = T.cells[k];
  const rows = months.map((m, j) => {
    const v = c.us[j], prevV = j ? c.us[j - 1] : null, L = c.leaders[j];
    return { m, v, mom: j ? growth(prevV, v) : null, rank: c.ranks[j], of: c.rankOf[j], leader: L?.name, lv: L?.value,
      gap: L && L.name !== T.P && v ? growth(v, L.value) : null, med: c.medians[j] };
  });
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <div className="card-head">
        <div>
          <h3>{tx(lang, `${pName(p, lang)} · ${kName(k, lang)}: month by month`, `${pName(p, lang)} · ${kName(k, lang)}: महीने दर महीने`)}</h3>
          <div className="card-sub">{tx(lang, 'Our value, change from the month before, our rank, the #1 channel and how far ahead it is.',
            'हमारा आँकड़ा, पिछले महीने से बदलाव, हमारी रैंक, नंबर 1 चैनल और वह कितना आगे है।')}</div>
        </div>
        <MeasureSelect k={k} setK={setK} />
      </div>
      <div className="table-wrap" style={{ maxHeight: 'none' }}>
        <table>
          <thead><tr>
            <th>{tx(lang, 'Month', 'महीना')}</th><th className="n">{short(T.P)}</th><th className="n">{tx(lang, 'vs month before', 'पिछले महीने से')}</th>
            <th className="n">{tx(lang, 'Rank', 'रैंक')}</th><th>{tx(lang, '#1 channel', 'नंबर 1 चैनल')}</th><th className="n">{tx(lang, '#1 value', 'नंबर 1 का आँकड़ा')}</th>
            <th className="n">{tx(lang, '#1 is ahead by', 'नंबर 1 कितना आगे')}</th><th className="n">{tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी')}</th>
          </tr></thead>
          <tbody>
            {[...rows].reverse().map(r => (
              <tr key={r.m}>
                <td><b>{monthLabel(r.m, lang)}</b></td>
                <td className="n" title={full(r.v)}><b>{kVal(k, r.v, lang)}</b></td>
                <td className="n">{r.mom !== null ? <Delta v={r.mom} /> : '–'}</td>
                <td className="n"><span className="rankcell" style={rankBg(r.rank, r.of)}>{r.rank ? '#' + r.rank : '–'}</span> <span className="muted small">/ {r.of}</span></td>
                <td>{r.leader ? (r.leader === T.P ? <b style={{ color: RED }}>{short(r.leader)}</b> : short(r.leader)) : '–'}</td>
                <td className="n">{kVal(k, r.lv, lang)}</td>
                <td className="n">{r.gap !== null ? `+${r.gap}%` : r.leader === T.P ? tx(lang, 'we are #1', 'हम नंबर 1') : '–'}</td>
                <td className="n">{kVal(k, r.med, lang)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Our value as a % of the #1 channel each month (100% = we are #1), and the typical rival the same way. */
function GapLines({ T, months, k }) {
  const { lang } = useLang();
  const c = T.cells[k];
  const data = months.map((m, j) => {
    const L = c.leaders[j]?.value;
    return { month: monthLabel(m, lang), us: L && c.us[j] !== null ? Math.round(c.us[j] / L * 1000) / 10 : null,
      med: L && c.medians[j] !== null ? Math.round(c.medians[j] / L * 1000) / 10 : null, leader: c.leaders[j]?.name };
  });
  return (
    <ChartCard title={tx(lang, `${kName(k, lang)}: distance to #1`, `${kName(k, lang)}: नंबर 1 से दूरी`)}
      sub={tx(lang, 'Our value as a share of the #1 channel each month. 100% = we are #1. A rising line = closing the gap.',
        'हर महीने नंबर 1 चैनल के मुक़ाबले हमारा आँकड़ा। 100% = हम नंबर 1। ऊपर जाती लाइन = अंतर कम हो रहा है।')}
      legend={<Legend items={[{ label: short(T.P), color: RED, line: true }, { label: tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी'), color: OTHER, line: true }]} />}
      table={{ cols: [{ key: 'month', label: tx(lang, 'Month', 'महीना') }, { key: 'leader', label: tx(lang, '#1 channel', 'नंबर 1 चैनल'), fmt: v => short(v) },
        { key: 'us', label: short(T.P), num: true, fmt: v => (v === null ? '–' : `${v}%`) }, { key: 'med', label: tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी'), num: true, fmt: v => (v === null ? '–' : `${v}%`) }], rows: data }}>
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={data} margin={{ top: 10, right: 20, left: 0, bottom: 4 }}>
          <CartesianGrid vertical={false} stroke="#EEEEEE" />
          <XAxis dataKey="month" tick={AX} tickLine={false} padding={{ left: 16, right: 16 }} />
          <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={AX} tickFormatter={v => `${v}%`} axisLine={false} tickLine={false} width={44} />
          <ReferenceLine y={100} stroke="#111" strokeDasharray="3 3" />
          <Tooltip content={<Tip render={pl => (<><div className="tt-title">{pl[0].payload.month} · #1 {short(pl[0].payload.leader)}</div>
            {pl.map(x => <div className="tt-row" key={x.dataKey}><span><i style={{ background: x.color }} />
              {x.dataKey === 'us' ? short(T.P) : tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी')}</span><b>{x.value}%</b></div>)}</>)} />} />
          <Line dataKey="med" stroke={OTHER} strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} connectNulls />
          <Line dataKey="us" stroke={RED} strokeWidth={3.5} dot={{ r: 4.5, fill: RED, stroke: '#fff', strokeWidth: 2 }} isAnimationActive={false} connectNulls />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
