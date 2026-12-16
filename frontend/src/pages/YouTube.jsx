import React, { useEffect, useMemo, useRef, useState } from 'react';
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

const FMT = { short: ['Shorts', 'शॉर्ट्स', '#8A5FA8'], video: ['Videos', 'वीडियो', '#3E6FA8'], live: ['Live', 'लाइव', '#C08A2E'] };
const FMTS = ['short', 'video', 'live'];
const RIVAL = '#111111', TYPICAL = '#9CA3AF', RIVAL_BAR = '#52525B';
const SECTIONS = [
  ['overview', 'Where we stand', 'हम कहाँ हैं'],
  ['periods', 'Day · Week · Month', 'दिन · हफ़्ता · महीना'],
  ['categories', 'Categories', 'कैटेगरी'],
  ['formats', 'Shorts · Videos · Live', 'शॉर्ट्स · वीडियो · लाइव'],
  ['length', 'Video length', 'वीडियो की लंबाई'],
  ['time', 'Best time to post (IST)', 'पोस्ट का सही समय (IST)'],
  ['top', 'Top videos', 'टॉप वीडियो'],
];

const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (a, b) => { const out = []; for (let d = a; d <= b; d = addDays(d, 1)) out.push(d); return out; };
const loc = lang => (lang === 'hi' ? 'hi-IN' : 'en-GB');
export const dayLabel = (iso, lang, o = { day: 'numeric', month: 'short' }) => new Date(iso + 'T00:00:00Z').toLocaleDateString(loc(lang), { ...o, timeZone: 'UTC' });
const wdLabel = (i, lang) => dayLabel(addDays('2026-11-02', i), lang, { weekday: 'short' });     // 2 Nov 2026 is a Monday
const hourLabel = h => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
const monthName = (ym, lang) => new Date(ym + '-01T00:00:00Z').toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const num = v => (v === null || v === undefined ? '–' : compact(v));
const div = (a, b) => (b ? a / b : null);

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

export default function YouTube({ meta }) {
  const { lang } = useLang();
  const [range, setRange] = useState(null);       // [start, end]
  const [avail, setAvail] = useState(null);       // all days with data
  const [d, setD] = useState(null);
  const [P, setP] = useState(null);
  const [on, setOn] = useState(null);
  const [sec, setSec] = useState('overview');
  const [perM, setPerM] = useState('v');         // measure the Day · Week · Month tab opens with
  const open = (tab, m) => { if (m) setPerM(m); setSec(tab); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  useEffect(() => {        // first load: find the data, open the newest full month
    api('/api/yt/data').then(x => {
      if (x.empty) { setD(x); return; }
      setAvail(x.days_available);
      const ms = monthsOf(x.days_available);
      setRange(ms.length ? monthRange(ms[0]) : [x.start, x.end]);
    }).catch(() => setD({ empty: true }));
  }, []);
  useEffect(() => {
    if (!range) return;
    setD(null);
    api(`/api/yt/data?start=${range[0]}&end=${range[1]}`).then(x => {
      setD(x);
      if (x.empty) return;
      const names = x.channels.map(c => c.name);
      setP(pickPrimary(names));
      setOn(prev => (prev ? new Set(names.filter(n => prev.has(n))) : new Set(names)));
    });
  }, [range, meta]);

  const M = useMemo(() => (d && !d.empty && P && on ? build(d, P, on) : null), [d, P, on]);

  if (d?.empty) return <EmptyYt />;
  if (!range || !d || !M) return <div className="loading">…</div>;
  const months = monthsOf(avail || []);
  const model = { channels: d.channels.map(c => c.name), primary: P, groups: {} };
  const tname = Object.fromEntries((d.topic_names || []).map(([k, en]) => [k, en]));
  const flat = () => d.days.filter(r => M.names.includes(r[0])).map(([c, day, f, t, n, v, l, cm, mx]) =>
    ({ Channel: c, Day: day, Format: FMT[f][0], Category: tname[t] || 'Other', Videos: n, Views: v, Likes: l, Comments: cm, Actions: l + cm, 'Top video views': mx }));

  return (
    <>
      <div className="banner yt-banner">
        <div>
          <div className="banner-eyebrow"><YtLogo size={16} /> {tx(lang, 'YouTube · Hindi news', 'यूट्यूब · हिंदी न्यूज़')}</div>
          <h1 className="banner-title">{tx(lang, 'YouTube Analysis', 'यूट्यूब विश्लेषण')}</h1>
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
      <Rivals model={model} on={new Set([...on].filter(n => n !== P))} setOn={s => setOn(new Set([...s, P]))} />

      <div className="sectabs" role="tablist">
        {SECTIONS.map(([id, en, hi]) => <button key={id} role="tab" aria-selected={sec === id} onClick={() => setSec(id)}>{lang === 'hi' ? hi : en}</button>)}
      </div>
      {sec === 'overview' && <Overview M={M} open={open} />}
      {sec === 'periods' && <Periods key={perM} M={M} m0={perM} />}
      {sec === 'categories' && <Categories M={M} d={d} on={on} range={range} />}
      {sec === 'formats' && <Formats M={M} />}
      {sec === 'length' && <Lengths M={M} d={d} />}
      {sec === 'time' && <BestTime M={M} />}
      {sec === 'top' && <TopVideos M={M} range={range} />}
    </>
  );
}

/* ---------------- the numbers ---------------- */

const blank = () => ({ n: 0, v: 0, l: 0, c: 0 });
export function build(d, P, on, topic = '') {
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
    if (!tot[ch] || (topic && (t || 'other') !== topic)) return;
    add(tot[ch], n, v, l, c, mx); add(totF[ch][f], n, v, l, c, mx);
    add(byDay[ch][day] || (byDay[ch][day] = blank()), n, v, l, c, mx);
  });
  d.hours.forEach(([ch, w, h, n, v, a]) => {
    if (!hr[ch]) return;
    hr[ch][h].n += n; hr[ch][h].v += v; hr[ch][h].a = (hr[ch][h].a || 0) + (a || 0);
    wh[ch][w][h].n += n; wh[ch][w][h].v += v; wh[ch][w][h].a = (wh[ch][w][h].a || 0) + (a || 0);
  });
  return { P, names, info, days, start: d.start, end: d.end, tot, totF, byDay, hr, wh, rivals: names.filter(n => n !== P), topic };
}

/** Measures for the overview: each is one channel's own number. */
const act = o => o.l + o.c;
const MEASURES = [
  { id: 'subs', en: 'Subscribers', hi: 'सब्सक्राइबर', help: ['Latest count in the file', 'फ़ाइल में सबसे नई गिनती'], get: (M, n) => M.info[n].subscribers ?? null },
  { id: 'videos', en: 'Videos posted', hi: 'पोस्ट किए वीडियो', help: ['All formats', 'सभी फ़ॉर्मेट'], get: (M, n) => M.tot[n].n },
  { id: 'views', en: 'Video views', hi: 'वीडियो व्यूज़', help: ['Views of the videos posted in the period', 'अवधि में पोस्ट हुए वीडियो के व्यूज़'], get: (M, n) => M.tot[n].v },
  { id: 'avg', en: 'Views per video', hi: 'प्रति वीडियो व्यूज़', help: ['Views ÷ videos (average)', 'व्यूज़ ÷ वीडियो (औसत)'], get: (M, n) => div(M.tot[n].v, M.tot[n].n) },
  { id: 'median', en: 'Middle video’s views (median)', hi: 'बीच वाले वीडियो के व्यूज़ (मीडियन)', help: ['Line up all videos by views: the one in the middle. Half got more, half less', 'सभी वीडियो को व्यूज़ से लगाएँ: बीच वाला। आधे को ज़्यादा, आधे को कम'], get: (M, n) => M.info[n].median?.all ?? null },
  { id: 'actions', en: 'Actions', hi: 'एक्शन', help: ['Likes + comments', 'लाइक + कमेंट'], get: (M, n) => act(M.tot[n]) },
  { id: 'apv', en: 'Actions per video', hi: 'प्रति वीडियो एक्शन', help: ['(Likes + comments) ÷ videos', '(लाइक + कमेंट) ÷ वीडियो'], get: (M, n) => div(act(M.tot[n]), M.tot[n].n) },
  { id: 'apk', en: 'Actions per 1K views', hi: 'प्रति 1K व्यूज़ एक्शन', help: ['How many viewers react', 'कितने दर्शक प्रतिक्रिया देते हैं'], get: (M, n) => div(act(M.tot[n]) * 1000, M.tot[n].v), f: v => v.toLocaleString('en-US', { maximumFractionDigits: 1 }) },
  { id: 'likes', en: 'Likes', hi: 'लाइक', help: ['All videos in the period', 'अवधि के सभी वीडियो'], get: (M, n) => M.tot[n].l },
  { id: 'comments', en: 'Comments', hi: 'कमेंट', help: ['All videos in the period', 'अवधि के सभी वीडियो'], get: (M, n) => M.tot[n].c },
  { id: 'lpv', en: 'Likes per video', hi: 'प्रति वीडियो लाइक', help: ['Likes ÷ videos', 'लाइक ÷ वीडियो'], get: (M, n) => div(M.tot[n].l, M.tot[n].n) },
  { id: 'cpv', en: 'Comments per video', hi: 'प्रति वीडियो कमेंट', help: ['Comments ÷ videos', 'कमेंट ÷ वीडियो'], get: (M, n) => div(M.tot[n].c, M.tot[n].n), f: v => v.toLocaleString('en-US', { maximumFractionDigits: 1 }) },
  { id: 'hits', en: 'Videos over 1M views', hi: '10 लाख+ व्यूज़ वाले वीडियो', help: ['Big hits', 'बड़े हिट'], get: (M, n) => M.info[n].hits_1m },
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

const OPEN = { videos: 'n', views: 'v', avg: 'pv', median: 'pv', actions: 'a', apv: 'apv', apk: 'apv', likes: 'l', comments: 'c', lpv: 'l', cpv: 'c', hits: 'mx', subs: 'v' };
function Overview({ M, open }) {
  const { lang } = useLang();
  const ref = useRef(null);
  const cells = MEASURES.map(m => cellOf(M, m)).filter(c => c.r);
  const first = cells.filter(c => c.r.rank === 1).length, top3 = cells.filter(c => c.r.rank <= 3).length;
  const dayRank = M.days.map(day => ranks(M.names, n => M.byDay[n][day]?.v ?? null).map[M.P]);
  const dayWins = dayRank.filter(r => r === 1).length, dayTop3 = dayRank.filter(r => r && r <= 3).length;
  const daysWithData = M.days.filter(day => M.names.some(n => M.byDay[n][day])).length;
  const notes = [];
  const sorted = [...cells].sort((a, b) => a.r.rank / a.of - b.r.rank / b.of);
  const best = sorted[0], worst = sorted.at(-1);
  if (best) notes.push(['good', tx(lang, `Strongest: ${best.m.en.toLowerCase()}. We are #${best.r.rank} of ${best.of}; ${gapNote(best, lang)}.`,
    `सबसे मज़बूत: ${best.m.hi}। ${best.of} में हम #${best.r.rank}; ${gapNote(best, lang)}।`)]);
  if (worst && worst !== best && worst.r.rank > 1) notes.push(['bad', tx(lang, `Weakest: ${worst.m.en.toLowerCase()}. We are #${worst.r.rank} of ${worst.of}; ${gapNote(worst, lang)}.`,
    `सबसे कमज़ोर: ${worst.m.hi}। ${worst.of} में हम #${worst.r.rank}; ${gapNote(worst, lang)}।`)]);
  const shortShare = n => div(M.totF[n].short.n * 100, M.tot[n].n);
  const ourS = shortShare(M.P), mktS = median(M.rivals.map(shortShare));
  if (ourS !== null && mktS !== null) notes.push(['', tx(lang, `Shorts are ${Math.round(ourS)}% of our videos; the typical rival is at ${Math.round(mktS)}%.`,
    `हमारे ${Math.round(ourS)}% वीडियो शॉर्ट्स हैं; आम प्रतिस्पर्धी के ${Math.round(mktS)}%।`)]);
  const perVid = n => div(M.tot[n].v, M.tot[n].n);
  const ourPV = perVid(M.P), mktPV = median(M.rivals.map(perVid));
  if (ourPV && mktPV) {
    const g = apart(Math.max(ourPV, mktPV), Math.min(ourPV, mktPV));
    notes.push([ourPV >= mktPV ? 'good' : 'bad', ourPV >= mktPV
      ? tx(lang, `An average video of ours gets ${num(ourPV)} views: ${g.big ? g.t + ' the typical rival' : g.t + ' more than the typical rival'} (${num(mktPV)}).`, `हमारे औसत वीडियो को ${num(ourPV)} व्यूज़: आम प्रतिस्पर्धी (${num(mktPV)}) से ${g.t} ज़्यादा।`)
      : tx(lang, `An average video of ours gets ${num(ourPV)} views; the typical rival gets ${num(mktPV)} (${g.big ? g.t + ' ours' : g.t + ' more'}).`, `हमारे औसत वीडियो को ${num(ourPV)} व्यूज़; आम प्रतिस्पर्धी को ${num(mktPV)} (${g.big ? 'हमारा ' + g.t : g.t + ' ज़्यादा'})।`)]);
  }
  return (
    <>
      <div className="card" ref={ref}>
        <div className="card-head">
          <div><h3>{tx(lang, `Where ${M.P} stands on YouTube`, `यूट्यूब पर ${M.P} कहाँ है`)}</h3>
            <div className="card-sub">{tx(lang, `Our rank among ${M.names.length} channels, ${dayLabel(M.start, lang)} – ${dayLabel(M.end, lang)}.`, `${M.names.length} चैनलों में हमारी रैंक, ${dayLabel(M.start, lang)} – ${dayLabel(M.end, lang)}।`)}</div></div>
          <button className="btn small ghost no-export" onClick={() => savePng(ref.current, 'youtube where we stand')}>⤓ PNG</button>
        </div>
        <div className="kpis">
          <div><b>{first}<small> / {cells.length}</small></b><span>{tx(lang, 'measures where we are #1', 'पैमानों पर हम #1')}</span></div>
          <div><b>{top3}<small> / {cells.length}</small></b><span>{tx(lang, 'in the top 3', 'टॉप 3 में')}</span></div>
          <div title={tx(lang, 'Days when our videos got more views than every other channel. See the Day · Week · Month tab.', 'जिन दिनों हमारे वीडियो को बाकी सभी चैनलों से ज़्यादा व्यूज़ मिले। दिन · हफ़्ता · महीना टैब देखें।')}>
            <b>{dayWins}<small> / {daysWithData}</small></b>
            <span>{tx(lang, 'days we were #1 on views', 'दिन हम व्यूज़ में #1 रहे')}</span>
            <span className="muted small" style={{ fontWeight: 600 }}>{tx(lang, `top 3 on ${dayTop3} day${dayTop3 === 1 ? '' : 's'}`, `${dayTop3} दिन टॉप 3 में`)}</span></div>
          <div><b>{num(M.tot[M.P].n)}</b><span>{tx(lang, 'videos we posted', 'हमारे पोस्ट किए वीडियो')}</span></div>
        </div>
        <ul className="takeaways">{notes.map(([t, n], i) => <li key={i} className={t}>{n}</li>)}</ul>
        <div className="yt-stand">{cells.map(c => <StandCard key={c.m.id} c={c} onClick={() => open('periods', OPEN[c.m.id])} />)}</div>
        <div className="muted small" style={{ marginTop: 6 }}>{tx(lang, 'Click any box to see it day, week and month wise against every channel.', 'हर चैनल के मुक़ाबले दिन, हफ़्ते और महीने के हिसाब से देखने के लिए किसी भी बॉक्स पर क्लिक करें।')}
          {' '}<button className="link" onClick={() => open('categories')}>{tx(lang, 'Or open the categories →', 'या कैटेगरी खोलें →')}</button></div>
        <TierLegend />
      </div>
      <PerVideo M={M} />
      <div className="grid g2" style={{ marginTop: 16 }}>
        <League title={tx(lang, 'Video views', 'वीडियो व्यूज़')} rows={cellOf(M, MID('views')).b} tint={RIVAL_BAR} fmt={num} showChange={false} />
        <League title={tx(lang, 'Middle video’s views (median)', 'बीच वाले वीडियो के व्यूज़ (मीडियन)')} sub={tx(lang, 'Line up a channel’s videos from most to least viewed and take the one in the middle. One viral video does not change it.', 'चैनल के वीडियो को सबसे ज़्यादा से सबसे कम व्यूज़ तक लगाएँ और बीच वाला लें। एक वायरल वीडियो से यह नहीं बदलता।')}
          rows={cellOf(M, MID('median')).b} tint={RIVAL_BAR} fmt={num} showChange={false} />
      </div>
    </>
  );
}

function MeasurePick({ list, value, onChange }) {
  const { lang } = useLang();
  return (
    <div className="seg no-export" role="group">
      {list.map(([id, en, hi]) => <button key={id} aria-pressed={value === id} onClick={() => onChange(id)}>{lang === 'hi' ? hi : en}</button>)}
    </div>
  );
}

/* ---------------- 4. formats ---------------- */

function Formats({ M }) {
  const { lang } = useLang();
  const narrow = useNarrow();
  const share = (n, f) => div(M.totF[n][f].n * 100, M.tot[n].n);
  const order = [...M.names].sort((a, b) => (share(b, 'short') ?? 0) - (share(a, 'short') ?? 0));
  const data = order.map(n => ({ name: n, ...Object.fromEntries(FMTS.map(f => [f, Math.round((share(n, f) ?? 0) * 10) / 10])) }));
  const typ = f => median(M.rivals.map(n => M.info[n].median?.[f] ?? null));
  return (
    <>
      <div className="grid g3 yt-fmt">
        {FMTS.map(f => {
          const us = M.info[M.P].median?.[f] ?? null, t = typ(f), cnt = M.totF[M.P][f].n;
          const good = us !== null && t !== null && us >= t;
          return (
            <div key={f} className={'verdict ' + (us === null ? '' : good ? 'good' : 'bad')} style={{ borderLeftColor: undefined }}>
              <div className="yt-st-label" style={{ color: FMT[f][2] }}>{lang === 'hi' ? FMT[f][1] : FMT[f][0]}</div>
              <div className="verdict-nums">
                <div><small>{tx(lang, 'Our typical views', 'हमारे आम व्यूज़')}</small><b>{num(us)}</b></div>
                <div><small>{tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी')}</small><b style={{ color: 'var(--g500)' }}>{num(t)}</b></div>
              </div>
              <p className="small" style={{ fontWeight: 700 }}>{tx(lang, `${cnt.toLocaleString('en-US')} ${FMT[f][0].toLowerCase()} posted (${Math.round(share(M.P, f) ?? 0)}% of our videos). `, `${cnt.toLocaleString('en-US')} पोस्ट (हमारे वीडियो का ${Math.round(share(M.P, f) ?? 0)}%)। `)}
                {us !== null && t !== null && (good ? tx(lang, 'A typical one of ours beats the typical rival.', 'हमारा आम वीडियो आम प्रतिस्पर्धी से आगे।') : tx(lang, 'A typical one of ours gets fewer views than the typical rival.', 'हमारे आम वीडियो को आम प्रतिस्पर्धी से कम व्यूज़।'))}</p>
            </div>
          );
        })}
      </div>

      <ChartCard title={tx(lang, 'What each channel posts', 'कौन क्या पोस्ट करता है')} sub={tx(lang, 'Share of each channel’s videos by format. Sorted by Shorts share.', 'हर चैनल के वीडियो में फ़ॉर्मेट का हिस्सा। शॉर्ट्स के हिस्से से क्रम।')}
        legend={<div className="chart-legend">{FMTS.map(f => <span key={f}><i style={{ background: FMT[f][2] }} />{lang === 'hi' ? FMT[f][1] : FMT[f][0]}</span>)}</div>}
        table={{ cols: [tx(lang, 'Channel', 'चैनल'), ...FMTS.map(f => FMT[f][lang === 'hi' ? 1 : 0] + ' %')], rows: data.map(r => [r.name, ...FMTS.map(f => `${r[f]}%`)]) }}>
        <ResponsiveContainer width="100%" height={Math.max(220, data.length * 34)}>
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }} barCategoryGap={6}>
            <XAxis type="number" domain={[0, 100]} allowDataOverflow ticks={[0, 25, 50, 75, 100]} tick={AX} tickFormatter={v => `${v}%`} />
            <YAxis type="category" dataKey="name" width={narrow ? 100 : 150} tick={({ x, y, payload }) => (
              <text x={x} y={y} dy={4} textAnchor="end" fontSize={12} fontWeight={payload.value === M.P ? 900 : 600} fill={payload.value === M.P ? RED : '#3F3F46'}>{payload.value}</text>)} />
            <Tooltip content={<Tip render={p => <><b>{p[0].payload.name}</b>{p.map(s => <div key={s.dataKey}>{s.name}: {s.value}%</div>)}</>} />} />
            {FMTS.map(f => <Bar key={f} dataKey={f} stackId="a" name={FMT[f][lang === 'hi' ? 1 : 0]} fill={FMT[f][2]} stroke="#fff" strokeWidth={1} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <div className="grid g3">
        {FMTS.map(f => (
          <League key={f} title={tx(lang, `${FMT[f][0]}: typical views`, `${FMT[f][1]}: आम व्यूज़`)} sub={tx(lang, 'Views of the middle video of each channel.', 'हर चैनल के बीच वाले वीडियो के व्यूज़।')}
            rows={board(M.names, M.P, n => M.info[n].median?.[f] ?? null)} tint={FMT[f][2]} fmt={num} showChange={false} />
        ))}
      </div>
    </>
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
  const [f, setF] = useState('');
  const [ours, setOurs] = useState(null);
  const [all, setAll] = useState(null);
  useEffect(() => {
    const q = `start=${range[0]}&end=${range[1]}&fmt=${f}&topic=${topic}&limit=15`;
    api(`/api/yt/top?${q}&channel=${encodeURIComponent(M.P)}`).then(setOurs);
    api(`/api/yt/top?${q}&limit=40`).then(x => setAll(x.filter(v => M.names.includes(v.channel)).slice(0, 15)));
  }, [range, f, M.P, M.names, topic]);
  const pick = (
    <div className="seg no-export" role="group">
      {[['', 'All', 'सभी'], ...FMTS.map(k => [k, FMT[k][0], FMT[k][1]])].map(([k, en, hi]) => <button key={k} aria-pressed={f === k} onClick={() => setF(k)}>{lang === 'hi' ? hi : en}</button>)}
    </div>
  );
  return (
    <div className="grid g2">
      <VideoList title={tx(lang, `${M.P}: top videos`, `${M.P}: टॉप वीडियो`)} rows={ours} P={M.P} pick={pick} />
      <VideoList title={tx(lang, 'Top videos across the channels', 'सभी चैनलों के टॉप वीडियो')} rows={all} P={M.P} pick={pick} showChannel />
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
  ['med', 'Typical views', 'आम व्यूज़', o => (o.n ? o.med : null)],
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
  (d.durations || []).forEach(([c, b, n, v, l, cm, med]) => { if (cube[c]?.[b]) cube[c][b] = { n, v, l, c: cm, med }; });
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
          <table className="wk">
            <thead><tr><th>{tx(lang, 'Channel', 'चैनल')}</th>{B.map(b => <th key={b} className="n">{lenLabel(b, lang)}</th>)}</tr></thead>
            <tbody>{order.map(n => (
              <tr key={n} className={n === M.P ? 'ours' : ''}><td><b>{n}</b></td>
                {B.map(b => { const r = rk[b].map[n]; return <td key={b} className={'n ' + (r ? 'tier-' + tierOf(r, rk[b].of) : '')}>{cube[n][b].n ? f(val(n, b)) : '–'}{r ? <small> #{r}</small> : null}</td>; })}
              </tr>
            ))}</tbody>
          </table>
        </div>
        <TierLegend />
      </div>
    </>
  );
}

/* ---------------- day · week · month ---------------- */

const PER_M = [
  ['n', 'Videos posted', 'पोस्ट किए वीडियो', o => o.n || null, true],
  ['v', 'Views', 'व्यूज़', o => o.v || null],
  ['mx', 'Top video views', 'टॉप वीडियो के व्यूज़', o => o.mx || null],
  ['l', 'Likes', 'लाइक', o => o.l || null],
  ['c', 'Comments', 'कमेंट', o => o.c || null],
  ['a', 'Actions', 'एक्शन', o => (o.l + o.c) || null],
  ['pv', 'Views per video', 'प्रति वीडियो व्यूज़', o => div(o.v, o.n)],
  ['apv', 'Actions per video', 'प्रति वीडियो एक्शन', o => div(o.l + o.c, o.n)],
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
  const narrow = useNarrow();
  const ref = useRef(null), ref2 = useRef(null);
  const [g, setG] = useState('day');
  const [mk, setMk] = useState(m0);
  const [, en, hi, get, isCount] = PER_M.find(x => x[0] === mk);
  const mname = lang === 'hi' ? hi : en;
  const f = isCount ? (v => (v === null ? '–' : v.toLocaleString('en-US'))) : num;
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

      <div className="kpis">
        <div><b>{won}<small> / {per.length}</small></b><span>{tx(lang, `${gname}s ${P} was #1 on ${mname.toLowerCase()}`, `${gname} ${P} ${mname} में #1`)}</span></div>
        <div><b>{top3}<small> / {per.length}</small></b><span>{tx(lang, `${gname}s in the top 3`, `${gname} टॉप 3 में`)}</span></div>
        {bestP && <div><b className="good-t">#{bestP.rk.map[P]}</b><span>{tx(lang, `best: ${bestP.label}`, `सबसे अच्छा: ${bestP.label}`)}</span></div>}
        {worstP && <div><b className="warn-t">#{worstP.rk.map[P]}</b><span>{tx(lang, `weakest: ${worstP.label}`, `सबसे कमज़ोर: ${worstP.label}`)}</span></div>}
      </div>

      {cal && (
        <div className="card" ref={ref}>
          <div className="card-head">
            <div><h3>{tx(lang, `${P}'s rank every day · ${mname}`, `हर दिन ${P} की रैंक · ${mname}`)}</h3>
              <div className="card-sub">{tx(lang, 'Each box: our rank that day, our number, and who was #1.', 'हर बॉक्स: उस दिन हमारी रैंक, हमारा आँकड़ा और #1 कौन था।')}</div></div>
            <button className="btn small ghost no-export" onClick={() => savePng(ref.current, 'youtube daily rank')}>⤓ PNG</button>
          </div>
          <div className="cal">
            {[0, 1, 2, 3, 4, 5, 6].map(i => <div key={i} className="cal-h">{wdLabel(i, lang)}</div>)}
            {cal.map((x, i) => x ? (
              <div key={x.key} className={'cal-d st tier-' + (x.rk.map[P] ? tierOf(x.rk.map[P], x.rk.of) : 'mid')}
                title={`${x.label}: #${x.rk.map[P]} · ${f(x.us)}${x.rk.map[P] > 1 ? ` · #1 ${x.lead} ${f(x.leadV)}` : ''}`}>
                <div className="cal-date">{dayLabel(x.key, lang)}</div>
                <div className="cal-rank">{x.rk.map[P] ? `#${x.rk.map[P]}` : '–'}</div>
                <div className="cal-val">{f(x.us)}</div>
                {!narrow && <div className="cal-win">{x.rk.map[P] === 1 ? tx(lang, 'we led', 'हम आगे') : x.lead ? `#1 ${x.lead}` : ''}</div>}
              </div>
            ) : <div key={'e' + i} />)}
          </div>
          <TierLegend />
        </div>
      )}

      {per.length > 1 && (
        <ChartCard title={tx(lang, `${mname} by ${gname}`, `${gname} के हिसाब से ${mname}`)}
          sub={tx(lang, `${P} against the #1 channel of each ${gname} and the typical rival.${['v', 'mx', 'pv', 'a', 'l', 'c', 'apv'].includes(mk) ? ' Views, likes and comments belong to the videos posted in that period, counted when the file was made.' : ''}`,
            `${P} बनाम हर ${gname} का #1 चैनल और आम प्रतिस्पर्धी।${['v', 'mx', 'pv', 'a', 'l', 'c', 'apv'].includes(mk) ? ' व्यूज़, लाइक और कमेंट उस अवधि में पोस्ट हुए वीडियो के हैं, फ़ाइल बनने तक।' : ''}`)}
          legend={<div className="chart-legend"><span><i style={{ background: RED }} />{P}</span><span><i style={{ background: RIVAL }} />{tx(lang, '#1 of the period', 'उस अवधि का #1')}</span>
            <span><i style={{ background: TYPICAL }} />{tx(lang, 'Typical rival', 'आम प्रतिस्पर्धी')}</span></div>}>
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={per} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#EEE" vertical={false} />
              <XAxis dataKey="label" tick={AX} interval={g === 'day' ? (narrow ? 6 : 2) : 0} tickFormatter={v => (g === 'day' ? v.replace(/^\S+\s/, '') : v)} />
              <YAxis tick={AX} tickFormatter={v => compact(v)} width={52} />
              <Tooltip content={<Tip render={p => <><b>{p[0].payload.label}</b>
                <div>{P}: {f(p[0].payload.us)} (#{p[0].payload.rk.map[P]})</div><div>#1 {p[0].payload.lead}: {f(p[0].payload.leadV)}</div>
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
            <div className="card-sub">{tx(lang, `Each box shows the channel’s ${mname.toLowerCase()} and its rank in that ${gname}. ${P} is the first column.`, `हर बॉक्स में उस ${gname} में चैनल का ${mname} और रैंक। ${P} पहला कॉलम है।`)}</div></div>
          <button className="btn small ghost no-export" onClick={() => savePng(ref2.current, `youtube ${mname} by ${g}`)}>⤓ PNG</button>
        </div>
        <div className="table-wrap" style={{ maxHeight: g === 'day' ? 620 : 'none' }}>
          <table className="wk pertable">
            <thead><tr><th>{tx(lang, GRAN.find(x => x[0] === g)[1], GRAN.find(x => x[0] === g)[2])}</th><th className="n">{tx(lang, 'Our rank', 'हमारी रैंक')}</th>
              {order.map(n => <th key={n} className={'n' + (n === P ? ' ours-h' : '')}>{n}</th>)}</tr></thead>
            <tbody>
              {per.map(p => (
                <tr key={p.key}>
                  <td><b>{p.label}</b>{p.sub && <div className="muted small">{p.sub}</div>}</td>
                  <td className="n"><b className={p.rk.map[P] === 1 ? 'good-t' : p.rk.map[P] > Math.ceil(p.rk.of * 2 / 3) ? 'warn-t' : ''}>#{p.rk.map[P] ?? '–'}</b></td>
                  {order.map(n => { const r = p.rk.map[n]; return <td key={n} className={'n ' + (r ? 'tier-' + tierOf(r, p.rk.of) : '') + (n === P ? ' ours-c' : '')}>{f(get(p.agg[n]))}{r ? <small> #{r}</small> : null}</td>; })}
                </tr>
              ))}
              <tr className="tot-row">
                <td><b>{tx(lang, 'Whole period', 'पूरी अवधि')}</b></td>
                <td className="n"><b>#{ranks(M.names, n => get(M.tot[n])).map[P] ?? '–'}</b></td>
                {order.map(n => <td key={n} className={'n' + (n === P ? ' ours-c' : '')}><b>{f(get(M.tot[n]))}</b></td>)}
              </tr>
            </tbody>
          </table>
        </div>
        <TierLegend />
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

function Categories({ M, d, on, range }) {
  const { lang } = useLang();
  const ref = useRef(null);
  const [t, setT0] = useState(null);
  const setT = k => { setT0(k); window.scrollTo({ top: 0 }); };
  const [mk, setMk] = useState('v');
  const P = M.P;
  const names = Object.fromEntries((d.topic_names || []).map(([k, en, hi]) => [k, lang === 'hi' ? hi : en]));
  const keys = (d.topic_names || []).map(x => x[0]);
  const C = useMemo(() => {
    const c = {};
    keys.forEach(k => { c[k] = Object.fromEntries(M.names.map(n => [n, { n: 0, v: 0, l: 0, c: 0, med: null, mx: 0 }])); });
    (d.topics || []).forEach(([ch, k, n, v, l, cm, med, mx]) => { if (c[k]?.[ch]) c[k][ch] = { n, v, l, c: cm, med, mx }; });
    return c;
  }, [d, M]);
  const MT = useMemo(() => (t ? build(d, P, on, t) : null), [d, P, on, t]);
  if (t && MT) return <CategoryDetail t={t} name={names[t]} C={C[t]} M={M} MT={MT} range={range} back={() => setT(null)} />;

  const [, en, hi, get, isCount] = CAT_M.find(x => x[0] === mk);
  const f = isCount ? (v => (v === null ? '–' : v.toLocaleString('en-US'))) : num;
  const mname = lang === 'hi' ? hi : en;
  const ourV = M.tot[P].v || 1;
  const info = keys.map(k => {
    const rk = ranks(M.names, n => get(C[k][n])), rv = ranks(M.names, n => C[k][n].v || null);
    const lead = M.names.find(n => rv.map[n] === 1);
    return { k, us: C[k][P], share: C[k][P].v / ourV * 100, rank: rk.map[P], of: rk.of, vrank: rv.map[P], vof: rv.of, lead, leadV: lead ? C[k][lead].v : 0 };
  }).filter(x => x.us.n || x.of);
  const byShare = [...info].filter(x => x.k !== 'other').sort((a, b) => b.share - a.share);
  const good = info.filter(x => x.k !== 'other' && x.vrank && x.vrank <= 3 && x.us.n >= 20).sort((a, b) => a.vrank - b.vrank);
  const weak = info.filter(x => x.k !== 'other' && x.vrank && x.vrank > Math.ceil(x.vof / 2) && x.us.n >= 20).sort((a, b) => b.vrank - a.vrank);
  const order = [P, ...M.rivals];
  return (
    <>
      <ul className="takeaways">
        {byShare[0] && <li className="good">{tx(lang, `Trending most for us: ${names[byShare[0].k]} — ${Math.round(byShare[0].share)}% of our views (${num(byShare[0].us.v)} from ${byShare[0].us.n.toLocaleString('en-US')} videos), #${byShare[0].vrank} of ${byShare[0].vof} channels.`,
          `हमारे लिए सबसे ज़्यादा ट्रेंडिंग: ${names[byShare[0].k]} — हमारे व्यूज़ का ${Math.round(byShare[0].share)}% (${byShare[0].us.n.toLocaleString('en-US')} वीडियो से ${num(byShare[0].us.v)}), ${byShare[0].vof} चैनलों में #${byShare[0].vrank}।`)}</li>}
        {good.length > 0 && <li className="good">{tx(lang, `Doing well (top 3 on views): ${good.map(x => `${names[x.k]} #${x.vrank}`).join(', ')}.`, `अच्छा कर रहे हैं (व्यूज़ में टॉप 3): ${good.map(x => `${names[x.k]} #${x.vrank}`).join(', ')}।`)}</li>}
        {weak.length > 0 && <li className="bad">{tx(lang, `Lacking (bottom half on views): ${weak.map(x => `${names[x.k]} #${x.vrank} (#1 ${x.lead}: ${num(x.leadV)} vs our ${num(x.us.v)})`).join(' · ')}.`,
          `कमज़ोर (व्यूज़ में नीचे के आधे): ${weak.map(x => `${names[x.k]} #${x.vrank} (#1 ${x.lead}: ${num(x.leadV)}, हमारे ${num(x.us.v)})`).join(' · ')}।`)}</li>}
        <li>{tx(lang, 'Categories come from words in each video title (Hindi and English). Click any category to open its full analysis.', 'कैटेगरी हर वीडियो के शीर्षक के शब्दों से बनती हैं (हिंदी और अंग्रेज़ी)। पूरा विश्लेषण देखने के लिए किसी भी कैटेगरी पर क्लिक करें।')}</li>
      </ul>

      <div className="cat-grid">
        {[...info].sort((a, b) => b.us.v - a.us.v).map(x => (
          <button key={x.k} className={'cat st tier-' + (x.vrank ? tierOf(x.vrank, x.vof) : 'mid')} onClick={() => setT(x.k)}>
            <div className="cat-head"><span className="yt-st-label">{names[x.k]}</span><span className="st-rank">#{x.vrank ?? '–'}<small> / {x.vof}</small></span></div>
            <div className="cat-share">{tx(lang, `${Math.round(x.share)}% of our views`, `हमारे व्यूज़ का ${Math.round(x.share)}%`)}</div>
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
          <table className="wk pertable">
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
          </table>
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
          <table className="wk pertable">
            <thead><tr><th>{tx(lang, 'Channel', 'चैनल')}</th>{cols.map(c => <th key={c.id} className="n">{c.name}</th>)}</tr></thead>
            <tbody>{order.map(n => (
              <tr key={n} className={n === P ? 'ours' : ''}><td><b>{n}</b></td>
                {cols.map(c => { const r = c.rk.map[n]; return <td key={c.id} className={'n ' + (r ? 'tier-' + tierOf(r, c.rk.of) : '')}>{c.f(c.get(C[n]))}{r ? <small> #{r}</small> : null}</td>; })}
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>
      <h3 style={{ margin: '22px 0 10px' }}>{tx(lang, `${name}: day, week and month`, `${name}: दिन, हफ़्ता और महीना`)}</h3>
      <Periods M={MT} m0="v" embedded />
      <h3 style={{ margin: '22px 0 10px' }}>{tx(lang, `${name}: top videos`, `${name}: टॉप वीडियो`)}</h3>
      <TopVideos M={M} range={range} topic={t} />
    </>
  );
}
