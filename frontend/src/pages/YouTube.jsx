import React, { useEffect, useMemo, useRef, useState } from 'react';
import { STable } from './YtTable.jsx';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../api.js';
import { useLang } from '../i18n.jsx';
import { compact, full } from '../format.js';
import DownloadData from '../components/DownloadData.jsx';
import { ChartCard, savePng } from '../components/Charts.jsx';
import { tx, useNarrow } from '../components/Bits.jsx';
import { median, ranks } from '../analytics.js';
import { RED } from '../labels.js';
import { AX, Rivals, Tip } from './Social.jsx';
import { League, apart, board, gapNote, tierOf } from './Scoreboard.jsx';
import { DrillProvider, useDrill } from './YtDrill.jsx';
import KindsTab from './YtKinds.jsx';
import LocalTab from './YtLocal.jsx';
import ViralTab from './YtViral.jsx';
import InsightsTab from './YtInsights.jsx';
import AskTab from './YtAsk.jsx';
import DeckTab from './YtDeck.jsx';
import SimpleDashboard, { CategoryNumbers, DailyTab, FormatNumbers, LengthNumbers, LengthTab, ViewsNumbers, setPeriodDays } from './YtSimple.jsx';

/* YouTube content analysis: one row per video in the uploaded file.
   Every number is one channel's own videos. Channels are compared, never added together. */

export const YT_RED = '#FF0000';
export function YtLogo({ size = 22 }) {
  return (
    <svg width={size * 1.42} height={size} viewBox="0 0 71 50" aria-label="YouTube" role="img" style={{ display: 'inline-block', verticalAlign: 'middle', flex: 'none' }}>
      <rect width="71" height="50" rx="12" fill={YT_RED} />
      <path d="M28 14.5v21l18-10.5z" fill="#fff" />
    </svg>
  );
}

export const FMT = { short: ['Shorts', 'शॉर्ट्स', '#8A5FA8'], video: ['Long form', 'लंबे वीडियो', '#3E6FA8'], live: ['Live', 'लाइव', '#C08A2E'] };
export const FMTS = ['short', 'video', 'live'];
const RIVAL = '#111111', TYPICAL = '#9CA3AF', RIVAL_BAR = '#52525B';
const SECTIONS = [
  ['overview', 'Dashboard', 'डैशबोर्ड'],
  ['insights', 'Insights', 'इनसाइट्स'],
  ['deck', 'Presentation', 'प्रेज़ेंटेशन'],
  ['short', 'Shorts', 'शॉर्ट्स'],
  ['video', 'Long form', 'लंबे वीडियो'],
  ['live', 'Live', 'लाइव'],
  ['kinds', 'Live & Long form', 'लाइव और लंबे वीडियो'],
  ['viral', 'Viral news', 'वायरल खबरें'],
  ['local', 'Local news', 'स्थानीय खबरें'],
  ['daily', 'Daily', 'रोज़ाना'],
  ['length', 'Video length', 'वीडियो की लंबाई'],
];
/** What each tab means: shown on hover and under the tabs. */
const HELP = {
  overview: ['The whole picture: overall trend of every channel, our posts by type, and Shorts, Long form and Live side by side.', 'पूरी तस्वीर: हर चैनल का कुल रुझान, प्रकार के हिसाब से हमारी पोस्ट, और शॉर्ट्स, लंबे वीडियो व लाइव साथ-साथ।'],
  insights: ['The market and what Aaj Tak should do: who wins each video type, topic and programme lift, big days, speed on breaking news, festivals, SWOT and first steps.', 'बाज़ार और आज तक को क्या करना चाहिए: हर वीडियो प्रकार में कौन आगे, विषय और कार्यक्रम की लिफ़्ट, बड़े दिन, ब्रेकिंग न्यूज़ पर रफ़्तार, त्योहार, SWOT और पहले कदम।'],
  deck: ['One click builds the monthly review deck from the uploaded data: preview it here and download it as PowerPoint with editable charts.', 'एक क्लिक में अपलोड किए डेटा से मासिक समीक्षा प्रेज़ेंटेशन: यहाँ देखें और एडिट होने वाले चार्ट के साथ PowerPoint में डाउनलोड करें।'],
  ask: ['Type a question in English or Hindi and get an answer, a chart and the table behind it. A local AI model (Qwen3 4B) reads the question on this computer; the numbers come from the data.', 'अंग्रेज़ी या हिंदी में सवाल लिखें और जवाब, चार्ट और टेबल पाएँ। एक लोकल AI मॉडल (Qwen3 4B) इसी कंप्यूटर पर सवाल पढ़ता है; आँकड़े डेटा से आते हैं।'],
  short: ['Only Shorts: vertical videos (checked with YouTube). Every number here counts Shorts alone.', 'सिर्फ़ शॉर्ट्स: वर्टिकल वीडियो (YouTube से जाँचे)। यहाँ हर आँकड़ा सिर्फ़ शॉर्ट्स का है।'],
  video: ['Only Long form: horizontal uploads and premieres. Live streams are never counted here.', 'सिर्फ़ लंबे वीडियो: हॉरिज़ॉन्टल अपलोड और प्रीमियर। लाइव स्ट्रीम यहाँ कभी नहीं गिनी जातीं।'],
  live: ['Only Live: live streams, whether kept on the channel afterwards or not.', 'सिर्फ़ लाइव: लाइव स्ट्रीम, चाहे बाद में चैनल पर रखी गई हों या नहीं।'],
  kinds: ['How each video was published: normal upload, premiere, live stream kept as a video, live not saved, live now. Long form with and without live.', 'हर वीडियो कैसे पब्लिश हुआ: सामान्य अपलोड, प्रीमियर, वीडियो के रूप में रखी लाइव, सेव नहीं हुई लाइव, अभी लाइव।'],
  viral: ['The biggest stories of the period: who covered each first, when we covered it, how late, or that we missed it.', 'अवधि की सबसे बड़ी खबरें: किसने पहले कवर की, हमने कब, कितनी देर से, या छूट गई।'],
  local: ['News about a state, city, district or village: local vs national vs international, by state, and where we cover less.', 'किसी राज्य, शहर, ज़िले या गांव की खबरें: स्थानीय, राष्ट्रीय और अंतरराष्ट्रीय, राज्य के हिसाब से, और कहाँ हम कम कवर करते हैं।'],
  daily: ['Day by day: posts, views, likes, comments and each per post, for any channel and format, with CSV.', 'दिन-ब-दिन: पोस्ट, व्यूज़, लाइक, कमेंट और प्रति पोस्ट, किसी भी चैनल और फ़ॉर्मेट के लिए, CSV के साथ।'],
  length: ['By video length, from 0 seconds to over an hour: posts, views, likes and comments for every channel.', 'वीडियो की लंबाई के हिसाब से, 0 सेकंड से एक घंटे से ज़्यादा: हर चैनल की पोस्ट, व्यूज़, लाइक और कमेंट।'],
};
const SUB_HELP = {
  numbers: ['The main numbers for this format: ours in large type, then every channel in a table and in sorted charts.', 'इस फ़ॉर्मेट के मुख्य आँकड़े: हमारे बड़े अक्षरों में, फिर हर चैनल टेबल और क्रमवार चार्ट में।'],
  views: ['Everything about views: views, views per post, views per day and posts per day; by category and length; day by day.', 'व्यूज़ के बारे में सब: व्यूज़, प्रति पोस्ट व्यूज़, प्रति दिन व्यूज़ और प्रति दिन पोस्ट; कैटेगरी और लंबाई के हिसाब से; दिन-ब-दिन।'],
  categories: ['Topics (politics, crime, religion …) worked out from titles. Click a category to open it in depth.', 'शीर्षक से तय विषय (राजनीति, अपराध, धर्म …)। गहराई से देखने के लिए कैटेगरी पर क्लिक करें।'],
  length: ['This format by video length: length × channel table, our numbers per length, every channel per length.', 'लंबाई के हिसाब से यह फ़ॉर्मेट: लंबाई × चैनल टेबल, हर लंबाई में हमारे आँकड़े, हर चैनल।'],
  periods: ['Posts, views, likes and comments for every channel, day by day, week by week or month by month.', 'हर चैनल की पोस्ट, व्यूज़, लाइक और कमेंट, दिन, हफ़्ते या महीने के हिसाब से।'],
  deep: ['Why: what made our videos more engaging, what got more views, where we lag competitors and what we missed.', 'क्यों: किससे ज़्यादा एंगेजमेंट मिला, किससे ज़्यादा व्यूज़, कहाँ हम पीछे और क्या छूटा।'],
  top: ['Our most-viewed videos in this format, and the most-viewed across all channels.', 'इस फ़ॉर्मेट में हमारे सबसे ज़्यादा देखे गए वीडियो, और सभी चैनलों के।'],
};

/** Inside each format tab. */
const SUBS = [
  ['numbers', 'Numbers', 'आँकड़े'],
  ['views', 'Views', 'व्यूज़'],
  ['categories', 'Categories', 'कैटेगरी'],
  ['length', 'Video length', 'वीडियो की लंबाई'],
  ['periods', 'Day · Week · Month', 'दिन · हफ़्ता · महीना'],
  ['deep', 'Deep analysis', 'गहरा विश्लेषण'],
  ['top', 'Top videos', 'टॉप वीडियो'],
];

const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (a, b) => { const out = []; for (let d = a; d <= b; d = addDays(d, 1)) out.push(d); return out; };
const loc = lang => (lang === 'hi' ? 'hi-IN' : 'en-GB');
export const dayLabel = (iso, lang, o = { day: 'numeric', month: 'short' }) => new Date(iso + 'T00:00:00Z').toLocaleDateString(loc(lang), { ...o, timeZone: 'UTC' });
const wdLabel = (i, lang) => dayLabel(addDays('2026-11-02', i), lang, { weekday: 'short' });     // 2 Nov 2026 is a Monday
export const hourLabel = h => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
const monthName = (ym, lang) => new Date(ym + '-01T00:00:00Z').toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const num = v => (v === null || v === undefined ? '–' : compact(v));
export const div = (a, b) => (b ? a / b : null);

/** Shares of a whole, to one decimal, that always add up to exactly 100 (largest remainder rounding).
    Rounding each share on its own can give 101% or 99%. */
export function shares(values) {
  const total = values.reduce((a, v) => a + (v || 0), 0);
  if (!total) return values.map(() => 0);
  const raw = values.map(v => (v || 0) / total * 1000);                 // tenths of a percent
  const out = raw.map(Math.floor);
  let left = 1000 - out.reduce((a, v) => a + v, 0);
  raw.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { out[i] += 1; left -= 1; } });
  return out.map(v => v / 10);
}
export const pc = v => `${(v ?? 0).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

/** Our channel is always Aaj Tak (Hindi). */
export const OURS = 'Aaj Tak';
const pickPrimary = names => names.find(n => n.toLowerCase() === OURS.toLowerCase()) || names[0];

/** Months with at least a week of data (India time), newest first. */
function monthsOf(days) {
  const c = {};
  days.forEach(d => { c[d.slice(0, 7)] = (c[d.slice(0, 7)] || 0) + 1; });
  return Object.keys(c).filter(m => c[m] >= 7).sort().reverse();
}
const monthRange = ym => { const e = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)); return [ym + '-01', e.toISOString().slice(0, 10)]; };

export default function YouTube({ meta, only }) {
  const { lang } = useLang();
  const [range, setRange] = useState(null);       // [start, end]
  const [avail, setAvail] = useState(null);       // all days with data
  const [d, setD] = useState(null);
  const [P, setP] = useState(null);
  const [on, setOn] = useState(null);
  const [sec, setSec] = useState(only || 'overview');
  const [sub, setSub] = useState('numbers');   // section inside a format tab
  const [perM, setPerM] = useState('v');         // measure the Day · Week · Month section opens with
  const [cat0, setCat0] = useState(null);       // category the Categories section opens with
  /** open('short' | 'video' | 'live' | 'overview', section, measure, category) */
  const open = (tab, s2 = 'numbers', m, cat) => { if (m) setPerM(m); setCat0(cat || null); setSub(s2); setSec(tab); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  const [tries, setTries] = useState(0);          // server not reachable (e.g. restarting): retry, never claim the data is gone
  useEffect(() => { if (!d?.down) return undefined; const t = setTimeout(() => setTries(n => n + 1), 5000); return () => clearTimeout(t); }, [d]);
  useEffect(() => {        // first load: find the data, open the newest full month
    if (tries) setD(null);
    api('/api/yt/data').then(x => {
      if (x.empty) { setD(x); return; }
      setAvail(x.days_available);
      const ms = monthsOf(x.days_available);
      setRange(ms.length ? monthRange(ms[0]) : [x.start, x.end]);
    }).catch(() => setD({ down: true }));
  }, [tries]);
  useEffect(() => {
    if (!range) return;
    setD(null);
    api(`/api/yt/data?start=${range[0]}&end=${range[1]}`).then(x => {
      setD(x);
      if (x.empty) return;
      const names = x.channels.map(c => c.name);
      setP(pickPrimary(names));
      setOn(prev => (prev ? new Set(names.filter(n => prev.has(n))) : new Set(names)));
    }).catch(() => setD({ down: true }));
  }, [range, meta, tries]);

  const Ms = useMemo(() => (d && !d.empty && P && on ? Object.fromEntries(FMTS.map(f => [f, build(d, P, on, '', f)])) : null), [d, P, on]);
  const M = Ms?.short;

  if (d?.down) return (
    <div className="card empty-yt"><h2>{tx(lang, 'The server is not answering right now', 'सर्वर अभी जवाब नहीं दे रहा')}</h2>
      <p className="muted">{tx(lang, 'It may be restarting. Your data is safe; trying again every 5 seconds…', 'शायद यह दोबारा शुरू हो रहा है। आपका डेटा सुरक्षित है; हर 5 सेकंड में फिर कोशिश…')}</p>
      <button className="btn primary" onClick={() => setTries(n => n + 1)}>{tx(lang, 'Try again now', 'अभी फिर कोशिश करें')}</button></div>);
  if (d?.empty) return <EmptyYt />;
  if (!range || !d || !M) return <div className="loading">…</div>;
  const months = monthsOf(avail || []);
  setPeriodDays(M.days.length);
  const model = { channels: d.channels.map(c => c.name), primary: P, groups: {} };
  const tname = Object.fromEntries((d.topic_names || []).map(([k, en]) => [k, en]));
  const flat = () => d.days.filter(r => M.names.includes(r[0])).map(([c, day, f, t, n, v, l, cm, mx]) =>
    ({ Channel: c, Day: day, Format: FMT[f][0], Category: tname[t] || 'Other', Videos: n, Views: v, Likes: l, Comments: cm, Actions: l + cm, 'Top video views': mx }));

  return (
    <DrillProvider range={range} topicNames={d.topic_names} subNames={d.sub_names}>
      <div className="banner yt-banner">
        <div>
          <div className="banner-eyebrow"><YtLogo size={16} /> {tx(lang, 'YouTube · Hindi news', 'यूट्यूब · हिंदी न्यूज़')}</div>
          <h1 className="banner-title">{only === 'ask' ? tx(lang, 'Ask AI', 'AI से पूछें') : tx(lang, 'YouTube Analysis', 'यूट्यूब विश्लेषण')}</h1>
          <div className="banner-sub">
            <b>{P}</b> {tx(lang, 'vs', 'बनाम')} {M.names.length - 1} {tx(lang, 'channels', 'चैनल')} · {dayLabel(M.start, lang)} – {dayLabel(M.end, lang, { day: 'numeric', month: 'short', year: 'numeric' })}
            {' · '}{tx(lang, 'all times in IST', 'सभी समय IST में')}
          </div>
        </div>
        <div className="actions banner-actions">
          <DownloadData name={`youtube_${M.start}_${M.end}`} rows={flat} />
          <a className="btn" href="#/youtube-upload">{tx(lang, '⤒ Upload data', '⤒ डेटा अपलोड')}</a>
        </div>
      </div>

      <div className="card yt-controls">
        <div className="row" style={{ alignItems: 'center', gap: 8 }}>
          <span className="field">{tx(lang, 'Period', 'अवधि')}</span>
          {avail && monthsOf(avail).length > 1 && <button className={'chip' + (range[0] === avail[0] && range[1] === avail.at(-1) ? ' on' : '')} onClick={() => setRange([avail[0], avail.at(-1)])}>{tx(lang, 'All data', 'पूरा डेटा')}</button>}
          {months.map(m => {
            const [a, b] = monthRange(m);
            return <button key={m} className={'chip' + (range[0] === a && range[1] === b ? ' on' : '')} onClick={() => setRange([a, b])}>{monthName(m, lang)}</button>;
          })}
          <label className="small muted">{tx(lang, 'from', 'से')} <input type="date" value={range[0]} min={avail?.[0]} max={avail?.at(-1)} onChange={e => e.target.value && setRange([e.target.value, range[1]])} /></label>
          <label className="small muted">{tx(lang, 'to', 'तक')} <input type="date" value={range[1]} min={avail?.[0]} max={avail?.at(-1)} onChange={e => e.target.value && setRange([range[0], e.target.value])} /></label>
          <span className="field" style={{ marginLeft: 'auto' }}>{tx(lang, 'Our channel', 'हमारा चैनल')}</span>
          <b style={{ color: RED }}>{P}</b>
        </div>
      </div>
      {!only && <Rivals model={model} on={new Set([...on].filter(n => n !== P))} setOn={s => setOn(new Set([...s, P]))} />}

      {!only && <><div className="sectabs" role="tablist">
        {SECTIONS.map(([id, en, hi]) => <button key={id} role="tab" aria-selected={sec === id} className={'tab-' + id + ' tip'} data-tip={HELP[id]?.[lang === 'hi' ? 1 : 0]} onClick={() => open(id)}>
          {FMT[id] && <i className="tab-dot" style={{ background: FMT[id][2] }} />}{lang === 'hi' ? hi : en}</button>)}
      </div>
      {HELP[sec] && <div className="tab-help"><b>ⓘ</b> {HELP[sec][lang === 'hi' ? 1 : 0]}</div>}</>}
      {sec === 'overview' && <SimpleDashboard Ms={Ms} d={d} open={open} range={range} />}
      {sec === 'length' && <LengthTab Ms={Ms} d={d} />}
      {sec === 'daily' && <DailyTab Ms={Ms} />}
      {sec === 'kinds' && <KindsTab d={d} Ms={Ms} />}
      {sec === 'local' && <LocalTab d={d} Ms={Ms} />}
      {sec === 'viral' && <ViralTab range={range} d={d} P={P} />}
      {sec === 'ask' && <AskTab range={range} />}
      {sec === 'deck' && <DeckTab range={range} />}
      {sec === 'insights' && <InsightsTab key={'in' + sub} range={range} P={P} sub0={sub} />}
      {FMTS.includes(sec) && <FormatPage key={sec} f={sec} M={Ms[sec]} d={d} on={on} range={range} sub={sub} setSub={setSub} perM={perM} cat0={cat0} open={open} />}
    </DrillProvider>
  );
}

/* ---------------- the numbers ---------------- */

const blank = () => ({ n: 0, v: 0, l: 0, c: 0 });
export { Periods };
export function build(d, P, on, topic = '', fmt = '') {
  const names = d.channels.map(c => c.name).filter(n => n === P || on.has(n));
  const info = Object.fromEntries(d.channels.map(c => [c.name, c]));
  const days = daysBetween(d.start, d.end);
  const tot = {}, totF = {}, byDay = {}, hr = {}, wh = {};
  names.forEach(n => {
    tot[n] = blank(); totF[n] = { short: blank(), video: blank(), live: blank() }; byDay[n] = {};
    hr[n] = Array.from({ length: 24 }, () => ({ n: 0, v: 0 })); wh[n] = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ n: 0, v: 0 })));
  });
  const add = (o, n, v, l, c, mx) => { o.n += n; o.v += v; o.l += l; o.c += c; o.mx = Math.max(o.mx || 0, mx || 0); };
  d.days.forEach(([ch, day, f, t, n, v, l, c, mx]) => {
    if (!tot[ch] || (topic && (t || 'other') !== topic) || (fmt && f !== fmt)) return;
    add(tot[ch], n, v, l, c, mx); add(totF[ch][f], n, v, l, c, mx);
    add(byDay[ch][day] || (byDay[ch][day] = blank()), n, v, l, c, mx);
  });
  d.hours.forEach(([ch, f, w, h, n, v, a]) => {
    if (!hr[ch] || (fmt && f !== fmt)) return;
    hr[ch][h].n += n; hr[ch][h].v += v; hr[ch][h].a = (hr[ch][h].a || 0) + (a || 0);
    wh[ch][w][h].n += n; wh[ch][w][h].v += v; wh[ch][w][h].a = (wh[ch][w][h].a || 0) + (a || 0);
  });
  return { P, names, info, days, start: d.start, end: d.end, tot, totF, byDay, hr, wh, rivals: names.filter(n => n !== P), topic, fmt };
}

/** Measures for the overview: each is one channel's own number. */
export const act = o => o.l + o.c;
const MEASURES = [
  { id: 'videos', en: 'Videos posted', hi: 'पोस्ट किए वीडियो', help: ['All formats', 'सभी फ़ॉर्मेट'], get: (M, n) => M.tot[n].n },
  { id: 'views', en: 'Views', hi: 'व्यूज़', help: ['Views of the videos posted in the period', 'अवधि में पोस्ट हुए वीडियो के व्यूज़'], get: (M, n) => M.tot[n].v },
  { id: 'avg', en: 'Views per video', hi: 'प्रति वीडियो व्यूज़', help: ['Views ÷ videos (average)', 'व्यूज़ ÷ वीडियो (औसत)'], get: (M, n) => div(M.tot[n].v, M.tot[n].n) },
  { id: 'actions', en: 'Actions', hi: 'एक्शन', help: ['Likes + comments', 'लाइक + कमेंट'], get: (M, n) => act(M.tot[n]) },
  { id: 'apv', en: 'Actions per video', hi: 'प्रति वीडियो एक्शन', help: ['(Likes + comments) ÷ videos', '(लाइक + कमेंट) ÷ वीडियो'], get: (M, n) => div(act(M.tot[n]), M.tot[n].n) },
  { id: 'apk', en: 'Actions per 1K views', hi: 'प्रति 1K व्यूज़ एक्शन', help: ['How many viewers react', 'कितने दर्शक प्रतिक्रिया देते हैं'], get: (M, n) => div(act(M.tot[n]) * 1000, M.tot[n].v), f: v => v.toLocaleString('en-US', { maximumFractionDigits: 1 }) },
  { id: 'likes', en: 'Likes', hi: 'लाइक', help: ['All videos in the period', 'अवधि के सभी वीडियो'], get: (M, n) => M.tot[n].l },
  { id: 'comments', en: 'Comments', hi: 'कमेंट', help: ['All videos in the period', 'अवधि के सभी वीडियो'], get: (M, n) => M.tot[n].c },
  { id: 'lpv', en: 'Likes per video', hi: 'प्रति वीडियो लाइक', help: ['Likes ÷ videos', 'लाइक ÷ वीडियो'], get: (M, n) => div(M.tot[n].l, M.tot[n].n) },
  { id: 'cpv', en: 'Comments per video', hi: 'प्रति वीडियो कमेंट', help: ['Comments ÷ videos', 'कमेंट ÷ वीडियो'], get: (M, n) => div(M.tot[n].c, M.tot[n].n), f: v => v.toLocaleString('en-US', { maximumFractionDigits: 1 }) },
  { id: 'hits', en: 'Videos over 1M views', hi: '10 लाख+ व्यूज़ वाले वीडियो', help: ['Big hits', 'बड़े हिट'], get: (M, n) => M.info[n].hits_1m?.[M.fmt] ?? 0 },
];
const MID = id => MEASURES.find(m => m.id === id);

function cellOf(M, m) {
  const b = board(M.names, M.P, n => m.get(M, n));
  return { m, b, r: b.find(x => x.primary), of: b.length };
}

function StandCard({ c, onClick }) {
  const { lang } = useLang();
  const { m, r, of } = c;
  if (!r) return null;
  const f = m.f || num;
  return (
    <div className={'st yt-st tier-' + tierOf(r.rank, of) + (onClick ? ' click' : '')} onClick={onClick} role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined}
      onKeyDown={e => onClick && (e.key === 'Enter' || e.key === ' ') && onClick()} title={onClick ? tx(lang, 'Click to see it day, week and month wise', 'दिन, हफ़्ते और महीने के हिसाब से देखने के लिए क्लिक करें') : undefined}>
      <div className="yt-st-label">{lang === 'hi' ? m.hi : m.en}</div>
      <div className="st-top"><span className="st-rank">#{r.rank}</span><span className="st-of">{tx(lang, `of ${of}`, `${of} में`)}</span>
        <span className="st-val" title={full(r.value)}>{f(r.value)}</span></div>
      <div className="st-note">{gapNote(c, lang)}</div>
      <div className="muted small" style={{ marginTop: 2 }}>{m.help[lang === 'hi' ? 1 : 0]}</div>
    </div>
  );
}

const TierLegend = () => {
  const { lang } = useLang();
  return (
    <div className="chart-legend" style={{ marginTop: 8 }}>
      {[['lead', 'Leading (#1)', 'सबसे आगे (#1)'], ['top', 'Top 3', 'टॉप 3'], ['mid', 'Middle', 'बीच में'], ['low', 'Bottom third', 'नीचे के एक-तिहाई']]
        .map(([id, en, hi]) => <span key={id}><i className={'tier-sw tier-' + id} />{lang === 'hi' ? hi : en}</span>)}
    </div>
  );
};

/* ---------------- 1. where we stand ---------------- */

const cnt = v => (v === null || v === undefined ? '–' : v.toLocaleString('en-US'));

/** Category totals per channel from the server summary. */
export function catTotals(d, names, fmt) {
  const keys = (d.topic_names || []).map(x => x[0]);
  const c = {};
  keys.forEach(k => { c[k] = Object.fromEntries(names.map(n => [n, { n: 0, v: 0, l: 0, c: 0, med: null, mx: 0 }])); });
  (d.topics || []).forEach(([ch, k, f, n, v, l, cm, med, mx]) => { if (c[k]?.[ch] && f === fmt) c[k][ch] = { n, v, l, c: cm, med, mx }; });
  return c;
}

function MeasurePick({ list, value, onChange }) {
  const { lang } = useLang();
  return (
    <div className="seg no-export" role="group">
      {list.map(([id, en, hi]) => <button key={id} aria-pressed={value === id} onClick={() => onChange(id)}>{lang === 'hi' ? hi : en}</button>)}
    </div>
  );
}

/* ---------------- 5. best time to post ---------------- */

const TIME_M = [['v', 'Views per video', 'प्रति वीडियो व्यूज़'], ['a', 'Actions per video', 'प्रति वीडियो एक्शन']];
function BestTime({ M }) {
  const { lang } = useLang();
  const ref = useRef(null);
  const [mk, setMk] = useState('v');
  const mname = (lang === 'hi' ? TIME_M.find(x => x[0] === mk)[2] : TIME_M.find(x => x[0] === mk)[1]).toLowerCase();
  const pick = <MeasurePick list={TIME_M} value={mk} onChange={setMk} />;
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const avg = (n, h) => div(M.hr[n][h][mk] || 0, M.hr[n][h].n);
  const rows = hours.map(h => ({ h, label: hourLabel(h), us: avg(M.P, h), typ: median(M.rivals.map(n => avg(n, h))), usN: M.hr[M.P][h].n,
    typN: median(M.rivals.map(n => M.hr[n][h].n)) }));
  const wh = M.wh[M.P];
  const cells = wh.flatMap((row, w) => row.map((o, h) => ({ w, h, n: o.n, a: div(o[mk] || 0, o.n) })));
  const ok = cells.filter(c => c.n >= 5);
  const max = Math.max(1, ...ok.map(c => c.a));
  const best = [...ok].sort((a, b) => b.a - a.a).slice(0, 3);
  const most = [...hours].sort((a, b) => M.hr[M.P][b].n - M.hr[M.P][a].n).slice(0, 3);
  const bestH = [...rows].filter(r => r.usN >= 10).sort((a, b) => b.us - a.us).slice(0, 3);
  return (
    <>
      <ul className="takeaways">
        <li className="good">{tx(lang, `Our videos do best when posted at ${bestH.map(r => r.label + ' IST').join(', ')} (${mname}).`, `हमारे वीडियो ${bestH.map(r => r.label + ' IST').join(', ')} पर पोस्ट होने पर सबसे अच्छा करते हैं (${mname})।`)}</li>
        <li>{tx(lang, `We post the most at ${most.map(h => hourLabel(h) + ' IST').join(', ')}.`, `हम सबसे ज़्यादा ${most.map(h => hourLabel(h) + ' IST').join(', ')} पर पोस्ट करते हैं।`)}</li>
        {best.length > 0 && <li className="good">{tx(lang, `Best slots in the week: ${best.map(c => `${wdLabel(c.w, lang)} ${hourLabel(c.h)} (${num(c.a)}, ${c.n} videos)`).join(' · ')}.`,
          `हफ़्ते के सबसे अच्छे स्लॉट: ${best.map(c => `${wdLabel(c.w, lang)} ${hourLabel(c.h)} (${num(c.a)}, ${c.n} वीडियो)`).join(' · ')}।`)}</li>}
      </ul>
      <div className="grid g2">
        <ChartCard title={tx(lang, `${TIME_M.find(x => x[0] === mk)[1]}, by posting hour (IST)`, `पोस्ट के घंटे (IST) के हिसाब से ${TIME_M.find(x => x[0] === mk)[2]}`)} right={pick} sub={tx(lang, 'Posting time in IST. Ours against the typical rival.', 'पोस्ट का समय IST में। हम बनाम आम प्रतिस्पर्धी।')}
          legend={<div className="chart-legend"><span><i style={{ background: RED }} />{M.P}</span><span><i style={{ background: TYPICAL }} />{tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी')}</span></div>}
          table={{ cols: [tx(lang, 'Hour', 'घंटा'), M.P, tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी')], rows: rows.map(r => [r.label, num(r.us), num(r.typ)]) }}>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#EEE" vertical={false} />
              <XAxis dataKey="label" tick={AX} interval={2} />
              <YAxis tick={AX} tickFormatter={v => compact(v)} width={48} />
              <Tooltip content={<Tip render={p => <><b>{p[0].payload.label}</b>{p.map(s => <div key={s.dataKey}>{s.name}: {num(s.value)}</div>)}</>} />} />
              <Line dataKey="typ" name={tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी')} stroke={TYPICAL} strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
              <Line dataKey="us" name={M.P} stroke={RED} strokeWidth={2.5} dot={{ r: 2.5 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title={tx(lang, 'Videos posted, by hour (IST)', 'घंटे (IST) के हिसाब से पोस्ट किए वीडियो')} sub={tx(lang, 'Posting time in IST. Ours against the typical rival.', 'पोस्ट का समय IST में। हम बनाम आम प्रतिस्पर्धी।')}
          legend={<div className="chart-legend"><span><i style={{ background: RED }} />{M.P}</span><span><i style={{ background: TYPICAL }} />{tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी')}</span></div>}
          table={{ cols: [tx(lang, 'Hour', 'घंटा'), M.P, tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी')], rows: rows.map(r => [r.label, r.usN, r.typN]) }}>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 0 }} barGap={2}>
              <CartesianGrid stroke="#EEE" vertical={false} />
              <XAxis dataKey="label" tick={AX} interval={2} />
              <YAxis tick={AX} width={40} />
              <Tooltip content={<Tip render={p => <><b>{p[0].payload.label}</b>{p.map(s => <div key={s.dataKey}>{s.name}: {s.value}</div>)}</>} />} />
              <Bar dataKey="usN" name={M.P} fill={RED} radius={[3, 3, 0, 0]} isAnimationActive={false} />
              <Bar dataKey="typN" name={tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी')} fill={TYPICAL} radius={[3, 3, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
      <div className="card" ref={ref}>
        <div className="card-head">
          <div><h3>{tx(lang, `${M.P}: when videos do best`, `${M.P}: वीडियो कब सबसे अच्छा करते हैं`)}</h3>
            <div className="card-sub">{tx(lang, `${TIME_M.find(x => x[0] === mk)[1]} by day and posting hour (IST). Darker = more. Slots with fewer than 5 videos are left blank.`,
              `दिन और पोस्ट के घंटे (IST) के हिसाब से ${TIME_M.find(x => x[0] === mk)[2]}। गहरा = ज़्यादा। 5 से कम वीडियो वाले स्लॉट ख़ाली।`)}</div></div>
          <div className="row card-tools">{pick}<button className="btn small ghost no-export" onClick={() => savePng(ref.current, 'youtube best time')}>⤓ PNG</button></div>
        </div>
        <div className="table-wrap" style={{ maxHeight: 'none', border: 0 }}>
          <div className="heat">
            <div />{hours.map(h => <div key={h} className="heat-h">{h % 3 === 0 ? hourLabel(h) : ''}</div>)}
            {wh.map((row, w) => (
              <React.Fragment key={w}>
                <div className="heat-w">{wdLabel(w, lang)}</div>
                {row.map((o, h) => {
                  const a = o.n >= 5 ? div(o[mk] || 0, o.n) : null;
                  const t = a === null ? 0 : Math.sqrt(a / max);
                  return <div key={h} className="heat-c" title={`${wdLabel(w, lang)} ${hourLabel(h)}: ${o.n} ${tx(lang, 'videos', 'वीडियो')}${a !== null ? ` · ${num(a)} ${mname}` : ''}`}
                    style={{ background: a === null ? '#FAFAFA' : `rgba(203,15,34,${0.08 + t * 0.85})`, color: t > 0.55 ? '#fff' : 'var(--g700)' }}>{a !== null && t > 0.35 ? num(a) : ''}</div>;
                })}
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

/* ---------------- 6. top videos ---------------- */

function TopVideos({ M, range, topic = '' }) {
  const { lang } = useLang();
  const f = M.fmt || '';
  const [ours, setOurs] = useState(null);
  const [all, setAll] = useState(null);
  useEffect(() => {
    const q = `start=${range[0]}&end=${range[1]}&fmt=${f}&topic=${topic}&limit=15`;
    api(`/api/yt/top?${q}&channel=${encodeURIComponent(M.P)}`).then(setOurs);
    api(`/api/yt/top?${q}&limit=40`).then(x => setAll(x.filter(v => M.names.includes(v.channel)).slice(0, 15)));
  }, [range, f, M.P, M.names, topic]);
  const pick = null;
  return (
    <div className="grid g2">
      <VideoList title={tx(lang, `${M.P}: top ${FMT[f][0].toLowerCase()}`, `${M.P}: टॉप ${FMT[f][1]}`)} rows={ours} P={M.P} pick={pick} />
      <VideoList title={tx(lang, `Top ${FMT[f][0].toLowerCase()} across the channels`, `सभी चैनलों के टॉप ${FMT[f][1]}`)} rows={all} P={M.P} pick={pick} showChannel />
    </div>
  );
}

function VideoList({ title, rows, P, pick, showChannel }) {
  const { lang } = useLang();
  const ref = useRef(null);
  return (
    <div className="card" ref={ref}>
      <div className="card-head"><div><h3>{title}</h3><div className="card-sub">{tx(lang, 'Views at the time of the file. Click a title to open it on YouTube.', 'फ़ाइल बनने तक के व्यूज़। यूट्यूब पर खोलने के लिए शीर्षक पर क्लिक करें।')}</div></div>
        <div className="row card-tools">{pick}<button className="btn small ghost no-export" onClick={() => savePng(ref.current, title)}>⤓ PNG</button></div></div>
      {!rows ? <div className="loading">…</div> : !rows.length ? <p className="muted">{tx(lang, 'No videos.', 'कोई वीडियो नहीं।')}</p> : (
        <table className="lg vids"><colgroup><col style={{ width: 40 }} /><col /><col style={{ width: 76 }} /></colgroup><tbody>{rows.map((v, i) => (
          <tr key={v.url} className={showChannel && v.channel === P ? 'ours' : ''}>
            <td className="lg-pos"><span className={'lg-num' + (i === 0 ? ' first' : '')}>{i + 1}</span></td>
            <td className="lg-name"><a href={v.url} target="_blank" rel="noopener noreferrer" className="vid-t">{v.title}</a>
              <div className="muted small">{showChannel && <b style={{ color: v.channel === P ? RED : 'var(--ink)' }}>{v.channel} · </b>}
                {dayLabel(v.day, lang)}, {hourLabel(v.hour)} IST · <span style={{ color: FMT[v.fmt][2], fontWeight: 800 }}>{FMT[v.fmt][lang === 'hi' ? 1 : 0]}</span>
                {' · '}{num(v.likes)} {tx(lang, 'likes', 'लाइक')} · {num(v.comments)} {tx(lang, 'comments', 'कमेंट')}</div></td>
            <td className="lg-val" title={full(v.views)}>{num(v.views)}</td>
          </tr>
        ))}</tbody></table>
      )}
    </div>
  );
}

function EmptyYt() {
  const { lang } = useLang();
  return (
    <div className="card empty">
      <YtLogo size={34} />
      <h2>{tx(lang, 'No YouTube data yet', 'अभी यूट्यूब डेटा नहीं')}</h2>
      <p className="muted">{tx(lang, 'Upload the YouTube content file (one sheet per channel). The analysis appears straight away.', 'यूट्यूब कंटेंट फ़ाइल अपलोड करें (हर चैनल की एक शीट)। विश्लेषण तुरंत दिखेगा।')}</p>
      <a className="btn primary" href="#/youtube-upload">{tx(lang, 'Upload YouTube data', 'यूट्यूब डेटा अपलोड करें')}</a>
    </div>
  );
}

/* ---------------- per-video comparison chart ---------------- */

const PV_M = [
  ['avg', 'Views per video', 'प्रति वीडियो व्यूज़'],
  ['apv', 'Actions per video', 'प्रति वीडियो एक्शन'],
  ['lpv', 'Likes per video', 'प्रति वीडियो लाइक'],
  ['cpv', 'Comments per video', 'प्रति वीडियो कमेंट'],
];

function PerVideo({ M }) {
  const { lang } = useLang();
  const narrow = useNarrow();
  const [mk, setMk] = useState('avg');
  const m = MID(mk), f = m.f || num;
  const rows = M.names.map(n => ({ name: n, value: m.get(M, n) })).filter(r => r.value !== null).sort((a, b) => b.value - a.value);
  const typ = median(M.rivals.map(n => m.get(M, n)));
  const name = lang === 'hi' ? m.hi : m.en;
  return (
    <ChartCard title={tx(lang, `${name}: every channel`, `${name}: हर चैनल`)}
      sub={tx(lang, `Each channel’s own average. Actions = likes + comments. Typical rival: ${f(typ)}.`, `हर चैनल का अपना औसत। एक्शन = लाइक + कमेंट। आम प्रतिस्पर्धी: ${f(typ)}।`)}
      right={<MeasurePick list={PV_M} value={mk} onChange={setMk} />}
      table={{ cols: [tx(lang, 'Channel', 'चैनल'), name], rows: rows.map(r => [r.name, f(r.value)]) }}>
      <ResponsiveContainer width="100%" height={Math.max(220, rows.length * 30)}>
        <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 56, left: 0, bottom: 0 }} barCategoryGap={5}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="name" width={narrow ? 100 : 150} tick={({ x, y, payload }) => (
            <text x={x} y={y} dy={4} textAnchor="end" fontSize={12} fontWeight={payload.value === M.P ? 900 : 600} fill={payload.value === M.P ? RED : '#3F3F46'}>{payload.value}</text>)} />
          <Tooltip cursor={{ fill: '#F3F3F4' }} content={<Tip render={p => <><b>{p[0].payload.name}</b><div>{name}: {f(p[0].value)}</div></>} />} />
          <Bar dataKey="value" radius={[0, 3, 3, 0]} isAnimationActive={false}
            label={{ position: 'right', fontSize: 11.5, fontWeight: 800, fill: '#111', formatter: v => f(v) }}
            shape={p => <rect x={p.x} y={p.y} width={Math.max(0, p.width)} height={p.height} rx={3} fill={p.payload.name === M.P ? RED : RIVAL_BAR} />} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

/* ---------------- video length ---------------- */

const LEN_M = [
  ['pv', 'Views per video', 'प्रति वीडियो व्यूज़', o => div(o.v, o.n)],
  ['apv', 'Actions per video', 'प्रति वीडियो एक्शन', o => div(o.l + o.c, o.n)],
  ['n', 'Videos posted', 'पोस्ट किए वीडियो', o => o.n || null],
  ['share', '% of videos', 'वीडियो का %', (o, t) => (t ? Math.round(o.n / t * 1000) / 10 : null)],
];
const lenLabel = (b, lang) => (b === '0' ? tx(lang, '0 · no length (live)', '0 · लंबाई नहीं (लाइव)') : b === '60+' ? tx(lang, '60+ min', '60+ मिनट') : `${b.replace('-', '–')} ${tx(lang, 'min', 'मिनट')}`);

function Lengths({ M, d }) {
  const { lang } = useLang();
  const ref = useRef(null);
  const [mk, setMk] = useState('pv');
  const B = d.buckets || [];
  const cube = {};
  M.names.forEach(n => { cube[n] = Object.fromEntries(B.map(b => [b, { n: 0, v: 0, l: 0, c: 0, med: null }])); });
  (d.durations || []).forEach(([c, b, f, n, v, l, cm, med]) => { if (cube[c]?.[b] && f === M.fmt) cube[c][b] = { n, v, l, c: cm, med }; });
  const [, en, hi, get] = LEN_M.find(x => x[0] === mk);
  const val = (n, b) => get(cube[n][b], M.tot[n].n);
  const f = mk === 'share' ? (v => (v === null ? '–' : `${v}%`)) : mk === 'n' ? (v => (v === null ? '–' : v.toLocaleString('en-US'))) : num;
  const name = lang === 'hi' ? hi : en;
  const rows = B.map(b => ({ b, label: lenLabel(b, lang), us: val(M.P, b), typ: median(M.rivals.map(n => val(n, b))), usN: cube[M.P][b].n }));
  const rk = Object.fromEntries(B.map(b => [b, ranks(M.names, n => (cube[n][b].n ? val(n, b) : null))]));
  const pv = b => div(cube[M.P][b].v, cube[M.P][b].n);
  const enough = B.filter(b => cube[M.P][b].n >= 20);
  const bestB = [...enough].sort((a, b) => pv(b) - pv(a))[0];
  const mostB = [...B].sort((a, b) => cube[M.P][b].n - cube[M.P][a].n)[0];
  const order = [...M.names].sort((a, b) => M.tot[b].v - M.tot[a].v);
  return (
    <>
      <ul className="takeaways">
        {bestB && <li className="good">{tx(lang, `Our ${lenLabel(bestB, lang)} videos get the most views per video: ${num(pv(bestB))} (${cube[M.P][bestB].n.toLocaleString('en-US')} videos).`,
          `हमारे ${lenLabel(bestB, lang)} वाले वीडियो को प्रति वीडियो सबसे ज़्यादा व्यूज़: ${num(pv(bestB))} (${cube[M.P][bestB].n.toLocaleString('en-US')} वीडियो)।`)}</li>}
        {mostB && <li>{tx(lang, `Most of our videos are ${lenLabel(mostB, lang)}: ${Math.round(cube[M.P][mostB].n / M.tot[M.P].n * 100)}% of what we post.`,
          `हमारे ज़्यादातर वीडियो ${lenLabel(mostB, lang)} के हैं: कुल पोस्ट का ${Math.round(cube[M.P][mostB].n / M.tot[M.P].n * 100)}%।`)}</li>}
        <li>{tx(lang, 'Length groups: 0 = no length in the file (live now or premiere), then 0–5 min, 5–10 min, 10–20 min, 20–60 min and over an hour.',
          'लंबाई के समूह: 0 = फ़ाइल में लंबाई नहीं (लाइव या प्रीमियर), फिर 0–5, 5–10, 10–20, 20–60 मिनट और एक घंटे से ज़्यादा।')}</li>
      </ul>
      <ChartCard title={tx(lang, `${name} by video length`, `वीडियो की लंबाई के हिसाब से ${name}`)} sub={tx(lang, `${M.P} against the typical rival in each length group.`, `हर लंबाई समूह में ${M.P} बनाम आम प्रतिस्पर्धी।`)}
        right={<MeasurePick list={LEN_M} value={mk} onChange={setMk} />}
        legend={<div className="chart-legend"><span><i style={{ background: RED }} />{M.P}</span><span><i style={{ background: TYPICAL }} />{tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी')}</span></div>}
        table={{ cols: [tx(lang, 'Length', 'लंबाई'), M.P, tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी'), tx(lang, 'Our videos', 'हमारे वीडियो'), tx(lang, 'Our rank', 'हमारी रैंक')],
          rows: rows.map(r => [r.label, f(r.us), f(r.typ), r.usN.toLocaleString('en-US'), rk[r.b].map[M.P] ? `#${rk[r.b].map[M.P]} / ${rk[r.b].of}` : '–']) }}>
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={rows} margin={{ top: 18, right: 12, left: 0, bottom: 0 }} barGap={3}>
            <CartesianGrid stroke="#EEE" vertical={false} />
            <XAxis dataKey="label" tick={AX} interval={0} />
            <YAxis tick={AX} width={48} tickFormatter={v => (mk === 'share' ? `${v}%` : compact(v))} />
            <Tooltip cursor={{ fill: '#F3F3F4' }} content={<Tip render={p => <><b>{p[0].payload.label}</b>{p.map(s => <div key={s.dataKey}>{s.name}: {f(s.value)}</div>)}<div>{tx(lang, 'Our videos', 'हमारे वीडियो')}: {p[0].payload.usN}</div></>} />} />
            <Bar dataKey="us" name={M.P} fill={RED} radius={[3, 3, 0, 0]} isAnimationActive={false} label={{ position: 'top', fontSize: 11, fontWeight: 800, fill: '#111', formatter: v => f(v) }} />
            <Bar dataKey="typ" name={tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी')} fill={TYPICAL} radius={[3, 3, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
      <div className="card" ref={ref}>
        <div className="card-head">
          <div><h3>{tx(lang, `Every channel by video length · ${name}`, `लंबाई के हिसाब से हर चैनल · ${name}`)}</h3>
            <div className="card-sub">{tx(lang, 'Each box is shaded by the rank in that length group. Our row is red.', 'हर बॉक्स उस लंबाई समूह की रैंक से रंगा है। हमारी पंक्ति लाल है।')}</div></div>
          <div className="row card-tools"><MeasurePick list={LEN_M} value={mk} onChange={setMk} />
            <button className="btn small ghost no-export" onClick={() => savePng(ref.current, 'youtube video length')}>⤓ PNG</button></div>
        </div>
        <div className="table-wrap" style={{ maxHeight: 'none' }}>
          <STable className="wk">
            <thead><tr><th>{tx(lang, 'Channel', 'चैनल')}</th>{B.map(b => <th key={b} className="n">{lenLabel(b, lang)}</th>)}</tr></thead>
            <tbody>{order.map(n => (
              <tr key={n} className={n === M.P ? 'ours' : ''}><td><b>{n}</b></td>
                {B.map(b => { const r = rk[b].map[n]; return <td key={b} className={'n ' + (r ? 'tier-' + tierOf(r, rk[b].of) : '')}>{cube[n][b].n ? f(val(n, b)) : '–'}{r ? <small> #{r}</small> : null}</td>; })}
              </tr>
            ))}</tbody>
          </STable>
        </div>
        <TierLegend />
      </div>
    </>
  );
}

/* ---------------- day · week · month ---------------- */

const PER_M = [
  ['n', 'Posts', 'पोस्ट', o => o.n || null, true],
  ['v', 'Views', 'व्यूज़', o => (o.n ? o.v : null)],
  ['l', 'Likes', 'लाइक', o => (o.n ? o.l : null)],
  ['c', 'Comments', 'कमेंट', o => (o.n ? o.c : null)],
  ['vpp', 'Views per post', 'प्रति पोस्ट व्यूज़', o => div(o.v, o.n)],
  ['lpp', 'Likes per post', 'प्रति पोस्ट लाइक', o => div(o.l, o.n)],
  ['cpp', 'Comments per post', 'प्रति पोस्ट कमेंट', o => div(o.c, o.n), false, true],
];
const GRAN = [['day', 'Day', 'दिन'], ['week', 'Week', 'हफ़्ता'], ['month', 'Month', 'महीना']];

/** Periods of the range: days, 7-day weeks from the start, or calendar months. */
function periodsOf(M, g, lang) {
  if (g === 'day') return M.days.map(day => ({ key: day, label: dayLabel(day, lang, { weekday: 'short', day: 'numeric', month: 'short' }), days: [day] }));
  if (g === 'week') {
    const out = [];
    for (let i = 0; i < M.days.length; i += 7) {
      const ds = M.days.slice(i, i + 7);
      out.push({ key: ds[0], label: `${tx(lang, 'Week', 'हफ़्ता')} ${out.length + 1}`, sub: `${dayLabel(ds[0], lang)} – ${dayLabel(ds.at(-1), lang)}${ds.length < 7 ? tx(lang, ` (${ds.length} days)`, ` (${ds.length} दिन)`) : ''}`, days: ds });
    }
    return out;
  }
  const by = {};
  M.days.forEach(day => { (by[day.slice(0, 7)] = by[day.slice(0, 7)] || []).push(day); });
  return Object.entries(by).map(([ym, ds]) => ({ key: ym, label: monthName(ym, lang), sub: ds.length < 28 ? tx(lang, `${ds.length} days`, `${ds.length} दिन`) : '', days: ds }));
}

function sumDays(M, n, ds) {
  const o = blank();
  ds.forEach(day => { const x = M.byDay[n][day]; if (x) { o.n += x.n; o.v += x.v; o.l += x.l; o.c += x.c; o.mx = Math.max(o.mx || 0, x.mx || 0); } });
  return o;
}

function Periods({ M, m0 = 'v', embedded }) {
  const { lang } = useLang();
  const drill = useDrill();
  const narrow = useNarrow();
  const ref = useRef(null), ref2 = useRef(null);
  const [g, setG] = useState('day');
  const [mk, setMk] = useState(m0);
  const [, en, hi, get, isCount, small] = PER_M.find(x => x[0] === mk) || PER_M[0];
  const mname = lang === 'hi' ? hi : en;
  const f = isCount ? (v => (v === null ? '–' : v.toLocaleString('en-US'))) : small ? (v => (v === null ? '–' : v.toLocaleString('en-US', { maximumFractionDigits: 1 }))) : num;
  const P = M.P;
  const per = useMemo(() => periodsOf(M, g, lang).map(p => {
    const agg = Object.fromEntries(M.names.map(n => [n, sumDays(M, n, p.days)]));
    const rk = ranks(M.names, n => get(agg[n]));
    const lead = M.names.find(n => rk.map[n] === 1);
    return { ...p, agg, rk, lead, us: get(agg[P]), leadV: lead ? get(agg[lead]) : null, typ: median(M.rivals.map(n => get(agg[n]))) };
  }).filter(p => M.names.some(n => p.agg[n].n)), [M, g, lang, mk]);
  const order = [P, ...[...M.rivals].sort((a, b) => (get(M.tot[b]) ?? -1) - (get(M.tot[a]) ?? -1))];
  const won = per.filter(p => p.rk.map[P] === 1).length, top3 = per.filter(p => p.rk.map[P] <= 3).length;
  const bestP = [...per].sort((a, b) => (a.rk.map[P] ?? 99) - (b.rk.map[P] ?? 99))[0];
  const worstP = [...per].sort((a, b) => (b.rk.map[P] ?? 0) - (a.rk.map[P] ?? 0))[0];
  const gname = lang === 'hi' ? GRAN.find(x => x[0] === g)[2] : GRAN.find(x => x[0] === g)[1].toLowerCase();
  const cal = g === 'day' && per.length ? [...Array((new Date(per[0].key + 'T00:00:00Z').getUTCDay() + 6) % 7).fill(null), ...per] : null;
  return (
    <>
      <div className="card yt-controls">
        <div className="row" style={{ alignItems: 'center', gap: 10 }}>
          <span className="field">{tx(lang, 'Show by', 'किस हिसाब से')}</span><MeasurePick list={GRAN} value={g} onChange={setG} />
          <span className="field" style={{ marginLeft: 8 }}>{tx(lang, 'Measure', 'पैमाना')}</span><MeasurePick list={PER_M} value={mk} onChange={setMk} />
        </div>
      </div>

      {per.length > 1 && (
        <ChartCard title={tx(lang, `${mname} by ${gname}`, `${gname} के हिसाब से ${mname}`)}
          sub={tx(lang, `${P} against the highest channel of each ${gname} and the typical competitor.${['v', 'mx', 'pv', 'a', 'l', 'c', 'apv'].includes(mk) ? ' Views, likes and comments belong to the videos posted in that period, counted when the file was made.' : ''}`,
            `${P} बनाम हर ${gname} का सबसे ज़्यादा वाला चैनल और आम प्रतिस्पर्धी।${['v', 'mx', 'pv', 'a', 'l', 'c', 'apv'].includes(mk) ? ' व्यूज़, लाइक और कमेंट उस अवधि में पोस्ट हुए वीडियो के हैं, फ़ाइल बनने तक।' : ''}`)}
          legend={<div className="chart-legend"><span><i style={{ background: RED }} />{P}</span><span><i style={{ background: RIVAL }} />{tx(lang, 'Highest channel', 'सबसे ज़्यादा वाला चैनल')}</span>
            <span><i style={{ background: TYPICAL }} />{tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी')}</span></div>}>
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={per} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#EEE" vertical={false} />
              <XAxis dataKey="label" tick={AX} interval={g === 'day' ? (narrow ? 6 : 2) : 0} tickFormatter={v => (g === 'day' ? v.replace(/^\S+\s/, '') : v)} />
              <YAxis tick={AX} tickFormatter={v => compact(v)} width={52} />
              <Tooltip content={<Tip render={p => <><b>{p[0].payload.label}</b>
                <div>{P}: {f(p[0].payload.us)}</div><div>{tx(lang, 'Highest', 'सबसे ज़्यादा')}: {p[0].payload.lead} {f(p[0].payload.leadV)}</div>
                <div>{tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी')}: {f(p[0].payload.typ)}</div></>} />} />
              <Line dataKey="typ" stroke={TYPICAL} strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
              <Line dataKey="leadV" stroke={RIVAL} strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line dataKey="us" stroke={RED} strokeWidth={2.5} dot={{ r: 2.5 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      )}

      <div className="card" ref={ref2}>
        <div className="card-head">
          <div><h3>{tx(lang, `${mname}: every channel, ${gname} by ${gname}`, `${mname}: हर चैनल, ${gname}-दर-${gname}`)}</h3>
            <div className="card-sub">{tx(lang, `${P} is the first column (red); channels are in order of their total ${mname.toLowerCase()}. The highest number in each row is in bold green. Click any number to see those videos.`, `${P} पहला कॉलम (लाल) है; चैनल अपने कुल ${mname} के क्रम में हैं। हर पंक्ति में सबसे बड़ा आँकड़ा हरे रंग में।`)}</div></div>
          <button className="btn small ghost no-export" onClick={() => savePng(ref2.current, `youtube ${mname} by ${g}`)}>⤓ PNG</button>
        </div>
        <div className="table-wrap" style={{ maxHeight: g === 'day' ? 620 : 'none' }}>
          <STable className="wk pertable">
            <thead><tr><th>{tx(lang, GRAN.find(x => x[0] === g)[1], GRAN.find(x => x[0] === g)[2])}</th>{order.map(n => <th key={n} className={'n' + (n === P ? ' ours-h' : '')}>{n}</th>)}</tr></thead>
            <tbody>
              {per.map(p => (
                <tr key={p.key}>
                  <td><b>{p.label}</b>{p.sub && <div className="muted small">{p.sub}</div>}</td>
                  {order.map(n => <td key={n} className={'n pickc' + (n === P ? ' ours-c' : '') + (p.rk.map[n] === 1 ? ' top-c' : '')}
                    onClick={() => p.agg[n].n && drill({ channel: n, fmt: M.fmt, topic: M.topic || undefined, start: p.days[0], end: p.days.at(-1), title: `${n} · ${FMT[M.fmt][lang === 'hi' ? 1 : 0]} · ${p.label}` })}>{f(get(p.agg[n]))}</td>)}
                </tr>
              ))}
              <tr className="tot-row">
                <td><b>{tx(lang, 'Whole period', 'पूरी अवधि')}</b></td>
                {order.map(n => <td key={n} className={'n' + (n === P ? ' ours-c' : '')}><b>{f(get(M.tot[n]))}</b></td>)}
              </tr>
            </tbody>
          </STable>
        </div>
      </div>
    </>
  );
}

/* ---------------- categories ---------------- */

const CAT_M = [
  ['v', 'Views', 'व्यूज़', o => o.v || null],
  ['n', 'Videos', 'वीडियो', o => o.n || null, true],
  ['l', 'Likes', 'लाइक', o => o.l || null],
  ['c', 'Comments', 'कमेंट', o => o.c || null],
  ['a', 'Actions', 'एक्शन', o => (o.l + o.c) || null],
  ['pv', 'Views per video', 'प्रति वीडियो व्यूज़', o => div(o.v, o.n)],
  ['apv', 'Actions per video', 'प्रति वीडियो एक्शन', o => div(o.l + o.c, o.n)],
  ['mx', 'Top video views', 'टॉप वीडियो के व्यूज़', o => o.mx || null],
];

function Categories({ M, d, on, range, t0 = null }) {
  const { lang } = useLang();
  const ref = useRef(null);
  const [t, setT0] = useState(t0);
  const setT = k => { setT0(k); window.scrollTo({ top: 0 }); };
  const [mk, setMk] = useState('v');
  const P = M.P;
  const names = Object.fromEntries((d.topic_names || []).map(([k, en, hi]) => [k, lang === 'hi' ? hi : en]));
  const keys = (d.topic_names || []).map(x => x[0]);
  const C = useMemo(() => {
    const c = {};
    keys.forEach(k => { c[k] = Object.fromEntries(M.names.map(n => [n, { n: 0, v: 0, l: 0, c: 0, med: null, mx: 0 }])); });
    (d.topics || []).forEach(([ch, k, f, n, v, l, cm, med, mx]) => { if (c[k]?.[ch] && f === M.fmt) c[k][ch] = { n, v, l, c: cm, med, mx }; });
    return c;
  }, [d, M]);
  const MT = useMemo(() => (t ? build(d, P, on, t, M.fmt) : null), [d, P, on, t, M.fmt]);
  if (t && MT) return <CategoryDetail t={t} name={names[t]} C={C[t]} M={M} MT={MT} range={range} back={() => setT(null)} />;

  const [, en, hi, get, isCount] = CAT_M.find(x => x[0] === mk);
  const f = isCount ? (v => (v === null ? '–' : v.toLocaleString('en-US'))) : num;
  const mname = lang === 'hi' ? hi : en;
  const ourV = M.tot[P].v || 1;
  const sh = Object.fromEntries(keys.map((k, i) => [k, shares(keys.map(x => C[x][P].v))[i]]));
  const info = keys.map(k => {
    const rk = ranks(M.names, n => get(C[k][n])), rv = ranks(M.names, n => C[k][n].v || null);
    const lead = M.names.find(n => rv.map[n] === 1);
    return { k, us: C[k][P], share: sh[k], rank: rk.map[P], of: rk.of, vrank: rv.map[P], vof: rv.of, lead, leadV: lead ? C[k][lead].v : 0 };
  }).filter(x => x.us.n || x.of);
  const byShare = [...info].filter(x => x.k !== 'other').sort((a, b) => b.share - a.share);
  const good = info.filter(x => x.k !== 'other' && x.vrank && x.vrank <= 3 && x.us.n >= 20).sort((a, b) => a.vrank - b.vrank);
  const weak = info.filter(x => x.k !== 'other' && x.vrank && x.vrank > Math.ceil(x.vof / 2) && x.us.n >= 20).sort((a, b) => b.vrank - a.vrank);
  const order = [P, ...M.rivals];
  return (
    <>
      <ul className="takeaways">
        {byShare[0] && <li className="good">{tx(lang, `Trending most for us: ${names[byShare[0].k]} — ${pc(byShare[0].share)} of our views (${num(byShare[0].us.v)} from ${byShare[0].us.n.toLocaleString('en-US')} videos), #${byShare[0].vrank} of ${byShare[0].vof} channels.`,
          `हमारे लिए सबसे ज़्यादा ट्रेंडिंग: ${names[byShare[0].k]} — हमारे व्यूज़ का ${pc(byShare[0].share)} (${byShare[0].us.n.toLocaleString('en-US')} वीडियो से ${num(byShare[0].us.v)}), ${byShare[0].vof} चैनलों में #${byShare[0].vrank}।`)}</li>}
        {good.length > 0 && <li className="good">{tx(lang, `Doing well (top 3 on views): ${good.map(x => `${names[x.k]} #${x.vrank}`).join(', ')}.`, `अच्छा कर रहे हैं (व्यूज़ में टॉप 3): ${good.map(x => `${names[x.k]} #${x.vrank}`).join(', ')}।`)}</li>}
        {weak.length > 0 && <li className="bad">{tx(lang, `Lacking (bottom half on views): ${weak.map(x => `${names[x.k]} #${x.vrank} (#1 ${x.lead}: ${num(x.leadV)} vs our ${num(x.us.v)})`).join(' · ')}.`,
          `कमज़ोर (व्यूज़ में नीचे के आधे): ${weak.map(x => `${names[x.k]} #${x.vrank} (#1 ${x.lead}: ${num(x.leadV)}, हमारे ${num(x.us.v)})`).join(' · ')}।`)}</li>}
        <li>{tx(lang, 'Categories come from words in each video title (Hindi and English). Click any category to open its full analysis.', 'कैटेगरी हर वीडियो के शीर्षक के शब्दों से बनती हैं (हिंदी और अंग्रेज़ी)। पूरा विश्लेषण देखने के लिए किसी भी कैटेगरी पर क्लिक करें।')}</li>
      </ul>

      <div className="cat-grid">
        {[...info].sort((a, b) => b.us.v - a.us.v).map(x => (
          <button key={x.k} className={'cat st tier-' + (x.vrank ? tierOf(x.vrank, x.vof) : 'mid')} onClick={() => setT(x.k)}>
            <div className="cat-head"><span className="yt-st-label">{names[x.k]}</span><span className="st-rank">#{x.vrank ?? '–'}<small> / {x.vof}</small></span></div>
            <div className="cat-share">{tx(lang, `${pc(x.share)} of our ${FMT[M.fmt][0].toLowerCase()} views`, `हमारे ${FMT[M.fmt][1]} व्यूज़ का ${pc(x.share)}`)}</div>
            <div className="cat-nums">
              <div><small>{tx(lang, 'Views', 'व्यूज़')}</small><b>{num(x.us.v)}</b></div>
              <div><small>{tx(lang, 'Videos', 'वीडियो')}</small><b>{x.us.n.toLocaleString('en-US')}</b></div>
              <div><small>{tx(lang, 'Likes', 'लाइक')}</small><b>{num(x.us.l)}</b></div>
              <div><small>{tx(lang, 'Comments', 'कमेंट')}</small><b>{num(x.us.c)}</b></div>
              <div><small>{tx(lang, 'Actions', 'एक्शन')}</small><b>{num(x.us.l + x.us.c)}</b></div>
            </div>
            <div className="st-note">{x.vrank === 1 ? tx(lang, 'We lead on views', 'व्यूज़ में हम आगे') : x.lead ? tx(lang, `#1 ${x.lead}: ${num(x.leadV)} views`, `#1 ${x.lead}: ${num(x.leadV)} व्यूज़`) : ''}</div>
            <div className="cat-go">{tx(lang, 'Open analysis →', 'विश्लेषण खोलें →')}</div>
          </button>
        ))}
      </div>
      <TierLegend />

      <div className="card" ref={ref} style={{ marginTop: 16 }}>
        <div className="card-head">
          <div><h3>{tx(lang, `Every category, every channel · ${mname}`, `हर कैटेगरी, हर चैनल · ${mname}`)}</h3>
            <div className="card-sub">{tx(lang, 'Shaded by rank within the category. Click a row to open that category.', 'कैटेगरी के अंदर रैंक से रंगा। कैटेगरी खोलने के लिए पंक्ति पर क्लिक करें।')}</div></div>
          <div className="row card-tools"><MeasurePick list={CAT_M} value={mk} onChange={setMk} />
            <button className="btn small ghost no-export" onClick={() => savePng(ref.current, `youtube categories ${mname}`)}>⤓ PNG</button></div>
        </div>
        <div className="table-wrap" style={{ maxHeight: 'none' }}>
          <STable className="wk pertable">
            <thead><tr><th>{tx(lang, 'Category', 'कैटेगरी')}</th><th className="n">{tx(lang, 'Our rank', 'हमारी रैंक')}</th>
              {order.map(n => <th key={n} className={'n' + (n === P ? ' ours-h' : '')}>{n}</th>)}</tr></thead>
            <tbody>{[...info].sort((a, b) => b.us.v - a.us.v).map(x => {
              const rk = ranks(M.names, n => get(C[x.k][n]));
              return (
                <tr key={x.k} className="clickrow" onClick={() => setT(x.k)}>
                  <td><b>{names[x.k]}</b></td><td className="n"><b>#{rk.map[P] ?? '–'}</b></td>
                  {order.map(n => { const r = rk.map[n]; return <td key={n} className={'n ' + (r ? 'tier-' + tierOf(r, rk.of) : '') + (n === P ? ' ours-c' : '')}>{f(get(C[x.k][n]))}{r ? <small> #{r}</small> : null}</td>; })}
                </tr>
              );
            })}</tbody>
          </STable>
        </div>
      </div>
    </>
  );
}

function CategoryDetail({ t, name, C, M, MT, range, back }) {
  const { lang } = useLang();
  const ref = useRef(null);
  const P = M.P;
  const cols = CAT_M.map(([id, en, hi, get, isCount]) => ({ id, name: lang === 'hi' ? hi : en, get, f: isCount ? (v => (v === null ? '–' : v.toLocaleString('en-US'))) : num, rk: ranks(M.names, n => get(C[n])) }));
  const cards = cols.map(c => {
    const b = board(M.names, P, n => c.get(C[n]));
    return { m: { id: c.id, en: c.name, hi: c.name, help: ['', ''], f: c.f }, b, r: b.find(x => x.primary), of: b.length };
  });
  const order = [...M.names].sort((a, b) => C[b].v - C[a].v);
  const first = cards.filter(c => c.r?.rank === 1).length;
  return (
    <>
      <div className="row" style={{ alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <button className="btn" onClick={back}>{tx(lang, '← All categories', '← सभी कैटेगरी')}</button>
        <h2 style={{ margin: 0 }}>{name}</h2>
        <span className="muted">{tx(lang, `${P}: #1 on ${first} of ${cards.length} measures`, `${P}: ${cards.length} में ${first} पैमानों पर #1`)}</span>
      </div>
      <div className="card">
        <h3>{tx(lang, `Where ${P} stands in ${name}`, `${name} में ${P} कहाँ है`)}</h3>
        <div className="yt-stand" style={{ marginTop: 10 }}>{cards.map(c => <StandCard key={c.m.id} c={c} />)}</div>
        <TierLegend />
      </div>
      <div className="card" ref={ref} style={{ marginTop: 16 }}>
        <div className="card-head">
          <div><h3>{tx(lang, `${name}: totals for every channel`, `${name}: हर चैनल के कुल आँकड़े`)}</h3>
            <div className="card-sub">{tx(lang, 'Each channel’s own videos in this category. Rank in small type. Actions = likes + comments.', 'इस कैटेगरी में हर चैनल के अपने वीडियो। छोटे अक्षरों में रैंक। एक्शन = लाइक + कमेंट।')}</div></div>
          <button className="btn small ghost no-export" onClick={() => savePng(ref.current, `youtube ${name} totals`)}>⤓ PNG</button>
        </div>
        <div className="table-wrap" style={{ maxHeight: 'none' }}>
          <STable className="wk pertable">
            <thead><tr><th>{tx(lang, 'Channel', 'चैनल')}</th>{cols.map(c => <th key={c.id} className="n">{c.name}</th>)}</tr></thead>
            <tbody>{order.map(n => (
              <tr key={n} className={n === P ? 'ours' : ''}><td><b>{n}</b></td>
                {cols.map(c => { const r = c.rk.map[n]; return <td key={c.id} className={'n ' + (r ? 'tier-' + tierOf(r, c.rk.of) : '')}>{c.f(c.get(C[n]))}{r ? <small> #{r}</small> : null}</td>; })}
              </tr>
            ))}</tbody>
          </STable>
        </div>
      </div>
      <h3 style={{ margin: '22px 0 10px' }}>{tx(lang, `${name}: day, week and month`, `${name}: दिन, हफ़्ता और महीना`)}</h3>
      <Periods M={MT} m0="v" embedded />
      <h3 style={{ margin: '22px 0 10px' }}>{tx(lang, `${name}: top videos`, `${name}: टॉप वीडियो`)}</h3>
      <TopVideos M={M} range={range} topic={t} />
    </>
  );
}

/* ---------------- one format: Shorts / Long videos / Live ---------------- */

function FormatPage({ f, M, d, on, range, sub, setSub, perM, cat0, open }) {
  const { lang } = useLang();
  const name = lang === 'hi' ? FMT[f][1] : FMT[f][0];
  return (
    <>
      <div className="fp-head" style={{ '--fc': FMT[f][2] }}>
        <div><div className="fp-kick">{M.P} · YouTube</div><h2>{name}</h2>
          <div className="fp-def">{{ short: tx(lang, 'Vertical videos (checked with YouTube); videos not checked yet: up to 60 s, or up to 3 min tagged #shorts', 'वर्टिकल वीडियो (YouTube से जाँचे); बिना जाँच वाले: 60 सेकंड तक, या #shorts वाले 3 मिनट तक'),
            video: tx(lang, 'Horizontal uploads that are not live streams', 'लाइव के अलावा हॉरिज़ॉन्टल अपलोड'),
            live: tx(lang, 'Live streams: no length in the file, or 20 min+ with LIVE in the title', 'लाइव स्ट्रीम: फ़ाइल में लंबाई नहीं, या शीर्षक में LIVE के साथ 20 मिनट+')}[f]}</div></div>
        <div className="fp-subs">{SUBS.map(([id, en, hi]) => <button key={id} aria-pressed={sub === id} className="tip" data-tip={SUB_HELP[id]?.[lang === 'hi' ? 1 : 0]} onClick={() => setSub(id)}>{lang === 'hi' ? hi : en}</button>)}</div>
      </div>
      {SUB_HELP[sub] && <div className="tab-help sub" style={{ '--fc': FMT[f][2] }}><b>ⓘ</b> {SUB_HELP[sub][lang === 'hi' ? 1 : 0]}</div>}
      {sub === 'numbers' && <FormatNumbers M={M} />}
      {sub === 'views' && <ViewsNumbers M={M} d={d} />}
      {sub === 'categories' && <CategoryNumbers key={cat0 || 'all'} M={M} d={d} t0={cat0} />}
      {sub === 'length' && <LengthNumbers M={M} d={d} />}
      {sub === 'periods' && <Periods key={perM} M={M} m0={perM} />}
      {sub === 'deep' && <DeepAnalysis M={M} range={range} />}
      {sub === 'top' && <TopVideos M={M} range={range} />}
    </>
  );
}

function FormatOverview({ M, setSub }) {
  const { lang } = useLang();
  const ref = useRef(null);
  const fname = lang === 'hi' ? FMT[M.fmt][1] : FMT[M.fmt][0];
  const cells = MEASURES.map(m => cellOf(M, m)).filter(c => c.r).map(c => ({ ...c, m: { ...c.m, en: `${FMT[M.fmt][0]} · ${c.m.en}`, hi: `${FMT[M.fmt][1]} · ${c.m.hi}` } }));
  const sorted = [...cells].sort((a, b) => a.r.rank / a.of - b.r.rank / b.of);
  const best = sorted.slice(0, 3), worst = sorted.slice(-3).reverse().filter(c => c.r.rank > 1);
  return (
    <>
      <div className="card" ref={ref}>
        <div className="card-head">
          <div><h3>{tx(lang, `${M.P} · ${fname}: where we stand`, `${M.P} · ${fname}: हम कहाँ हैं`)}</h3>
            <div className="card-sub">{tx(lang, `Only ${fname.toLowerCase()} are counted here. Rank among ${M.names.length} channels, ${dayLabel(M.start, lang)} – ${dayLabel(M.end, lang)}. Click a box to see it day, week and month wise.`,
              `यहाँ सिर्फ़ ${fname} गिने गए हैं। ${M.names.length} चैनलों में रैंक, ${dayLabel(M.start, lang)} – ${dayLabel(M.end, lang)}। दिन, हफ़्ते और महीने के हिसाब से देखने के लिए बॉक्स पर क्लिक करें।`)}</div></div>
          <button className="btn small ghost no-export" onClick={() => savePng(ref.current, `youtube ${fname} where we stand`)}>⤓ PNG</button>
        </div>
        <div className="grid g2" style={{ marginBottom: 12 }}>
          <ul className="takeaways" style={{ margin: 0 }}>{best.map(c => <li key={c.m.id} className="good">{tx(lang, `Strong: ${c.m.en} — #${c.r.rank} of ${c.of}; ${gapNote(c, lang)}.`, `मज़बूत: ${c.m.hi} — ${c.of} में #${c.r.rank}; ${gapNote(c, lang)}।`)}</li>)}</ul>
          <ul className="takeaways" style={{ margin: 0 }}>{worst.map(c => <li key={c.m.id} className="bad">{tx(lang, `Lacking: ${c.m.en} — #${c.r.rank} of ${c.of}; ${gapNote(c, lang)}.`, `कमज़ोर: ${c.m.hi} — ${c.of} में #${c.r.rank}; ${gapNote(c, lang)}।`)}</li>)}</ul>
        </div>
        <div className="yt-stand">{cells.map(c => <StandCard key={c.m.id} c={c} onClick={() => setSub('periods')} />)}</div>
        <div className="row" style={{ marginTop: 8, gap: 8 }}><TierLegend /><button className="link" style={{ marginLeft: 'auto' }} onClick={() => setSub('deep')}>{tx(lang, 'Why? Open the deep analysis →', 'क्यों? गहरा विश्लेषण खोलें →')}</button></div>
      </div>
      <PerVideo M={M} />
      <div className="grid g2" style={{ marginTop: 16 }}>
        <League title={tx(lang, `${fname} · views`, `${fname} · व्यूज़`)} rows={cellOf(M, MID('views')).b} tint={FMT[M.fmt][2]} fmt={num} showChange={false} />
        <League title={tx(lang, `${fname} · views per video`, `${fname} · प्रति वीडियो व्यूज़`)} sub={tx(lang, 'Views ÷ videos posted.', 'व्यूज़ ÷ पोस्ट किए वीडियो।')}
          rows={cellOf(M, MID('avg')).b} tint={FMT[M.fmt][2]} fmt={num} showChange={false} />
      </div>
    </>
  );
}

/* ---------------- deep analysis ---------------- */

const DIMS = [['topic', 'Category', 'कैटेगरी'], ['length', 'Video length', 'लंबाई'], ['hour', 'Posting time (IST)', 'पोस्ट का समय (IST)'], ['weekday', 'Day of week', 'हफ़्ते का दिन'], ['title', 'Title style', 'शीर्षक की शैली']];
const TRAITS = {
  script_hindi: ['Title mostly in Hindi', 'शीर्षक ज़्यादातर हिंदी में'], script_english: ['Title mostly in English letters', 'शीर्षक ज़्यादातर अंग्रेज़ी अक्षरों में'],
  question: ['Question in the title (?)', 'शीर्षक में सवाल (?)'], exclaim: ['Exclamation in the title (!)', 'शीर्षक में (!)'],
  hashtags3: ['3 or more hashtags', '3 या ज़्यादा हैशटैग'], no_hashtag: ['No hashtags', 'कोई हैशटैग नहीं'], says_live: ['Says LIVE', 'LIVE लिखा'],
  breaking: ['Says Breaking / बड़ी खबर', 'Breaking / बड़ी खबर लिखा'], exclusive: ['Says Exclusive', 'Exclusive लिखा'], pipes: ['Uses | separators', '| से अलग हिस्से'],
  number: ['Has a number', 'संख्या है'], long_title: ['Long title (over 80 characters)', 'लंबा शीर्षक (80+ अक्षर)'], short_title: ['Short title (80 characters or less)', 'छोटा शीर्षक (80 अक्षर तक)'],
};
const WD = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

function DeepAnalysis({ M, range }) {
  const { lang } = useLang();
  const drill = useDrill();
  const [ins, setIns] = useState(null);
  const [dim, setDim] = useState('topic');
  const refT = useRef(null);
  useEffect(() => { setIns(null); api(`/api/yt/insights?fmt=${M.fmt}&start=${range[0]}&end=${range[1]}&channel=${encodeURIComponent(M.P)}`).then(setIns).catch(() => setIns({ empty: true })); }, [M.fmt, M.P, range]);
  if (!ins) return <div className="loading">{tx(lang, 'Working it out… (up to half a minute the first time)', 'विश्लेषण हो रहा है… (पहली बार आधा मिनट तक)')}</div>;
  if (ins.empty || !ins.base[M.P]) return <p className="muted">{tx(lang, 'No videos in this format.', 'इस फ़ॉर्मेट में कोई वीडियो नहीं।')}</p>;
  const P = M.P, fname = lang === 'hi' ? FMT[M.fmt][1] : FMT[M.fmt][0];
  const rivals = ins.channels.filter(n => n !== P && M.names.includes(n));
  const tn = Object.fromEntries((ins.topic_names || []).map(([k, en, hi]) => [k, lang === 'hi' ? hi : en]));
  const label = key => {
    const [dm, k] = key.split('|');
    if (dm === 'topic') return tn[k] || k;
    if (dm === 'length') return lenLabel(k, lang);
    if (dm === 'weekday') return wdLabel(WD[k], lang);
    if (dm === 'title') return TRAITS[k]?.[lang === 'hi' ? 1 : 0] || k;
    return `${k} IST`;
  };
  const dimName = key => { const d0 = DIMS.find(x => x[0] === key.split('|')[0]); return lang === 'hi' ? d0[2] : d0[1]; };
  const B = ins.base[P];
  const r2 = x => (x === null || x === undefined ? null : Math.round(x * 100) / 100);
  const mkBase = { avg: median(rivals.map(n => ins.base[n]?.avg ?? null)), apk: r2(median(rivals.map(n => ins.base[n]?.apk ?? null))) };
  const minN = Math.max(10, Math.round(B.n * 0.01));
  const rows = Object.entries(ins.segments).map(([key, by]) => {
    const us = by[P];
    const rv = rivals.map(n => by[n]).filter(x => x && x.n >= 5);
    const mk = { avg: median(rv.map(x => x.avg)), apk: r2(median(rv.map(x => x.apk))), share: median(rivals.map(n => by[n]?.share ?? 0)),
      lift: median(rivals.filter(n => by[n]?.n >= 5 && ins.base[n]?.avg).map(n => by[n].avg / ins.base[n].avg)) };
    return { key, dim: key.split('|')[0], us, mk, liftV: us && B.avg ? us.avg / B.avg : null, liftE: us && B.apk ? us.apk / B.apk : null,
      gap: us && mk.avg ? us.avg / mk.avg - 1 : null };
  });
  const ok = r => r.us && r.us.n >= minN;
  const pctx = x => `${x >= 0 ? '+' : '−'}${Math.round(Math.abs(x) * 100)}%`;
  const times = x => (x >= 1.95 ? `${Math.round(x * 10) / 10}×` : pctx(x - 1));
  const engaging = rows.filter(r => ok(r) && r.liftE >= 1.15).sort((a, b) => b.liftE * Math.log(b.us.n) - a.liftE * Math.log(a.us.n)).slice(0, 6);
  const viewsUp = rows.filter(r => ok(r) && r.liftV >= 1.2).sort((a, b) => b.liftV * Math.log(b.us.n) - a.liftV * Math.log(a.us.n)).slice(0, 6);
  // missed: competitors post a bigger part of their videos here than we do, and it works for them (or it beats ours)
  const missed = rows.filter(r => r.dim !== 'title' && r.mk.share >= 1.5 && (r.us?.share ?? 0) < r.mk.share * 0.75
      && (r.mk.lift >= 1.1 || (r.gap !== null && r.gap <= -0.25)))
    .sort((a, b) => (b.mk.share - (b.us?.share ?? 0)) * Math.max(b.mk.lift || 1, 1) - (a.mk.share - (a.us?.share ?? 0)) * Math.max(a.mk.lift || 1, 1)).slice(0, 6);
  const lag = rows.filter(r => ok(r) && r.gap !== null && r.gap <= -0.25).sort((a, b) => a.gap * a.us.n - b.gap * b.us.n).slice(0, 6);
  const overpost = rows.filter(r => ok(r) && r.dim !== 'title' && r.us.share >= Math.max(5, r.mk.share * 1.4) && r.liftV < 0.85).sort((a, b) => b.us.share - a.us.share).slice(0, 4);

  const HB = { '12–6 AM': [0, 6], '6–9 AM': [6, 9], '9 AM–12 PM': [9, 12], '12–3 PM': [12, 15], '3–6 PM': [15, 18], '6–9 PM': [18, 21], '9 PM–12 AM': [21, 24] };
  const LB = { '0': [0, 0], '0-5': [1, 300], '5-10': [301, 600], '10-20': [601, 1200], '20-60': [1201, 3600], '60+': [3601, undefined] };
  const filt = key => {
    const [dm, k] = key.split('|');
    if (dm === 'topic') return { topic: k };
    if (dm === 'length') return { len_min: LB[k]?.[0], len_max: LB[k]?.[1] };
    if (dm === 'hour') return { hour_from: HB[k]?.[0], hour_to: HB[k]?.[1] };
    if (dm === 'weekday') return { weekday: WD[k] };
    return null;                                   // title style: no filter for it
  };
  const Item = ({ r, children }) => {
    const fl = filt(r.key);
    return (
      <li className={fl ? 'pick' : ''} onClick={fl ? () => drill({ channel: P, fmt: M.fmt, ...fl, extra: `${dimName(r.key)}: ${label(r.key)}`, title: `${P} · ${fname} · ${label(r.key)}` }) : undefined}>
        <span className="dp-dim">{dimName(r.key)}{fl && <span className="vv-arrow"> · {tx(lang, 'videos ›', 'वीडियो ›')}</span>}</span><b>{label(r.key)}</b><span className="dp-txt">{children}</span></li>
    );
  };
  const tbl = rows.filter(r => r.dim === dim && (r.us?.n || r.mk.share)).sort((a, b) => {
    if (dim === 'hour') return ins.hour_blocks.indexOf(a.key.split('|')[1]) - ins.hour_blocks.indexOf(b.key.split('|')[1]);
    if (dim === 'weekday') return WD[a.key.split('|')[1]] - WD[b.key.split('|')[1]];
    if (dim === 'length') return ins.buckets.indexOf(a.key.split('|')[1]) - ins.buckets.indexOf(b.key.split('|')[1]);
    return (b.us?.n ?? 0) - (a.us?.n ?? 0);
  });
  return (
    <>
      <div className="dp-verdict">
        <div><small>{tx(lang, `${fname} · our views per video`, `${fname} · हमारे प्रति वीडियो व्यूज़`)}</small><b>{num(B.avg)}</b><span>{tx(lang, `typical competitor ${num(mkBase.avg)}`, `आम प्रतिस्पर्धी ${num(mkBase.avg)}`)}</span></div>
        <div><small>{tx(lang, `${fname} · actions per 1K views`, `${fname} · प्रति 1K व्यूज़ एक्शन`)}</small><b>{B.apk ?? '–'}</b><span>{tx(lang, `typical competitor ${mkBase.apk ?? '–'}`, `आम प्रतिस्पर्धी ${mkBase.apk ?? '–'}`)}</span></div>
        <div><small>{tx(lang, `${fname} · actions per video`, `${fname} · प्रति वीडियो एक्शन`)}</small><b>{B.apv}</b><span>{tx(lang, `${cnt(B.n)} videos`, `${cnt(B.n)} वीडियो`)}</span></div>
        <p>{tx(lang, `How to read this: every group below compares our ${fname.toLowerCase()} in that group with our usual ${fname.toLowerCase()} (what lifted us), and with the typical competitor in the same group (where we lag). Groups need at least ${minN} of our videos.`,
          `कैसे पढ़ें: नीचे हर समूह में हमारे ${fname} की तुलना हमारे आम ${fname} से (किससे फ़ायदा हुआ) और उसी समूह में आम प्रतिस्पर्धी से (कहाँ पीछे) की गई है। समूह में हमारे कम से कम ${minN} वीडियो होने चाहिए।`)}</p>
      </div>

      <div className="dp-grid">
        <section className="dp good">
          <h3>{tx(lang, 'What made us more engaging', 'किससे ज़्यादा एंगेजमेंट मिला')}</h3>
          <div className="card-sub">{tx(lang, `Groups where our actions per 1K views beat our usual ${B.apk}.`, `जहाँ हमारे प्रति 1K व्यूज़ एक्शन हमारे आम ${B.apk} से ज़्यादा रहे।`)}</div>
          <ul>{engaging.length ? engaging.map(r => <Item key={r.key} r={r}>{tx(lang, `${r.us.apk} actions per 1K views (${times(r.liftE)} our usual) · ${cnt(r.us.n)} videos`, `${r.us.apk} प्रति 1K व्यूज़ एक्शन (हमारे आम का ${times(r.liftE)}) · ${cnt(r.us.n)} वीडियो`)}</Item>)
            : <li className="muted">{tx(lang, 'No group clearly above our usual.', 'कोई समूह साफ़ तौर पर ऊपर नहीं।')}</li>}</ul>
        </section>
        <section className="dp good">
          <h3>{tx(lang, 'What got us more views', 'किससे ज़्यादा व्यूज़ मिले')}</h3>
          <div className="card-sub">{tx(lang, `Groups where our views per video beat our usual ${num(B.avg)}.`, `जहाँ हमारे प्रति वीडियो व्यूज़ हमारे आम ${num(B.avg)} से ऊपर रहे।`)}</div>
          <ul>{viewsUp.length ? viewsUp.map(r => <Item key={r.key} r={r}>{tx(lang, `${num(r.us.avg)} views per video (${times(r.liftV)} our usual) · ${cnt(r.us.n)} videos`, `प्रति वीडियो ${num(r.us.avg)} व्यूज़ (हमारे आम का ${times(r.liftV)}) · ${cnt(r.us.n)} वीडियो`)}</Item>)
            : <li className="muted">{tx(lang, 'No group clearly above our usual.', 'कोई समूह साफ़ तौर पर ऊपर नहीं।')}</li>}</ul>
        </section>
        <section className="dp bad">
          <h3>{tx(lang, 'Where we lag competitors', 'जहाँ हम प्रतिस्पर्धियों से पीछे')}</h3>
          <div className="card-sub">{tx(lang, 'Same group, our views per video against the typical competitor’s. Biggest impact first.', 'उसी समूह में हमारे प्रति वीडियो व्यूज़ बनाम आम प्रतिस्पर्धी के। सबसे बड़ा असर पहले।')}</div>
          <ul>{lag.length ? lag.map(r => <Item key={r.key} r={r}>{tx(lang, `${num(r.us.avg)} views per video vs typical competitor ${num(r.mk.avg)} (${pctx(r.gap)}) · ${cnt(r.us.n)} of our videos`, `प्रति वीडियो ${num(r.us.avg)} व्यूज़ बनाम आम प्रतिस्पर्धी ${num(r.mk.avg)} (${pctx(r.gap)}) · हमारे ${cnt(r.us.n)} वीडियो`)}</Item>)
            : <li className="muted">{tx(lang, 'We are not far behind in any group.', 'किसी समूह में हम बहुत पीछे नहीं।')}</li>}</ul>
        </section>
        <section className="dp miss">
          <h3>{tx(lang, 'What we missed', 'हमने क्या छोड़ा')}</h3>
          <div className="card-sub">{tx(lang, 'Groups that do well for competitors, where we post much less than they do.', 'जो समूह प्रतिस्पर्धियों के लिए अच्छा करते हैं, पर जहाँ हम उनसे बहुत कम पोस्ट करते हैं।')}</div>
          <ul>{missed.length ? missed.map(r => <Item key={r.key} r={r}>{tx(lang, `${Math.round(r.mk.share * 10) / 10}% of a typical competitor’s videos, only ${Math.round((r.us?.share ?? 0) * 10) / 10}% of ours; competitors get ${times(r.mk.lift)} their usual views here${r.us ? ` (our views per video ${num(r.us.avg)} vs their ${num(r.mk.avg)})` : ''}`,
            `आम प्रतिस्पर्धी के ${Math.round(r.mk.share * 10) / 10}% वीडियो, हमारे सिर्फ़ ${Math.round((r.us?.share ?? 0) * 10) / 10}%; यहाँ प्रतिस्पर्धियों को अपने आम का ${times(r.mk.lift)} व्यूज़${r.us ? ` (हमारे प्रति वीडियो व्यूज़ ${num(r.us.avg)}, उनके ${num(r.mk.avg)})` : ''}`)}</Item>)
            : <li className="muted">{tx(lang, 'No clear gap.', 'कोई साफ़ कमी नहीं।')}</li>}</ul>
          {overpost.length > 0 && <>
            <h4>{tx(lang, 'Effort not paying off', 'मेहनत का फ़ायदा नहीं')}</h4>
            <ul>{overpost.map(r => <Item key={r.key} r={r}>{tx(lang, `${pc(r.us.share)} of our videos (typical competitor ${pc(r.mk.share)}) but our views per video are ${num(r.us.avg)}, ${times(r.liftV)} our usual`,
              `हमारे ${pc(r.us.share)} वीडियो (आम प्रतिस्पर्धी ${pc(r.mk.share)}), पर प्रति वीडियो व्यूज़ ${num(r.us.avg)}, हमारे आम का ${times(r.liftV)}`)}</Item>)}</ul></>}
        </section>
      </div>

      <div className="card" ref={refT} style={{ marginTop: 16 }}>
        <div className="card-head">
          <div><h3>{tx(lang, `${fname}: group by group`, `${fname}: समूह-दर-समूह`)}</h3>
            <div className="card-sub">{tx(lang, '“Typical competitor”: half the selected competitors are above it and half below. Green: we beat them; orange: we are 25%+ behind.', '“आम प्रतिस्पर्धी”: चुने गए आधे प्रतिस्पर्धी इससे ऊपर, आधे नीचे। हरा: हम आगे; नारंगी: हम 25%+ पीछे।')}</div></div>
          <div className="row card-tools"><MeasurePick list={DIMS} value={dim} onChange={setDim} />
            <button className="btn small ghost no-export" onClick={() => savePng(refT.current, `youtube ${fname} ${dim}`)}>⤓ PNG</button></div>
        </div>
        <div className="table-wrap" style={{ maxHeight: 'none' }}>
          <STable className="dp-table">
            <thead><tr><th>{DIMS.find(x => x[0] === dim)[lang === 'hi' ? 2 : 1]}</th>
              <th className="n">{tx(lang, 'Our videos', 'हमारे वीडियो')}</th><th className="n">{tx(lang, 'Share of ours', 'हमारे में हिस्सा')}</th><th className="n">{tx(lang, 'Share, typical competitor', 'हिस्सा, आम प्रतिस्पर्धी')}</th>
              <th className="n">{tx(lang, 'Our views / video', 'हमारे व्यूज़ / वीडियो')}</th><th className="n">{tx(lang, 'Typical competitor’s', 'आम प्रतिस्पर्धी का')}</th><th className="n">{tx(lang, 'Gap', 'अंतर')}</th>
              <th className="n">{tx(lang, 'Our actions / 1K views', 'हमारे एक्शन / 1K व्यूज़')}</th><th className="n">{tx(lang, 'Typical competitor’s', 'आम प्रतिस्पर्धी का')}</th></tr></thead>
            <tbody>{tbl.map(r => (
              <tr key={r.key}>
                <td><b>{label(r.key)}</b></td>
                <td className="n">{cnt(r.us?.n ?? 0)}</td>
                <td className="n">{r.us ? `${r.us.share}%` : '0%'}</td>
                <td className="n muted">{r.mk.share !== null ? `${Math.round(r.mk.share * 10) / 10}%` : '–'}</td>
                <td className="n"><b>{num(r.us?.avg)}</b></td>
                <td className="n muted">{num(r.mk.avg)}</td>
                <td className="n"><span className={'dp-gap ' + (r.gap === null ? '' : r.gap >= 0 ? 'up' : r.gap <= -0.25 ? 'down' : '')}>{r.gap === null ? '–' : pctx(r.gap)}</span></td>
                <td className="n">{r.us?.apk ?? '–'}</td>
                <td className="n muted">{r.mk.apk ?? '–'}</td>
              </tr>
            ))}</tbody>
          </STable>
        </div>
      </div>

      <div className="grid g2" style={{ marginTop: 16 }}>
        <EngList title={tx(lang, `Our most engaging ${fname.toLowerCase()}`, `हमारे सबसे ज़्यादा एंगेजिंग ${fname}`)} sub={tx(lang, `Most actions per 1K views, among videos with at least ${num(B.avg)} views.`, `कम से कम ${num(B.avg)} व्यूज़ वाले वीडियो में प्रति 1K व्यूज़ सबसे ज़्यादा एक्शन।`)} rows={ins.most_engaging} tn={tn} />
        <EngList title={tx(lang, `Seen a lot, little reaction`, `देखे बहुत गए, प्रतिक्रिया कम`)} sub={tx(lang, 'Fewest actions per 1K views, among the same videos.', 'उन्हीं वीडियो में प्रति 1K व्यूज़ सबसे कम एक्शन।')} rows={ins.least_engaging} tn={tn} />
      </div>
    </>
  );
}

function EngList({ title, sub, rows, tn }) {
  const { lang } = useLang();
  return (
    <div className="card">
      <h3>{title}</h3><div className="card-sub">{sub}</div>
      <table className="lg vids"><colgroup><col style={{ width: 34 }} /><col /><col style={{ width: 92 }} /></colgroup><tbody>{rows.map((v, i) => (
        <tr key={v.url}><td className="lg-pos"><span className="lg-num">{i + 1}</span></td>
          <td className="lg-name"><a href={v.url} target="_blank" rel="noopener noreferrer" className="vid-t">{v.title}</a>
            <div className="muted small">{dayLabel(v.day, lang)}, {hourLabel(v.hour)} IST · {tn[v.topic] || v.topic} · {num(v.views)} {tx(lang, 'views', 'व्यूज़')} · {num(v.actions)} {tx(lang, 'actions', 'एक्शन')}</div></td>
          <td className="lg-val">{v.apk}<div className="muted small" style={{ fontWeight: 600 }}>{tx(lang, 'per 1K views', 'प्रति 1K व्यूज़')}</div></td></tr>
      ))}</tbody></table>
    </div>
  );
}
