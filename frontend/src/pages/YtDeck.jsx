import React, { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, Line, LineChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { api } from '../api.js';
import { useLang } from '../i18n.jsx';
import { tx } from '../components/Bits.jsx';

/* Presentation: one click builds the monthly YouTube review deck from the uploaded data.
   The server works out every slide (/api/yt/deck); this page previews it, and the same slides download as
   PowerPoint (/api/yt/deck.pptx) with native, editable charts. */

const US = 'Aaj Tak';
const RED = '#CB0F22', RIVAL = '#9AA4B2';
const PALETTE = ['#3E6FA8', '#C08A2E', '#2F9A7E', '#8A5FA8', '#6B7280', '#0EA5E9'];
const DEFAULT_KW = 'Trump|US President; Pakistan|Pak; Diwali|दिवाली';

export default function DeckTab({ range }) {
  const { lang } = useLang();
  const [kw, setKw] = useState(() => localStorage.getItem('deck-kw') ?? DEFAULT_KW);
  const [ai, setAi] = useState(true);
  const [aiOk, setAiOk] = useState(null);
  const [spec, setSpec] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [t0, setT0] = useState(0);
  const [now, setNow] = useState(0);
  useEffect(() => { api('/api/yt/ask/status').then(s => { setAiOk(!!s.ok); if (!s.ok) setAi(false); }).catch(() => { setAiOk(false); setAi(false); }); }, []);
  useEffect(() => { localStorage.setItem('deck-kw', kw); }, [kw]);
  useEffect(() => { if (!busy) return undefined; const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, [busy]);
  const qs = () => new URLSearchParams({ start: range[0], end: range[1], keywords: kw, ai: ai ? 'true' : 'false' }).toString();
  const generate = async download => {
    setBusy(true); setErr(null); setT0(Date.now()); setNow(Date.now());
    try {
      const s = await api(`/api/yt/deck?${qs()}`);
      setSpec(s);
      if (download) window.location.href = `/api/yt/deck.pptx?${qs()}`;
    } catch (e) { setErr(String(e.message || e)); }
    setBusy(false);
  };
  const addKw = k => setKw(x => (x.split(';').map(s => s.trim().toLowerCase()).includes(k.toLowerCase()) ? x : (x.trim() ? `${x.trim()}; ${k}` : k)));
  return (
    <>
      <div className="fp-head" style={{ '--fc': '#111' }}>
        <div><div className="fp-kick">YouTube · {tx(lang, 'one-click deck', 'एक क्लिक में प्रेज़ेंटेशन')}</div><h2>{tx(lang, 'Presentation', 'प्रेज़ेंटेशन')}</h2>
          <div className="fp-def">{tx(lang, 'The monthly YouTube review, built from the uploaded data in one click: every number, chart and takeaway is worked out from the database. Preview it here, then download it as PowerPoint with editable charts.',
            'मासिक YouTube समीक्षा, अपलोड किए डेटा से एक क्लिक में: हर आँकड़ा, चार्ट और निष्कर्ष डेटाबेस से निकलता है। यहाँ देखें, फिर एडिट होने वाले चार्ट के साथ PowerPoint में डाउनलोड करें।')}</div></div>
      </div>
      <div className="sx-panel dk-set">
        <div className="dk-row">
          <div><span className="field">{tx(lang, 'Period', 'अवधि')}</span><b>{range[0]} → {range[1]}</b><span className="muted small"> {tx(lang, '(change it at the top)', '(ऊपर बदलें)')}</span></div>
          <label className="dk-ai"><input type="checkbox" checked={ai} disabled={!aiOk} onChange={e => setAi(e.target.checked)} />
            {tx(lang, 'Executive summary worded by the local AI (Qwen, adds ~30 s)', 'कार्यकारी सारांश लोकल AI (Qwen) से लिखवाएँ (~30 सेकंड ज़्यादा)')}{aiOk === false && <span className="muted small"> · {tx(lang, 'AI not available', 'AI उपलब्ध नहीं')}</span>}</label>
        </div>
        <div className="dk-kw">
          <span className="field">{tx(lang, 'Keywords to track (one slide each; “;” between keywords, “|” for spellings of the same one)', 'ट्रैक करने वाले कीवर्ड (हर एक की स्लाइड; कीवर्ड के बीच “;”, एक ही के अलग रूपों के बीच “|”)')}</span>
          <input value={kw} onChange={e => setKw(e.target.value)} placeholder="Trump|US President; BMC; Pakistan|Pak" />
          {spec?.suggested_keywords?.length > 0 && <div className="dk-sug"><span className="muted small">{tx(lang, 'Big stories this period:', 'इस अवधि की बड़ी खबरें:')}</span>{spec.suggested_keywords.map(k => <button key={k} onClick={() => addKw(k)}>+ {k}</button>)}</div>}
        </div>
        <div className="dk-go">
          <button className="btn primary dk-main" disabled={busy} onClick={() => generate(true)}>{busy ? tx(lang, `Building… ${Math.round((now - t0) / 1000)}s`, `बन रहा है… ${Math.round((now - t0) / 1000)}s`) : tx(lang, '▶ Generate & download PowerPoint', '▶ बनाएँ और PowerPoint डाउनलोड करें')}</button>
          <button className="btn" disabled={busy} onClick={() => generate(false)}>{tx(lang, 'Preview only', 'सिर्फ़ झलक')}</button>
          {spec && <a className="btn" href={`/api/yt/deck.pptx?${qs()}`}>⤓ {tx(lang, 'Download again', 'फिर डाउनलोड करें')}</a>}
          <span className="muted small">{tx(lang, 'The first build of a period can take a minute or two; after that it is quick.', 'किसी अवधि का पहला निर्माण एक-दो मिनट ले सकता है; उसके बाद जल्दी।')}</span>
        </div>
        {err && <div className="ak-err dk-err">{err}</div>}
      </div>
      {spec && (
        <>
          <div className="dk-meta">{tx(lang, `${spec.slides.length} slides · ${spec.n_videos.toLocaleString('en-US')} videos · ${spec.channels.length} channels · ${spec.period}`, `${spec.slides.length} स्लाइड · ${spec.n_videos.toLocaleString('en-US')} वीडियो · ${spec.channels.length} चैनल · ${spec.period}`)}
            {spec.summary_by_ai && <span className="ak-badge">AI · {tx(lang, 'summary', 'सारांश')}</span>}</div>
          <div className="dk-grid">{spec.slides.map((s, i) => <Slide key={i} s={s} n={i + 1} sec={spec.slides.slice(0, i + 1).filter(x => x.type === 'section').length} />)}</div>
        </>
      )}
    </>
  );
}

function Slide({ s, n, sec }) {
  if (s.type === 'cover') return (
    <div className="dk-s dark"><div className="dk-play">▶</div><h2>{s.title}</h2><p className="dk-sub">{s.subtitle}</p><p className="dk-per">{s.period}</p><p className="dk-foot">{s.meta}</p></div>);
  if (s.type === 'section') return (
    <div className="dk-s dark sec"><span className="dk-num">{String(sec).padStart(2, '0')}</span><h2>{s.title}</h2><p className="dk-sub">{s.subtitle}</p></div>);
  return (
    <div className="dk-s">
      {s.section && <span className="dk-sec">{s.section}</span>}
      <h3>{s.title}</h3>
      {s.subtitle && <p className="dk-st">{s.subtitle}</p>}
      <div className="dk-body">
        {s.type === 'summary' && <>
          <div className="dk-kpis">{s.kpis.map(k => <div key={k.label}><span>{k.label}</span><b>{k.value}</b><em>{k.sub}</em></div>)}</div>
          <ol className="dk-tk wide">{s.takeaways.map((t, i) => <li key={i}>{t}</li>)}</ol></>}
        {s.type === 'chart' && <div className="dk-split">
          <div className="dk-chart">{s.kpis && <div className="dk-kpis sm">{s.kpis.map(k => <div key={k.label}><span>{k.label}</span><b>{k.value}</b></div>)}</div>}<MiniChart c={s.chart} /></div>
          {s.table ? <MiniTable t={s.table} small /> : <ol className="dk-tk">{(s.takeaways || []).map((t, i) => <li key={i}>{t}</li>)}</ol>}</div>}
        {s.type === 'table' && <MiniTable t={s.table} />}
        {s.type === 'swot' && <div className="dk-swot">{[['S', 'Strengths', '#0F7B3F'], ['W', 'Weaknesses', '#C2410C'], ['O', 'Opportunities', '#3E6FA8'], ['T', 'Threats', '#CB0F22']].map(([q, nm, c]) => (
          <div key={q} style={{ '--qc': c }}><b>{nm}</b><ul>{(s.swot[q] || []).map((t, i) => <li key={i}>{t}</li>)}</ul></div>))}</div>}
        {s.type === 'steps' && <div className="dk-split"><ol className="dk-steps">{s.steps.map((t, i) => <li key={i}>{t}</li>)}</ol>
          {s.stop?.length > 0 && <div className="dk-stop"><b>Stop or move</b><ul>{s.stop.map((t, i) => <li key={i}>{t}</li>)}</ul></div>}</div>}
        {s.type === 'notes' && <ol className="dk-tk wide">{s.points.map((t, i) => <li key={i}>{t}</li>)}</ol>}
      </div>
      <span className="dk-pg">{n}</span>
    </div>
  );
}

function MiniChart({ c }) {
  const rows = c.categories.map((cat, i) => Object.fromEntries([['x', cat], ...c.series.map(s => [s.name, s.values[i]])]));
  const col = (s, i) => s.color ? `#${s.color}` : s.name === US ? RED : PALETTE[i % PALETTE.length];
  const fmt = v => (v === null || v === undefined ? '' : `${Number(v).toLocaleString('en-US', { maximumFractionDigits: 1 })}${c.unit || ''}`);
  if (c.type === 'line') return (
    <ResponsiveContainer width="100%" height={190}><LineChart data={rows} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
      <CartesianGrid stroke="#EEE" vertical={false} /><XAxis dataKey="x" tick={{ fontSize: 8 }} interval="preserveStartEnd" /><YAxis tick={{ fontSize: 8 }} />
      <Legend iconSize={7} wrapperStyle={{ fontSize: 8 }} />
      {c.series.map((s, i) => <Line key={s.name} dataKey={s.name} stroke={col(s, i)} strokeWidth={s.name === US ? 2.5 : 1.2} dot={false} isAnimationActive={false} />)}
    </LineChart></ResponsiveContainer>);
  const horiz = c.type !== 'column';
  const stacked = c.type.startsWith('stacked');
  return (
    <ResponsiveContainer width="100%" height={horiz ? Math.max(150, c.categories.length * 16 + 30) : 190}>
      <BarChart data={rows} layout={horiz ? 'vertical' : 'horizontal'} stackOffset={c.type === 'stacked100_bar' ? 'expand' : undefined} margin={{ top: 4, right: 30, left: horiz ? 0 : -18, bottom: 0 }}>
        {horiz ? [<XAxis key="xa" type="number" hide />, <YAxis key="ya" type="category" dataKey="x" width={92} tick={{ fontSize: 8 }} interval={0} />]
          : [<CartesianGrid key="g" stroke="#EEE" vertical={false} />, <XAxis key="xa" dataKey="x" tick={{ fontSize: 7.5 }} interval={0} />, <YAxis key="ya" tick={{ fontSize: 8 }} />]}
        {c.series.length > 1 && <Legend iconSize={7} wrapperStyle={{ fontSize: 8 }} />}
        {c.series.map((s, i) => (
          <Bar key={s.name} dataKey={s.name} stackId={stacked ? 'a' : undefined} fill={col(s, i)} isAnimationActive={false}>
            {c.series.length === 1 && rows.map(r => <Cell key={r.x} fill={r.x === (c.highlight || US) ? RED : RIVAL} />)}
            {c.series.length === 1 && <LabelList dataKey={s.name} position="right" style={{ fontSize: 8, fontWeight: 700 }} formatter={fmt} />}
          </Bar>))}
      </BarChart>
    </ResponsiveContainer>
  );
}

function MiniTable({ t, small }) {
  return (
    <div className={'dk-tab' + (small ? ' sm' : '')}><table>
      <thead><tr>{t.columns.map(c => <th key={c}>{c}</th>)}</tr></thead>
      <tbody>{t.rows.map((r, i) => <tr key={i} className={t.highlight && r.includes(t.highlight) ? 'us' : ''}>{r.map((v, j) => (
        <td key={j} className={t.mark_col === j ? (v === 'led' ? 'up' : v === 'missed' ? 'down' : '') : ''}>{v}</td>))}</tr>)}</tbody>
    </table></div>
  );
}
