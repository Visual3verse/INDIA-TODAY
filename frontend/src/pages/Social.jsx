import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, ReferenceLine, ResponsiveContainer,
  Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis,
} from 'recharts';
import { api } from '../api.js';
import { useLang } from '../i18n.jsx';
import { compact as compactNum, full, monthLabel, pct } from '../format.js';
import DownloadData from '../components/DownloadData.jsx';
import { ChartCard, Legend } from '../components/Charts.jsx';
import { Delta, MonthSelect, NoData, tx, nameW, useNarrow } from '../components/Bits.jsx';
import { CORE, KPIS, PLATS, analyse, headToHead, median, ranks } from '../analytics.js';
import { OTHER, PLATFORM_COLOR, PSHORT, RED, SERIES, finding, kHelp, kName, kVal, pName, short } from '../labels.js';

export const AX = { fontSize: 11.5, fill: '#6B7280' };
export const rankBg = (r, of) => {
  if (!r) return { background: 'var(--g100)', color: 'var(--g500)' };
  if (r === 1) return { background: 'var(--red)', color: '#fff' };
  const s = 1 - (r - 1) / Math.max(of - 1, 1);
  return { background: `rgba(17,17,17,${(0.07 + s * 0.6).toFixed(2)})`, color: s > 0.55 ? '#fff' : '#111' };
};
export const Tip = ({ active, payload, render }) => (active && payload?.length ? <div className="tt">{render(payload)}</div> : null);

/** India Today (or any channel) against its competitors, platform by platform. No sums. */
export default function Social({ meta, segKey, channel, view, platformPage, query, onPrimary }) {
  const { lang } = useLang();
  const [month, setMonth] = useState(null);
  const [model, setModel] = useState(null);
  const [on, setOn] = useState(null);
  const [rival, setRival] = useState(null);
  const [qv, setQv] = useState(null);                 // platform tab when used for a category / keyword
  const qKey = query ? JSON.stringify(query) : '';

  useEffect(() => { if (meta?.to) setMonth(m => m || meta.to); }, [meta]);
  useEffect(() => {
    if (!month) return;
    const q = new URLSearchParams({ month });
    if (query) {
      if (query.groups?.length) q.set('groups', query.groups.join('|'));
      if (query.q) q.set('q', query.q);
      if (query.primary) q.set('primary', query.primary);
    } else if (channel) q.set('primary', channel); else q.set('key', segKey);
    api(`/api/analysis/matrix?${q}`).then(m => {
      setModel(m);
      if (m.empty) return;
      setOn(prev => prev && m.channels.every(n => n === m.primary || prev.has(n) || !prev.size) ? prev : new Set(m.channels.filter(n => n !== m.primary)));
    });
  }, [segKey, channel, month, qKey]);

  const A = useMemo(() => (model && on && !model.empty ? analyse(model, on) : null), [model, on]);
  useEffect(() => { if (A && (!rival || !A.rivals.includes(rival))) setRival(A.rival); }, [A]);

  if (meta && !meta.months.length) return <NoData />;
  if (model?.no_match) return <div className="notice">{tx(lang, 'No channel matches this choice in the selected month.', 'चुने गए महीने में कोई चैनल इस चुनाव से मेल नहीं खाता।')}</div>;
  if (model?.empty) return <NoData />;
  if (!model || !A) return <div className="loading">…</div>;
  const P = model.primary;
  if (!model.channels.includes(P)) {
    return <div className="notice">{tx(lang, `${P} has no approved data in ${monthLabel(model.month, lang)}.`, `${monthLabel(model.month, lang)} में ${P} का मंज़ूर डेटा नहीं है।`)}</div>;
  }
  const segName = lang === 'hi' ? model.name_hi : model.name_en;
  const vp = query ? qv : PLATS.find(p => p.toLowerCase() === String(view || '').toLowerCase()) || null;
  const base = channel ? `#/channel/${encodeURIComponent(channel)}` : `#/analysis/${segKey}`;

  const flat = () => A.names.flatMap(n => (vp ? [vp] : PLATS).flatMap(p => KPIS.map(k => {
    const c = A.cells[p][k], b = c.board.find(x => x.name === n);
    return { Month: model.month.slice(0, 7), Channel: n, 'Our channel': n === P ? 'yes' : '', Platform: p, Measure: kName(k, 'en'),
      Value: b?.value, 'Last month': b?.prev, 'Change %': b?.change, Rank: b?.rank, 'Out of': c.of };
  })));

  return (
    <>
      {/* ---------- banner ---------- */}
      <div className="banner" style={vp ? { borderLeftColor: PLATFORM_COLOR[vp] } : null}>
        <div>
          <div className="banner-eyebrow">{tx(lang, 'India Today Group · Competitive intelligence', 'इंडिया टुडे ग्रुप · प्रतिस्पर्धा विश्लेषण')}
            {vp && <span className="banner-plat" style={{ background: PLATFORM_COLOR[vp] }}>{pName(vp, lang)}</span>}</div>
          <h1 className="banner-title">{tx(lang, 'Social Media Analysis', 'सोशल मीडिया विश्लेषण')}</h1>
          <div className="banner-sub">
            <b>{short(P)}</b> {tx(lang, 'vs', 'बनाम')} {A.rivals.length} {query
              ? tx(lang, `other channels in ${segName}`, `${segName} के दूसरे चैनल`)
              : tx(lang, `${segName} competitors`, `${segName} प्रतिस्पर्धी`)}
            {vp && <> · <b style={{ borderBottom: `3px solid ${PLATFORM_COLOR[vp]}` }}>{tx(lang, `${pName(vp, lang)} only`, `सिर्फ़ ${pName(vp, lang)}`)}</b></>} · {monthLabel(model.month, lang)}
            {model.prev_month && <> · {tx(lang, 'change vs', 'तुलना')} {monthLabel(model.prev_month, lang)}</>}
          </div>
        </div>
        <div className="actions banner-actions">
          {query && (
            <label className="field banner-field">
              <span>{tx(lang, 'Highlight channel', 'किस चैनल पर ध्यान')}</span>
              <select value={P} onChange={e => onPrimary && onPrimary(e.target.value)}>
                {model.channels.map(n => <option key={n} value={n}>{short(n)}</option>)}</select>
            </label>
          )}
          <MonthSelect months={meta.months} value={month} onChange={setMonth} />
          {!query && !channel && <a className="btn" href={`#/scoreboard/${model.key || segKey}`}>{tx(lang, '← Scoreboard', '← स्कोरबोर्ड')}</a>}
          <DownloadData name={`social_media_analysis_${short(P).replace(/[^a-z0-9]+/gi, '_')}${vp ? '_' + vp.toLowerCase() : ''}`} rows={flat} />
        </div>
      </div>

      <Rivals model={model} on={on} setOn={setOn} />
      {platformPage && vp
        ? <SegTabs meta={meta} p={vp} segKey={model.key || segKey} />
        : <PlatTabs vp={vp} summary={base} onPick={query ? setQv : null}
            href={p => (channel ? `${base}/${p.toLowerCase()}` : `#/platform/${p.toLowerCase()}/${segKey}`)} />}

      {!model.prev_month && (
        <div className="notice small" style={{ marginBottom: 16 }}>
          {tx(lang, 'One approved month so far: ranks and gaps are shown; growth and momentum appear once the next month is approved.',
            'अभी एक ही महीना मंज़ूर है: रैंक और अंतर दिख रहे हैं; बढ़त और रफ़्तार अगला महीना मंज़ूर होने पर दिखेंगी।')}
        </div>
      )}

      {vp ? <PlatformView model={model} A={A} p={vp} rival={rival} setRival={setRival} /> : <>
      {/* ---------- headline numbers (positions, not sums) ---------- */}
      <div className="grid g4">
        <Stat lead label={tx(lang, '#1 positions', 'नंबर 1 स्थान')} value={`${A.wins.length}`} unit={`/ ${A.coreCount}`}
          note={tx(lang, 'platform measures where we lead (followers, engagement, video views × 4 platforms)', 'जिन प्लेटफ़ॉर्म पैमानों पर हम सबसे आगे (फ़ॉलोअर्स, एंगेजमेंट, वीडियो व्यूज़ × 4)')} />
        <Stat label={tx(lang, 'Top-3 positions', 'टॉप-3 स्थान')} value={`${A.top3.length}`} unit={`/ ${A.coreCount}`}
          note={tx(lang, 'measures where we are in the top three', 'जिन पैमानों पर हम टॉप-3 में')} />
        <Stat label={tx(lang, 'Strongest / weakest', 'सबसे मज़बूत / कमज़ोर')} value={PSHORT[A.bestPlat]} unit={`/ ${PSHORT[A.weakPlat]}`}
          note={`${pName(A.bestPlat, lang)} · ${pName(A.weakPlat, lang)}`} />
        <Stat label={tx(lang, 'Main rival', 'मुख्य प्रतिद्वंद्वी')} value={short(A.rival) || '–'} small
          note={A.rival ? tx(lang, `ahead of us in ${A.beat[A.rival]} of ${A.coreCount} measures`, `${A.coreCount} में से ${A.beat[A.rival]} पैमानों पर हमसे आगे`) : ''} />
      </div>

      {/* ---------- platform cards ---------- */}
      <div className="grid g4" style={{ marginTop: 16 }}>
        {PLATS.map(p => <PlatformCard key={p} p={p} A={A} onPick={() => { if (query) { setQv(p); window.scrollTo(0, 0); return; } window.location.hash = (channel ? `${base}/${p.toLowerCase()}` : `#/platform/${p.toLowerCase()}/${segKey}`).slice(1); }} />)}
      </div>

      <BeatChart A={A} P={P} />

      {/* ---------- leadership briefing ---------- */}
      <div className="grid g3" style={{ marginTop: 16 }}>
        <Brief tone="win" title={tx(lang, 'Where we win', 'जहाँ हम आगे')} items={A.win} P={P}
          empty={tx(lang, 'No #1 or near-#1 position this month among the channels selected. See the Act now list for the biggest gaps.', 'चुने गए चैनलों में इस महीने कोई नंबर 1 या उसके करीब स्थान नहीं। सबसे बड़े अंतर "तुरंत कदम" में देखें।')} />
        <Brief tone="watch" title={tx(lang, 'Watch', 'नज़र रखें')} items={A.watch} P={P}
          empty={tx(lang, 'Nothing urgent. Momentum checks start with the second approved month.', 'कुछ ज़रूरी नहीं। रफ़्तार की जाँच दूसरे मंज़ूर महीने से शुरू होगी।')} />
        <Brief tone="act" title={tx(lang, 'Act now', 'तुरंत कदम')} items={A.act} P={P} />
      </div>

      {/* ---------- scorecard ---------- */}
      <Scorecard A={A} P={P} />

      {/* ---------- head to head ---------- */}
      {rival && <HeadToHead model={model} A={A} rival={rival} setRival={setRival} />}

      {/* ---------- momentum ---------- */}
      {model.prev_month && <Momentum A={A} />}

      {/* ---------- competitive matrix ---------- */}
      <Matrix A={A} P={P} />
      </>}
    </>
  );
}

export function Rivals({ model, on, setOn }) {
  const { lang } = useLang();
  const rivals = model.channels.filter(n => n !== model.primary);
  const toggle = n => { const s = new Set(on); s.has(n) ? s.delete(n) : s.add(n); setOn(s); };
  return (
    <div className="card" style={{ padding: '12px 16px', marginBottom: 16 }}>
      <div className="row" style={{ alignItems: 'center', gap: 8 }}>
        <span className="field" style={{ marginRight: 4 }}>{tx(lang, 'Compare with', 'किससे तुलना')}</span>
        {rivals.map(n => (
          <button key={n} className={'chip' + (on.has(n) ? ' on' : '')} onClick={() => toggle(n)} title={model.groups[n]}>
            {on.has(n) ? '✓ ' : ''}{short(n)}
          </button>
        ))}
        <button className="btn ghost small" onClick={() => setOn(new Set(rivals))}>{tx(lang, 'All', 'सभी')}</button>
        <button className="btn ghost small" onClick={() => setOn(new Set())}>{tx(lang, 'None', 'कोई नहीं')}</button>
      </div>
    </div>
  );
}

function Stat({ label, value, unit, note, lead, small }) {
  return (
    <div className={'kpi' + (lead ? ' lead' : '')}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value" style={small ? { fontSize: 24, marginTop: 8 } : null}>{value}{unit && <small>{unit}</small>}</div>
      {note && <div className="kpi-row">{note}</div>}
    </div>
  );
}

function PlatformCard({ p, A, active, onPick }) {
  const { lang } = useLang();
  return (
    <button className={'platcard' + (active ? ' active' : '')} onClick={onPick} style={{ '--pc': PLATFORM_COLOR[p] }}>
      <div className="platcard-head"><span>{pName(p, lang)}</span><span className="muted small">{tx(lang, 'rank', 'रैंक')}</span></div>
      {CORE.map(k => {
        const c = A.cells[p][k];
        return (
          <div className="platrow" key={k}>
            <span className="lbl">{kName(k, lang)}</span>
            <span className="val">{kVal(k, c.value, lang)}</span>
            <span className="rankcell" style={rankBg(c.rank, c.of)}>{c.rank ? '#' + c.rank : '–'}</span>
            <span className="sub">
              {c.rank === 1 ? (c.leadPct !== null ? tx(lang, `+${c.leadPct}% over ${short(c.best)}`, `${short(c.best)} से +${c.leadPct}%`) : '')
                : c.gapPct !== null ? tx(lang, `${short(c.leader)} +${c.gapPct}%`, `${short(c.leader)} +${c.gapPct}%`) : ''}
              {c.change !== null && <> · <Delta v={c.change} /></>}
            </span>
          </div>
        );
      })}
    </button>
  );
}

function Brief({ tone, title, items, P, empty }) {
  const { lang } = useLang();
  const color = tone === 'win' ? 'var(--green)' : tone === 'act' ? 'var(--red)' : 'var(--ink)';
  const icon = tone === 'win' ? '▲' : tone === 'act' ? '!' : '◆';
  return (
    <div className="card" style={{ borderTop: `3px solid ${color}` }}>
      <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="tag" style={{ background: color }}>{icon}</span>{title}
      </h3>
      <ul className="insights">
        {items.length ? items.map((f, i) => <li key={i}>{finding(f, P, lang)}</li>) : <li className="muted">{empty || '–'}</li>}
      </ul>
    </div>
  );
}

function Scorecard({ A, P }) {
  const { lang } = useLang();
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3>{tx(lang, `${short(P)} scorecard`, `${short(P)} स्कोरकार्ड`)}</h3>
      <div className="card-sub">{tx(lang, 'Our own value on each platform, our rank among the channels selected, and the distance to the leader (or our lead over the best competitor).',
        'हर प्लेटफ़ॉर्म पर हमारा आँकड़ा, चुने गए चैनलों में हमारी रैंक, और लीडर से दूरी (या सबसे अच्छे प्रतिस्पर्धी पर हमारी बढ़त)।')}</div>
      <div className="table-wrap" style={{ maxHeight: 'none' }}>
        <table className="scoretable">
          <thead><tr>
            <th>{tx(lang, 'Measure', 'पैमाना')}</th>
            {PLATS.map(p => <th key={p} style={{ borderBottom: `3px solid ${PLATFORM_COLOR[p]}` }}>{pName(p, lang)}</th>)}
          </tr></thead>
          <tbody>
            {KPIS.map(k => (
              <tr key={k}>
                <td title={kHelp(k, lang)}><b>{kName(k, lang)}</b><div className="muted small">{kHelp(k, lang)}</div></td>
                {PLATS.map(p => {
                  const c = A.cells[p][k];
                  return (
                    <td key={p} title={c.board.slice(0, 5).map(b => `${b.rank}. ${short(b.name)}: ${full(b.value)}`).join('\n')}>
                      <div className="sc">
                        <span className="rankcell" style={rankBg(c.rank, c.of)}>{c.rank ? '#' + c.rank : '–'}</span>
                        <span className="muted small">/ {c.of}</span>
                        <b style={{ marginLeft: 'auto', fontSize: 15 }}>{kVal(k, c.value, lang)}</b>
                      </div>
                      <div className="small" style={{ color: c.rank === 1 ? 'var(--green)' : 'var(--g500)', marginTop: 2 }}>
                        {c.rank === 1 ? (c.leadPct !== null ? tx(lang, `▲ ${c.leadPct}% ahead of ${short(c.best)}`, `▲ ${short(c.best)} से ${c.leadPct}% आगे`) : tx(lang, 'Leader', 'सबसे आगे'))
                          : c.gapPct !== null ? tx(lang, `${short(c.leader)} has ${c.gapPct}% more`, `${short(c.leader)} के पास ${c.gapPct}% ज़्यादा`) : tx(lang, 'no data', 'डेटा नहीं')}
                      </div>
                      {c.vsMedian !== null && <div className="small muted">{tx(lang, 'vs typical rival', 'आम प्रतिस्पर्धी से')}: <Delta v={c.vsMedian} /></div>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small" style={{ marginBottom: 0 }}>{tx(lang, '"Typical rival" = the middle (median) competitor, so one giant channel does not distort the picture.', '"आम प्रतिस्पर्धी" = बीच वाला (मीडियन) प्रतिस्पर्धी, ताकि कोई एक बहुत बड़ा चैनल तस्वीर न बिगाड़े।')}</p>
    </div>
  );
}

function Ranked({ c, compact, tint }) {
  const { lang } = useLang();
  const narrow = useNarrow();
  const data = c.board.filter(b => b.value !== null).map(b => ({ ...b, label: short(b.name) }));
  const h = Math.max(120, data.length * (compact ? 20 : 24) + 30);
  return (
    <ChartCard title={`${pName(c.platform, lang)} · ${kName(c.kpi, lang)}`}
      sub={c.rank ? tx(lang, `${short(c.board.find(b => b.primary)?.name)} is #${c.rank} of ${c.of}`, `${c.of} में से #${c.rank}`) : tx(lang, 'No data for our channel', 'हमारे चैनल का डेटा नहीं')}
      table={{ cols: [
        { key: 'rank', label: '#', num: true }, { key: 'name', label: tx(lang, 'Channel', 'चैनल') },
        { key: 'value', label: kName(c.kpi, lang), num: true, fmt: v => full(v) },
        { key: 'change', label: tx(lang, 'Change', 'बदलाव'), num: true, fmt: v => <Delta v={v} /> },
      ], rows: data.map(d => ({ ...d, _ours: d.primary })) }}>
      <ResponsiveContainer width="100%" height={h}>
        <BarChart data={data} layout="vertical" margin={{ top: 2, right: 64, left: 4, bottom: 2 }} barCategoryGap={4}>
          <CartesianGrid horizontal={false} stroke="#EEEEEE" />
          <XAxis type="number" tick={AX} tickFormatter={v => kVal(c.kpi, v, lang)} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="label" width={nameW(narrow, 150)} interval={0} axisLine={false} tickLine={false}
            tick={p => (<text x={p.x - 6} y={p.y} dy={4} textAnchor="end" fontSize={12}
              fontWeight={data[p.index]?.primary ? 900 : 600} fill={data[p.index]?.primary ? RED : '#3F3F46'}>{`${data[p.index]?.rank}. ${p.payload.value}`}</text>)} />
          <Tooltip cursor={{ fill: '#F3F3F4' }} content={<Tip render={([x]) => (<>
            <div className="tt-title">{x.payload.name}</div>
            <div className="tt-row"><span>{kName(c.kpi, lang)}</span><b>{full(x.payload.value)}</b></div>
            <div className="tt-row"><span>{tx(lang, 'Rank', 'रैंक')}</span><b>#{x.payload.rank}</b></div>
            {x.payload.change !== null && <div className="tt-row"><span>{tx(lang, 'vs last month', 'पिछले महीने से')}</span><b>{pct(x.payload.change)}</b></div>}
          </>)} />} />
          {c.median !== null && <ReferenceLine x={c.median} stroke="#111" strokeDasharray="3 3"
            label={{ value: tx(lang, 'typical rival', 'आम प्रतिस्पर्धी'), position: 'top', fontSize: 10.5, fill: '#6B7280' }} />}
          <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={16} isAnimationActive={false}>
            {data.map(d => <Cell key={d.name} fill={d.primary ? RED : (tint || OTHER)} fillOpacity={d.primary || !tint ? 1 : 0.55} />)}
            <LabelList dataKey="value" position="right" content={({ x, y, width, height, index }) => (data[index].primary || index === 0) ? (
              <text x={x + width + 5} y={y + height / 2} dy={4} fontSize={11.5} fontWeight={800} fill="#111">{kVal(c.kpi, data[index].value, lang)}</text>) : null} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

function Positioning({ A, p, tint }) {
  const { lang } = useLang();
  const pts = A.names.map(n => {
    const po = A.cells[p].posts.board.find(b => b.name === n)?.value;
    const epp = A.cells[p].eng_per_post.board.find(b => b.name === n)?.value;
    const f = A.cells[p].followers.board.find(b => b.name === n)?.value;
    return { name: n, x: po, y: epp, z: f || 1, primary: n === A.cells[p].posts.board.find(b => b.primary)?.name };
  }).filter(d => d.x && d.y);
  const mx = median(pts.map(d => d.x)), my = median(pts.map(d => d.y));
  const us = pts.filter(d => d.primary), them = pts.filter(d => !d.primary);
  const quad = (d) => d.x >= mx ? (d.y >= my ? tx(lang, 'Strong & busy', 'ज़्यादा भी, असरदार भी') : tx(lang, 'Busy, low impact', 'ज़्यादा पर कम असर'))
    : (d.y >= my ? tx(lang, 'Few posts, high impact', 'कम पर असरदार') : tx(lang, 'Low on both', 'दोनों में कम'));
  return (
    <ChartCard title={`${pName(p, lang)} · ${tx(lang, 'Content strategy map', 'कंटेंट रणनीति नक्शा')}`}
      sub={tx(lang, 'Across: posts per month. Up: engagement per post. Bubble size: followers. Dashed lines = the middle channel.',
        'दाएँ: महीने की पोस्ट। ऊपर: प्रति पोस्ट एंगेजमेंट। बबल का आकार: फ़ॉलोअर्स। डैश लाइन = बीच वाला चैनल।')}
      legend={<Legend items={[{ label: short(us[0]?.name || ''), color: RED }, { label: tx(lang, 'Competitors', 'प्रतिस्पर्धी'), color: tint || OTHER }]} />}
      table={{ cols: [
        { key: 'name', label: tx(lang, 'Channel', 'चैनल') }, { key: 'x', label: kName('posts', lang), num: true, fmt: v => full(v) },
        { key: 'y', label: kName('eng_per_post', lang), num: true, fmt: v => full(v) }, { key: 'q', label: tx(lang, 'Position', 'स्थिति') },
      ], rows: pts.map(d => ({ ...d, q: quad(d), _ours: d.primary })) }}>
      <ResponsiveContainer width="100%" height={330}>
        <ScatterChart margin={{ top: 16, right: 24, left: 8, bottom: 16 }}>
          <CartesianGrid stroke="#EEEEEE" />
          <XAxis type="number" dataKey="x" tick={AX} tickFormatter={v => kVal('posts', v, lang)} name={kName('posts', lang)}
            label={{ value: kName('posts', lang), position: 'insideBottom', offset: -8, fontSize: 11, fill: '#6B7280' }} />
          <YAxis type="number" dataKey="y" tick={AX} tickFormatter={v => kVal('eng_per_post', v, lang)} width={64} />
          <ZAxis type="number" dataKey="z" range={[60, 900]} />
          {mx && <ReferenceLine x={mx} stroke="#111" strokeDasharray="4 3" />}
          {my && <ReferenceLine y={my} stroke="#111" strokeDasharray="4 3" />}
          <Tooltip content={<Tip render={([x]) => (<>
            <div className="tt-title">{x.payload.name}</div>
            <div className="tt-row"><span>{kName('posts', lang)}</span><b>{full(x.payload.x)}</b></div>
            <div className="tt-row"><span>{kName('eng_per_post', lang)}</span><b>{full(x.payload.y)}</b></div>
            <div className="tt-row"><span>{kName('followers', lang)}</span><b>{full(x.payload.z)}</b></div>
            <div className="tt-row"><span>{tx(lang, 'Position', 'स्थिति')}</span><b>{quad(x.payload)}</b></div>
          </>)} />} />
          <Scatter data={them} fill={tint || OTHER} fillOpacity={tint ? 0.55 : 0.75} stroke="#fff" strokeWidth={1.5} isAnimationActive={false}>
            <LabelList dataKey="name" position="top" content={({ x, y, value }) => (
              <text x={x} y={y - 6} fontSize={10.5} textAnchor="middle" fill="#6B7280">{short(value)}</text>)} />
          </Scatter>
          <Scatter data={us} fill={RED} stroke="#fff" strokeWidth={2} isAnimationActive={false}>
            <LabelList dataKey="name" content={({ x, y, value }) => (
              <text x={x} y={y - 10} fontSize={12.5} fontWeight={900} textAnchor="middle" fill={RED}>{short(value)}</text>)} />
          </Scatter>
        </ScatterChart>
      </ResponsiveContainer>
      {us[0] && <p className="small" style={{ margin: 0 }}><b>{short(us[0].name)}</b>: {quad(us[0])}.</p>}
    </ChartCard>
  );
}

function Trend({ model, A, p }) {
  const { lang } = useLang();
  const [k, setK] = useState('engagement');
  const c = A.cells[p][k];
  const series = [c.board.find(b => b.primary), ...c.board.filter(b => !b.primary).slice(0, 4)].filter(Boolean).map(b => b.name);
  const data = model.months.map((m, i) => Object.fromEntries([['month', monthLabel(m, lang)], ...series.map(n => [n, model.history[n]?.[p]?.[k]?.[i] ?? null])]));
  let j = 0;
  const colors = series.map(n => (n === model.primary ? RED : SERIES[j++ % SERIES.length]));
  return (
    <ChartCard className="span2" title={`${pName(p, lang)} · ${tx(lang, 'month by month', 'महीने दर महीने')}`}
      sub={tx(lang, 'Our channel and the top 4 competitors on this measure', 'हमारा चैनल और इस पैमाने पर टॉप 4 प्रतिस्पर्धी')}
      right={<select value={k} onChange={e => setK(e.target.value)}>{['followers', 'engagement', 'views', 'posts'].map(x => <option key={x} value={x}>{kName(x, lang)}</option>)}</select>}
      legend={<Legend items={series.map((n, i) => ({ label: short(n), color: colors[i], line: true }))} />}
      table={{ cols: [{ key: 'month', label: tx(lang, 'Month', 'महीना') }, ...series.map(n => ({ key: n, label: short(n), num: true, fmt: v => full(v) }))], rows: data }}>
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={data} margin={{ top: 10, right: 24, left: 8, bottom: 4 }}>
          <CartesianGrid vertical={false} stroke="#EEEEEE" />
          <XAxis dataKey="month" tick={AX} tickLine={false} padding={{ left: 30, right: 30 }} />
          <YAxis tick={AX} tickFormatter={v => kVal(k, v, lang)} axisLine={false} tickLine={false} width={70} />
          <Tooltip content={<Tip render={pl => (<><div className="tt-title">{pl[0].payload.month}</div>
            {[...pl].sort((a, b) => (b.value || 0) - (a.value || 0)).map(x => <div className="tt-row" key={x.dataKey}><span><i style={{ background: x.color }} />{short(x.dataKey)}</span><b>{kVal(k, x.value, lang)}</b></div>)}</>)} />} />
          {series.map((n, i) => <Line key={n} dataKey={n} stroke={colors[i]} strokeWidth={n === model.primary ? 3 : 2} isAnimationActive={false}
            dot={{ r: n === model.primary ? 5 : 4, fill: colors[i], stroke: '#fff', strokeWidth: 2 }} connectNulls />)}
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

function HeadToHead({ model, A, rival, setRival, plats }) {
  const { lang } = useLang();
  const narrow = useNarrow();
  const one = plats && plats.length === 1;
  const rows = headToHead(model, rival, plats).map(r => ({ ...r, label: one ? kName(r.k, lang) : `${PSHORT[r.p]} · ${kName(r.k, lang)}` }));
  const ahead = rows.filter(r => r.diff > 0).length;
  return (
    <ChartCard title={one ? `${pName(plats[0], lang)} · ${tx(lang, 'Head to head', 'आमने-सामने')}` : tx(lang, 'Head to head', 'आमने-सामने')}
      sub={tx(lang, `${short(model.primary)} vs ${short(rival)}: we are ahead on ${ahead} of ${rows.length} ${one ? 'measures' : 'platform measures'}. Right (red) = we are ahead. +100% = we have twice theirs.`,
        `${short(model.primary)} बनाम ${short(rival)}: ${rows.length} में से ${ahead} पैमानों पर हम आगे। दाएँ (लाल) = हम आगे। +100% = हमारे पास दोगुना।`)}
      right={<select value={rival} onChange={e => setRival(e.target.value)} aria-label="Rival">{A.rivals.map(n => <option key={n} value={n}>{short(n)}</option>)}</select>}
      legend={<Legend items={[{ label: tx(lang, `${short(model.primary)} ahead`, `${short(model.primary)} आगे`), color: RED }, { label: tx(lang, `${short(rival)} ahead`, `${short(rival)} आगे`), color: '#111' }]} />}
      table={{ cols: [
        { key: 'label', label: tx(lang, 'Measure', 'पैमाना') }, { key: 'us', label: short(model.primary), num: true, fmt: v => full(v) },
        { key: 'them', label: short(rival), num: true, fmt: v => full(v) }, { key: 'diff', label: tx(lang, 'Difference', 'अंतर'), num: true, fmt: v => `${v > 0 ? '+' : ''}${v}%` },
      ], rows }}>
      <div style={{ marginTop: 16 }} />
      <ResponsiveContainer width="100%" height={rows.length * 26 + 40}>
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 60, left: 8, bottom: 4 }} barCategoryGap={4}>
          <CartesianGrid horizontal={false} stroke="#EEEEEE" />
          <XAxis type="number" domain={[-300, 300]} ticks={[-300, -200, -100, 0, 100, 200, 300]} tick={AX} tickFormatter={v => `${v > 0 ? '+' : ''}${v}%`} />
          <YAxis type="category" dataKey="label" width={nameW(narrow, 240)} interval={0} tick={{ fontSize: 12, fill: '#3F3F46', fontWeight: 700 }} axisLine={false} tickLine={false} />
          <ReferenceLine x={0} stroke="#111" />
          <Tooltip cursor={{ fill: '#F3F3F4' }} content={<Tip render={([x]) => (<>
            <div className="tt-title">{pName(x.payload.p, lang)} · {kName(x.payload.k, lang)}</div>
            <div className="tt-row"><span>{short(model.primary)}</span><b>{full(x.payload.us)}</b></div>
            <div className="tt-row"><span>{short(rival)}</span><b>{full(x.payload.them)}</b></div>
            <div className="tt-row"><span>{tx(lang, 'Difference', 'अंतर')}</span><b>{x.payload.diff > 0 ? '+' : ''}{x.payload.diff}%</b></div>
          </>)} />} />
          <Bar dataKey="shown" maxBarSize={16} isAnimationActive={false} radius={2}>
            {rows.map(r => <Cell key={r.label} fill={r.diff >= 0 ? RED : '#111'} />)}
            <LabelList dataKey="diff" content={({ x, y, width, height, value }) => (
              <text x={value >= 0 ? x + width + 5 : x + width - 5} y={y + height / 2} dy={4} fontSize={11.5} fontWeight={800}
                textAnchor={value >= 0 ? 'start' : 'end'} fill="#111">{value > 0 ? '+' : ''}{value}%</text>)} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

function Momentum({ A }) {
  const { lang } = useLang();
  const narrow = useNarrow();
  const rows = PLATS.flatMap(p => ['followers', 'engagement', 'views'].map(k => {
    const c = A.cells[p][k];
    return { label: `${PSHORT[p]} · ${kName(k, lang)}`, us: c.change, mkt: c.marketChange };
  })).filter(r => r.us !== null || r.mkt !== null);
  return (
    <ChartCard title={tx(lang, 'Momentum: growth vs the market', 'रफ़्तार: बाज़ार के मुक़ाबले बढ़त')}
      sub={tx(lang, 'Change from last month. Red = us, black = the typical (median) competitor.', 'पिछले महीने से बदलाव। लाल = हम, काला = आम (मीडियन) प्रतिस्पर्धी।')}
      legend={<Legend items={[{ label: tx(lang, 'Us', 'हम'), color: RED }, { label: tx(lang, 'Typical competitor', 'आम प्रतिस्पर्धी'), color: '#111' }]} />}
      table={{ cols: [{ key: 'label', label: tx(lang, 'Measure', 'पैमाना') }, { key: 'us', label: tx(lang, 'Us', 'हम'), num: true, fmt: v => pct(v) },
        { key: 'mkt', label: tx(lang, 'Typical competitor', 'आम प्रतिस्पर्धी'), num: true, fmt: v => pct(v) }], rows }}>
      <ResponsiveContainer width="100%" height={rows.length * 34 + 40}>
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 60, left: 8, bottom: 4 }} barGap={2}>
          <CartesianGrid horizontal={false} stroke="#EEEEEE" />
          <XAxis type="number" tick={AX} tickFormatter={v => `${v}%`} />
          <YAxis type="category" dataKey="label" width={nameW(narrow, 210)} interval={0} tick={{ fontSize: 12, fill: '#3F3F46', fontWeight: 700 }} axisLine={false} tickLine={false} />
          <ReferenceLine x={0} stroke="#111" />
          <Tooltip cursor={{ fill: '#F3F3F4' }} content={<Tip render={pl => (<><div className="tt-title">{pl[0].payload.label}</div>
            <div className="tt-row"><span>{tx(lang, 'Us', 'हम')}</span><b>{pct(pl[0].payload.us)}</b></div>
            <div className="tt-row"><span>{tx(lang, 'Typical competitor', 'आम प्रतिस्पर्धी')}</span><b>{pct(pl[0].payload.mkt)}</b></div></>)} />} />
          <Bar dataKey="us" fill={RED} maxBarSize={12} isAnimationActive={false} radius={2} />
          <Bar dataKey="mkt" fill="#111" maxBarSize={12} isAnimationActive={false} radius={2} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

function Matrix({ A, P }) {
  const { lang } = useLang();
  const cols = PLATS.flatMap(p => CORE.map(k => ({ p, k })));
  const order = [...A.names].sort((a, b) => {
    const ra = A.cells.Instagram.engagement.board.find(x => x.name === a)?.rank ?? 99;
    const rb = A.cells.Instagram.engagement.board.find(x => x.name === b)?.rank ?? 99;
    return (a === P ? -1 : b === P ? 1 : ra - rb);
  });
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3>{tx(lang, 'Competitive matrix', 'प्रतिस्पर्धा मैट्रिक्स')}</h3>
      <div className="card-sub">{tx(lang, 'Rank of every channel on every platform measure. Darker = higher. Red = #1. Hover for the value.',
        'हर चैनल की हर प्लेटफ़ॉर्म पैमाने पर रैंक। गहरा = ऊपर। लाल = #1। आँकड़ा देखने के लिए माउस रखें।')}</div>
      <div className="table-wrap" style={{ maxHeight: 'none' }}>
        <table>
          <thead>
            <tr><th rowSpan={2}>{tx(lang, 'Channel', 'चैनल')}</th>
              {PLATS.map(p => <th key={p} colSpan={3} style={{ textAlign: 'center', borderBottom: `3px solid ${PLATFORM_COLOR[p]}` }}>{pName(p, lang)}</th>)}</tr>
            <tr>{cols.map(c => <th key={c.p + c.k} className="n" style={{ top: 33 }}>{kName(c.k, lang).split(' ')[0]}</th>)}</tr>
          </thead>
          <tbody>
            {order.map(n => (
              <tr key={n} className={n === P ? 'ours' : ''}>
                <td><a className="link" style={{ padding: 0, color: 'inherit' }} href={`#/channel/${encodeURIComponent(n)}`}>{short(n)}</a></td>
                {cols.map(({ p, k }) => {
                  const c = A.cells[p][k], b = c.board.find(x => x.name === n);
                  return <td key={p + k} className="n" title={`${pName(p, lang)} ${kName(k, lang)}: ${full(b?.value)}`}>
                    <span className="rankcell" style={rankBg(b?.rank, c.of)}>{b?.rank ? '#' + b.rank : '–'}</span></td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* =================== one platform at a time =================== */

/** On a platform page: switch between English / Hindi / Business on the same platform. */
function SegTabs({ meta, p, segKey }) {
  const { lang } = useLang();
  return (
    <nav className="plattabs" aria-label="Comparison" style={{ '--pc': PLATFORM_COLOR[p] }}>
      {(meta.segments || []).map(s => (
        <a key={s.key} href={`#/platform/${p.toLowerCase()}/${s.key}`} className={s.key === segKey ? 'on' : ''}>
          <i />{short(s.primary)}<span className="small" style={{ fontWeight: 600, opacity: 0.75 }}>{lang === 'hi' ? s.name_hi : s.name_en}</span>
        </a>
      ))}
      <a href={`#/analysis/${segKey}`} style={{ marginLeft: 'auto' }}>{tx(lang, 'All platforms · summary →', 'सभी प्लेटफ़ॉर्म · सारांश →')}</a>
    </nav>
  );
}

function PlatTabs({ vp, summary, href, onPick }) {
  const { lang } = useLang();
  const click = p => (onPick ? e => { e.preventDefault(); onPick(p); } : undefined);
  return (
    <nav className="plattabs" aria-label="Platform">
      <a href={onPick ? '#' : summary} onClick={click(null)} className={'sum' + (!vp ? ' on' : '')}>{tx(lang, 'All platforms · summary', 'सभी प्लेटफ़ॉर्म · सारांश')}</a>
      {PLATS.map(p => (
        <a key={p} href={onPick ? '#' : href(p)} onClick={click(p)} className={vp === p ? 'on' : ''} style={{ '--pc': PLATFORM_COLOR[p] }}>
          <i />{pName(p, lang)}
        </a>
      ))}
    </nav>
  );
}

const gapText = (c, lang) => (c.rank === 1
  ? (c.leadPct !== null ? tx(lang, `▲ ${c.leadPct}% ahead of ${short(c.best)}`, `▲ ${short(c.best)} से ${c.leadPct}% आगे`) : tx(lang, 'Leader', 'सबसे आगे'))
  : c.gapPct !== null ? tx(lang, `#1 ${short(c.leader)} has ${c.gapPct}% more`, `#1 ${short(c.leader)} के पास ${c.gapPct}% ज़्यादा`) : tx(lang, 'no data', 'डेटा नहीं'));

function PTile({ c, lead, tint }) {
  const { lang } = useLang();
  return (
    <div className={'kpi' + (lead ? ' lead' : '')} title={kHelp(c.kpi, lang)} style={{ borderTopColor: tint }}>
      <div className="kpi-label">{kName(c.kpi, lang)}</div>
      <div className="kpi-value">{kVal(c.kpi, c.value, lang)}</div>
      <div className="row" style={{ gap: 6, marginTop: 6, alignItems: 'center' }}>
        <span className="rankcell" style={rankBg(c.rank, c.of)}>{c.rank ? '#' + c.rank : '–'}</span>
        <span className="muted small">{tx(lang, `of ${c.of} channels`, `${c.of} चैनलों में`)}</span>
        {c.change !== null && <Delta v={c.change} />}
      </div>
      <div className="kpi-row" style={{ color: c.rank === 1 ? 'var(--green)' : undefined }}>{gapText(c, lang)}</div>
      {c.vsMedian !== null && <div className="kpi-row">{tx(lang, 'vs typical rival', 'आम प्रतिस्पर्धी से')}: <Delta v={c.vsMedian} /></div>}
      <RankStrip c={c} tint={tint} />
    </div>
  );
}

/** One square per channel, best on the left; ours in red. */
function RankStrip({ c, tint }) {
  const b = c.board.filter(x => x.rank);
  if (!b.length) return null;
  return (
    <div className="rankstrip" aria-hidden="true">
      {b.map(x => <span key={x.name} title={`#${x.rank} ${short(x.name)}`}
        style={{ background: x.primary ? RED : tint || OTHER, opacity: x.primary ? 1 : 0.4, height: x.primary ? 14 : 10 }} />)}
    </div>
  );
}

/** Where we stand on every measure: each competitor is a dot on a log scale, we are the red dot. */
function Standing({ A, p, P }) {
  const { lang } = useLang();
  const T = PLATFORM_COLOR[p];
  const rows = KPIS.map(k => {
    const c = A.cells[p][k];
    const pts = c.board.filter(b => b.value > 0);
    return { k, c, pts };
  }).filter(r => r.pts.length > 1);
  const W = 1000, L = 230, R = 110, RH = 46, top = 28, H = top + rows.length * RH + 10;
  const sx = (v, lo, hi) => L + (hi === lo ? 0.5 : (Math.log(v) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))) * (W - L - R);
  return (
    <ChartCard title={tx(lang, `${pName(p, lang)} · where we stand`, `${pName(p, lang)} · हम कहाँ खड़े हैं`)}
      sub={tx(lang, 'Each dot is one competitor; the red dot is us. Left = lowest, right = highest. The black tick is the typical (median) rival.',
        'हर बिंदु एक प्रतिस्पर्धी है; लाल बिंदु हम। बाएँ = सबसे कम, दाएँ = सबसे ज़्यादा। काली लाइन = आम (मीडियन) प्रतिस्पर्धी।')}
      legend={<Legend items={[{ label: short(P), color: RED }, { label: tx(lang, 'Competitors', 'प्रतिस्पर्धी'), color: T }, { label: tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी'), color: '#111', line: true }]} />}
      table={{ cols: [
        { key: 'm', label: tx(lang, 'Measure', 'पैमाना') }, { key: 'us', label: short(P), num: true, fmt: v => full(v) },
        { key: 'rank', label: tx(lang, 'Rank', 'रैंक'), num: true }, { key: 'med', label: tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी'), num: true, fmt: v => full(v) },
        { key: 'lead', label: tx(lang, 'Leader', 'लीडर') }, { key: 'lv', label: tx(lang, 'Leader value', 'लीडर का आँकड़ा'), num: true, fmt: v => full(v) },
      ], rows: rows.map(({ k, c }) => ({ m: kName(k, lang), us: c.value, rank: c.rank ? `#${c.rank} / ${c.of}` : '–', med: c.median, lead: short(c.leader), lv: c.leaderValue })) }}>
      <div className="scroll-x">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" style={{ display: 'block', marginTop: 8, minWidth: 680 }}>
        <text x={L} y={14} fontSize={12} fill="#6B7280">{tx(lang, '◀ lowest', '◀ सबसे कम')}</text>
        <text x={W - R} y={14} fontSize={12} fill="#6B7280" textAnchor="end">{tx(lang, 'highest ▶', 'सबसे ज़्यादा ▶')}</text>
        {rows.map(({ k, c, pts }, i) => {
          const y = top + i * RH + RH / 2;
          const vs = pts.map(b => b.value), lo = Math.min(...vs), hi = Math.max(...vs);
          const us = pts.find(b => b.primary);
          return (
            <g key={k}>
              <rect x={0} y={y - RH / 2 + 2} width={W} height={RH - 4} fill={i % 2 ? '#fff' : '#FAFAFA'} />
              <text x={L - 16} y={y + 4} fontSize={13.5} fontWeight={800} fill="#111" textAnchor="end">{kName(k, lang)}</text>
              <line x1={L} x2={W - R} y1={y} y2={y} stroke="#D4D4D8" strokeWidth={2} />
              {c.median > 0 && <line x1={sx(c.median, lo, hi)} x2={sx(c.median, lo, hi)} y1={y - 12} y2={y + 12} stroke="#111" strokeWidth={2} />}
              {pts.filter(b => !b.primary).map(b => (
                <circle key={b.name} cx={sx(b.value, lo, hi)} cy={y} r={7} fill={T} fillOpacity={0.55} stroke="#fff" strokeWidth={2}>
                  <title>{`${short(b.name)}: ${full(b.value)} (#${b.rank})`}</title>
                </circle>
              ))}
              {us && <g>
                <circle cx={sx(us.value, lo, hi)} cy={y} r={10} fill={RED} stroke="#fff" strokeWidth={2.5}>
                  <title>{`${short(us.name)}: ${full(us.value)} (#${us.rank})`}</title>
                </circle>
                <text x={sx(us.value, lo, hi)} y={y - 14} fontSize={11.5} fontWeight={900} fill="#111" textAnchor="middle">{kVal(k, us.value, lang)}</text>
              </g>}
              <text x={W - R + 18} y={y + 5} fontSize={14} fontWeight={900} fill={c.rank === 1 ? RED : '#111'}>{c.rank ? `#${c.rank}` : '–'}</text>
              <text x={W - R + 52} y={y + 5} fontSize={12} fill="#6B7280">/ {c.of}</text>
            </g>
          );
        })}
      </svg>
      </div>
    </ChartCard>
  );
}

function PlatformView({ model, A, p, rival, setRival }) {
  const { lang } = useLang();
  const P = model.primary, C = A.cells[p], T = PLATFORM_COLOR[p];
  const only = xs => xs.filter(f => f.p === p).slice(0, 6);
  return (
    <>
      <div className="grid g4">
        {['followers', 'engagement', 'views', 'posts'].map((k, i) => <PTile key={k} c={C[k]} lead={i === 0} tint={T} />)}
      </div>
      <div className="grid g3" style={{ marginTop: 16 }}>
        {['eng_per_post', 'eng_rate', 'views_per_post'].map(k => <PTile key={k} c={C[k]} tint={T} />)}
      </div>

      <Standing A={A} p={p} P={P} />

      <div className="grid g3" style={{ marginTop: 16 }}>
        <Brief tone="win" title={tx(lang, 'Where we win', 'जहाँ हम आगे')} items={only(A.winAll)} P={P}
          empty={tx(lang, `No #1 or near-#1 position on ${pName(p, lang)} this month.`, `इस महीने ${pName(p, lang)} पर कोई नंबर 1 या उसके करीब स्थान नहीं।`)} />
        <Brief tone="watch" title={tx(lang, 'Watch', 'नज़र रखें')} items={only(A.watchAll)} P={P}
          empty={tx(lang, 'Nothing urgent. Momentum checks start with the second approved month.', 'कुछ ज़रूरी नहीं। रफ़्तार की जाँच दूसरे मंज़ूर महीने से शुरू होगी।')} />
        <Brief tone="act" title={tx(lang, 'Act now', 'तुरंत कदम')} items={only(A.actAll)} P={P}
          empty={tx(lang, `Nothing urgent on ${pName(p, lang)}.`, `${pName(p, lang)} पर कुछ ज़रूरी नहीं।`)} />
      </div>

      <ChannelTable A={A} p={p} P={P} />

      <div className="grid g2" style={{ marginTop: 16 }}>
        {['followers', 'engagement', 'views', 'posts'].map(k => <Ranked key={k} c={C[k]} tint={T} />)}
        <Positioning A={A} p={p} tint={T} />
        <div className="stack">
          <Ranked c={C.eng_rate} compact tint={T} />
          <Ranked c={C.eng_per_post} compact tint={T} />
        </div>
        <Ranked c={C.views_per_post} tint={T} />
        {model.months.length > 1 && <Trend model={model} A={A} p={p} />}
      </div>

      {rival && <div style={{ marginTop: 16 }}><HeadToHead model={model} A={A} rival={rival} setRival={setRival} plats={[p]} /></div>}

      <RawTable model={model} A={A} p={p} />
    </>
  );
}

/** Every channel's own numbers on one platform. Sortable. */
function ChannelTable({ A, p, P }) {
  const { lang } = useLang();
  const [sort, setSort] = useState('followers');
  const C = A.cells[p];
  const get = (n, k) => C[k].board.find(b => b.name === n);
  const rows = [...A.names].sort((a, b) => (get(b, sort)?.value ?? -1) - (get(a, sort)?.value ?? -1));
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3>{tx(lang, `${pName(p, lang)} · every channel`, `${pName(p, lang)} · हर चैनल`)}</h3>
      <div className="card-sub">{tx(lang, 'Each channel\'s own numbers on this platform only. The small number is the rank. Click a column to sort.',
        'सिर्फ़ इस प्लेटफ़ॉर्म पर हर चैनल के अपने आँकड़े। छोटा नंबर रैंक है। क्रम बदलने के लिए कॉलम पर क्लिक करें।')}</div>
      <div className="table-wrap" style={{ maxHeight: 'none' }}>
        <table>
          <thead><tr>
            <th className="n">#</th>
            <th>{tx(lang, 'Channel', 'चैनल')}</th>
            {KPIS.map(k => (
              <th key={k} className="n">
                <button className={'thsort' + (sort === k ? ' on' : '')} onClick={() => setSort(k)} title={kHelp(k, lang)}>
                  {kName(k, lang)}{sort === k ? ' ▼' : ''}
                </button>
              </th>
            ))}
          </tr></thead>
          <tbody>
            {rows.map((n, i) => (
              <tr key={n} className={n === P ? 'ours' : ''}>
                <td className="n muted">{i + 1}</td>
                <td>{short(n)}</td>
                {KPIS.map(k => {
                  const b = get(n, k);
                  return (
                    <td key={k} className="n" title={full(b?.value)}>
                      {kVal(k, b?.value, lang)}{b?.rank ? <span className="muted small"> #{b.rank}</span> : null}
                      {b?.change !== null && b?.change !== undefined && <div className="small"><Delta v={b.change} /></div>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** All Shareablee metrics of one platform, exactly as approved. */
function RawTable({ model, A, p }) {
  const { lang } = useLang();
  const P = model.primary;
  const mets = Object.keys(model.metric_platform || {}).filter(m => model.metric_platform[m] === p);
  if (!mets.length) return null;
  const rk = Object.fromEntries(mets.map(m => [m, ranks(A.names, n => model.raw[n]?.[m] ?? null).map]));
  const order = A.cells[p].followers.board.map(b => b.name);
  const rows = [P, ...order.filter(n => n !== P)];
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3>{tx(lang, `${pName(p, lang)} · all Shareablee metrics`, `${pName(p, lang)} · सभी Shareablee मेट्रिक्स`)}</h3>
      <div className="card-sub">{tx(lang, 'Every metric for this platform, as in the approved file. Small number = rank. "Private" and "n/a" show as –.',
        'इस प्लेटफ़ॉर्म की हर मेट्रिक, मंज़ूर फ़ाइल के अनुसार। छोटा नंबर = रैंक। "Private" और "n/a" – दिखते हैं।')}</div>
      <div className="table-wrap" style={{ maxHeight: 'none' }}>
        <table>
          <thead><tr>
            <th>{tx(lang, 'Channel', 'चैनल')}</th>
            {mets.map(m => <th key={m} className="n">{m}</th>)}
          </tr></thead>
          <tbody>
            {rows.map(n => (
              <tr key={n} className={n === P ? 'ours' : ''}>
                <td>{short(n)}</td>
                {mets.map(m => {
                  const v = model.raw[n]?.[m];
                  return (
                    <td key={m} className="n" title={full(v)}>
                      {v === null || v === undefined ? '–' : <>{compactNum(v, lang)}<span className="muted small"> #{rk[m][n]}</span></>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Share of competitors we beat, per measure, one bar per platform (platform colours). */
function BeatChart({ A, P }) {
  const { lang } = useLang();
  const ks = ['followers', 'engagement', 'views', 'posts', 'eng_rate', 'eng_per_post'];
  const data = ks.map(k => Object.fromEntries([['m', kName(k, lang)],
    ...PLATS.map(p => {
      const c = A.cells[p][k];
      return [p, c.rank && c.of > 1 ? Math.round((c.of - c.rank) / (c.of - 1) * 100) : null];
    }),
    ...PLATS.map(p => [p + '_r', A.cells[p][k].rank ? `#${A.cells[p][k].rank}/${A.cells[p][k].of}` : '–'])]));
  return (
    <div style={{ marginTop: 16 }}>
      <ChartCard title={tx(lang, 'Our position on each platform', 'हर प्लेटफ़ॉर्म पर हमारी स्थिति')}
        sub={tx(lang, `Share of competitors ${short(P)} beats. 100% = #1, 0% = last, dashed line = middle of the pack. Each platform is compared only with itself.`,
          `${short(P)} कितने प्रतिशत प्रतिस्पर्धियों से आगे है। 100% = नंबर 1, 0% = सबसे पीछे, डैश लाइन = बीच में। हर प्लेटफ़ॉर्म की तुलना सिर्फ़ उसी प्लेटफ़ॉर्म से।`)}
        legend={<Legend items={PLATS.map(p => ({ label: pName(p, lang), color: PLATFORM_COLOR[p] }))} />}
        table={{ cols: [{ key: 'm', label: tx(lang, 'Measure', 'पैमाना') },
          ...PLATS.map(p => ({ key: p + '_r', label: pName(p, lang), num: true }))], rows: data }}>
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={data} margin={{ top: 22, right: 12, left: 0, bottom: 4 }} barGap={3} barCategoryGap="22%">
            <CartesianGrid vertical={false} stroke="#EEEEEE" />
            <XAxis dataKey="m" tick={{ fontSize: 12, fill: '#3F3F46', fontWeight: 700 }} tickLine={false} interval={0} />
            <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={AX} tickFormatter={v => `${v}%`} axisLine={false} tickLine={false} width={44} />
            <ReferenceLine y={50} stroke="#111" strokeDasharray="3 3" />
            <Tooltip cursor={{ fill: '#F3F3F4' }} content={<Tip render={pl => (<><div className="tt-title">{pl[0].payload.m}</div>
              {pl.map(x => <div className="tt-row" key={x.dataKey}><span><i style={{ background: x.color }} />{pName(x.dataKey, lang)}</span>
                <b>{x.payload[x.dataKey + '_r']} · {x.value}%</b></div>)}</>)} />} />
            {PLATS.map(p => (
              <Bar key={p} dataKey={p} fill={PLATFORM_COLOR[p]} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false}>
                <LabelList dataKey={p + '_r'} position="top" content={({ x, y, width, value, index }) => (
                  data[index][p] === 100 ? <text x={x + width / 2} y={y - 4} fontSize={10.5} fontWeight={900} textAnchor="middle" fill={RED}>#1</text> : null)} />
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  );
}
