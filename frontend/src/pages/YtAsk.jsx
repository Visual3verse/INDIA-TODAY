import React, { useEffect, useRef, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../api.js';
import { useLang } from '../i18n.jsx';
import { tx } from '../components/Bits.jsx';
import { savePng } from '../components/Charts.jsx';
import { num } from './YouTube.jsx';
import { useDrill } from './YtDrill.jsx';
import { STable, downloadCsv } from './YtTable.jsx';

/* Ask AI: type a question, get an answer, a chart and the table behind it.
   A local model (Qwen3 4B Instruct in Ollama, on this computer) reads the question; the numbers come from the database. */

const COLORS = ['#3E6FA8', '#C08A2E', '#2F9A7E', '#8A5FA8', '#0EA5E9', '#DB2777', '#65A30D', '#78716C'];
const US = 'Aaj Tak';
const EXAMPLES = [
  ['Which channel got the most views on Shorts?', 'शॉर्ट्स पर सबसे ज़्यादा व्यूज़ किस चैनल को मिले?'],
  ['Aaj Tak live views every day', 'आज तक के लाइव वीडियो के व्यूज़ हर दिन'],
  ['Compare likes of Aaj Tak and ABP News by hour', 'घंटे के हिसाब से आज तक और एबीपी न्यूज़ के लाइक की तुलना'],
  ['Top 10 Aaj Tak crime videos', 'आज तक के टॉप 10 अपराध वीडियो'],
  ['Aaj Tak posts by category', 'आज तक की कैटेगरी के हिसाब से पोस्ट'],
  ['Which parts of politics get the most views per post?', 'राजनीति के किस हिस्से को प्रति पोस्ट सबसे ज़्यादा व्यूज़ मिले?'],
  ['Share of Shorts, Long form and Live in Aaj Tak posts', 'आज तक की पोस्ट में शॉर्ट्स, लंबे वीडियो और लाइव का हिस्सा'],
  ['Typical views by video length for Shorts', 'शॉर्ट्स में लंबाई के हिसाब से आम व्यूज़'],
  ['Why is Aaj Tak behind in Shorts?', 'आज तक शॉर्ट्स में पीछे क्यों है?'],
  ['Compare Aaj Tak with News18 India', 'आज तक और न्यूज़18 इंडिया की तुलना'],
  ['How many videos did Aaj Tak post in the last 7 days?', 'पिछले 7 दिनों में आज तक ने कितने वीडियो पोस्ट किए?'],
  ['Best time to post Shorts', 'शॉर्ट्स पोस्ट करने का सबसे अच्छा समय'],
];
const STEPS = [['Reading your question', 'आपका सवाल पढ़ रहा है'], ['Working out the numbers', 'आँकड़े निकाल रहा है'], ['Writing the answer', 'जवाब लिख रहा है']];
const KEY = 'yt-ask-chat';

/* Ask AI as a chat: the conversation in order, the box at the bottom, kept until you clear it. */
export default function AskTab({ range }) {
  const { lang } = useLang();
  const [st, setSt] = useState(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(null);           // { q, t0 }
  const [now, setNow] = useState(Date.now());
  const [err, setErr] = useState(null);
  const [hist, setHist] = useState(() => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } });   // oldest first
  const [confirm, setConfirm] = useState(false);
  const endRef = useRef(null);
  useEffect(() => { api('/api/yt/ask/status').then(setSt).catch(() => setSt({ ok: false })); }, []);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(hist.slice(-30))); } catch { /* storage full */ } }, [hist]);
  useEffect(() => { if (!busy) return undefined; const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, [busy]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [hist.length, !!busy]);
  const last = hist[hist.length - 1];
  const ask = async text => {
    const question = (text ?? q).trim();
    if (!question || busy) return;
    setErr(null); setBusy({ q: question, t0: Date.now() }); setNow(Date.now()); setQ('');
    try {
      const r = await fetch('/api/yt/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question, lang, start: range[0], end: range[1], history: last ? [{ question: last.question, plan: last.plan }] : [] }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.detail || r.statusText);
      setHist(h => [...h, { ...j, id: Date.now(), lang, at: new Date().toISOString() }]);
    } catch (e) { setErr(String(e.message || e)); setQ(question); }
    setBusy(null);
  };
  const secs = busy ? Math.round((now - busy.t0) / 1000) : 0;
  const step = secs < 14 ? 0 : secs < 18 ? 1 : 2;
  const clear = () => { setHist([]); setConfirm(false); setErr(null); };
  return (
    <div className="ak-page">
      <div className="fp-head ak-head" style={{ '--fc': '#111' }}>
        <div><div className="fp-kick">{tx(lang, 'Chat with the data', 'डेटा से बात करें')}</div>
          <div className="fp-def">{tx(lang, 'Ask in English or Hindi; “we / our / हम” means Aaj Tak. Every answer comes with a chart and the table behind it, worked out from the uploaded data.', 'अंग्रेज़ी या हिंदी में पूछें; “हम / हमारा” = आज तक। हर जवाब के साथ चार्ट और टेबल, अपलोड किए डेटा से।')}</div></div>
        <div className="ak-hr">
          <div className={'ak-st ' + (st?.ok ? 'ok' : st ? 'no' : '')}>
            <i />{!st ? '…' : st.ok ? tx(lang, `${st.model} · on this computer`, `${st.model} · इसी कंप्यूटर पर`) : tx(lang, 'AI model not available', 'AI मॉडल उपलब्ध नहीं')}
          </div>
          {hist.length > 0 && (confirm
            ? <span className="ak-confirm">{tx(lang, `Delete all ${hist.length} questions?`, `सभी ${hist.length} सवाल हटाएँ?`)} <button className="btn small danger" onClick={clear}>{tx(lang, 'Delete', 'हटाएँ')}</button> <button className="btn small" onClick={() => setConfirm(false)}>{tx(lang, 'Cancel', 'रद्द')}</button></span>
            : <button className="btn small" onClick={() => setConfirm(true)}>🗑 {tx(lang, 'Clear chat', 'चैट साफ़ करें')}</button>)}
        </div>
      </div>
      {st && !st.ok && (
        <div className="sx-panel ak-setup">
          <b>{tx(lang, 'To turn Ask AI on:', 'AI से पूछें चालू करने के लिए:')}</b>
          <ol><li>{tx(lang, 'Install Ollama (ollama.com) on this computer and start it.', 'इस कंप्यूटर पर Ollama (ollama.com) इंस्टॉल करके चालू करें।')}</li>
            <li>{tx(lang, 'Download the model once:', 'मॉडल एक बार डाउनलोड करें:')} <code>ollama pull {st.model || 'qwen3:4b-instruct-2507-q4_K_M'}</code></li>
            <li>{tx(lang, 'Reload this page.', 'यह पेज दोबारा खोलें।')}</li></ol>
          <span className="muted small">{st.reachable ? tx(lang, 'Ollama is running but the model is missing.', 'Ollama चल रहा है पर मॉडल नहीं है।') : tx(lang, `Could not reach Ollama at ${st.url || ''}.`, `${st.url || ''} पर Ollama नहीं मिला।`)}</span>
        </div>
      )}
      <div className="ak-thread">
        {hist.length === 0 && !busy && (
          <div className="ak-empty">
            <b>{tx(lang, 'Try one of these', 'इनमें से कोई पूछें')}</b>
            <div className="ak-ex">{EXAMPLES.map(([en, hi]) => <button key={en} disabled={st?.ok === false} onClick={() => ask(lang === 'hi' ? hi : en)}>{lang === 'hi' ? hi : en}</button>)}</div>
          </div>
        )}
        {hist.map(h => (
          <React.Fragment key={h.id}>
            <div className="ak-me"><span>{h.question}</span></div>
            <Answer h={h} onRemove={() => setHist(x => x.filter(y => y.id !== h.id))} />
          </React.Fragment>
        ))}
        {busy && (<>
          <div className="ak-me"><span>{busy.q}</span></div>
          <div className="sx-panel ak-busy">
            <div className="ak-steps">{STEPS.map(([en, hi], i) => <span key={en} className={i < step ? 'done' : i === step ? 'on' : ''}>{i < step ? '✓' : i === step ? '●' : '○'} {lang === 'hi' ? hi : en}</span>)}<em>{secs}s</em></div>
            <div className="ak-prog"><i style={{ width: `${Math.min(95, secs / 35 * 100)}%` }} /></div>
          </div></>)}
        {err && <div className="sx-panel ak-err">{err}</div>}
        <div ref={endRef} />
      </div>
      <div className="ak-dock">
        <form onSubmit={e => { e.preventDefault(); ask(); }}>
          <textarea value={q} onChange={e => setQ(e.target.value)} rows={2} disabled={!!busy}
            placeholder={last ? tx(lang, 'Ask a follow-up (e.g. “and for ABP News?”) or a new question…', 'आगे का सवाल (जैसे “और एबीपी न्यूज़ के लिए?”) या नया सवाल…') : tx(lang, 'Ask about the data… e.g. Why are our Shorts weak?', 'डेटा के बारे में पूछें… जैसे: हमारे शॉर्ट्स कमज़ोर क्यों हैं?')}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(); } }} />
          <button className="btn primary" disabled={!!busy || !q.trim() || st?.ok === false}>{busy ? '…' : tx(lang, 'Ask', 'पूछें')} ↵</button>
        </form>
        <div className="muted small">{tx(lang, `Period ${range[0]} – ${range[1]} · about 15–30 s per answer · Enter to send, Shift+Enter for a new line`, `अवधि ${range[0]} – ${range[1]} · हर जवाब में लगभग 15–30 सेकंड · भेजने के लिए Enter`)}</div>
      </div>
    </div>
  );
}

function Answer({ h, onRemove }) {
  const { lang } = useLang();
  const drill = useDrill();
  const ref = useRef(null);
  const res = h.result;
  const [view, setView] = useState(h.plan.chart === 'table' || res.kind === 'videos' ? 'table' : h.plan.chart);
  const [showTable, setShowTable] = useState(res.kind === 'videos');
  const series = res.series || [];
  const isCmp = res.kind === 'compare';
  const cols = res.kind === 'videos'
    ? [{ k: 'channel', label: tx(lang, 'Channel', 'चैनल'), num: false }, { k: 'title', label: tx(lang, 'Video', 'वीडियो'), num: false }, { k: 'day', label: tx(lang, 'Day', 'दिन'), num: false },
      { k: 'format', label: tx(lang, 'Format', 'फ़ॉर्मेट'), num: false }, { k: 'views', label: tx(lang, 'Views', 'व्यूज़') }, { k: 'likes', label: tx(lang, 'Likes', 'लाइक') }, { k: 'comments', label: tx(lang, 'Comments', 'कमेंट') }]
    : [{ k: 'x', label: res.x_label, num: false }, ...(series.length ? series.map(s => ({ k: s, label: s })) : [{ k: 'value', label: res.metric_label }, { k: 'posts', label: tx(lang, 'Posts', 'पोस्ट') }])];
  const color = (s, i) => (s === US ? '#CB0F22' : COLORS[i % COLORS.length]);
  const rows = res.rows || [];
  const chartRows = isCmp ? (res.chart_rows || []) : rows;
  const canChart = res.kind !== 'videos' && chartRows.length > 0;
  const types = [['bar', tx(lang, 'Bar', 'बार')], ['line', tx(lang, 'Line', 'लाइन')], ...(series.length ? [] : [['pie', tx(lang, 'Pie', 'पाई')]]), ['table', tx(lang, 'Table', 'टेबल')]];
  const tip = v => (typeof v === 'number' ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : v);
  const H = Math.max(260, view === 'bar' && !series.length && chartRows.length > 12 ? chartRows.length * 24 : 300);
  const horizontal = view === 'bar' && !series.length && chartRows.length > 8;
  return (
    <section className="sx-panel ak-ans" ref={ref}>
      <header className="ak-q">
        <div className="row no-export" style={{ gap: 6, marginLeft: 'auto' }}>
          <button className="png-b" onClick={() => savePng(ref.current, h.plan.title)}>⤓ PNG</button>
          <button className="png-b" onClick={() => downloadCsv(h.plan.title, cols, rows)}>⤓ CSV</button>
          <button className="png-b" onClick={onRemove} title={tx(lang, 'Remove', 'हटाएँ')}>✕</button></div></header>
      <h3 className="ak-title">{h.plan.title}</h3>
      <div className={'ak-a' + (h.explain ? ' ex' : '')}><span className="ak-badge">{h.by_ai ? `AI · ${h.model}` : tx(lang, 'Summary', 'सारांश')}</span><div>{h.explain && <span className="ak-tag">{tx(lang, 'Analysis from the Insights findings', 'इनसाइट्स के निष्कर्षों से विश्लेषण')}</span>}{h.follow_up && <span className="ak-tag">{tx(lang, 'Follow-up', 'आगे का सवाल')}</span>}<Rich text={h.answer} /></div></div>
      {h.facts?.length > 0 && <Facts facts={h.facts} />}
      {canChart && (
        <div className="sx-switch no-export ak-views">{types.map(([k, l]) => <button key={k} aria-pressed={view === k} onClick={() => setView(k)}>{l}</button>)}</div>
      )}
      {canChart && view !== 'table' && (
        <div className="ak-chart">
          <ResponsiveContainer width="100%" height={view === 'pie' ? 320 : H}>
            {view === 'pie' ? (
              <PieChart>
                <Pie data={chartRows.slice(0, 12)} dataKey="value" nameKey="x" outerRadius={120} innerRadius={60} paddingAngle={1} label={e => `${e.x} ${(e.percent * 100).toFixed(0)}%`} isAnimationActive={false}>
                  {chartRows.slice(0, 12).map((r, i) => <Cell key={i} fill={color(r.x, i)} />)}
                </Pie><Tooltip formatter={tip} />
              </PieChart>
            ) : view === 'line' ? (
              <LineChart data={chartRows} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#EEE" vertical={false} /><XAxis dataKey="x" tick={{ fontSize: 11, fill: '#6B7280' }} />
                <YAxis tick={{ fontSize: 11, fill: '#6B7280' }} tickFormatter={v => num(v)} width={56} /><Tooltip formatter={tip} />
                {series.length ? [<Legend key="lg" />, ...series.map((s, i) => <Line key={s} dataKey={s} stroke={color(s, i)} strokeWidth={s === US ? 3 : 1.8} dot={false} isAnimationActive={false} />)]
                  : <Line dataKey="value" name={res.metric_label} stroke="#CB0F22" strokeWidth={2.5} dot={chartRows.length < 40} isAnimationActive={false} />}
              </LineChart>
            ) : horizontal ? (
              <BarChart data={chartRows} layout="vertical" margin={{ top: 4, right: 40, left: 8, bottom: 0 }}>
                <CartesianGrid stroke="#EEE" horizontal={false} /><XAxis type="number" tick={{ fontSize: 11, fill: '#6B7280' }} tickFormatter={v => num(v)} />
                <YAxis type="category" dataKey="x" width={170} tick={{ fontSize: 11.5, fill: '#111' }} interval={0} /><Tooltip formatter={tip} />
                <Bar dataKey="value" name={res.metric_label} radius={[0, 4, 4, 0]} isAnimationActive={false} label={{ position: 'right', fontSize: 11, formatter: v => num(v) }}>
                  {chartRows.map((r, i) => <Cell key={i} fill={r.x === US ? '#CB0F22' : '#3E6FA8'} />)}
                </Bar>
              </BarChart>
            ) : (
              <BarChart data={chartRows} margin={{ top: 16, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#EEE" vertical={false} /><XAxis dataKey="x" tick={{ fontSize: 11, fill: '#6B7280' }} interval={0} angle={chartRows.length > 6 ? -25 : 0} textAnchor={chartRows.length > 6 ? 'end' : 'middle'} height={chartRows.length > 6 ? 70 : 30} />
                <YAxis tick={{ fontSize: 11, fill: '#6B7280' }} tickFormatter={v => num(v)} width={56} /><Tooltip formatter={tip} />
                {series.length ? [<Legend key="lg" />, ...series.map((s, i) => <Bar key={s} dataKey={s} fill={color(s, i)} radius={[3, 3, 0, 0]} isAnimationActive={false} />)]
                  : <Bar dataKey="value" name={res.metric_label} radius={[4, 4, 0, 0]} isAnimationActive={false} label={{ position: 'top', fontSize: 11, formatter: v => num(v) }}>
                    {chartRows.map((r, i) => <Cell key={i} fill={r.x === US ? '#CB0F22' : '#3E6FA8'} />)}</Bar>}
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
      {(view === 'table' || showTable) && rows.length > 0 && (
        <div className="table-wrap ak-table">
          <STable className="ct">
            <thead><tr>{cols.map(c => <th key={c.k} className={c.num === false ? '' : 'n'}>{c.label}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={i} className={r.x === US || r.channel === US ? 'ours' : ''}>{cols.map(c => (
                <td key={c.k} className={c.num === false ? (c.k === 'title' ? 'ak-vt' : '') : 'n'}>
                  {c.k === 'title' ? <a href={r.url} target="_blank" rel="noopener noreferrer">{r.title}</a> : typeof r[c.k] === 'number' ? (isCmp && Math.abs(r[c.k]) >= 1e4 ? num(r[c.k]) : r[c.k].toLocaleString('en-US', { maximumFractionDigits: 2 })) : (r[c.k] ?? '–')}</td>))}</tr>))}</tbody>
          </STable>
        </div>
      )}
      <div className="ak-foot no-export">
        {view !== 'table' && canChart && <button className="sx-link" onClick={() => setShowTable(x => !x)}>{showTable ? tx(lang, 'Hide the table', 'टेबल छिपाएँ') : tx(lang, 'Show the table behind the chart', 'चार्ट के पीछे की टेबल दिखाएँ')}</button>}
        <button className="vv small" onClick={() => drill({ ...h.drill, title: h.plan.title })}>{tx(lang, 'View the videos ›', 'वीडियो देखें ›')}</button>
        <details><summary>{tx(lang, 'How the question was read', 'सवाल कैसे समझा गया')}</summary><p>{h.plan_text}</p>
          <p className="muted small">{tx(lang, 'The AI only chose what to measure; the numbers are computed from the data. The answer text can still word things loosely, so check it against the key numbers and the table.', 'AI ने सिर्फ़ यह चुना कि क्या मापना है; आँकड़े डेटा से निकाले गए हैं। जवाब के शब्द फिर भी ढीले हो सकते हैं, इसलिए मुख्य आँकड़ों और टेबल से मिलाएँ।')}</p></details>
      </div>
    </section>
  );
}


/** The written answer: **headings**, "- " bullets and **bold** words. */
function Rich({ text }) {
  const inline = t => t.split(/(\*\*[^*]+\*\*)/g).map((x, i) => (x.startsWith('**') && x.endsWith('**') ? <b key={i}>{x.slice(2, -2)}</b> : x));
  const blocks = [];
  let list = null;
  (text || '').replace(/([.!?।])\s+-\s+(?=\S)/g, '$1\n- ').split('\n').forEach((raw, i) => {
    const l = raw.trim();
    if (!l) { list = null; return; }
    const head = l.match(/^\*\*([^*]+)\*\*:?\s*(.*)$/);
    if (/^([-•*]|\d+[.)])\s+/.test(l)) {
      if (!list) { list = []; blocks.push({ ul: list, k: i }); }
      list.push(l.replace(/^([-•*]|\d+[.)])\s+/, ''));
    } else if (head) {
      list = null;
      blocks.push({ h: head[1], k: i });
      if (/^([-•*]|\d+[.)])\s+/.test(head[2])) { list = [head[2].replace(/^([-•*]|\d+[.)])\s+/, '')]; blocks.push({ ul: list, k: i + 0.5 }); }
      else if (head[2]) blocks.push({ p: head[2], k: i + 0.5 });
    } else { list = null; blocks.push({ p: l, k: i }); }
  });
  return <div className="ak-rich">{blocks.map(b => (b.h ? <h4 key={b.k}>{b.h}</h4> : b.ul ? <ul key={b.k}>{b.ul.map((x, j) => <li key={j}>{inline(x)}</li>)}</ul> : <p key={b.k}>{inline(b.p)}</p>))}</div>;
}

/** The numbers behind the answer, worked out from the data: the first six, the rest on request. */
function Facts({ facts }) {
  const { lang } = useLang();
  const [all, setAll] = useState(false);
  const shown = all ? facts : facts.slice(0, 6);
  return (
    <div className="ak-fwrap">
      <div className="ak-facts">{shown.map(([k, v], i) => <div key={i}><span>{k}</span><b>{v}</b></div>)}</div>
      {facts.length > 6 && <button className="sx-link" onClick={() => setAll(x => !x)}>{all ? tx(lang, 'Fewer numbers', 'कम आँकड़े') : tx(lang, `All ${facts.length} numbers behind this answer`, `इस जवाब के पीछे के सभी ${facts.length} आँकड़े`)}</button>}
    </div>
  );
}
