import React, { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useLang } from '../i18n.jsx';
import { tx } from '../components/Bits.jsx';

/* "View videos": every number on the page can open the list of videos behind it.
   drill({ channel, fmt, topic, len_min, len_max, start, end, hour_from, hour_to, weekday, title }) */

const Ctx = createContext(null);
export const useDrill = () => useContext(Ctx) || (() => {});

const FMTN = { short: ['Shorts', 'शॉर्ट्स'], video: ['Long form', 'लंबे वीडियो'], live: ['Live', 'लाइव'] };
const SORTS = [['views', 'Most views', 'सबसे ज़्यादा व्यूज़'], ['likes', 'Most likes', 'सबसे ज़्यादा लाइक'], ['comments', 'Most comments', 'सबसे ज़्यादा कमेंट'],
  ['newest', 'Newest', 'सबसे नए'], ['oldest', 'Oldest', 'सबसे पुराने']];
const PAGE = 50;
const n0 = v => (v ?? 0).toLocaleString('en-US');
const dur = s => (!s ? '–' : s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor(s % 3600 / 60)}m` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
const h12 = (h, m) => `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
const dl = (iso, lang) => new Date(iso + 'T00:00:00Z').toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

export function DrillProvider({ range, topicNames, children }) {
  const [q, setQ] = useState(null);
  const open = filters => setQ({ start: range[0], end: range[1], ...filters });
  return (
    <Ctx.Provider value={open}>
      {children}
      {q && <VideosPanel q={q} topicNames={topicNames} onClose={() => setQ(null)} />}
    </Ctx.Provider>
  );
}

/** A small "View videos" button. */
export function ViewVideos({ f, label, small }) {
  const { lang } = useLang();
  const drill = useDrill();
  return <button className={'vv' + (small ? ' small' : '')} onClick={e => { e.stopPropagation(); drill(f); }}>{label || tx(lang, 'View videos ›', 'वीडियो देखें ›')}</button>;
}

function VideosPanel({ q, topicNames, onClose }) {
  const { lang } = useLang();
  const [sort, setSort] = useState('views');
  const [page, setPage] = useState(0);
  const [res, setRes] = useState(null);
  const tn = Object.fromEntries((topicNames || []).map(([k, en, hi]) => [k, lang === 'hi' ? hi : en]));
  useEffect(() => {
    const p = new URLSearchParams();
    Object.entries(q).forEach(([k, v]) => { if (!['title', 'extra', 'metric'].includes(k) && v !== null && v !== undefined && v !== '') p.set(k, v); });
    p.set('sort', sort); p.set('offset', page * PAGE); p.set('limit', PAGE);
    setRes(r => (r ? { ...r, loading: true } : r));
    api(`/api/yt/videos?${p}`).then(setRes).catch(() => setRes({ total: 0, rows: [], sums: {} }));
  }, [q, sort, page]);
  useEffect(() => {
    const k = e => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = ''; };
  }, [onClose]);
  const pages = res ? Math.max(1, Math.ceil(res.total / PAGE)) : 1;
  const chips = [
    q.channel, q.fmt && FMTN[q.fmt][lang === 'hi' ? 1 : 0], q.topic && (tn[q.topic] || q.topic),
    q.start === q.end ? dl(q.start, lang) : `${dl(q.start, lang)} – ${dl(q.end, lang)}`,
  ].filter(Boolean);
  const s = res?.sums || {};
  return (
    <div className="vp-back" onClick={onClose}>
      <aside className="vp" onClick={e => e.stopPropagation()} role="dialog" aria-label={q.title || 'Videos'}>
        <header className="vp-h">
          <div>
            <div className="vp-kick">{tx(lang, 'The videos behind this number', 'इस आँकड़े के पीछे के वीडियो')}</div>
            <h2>{q.title || tx(lang, 'Videos', 'वीडियो')}</h2>
            <div className="vp-chips">{chips.map((c, i) => <span key={i}>{c}</span>)}{q.extra && <span>{q.extra}</span>}</div>
          </div>
          <button className="vp-x" onClick={onClose} aria-label="Close">✕</button>
        </header>
        {res && (
          <div className="vp-sum">
            <div><span>{tx(lang, 'Posts', 'पोस्ट')}</span><b>{n0(res.total)}</b></div>
            <div><span>{tx(lang, 'Views', 'व्यूज़')}</span><b>{n0(s.views)}</b></div>
            <div><span>{tx(lang, 'Likes', 'लाइक')}</span><b>{n0(s.likes)}</b></div>
            <div><span>{tx(lang, 'Comments', 'कमेंट')}</span><b>{n0(s.comments)}</b></div>
          </div>
        )}
        {res && <HowCalculated q={q} res={res} />}
        <div className="vp-tools">
          <select value={sort} onChange={e => { setSort(e.target.value); setPage(0); }}>{SORTS.map(([k, en, hi]) => <option key={k} value={k}>{lang === 'hi' ? hi : en}</option>)}</select>
          {res && <span className="muted small">{tx(lang, `Page ${page + 1} of ${n0(pages)}`, `पेज ${page + 1} / ${n0(pages)}`)}</span>}
          <button className="btn small" disabled={page === 0} onClick={() => setPage(p => p - 1)}>←</button>
          <button className="btn small" disabled={!res || page + 1 >= pages} onClick={() => setPage(p => p + 1)}>→</button>
        </div>
        <div className="vp-list" style={{ opacity: res?.loading ? 0.5 : 1 }}>
          {!res ? <div className="loading">…</div> : !res.rows.length ? <p className="muted">{tx(lang, 'No videos.', 'कोई वीडियो नहीं।')}</p> : res.rows.map((v, i) => (
            <div key={v.url} className="vp-row">
              <span className="vp-n">{page * PAGE + i + 1}</span>
              <div className="vp-b">
                <a href={v.url} target="_blank" rel="noopener noreferrer">{v.title}</a>
                <div className="vp-meta">
                  <b className={v.channel === 'Aaj Tak' ? 'us' : ''}>{v.channel}</b>
                  <span>{dl(v.day, lang)}, {h12(v.hour, v.minute)} IST</span>
                  <span>{FMTN[v.fmt]?.[lang === 'hi' ? 1 : 0]}</span>
                  <span>{tn[v.topic] || v.topic}</span>
                  <span>{dur(v.length_s)}</span>
                </div>
              </div>
              <div className="vp-nums">
                <div><b>{n0(v.views)}</b><span>{tx(lang, 'views', 'व्यूज़')}</span></div>
                <div><b>{n0(v.likes)}</b><span>{tx(lang, 'likes', 'लाइक')}</span></div>
                <div><b>{n0(v.comments)}</b><span>{tx(lang, 'comments', 'कमेंट')}</span></div>
              </div>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}

/** How each number is worked out from the videos listed below, with the real figures. */
function HowCalculated({ q, res }) {
  const { lang } = useLang();
  const s = res.sums || {}, n = res.total || 0;
  const days = q.start && q.end ? Math.round((new Date(q.end + 'T00:00:00Z') - new Date(q.start + 'T00:00:00Z')) / 86400000) + 1 : null;
  const f = v => (v === null || v === undefined ? '–' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 1 }));
  const a = (s.likes || 0) + (s.comments || 0);
  const rows = [
    ['n', tx(lang, 'Posts', 'पोस्ट'), tx(lang, 'count of the videos listed below', 'नीचे दिए वीडियो की गिनती'), n],
    ['v', tx(lang, 'Views', 'व्यूज़'), tx(lang, `sum of the views of these ${f(n)} videos`, `इन ${f(n)} वीडियो के व्यूज़ का जोड़`), s.views],
    ['l', tx(lang, 'Likes', 'लाइक'), tx(lang, `sum of their likes`, 'उनके लाइक का जोड़'), s.likes],
    ['c', tx(lang, 'Comments', 'कमेंट'), tx(lang, `sum of their comments`, 'उनके कमेंट का जोड़'), s.comments],
    ['a', tx(lang, 'Likes + Comments', 'लाइक + कमेंट'), `${f(s.likes)} + ${f(s.comments)}`, a],
    ['vpp', tx(lang, 'Views per post', 'प्रति पोस्ट व्यूज़'), `${f(s.views)} ÷ ${f(n)}`, n ? s.views / n : null],
    ['lpp', tx(lang, 'Likes per post', 'प्रति पोस्ट लाइक'), `${f(s.likes)} ÷ ${f(n)}`, n ? s.likes / n : null],
    ['cpp', tx(lang, 'Comments per post', 'प्रति पोस्ट कमेंट'), `${f(s.comments)} ÷ ${f(n)}`, n ? s.comments / n : null],
    ...(days ? [['vpd', tx(lang, 'Views per day', 'प्रति दिन व्यूज़'), tx(lang, `${f(s.views)} ÷ ${days} days`, `${f(s.views)} ÷ ${days} दिन`), s.views / days]] : []),
  ];
  const csv = `/api/yt/videos.csv?${new URLSearchParams(Object.entries(q).filter(([k, v]) => !['title', 'extra', 'metric'].includes(k) && v !== null && v !== undefined && v !== ''))}`;
  return (
    <details className="hc" open={!!q.metric}>
      <summary>{tx(lang, 'How these numbers are calculated', 'ये आँकड़े कैसे निकाले गए')} <span>{tx(lang, '(click to open)', '(खोलने के लिए क्लिक करें)')}</span></summary>
      <table className="hc-t"><tbody>{rows.map(([k, label, how, v]) => (
        <tr key={k} className={q.metric === k ? 'on' : ''}><td><b>{label}</b></td><td className="hc-how">{how}</td><td className="n">= <b>{f(v)}</b></td></tr>
      ))}</tbody></table>
      <p className="hc-note">{tx(lang, 'Views, likes and comments are as recorded in the uploaded Excel file for each video (counted when the file was made). The page shows short forms like 90M = 90 million; hover a number for the exact figure.',
        'व्यूज़, लाइक और कमेंट हर वीडियो के लिए अपलोड की गई एक्सेल फ़ाइल में दर्ज जैसे हैं (फ़ाइल बनने तक)। पेज पर छोटे रूप दिखते हैं, जैसे 90M = 9 करोड़; सटीक आँकड़े के लिए नंबर पर माउस ले जाएँ।')}</p>
      <a className="btn small" href={csv}>⤓ {tx(lang, `Download all ${f(n)} videos with totals (CSV, opens in Excel)`, `सभी ${f(n)} वीडियो जोड़ के साथ डाउनलोड करें (CSV, एक्सेल में)`)}</a>
    </details>
  );
}
