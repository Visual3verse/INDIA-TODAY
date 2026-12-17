import React, { useMemo, useRef, useState } from 'react';
import { useLang } from '../i18n.jsx';
import { tx } from '../components/Bits.jsx';
import { median } from '../analytics.js';
import { savePng } from '../components/Charts.jsx';
import { FMT, FMTS, dayLabel, num } from './YouTube.jsx';
import { useDrill } from './YtDrill.jsx';
import { TableBtn, downloadCsv, STable } from './YtTable.jsx';

/* Local news: videos about a state, city or district (from the title), by state and channel.
   Each number is one channel's own videos. */

const GEO = [['local', 'Local', 'स्थानीय', '#C2410C'], ['national', 'National', 'राष्ट्रीय', '#3E6FA8'], ['world', 'International', 'अंतरराष्ट्रीय', '#2F9A7E']];
const blank = () => ({ n: 0, v: 0, l: 0, c: 0 });
const add = (o, n, v, l, c) => { o.n += n; o.v += v; o.l += l; o.c += c; };
const MS = [
  ['n', 'Posts', 'पोस्ट', o => o.n || null, v => (v ?? 0).toLocaleString('en-US')],
  ['v', 'Views', 'व्यूज़', o => (o.n ? o.v : null), v => num(v)],
  ['l', 'Likes', 'लाइक', o => (o.n ? o.l : null), v => num(v)],
  ['c', 'Comments', 'कमेंट', o => (o.n ? o.c : null), v => num(v)],
  ['a', 'Likes + Comments', 'लाइक + कमेंट', o => (o.n ? o.l + o.c : null), v => num(v)],
  ['vpp', 'Views per post', 'प्रति पोस्ट व्यूज़', o => (o.n ? o.v / o.n : null), v => num(v)],
];

export default function LocalTab({ d, Ms }) {
  const { lang } = useLang();
  const drill = useDrill();
  const M0 = Ms.short, P = M0.P, names = M0.names;
  const [fs, setFs] = useState('all');
  const [mk, setMk] = useState('n');
  const [showAll, setShowAll] = useState(false);
  const ref1 = useRef(null), ref2 = useRef(null), ref3 = useRef(null);
  const tn = Object.fromEntries((d.topic_names || []).map(([k, en, hi]) => [k, lang === 'hi' ? hi : en]));
  const fq = fs === 'all' ? undefined : fs;

  const { G, S, TP, states } = useMemo(() => {
    const G = Object.fromEntries(names.map(n => [n, { local: blank(), national: blank(), world: blank() }]));
    const S = {}, TP = {};
    (d.places || []).forEach(([c, geo, place, f, t, n, v, l, cm]) => {
      if (!G[c] || (fs !== 'all' && f !== fs)) return;
      add(G[c][geo] || G[c].national, n, v, l, cm);
      if (geo === 'local' && place) { S[place] = S[place] || {}; add(S[place][c] = S[place][c] || blank(), n, v, l, cm); }
      if (geo === 'local') { TP[t] = TP[t] || {}; add(TP[t][c] = TP[t][c] || blank(), n, v, l, cm); }
    });
    const states = Object.keys(S).sort((a, b) => names.reduce((x, n) => x + (S[b][n]?.n || 0), 0) - names.reduce((x, n) => x + (S[a][n]?.n || 0), 0));
    return { G, S, TP, states };
  }, [d, names, fs]);

  const [, men, mhi, get, show] = MS.find(m => m[0] === mk);
  const mlabel = lang === 'hi' ? mhi : men;
  const all = n => G[n].local.n + G[n].national.n + G[n].world.n;
  const lshare = n => (all(n) ? G[n].local.n / all(n) * 100 : null);
  const order = [P, ...M0.rivals.slice().sort((a, b) => G[b].local.n - G[a].local.n)];
  const shown = showAll ? states : states.slice(0, 15);
  const fname = fs === 'all' ? tx(lang, 'All formats', 'सभी फ़ॉर्मेट') : (lang === 'hi' ? FMT[fs][1] : FMT[fs][0]);

  // where we miss: states with real local coverage by others, ours well below the typical competitor
  const miss = states.map(st => {
    const ours = S[st][P]?.n || 0, typ = median(M0.rivals.map(n => S[st][n]?.n || 0)) || 0;
    const lead = names.reduce((b, n) => ((S[st][n]?.n || 0) > (S[st][b]?.n || 0) ? n : b), names[0]);
    return { st, ours, typ, lead, leadN: S[st][lead]?.n || 0 };
  }).filter(x => x.typ >= 10 && x.ours < x.typ * 0.7).sort((a, b) => (b.typ - b.ours) - (a.typ - a.ours)).slice(0, 8);
  const strong = states.map(st => ({ st, ours: S[st][P]?.n || 0, typ: median(M0.rivals.map(n => S[st][n]?.n || 0)) || 0 }))
    .filter(x => x.ours >= 20 && x.ours >= x.typ * 1.3).sort((a, b) => b.ours - a.ours).slice(0, 6);

  const topicKeys = Object.keys(TP).sort((a, b) => (TP[b][P]?.n || 0) - (TP[a][P]?.n || 0));
  const stCols = [{ k: 'state', label: tx(lang, 'State', 'राज्य'), num: false }, ...order.map(n => ({ k: n, label: n }))];
  const stRows = shown.map(st => Object.fromEntries([['state', st], ...order.map(n => [n, get(S[st][n] || blank())])]));

  return (
    <>
      <div className="fp-head" style={{ '--fc': '#C2410C' }}>
        <div><div className="fp-kick">YouTube · {dayLabel(M0.start, lang)} – {dayLabel(M0.end, lang)}</div><h2>{tx(lang, 'Local news', 'स्थानीय खबरें')}</h2>
          <div className="fp-def">{tx(lang, 'Videos about a state, city, district or village (read from the title). National stories that only name a place, like Parliament in Delhi, stay National.',
            'किसी राज्य, शहर, ज़िले या गांव की खबरें (शीर्षक से)। सिर्फ़ जगह का नाम लेने वाली राष्ट्रीय खबरें, जैसे दिल्ली में संसद, राष्ट्रीय ही रहती हैं।')}</div></div>
        <div className="fp-subs">{[['all', tx(lang, 'All formats', 'सभी फ़ॉर्मेट')], ...FMTS.map(f => [f, lang === 'hi' ? FMT[f][1] : FMT[f][0]])].map(([k, l]) => <button key={k} aria-pressed={fs === k} onClick={() => setFs(k)}>{l}</button>)}</div>
      </div>
      {d.sorting && <p className="notice small">{tx(lang, 'Videos are being re-sorted with the latest category rules; numbers update in a minute or two.', 'वीडियो नए नियमों से दोबारा छाँटे जा रहे हैं; एक-दो मिनट में आँकड़े अपडेट होंगे।')}</p>}

      <section className="sx-panel" ref={ref1}>
        <header className="sx-h"><h2>{tx(lang, `Local, national, international · ${fname}`, `स्थानीय, राष्ट्रीय, अंतरराष्ट्रीय · ${fname}`)}</h2>
          <div className="row no-export" style={{ gap: 8 }}>
            <TableBtn title={`local national international ${fname}`} highlight={r => r.name === P}
              columns={[{ k: 'name', label: tx(lang, 'Channel', 'चैनल'), num: false }, ...GEO.map(([k, en, hi]) => ({ k, label: lang === 'hi' ? hi : en })), { k: 'share', label: tx(lang, 'Local share %', 'स्थानीय हिस्सा %') }]}
              rows={order.map(n => ({ name: n, local: G[n].local.n, national: G[n].national.n, world: G[n].world.n, share: lshare(n) }))} />
            <button className="png-b" onClick={() => savePng(ref1.current, 'local national international')}>⤓ PNG</button></div></header>
        <div className="lo-rows">
          {order.map(n => (
            <div key={n} className={'lo-row' + (n === P ? ' us' : '')}>
              <span className="lo-n">{n}</span>
              <div className="lo-bar">{GEO.map(([k, en, hi, c]) => G[n][k].n > 0 && (
                <i key={k} style={{ width: `${G[n][k].n / (all(n) || 1) * 100}%`, background: c }} title={`${lang === 'hi' ? hi : en}: ${G[n][k].n}`}
                  onClick={() => drill({ channel: n, fmt: fq, geo: k, title: `${n} · ${lang === 'hi' ? hi : en}` })}>{G[n][k].n / (all(n) || 1) > 0.08 ? G[n][k].n.toLocaleString('en-US') : ''}</i>))}</div>
              <span className="lo-s">{lshare(n) === null ? '–' : `${lshare(n).toFixed(1)}%`} <small>{tx(lang, 'local', 'स्थानीय')}</small></span>
            </div>
          ))}
        </div>
        <div className="chart-legend" style={{ marginTop: 8 }}>{GEO.map(([k, en, hi, c]) => <span key={k}><i style={{ background: c }} />{lang === 'hi' ? hi : en}</span>)}<span className="muted">{tx(lang, 'Click a part to see the videos', 'वीडियो के लिए किसी हिस्से पर क्लिक करें')}</span></div>
      </section>

      <section className="sx-panel">
        <header className="sx-h"><h2>{tx(lang, 'Where we are strong, what we are missing', 'कहाँ हम मज़बूत, क्या छूट रहा है')}</h2></header>
        <div className="grid g2">
          <div><h4 className="lo-h good">{tx(lang, 'We cover more than the typical competitor', 'हम आम प्रतिस्पर्धी से ज़्यादा कवर करते हैं')}</h4>
            <ul className="takeaways">{strong.length ? strong.map(x => <li key={x.st} className="good lo-li" onClick={() => drill({ channel: P, fmt: fq, geo: 'local', place: x.st, title: `${P} · ${x.st}` })}>
              <b>{x.st}</b>: {tx(lang, `${x.ours} local posts vs typical competitor ${Math.round(x.typ)}`, `${x.ours} स्थानीय पोस्ट, आम प्रतिस्पर्धी ${Math.round(x.typ)}`)} ›</li>) : <li className="muted">–</li>}</ul></div>
          <div><h4 className="lo-h bad">{tx(lang, 'Competitors cover, we cover less', 'प्रतिस्पर्धी कवर करते हैं, हम कम')}</h4>
            <ul className="takeaways">{miss.length ? miss.map(x => <li key={x.st} className="bad lo-li" onClick={() => drill({ channel: x.lead, fmt: fq, geo: 'local', place: x.st, title: `${x.lead} · ${x.st}` })}>
              <b>{x.st}</b>: {tx(lang, `ours ${x.ours} · typical competitor ${Math.round(x.typ)} · most: ${x.lead} ${x.leadN}`, `हमारे ${x.ours} · आम प्रतिस्पर्धी ${Math.round(x.typ)} · सबसे ज़्यादा: ${x.lead} ${x.leadN}`)} ›</li>) : <li className="muted">{tx(lang, 'No clear gap', 'कोई साफ़ कमी नहीं')}</li>}</ul></div>
        </div>
      </section>

      <section className="sx-panel" ref={ref2}>
        <header className="sx-h"><h2>{tx(lang, `Local news by state · ${fname} · ${mlabel}`, `राज्य के हिसाब से स्थानीय खबरें · ${fname} · ${mlabel}`)}</h2>
          <div className="row no-export" style={{ gap: 8 }}>
            <button className="png-b" onClick={() => downloadCsv(`local news by state ${fname} ${mlabel}`, stCols, states.map(st => Object.fromEntries([['state', st], ...order.map(n => [n, get(S[st][n] || blank())])])))}>⤓ CSV</button>
            <button className="png-b" onClick={() => savePng(ref2.current, 'local news by state')}>⤓ PNG</button></div></header>
        <div className="sx-switch sx-sort no-export">{MS.map(([k, en, hi]) => <button key={k} aria-pressed={mk === k} onClick={() => setMk(k)}>{lang === 'hi' ? hi : en}</button>)}</div>
        <div className="sx-sub" style={{ margin: '8px 0' }}>{tx(lang, 'States with the most local news first. The highest number in each row is green. Click a number to see the videos.', 'सबसे ज़्यादा स्थानीय खबरों वाले राज्य पहले। हर पंक्ति का सबसे बड़ा आँकड़ा हरा। वीडियो के लिए नंबर पर क्लिक करें।')}</div>
        <div className="table-wrap" style={{ maxHeight: 'none' }}>
          <STable className="ct">
            <thead><tr><th>{tx(lang, 'State', 'राज्य')}</th>{order.map(n => <th key={n} className={'n' + (n === P ? ' us-h' : '')}>{n}</th>)}</tr></thead>
            <tbody>{stRows.map(r => {
              const mx = Math.max(...order.map(n => r[n] ?? -Infinity));
              return (
                <tr key={r.state}><td className="ct-n"><b>{r.state}</b></td>
                  {order.map(n => <td key={n} className={'n pickc' + (n === P ? ' ours-col' : '') + (r[n] !== null && r[n] === mx ? ' top-c' : '')}
                    onClick={() => S[r.state][n]?.n && drill({ channel: n, fmt: fq, geo: 'local', place: r.state, title: `${n} · ${r.state}` })}>{r[n] === null ? '–' : show(r[n])}</td>)}</tr>
              );
            })}</tbody>
          </STable>
        </div>
        {states.length > 15 && <button className="link no-export" style={{ marginTop: 8 }} onClick={() => setShowAll(x => !x)}>{showAll ? tx(lang, 'Show top 15', 'टॉप 15 दिखाएँ') : tx(lang, `Show all ${states.length} states`, `सभी ${states.length} राज्य दिखाएँ`)}</button>}
      </section>

      <section className="sx-panel" ref={ref3}>
        <header className="sx-h"><h2>{tx(lang, `What kind of local stories · ${fname} · posts`, `कैसी स्थानीय खबरें · ${fname} · पोस्ट`)}</h2>
          <div className="row no-export" style={{ gap: 8 }}>
            <TableBtn title={`local stories by category ${fname}`} columns={[{ k: 't', label: tx(lang, 'Category', 'कैटेगरी'), num: false }, ...order.map(n => ({ k: n, label: n }))]}
              rows={topicKeys.map(t => Object.fromEntries([['t', tn[t] || t], ...order.map(n => [n, TP[t][n]?.n || 0])]))} />
            <button className="png-b" onClick={() => savePng(ref3.current, 'local stories by category')}>⤓ PNG</button></div></header>
        <div className="table-wrap" style={{ maxHeight: 'none' }}>
          <STable className="ct">
            <thead><tr><th>{tx(lang, 'Category', 'कैटेगरी')}</th>{order.map(n => <th key={n} className={'n' + (n === P ? ' us-h' : '')}>{n}</th>)}</tr></thead>
            <tbody>{topicKeys.map(t => {
              const mx = Math.max(...order.map(n => TP[t][n]?.n || 0));
              return (
                <tr key={t}><td className="ct-n"><b>{tn[t] || t}</b></td>
                  {order.map(n => { const v = TP[t][n]?.n || 0; return <td key={n} className={'n pickc' + (n === P ? ' ours-col' : '') + (v && v === mx ? ' top-c' : '')}
                    onClick={() => v && drill({ channel: n, fmt: fq, geo: 'local', topic: t, title: `${n} · ${tn[t] || t} · local` })}>{v ? v.toLocaleString('en-US') : '–'}</td>; })}</tr>
              );
            })}</tbody>
          </STable>
        </div>
      </section>
    </>
  );
}
