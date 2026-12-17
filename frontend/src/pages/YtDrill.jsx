import React, { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useLang } from '../i18n.jsx';
import { tx } from '../components/Bits.jsx';
import { downloadCsv } from './YtTable.jsx';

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
        <div className="vp-body">
        {res && (
          <div className="vp-sum">
            <div><span>{tx(lang, 'Posts', 'पोस्ट')}</span><b>{n0(res.total)}</b></div>
            <div><span>{tx(lang, 'Views', 'व्यूज़')}</span><b>{n0(s.views)}</b></div>
            <div><span>{tx(lang, 'Likes', 'लाइक')}</span><b>{n0(s.likes)}</b></div>
            <div><span>{tx(lang, 'Comments', 'कमेंट')}</span><b>{n0(s.comments)}</b></div>
          </div>
        )}
        {res && <HowCalculated q={q} res={res} />}
        {res && res.total > 0 && <Breakdown q={q} res={res} tn={tn} />}
        <h3 className="vp-sec">{tx(lang, 'Every video in the total', 'जोड़ में शामिल हर वीडियो')}</h3>
        <div className="vp-tools">
          <select value={sort} onChange={e => { setSort(e.target.value); setPage(0); }}>{SORTS.map(([k, en, hi]) => <option key={k} value={k}>{lang === 'hi' ? hi : en}</option>)}</select>
          {res && <span className="muted small">{tx(lang, `Videos ${n0(page * PAGE + 1)}–${n0(Math.min(res.total, (page + 1) * PAGE))} of ${n0(res.total)}`, `वीडियो ${n0(page * PAGE + 1)}–${n0(Math.min(res.total, (page + 1) * PAGE))} / ${n0(res.total)}`)}</span>}
          <button className="btn small" disabled={page === 0} onClick={() => setPage(p => p - 1)}>←</button>
          <button className="btn small" disabled={!res || page + 1 >= pages} onClick={() => setPage(p => p + 1)}>→</button>
        </div>
        <div className="vp-list" style={{ opacity: res?.loading ? 0.5 : 1 }}>
          {!res ? <div className="loading">…</div> : !res.rows.length ? <p className="muted">{tx(lang, 'No videos.', 'कोई वीडियो नहीं।')}</p> : (() => {
            let run = res.before?.views || 0;
            const tot = s.views || 1;
            return (
              <table className="vt vt-list">
                <thead><tr><th>#</th><th>{tx(lang, 'Video', 'वीडियो')}</th><th className="n">{tx(lang, 'Views', 'व्यूज़')}</th>
                  <th className="n" title={tx(lang, 'Views of this video and every video above it in this list', 'इस वीडियो और सूची में ऊपर के सभी वीडियो के व्यूज़')}>{tx(lang, 'Running total', 'चलता जोड़')}</th>
                  <th className="n">{tx(lang, '% of total', 'जोड़ का %')}</th><th className="n">{tx(lang, 'Likes', 'लाइक')}</th><th className="n">{tx(lang, 'Comments', 'कमेंट')}</th></tr></thead>
                <tbody>{res.rows.map((v, i) => { run += v.views || 0; return (
                  <tr key={v.url}>
                    <td className="vt-i">{page * PAGE + i + 1}</td>
                    <td className="vt-v"><a href={v.url} target="_blank" rel="noopener noreferrer">{v.title}</a>
                      <div className="vp-meta"><b className={v.channel === 'Aaj Tak' ? 'us' : ''}>{v.channel}</b><span>{dl(v.day, lang)}, {h12(v.hour, v.minute)} IST</span>
                        <span>{FMTN[v.fmt]?.[lang === 'hi' ? 1 : 0]}</span><span>{tn[v.topic] || v.topic}</span><span>{dur(v.length_s)}</span></div></td>
                    <td className="n"><b>{n0(v.views)}</b></td><td className="n vt-run">{n0(run)}</td>
                    <td className="n">{((v.views || 0) / tot * 100).toFixed(2)}%</td><td className="n">{n0(v.likes)}</td><td className="n">{n0(v.comments)}</td>
                  </tr>); })}</tbody>
                {page + 1 >= pages && <tfoot><tr><td /><td><b>{tx(lang, `TOTAL · ${n0(res.total)} videos`, `जोड़ · ${n0(res.total)} वीडियो`)}</b></td>
                  <td className="n"><b>{n0(s.views)}</b></td><td className="n vt-run">{n0(run)}</td><td className="n">100%</td><td className="n"><b>{n0(s.likes)}</b></td><td className="n"><b>{n0(s.comments)}</b></td></tr></tfoot>}
              </table>);
          })()}
          {res && pages > 1 && <p className="hc-note">{tx(lang, `The running total carries on across pages; the last page ends at the total, ${n0(s.views)} views.`, `चलता जोड़ पेजों में आगे बढ़ता है; आख़िरी पेज कुल ${n0(s.views)} व्यूज़ पर ख़त्म होता है।`)}</p>}
        </div>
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

/** The total split into its parts (by day, channel, category, format, hour or weekday): the rows add up to the total. */
const WDN = [['Mon', 'सोम'], ['Tue', 'मंगल'], ['Wed', 'बुध'], ['Thu', 'गुरु'], ['Fri', 'शुक्र'], ['Sat', 'शनि'], ['Sun', 'रवि']];
function Breakdown({ q, res, tn }) {
  const { lang } = useLang();
  const opts = [
    ['day', tx(lang, 'Day', 'दिन'), q.start !== q.end], ['channel', tx(lang, 'Channel', 'चैनल'), !q.channel],
    ['topic', tx(lang, 'Category', 'कैटेगरी'), !q.topic], ['fmt', tx(lang, 'Format', 'फ़ॉर्मेट'), !q.fmt],
    ['hour', tx(lang, 'Hour (IST)', 'घंटा (IST)'), true], ['weekday', tx(lang, 'Weekday', 'हफ़्ते का दिन'), q.weekday === undefined || q.weekday === null],
  ].filter(o => o[2]);
  const [by, setBy] = useState(opts[0][0]);
  const [sortK, setSortK] = useState('k');
  const [b, setB] = useState(null);
  useEffect(() => {
    const p = new URLSearchParams();
    Object.entries(q).forEach(([k, v]) => { if (!['title', 'extra', 'metric'].includes(k) && v !== null && v !== undefined && v !== '') p.set(k, v); });
    p.set('by', by);
    setB(null);
    api(`/api/yt/videos/breakdown?${p}`).then(setB).catch(() => setB({ rows: [] }));
  }, [q, by]);
  const s = res.sums || {}, tot = s.views || 1;
  const label = k => (k === null || k === undefined ? '–' : by === 'day' ? dl(k, lang) : by === 'topic' ? (tn[k] || k) : by === 'fmt' ? (FMTN[k]?.[lang === 'hi' ? 1 : 0] || k)
    : by === 'hour' ? `${String(k).padStart(2, '0')}:00–${String((k + 1) % 24).padStart(2, '0')}:00` : by === 'weekday' ? WDN[k]?.[lang === 'hi' ? 1 : 0] : k);
  const rows = b ? [...b.rows].sort((x, y) => (sortK === 'k' ? 0 : (y[sortK] || 0) - (x[sortK] || 0))) : [];
  const mcol = { v: 'views', l: 'likes', c: 'comments', n: 'n' }[q.metric] || 'views';
  const sum = k => rows.reduce((a, r) => a + (r[k] || 0), 0);
  const name = opts.find(o => o[0] === by)?.[1] || by;
  const csv = () => downloadCsv(`${q.title || 'videos'} by ${by}`, [{ k: 'k', label: name, num: false }, { k: 'n', label: 'Posts' }, { k: 'views', label: 'Views' }, { k: 'pct', label: '% of views' }, { k: 'likes', label: 'Likes' }, { k: 'comments', label: 'Comments' }],
    [...rows.map(r => ({ ...r, k: label(r.k), pct: +(r.views / tot * 100).toFixed(2) })), { k: 'TOTAL', n: sum('n'), views: sum('views'), pct: 100, likes: sum('likes'), comments: sum('comments') }]);
  const TH = ({ k, children }) => <th className={'n sortable' + (sortK === k ? ' on' : '')} onClick={() => setSortK(k)}>{children}{sortK === k ? ' ▾' : ''}</th>;
  return (
    <section className="bd">
      <div className="bd-h"><h3 className="vp-sec" style={{ margin: 0 }}>{tx(lang, 'Where the total comes from', 'जोड़ कहाँ से आया')}</h3>
        <div className="sx-switch">{opts.map(([k, l]) => <button key={k} aria-pressed={by === k} onClick={() => { setBy(k); setSortK('k'); }}>{l}</button>)}</div>
        <button className="png-b" onClick={csv} disabled={!b}>⤓ CSV</button></div>
      <p className="hc-note" style={{ margin: '4px 0 8px' }}>{tx(lang, `The same videos, added up by ${name.toLowerCase()}. The rows add up exactly to the total. Click a column title to sort.`, `वही वीडियो, ${name} के हिसाब से जोड़े गए। पंक्तियों का जोड़ ठीक कुल के बराबर है। क्रम के लिए कॉलम शीर्षक पर क्लिक करें।`)}</p>
      {!b ? <div className="loading">…</div> : (
        <div className="bd-wrap"><table className="vt bd-t">
          <thead><tr><th className={'sortable' + (sortK === 'k' ? ' on' : '')} onClick={() => setSortK('k')}>{name}{sortK === 'k' ? ' ▾' : ''}</th>
            <TH k="n">{tx(lang, 'Posts', 'पोस्ट')}</TH><TH k="views">{tx(lang, 'Views', 'व्यूज़')}</TH><th className="n">{tx(lang, '% of views', 'व्यूज़ का %')}</th>
            <TH k="likes">{tx(lang, 'Likes', 'लाइक')}</TH><TH k="comments">{tx(lang, 'Comments', 'कमेंट')}</TH></tr></thead>
          <tbody>{rows.map(r => (
            <tr key={String(r.k)}><td>{label(r.k)}</td>
              {['n', 'views'].map(k => <td key={k} className={'n' + (mcol === k ? ' hl' : '')}>{n0(r[k])}</td>)}
              <td className="n"><span className="bd-bar"><i style={{ width: `${r.views / tot * 100}%` }} /></span>{(r.views / tot * 100).toFixed(1)}%</td>
              {['likes', 'comments'].map(k => <td key={k} className={'n' + (mcol === k ? ' hl' : '')}>{n0(r[k])}</td>)}</tr>))}</tbody>
          <tfoot><tr><td><b>{tx(lang, 'TOTAL', 'जोड़')}</b></td><td className="n"><b>{n0(sum('n'))}</b></td><td className="n"><b>{n0(sum('views'))}</b></td><td className="n">100%</td>
            <td className="n"><b>{n0(sum('likes'))}</b></td><td className="n"><b>{n0(sum('comments'))}</b></td></tr></tfoot>
        </table></div>)}
    </section>
  );
}
