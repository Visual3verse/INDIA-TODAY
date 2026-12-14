import React, { useRef, useState } from 'react';
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { useLang } from '../i18n.jsx';
import { compact, full, monthLabel, pct, stamp } from '../format.js';
import { OTHER, PLATFORM_COLOR, RED, SERIES, mName, pName, short, val } from '../labels.js';

const AX = { fontSize: 11.5, fill: '#6B7280' };
const tx = (lang, en, hi) => (lang === 'hi' ? hi : en);

/** Card with a title, an optional legend, and a Chart / Table switch. */
export function ChartCard({ title, sub, legend, table, children, className = '', right }) {
  const { lang } = useLang();
  const [view, setView] = useState('chart');
  const ref = useRef(null);
  return (
    <div className={'card ' + className} ref={ref}>
      <div className="card-head">
        <div><h3>{title}</h3>{sub && <div className="card-sub">{sub}</div>}</div>
        <div className="row card-tools" style={{ flexWrap: 'nowrap' }}>
          {right}
          {table && (
            <div className="seg" role="group" aria-label="View">
              <button aria-pressed={view === 'chart'} onClick={() => setView('chart')}>{tx(lang, 'Chart', 'चार्ट')}</button>
              <button aria-pressed={view === 'table'} onClick={() => setView('table')}>{tx(lang, 'Table', 'टेबल')}</button>
            </div>
          )}
          <button className="btn small ghost no-export" title={tx(lang, 'Download this chart as a picture (PNG)', 'यह चार्ट तस्वीर (PNG) के रूप में डाउनलोड करें')}
            onClick={() => savePng(ref.current, title)}>⤓ PNG</button>
        </div>
      </div>
      {view === 'chart' ? <>{legend}{children}</> : <SimpleTable {...table} />}
    </div>
  );
}

/** Save a card (title, legend, chart) as a PNG. Everything happens in the browser. */
export async function savePng(node, title) {
  if (!node) return;
  const { toPng } = await import('html-to-image');
  const url = await toPng(node, {
    backgroundColor: '#ffffff', pixelRatio: 2, cacheBust: true,
    filter: el => !(el.classList && (el.classList.contains('no-export') || el.classList.contains('seg'))),
  });
  const a = document.createElement('a');
  a.href = url;
  a.download = `${String(title || 'chart').replace(/[^a-z0-9\u0900-\u097F]+/gi, '_').replace(/^_|_$/g, '').toLowerCase()}_${stamp()}.png`;
  a.click();
}

export function SimpleTable({ cols, rows }) {
  return (
    <div className="table-wrap" style={{ maxHeight: 420 }}>
      <table>
        <thead><tr>{cols.map(c => <th key={c.key} className={c.num ? 'n' : ''}>{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={r._ours ? 'ours' : ''}>
              {cols.map(c => <td key={c.key} className={c.num ? 'n' : ''}>{c.fmt ? c.fmt(r[c.key], r) : r[c.key] ?? '–'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Legend({ items }) {
  return (
    <div className="chart-legend">
      {items.map(it => <span key={it.label}><i className={it.line ? 'line' : ''} style={{ background: it.color }} />{it.label}</span>)}
    </div>
  );
}

function Tip({ active, payload, render }) {
  if (!active || !payload?.length) return null;
  return <div className="tt">{render(payload)}</div>;
}

/** Ranked horizontal bars: our channel red, others grey. */
export function RankBars({ rows, measure }) {
  const { lang } = useLang();
  const data = rows.filter(r => r.value !== null).map(r => ({ ...r, label: short(r.name) }));
  const h = Math.max(160, data.length * 30 + 30);
  return (
    <ResponsiveContainer width="100%" height={h}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 70, left: 8, bottom: 4 }} barCategoryGap={6}>
        <CartesianGrid horizontal={false} stroke="#EEEEEE" />
        <XAxis type="number" tick={AX} tickFormatter={v => val(measure, v, lang)} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="label" width={170} tick={p => (
          <text x={p.x - 6} y={p.y} dy={4} textAnchor="end" fontSize={12.5}
            fontWeight={data[p.index]?.primary ? 900 : 600} fill={data[p.index]?.primary ? RED : '#3F3F46'}>
            {`${data[p.index]?.rank ?? ''}. ${p.payload.value}`}
          </text>)} axisLine={false} tickLine={false} interval={0} />
        <Tooltip cursor={{ fill: '#F3F3F4' }} content={<Tip render={([p]) => {
          const r = p.payload;
          return (<>
            <div className="tt-title">{r.name}</div>
            <div className="tt-row"><span>{mName(measure, lang)}</span><b>{full(r.value)}</b></div>
            <div className="tt-row"><span>{tx(lang, 'Rank', 'रैंक')}</span><b>#{r.rank}</b></div>
            {r.change_pct !== null && r.change_pct !== undefined &&
              <div className="tt-row"><span>{tx(lang, 'vs last month', 'पिछले महीने से')}</span><b>{pct(r.change_pct)}</b></div>}
          </>);
        }} />} />
        <Bar isAnimationActive={false} dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={20}
          label={({ x, y, width, height, index }) => (data[index].primary || index === 0) ? (
            <text x={x + width + 6} y={y + height / 2} dy={4} fontSize={12} fontWeight={800} fill="#111">{val(measure, data[index].value, lang)}</text>) : null}>
          {data.map(r => <Cell key={r.name} fill={r.primary ? RED : OTHER} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Stacked bars: how each channel's total splits across the four platforms. */
export function MixBars({ rows, measure }) {
  const { lang } = useLang();
  const plats = ['Facebook', 'Instagram', 'Twitter', 'YouTube'];
  const data = rows.map(r => ({ ...r, label: short(r.name) }));
  const h = Math.max(160, data.length * 30 + 30);
  return (
    <>
      <Legend items={plats.map(p => ({ label: pName(p, lang), color: PLATFORM_COLOR[p] }))} />
      <ResponsiveContainer width="100%" height={h}>
        <BarChart data={data} layout="vertical" stackOffset="expand" margin={{ top: 4, right: 16, left: 8, bottom: 4 }} barCategoryGap={6}>
          <CartesianGrid horizontal={false} stroke="#EEEEEE" />
          <XAxis type="number" tick={AX} tickFormatter={v => `${Math.round(v * 100)}%`} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="label" width={170} interval={0} axisLine={false} tickLine={false} tick={p => (
            <text x={p.x - 6} y={p.y} dy={4} textAnchor="end" fontSize={12.5}
              fontWeight={data[p.index]?.primary ? 900 : 600} fill={data[p.index]?.primary ? RED : '#3F3F46'}>{p.payload.value}</text>)} />
          <Tooltip cursor={{ fill: '#F3F3F4' }} content={<Tip render={pl => {
            const r = pl[0].payload;
            return (<>
              <div className="tt-title">{r.name}</div>
              {plats.map(p => (
                <div className="tt-row" key={p}><span><i style={{ background: PLATFORM_COLOR[p] }} />{pName(p, lang)}</span>
                  <b>{compact(r[p], lang)} · {r.total ? Math.round((r[p] || 0) / r.total * 100) : 0}%</b></div>))}
              <div className="tt-row" style={{ borderTop: '1px solid #E7E7EA', marginTop: 4, paddingTop: 4 }}>
                <span>{tx(lang, 'Total', 'कुल')} {mName(measure, lang).toLowerCase()}</span><b>{compact(r.total, lang)}</b></div>
            </>);
          }} />} />
          {plats.map(p => <Bar isAnimationActive={false} key={p} dataKey={p} stackId="a" fill={PLATFORM_COLOR[p]} stroke="#fff" strokeWidth={1} maxBarSize={20} />)}
        </BarChart>
      </ResponsiveContainer>
    </>
  );
}

/** Month-by-month lines: our channel red and thicker, top competitors in fixed colours. */
export function TrendLines({ trend, measure }) {
  const { lang } = useLang();
  const data = trend.months.map((m, i) => {
    const row = { month: monthLabel(m, lang) };
    trend.series.forEach(s => { row[s.name] = s.values[i]; });
    return row;
  });
  let k = 0;
  const colors = trend.series.map(s => (s.primary ? RED : SERIES[k++ % SERIES.length]));
  return (
    <>
      <Legend items={trend.series.map((s, i) => ({ label: short(s.name), color: colors[i], line: true }))} />
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={data} margin={{ top: 10, right: 24, left: 8, bottom: 4 }}>
          <CartesianGrid vertical={false} stroke="#EEEEEE" />
          <XAxis dataKey="month" tick={AX} axisLine={{ stroke: '#D4D4D8' }} tickLine={false} padding={{ left: 30, right: 30 }} />
          <YAxis tick={AX} tickFormatter={v => val(measure, v, lang)} axisLine={false} tickLine={false} width={70} />
          <Tooltip content={<Tip render={pl => (<>
            <div className="tt-title">{pl[0].payload.month}</div>
            {[...pl].sort((a, b) => (b.value || 0) - (a.value || 0)).map(p => (
              <div className="tt-row" key={p.dataKey}><span><i style={{ background: p.color }} />{short(p.dataKey)}</span><b>{val(measure, p.value, lang)}</b></div>))}
          </>)} />} />
          {trend.series.map((s, i) => (
            <Line isAnimationActive={false} key={s.name} dataKey={s.name} stroke={colors[i]} strokeWidth={s.primary ? 3 : 2}
              dot={{ r: s.primary ? 5 : 4, strokeWidth: 2, stroke: '#fff', fill: colors[i] }} activeDot={{ r: 6 }} connectNulls />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </>
  );
}

/** Our value as an index of the group average (100 = average). One axis for every measure. */
export function IndexBars({ rows }) {
  const { lang } = useLang();
  const data = rows.map(r => ({ ...r, label: mName(r.measure, lang) }));
  return (
    <ResponsiveContainer width="100%" height={data.length * 40 + 40}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 60, left: 8, bottom: 4 }}>
        <CartesianGrid horizontal={false} stroke="#EEEEEE" />
        <XAxis type="number" tick={AX} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="label" width={210} tick={{ fontSize: 12.5, fill: '#3F3F46', fontWeight: 700 }} axisLine={false} tickLine={false} interval={0} />
        <ReferenceLine x={100} stroke="#111" strokeDasharray="4 3" label={{ value: tx(lang, 'Group average = 100', 'ग्रुप औसत = 100'), position: 'top', fontSize: 11, fill: '#3F3F46' }} />
        <Tooltip cursor={{ fill: '#F3F3F4' }} content={<Tip render={([p]) => {
          const r = p.payload;
          return (<>
            <div className="tt-title">{r.label}</div>
            <div className="tt-row"><span>{tx(lang, 'This channel', 'यह चैनल')}</span><b>{val(r.measure, r.value, lang)}</b></div>
            <div className="tt-row"><span>{tx(lang, 'Group average', 'ग्रुप औसत')}</span><b>{val(r.measure, r.avg, lang)}</b></div>
            <div className="tt-row"><span>{tx(lang, 'Index', 'इंडेक्स')}</span><b>{r.index}</b></div>
          </>);
        }} />} />
        <Bar isAnimationActive={false} dataKey="index" radius={[0, 4, 4, 0]} maxBarSize={22}
          label={{ position: 'right', fontSize: 12, fontWeight: 800, fill: '#111' }}>
          {data.map(r => <Cell key={r.measure} fill={r.index >= 100 ? RED : OTHER} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
