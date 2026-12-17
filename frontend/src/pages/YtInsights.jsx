import React, { useEffect, useRef, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Line, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../api.js';
import { useLang } from '../i18n.jsx';
import { tx } from '../components/Bits.jsx';
import { savePng } from '../components/Charts.jsx';
import { dayLabel, num } from './YouTube.jsx';
import { useDrill } from './YtDrill.jsx';
import { TableBtn, downloadCsv } from './YtTable.jsx';

/* Insights: market, content, timing, an Aaj Tak strategy, and the method. Built from /api/yt/market. */

const TCOL = { short: '#8A5FA8', regular: '#3E6FA8', premiere: '#2F9A7E', live: '#C08A2E' };
const TFILT = { short: { fmt: 'short' }, regular: { fmt: 'video', kind: 'upload' }, premiere: { fmt: 'video', kind: 'premiere' }, live: { fmt: 'live' } };
const SUBS = [
  ['market', 'Market', 'बाज़ार', 'Who wins each video type, how concentrated views are, what drove the big days, and the best hours and days.', 'हर वीडियो प्रकार में कौन आगे, व्यूज़ कितने केंद्रित, बड़े दिन किससे बने, और सबसे अच्छे घंटे व दिन।'],
  ['content', 'Content', 'कंटेंट', 'Which topics and programme types beat each channel’s normal (lift), for the market and every channel.', 'कौन से विषय और कार्यक्रम हर चैनल के सामान्य से बेहतर (लिफ़्ट), बाज़ार और हर चैनल के लिए।'],
  ['timing', 'Timing', 'समय', 'How fast each channel posts on breaking stories, whether being first pays, and festivals before, on and after the day.', 'ब्रेकिंग खबरों पर कौन कितनी जल्दी, पहले होने का फ़ायदा, और त्योहार से पहले, उस दिन और बाद में।'],
  ['strategy', 'Aaj Tak strategy', 'आज तक रणनीति', 'Where we stand in each video type, SWOT, what to stop, timing rules and first steps, each with its numbers.', 'हर वीडियो प्रकार में हम कहाँ, SWOT, क्या रोकें, समय के नियम और पहले कदम, आँकड़ों के साथ।'],
  ['method', 'Method', 'तरीका', 'Where the data comes from, how it is cleaned, what each measure means, and what to read with care.', 'डेटा कहाँ से, कैसे साफ़ होता है, हर पैमाने का मतलब, और किन बातों का ध्यान रखें।'],
];
const LIFT = v => (v === null || v === undefined ? '–' : v.toFixed(2));
const liftCls = v => (v === null || v === undefined ? '' : v >= 1.2 ? 'up' : v <= 0.8 ? 'down' : '');

export default function InsightsTab({ range, P }) {
  const { lang } = useLang();
  const [sub, setSub] = useState('market');
  const [m, setM] = useState(null);
  useEffect(() => { setM(null); api(`/api/yt/market?start=${range[0]}&end=${range[1]}&channel=${encodeURIComponent(P)}`).then(setM).catch(() => setM({ empty: true })); }, [range, P]);
  const help = SUBS.find(s => s[0] === sub);
  return (
    <>
      <div className="fp-head" style={{ '--fc': '#111' }}>
        <div><div className="fp-kick">YouTube · {tx(lang, 'insights', 'इनसाइट्स')}</div><h2>{tx(lang, 'Insights', 'इनसाइट्स')}</h2>
          <div className="fp-def">{tx(lang, 'The market around us, what content and timing work, and what Aaj Tak should do. Click a card or a number for the evidence.', 'हमारे आसपास का बाज़ार, कौन सा कंटेंट और समय चलता है, और आज तक को क्या करना चाहिए। सबूत के लिए कार्ड या नंबर पर क्लिक करें।')}</div></div>
        <div className="fp-subs">{SUBS.map(([id, en, hi, hen, hhi]) => <button key={id} aria-pressed={sub === id} className="tip" data-tip={lang === 'hi' ? hhi : hen} onClick={() => setSub(id)}>{lang === 'hi' ? hi : en}</button>)}</div>
      </div>
      <div className="tab-help sub" style={{ '--fc': '#111' }}><b>ⓘ</b> {lang === 'hi' ? help[4] : help[3]}</div>
      {sub === 'method' ? <Method /> : !m ? <div className="loading">{tx(lang, 'Working it out across every video… (up to a minute the first time)', 'हर वीडियो पर गणना… (पहली बार एक मिनट तक)')}</div>
        : m.empty ? <p className="muted">{tx(lang, 'No videos in this period.', 'इस अवधि में कोई वीडियो नहीं।')}</p>
        : sub === 'market' ? <Market m={m} /> : sub === 'content' ? <Content m={m} /> : sub === 'timing' ? <Timing m={m} /> : <Strategy m={m} />}
    </>
  );
}

function Panel({ title, sub, children, right, csv }) {
  const ref = useRef(null);
  return (
    <section className="sx-panel" ref={ref}>
      <header className="sx-h"><h2>{title}</h2>
        <div className="row no-export" style={{ gap: 8 }}>{right}{csv && <button className="png-b" onClick={() => downloadCsv(csv[0], csv[1], csv[2])}>⤓ CSV</button>}
          <button className="png-b" onClick={() => savePng(ref.current, title)}>⤓ PNG</button></div></header>
      {sub && <div className="sx-sub" style={{ marginBottom: 10 }}>{sub}</div>}
      {children}
    </section>
  );
}
const Key = ({ items }) => <div className="in-key">{items.map(([c, l, line]) => <span key={l}><i className={line ? 'ln' : ''} style={{ background: c }} />{l}</span>)}</div>;
const tname = (m, t, lang) => { const x = m.types.find(y => y[0] === t); return x ? (lang === 'hi' ? x[2] : x[1]) : t; };
const topicName = (m, k, lang) => { const x = m.topic_names.find(y => y[0] === k); return x ? (lang === 'hi' ? x[2] : x[1]) : k; };
const formName = (m, k, lang) => { const x = m.forms.find(y => y[0] === k); return x ? (lang === 'hi' ? x[2] : x[1]) : k; };

/* ---------------- market ---------------- */
function Market({ m }) {
  const { lang } = useLang();
  const drill = useDrill();
  const P = m.channel;
  const types = m.types.map(t => t[0]);
  const order = [P, ...m.channels.filter(c => c !== P).sort((a, b) => types.reduce((x, t) => x + (m.typewins[t].rows[b]?.m1 || 0), 0) - types.reduce((x, t) => x + (m.typewins[t].rows[a]?.m1 || 0), 0))];
  const conc = m.concentration;
  const concRows = [P, ...m.channels.filter(c => c !== P).sort((a, b) => conc[b].top1 - conc[a].top1)];
  const twCsv = [`who wins each video type`, [{ k: 'ch', label: 'Channel', num: false }, ...types.flatMap(t => [{ k: t + '_m1', label: `${tname(m, t, 'en')} 1M+` }, { k: t + '_k', label: `${tname(m, t, 'en')} 100K+ %` }, { k: t + '_n', label: `${tname(m, t, 'en')} videos` }])],
    order.map(c => Object.fromEntries([['ch', c], ...types.flatMap(t => { const r = m.typewins[t].rows[c] || {}; return [[t + '_m1', r.m1], [t + '_k', r.p100k], [t + '_n', r.n]]; })]))];
  const daily = m.daily.map(d => ({ ...d, label: dayLabel(d.day, lang) }));
  return (
    <>
      <Panel title={tx(lang, 'Every channel wins a different video type', 'हर चैनल अलग वीडियो प्रकार में आगे')} csv={twCsv}
        sub={tx(lang, 'Videos above 1 million views, by video type (big number), and the share above 100,000 (small). ★ marks the leader of each type. Click a cell for those videos.',
          '10 लाख से ज़्यादा व्यूज़ वाले वीडियो, प्रकार के हिसाब से (बड़ा आँकड़ा), और 1 लाख से ऊपर का हिस्सा (छोटा)। ★ हर प्रकार का अगुआ। वीडियो के लिए सेल पर क्लिक करें।')}>
        <div className="table-wrap" style={{ maxHeight: 'none' }}>
          <table className="ct in-tw">
            <thead><tr><th>{tx(lang, 'Channel', 'चैनल')}</th>{types.map(t => <th key={t} className="n" style={{ color: TCOL[t] }}>{tname(m, t, lang)}</th>)}</tr></thead>
            <tbody>{order.map(c => (
              <tr key={c} className={c === P ? 'ours' : ''}><td className="ct-n"><b>{c}</b></td>
                {types.map(t => { const r = m.typewins[t].rows[c]; const lead = m.typewins[t].leader === c;
                  return <td key={t} className={'n pickc' + (lead ? ' in-lead' : '')} onClick={() => r && drill({ channel: c, ...TFILT[t], title: `${c} · ${tname(m, t, lang)}` })}>
                    {r ? <><b className="in-big">{lead ? '★ ' : ''}{r.m1}</b><small> · {(r.p100k || 0).toFixed(1)}% {tx(lang, '100K+', '1 लाख+')}</small><div className="in-sub">{num(r.n)} {tx(lang, 'videos', 'वीडियो')} · {tx(lang, 'typical', 'आम')} {num(r.med)}</div></> : '–'}</td>; })}
              </tr>))}</tbody>
          </table>
        </div>
      </Panel>

      <Panel title={tx(lang, 'How concentrated each channel’s views are', 'हर चैनल के व्यूज़ कितने केंद्रित')}
        sub={tx(lang, 'Share of a channel’s views from its top 1% and top 10% of videos, its bottom half, and its 10 biggest videos. High numbers mean a few hits carry the channel.',
          'चैनल के व्यूज़ में उसके टॉप 1% और टॉप 10% वीडियो, नीचे के आधे, और 10 सबसे बड़े वीडियो का हिस्सा। ज़्यादा = कुछ हिट चैनल चला रहे हैं।')}
        csv={['concentration', [{ k: 'c', label: 'Channel', num: false }, { k: 'top1', label: 'Top 1% share' }, { k: 'top10', label: 'Top 10% share' }, { k: 'bot50', label: 'Bottom 50% share' }, { k: 'top10v', label: 'Top 10 videos share' }, { k: 'n', label: 'Videos' }],
          concRows.map(c => ({ c, ...conc[c] }))]}>
        <div className="table-wrap" style={{ maxHeight: 'none' }}>
          <table className="ct">
            <thead><tr><th>{tx(lang, 'Channel', 'चैनल')}</th><th className="n">{tx(lang, 'Top 1% of videos', 'टॉप 1% वीडियो')}</th><th className="n">{tx(lang, 'Top 10%', 'टॉप 10%')}</th>
              <th className="n">{tx(lang, 'Bottom half', 'नीचे के आधे')}</th><th className="n">{tx(lang, '10 biggest videos', '10 सबसे बड़े वीडियो')}</th><th className="n">{tx(lang, 'Videos', 'वीडियो')}</th></tr></thead>
            <tbody>
              <tr className="in-all"><td className="ct-n"><b>{tx(lang, 'All channels', 'सभी चैनल')}</b></td>{['top1', 'top10', 'bot50', 'top10v'].map(k => <td key={k} className="n">{conc.__all__[k].toFixed(1)}%</td>)}<td className="n">{num(conc.__all__.n)}</td></tr>
              {concRows.map(c => (
                <tr key={c} className={c === P ? 'ours' : ''}><td className="ct-n"><b>{c}</b></td>
                  {['top1', 'top10', 'bot50', 'top10v'].map(k => <td key={k} className="n"><span className="in-bar"><i style={{ width: `${conc[c][k]}%` }} /></span>{conc[c][k].toFixed(1)}%</td>)}
                  <td className="n">{num(conc[c].n)}</td></tr>))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title={tx(lang, 'The month, day by day: what drove the big days', 'महीना दिन-ब-दिन: बड़े दिन किससे बने')}
        sub={tx(lang, `Views of each day’s uploads, all channels, by video type. A typical day is ${num(m.typical_day)}. The biggest days are listed with their top topics and videos.`,
          `हर दिन के अपलोड के व्यूज़, सभी चैनल, प्रकार के हिसाब से। आम दिन ${num(m.typical_day)}। सबसे बड़े दिन उनके मुख्य विषयों और वीडियो के साथ।`)}
        right={<TableBtn title="views by publish day and type" columns={[{ k: 'day', label: 'Day', num: false }, ...types.map(t => ({ k: t, label: tname(m, t, 'en') })), { k: 'total', label: 'All types' }]} rows={m.daily} />}>
        <Key items={types.map(t => [TCOL[t], tname(m, t, lang)])} />
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={daily} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#EEE" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6B7280' }} interval={2} />
            <YAxis tick={{ fontSize: 11, fill: '#6B7280' }} tickFormatter={v => num(v)} width={56} />
            <Tooltip formatter={(v, n) => [num(v), n]} />
            {types.map(t => <Bar key={t} dataKey={t} name={tname(m, t, lang)} stackId="a" fill={TCOL[t]} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
        <div className="in-spikes">{m.spikes.map(sp => (
          <div key={sp.day} className="in-spike">
            <div className="in-sp-h"><b>{dayLabel(sp.day, lang, { weekday: 'short', day: 'numeric', month: 'short' })}</b><span>{num(sp.total)} · {sp.x_typical}× {tx(lang, 'a typical day', 'आम दिन का')}</span></div>
            <div className="in-chips">{sp.topics.map(t => <span key={t.k}>{topicName(m, t.k, lang)} {num(t.views)}</span>)}</div>
            {sp.videos.map(v => <a key={v.url} href={v.url} target="_blank" rel="noopener noreferrer" className="in-vid">{v.channel}: {v.title} · <b>{num(v.views)}</b></a>)}
          </div>))}</div>
      </Panel>

      <div className="grid g2">
        <Panel title={tx(lang, 'Hour of posting (IST)', 'पोस्ट का घंटा (IST)')} sub={tx(lang, 'Bars: share of all uploads. Line: typical views of a video posted at that hour (all channels; red = Aaj Tak).', 'बार: सभी अपलोड में हिस्सा। रेखा: उस घंटे पोस्ट वीडियो के आम व्यूज़ (सभी चैनल; लाल = आज तक)।')}
          right={<TableBtn title="hour of posting" columns={[{ k: 'h', label: 'Hour' }, { k: 'share', label: 'Share of uploads %' }, { k: 'med', label: 'Typical views (all)' }, { k: 'ours_med', label: 'Typical views (Aaj Tak)' }, { k: 'n', label: 'Uploads' }]} rows={m.hours} />}>
          <Key items={[['#CBD5E1', tx(lang, 'Share of all uploads', 'सभी अपलोड में हिस्सा')]]} />
          <ResponsiveContainer width="100%" height={240}>
            <ComposedChart data={m.hours} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#EEE" vertical={false} />
              <XAxis dataKey="h" tick={{ fontSize: 11, fill: '#6B7280' }} />
              <YAxis yAxisId="a" tick={{ fontSize: 11, fill: '#6B7280' }} tickFormatter={v => `${v}%`} width={40} />
              <Tooltip formatter={(v, n) => [n.includes('%') ? `${v}%` : num(v), n]} />
              <Bar yAxisId="a" dataKey="share" name={tx(lang, 'Share of uploads %', 'अपलोड में हिस्सा %')} fill="#CBD5E1" isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
          <Key items={[['#3E6FA8', tx(lang, 'Typical views, all channels', 'आम व्यूज़, सभी चैनल'), 1], ['#CB0F22', tx(lang, 'Typical views, Aaj Tak', 'आम व्यूज़, आज तक'), 1]]} />
          <ResponsiveContainer width="100%" height={200}>
            <ComposedChart data={m.hours} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#EEE" vertical={false} />
              <XAxis dataKey="h" tick={{ fontSize: 11, fill: '#6B7280' }} />
              <YAxis tick={{ fontSize: 11, fill: '#6B7280' }} tickFormatter={v => num(v)} width={48} />
              <Tooltip formatter={(v, n) => [num(v), n]} />
              <Line dataKey="med" name={tx(lang, 'Typical views, all channels', 'आम व्यूज़, सभी चैनल')} stroke="#3E6FA8" strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line dataKey="ours_med" name={tx(lang, 'Typical views, Aaj Tak', 'आम व्यूज़, आज तक')} stroke="#CB0F22" strokeWidth={2} dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </Panel>
        <Panel title={tx(lang, 'Day of the week', 'हफ़्ते का दिन')} sub={tx(lang, 'Uploads per day (all channels) and the typical views of a video posted that day.', 'प्रति दिन अपलोड (सभी चैनल) और उस दिन पोस्ट वीडियो के आम व्यूज़।')}
          right={<TableBtn title="day of the week" columns={[{ k: 'd', label: 'Day', num: false }, { k: 'per_day', label: 'Uploads per day' }, { k: 'med', label: 'Typical views' }]} rows={m.weekdays} />}>
          <table className="ct">
            <thead><tr><th>{tx(lang, 'Day', 'दिन')}</th><th className="n">{tx(lang, 'Uploads per day', 'प्रति दिन अपलोड')}</th><th className="n">{tx(lang, 'Typical views', 'आम व्यूज़')}</th></tr></thead>
            <tbody>{m.weekdays.map(w => { const mx = Math.max(...m.weekdays.map(x => x.med || 0)); const mu = Math.max(...m.weekdays.map(x => x.per_day || 0));
              return <tr key={w.d} className={w.i >= 5 ? 'in-wk' : ''}><td className="ct-n"><b>{w.d}</b></td>
                <td className="n"><span className="in-bar"><i style={{ width: `${w.per_day / mu * 100}%`, background: '#94A3B8' }} /></span>{num(w.per_day)}</td>
                <td className={'n' + (w.med === mx ? ' top-c' : '')}><span className="in-bar"><i style={{ width: `${w.med / mx * 100}%` }} /></span>{num(w.med)}</td></tr>; })}</tbody>
          </table>
        </Panel>
      </div>
    </>
  );
}

/* ---------------- content ---------------- */
function LiftBars({ rows, label, onPick }) {
  const max = Math.max(2, ...rows.map(r => r.lift || 0));
  return (
    <div className="lb">{rows.map(r => (
      <div key={r.k} className={'lb-r' + (onPick ? ' pick' : '')} onClick={onPick ? () => onPick(r) : undefined}>
        <span className="lb-n">{label(r.k)}</span>
        <span className="lb-t"><i className={liftCls(r.lift)} style={{ width: `${Math.min(100, r.lift / max * 100)}%` }} /><em style={{ left: `${1 / max * 100}%` }} /></span>
        <span className={'lb-v ' + liftCls(r.lift)}>{LIFT(r.lift)}</span><span className="lb-c">({num(r.n)})</span>
      </div>))}</div>
  );
}

function Content({ m }) {
  const { lang } = useLang();
  const drill = useDrill();
  const P = m.channel;
  const [t, setT] = useState('short');
  const [ch, setCh] = useState('__market__');
  const src = ch === '__market__' ? m.topics.market[t] || [] : m.topics.channels[ch]?.[t] || [];
  const frm = ch === '__market__' ? m.progforms.market[t] || [] : m.progforms.channels[ch]?.[t] || [];
  const pickTopic = r => drill({ ...(ch === '__market__' ? {} : { channel: ch }), ...TFILT[t], topic: r.k, title: `${ch === '__market__' ? tx(lang, 'All channels', 'सभी चैनल') : ch} · ${tname(m, t, lang)} · ${topicName(m, r.k, lang)}` });
  const types = m.types.map(x => x[0]);
  const cols = [{ k: 'k', label: 'Topic', num: false }, { k: 'lift', label: 'Lift' }, { k: 'n', label: 'Videos' }, { k: 'p100k', label: 'Share above 100K %' }, { k: 'share', label: 'Share of the channel’s videos %' }];
  return (
    <>
      <div className="sx-panel in-ctl">
        <div className="row" style={{ gap: 10, alignItems: 'center' }}>
          <span className="field">{tx(lang, 'Video type', 'वीडियो प्रकार')}</span>
          <div className="sx-switch">{types.map(x => <button key={x} aria-pressed={t === x} onClick={() => setT(x)} style={t === x ? { background: TCOL[x], color: '#fff' } : null}>{tname(m, x, lang)}</button>)}</div>
          <span className="field">{tx(lang, 'For', 'किसके लिए')}</span>
          <select className="sx-select" value={ch} onChange={e => setCh(e.target.value)}><option value="__market__">{tx(lang, 'All channels (market)', 'सभी चैनल (बाज़ार)')}</option>{[P, ...m.channels.filter(c => c !== P)].map(c => <option key={c}>{c}</option>)}</select>
        </div>
        <div className="sx-sub" style={{ marginTop: 8 }}>{tx(lang, 'Lift = a video’s views ÷ the typical views of the same channel in the same type. 1.00 is normal; 1.39 is 39% better. The mark on each bar is 1.00. Green ≥ 1.20, orange ≤ 0.80. Videos in brackets.',
          'लिफ़्ट = वीडियो के व्यूज़ ÷ उसी चैनल के उसी प्रकार के आम व्यूज़। 1.00 सामान्य; 1.39 = 39% बेहतर। हर बार पर निशान 1.00 है। हरा ≥ 1.20, नारंगी ≤ 0.80। कोष्ठक में वीडियो।')}</div>
      </div>
      <div className="grid g2">
        <Panel title={tx(lang, `What topics worked · ${tname(m, t, lang)}`, `कौन से विषय चले · ${tname(m, t, lang)}`)} sub={tx(lang, 'Click a topic for its videos.', 'वीडियो के लिए विषय पर क्लिक करें।')}
          csv={[`topic lift ${t} ${ch}`, cols, src.map(r => ({ ...r, k: topicName(m, r.k, 'en') }))]}>
          {src.length ? <LiftBars rows={src} label={k => topicName(m, k, lang)} onPick={pickTopic} /> : <p className="muted">{tx(lang, 'Too few videos.', 'बहुत कम वीडियो।')}</p>}
        </Panel>
        <Panel title={tx(lang, `Programme types · ${tname(m, t, lang)}`, `कार्यक्रम के प्रकार · ${tname(m, t, lang)}`)} sub={tx(lang, 'Read from the title: debate shows, explainers, interviews, bulletins, astrology …', 'शीर्षक से: बहस शो, समझाने वाले, इंटरव्यू, बुलेटिन, ज्योतिष …')}
          csv={[`programme lift ${t} ${ch}`, cols, frm.map(r => ({ ...r, k: formName(m, r.k, 'en') }))]}>
          {frm.length ? <LiftBars rows={frm} label={k => formName(m, k, lang)} /> : <p className="muted">{tx(lang, 'Too few videos.', 'बहुत कम वीडियो।')}</p>}
        </Panel>
      </div>
      <Panel title={tx(lang, 'Channel by channel: strongest and weakest topic in each type', 'चैनल-दर-चैनल: हर प्रकार में सबसे मज़बूत और कमज़ोर विषय')}
        sub={tx(lang, 'Against each channel’s own normal. Lift, with the number of videos in brackets. Topics need at least 10 videos.', 'हर चैनल के अपने सामान्य से। लिफ़्ट, कोष्ठक में वीडियो। विषय में कम से कम 10 वीडियो।')}>
        <div className="table-wrap" style={{ maxHeight: 'none' }}>
          <table className="ct in-bw">
            <thead><tr><th>{tx(lang, 'Channel', 'चैनल')}</th>{types.map(x => <th key={x} style={{ color: TCOL[x] }}>{tname(m, x, lang)}</th>)}</tr></thead>
            <tbody>{[P, ...m.channels.filter(c => c !== P)].map(c => (
              <tr key={c} className={c === P ? 'ours' : ''}><td className="ct-n"><b>{c}</b></td>
                {types.map(x => { const rs = (m.topics.channels[c]?.[x] || []).filter(r => !['other', 'viral', 'bulletin'].includes(r.k)); const b = rs[0], w = rs[rs.length - 1];
                  return <td key={x}>{b ? <><div className="up">▲ {topicName(m, b.k, lang)} {LIFT(b.lift)} <small>({b.n})</small></div>{w && w !== b && <div className="down">▼ {topicName(m, w.k, lang)} {LIFT(w.lift)} <small>({w.n})</small></div>}</> : '–'}</td>; })}
              </tr>))}</tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}

/* ---------------- timing ---------------- */
function Timing({ m }) {
  const { lang } = useLang();
  const P = m.channel, tm = m.timing;
  const BL = { '0-3h': tx(lang, 'First 3 hours', 'पहले 3 घंटे'), '3-12h': tx(lang, '3–12 hours', '3–12 घंटे'), '12-24h': tx(lang, '12–24 hours', '12–24 घंटे'), day2: tx(lang, 'Day 2', 'दूसरा दिन'), 'day3-4': tx(lang, 'Day 3–4', 'तीसरा–चौथा दिन'), later: tx(lang, 'Later', 'बाद में') };
  const lagRows = tm.buckets.map(b => ({ k: b, all: tm.all[b]?.lift ?? null, alln: tm.all[b]?.n || 0, ours: tm.ours[b]?.lift ?? null, oursn: tm.ours[b]?.n || 0 }));
  const maxL = Math.max(2, ...lagRows.flatMap(r => [r.all || 0, r.ours || 0]));
  const maxLag = Math.max(...tm.speed.map(x => x.lag || 0), 1);
  const PH = [['before', tx(lang, 'Before', 'पहले')], ['day', tx(lang, 'On the day', 'उस दिन')], ['after', tx(lang, 'After', 'बाद में')]];
  return (
    <>
      <div className="grid g2">
        <Panel title={tx(lang, 'How fast each channel reacts to big stories', 'बड़ी खबरों पर कौन कितनी जल्दी')}
          sub={tx(lang, `${tm.n_stories} big stories covered by 3+ channels (found from titles). Median hours from the first channel’s video to each channel’s first video, and the share of stories it covered within 3 hours.`,
            `3+ चैनलों की ${tm.n_stories} बड़ी खबरें (शीर्षक से)। पहले चैनल के वीडियो से हर चैनल के पहले वीडियो तक के घंटे (मध्यिका), और 3 घंटे में कवर की गई खबरों का हिस्सा।`)}
          csv={['speed on big stories', [{ k: 'ch', label: 'Channel', num: false }, { k: 'stories', label: 'Stories covered' }, { k: 'lag', label: 'Median hours after the first' }, { k: 'w3', label: 'Within 3 hours %' }], tm.speed]}>
          <table className="ct">
            <thead><tr><th>#</th><th>{tx(lang, 'Channel', 'चैनल')}</th><th className="n">{tx(lang, 'Hours after the first', 'पहले के बाद घंटे')}</th><th className="n">{tx(lang, 'Within 3 h', '3 घंटे में')}</th><th className="n">{tx(lang, 'Stories', 'खबरें')}</th></tr></thead>
            <tbody>{tm.speed.map((x, i) => (
              <tr key={x.ch} className={x.ch === P ? 'ours' : ''}><td>{i + 1}</td><td className="ct-n"><b>{x.ch}</b></td>
                <td className="n"><span className="in-bar"><i style={{ width: `${x.lag / maxLag * 100}%`, background: '#C08A2E' }} /></span>{x.lag} h</td>
                <td className="n">{x.w3}%</td><td className="n">{x.stories}</td></tr>))}</tbody>
          </table>
        </Panel>
        <Panel title={tx(lang, 'Does being first pay?', 'क्या पहले होने का फ़ायदा है?')}
          sub={tx(lang, 'Lift of story videos by how long after the story broke they were posted. All channels in blue, Aaj Tak in red. Videos in brackets.', 'खबर आने के कितनी देर बाद पोस्ट हुए, उसके हिसाब से खबर वाले वीडियो की लिफ़्ट। सभी चैनल नीले, आज तक लाल। कोष्ठक में वीडियो।')}>
          <Key items={[['#3E6FA8', tx(lang, 'All channels', 'सभी चैनल')], ['#CB0F22', P]]} />
          <div className="lb">{lagRows.map(r => (
            <div key={r.k} className="lb2">
              <span className="lb-n">{BL[r.k]}</span>
              <div>
                <div className="lb-row2" title={tx(lang, 'All channels', 'सभी चैनल')}><span className="lb-t"><i style={{ width: `${(r.all || 0) / maxL * 100}%`, background: '#3E6FA8' }} /><em style={{ left: `${1 / maxL * 100}%` }} /></span><span className="lb-v">{LIFT(r.all)}</span><span className="lb-c">({num(r.alln)})</span></div>
                <div className="lb-row2" title={P}><span className="lb-t"><i style={{ width: `${(r.ours || 0) / maxL * 100}%`, background: '#CB0F22' }} /><em style={{ left: `${1 / maxL * 100}%` }} /></span><span className="lb-v">{LIFT(r.ours)}</span><span className="lb-c">({num(r.oursn)})</span></div>
              </div>
            </div>))}</div>
          <div className="sx-sub" style={{ marginTop: 8 }}>{tx(lang, 'Story videos all score above 1.00 because big stories draw more views; compare the buckets with each other.', 'बड़ी खबरें ज़्यादा व्यूज़ लाती हैं, इसलिए सभी 1.00 से ऊपर; समय-खंडों की आपस में तुलना करें।')}</div>
        </Panel>
      </div>
      <Panel title={tx(lang, 'Festivals and scheduled events: before, on the day, after', 'त्योहार और तय कार्यक्रम: पहले, उस दिन, बाद में')}
        sub={tx(lang, 'Videos whose title names the event. "The day" is the day with the most such videos. Lift for all channels, and for Aaj Tak in brackets with its number of videos.', 'जिन वीडियो के शीर्षक में कार्यक्रम का नाम है। "उस दिन" = सबसे ज़्यादा ऐसे वीडियो वाला दिन। सभी चैनलों की लिफ़्ट, और कोष्ठक में आज तक की लिफ़्ट व वीडियो।')}>
        <div className="table-wrap" style={{ maxHeight: 'none' }}>
          <table className="ct">
            <thead><tr><th>{tx(lang, 'Event', 'कार्यक्रम')}</th><th>{tx(lang, 'The day', 'उस दिन')}</th>{PH.map(([k, l]) => <th key={k} className="n">{l}</th>)}<th className="n">{tx(lang, 'Videos', 'वीडियो')}</th><th className="n">{tx(lang, 'Aaj Tak videos', 'आज तक वीडियो')}</th></tr></thead>
            <tbody>{m.events.map(ev => (
              <tr key={ev.event}><td className="ct-n"><b>{ev.event}</b></td><td>{dayLabel(ev.day, lang)}</td>
                {PH.map(([k]) => <td key={k} className="n"><b className={liftCls(ev.all[k]?.lift)}>{LIFT(ev.all[k]?.lift)}</b> <small className="muted">({LIFT(ev.ours[k]?.lift)} · {ev.ours[k]?.n || 0})</small></td>)}
                <td className="n">{num(ev.n)}</td><td className="n">{num(ev.channels[P] || 0)}</td></tr>))}</tbody>
          </table>
        </div>
      </Panel>
      <Panel title={tx(lang, 'The big stories', 'बड़ी खबरें')} sub={tx(lang, 'First channel, when (IST), how many channels and videos, and how long after the first we were.', 'पहला चैनल, कब (IST), कितने चैनल और वीडियो, और हम पहले के कितनी देर बाद।')}
        csv={['big stories', [{ k: 'title', label: 'Story', num: false }, { k: 'first', label: 'First channel', num: false }, { k: 't0', label: 'First (IST)', num: false }, { k: 'channels', label: 'Channels' }, { k: 'videos', label: 'Videos' }, { k: 'views', label: 'Views' }, { k: 'our_lag', label: 'Our lag (h)' }], tm.stories]}>
        <div className="table-wrap" style={{ maxHeight: 520 }}>
          <table className="ct">
            <thead><tr><th>{tx(lang, 'Story (biggest video)', 'खबर (सबसे बड़ा वीडियो)')}</th><th>{tx(lang, 'First', 'पहला')}</th><th className="n">{tx(lang, 'Channels', 'चैनल')}</th><th className="n">{tx(lang, 'Videos', 'वीडियो')}</th><th className="n">{tx(lang, 'Our lag', 'हमारी देरी')}</th></tr></thead>
            <tbody>{tm.stories.map(x => (
              <tr key={x.url}><td className="in-st"><a href={x.url} target="_blank" rel="noopener noreferrer">{x.title}</a></td><td>{x.first}<div className="muted small">{x.t0.replace('T', ' ')}</div></td>
                <td className="n">{x.channels}</td><td className="n">{num(x.videos)}</td>
                <td className={'n ' + (x.our_lag === null ? 'down' : x.our_lag <= 3 ? 'up' : '')}>{x.our_lag === null ? tx(lang, 'missed', 'छूटी') : `${x.our_lag} h`}</td></tr>))}</tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}

/* ---------------- strategy ---------------- */
function Strategy({ m }) {
  const { lang } = useLang();
  const drill = useDrill();
  const P = m.channel, st = m.strategy, L = x => x[lang === 'hi' ? 1 : 0];
  const open = it => drill({ channel: P, ...TFILT[it.type], ...(it.k ? { topic: it.k } : {}), title: `${P} · ${L(it.t)}` });
  const Q = [['S', tx(lang, 'Strengths', 'ताकत'), '#0F7B3F'], ['W', tx(lang, 'Weaknesses', 'कमज़ोरियाँ'), '#C2410C'], ['O', tx(lang, 'Opportunities', 'अवसर'), '#3E6FA8'], ['T', tx(lang, 'Threats', 'ख़तरे'), '#CB0F22']];
  return (
    <>
      <Panel title={tx(lang, `${P}: each video type at a glance`, `${P}: हर वीडियो प्रकार एक नज़र में`)}
        sub={tx(lang, 'Where we stand against the leader of each type, and what to do. Click a card for our videos in that type.', 'हर प्रकार के अगुआ के मुकाबले हम कहाँ, और क्या करें। उस प्रकार के हमारे वीडियो के लिए कार्ड पर क्लिक करें।')}>
        <div className="st-glance">{st.glance.map(g => (
          <button key={g.type} className="st-card" style={{ '--tc': TCOL[g.type] }} onClick={() => drill({ channel: P, ...TFILT[g.type], title: `${P} · ${tname(m, g.type, lang)}` })}>
            <span className="st-type">{tname(m, g.type, lang)}</span>
            <div className="st-nums"><div><b>{g.us.m1}</b><span>{tx(lang, 'our 1M+ videos', 'हमारे 10 लाख+')}</span></div><div><b>{g.leader.m1}</b><span>{g.lead}</span></div>
              <div><b>{(g.us.p100k || 0).toFixed(1)}%</b><span>{tx(lang, 'ours above 100K', 'हमारे 1 लाख+')}</span></div></div>
            <p className="st-now">{L(g.now)}</p><p className="st-do"><b>{tx(lang, 'Do:', 'करें:')}</b> {L(g.do)}</p>
          </button>))}</div>
      </Panel>
      <Panel title={tx(lang, `${P}: SWOT`, `${P}: SWOT`)} sub={tx(lang, 'Each point comes with its numbers. Click one for the videos behind it.', 'हर बिंदु अपने आँकड़ों के साथ। उसके पीछे के वीडियो के लिए क्लिक करें।')}>
        <div className="swot">{Q.map(([q, label, c]) => (
          <div key={q} className="swot-q" style={{ '--qc': c }}><h3>{label}</h3>
            {st.swot[q].length ? st.swot[q].map((it, i) => <button key={i} className="swot-i" onClick={() => open(it)}><b>{L(it.t)}</b><span>{L(it.e)}</span></button>) : <p className="muted small">–</p>}
          </div>))}</div>
      </Panel>
      <div className="grid g2">
        <Panel title={tx(lang, 'What to stop or move', 'क्या रोकें या कहीं और ले जाएँ')} sub={tx(lang, 'Volume without return: many videos, well below our normal.', 'बिना फ़ायदे की मात्रा: बहुत वीडियो, हमारे सामान्य से काफ़ी नीचे।')}>
          {st.stop.length ? st.stop.map((it, i) => <button key={i} className="swot-i stop" onClick={() => open(it)}><b>{L(it.t)}</b><span>{L(it.e)}</span></button>) : <p className="muted">–</p>}
        </Panel>
        <Panel title={tx(lang, 'Timing rules', 'समय के नियम')}>
          <ul className="takeaways">{st.rules.map((r, i) => <li key={i}>{L(r)}</li>)}</ul>
        </Panel>
      </div>
      <Panel title={tx(lang, 'First steps, in order', 'पहले कदम, क्रम से')}>
        <ol className="st-steps">{st.steps.map((s, i) => <li key={i}>{L(s)}</li>)}</ol>
        <div className="sx-sub">{tx(lang, 'Built from one month of data with rules, not by hand: read it as a starting point for the editorial discussion.', 'एक महीने के डेटा से नियमों के आधार पर बना, हाथ से नहीं: इसे संपादकीय चर्चा की शुरुआत मानें।')}</div>
      </Panel>
    </>
  );
}

/* ---------------- method ---------------- */
function Method() {
  const { lang } = useLang();
  const S = [
    [tx(lang, 'Where the data comes from', 'डेटा कहाँ से'), tx(lang, 'The YouTube content Excel file uploaded on Upload data (for now the Hindi YT Content file): one row per video with channel, title, link, publish time (UTC), length, views, likes, comments and subscribers. Views, likes and comments are lifetime counts on the day the file was made. Every video is also checked once with the official YouTube Data API for its shape (vertical = Short) and how it was published (upload, premiere, live stream).',
      'अपलोड डेटा पर अपलोड की गई YouTube कंटेंट एक्सेल फ़ाइल (अभी Hindi YT Content फ़ाइल): हर वीडियो की एक पंक्ति, चैनल, शीर्षक, लिंक, पब्लिश समय (UTC), लंबाई, व्यूज़, लाइक, कमेंट और सब्सक्राइबर। व्यूज़, लाइक और कमेंट फ़ाइल बनने तक के हैं। हर वीडियो को आधिकारिक YouTube Data API से एक बार जाँचा जाता है: आकार (वर्टिकल = शॉर्ट) और पब्लिश का तरीका।')],
    [tx(lang, 'How it is cleaned', 'कैसे साफ़ किया जाता है'), tx(lang, 'Each video is stored once, by its link (a newer file updates it). Times are moved to India time (IST). Channel names drop the country tag. Rows without a link or a date are skipped. Sheets without the needed columns are skipped and listed.',
      'हर वीडियो लिंक के हिसाब से एक बार रखा जाता है (नई फ़ाइल उसे अपडेट करती है)। समय भारतीय समय (IST) में। चैनल के नाम से देश का टैग हटता है। बिना लिंक या तारीख़ वाली पंक्तियाँ छोड़ी जाती हैं।')],
    [tx(lang, 'Video types', 'वीडियो के प्रकार'), tx(lang, 'Shorts: vertical videos. Regular video: horizontal uploads. Premiere: a recorded video first played at a scheduled time (found from the countdown gap; a close estimate). Live: live streams, kept as a video or not. Videos not checked with YouTube use the length rule.',
      'शॉर्ट्स: वर्टिकल वीडियो। सामान्य वीडियो: हॉरिज़ॉन्टल अपलोड। प्रीमियर: तय समय पर पहली बार चलाया गया रिकॉर्डेड वीडियो (काउंटडाउन से; नज़दीकी अनुमान)। लाइव: लाइव स्ट्रीम।')],
    [tx(lang, 'Measures', 'पैमाने'), tx(lang, 'Typical views: the median video (half get more, half less). Lift: a video’s views ÷ the typical views of the same channel in the same type; 1.00 is normal. Share above 100K: videos above 100,000 views ÷ all videos. Concentration: share of views from the top 1% / 10% of videos. Speed: hours from the first channel’s video on a story to a channel’s first video.',
      'आम व्यूज़: बीच वाला वीडियो। लिफ़्ट: वीडियो के व्यूज़ ÷ उसी चैनल के उसी प्रकार के आम व्यूज़; 1.00 सामान्य। 1 लाख+ हिस्सा: 1 लाख से ज़्यादा वाले वीडियो ÷ सभी वीडियो। केंद्रण: टॉप 1% / 10% वीडियो से व्यूज़ का हिस्सा। रफ़्तार: किसी खबर पर पहले चैनल से किसी चैनल के पहले वीडियो तक के घंटे।')],
    [tx(lang, 'Topics, programme types, places and stories', 'विषय, कार्यक्रम, जगह और खबरें'), tx(lang, 'All read from titles with rules in Hindi and English (no outside AI): topics by scoring keywords; programme types (debate, explainer, interview, bulletin, astrology …) by keywords; places from state and city names; stories by two shared distinctive words within 3 days. Each is a close estimate.',
      'सब शीर्षक से हिंदी और अंग्रेज़ी नियमों से (कोई बाहरी AI नहीं): विषय शब्दों के स्कोर से; कार्यक्रम के प्रकार शब्दों से; जगह राज्य और शहर के नामों से; खबरें 3 दिन में दो साझा ख़ास शब्दों से। हर एक नज़दीकी अनुमान है।')],
    [tx(lang, 'Read with care', 'ध्यान से पढ़ें'), tx(lang, 'Views are lifetime counts at the time of the file, so videos from the end of the period have had less time. There are no daily snapshots, so "views gained in the month", views after 3 days and how fast views arrive cannot be measured yet. One month, one set of channels (11 Hindi news channels). Very large Shorts can be paid promotion; the data cannot show it. Patterns show what went with better results, not what caused them.',
      'व्यूज़ फ़ाइल बनने तक के हैं, इसलिए अवधि के आख़िरी वीडियो को कम समय मिला। रोज़ के स्नैपशॉट नहीं, इसलिए "महीने में मिले व्यूज़", 3 दिन बाद के व्यूज़ और व्यूज़ की रफ़्तार अभी नहीं माप सकते। एक महीना, 11 हिंदी न्यूज़ चैनल। बहुत बड़े शॉर्ट्स पेड प्रमोशन हो सकते हैं। पैटर्न बताते हैं कि बेहतर नतीजों के साथ क्या था, कारण नहीं।')],
  ];
  return <div className="sx-panel method">{S.map(([h, p]) => <div key={h} className="me-s"><h3>{h}</h3><p>{p}</p></div>)}</div>;
}
