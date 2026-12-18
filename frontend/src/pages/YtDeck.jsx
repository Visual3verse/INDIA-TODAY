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

const normKw = kw => kw.split(';').map(g => g.split('|').map(w => w.trim()).filter(Boolean).join('|')).filter(Boolean).slice(0, 8).join('; ');

export default function DeckTab({ range }) {
  const { lang } = useLang();
  const [kw, setKw] = useState(() => localStorage.getItem('deck-kw') ?? DEFAULT_KW);
  const [ai, setAi] = useState(true);
  const [aiOk, setAiOk] = useState(null);
  const [spec, setSpec] = useState(null);          // the presentation on screen (saved on the server)
  const [saved, setSaved] = useState([]);          // every saved presentation
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [t0, setT0] = useState(0);
  const [now, setNow] = useState(0);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [del, setDel] = useState(null);
  useEffect(() => { if (!pdfBusy) return undefined; const t = setTimeout(() => setPdfBusy(false), 60000); return () => clearTimeout(t); }, [pdfBusy]);
  useEffect(() => { api('/api/yt/ask/status').then(s => { setAiOk(!!s.ok); if (!s.ok) setAi(false); }).catch(() => { setAiOk(false); setAi(false); }); }, []);
  useEffect(() => { localStorage.setItem('deck-kw', kw); }, [kw]);
  useEffect(() => { if (!busy) return undefined; const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, [busy]);
  const loadList = () => api('/api/yt/decks').then(setSaved).catch(() => setSaved([]));
  // open the saved presentation for this period straight away: nothing is worked out again
  useEffect(() => {
    api('/api/yt/decks').then(list => {
      setSaved(list);
      const m = list.find(d => d.start === range[0] && d.end === range[1] && d.keywords === normKw(kw)) || list.find(d => d.start === range[0] && d.end === range[1]);
      if (m) openSaved(m.id);
    }).catch(() => setSaved([]));
  }, [range[0], range[1]]);  // eslint-disable-line react-hooks/exhaustive-deps
  const qs = rebuild => new URLSearchParams({ start: range[0], end: range[1], keywords: kw, ai: ai ? 'true' : 'false', ...(rebuild ? { rebuild: 'true' } : {}) }).toString();
  const openSaved = async id => { setErr(null); try { setSpec(await api(`/api/yt/decks/${id}`)); window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { setErr(String(e.message || e)); } };
  const generate = async ({ download, rebuild } = {}) => {
    setBusy(true); setErr(null); setT0(Date.now()); setNow(Date.now());
    try {
      const s = await api(`/api/yt/deck?${qs(rebuild)}`);
      setSpec(s);
      loadList();
      if (download) window.location.href = `/api/yt/decks/${s.deck.id}/file.pptx`;
    } catch (e) { setErr(String(e.message || e)); }
    setBusy(false);
  };
  const remove = async id => {
    await fetch(`/api/yt/decks/${id}`, { method: 'DELETE' });
    setDel(null);
    if (spec?.deck?.id === id) setSpec(null);
    loadList();
  };
  const addKw = k => setKw(x => (x.split(';').map(s => s.trim().toLowerCase()).includes(k.toLowerCase()) ? x : (x.trim() ? `${x.trim()}; ${k}` : k)));
  const cur = spec?.deck;
  const when = iso => (iso ? new Date(iso + (iso.endsWith('Z') ? '' : 'Z')).toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
  const sameSettings = cur && cur.start === range[0] && cur.end === range[1] && cur.keywords === normKw(kw) && cur.ai === ai;
  return (
    <>
      <div className="fp-head" style={{ '--fc': '#111' }}>
        <div><div className="fp-kick">YouTube · {tx(lang, 'one-click deck', 'एक क्लिक में प्रेज़ेंटेशन')}</div><h2>{tx(lang, 'Presentation', 'प्रेज़ेंटेशन')}</h2>
          <div className="fp-def">{tx(lang, 'The monthly YouTube review, built from the uploaded data in one click. Once made it is saved: it opens and downloads again instantly, as PowerPoint (editable charts) or PDF.',
            'मासिक YouTube समीक्षा, अपलोड किए डेटा से एक क्लिक में। एक बार बनने के बाद सेव रहती है: तुरंत खुलती और डाउनलोड होती है, PowerPoint (एडिट होने वाले चार्ट) या PDF में।')}</div></div>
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
          {sameSettings ? <>
            <a className="btn primary dk-main" href={`/api/yt/decks/${cur.id}/file.pptx`}>⤓ {tx(lang, 'Download PowerPoint', 'PowerPoint डाउनलोड करें')}</a>
            <a className="btn primary dk-main dk-pdf" href={`/api/yt/decks/${cur.id}/file.pdf`} onClick={() => !cur.has_pdf && setPdfBusy(true)}>⤓ {pdfBusy ? tx(lang, 'Making the PDF… (first time only)', 'PDF बन रहा है… (सिर्फ़ पहली बार)') : tx(lang, 'Download PDF', 'PDF डाउनलोड करें')}</a>
            <button className="btn" disabled={busy} onClick={() => generate({ rebuild: true })}>{busy ? tx(lang, `Rebuilding… ${Math.round((now - t0) / 1000)}s`, `फिर से बन रहा है… ${Math.round((now - t0) / 1000)}s`) : tx(lang, '↻ Rebuild with the latest data', '↻ नए डेटा से फिर बनाएँ')}</button>
          </> : <>
            <button className="btn primary dk-main" disabled={busy} onClick={() => generate({ download: true })}>{busy ? tx(lang, `Building… ${Math.round((now - t0) / 1000)}s`, `बन रहा है… ${Math.round((now - t0) / 1000)}s`) : tx(lang, '▶ Generate & download PowerPoint', '▶ बनाएँ और PowerPoint डाउनलोड करें')}</button>
            <button className="btn" disabled={busy} onClick={() => generate()}>{tx(lang, 'Generate and preview', 'बनाएँ और देखें')}</button>
          </>}
          <span className="muted small">{sameSettings
            ? tx(lang, `Saved ${when(cur.created_at)} · opens and downloads instantly` + (cur.stale ? ' · new data has been uploaded since: rebuild to include it' : ''), `${when(cur.created_at)} को सेव · तुरंत खुलती और डाउनलोड होती है` + (cur.stale ? ' · इसके बाद नया डेटा आया है: शामिल करने के लिए फिर बनाएँ' : ''))
            : tx(lang, 'Built once (a minute or two the first time), then saved.', 'एक बार बनती है (पहली बार एक-दो मिनट), फिर सेव रहती है।')}</span>
        </div>
        {err && <div className="ak-err dk-err">{err}</div>}
      </div>
      {saved.length > 0 && (
        <div className="sx-panel dk-saved">
          <b className="dk-saved-h">{tx(lang, `Saved presentations (${saved.length})`, `सेव की गई प्रेज़ेंटेशन (${saved.length})`)}</b>
          <table className="ct"><thead><tr><th>{tx(lang, 'Period', 'अवधि')}</th><th>{tx(lang, 'Keywords', 'कीवर्ड')}</th><th className="n">{tx(lang, 'Slides', 'स्लाइड')}</th><th>{tx(lang, 'Saved', 'सेव')}</th><th /></tr></thead>
            <tbody>{saved.map(d => (
              <tr key={d.id} className={cur?.id === d.id ? 'ours' : ''}>
                <td className="ct-n"><b>{d.start} → {d.end}</b>{d.ai && <span className="ak-badge" style={{ marginLeft: 6 }}>AI</span>}{d.stale && <span className="dk-stale">{tx(lang, 'older data', 'पुराना डेटा')}</span>}</td>
                <td className="dk-kwc">{d.keywords || '–'}</td><td className="n">{d.slides}</td><td>{when(d.created_at)}</td>
                <td className="dk-acts">
                  <button className="btn small" onClick={() => openSaved(d.id)}>{tx(lang, 'Open', 'खोलें')}</button>
                  <a className="btn small" href={`/api/yt/decks/${d.id}/file.pptx`}>PPT</a>
                  <a className="btn small" href={`/api/yt/decks/${d.id}/file.pdf`}>PDF</a>
                  {del === d.id ? <><button className="btn small danger" onClick={() => remove(d.id)}>{tx(lang, 'Delete', 'हटाएँ')}</button><button className="btn small" onClick={() => setDel(null)}>{tx(lang, 'Cancel', 'रद्द')}</button></>
                    : <button className="btn small" title={tx(lang, 'Delete', 'हटाएँ')} onClick={() => setDel(d.id)}>🗑</button>}
                </td></tr>))}</tbody></table>
        </div>
      )}
      {spec && (
        <>
          <div className="dk-meta">{tx(lang, `${spec.slides.length} slides · ${spec.n_videos.toLocaleString('en-US')} videos · ${spec.channels.length} channels · ${spec.period}`, `${spec.slides.length} स्लाइड · ${spec.n_videos.toLocaleString('en-US')} वीडियो · ${spec.channels.length} चैनल · ${spec.period}`)}
            {spec.summary_by_ai && <span className="ak-badge">AI · {tx(lang, 'summary', 'सारांश')}</span>}
            {cur && <span className="muted small">{tx(lang, `saved ${when(cur.created_at)}`, `${when(cur.created_at)} को सेव`)}</span>}</div>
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
        {s.type === 'matrix' && <MiniTable t={{ columns: ['Channel', ...s.cols.map((c, i) => (i >= 8 && i < 12 ? `% ${c}` : i >= 12 ? `Legacy ${c}` : c))], rows: [[`${s.us} rank`, ...s.rank_row], ...s.rows], highlight: s.us }} small />}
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
