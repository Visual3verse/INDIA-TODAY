import React from 'react';
import { useLang } from '../i18n.jsx';
import { monthLabel, pct } from '../format.js';
import { mHelp, mName, short, val } from '../labels.js';

export const tx = (lang, en, hi) => (lang === 'hi' ? hi : en);

export function Delta({ v }) {
  if (v === null || v === undefined) return <span className="delta flat">–</span>;
  const cls = v > 0 ? 'up' : v < 0 ? 'down' : 'flat';
  return <span className={'delta ' + cls}>{v > 0 ? '▲' : v < 0 ? '▼' : '■'} {pct(v)}</span>;
}

export function RankMove({ rank, prev }) {
  const { lang } = useLang();
  if (!rank || !prev || rank === prev) return null;
  const up = prev > rank;
  return <span className={'delta ' + (up ? 'up' : 'down')} title={tx(lang, `was #${prev}`, `पहले #${prev}`)}>{up ? '▲' : '▼'} {Math.abs(prev - rank)}</span>;
}

/** KPI card for our channel on one measure. */
export function KpiCard({ k, lead }) {
  const { lang } = useLang();
  return (
    <div className={'kpi' + (lead ? ' lead' : '')} title={mHelp(k.measure, lang)}>
      <div className="kpi-label">{mName(k.measure, lang)}</div>
      <div className="kpi-value">{val(k.measure, k.value, lang)}</div>
      <div className="kpi-row">
        {k.rank ? <span><span className={'rank' + (k.rank === 1 ? ' top' : '')}>#{k.rank}</span> {tx(lang, 'of', 'में से')} {k.of}</span> : <span>{tx(lang, 'no data', 'डेटा नहीं')}</span>}
        <RankMove rank={k.rank} prev={k.prev_rank} />
        <Delta v={k.change_pct} />
      </div>
      <div className="kpi-row" style={{ marginTop: 4 }}>
        {k.share_pct !== null && k.share_pct !== undefined
          ? <span>{tx(lang, 'Share of group', 'ग्रुप में हिस्सा')}: <b style={{ color: '#111' }}>{k.share_pct}%</b></span>
          : <span>{tx(lang, 'Group average', 'ग्रुप औसत')}: <b style={{ color: '#111' }}>{val(k.measure, k.avg, lang)}</b></span>}
      </div>
      {k.rank !== 1 && k.leader && (
        <div className="kpi-row small" style={{ marginTop: 2 }}>{tx(lang, 'Leader', 'सबसे आगे')}: {short(k.leader)} ({val(k.measure, k.leader_value, lang)})</div>
      )}
    </div>
  );
}

export function MonthSelect({ months, value, onChange }) {
  const { lang } = useLang();
  return (
    <label className="field">{tx(lang, 'Month', 'महीना')}
      <select value={value || ''} onChange={e => onChange(e.target.value)}>
        {[...months].reverse().map(m => <option key={m} value={m}>{monthLabel(m, lang)}</option>)}
      </select>
    </label>
  );
}

export function NoData() {
  const { lang } = useLang();
  return (
    <div className="card empty">
      <h2>{tx(lang, 'No approved month yet', 'अभी कोई महीना मंज़ूर नहीं है')}</h2>
      <p>{tx(lang, 'Upload the raw file, check the output and approve it. The analysis appears here straight away.',
        'रॉ फ़ाइल अपलोड करें, आउटपुट जाँचें और मंज़ूरी दें। विश्लेषण तुरंत यहाँ दिखेगा।')}</p>
      <a className="btn primary" href="#/upload">{tx(lang, 'Go to Upload & approve', 'अपलोड और मंज़ूरी पर जाएँ')}</a>
    </div>
  );
}

export function OneMonthNote({ prev }) {
  const { lang } = useLang();
  if (prev) return null;
  return (
    <div className="notice small" style={{ marginBottom: 16 }}>
      {tx(lang, 'Only one approved month so far, so there is no change from last month yet. Approve another month (or add a past report under All uploads) to see changes and trends.',
        'अभी सिर्फ़ एक महीना मंज़ूर है, इसलिए पिछले महीने से बदलाव नहीं दिख रहा। बदलाव और ट्रेंड देखने के लिए दूसरा महीना मंज़ूर करें (या "सभी अपलोड" में पुरानी रिपोर्ट जोड़ें)।')}
    </div>
  );
}

/** True on phone-sized screens; charts use it to give names less room. */
export function useNarrow(px = 640) {
  const [n, setN] = React.useState(typeof window !== 'undefined' && window.innerWidth < px);
  React.useEffect(() => {
    const on = () => setN(window.innerWidth < px);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, [px]);
  return n;
}
/** Width for a column of names: full on desktop, narrower on a phone. */
export const nameW = (narrow, w) => (narrow ? Math.min(w, 104) : w);
