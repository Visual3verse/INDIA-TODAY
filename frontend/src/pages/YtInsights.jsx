import React, { useEffect, useRef, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Line, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../api.js';
import { useLang } from '../i18n.jsx';
import { tx } from '../components/Bits.jsx';
import { savePng } from '../components/Charts.jsx';
import { dayLabel, num } from './YouTube.jsx';
import { useDrill } from './YtDrill.jsx';
import { TableBtn, downloadCsv, STable } from './YtTable.jsx';

/* Insights: market, content, timing, an Aaj Tak strategy, and the method. Built from /api/yt/market. */

const TCOL = { short: '#8A5FA8', regular: '#3E6FA8', premiere: '#2F9A7E', live: '#C08A2E' };
const TFILT = { short: { fmt: 'short' }, regular: { fmt: 'video', kind: 'upload' }, premiere: { fmt: 'video', kind: 'premiere' }, live: { fmt: 'live' } };
const SUBS = [
  ['summary', 'Summary', 'सारांश', 'The month in one page: the main findings, each card opens its detail.', 'एक पेज में महीना: मुख्य बातें, हर कार्ड अपना ब्योरा खोलता है।'],
  ['market', 'Market', 'बाज़ार', 'Who wins each video type, how concentrated views are, what drove the big days, and the best hours and days.', 'हर वीडियो प्रकार में कौन आगे, व्यूज़ कितने केंद्रित, बड़े दिन किससे बने, और सबसे अच्छे घंटे व दिन।'],
  ['content', 'Content', 'कंटेंट', 'Which topics and programme types beat each channel’s normal (lift), for the market and every channel.', 'कौन से विषय और कार्यक्रम हर चैनल के सामान्य से बेहतर (लिफ़्ट), बाज़ार और हर चैनल के लिए।'],
  ['timing', 'Timing', 'समय', 'How fast each channel posts on breaking stories, whether being first pays, and festivals before, on and after the day.', 'ब्रेकिंग खबरों पर कौन कितनी जल्दी, पहले होने का फ़ायदा, और त्योहार से पहले, उस दिन और बाद में।'],
  ['strategy', 'Aaj Tak strategy', 'आज तक रणनीति', 'Where we stand in each video type, SWOT, what to stop, timing rules and first steps, each with its numbers.', 'हर वीडियो प्रकार में हम कहाँ, SWOT, क्या रोकें, समय के नियम और पहले कदम, आँकड़ों के साथ।'],
  ['method', 'Method', 'तरीका', 'Where the data comes from, how it is cleaned, what each measure means, and what to read with care.', 'डेटा कहाँ से, कैसे साफ़ होता है, हर पैमाने का मतलब, और किन बातों का ध्यान रखें।'],
];
const LIFT = v => (v === null || v === undefined ? '–' : v.toFixed(2));
const liftCls = v => (v === null || v === undefined ? '' : v >= 1.2 ? 'up' : v <= 0.8 ? 'down' : '');

export default function InsightsTab({ range, P, sub0 }) {
  const { lang } = useLang();
  const [sub, setSub] = useState(SUBS.some(x => x[0] === sub0) ? sub0 : 'summary');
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
      {sub === 'method' ? <Method m={m} /> : !m ? <div className="loading">{tx(lang, 'Working it out across every video… (up to a minute the first time)', 'हर वीडियो पर गणना… (पहली बार एक मिनट तक)')}</div>
        : m.empty ? <p className="muted">{tx(lang, 'No videos in this period.', 'इस अवधि में कोई वीडियो नहीं।')}</p>
        : sub === 'summary' ? <Summary m={m} go={setSub} /> : sub === 'market' ? <Market m={m} /> : sub === 'content' ? <Content m={m} /> : sub === 'timing' ? <Timing m={m} /> : <Strategy m={m} />}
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
  const [twView, setTwView] = useState('chart');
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
        right={<div className="sx-switch">{[['chart', tx(lang, 'Chart', 'चार्ट')], ['table', tx(lang, 'Table', 'टेबल')]].map(([k, l]) => <button key={k} aria-pressed={twView === k} onClick={() => setTwView(k)}>{l}</button>)}</div>}
        sub={twView === 'table' ? <ul className="in-how">
          <li>{tx(lang, 'Rows are channels; columns are the 4 kinds of video: Shorts, Regular video (normal uploads), Premiere, Live.', 'पंक्तियाँ चैनल हैं; कॉलम 4 तरह के वीडियो: शॉर्ट्स, सामान्य वीडियो (सामान्य अपलोड), प्रीमियर, लाइव।')}</li>
          <li>{tx(lang, 'Big number = how many of that channel’s videos of that kind crossed 1 million views (the real hits).', 'बड़ा नंबर = उस चैनल के उस तरह के कितने वीडियो 10 लाख व्यूज़ पार गए (असली हिट)।')}</li>
          <li>{tx(lang, 'Small % = share of its videos of that kind that crossed 100,000 views: how often it gets a decent hit, whatever its volume.', 'छोटा % = उसके उस तरह के वीडियो में से कितने प्रतिशत 1 लाख व्यूज़ पार गए: मात्रा जो भी हो, अच्छा हिट कितनी बार।')}</li>
          <li>{tx(lang, 'Grey line = number of videos of that kind, and the typical (middle) video’s views.', 'ग्रे लाइन = उस तरह के वीडियो की संख्या, और आम (बीच वाले) वीडियो के व्यूज़।')}</li>
          <li>{tx(lang, '★ green = the leader of that kind (most 1M+ videos). Different channels lead different kinds; click any cell to see the videos.', '★ हरा = उस तरह में अगुआ (सबसे ज़्यादा 10 लाख+ वीडियो)। अलग-अलग चैनल अलग तरह में आगे; वीडियो देखने के लिए किसी भी सेल पर क्लिक करें।')}</li>
        </ul> : null}>
        {twView === 'table' ? (<>
        <div className="table-wrap" style={{ maxHeight: 'none' }}>
          <STable className="ct in-tw">
            <thead><tr><th>{tx(lang, 'Channel', 'चैनल')}</th>{types.map(t => <th key={t} className="n" style={{ color: TCOL[t] }}>{tname(m, t, lang)}</th>)}</tr></thead>
            <tbody>{order.map(c => (
              <tr key={c} className={c === P ? 'ours' : ''}><td className="ct-n"><b>{c}</b></td>
                {types.map(t => { const r = m.typewins[t].rows[c]; const lead = m.typewins[t].leader === c;
                  return <td key={t} className={'n pickc' + (lead ? ' in-lead' : '')} onClick={() => r && drill({ channel: c, ...TFILT[t], title: `${c} · ${tname(m, t, lang)}` })}>
                    {r ? <><b className="in-big">{lead ? '★ ' : ''}{r.m1}</b><small> · {(r.p100k || 0).toFixed(1)}% {tx(lang, '100K+', '1 लाख+')}</small><div className="in-sub">{num(r.n)} {tx(lang, 'videos', 'वीडियो')} · {tx(lang, 'typical', 'आम')} {num(r.med)}</div></> : '–'}</td>; })}
              </tr>))}</tbody>
          </STable>
        </div>
        </>) : <TypeWins m={m} />}
      </Panel>

      <Panel title={tx(lang, 'How concentrated each channel’s views are', 'हर चैनल के व्यूज़ कितने केंद्रित')}
        sub={tx(lang, 'Share of a channel’s views from its top 1% and top 10% of videos, its bottom half, and its 10 biggest videos. High numbers mean a few hits carry the channel.',
          'चैनल के व्यूज़ में उसके टॉप 1% और टॉप 10% वीडियो, नीचे के आधे, और 10 सबसे बड़े वीडियो का हिस्सा। ज़्यादा = कुछ हिट चैनल चला रहे हैं।')}
        csv={['concentration', [{ k: 'c', label: 'Channel', num: false }, { k: 'top1', label: 'Top 1% share' }, { k: 'top10', label: 'Top 10% share' }, { k: 'bot50', label: 'Bottom 50% share' }, { k: 'top10v', label: 'Top 10 videos share' }, { k: 'n', label: 'Videos' }],
          concRows.map(c => ({ c, ...conc[c] }))]}>
        <div className="table-wrap" style={{ maxHeight: 'none' }}>
          <STable className="ct">
            <thead><tr><th>{tx(lang, 'Channel', 'चैनल')}</th><th className="n">{tx(lang, 'Top 1% of videos', 'टॉप 1% वीडियो')}</th><th className="n">{tx(lang, 'Top 10%', 'टॉप 10%')}</th>
              <th className="n">{tx(lang, 'Bottom half', 'नीचे के आधे')}</th><th className="n">{tx(lang, '10 biggest videos', '10 सबसे बड़े वीडियो')}</th><th className="n">{tx(lang, 'Videos', 'वीडियो')}</th></tr></thead>
            <tbody>
              {concRows.map(c => (
                <tr key={c} className={c === P ? 'ours' : ''}><td className="ct-n"><b>{c}</b></td>
                  {['top1', 'top10', 'bot50', 'top10v'].map(k => <td key={k} className="n"><span className="in-bar"><i style={{ width: `${conc[c][k]}%` }} /></span>{conc[c][k].toFixed(1)}%</td>)}
                  <td className="n">{num(conc[c].n)}</td></tr>))}
            </tbody>
            <tfoot><tr className="in-all"><td className="ct-n"><b>{tx(lang, 'All channels', 'सभी चैनल')}</b></td>{['top1', 'top10', 'bot50', 'top10v'].map(k => <td key={k} className="n">{conc.__all__[k].toFixed(1)}%</td>)}<td className="n">{num(conc.__all__.n)}</td></tr></tfoot>
          </STable>
        </div>
      </Panel>

      <League m={m} />
      <Mix m={m} />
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
          <STable className="ct">
            <thead><tr><th>{tx(lang, 'Day', 'दिन')}</th><th className="n">{tx(lang, 'Uploads per day', 'प्रति दिन अपलोड')}</th><th className="n">{tx(lang, 'Typical views', 'आम व्यूज़')}</th></tr></thead>
            <tbody>{m.weekdays.map(w => { const mx = Math.max(...m.weekdays.map(x => x.med || 0)); const mu = Math.max(...m.weekdays.map(x => x.per_day || 0));
              return <tr key={w.d} className={w.i >= 5 ? 'in-wk' : ''}><td className="ct-n"><b>{w.d}</b></td>
                <td className="n"><span className="in-bar"><i style={{ width: `${w.per_day / mu * 100}%`, background: '#94A3B8' }} /></span>{num(w.per_day)}</td>
                <td className={'n' + (w.med === mx ? ' top-c' : '')}><span className="in-bar"><i style={{ width: `${w.med / mx * 100}%` }} /></span>{num(w.med)}</td></tr>; })}</tbody>
          </STable>
        </Panel>
      </div>
      <BigVideos m={m} />
    </>
  );
}

/* ---------------- content ---------------- */
function LiftBars({ rows: rows0, label, onPick }) {
  const { lang } = useLang();
  const [by, setBy] = useState('hi');
  const rows = [...rows0].sort((a, b) => by === 'hi' ? b.lift - a.lift : by === 'lo' ? a.lift - b.lift : by === 'n' ? b.n - a.n : String(label(a.k)).localeCompare(String(label(b.k))));
  const max = Math.max(2, ...rows.map(r => r.lift || 0));
  return (
    <>
    <div className="sx-switch lb-sort no-export"><span>{tx(lang, 'Sort', 'क्रम')}</span>{[['hi', tx(lang, 'Best first', 'सबसे अच्छे पहले')], ['lo', tx(lang, 'Weakest first', 'सबसे कमज़ोर पहले')], ['n', tx(lang, 'Most videos', 'सबसे ज़्यादा वीडियो')], ['az', 'A–Z']].map(([k, l]) => <button key={k} aria-pressed={by === k} onClick={() => setBy(k)}>{l}</button>)}</div>
    <div className="lb">{rows.map(r => (
      <div key={r.k} className={'lb-r' + (onPick ? ' pick' : '')} onClick={onPick ? () => onPick(r) : undefined}>
        <span className="lb-n">{label(r.k)}</span>
        <span className="lb-t"><i className={liftCls(r.lift)} style={{ width: `${Math.min(100, r.lift / max * 100)}%` }} /><em style={{ left: `${1 / max * 100}%` }} /></span>
        <span className={'lb-v ' + liftCls(r.lift)}>{LIFT(r.lift)}</span><span className="lb-c">({num(r.n)})</span>
      </div>))}</div>
    </>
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
          <STable className="ct in-bw">
            <thead><tr><th>{tx(lang, 'Channel', 'चैनल')}</th>{types.map(x => <th key={x} style={{ color: TCOL[x] }}>{tname(m, x, lang)}</th>)}</tr></thead>
            <tbody>{[P, ...m.channels.filter(c => c !== P)].map(c => (
              <tr key={c} className={c === P ? 'ours' : ''}><td className="ct-n"><b>{c}</b></td>
                {types.map(x => { const rs = (m.topics.channels[c]?.[x] || []).filter(r => !['other', 'viral', 'bulletin'].includes(r.k)); const b = rs[0], w = rs[rs.length - 1];
                  return <td key={x}>{b ? <><div className="up">▲ {topicName(m, b.k, lang)} {LIFT(b.lift)} <small>({b.n})</small></div>{w && w !== b && <div className="down">▼ {topicName(m, w.k, lang)} {LIFT(w.lift)} <small>({w.n})</small></div>}</> : '–'}</td>; })}
              </tr>))}</tbody>
          </STable>
        </div>
      </Panel>
      <Lengths m={m} />
      <Hosts m={m} />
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
      <Pools m={m} />
      <div className="grid g2">
        <Panel title={tx(lang, 'How fast each channel reacts to big stories', 'बड़ी खबरों पर कौन कितनी जल्दी')}
          sub={tx(lang, `${tm.n_stories} big stories covered by 3+ channels (found from titles). Median hours from the first channel’s video to each channel’s first video, and the share of stories it covered within 3 hours.`,
            `3+ चैनलों की ${tm.n_stories} बड़ी खबरें (शीर्षक से)। पहले चैनल के वीडियो से हर चैनल के पहले वीडियो तक के घंटे (मध्यिका), और 3 घंटे में कवर की गई खबरों का हिस्सा।`)}
          csv={['speed on big stories', [{ k: 'ch', label: 'Channel', num: false }, { k: 'stories', label: 'Stories covered' }, { k: 'lag', label: 'Median hours after the first' }, { k: 'w3', label: 'Within 3 hours %' }], tm.speed]}>
          <STable className="ct">
            <thead><tr><th>#</th><th>{tx(lang, 'Channel', 'चैनल')}</th><th className="n">{tx(lang, 'Hours after the first', 'पहले के बाद घंटे')}</th><th className="n">{tx(lang, 'Within 3 h', '3 घंटे में')}</th><th className="n">{tx(lang, 'Stories', 'खबरें')}</th></tr></thead>
            <tbody>{tm.speed.map((x, i) => (
              <tr key={x.ch} className={x.ch === P ? 'ours' : ''}><td>{i + 1}</td><td className="ct-n"><b>{x.ch}</b></td>
                <td className="n"><span className="in-bar"><i style={{ width: `${x.lag / maxLag * 100}%`, background: '#C08A2E' }} /></span>{x.lag} h</td>
                <td className="n">{x.w3}%</td><td className="n">{x.stories}</td></tr>))}</tbody>
          </STable>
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
      <LagByType m={m} BL={BL} />
      <Panel title={tx(lang, 'Festivals and scheduled events: before, on the day, after', 'त्योहार और तय कार्यक्रम: पहले, उस दिन, बाद में')}
        sub={tx(lang, 'Videos whose title names the event. "The day" is the day with the most such videos. Lift for all channels, and for Aaj Tak in brackets with its number of videos.', 'जिन वीडियो के शीर्षक में कार्यक्रम का नाम है। "उस दिन" = सबसे ज़्यादा ऐसे वीडियो वाला दिन। सभी चैनलों की लिफ़्ट, और कोष्ठक में आज तक की लिफ़्ट व वीडियो।')}>
        <div className="table-wrap" style={{ maxHeight: 'none' }}>
          <STable className="ct">
            <thead><tr><th>{tx(lang, 'Event', 'कार्यक्रम')}</th><th>{tx(lang, 'The day', 'उस दिन')}</th>{PH.map(([k, l]) => <th key={k} className="n">{l}</th>)}<th className="n">{tx(lang, 'Videos', 'वीडियो')}</th><th className="n">{tx(lang, 'Aaj Tak videos', 'आज तक वीडियो')}</th></tr></thead>
            <tbody>{m.events.map(ev => (
              <tr key={ev.event}><td className="ct-n"><b>{ev.event}</b></td><td>{dayLabel(ev.day, lang)}</td>
                {PH.map(([k]) => <td key={k} className="n"><b className={liftCls(ev.all[k]?.lift)}>{LIFT(ev.all[k]?.lift)}</b> <small className="muted">({LIFT(ev.ours[k]?.lift)} · {ev.ours[k]?.n || 0})</small></td>)}
                <td className="n">{num(ev.n)}</td><td className="n">{num(ev.channels[P] || 0)}</td></tr>))}</tbody>
          </STable>
        </div>
      </Panel>
      <Panel title={tx(lang, 'The big stories', 'बड़ी खबरें')} sub={tx(lang, 'First channel, when (IST), how many channels and videos, and how long after the first we were.', 'पहला चैनल, कब (IST), कितने चैनल और वीडियो, और हम पहले के कितनी देर बाद।')}
        csv={['big stories', [{ k: 'title', label: 'Story', num: false }, { k: 'first', label: 'First channel', num: false }, { k: 't0', label: 'First (IST)', num: false }, { k: 'channels', label: 'Channels' }, { k: 'videos', label: 'Videos' }, { k: 'views', label: 'Views' }, { k: 'our_lag', label: 'Our lag (h)' }], tm.stories]}>
        <div className="table-wrap" style={{ maxHeight: 520 }}>
          <STable className="ct">
            <thead><tr><th>{tx(lang, 'Story (biggest video)', 'खबर (सबसे बड़ा वीडियो)')}</th><th>{tx(lang, 'First', 'पहला')}</th><th className="n">{tx(lang, 'Channels', 'चैनल')}</th><th className="n">{tx(lang, 'Videos', 'वीडियो')}</th><th className="n">{tx(lang, 'Our lag', 'हमारी देरी')}</th></tr></thead>
            <tbody>{tm.stories.map(x => (
              <tr key={x.url}><td className="in-st"><a href={x.url} target="_blank" rel="noopener noreferrer">{x.title}</a></td><td>{x.first}<div className="muted small">{x.t0.replace('T', ' ')}</div></td>
                <td className="n">{x.channels}</td><td className="n">{num(x.videos)}</td>
                <td className={'n ' + (x.our_lag === null ? 'down' : x.our_lag <= 3 ? 'up' : '')}>{x.our_lag === null ? tx(lang, 'missed', 'छूटी') : `${x.our_lag} h`}</td></tr>))}</tbody>
          </STable>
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
  const [stopBy, setStopBy] = useState('lift');
  const liftOf = it => { const x = L(it.e).match(/(?:at|पर|के) ([\d.]+) (?:of normal|पर)/) || L(it.e).match(/([\d.]+) of normal/) || it.e[0].match(/at ([\d.]+) of normal/); return x ? parseFloat(x[1]) : null; };
  const videosOf = it => { const x = it.e[0].replace(/,/g, '').match(/(\d+) (?:videos|of them)/); return x ? +x[1] : 0; };
  const stops = [...st.stop].sort((a, b) => stopBy === 'lift' ? (liftOf(a) ?? 9) - (liftOf(b) ?? 9) : videosOf(b) - videosOf(a));
  const RULE_H = [tx(lang, 'Best hours', 'सबसे अच्छे घंटे'), tx(lang, 'Weekends', 'सप्ताहांत'), tx(lang, 'Breaking news', 'ब्रेकिंग न्यूज़')];
  const counts = Object.fromEntries(Q.map(([q]) => [q, st.swot[q].length]));
  return (
    <>
      <div className="sc-hero">
        <div className="sc-hk">{tx(lang, `${P} · strategy`, `${P} · रणनीति`)}</div>
        <div className="sc-kpis">{st.glance.map(g => (
          <div key={g.type} style={{ borderLeftColor: TCOL[g.type] }}><b>#{g.rank_m1}<small> / {Object.keys(m.typewins[g.type].rows).length}</small></b>
            <span>{tname(m, g.type, lang)} · {tx(lang, `${g.us.m1} videos above 1M (leader ${g.leader.m1})`, `10 लाख+ वाले ${g.us.m1} वीडियो (अगुआ ${g.leader.m1})`)}</span></div>))}</div>
      </div>

      <Panel title={tx(lang, `${P}: each video type at a glance`, `${P}: हर वीडियो प्रकार एक नज़र में`)}
        sub={tx(lang, 'Our 1M+ videos against the leader’s, our share of videos above 100K, and the one thing to do. Click a card for our videos in that type.', 'हमारे 10 लाख+ वीडियो बनाम अगुआ के, 1 लाख+ वीडियो में हमारा हिस्सा, और करने वाली एक बात। उस प्रकार के हमारे वीडियो के लिए कार्ड पर क्लिक करें।')}>
        <div className="sg4">{st.glance.map(g => {
          const lead = g.lead === P;
          return (
            <button key={g.type} className="sg" style={{ '--tc': TCOL[g.type] }} onClick={() => drill({ channel: P, ...TFILT[g.type], title: `${P} · ${tname(m, g.type, lang)}` })}>
              <div className="sg-h"><b>{tname(m, g.type, lang)}</b><span className={lead ? 'up' : g.rank_m1 <= 3 ? 'mid' : 'down'}>{lead ? tx(lang, 'Leader', 'अगुआ') : `#${g.rank_m1} ${tx(lang, 'on 1M+', '10 लाख+ में')}`}</span></div>
              <div className="sg-kpi"><div className="us"><span>{P}</span><b>{g.us.m1}</b></div><div><span>★ {g.lead}</span><b>{g.leader.m1}</b></div></div>
              <div className="sg-bar" title={tx(lang, 'Our 1M+ videos as a share of the leader’s', 'अगुआ के मुकाबले हमारे 10 लाख+ वीडियो')}><i style={{ width: `${g.leader.m1 ? Math.min(100, g.us.m1 / g.leader.m1 * 100) : 100}%` }} /></div>
              <div className="sg-p"><span>{tx(lang, 'Videos above 100K', '1 लाख+ वीडियो')}</span><b>{(g.us.p100k || 0).toFixed(1)}%</b><em>{tx(lang, `leader ${(g.leader.p100k || 0).toFixed(1)}%`, `अगुआ ${(g.leader.p100k || 0).toFixed(1)}%`)}</em></div>
              <div className="sg-do"><span>{tx(lang, 'Do', 'करें')}</span>{L(g.do)}</div>
            </button>);
        })}</div>
      </Panel>

      <Panel title={tx(lang, 'The measure to manage for each type', 'हर प्रकार के लिए संभालने वाला पैमाना')}
        sub={tx(lang, 'Each type is its own product with its own measure: ours (red), the market (the middle rival, grey) and the best rival (green). Click a card for our videos.', 'हर प्रकार अपना प्रोडक्ट है, अपने पैमाने के साथ: हमारा (लाल), बाज़ार (बीच वाला प्रतिद्वंद्वी, ग्रे) और सबसे अच्छा प्रतिद्वंद्वी (हरा)। हमारे वीडियो के लिए कार्ड पर क्लिक करें।')}>
        <div className="sg4">{(m.measures || []).map(x => {
          const f = v => (v === null || v === undefined ? '–' : x.unit === '%' ? `${v}%` : num(v));
          const mx = Math.max(x.best_v || 0, x.ours || 0, x.market || 0) || 1;
          return (
            <button key={x.type} className="sg ms" style={{ '--tc': TCOL[x.type] }} onClick={() => drill({ channel: P, ...TFILT[x.type], title: `${P} · ${tname(m, x.type, lang)}` })}>
              <div className="sg-h"><b>{tname(m, x.type, lang)}</b><span className={x.ours >= x.market ? 'up' : 'down'}>#{x.rank} / {x.of}</span></div>
              <div className="ms-name">{L(x.name)}</div>
              {[[P, x.ours, '#CB0F22'], [tx(lang, 'Market', 'बाज़ार'), x.market, '#94A3B8'], [x.best, x.best_v, '#0F7B3F']].map(([l, v, c]) => (
                <div key={l} className="sc-bar"><span>{l}</span><i><em style={{ width: `${Math.max(2, (v || 0) / mx * 100)}%`, background: c }} /></i><b>{f(v)}</b></div>))}
            </button>);
        })}</div>
      </Panel>

      <Panel title={tx(lang, `${P}: SWOT`, `${P}: SWOT`)} sub={tx(lang, 'Each point comes with its numbers. Click one for the videos behind it.', 'हर बिंदु अपने आँकड़ों के साथ। उसके पीछे के वीडियो के लिए क्लिक करें।')}>
        <div className="swot sw2">{Q.map(([q, label, c]) => (
          <div key={q} className="swot-q" style={{ '--qc': c }}>
            <h3><span className="sw-l">{q}</span>{label}<em>{counts[q]}</em></h3>
            {st.swot[q].length ? st.swot[q].map((it, i) => <button key={i} className="swot-i" onClick={() => open(it)}><span className="sw-n">{i + 1}</span><div><b>{L(it.t)}</b><span>{L(it.e)}</span></div></button>) : <p className="muted small">–</p>}
          </div>))}</div>
      </Panel>

      <Panel title={tx(lang, 'What to stop or move', 'क्या रोकें या कहीं और ले जाएँ')}
        sub={tx(lang, 'Volume without return: many videos, well below our normal (1.00). The big number is how they ran against normal.', 'बिना फ़ायदे की मात्रा: बहुत वीडियो, हमारे सामान्य (1.00) से काफ़ी नीचे। बड़ा नंबर बताता है सामान्य के मुकाबले कैसे चले।')}
        right={<div className="sx-switch">{[['lift', tx(lang, 'Weakest first', 'सबसे कमज़ोर पहले')], ['videos', tx(lang, 'Most videos first', 'सबसे ज़्यादा वीडियो पहले')]].map(([k, l]) => <button key={k} aria-pressed={stopBy === k} onClick={() => setStopBy(k)}>{l}</button>)}</div>}>
        <div className="stp">{stops.length ? stops.map((it, i) => { const lf = liftOf(it); return (
          <button key={i} className="stp-c" onClick={() => open(it)}>
            <div className="stp-big"><b>{lf !== null ? `${lf.toFixed(2)}×` : '–'}</b><span>{tx(lang, 'of normal', 'सामान्य का')}</span></div>
            <div className="stp-t"><b>{L(it.t)}</b><span>{L(it.e)}</span>{it.do && <em className="st-act">→ {L(it.do)}</em>}</div>
          </button>); }) : <p className="muted">–</p>}</div>
      </Panel>

      <Panel title={tx(lang, 'Timing rules', 'समय के नियम')}>
        <div className="tr3">{st.rules.map((r, i) => <div key={i} className="tr-c"><span>{RULE_H[i] || ''}</span><p>{L(r)}</p></div>)}</div>
      </Panel>

      <Panel title={tx(lang, 'First steps, in order', 'पहले कदम, क्रम से')}>
        <div className="fs">{st.steps.map((s, i) => <div key={i} className="fs-s"><b>{i + 1}</b><p>{L(s)}</p></div>)}</div>
        <div className="sx-sub">{tx(lang, 'Built from one month of data with rules, not by hand: read it as a starting point for the editorial discussion.', 'एक महीने के डेटा से नियमों के आधार पर बना, हाथ से नहीं: इसे संपादकीय चर्चा की शुरुआत मानें।')}</div>
      </Panel>
    </>
  );
}

/* ---------------- method ---------------- */
function Method({ m }) {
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
  return <><div className="sx-panel method">{S.map(([h, p]) => <div key={h} className="me-s"><h3>{h}</h3><p>{p}</p></div>)}</div>{m && !m.empty && m.capture && <Capture m={m} />}</>;
}


/* ---------------- summary: the month as a scorecard ---------------- */
function Summary({ m, go }) {
  const { lang } = useLang();
  const P = m.channel, st = m.strategy, L = x => x[lang === 'hi' ? 1 : 0];
  const types = m.types.map(t => t[0]);
  const ourM1 = types.reduce((a, t) => a + (m.typewins[t].rows[P]?.m1 || 0), 0);
  const pools = m.pools || [], led = pools.filter(x => x.lead === P);
  const sp = m.timing.speed, me = sp.find(x => x.ch === P), meR = me ? sp.indexOf(me) + 1 : null;
  const first = m.timing.all['0-3h']?.lift;
  const big = m.spikes[0];
  const sh = m.lengths?.short?.[0];
  const meas = (m.measures || []).find(x => x.type === 'short');
  const conc = m.concentration.__all__, cu = m.concentration[P];
  const daily = m.daily.map(d => d.total), dmax = Math.max(1, ...daily);
  const hrs = m.hours, hmax = Math.max(1, ...hrs.map(h => h.med || 0));
  const bestH = [...hrs].filter(h => h.n >= 200).sort((a, b) => (b.med || 0) - (a.med || 0)).slice(0, 3).map(h => h.h);
  const wk = m.weekdays, wkend = wk.filter(w => w.i >= 5), wkday = wk.filter(w => w.i < 5);
  const avg = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
  const wkLift = wkend.length && wkday.length ? Math.round((avg(wkend.map(w => w.med || 0)) / (avg(wkday.map(w => w.med || 0)) || 1) - 1) * 100) : null;
  const Card = ({ to, k, big: bigTxt, unit, line, children }) => (
    <button className="sc-card" onClick={() => go(to)}>
      <span className="sc-k">{k}</span>
      <div className="sc-big"><b>{bigTxt}</b>{unit && <span>{unit}</span>}</div>
      <div className="sc-vis">{children}</div>
      <p className="sc-line">{line}</p>
      <span className="sc-go">{tx(lang, 'Open', 'खोलें')} →</span>
    </button>
  );
  const Bar = ({ label, v, max, c, b, txt }) => <div className="sc-bar"><span>{label}</span><i><em style={{ width: `${Math.max(1.5, v / (max || 1) * 100)}%`, background: c }} /></i><b style={b ? { color: c } : null}>{txt}</b></div>;
  return (
    <>
      <div className="sc-hero">
        <div className="sc-hk">{P} · {tx(lang, 'the period at a glance', 'अवधि एक नज़र में')}</div>
        <div className="sc-kpis">
          <div><b>{ourM1}</b><span>{tx(lang, 'our videos above 1M views', 'हमारे 10 लाख+ वाले वीडियो')}</span></div>
          <div><b>{led.length}<small> / {pools.length}</small></b><span>{tx(lang, 'big stories we led', 'बड़ी खबरें जिनमें हम आगे')}</span></div>
          <div><b>{meR ? `#${meR}` : '–'}<small> / {sp.length}</small></b><span>{tx(lang, 'speed on breaking news', 'ब्रेकिंग न्यूज़ पर रफ़्तार')}</span></div>
          <div><b>{meas ? `${meas.ours}%` : '–'}</b><span>{tx(lang, `our Shorts above 100K (market ${meas?.market ?? '–'}%)`, `हमारे 1 लाख+ शॉर्ट्स (बाज़ार ${meas?.market ?? '–'}%)`)}</span></div>
        </div>
      </div>
      <div className="sc-grid">
        <Card to="market" k={tx(lang, 'Who wins each type', 'हर प्रकार में कौन आगे')} big={ourM1} unit={tx(lang, 'our 1M+ videos', 'हमारे 10 लाख+ वीडियो')}
          line={tx(lang, 'Each bar: the leader’s 1M+ videos (colour) against ours (red).', 'हर बार: अगुआ के 10 लाख+ वीडियो (रंग) बनाम हमारे (लाल)।')}>
          {types.map(t => { const ld = m.typewins[t].leader, lv = m.typewins[t].rows[ld]?.m1 || 0, us = m.typewins[t].rows[P]?.m1 || 0; return (
            <div key={t} className="sc-pair"><span style={{ color: TCOL[t] }}>{tname(m, t, lang)}</span>
              <i><em style={{ width: '100%', background: TCOL[t] }} title={`${ld}: ${lv}`} /><em className="us" style={{ width: `${lv ? us / lv * 100 : 0}%` }} title={`${P}: ${us}`} /></i>
              <b>{us}<small> / {lv}</small></b><small className="sc-ld">{ld}</small></div>); })}
        </Card>
        <Card to="timing" k={tx(lang, 'Big stories', 'बड़ी खबरें')} big={`${led.length} / ${pools.length}`} unit={tx(lang, 'led by us', 'में हम आगे')}
          line={pools[0] ? tx(lang, `Biggest: ${pools[0].name} · ${num(pools[0].views)} views · ${pools[0].lead} led`, `सबसे बड़ी: ${pools[0].name} · ${num(pools[0].views)} व्यूज़ · ${pools[0].lead} आगे`) : ''}>
          <div className="sc-dots">{pools.map((x, i) => { const r = x.lead === P ? 'led' : !x.ours_n ? 'miss' : x.ours_rank <= 3 ? 'top' : 'low'; return <i key={i} className={r} title={`${x.name}: ${x.lead === P ? 'led' : x.ours_n ? '#' + x.ours_rank : 'missed'}`}>{x.ours_rank || '–'}</i>; })}</div>
          <div className="sc-legend"><span><i className="led" />{tx(lang, 'led', 'आगे')}</span><span><i className="top" />#2–3</span><span><i className="low" />#4+</span><span><i className="miss" />{tx(lang, 'missed', 'छूटी')}</span></div>
        </Card>
        <Card to="timing" k={tx(lang, 'Speed on breaking news', 'ब्रेकिंग न्यूज़ पर रफ़्तार')} big={me ? `${me.lag} h` : '–'} unit={tx(lang, 'after the first channel', 'पहले चैनल के बाद')}
          line={me ? tx(lang, `#${meR} of ${sp.length}; within 3 h on ${me.w3}% of stories${first ? `; first-3-hour videos run at ${first}× normal` : ''}`, `${sp.length} में #${meR}; ${me.w3}% खबरों पर 3 घंटे में${first ? `; पहले 3 घंटे के वीडियो सामान्य के ${first}×` : ''}`) : ''}>
          <div className="sc-rank">{sp.map((x, i) => <i key={x.ch} className={x.ch === P ? 'us' : ''} title={`${i + 1}. ${x.ch}: ${x.lag} h`} style={{ height: `${20 + 60 * (1 - x.lag / (sp.at(-1)?.lag || 1))}%` }} />)}</div>
          <div className="sc-axis"><span>{tx(lang, 'fastest', 'सबसे तेज़')}</span><span>{tx(lang, 'slowest', 'सबसे धीमा')}</span></div>
        </Card>
        <Card to="market" k={tx(lang, 'The biggest day', 'सबसे बड़ा दिन')} big={big ? num(big.total) : '–'} unit={big ? dayLabel(big.day, lang) : ''}
          line={big ? tx(lang, `${big.x_typical}× a typical day · driven by ${big.topics.slice(0, 2).map(t => topicName(m, t.k, lang)).join(', ')}`, `आम दिन का ${big.x_typical}× · ${big.topics.slice(0, 2).map(t => topicName(m, t.k, lang)).join(', ')} से`) : ''}>
          <div className="sc-spark">{m.daily.map(d => <i key={d.day} className={big && d.day === big.day ? 'pk' : ''} style={{ height: `${d.total / dmax * 100}%` }} title={`${d.day}: ${num(d.total)}`} />)}</div>
        </Card>
        <Card to="market" k={tx(lang, 'Hits do the work', 'हिट ही काम करते हैं')} big={`${conc.top1.toFixed(0)}%`} unit={tx(lang, 'of views from the top 1% of videos', 'व्यूज़ टॉप 1% वीडियो से')}
          line={tx(lang, `Bottom half of videos: ${conc.bot50.toFixed(0)}% of views. ${P}: top 1% = ${cu ? cu.top1.toFixed(0) : '–'}%.`, `नीचे के आधे वीडियो: व्यूज़ का ${conc.bot50.toFixed(0)}%। ${P}: टॉप 1% = ${cu ? cu.top1.toFixed(0) : '–'}%।`)}>
          <div className="sc-stack"><i style={{ width: `${conc.top1}%`, background: '#111' }}>{tx(lang, 'top 1%', 'टॉप 1%')}</i><i style={{ width: `${conc.top10 - conc.top1}%`, background: '#64748B' }}>{tx(lang, 'next 9%', 'अगले 9%')}</i><i style={{ width: `${100 - conc.top10}%`, background: '#CBD5E1', color: '#111' }}>{tx(lang, 'other 90%', 'बाकी 90%')}</i></div>
        </Card>
        <Card to="content" k={tx(lang, 'Short Shorts win', 'छोटे शॉर्ट्स जीतते हैं')} big={sh ? `${sh.share_v}%` : '–'} unit={tx(lang, 'of Shorts views from Shorts ≤15 s', 'शॉर्ट्स व्यूज़ ≤15 सेकंड वालों से')}
          line={sh ? tx(lang, `They are ${sh.share_n}% of Shorts; typical ${num(sh.med)} views.`, `ये शॉर्ट्स का ${sh.share_n}% हैं; आम ${num(sh.med)} व्यूज़।`) : ''}>
          {sh && <><Bar label={tx(lang, 'Uploads', 'अपलोड')} v={sh.share_n} max={100} c="#CBD5E1" txt={`${sh.share_n}%`} /><Bar label={tx(lang, 'Views', 'व्यूज़')} v={sh.share_v} max={100} c={TCOL.short} b txt={`${sh.share_v}%`} /></>}
        </Card>
        <Card to="strategy" k={tx(lang, 'The measure to watch', 'देखने वाला पैमाना')} big={meas ? `${meas.ours}%` : '–'} unit={tx(lang, 'of our Shorts cross 100K', 'हमारे शॉर्ट्स 1 लाख पार')}
          line={meas ? tx(lang, `#${meas.rank} of ${meas.of} channels.`, `${meas.of} चैनलों में #${meas.rank}।`) : ''}>
          {meas && <><Bar label={P} v={meas.ours} max={meas.best_v} c="#CB0F22" b txt={`${meas.ours}%`} /><Bar label={tx(lang, 'Market', 'बाज़ार')} v={meas.market} max={meas.best_v} c="#94A3B8" txt={`${meas.market}%`} /><Bar label={meas.best} v={meas.best_v} max={meas.best_v} c="#0F7B3F" txt={`${meas.best_v}%`} /></>}
        </Card>
        <Card to="market" k={tx(lang, 'When to post', 'कब पोस्ट करें')} big={bestH.map(h => `${h}:00`).join(' · ')} unit={tx(lang, 'best hours (IST)', 'सबसे अच्छे घंटे (IST)')}
          line={wkLift !== null ? tx(lang, `Weekends: the typical video gets ${wkLift >= 0 ? wkLift + '% more' : -wkLift + '% fewer'} views.`, `सप्ताहांत: आम वीडियो को ${Math.abs(wkLift)}% ${wkLift >= 0 ? 'ज़्यादा' : 'कम'} व्यूज़।`) : ''}>
          <div className="sc-spark hrs">{hrs.map(h => <i key={h.h} className={bestH.includes(h.h) ? 'pk' : ''} style={{ height: `${(h.med || 0) / hmax * 100}%` }} title={`${h.h}:00 · ${num(h.med)}`} />)}</div>
          <div className="sc-axis"><span>0:00</span><span>12:00</span><span>23:00</span></div>
        </Card>
      </div>
      <Panel title={tx(lang, `What ${P} should do in each type`, `हर प्रकार में ${P} को क्या करना चाहिए`)}>
        <div className="sm-do">{st.glance.map(g => <div key={g.type} style={{ '--tc': TCOL[g.type] }}><span className="st-type">{tname(m, g.type, lang)}</span><p>{L(g.do)}</p></div>)}</div>
        <button className="sx-link" onClick={() => go('strategy')}>{tx(lang, 'Full strategy, SWOT and first steps →', 'पूरी रणनीति, SWOT और पहले कदम →')}</button>
      </Panel>
    </>
  );
}

/* ---------------- market additions ---------------- */
function League({ m }) {
  const { lang } = useLang();
  const drill = useDrill();
  const P = m.channel;
  const [k, setK] = useState('views');
  const C = [['n', tx(lang, 'Videos', 'वीडियो'), num], ['views', tx(lang, 'Views', 'व्यूज़'), num], ['med', tx(lang, 'Typical views', 'आम व्यूज़'), num],
    ['vpu', tx(lang, 'Views per video', 'प्रति वीडियो व्यूज़'), num], ['m1', tx(lang, '1M+ videos', '10 लाख+ वीडियो'), v => v], ['p100k', tx(lang, '100K+ share', '1 लाख+ हिस्सा'), v => `${v}%`],
    ['top10v', tx(lang, 'From top 10 videos', 'टॉप 10 वीडियो से'), v => `${v}%`], ['lpk', tx(lang, 'Likes / 1,000 views', 'लाइक / 1,000 व्यूज़'), v => v], ['cpk', tx(lang, 'Comments / 1,000 views', 'कमेंट / 1,000 व्यूज़'), v => v],
    ['subs', tx(lang, 'Subscribers', 'सब्सक्राइबर'), num]];
  const rows = [...m.league].sort((a, b) => (b[k] ?? -1) - (a[k] ?? -1));
  const best = Object.fromEntries(C.map(([c]) => [c, Math.max(...m.league.map(r => r[c] ?? -1))]));
  return (
    <Panel title={tx(lang, 'Channel league: totals and typical performance rank channels differently', 'चैनल लीग: कुल और आम प्रदर्शन चैनलों को अलग क्रम देते हैं')}
      sub={tx(lang, 'Click a column title to sort; greatest in green. Typical views = the middle video. "From top 10 videos" = part of a channel’s views from its ten biggest videos. Click a channel for its videos.',
        'क्रम के लिए कॉलम शीर्षक पर क्लिक करें; सबसे ज़्यादा हरा। आम व्यूज़ = बीच वाला वीडियो। "टॉप 10 वीडियो से" = चैनल के व्यूज़ में उसके दस सबसे बड़े वीडियो का हिस्सा। वीडियो के लिए चैनल पर क्लिक करें।')}
      csv={['channel league', [{ k: 'ch', label: 'Channel', num: false }, ...C.map(([c, l]) => ({ k: c, label: l }))], rows]}>
      <div className="table-wrap" style={{ maxHeight: 'none' }}>
        <table className="ct">
          <thead><tr><th>{tx(lang, 'Channel', 'चैनल')}</th>{C.map(([c, l]) => <th key={c} className={'n sortable' + (k === c ? ' on' : '')} onClick={() => setK(c)}>{l}{k === c ? ' ↓' : ''}</th>)}</tr></thead>
          <tbody>{rows.map(r => (
            <tr key={r.ch} className={r.ch === P ? 'ours' : ''}><td className="ct-n pickc" onClick={() => drill({ channel: r.ch, title: r.ch })}><b>{r.ch}</b></td>
              {C.map(([c, , f]) => <td key={c} className={'n' + (r[c] === best[c] ? ' top-c' : '')}>{r[c] === null || r[c] === undefined ? '–' : f(r[c])}</td>)}</tr>))}</tbody>
        </table>
      </div>
    </Panel>
  );
}

function Mix({ m }) {
  const { lang } = useLang();
  const P = m.channel, types = m.types.map(t => t[0]);
  const [k, setK] = useState('views');
  const chans = [P, ...m.channels.filter(c => c !== P)];
  const tot = c => types.reduce((a, t) => a + m.mix[c][t][k], 0) || 1;
  const [mby, setMby] = useState('ours');
  const chansS = mby === 'ours' ? chans : [...chans].sort((a, b) => m.mix[b][mby][k] / tot(b) - m.mix[a][mby][k] / tot(a));
  return (
    <Panel title={tx(lang, 'Video type mix: where each channel’s videos and views come from', 'वीडियो प्रकार का मेल: हर चैनल के वीडियो और व्यूज़ कहाँ से')}
      right={<div className="sx-switch">{[['views', tx(lang, 'Views', 'व्यूज़')], ['n', tx(lang, 'Videos', 'वीडियो')]].map(([x, l]) => <button key={x} aria-pressed={k === x} onClick={() => setK(x)}>{l}</button>)}</div>}
      csv={['video type mix', [{ k: 'ch', label: 'Channel', num: false }, ...types.map(t => ({ k: t, label: `${tname(m, t, 'en')} %` }))], chans.map(c => ({ ch: c, ...Object.fromEntries(types.map(t => [t, +(m.mix[c][t][k] / tot(c) * 100).toFixed(1)])) }))]}>
      <Key items={types.map(t => [TCOL[t], tname(m, t, lang)])} />
      <div className="sx-switch no-export" style={{ marginBottom: 8 }}><span>{tx(lang, 'Sort by share of', 'किसके हिस्से से क्रम')}</span><button aria-pressed={mby === 'ours'} onClick={() => setMby('ours')}>{tx(lang, 'Default', 'सामान्य')}</button>{types.map(t => <button key={t} aria-pressed={mby === t} onClick={() => setMby(t)}>{tname(m, t, lang)}</button>)}</div>
      <div className="mx">{chansS.map(c => (
        <div key={c} className={'mx-r' + (c === P ? ' ours' : '')}><span className="mx-n">{c}</span>
          <div className="mx-bar">{types.map(t => { const v = m.mix[c][t][k] / tot(c) * 100; return v > 0 && <i key={t} style={{ width: `${v}%`, background: TCOL[t] }} title={`${tname(m, t, lang)}: ${v.toFixed(1)}%`}>{v >= 8 ? `${v.toFixed(0)}%` : ''}</i>; })}</div></div>))}</div>
    </Panel>
  );
}

function BigVideos({ m }) {
  const { lang } = useLang();
  const P = m.channel;
  const List = ({ rows }) => <ol className="bv">{rows.map(v => (
    <li key={v.url}><a href={v.url} target="_blank" rel="noopener noreferrer">{v.title}</a>
      <div className="vp-meta"><b className={v.channel === P ? 'us' : ''}>{v.channel}</b><span style={{ color: TCOL[v.type] }}>{tname(m, v.type, lang)}</span><span>{dayLabel(v.day, lang)}</span><span><b>{num(v.views)}</b> {tx(lang, 'views', 'व्यूज़')}</span></div></li>))}</ol>;
  return (
    <div className="grid g2">
      <Panel title={tx(lang, 'Biggest videos of the period', 'अवधि के सबसे बड़े वीडियो')} sub={tx(lang, 'Very large Shorts can come from paid promotion; this data cannot show it.', 'बहुत बड़े शॉर्ट्स पेड प्रमोशन से हो सकते हैं; यह डेटा नहीं दिखा सकता।')}
        csv={['biggest videos', [{ k: 'channel', label: 'Channel', num: false }, { k: 'title', label: 'Title', num: false }, { k: 'type', label: 'Type', num: false }, { k: 'day', label: 'Day', num: false }, { k: 'views', label: 'Views' }, { k: 'url', label: 'Link', num: false }], m.top_videos]}>
        <List rows={m.top_videos} /></Panel>
      <Panel title={tx(lang, 'Biggest live streams', 'सबसे बड़ी लाइव स्ट्रीम')} sub={tx(lang, 'Live streams started in the period, by views so far.', 'अवधि में शुरू हुई लाइव स्ट्रीम, अब तक के व्यूज़ से।')}
        csv={['biggest live streams', [{ k: 'channel', label: 'Channel', num: false }, { k: 'title', label: 'Title', num: false }, { k: 'day', label: 'Day', num: false }, { k: 'views', label: 'Views' }, { k: 'url', label: 'Link', num: false }], m.top_live]}>
        <List rows={m.top_live} /></Panel>
    </div>
  );
}

/* ---------------- content additions ---------------- */
function Lengths({ m }) {
  const { lang } = useLang();
  const P = m.channel;
  const G = [['short', tx(lang, 'Shorts, by length', 'शॉर्ट्स, लंबाई के हिसाब से'), TCOL.short], ['regular', tx(lang, 'Regular videos, by length', 'सामान्य वीडियो, लंबाई के हिसाब से'), TCOL.regular],
    ['livepre', tx(lang, 'Live and premieres, by length', 'लाइव और प्रीमियर, लंबाई के हिसाब से'), TCOL.live]];
  return (
    <Panel title={tx(lang, 'How long should a video be', 'वीडियो कितना लंबा हो')}
      sub={tx(lang, 'For each length band: share of uploads (grey) against share of views (colour), and the typical views of a video, all channels and ours. Views above uploads means the band earns more than its share.',
        'हर लंबाई के लिए: अपलोड में हिस्सा (ग्रे) बनाम व्यूज़ में हिस्सा (रंग), और वीडियो के आम व्यूज़, सभी चैनल और हमारे। व्यूज़ अपलोड से ज़्यादा = हिस्से से ज़्यादा कमाई।')}>
      <div className="ln3">{G.map(([g, title, c]) => (
        <div key={g}><h3>{title}</h3>
          <STable className="ct ln-t"><thead><tr><th>{tx(lang, 'Length', 'लंबाई')}</th><th>{tx(lang, 'Uploads / views', 'अपलोड / व्यूज़')}</th><th className="n">{tx(lang, 'Typical', 'आम')}</th><th className="n">{P}</th></tr></thead>
            <tbody>{(m.lengths?.[g] || []).map(b => (
              <tr key={b.b}><td>{b.b}</td>
                <td><div className="ln-b"><i style={{ width: `${b.share_n}%` }} /><span>{b.share_n}%</span></div><div className="ln-b v"><i style={{ width: `${b.share_v}%`, background: c }} /><span>{b.share_v}%</span></div></td>
                <td className="n">{num(b.med)}</td><td className="n">{b.ours_med === null ? <span className="muted">–</span> : num(b.ours_med)}</td></tr>))}</tbody></STable>
        </div>))}</div>
    </Panel>
  );
}

function Hosts({ m }) {
  const { lang } = useLang();
  const P = m.channel;
  const rows = Object.entries(m.hosts || {}).map(([ch, h]) => ({ ch, ...h })).sort((a, b) => b.share - a.share);
  return (
    <Panel title={tx(lang, 'Anchor- and show-led Shorts', 'एंकर और शो वाले शॉर्ट्स')}
      sub={tx(lang, 'Shorts whose title names an anchor or a show (a series the audience recognises). Share of the channel’s Shorts, and their lift against the channel’s normal Short.',
        'वे शॉर्ट्स जिनके शीर्षक में एंकर या शो का नाम है (दर्शक पहचानते हैं)। चैनल के शॉर्ट्स में हिस्सा, और चैनल के सामान्य शॉर्ट के मुकाबले लिफ़्ट।')}
      csv={['anchor-led shorts', [{ k: 'ch', label: 'Channel', num: false }, { k: 'host_n', label: 'Anchor/show Shorts' }, { k: 'share', label: 'Share of Shorts %' }, { k: 'lift', label: 'Lift' }, { k: 'views', label: 'Views' }], rows]}>
      <STable className="ct"><thead><tr><th>{tx(lang, 'Channel', 'चैनल')}</th><th className="n">{tx(lang, 'Anchor/show Shorts', 'एंकर/शो शॉर्ट्स')}</th><th className="n">{tx(lang, 'Share of its Shorts', 'शॉर्ट्स में हिस्सा')}</th><th className="n">{tx(lang, 'Lift', 'लिफ़्ट')}</th><th className="n">{tx(lang, 'Views', 'व्यूज़')}</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.ch} className={r.ch === P ? 'ours' : ''}><td className="ct-n"><b>{r.ch}</b></td><td className="n">{num(r.host_n)}</td>
          <td className="n"><span className="in-bar"><i style={{ width: `${r.share}%`, background: TCOL.short }} /></span>{r.share}%</td><td className={'n ' + liftCls(r.lift)}>{r.lift === null ? <span className="muted small">{tx(lang, 'few', 'कम')}</span> : LIFT(r.lift)}</td><td className="n">{num(r.views)}</td></tr>)}</tbody></STable>
    </Panel>
  );
}

/* ---------------- timing additions ---------------- */
function Pools({ m }) {
  const { lang } = useLang();
  const drill = useDrill();
  const P = m.channel, L = x => x[lang === 'hi' ? 1 : 0];
  const pools = m.pools || [];
  const COLS = ['#111', '#3E6FA8', '#C08A2E', '#2F9A7E', '#8A5FA8', '#0EA5E9', '#9333EA', '#65A30D', '#DB2777', '#78716C', '#F59E0B'];
  const colOf = Object.fromEntries([P, ...m.channels.filter(c => c !== P)].map((c, i) => [c, c === P ? '#CB0F22' : COLS[(i - 1) % COLS.length]]));
  const [pby, setPby] = useState('views');
  if (!pools.length) return null;
  const led = pools.filter(x => x.lead === P).length;
  const sortedPools = [...pools].sort((a, b) => pby === 'views' ? b.views - a.views : pby === 'share' ? b.ours_share - a.ours_share
    : pby === 'rank' ? (a.ours_rank ?? 99) - (b.ours_rank ?? 99) : pby === 'videos' ? b.videos - a.videos : b.peak.localeCompare(a.peak));
  return (
    <Panel title={tx(lang, `The big stories of the period: who owned each, and where ${P} stood`, `अवधि की बड़ी खबरें: किसकी रहीं, और ${P} कहाँ था`)}
      sub={tx(lang, `${P} led ${led} of the ${pools.length} biggest stories. A story is a word that 40+ videos from 4+ channels used, mostly within one week (Hindi and English spellings merged). The bar shows each channel’s share of the story’s views; click a story for all its videos.`,
        `${P} ${pools.length} सबसे बड़ी खबरों में से ${led} में आगे। खबर = वह शब्द जो 4+ चैनलों के 40+ वीडियो में, ज़्यादातर एक हफ़्ते में आया (हिंदी और अंग्रेज़ी वर्तनी जोड़ी गई)। बार हर चैनल का खबर के व्यूज़ में हिस्सा दिखाता है; सभी वीडियो के लिए खबर पर क्लिक करें।`)}
      csv={['story pools', [{ k: 'name', label: 'Story words', num: false }, { k: 'title', label: 'Biggest video', num: false }, { k: 'views', label: 'Views' }, { k: 'videos', label: 'Videos' }, { k: 'channels', label: 'Channels' }, { k: 'peak', label: 'Peak day', num: false }, { k: 'lead', label: 'Leader', num: false }, { k: 'lead_share', label: 'Leader share %' }, { k: 'ours_rank', label: 'Our rank' }, { k: 'ours_share', label: 'Our share %' }, { k: 'ours_n', label: 'Our videos' }], pools]}>
      <div className="sx-switch no-export" style={{ marginBottom: 10 }}><span>{tx(lang, 'Sort', 'क्रम')}</span>{[['views', tx(lang, 'Biggest story', 'सबसे बड़ी खबर')], ['share', tx(lang, 'Our share', 'हमारा हिस्सा')], ['rank', tx(lang, 'Our rank', 'हमारी रैंक')], ['videos', tx(lang, 'Most videos', 'सबसे ज़्यादा वीडियो')], ['peak', tx(lang, 'Newest', 'सबसे नई')]].map(([k, l]) => <button key={k} aria-pressed={pby === k} onClick={() => setPby(k)}>{l}</button>)}</div>
      <div className="pl">{sortedPools.map((x, i) => (
        <button key={i} className="pl-r" onClick={() => drill({ ids: x.ids.join(','), title: tx(lang, `Story: ${x.name}`, `खबर: ${x.name}`), extra: `${num(x.videos)} ${tx(lang, 'videos', 'वीडियो')}` })}>
          <div className="pl-h"><span className="pl-i">{i + 1}</span><b className="pl-n">{x.name}</b><span className="pl-v">{num(x.views)} {tx(lang, 'views', 'व्यूज़')} · {num(x.videos)} {tx(lang, 'videos', 'वीडियो')} · {tx(lang, 'peak', 'शिखर')} {dayLabel(x.peak, lang)}</span>
            <span className={'pl-us' + (x.lead === P ? ' up' : !x.ours_n ? ' down' : '')}>{x.lead === P ? tx(lang, `${P} led`, `${P} आगे`) : x.ours_n ? `${P} #${x.ours_rank} · ${x.ours_share}%` : tx(lang, 'missed', 'छूटी')}</span></div>
          <div className="pl-t">{x.title}</div>
          <div className="pl-bar">{x.share.map(c => c.pct >= 0.5 && <i key={c.ch} style={{ width: `${c.pct}%`, background: colOf[c.ch], opacity: c.ch === P ? 1 : 0.75 }} title={`${c.ch}: ${c.pct}% · ${c.n} videos`}>{c.pct >= 9 ? c.ch.split(' ')[0] : ''}</i>)}</div>
          <div className="pl-note">{L(x.note)}</div>
        </button>))}</div>
      <div className="sx-sub">{tx(lang, 'Story pools are counted from title words, so they are approximate.', 'खबरें शीर्षक के शब्दों से गिनी गई हैं, इसलिए अनुमानित हैं।')}</div>
    </Panel>
  );
}

function LagByType({ m, BL }) {
  const { lang } = useLang();
  const P = m.channel, tm = m.timing, types = m.types.map(t => t[0]);
  const cell = c => (!c || !c.n ? <span className="muted">–</span> : <><b className={liftCls(c.lift)}>{LIFT(c.lift)}</b> <small className={c.n < 20 ? 'lt-small' : 'muted'}>({c.n}{c.n < 20 ? tx(lang, ', small', ', कम') : ''})</small></>);
  return (
    <Panel title={tx(lang, 'Lift by time since the story broke, by video type', 'खबर आने के बाद समय के हिसाब से लिफ़्ट, वीडियो प्रकार के अनुसार')}
      sub={tx(lang, 'Lift, with the number of videos in brackets; fewer than 20 videos is marked small. Each type first for all channels, then for us.', 'लिफ़्ट, कोष्ठक में वीडियो; 20 से कम वीडियो "कम" लिखा है। हर प्रकार पहले सभी चैनलों के लिए, फिर हमारे लिए।')}>
      <div className="table-wrap" style={{ maxHeight: 'none' }}>
        <table className="ct"><thead><tr><th>{tx(lang, 'Type', 'प्रकार')}</th>{tm.buckets.map(b => <th key={b} className="n">{BL[b]}</th>)}</tr></thead>
          <tbody>{types.flatMap(t => [
            <tr key={t}><td className="ct-n"><b style={{ color: TCOL[t] }}>{tname(m, t, lang)}</b> <span className="muted small">{tx(lang, 'all channels', 'सभी चैनल')}</span></td>{tm.buckets.map(b => <td key={b} className="n">{cell(tm.by_type?.[t]?.[b])}</td>)}</tr>,
            <tr key={t + 'o'} className="ours"><td className="ct-n">↳ {P}</td>{tm.buckets.map(b => <td key={b} className="n">{cell(tm.by_type_ours?.[t]?.[b])}</td>)}</tr>])}</tbody></table>
      </div>
    </Panel>
  );
}

/* ---------------- strategy additions ---------------- */
function Measures({ m }) {
  const { lang } = useLang();
  const drill = useDrill();
  const P = m.channel, L = x => x[lang === 'hi' ? 1 : 0];
  const f = (x, u) => (x === null || x === undefined ? '–' : u === '%' ? `${x}%` : num(x));
  return (
    <Panel title={tx(lang, 'The measure to manage for each type', 'हर प्रकार के लिए संभालने वाला पैमाना')}
      sub={tx(lang, 'Each video type is its own product with its own measure: ours, the best rival’s and the market’s (the middle rival). Click a row for our videos in that type.', 'हर वीडियो प्रकार अलग प्रोडक्ट है, अपने पैमाने के साथ: हमारा, सबसे अच्छे प्रतिद्वंद्वी का और बाज़ार का (बीच वाला प्रतिद्वंद्वी)। उस प्रकार के हमारे वीडियो के लिए पंक्ति पर क्लिक करें।')}>
      <STable className="ct"><thead><tr><th>{tx(lang, 'Type', 'प्रकार')}</th><th>{tx(lang, 'Measure', 'पैमाना')}</th><th className="n">{P}</th><th className="n">{tx(lang, 'Best rival', 'सबसे अच्छा प्रतिद्वंद्वी')}</th><th className="n">{tx(lang, 'Market', 'बाज़ार')}</th><th className="n">{tx(lang, 'Our place', 'हमारी जगह')}</th></tr></thead>
        <tbody>{(m.measures || []).map(x => (
          <tr key={x.type} className="pickc" onClick={() => drill({ channel: P, ...TFILT[x.type], title: `${P} · ${tname(m, x.type, lang)}` })}>
            <td className="ct-n"><b style={{ color: TCOL[x.type] }}>{tname(m, x.type, lang)}</b></td><td>{L(x.name)}</td>
            <td className={'n ' + (x.ours >= x.market ? 'up' : 'down')}><b>{f(x.ours, x.unit)}</b></td><td className="n">{f(x.best_v, x.unit)} <span className="muted small">{x.best}</span></td>
            <td className="n">{f(x.market, x.unit)}</td><td className="n">{x.rank} / {x.of}</td></tr>))}</tbody></STable>
    </Panel>
  );
}

/* ---------------- method addition: is the data complete? ---------------- */
function Capture({ m }) {
  const { lang } = useLang();
  const cap = m.capture;
  const max = Math.max(1, ...cap.rows.flatMap(r => r.counts));
  return (
    <Panel title={tx(lang, 'Data check: videos captured per channel per day', 'डेटा जाँच: हर चैनल के हर दिन के वीडियो')}
      sub={tx(lang, 'Darker = more videos. A red box is a day with less than half the channel’s usual count: possibly missing data (or a partial last day), so read those days with care.',
        'गहरा = ज़्यादा वीडियो। लाल बॉक्स वह दिन है जिसमें चैनल की सामान्य गिनती के आधे से कम वीडियो हैं: शायद डेटा छूटा (या आख़िरी दिन अधूरा), उन दिनों को ध्यान से पढ़ें।')}>
      <div className="table-wrap" style={{ maxHeight: 'none' }}>
        <STable className="cap"><thead><tr><th>{tx(lang, 'Channel', 'चैनल')}</th>{cap.days.map(d => <th key={d}>{new Date(d + 'T00:00:00Z').getUTCDate()}</th>)}<th className="n">{tx(lang, 'Usual', 'सामान्य')}</th></tr></thead>
          <tbody>{cap.rows.map(r => <tr key={r.ch}><td className="ct-n">{r.ch}</td>{r.counts.map((c, i) => (
            <td key={i} className={r.low.includes(cap.days[i]) ? 'low' : ''} style={{ background: `rgba(62,111,168,${0.08 + 0.8 * c / max})`, color: c / max > 0.55 ? '#fff' : '#111' }} title={`${cap.days[i]}: ${c}`}>{c}</td>))}
            <td className="n">{r.med}</td></tr>)}</tbody></STable>
      </div>
    </Panel>
  );
}

/* ---------------- dashboard block: SWOT at a glance ---------------- */
export function DashSwot({ range, P, open }) {
  const { lang } = useLang();
  const drill = useDrill();
  const [m, setM] = useState(null);
  useEffect(() => { api(`/api/yt/market?start=${range[0]}&end=${range[1]}&channel=${encodeURIComponent(P)}`).then(setM).catch(() => setM({ empty: true })); }, [range, P]);
  const L = x => x[lang === 'hi' ? 1 : 0];
  const Q = [['S', tx(lang, 'Strengths', 'ताकत'), '#0F7B3F'], ['W', tx(lang, 'Weaknesses', 'कमज़ोरियाँ'), '#C2410C'], ['O', tx(lang, 'Opportunities', 'अवसर'), '#3E6FA8'], ['T', tx(lang, 'Threats', 'ख़तरे'), '#CB0F22']];
  return (
    <section className="sx-panel">
      <header className="sx-h"><h2>{tx(lang, `${P} · SWOT at a glance`, `${P} · SWOT एक नज़र में`)}</h2>
        <button className="sx-link" onClick={() => open('insights', 'strategy')}>{tx(lang, 'Full strategy →', 'पूरी रणनीति →')}</button></header>
      <div className="sx-sub" style={{ marginBottom: 10 }}>{tx(lang, 'Worked out from this period’s numbers by rules (no outside AI). Click a point for the videos behind it.', 'इस अवधि के आँकड़ों से नियमों द्वारा (कोई बाहरी AI नहीं)। पीछे के वीडियो के लिए किसी बिंदु पर क्लिक करें।')}</div>
      {!m ? <div className="loading">{tx(lang, 'Working it out… (up to a minute the first time)', 'गणना हो रही है… (पहली बार एक मिनट तक)')}</div> : m.empty ? null : (
        <div className="swot sw-d">{Q.map(([q, label, c]) => (
          <div key={q} className="swot-q" style={{ '--qc': c }}><h3>{label}</h3>
            {m.strategy.swot[q].slice(0, 3).map((it, i) => <button key={i} className="swot-i" onClick={() => drill({ channel: P, ...TFILT[it.type], ...(it.k ? { topic: it.k } : {}), title: `${P} · ${L(it.t)}` })}><b>{L(it.t)}</b><span>{L(it.e)}</span></button>)}
            {!m.strategy.swot[q].length && <p className="muted small">–</p>}
          </div>))}</div>)}
    </section>
  );
}


/* Who wins each video type, as a chart: one card per type, the leader and us in big numbers, then the ranking. */
function TypeWins({ m }) {
  const { lang } = useLang();
  const drill = useDrill();
  const P = m.channel, types = m.types.map(t => t[0]);
  const [k, setK] = useState('views');
  const [top, setTop] = useState(5);
  const MS = [['views', tx(lang, 'Views', 'व्यूज़'), num], ['m1', tx(lang, 'Videos above 1M', '10 लाख+ वीडियो'), v => v],
    ['med', tx(lang, 'Typical views', 'आम व्यूज़'), num], ['p100k', tx(lang, 'Share above 100K', '1 लाख+ हिस्सा'), v => `${(v || 0).toFixed(1)}%`],
    ['n', tx(lang, 'Videos', 'वीडियो'), num]];
  const [, kl, f] = MS.find(x => x[0] === k);
  const open = (c, t) => drill({ channel: c, ...TFILT[t], title: `${c} · ${tname(m, t, lang)}`, ...(k === 'views' ? { metric: 'v' } : k === 'n' ? { metric: 'n' } : {}) });
  return (
    <>
      <div className="tw-ctl no-export">
        <div className="sx-switch">{MS.map(([x, l]) => <button key={x} aria-pressed={k === x} onClick={() => setK(x)}>{l}</button>)}</div>
        <div className="lc-g">{[5, 10, 'all'].map(x => <button key={x} aria-pressed={top === x} onClick={() => setTop(x)}>{x === 'all' ? tx(lang, 'All', 'सभी') : tx(lang, `Top ${x}`, `टॉप ${x}`)}</button>)}</div>
      </div>
      <div className="tw4">{types.map(t => {
        const all = Object.entries(m.typewins[t].rows).map(([c, r]) => ({ c, r, v: r[k] || 0 })).sort((a, b) => b.v - a.v);
        const rank = all.findIndex(x => x.c === P) + 1;
        const shown = top === 'all' ? all : all.slice(0, top);
        const extra = top !== 'all' && rank > top ? [all[rank - 1]] : [];
        const max = Math.max(1e-9, all[0]?.v || 0);
        const lead = all[0], us = all[rank - 1];
        return (
          <div key={t} className="tw" style={{ '--tc': TCOL[t] }}>
            <div className="tw-h">{tname(m, t, lang)}</div>
            <div className="tw-kpi">
              <button onClick={() => lead && open(lead.c, t)}><span>{tx(lang, '#1', '#1')} · {lead?.c}</span><b>{lead ? f(lead.v) : '–'}</b></button>
              <button className="us" onClick={() => us && open(P, t)}><span>{P} · #{rank || '–'} {tx(lang, `of ${all.length}`, `/ ${all.length}`)}</span><b>{us ? f(us.v) : '–'}</b></button>
            </div>
            <div className="tw-list">
              {[...shown, ...(extra.length ? [null, ...extra] : [])].map((x, i) => x === null ? <div key="gap" className="tw-gap">⋯</div> : (
                <button key={x.c} className={'tw-r' + (x.c === P ? ' us' : '')} onClick={() => open(x.c, t)}
                  title={`${x.c}: ${num(x.r.views)} ${tx(lang, 'views', 'व्यूज़')} · ${x.r.m1} × 1M+ · ${(x.r.p100k || 0).toFixed(1)}% 100K+ · ${num(x.r.n)} ${tx(lang, 'videos', 'वीडियो')}`}>
                  <span className="tw-n">{all.indexOf(x) + 1}. {x.c}</span>
                  <b className="tw-v">{f(x.v)}</b>
                  <span className="tw-b"><i style={{ width: `${Math.max(1, x.v / max * 100)}%` }} /></span>
                </button>))}
            </div>
          </div>);
      })}</div>
      <div className="sx-sub" style={{ marginTop: 8 }}>{tx(lang,
        `${kl} in each kind of video, highest first. Top: the #1 channel and ${P}. Red = ${P}, always shown. Click a bar or number for the videos.`,
        `हर तरह के वीडियो में ${kl}, सबसे ज़्यादा पहले। ऊपर: #1 चैनल और ${P}। लाल = ${P}, हमेशा दिखता है। वीडियो के लिए बार या नंबर पर क्लिक करें।`)}</div>
    </>
  );
}
