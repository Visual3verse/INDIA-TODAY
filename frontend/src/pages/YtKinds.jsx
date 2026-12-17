import React, { useMemo, useState } from 'react';
import { useLang } from '../i18n.jsx';
import { tx } from '../components/Bits.jsx';
import { median } from '../analytics.js';
import { savePng } from '../components/Charts.jsx';
import { dayLabel, num } from './YouTube.jsx';
import { useDrill } from './YtDrill.jsx';

/* Live & Long form: every channel's videos split by how they were published, from the YouTube check.
   Each number is one channel's own videos; channels are compared, never added together. */

const B = [
  // key, English, Hindi, colour, filter for the video list
  ['short', 'Shorts', 'शॉर्ट्स', '#8A5FA8', { fmt: 'short' }],
  ['upload', 'Long uploads', 'लंबे अपलोड', '#3E6FA8', { fmt: 'video', kind: 'upload' }],
  ['premiere', 'Premieres', 'प्रीमियर', '#2F9A7E', { fmt: 'video', kind: 'premiere' }],
  ['saved', 'Live → saved as long video', 'लाइव → लंबे वीडियो के रूप में सेव', '#C08A2E', { kind: 'stream' }],
  ['nosave', 'Live, not saved', 'लाइव, सेव नहीं', '#E4A3AA', { kind: 'nosave' }],
  ['now', 'Live now / scheduled', 'अभी लाइव / तय', '#CB0F22', { kind: 'live_now,upcoming' }],
];
const BK = Object.fromEntries(B.map(b => [b[0], b]));
const bucket = (kind, fmt) => {
  if (fmt === 'short') return 'short';
  if (kind === 'premiere') return 'premiere';
  if (kind === 'stream') return 'saved';
  if (kind === 'nosave') return 'nosave';
  if (kind === 'live_now' || kind === 'upcoming') return 'now';
  if (fmt === 'live') return 'saved';                     // not checked yet / gone: the length rule's "live"
  return 'upload';
};
const blank = () => ({ n: 0, v: 0, l: 0, c: 0 });
const add = (o, x) => { o.n += x.n; o.v += x.v; o.l += x.l; o.c += x.c; return o; };
const sum = (...xs) => xs.reduce((a, x) => add(a, x), blank());
const MEAS = [
  ['n', 'Posts', 'पोस्ट', o => o.n, v => (v ?? 0).toLocaleString('en-US')],
  ['v', 'Views', 'व्यूज़', o => o.v, v => num(v)],
  ['l', 'Likes', 'लाइक', o => o.l, v => num(v)],
  ['c', 'Comments', 'कमेंट', o => o.c, v => num(v)],
  ['vpp', 'Views per post', 'प्रति पोस्ट व्यूज़', o => (o.n ? o.v / o.n : null), v => num(v)],
  ['share', 'Share of posts', 'पोस्ट में हिस्सा', null, v => (v === null || v === undefined ? '–' : `${v.toFixed(1)}%`)],
];

export default function KindsTab({ d, Ms }) {
  const { lang } = useLang();
  const drill = useDrill();
  const M0 = Ms.short, P = M0.P;
  const names = M0.names;
  const [mk, setMk] = useState('n');
  const [sortB, setSortB] = useState('saved');
  const ref1 = React.useRef(null), ref2 = React.useRef(null);

  // channel -> bucket -> {n, v, l, c}
  const T = useMemo(() => {
    const t = Object.fromEntries(names.map(n => [n, Object.fromEntries(B.map(b => [b[0], blank()]))]));
    (d.kinds || []).forEach(([c, k, f, n, v, l, cm]) => { if (t[c]) add(t[c][bucket(k, f)], { n, v, l, c: cm }); });
    return t;
  }, [d, names]);
  const unchecked = (d.kinds || []).filter(r => names.includes(r[0]) && r[1] === 'unchecked').reduce((a, r) => a + r[3], 0);
  const groups = n => {
    const x = T[n];
    return {
      all: sum(...B.map(b => x[b[0]])),
      longAll: sum(x.upload, x.premiere, x.saved),
      longNoLive: sum(x.upload, x.premiere),
      liveAll: sum(x.saved, x.nosave, x.now),
      saved: x.saved,
      premiere: x.premiere,
    };
  };
  const G = Object.fromEntries(names.map(n => [n, groups(n)]));
  const us = G[P], allUs = us.all.n || 1;
  const typ = f => median(names.filter(n => n !== P).map(f));
  const pc = (a, b) => (b ? a / b * 100 : null);
  const savedRate = n => pc(G[n].saved.n, G[n].liveAll.n);
  const fmtPc = v => (v === null || v === undefined ? '–' : `${v.toFixed(1)}%`);
  const vpp = o => (o.n ? o.v / o.n : null);

  const answers = [
    ['longAll', tx(lang, 'Long form in total (incl. live recordings)', 'कुल लंबे वीडियो (लाइव रिकॉर्डिंग सहित)'), 'upload,premiere,stream', 'video,live'],
    ['longNoLive', tx(lang, 'Long form without live', 'लाइव के बिना लंबे वीडियो'), 'upload,premiere', 'video'],
    ['liveAll', tx(lang, 'Live streams in total', 'कुल लाइव स्ट्रीम'), 'stream,nosave,live_now,upcoming', ''],
    ['saved', tx(lang, 'Live streams then kept as long videos', 'लाइव जो बाद में लंबे वीडियो बने'), 'stream', ''],
    ['premiere', tx(lang, 'Premieres', 'प्रीमियर'), 'premiere', 'video'],
  ];

  // analysis notes
  const notes = [];
  const sr = savedRate(P), srT = typ(savedRate);
  if (sr !== null) notes.push([sr >= (srT ?? 0) ? 'good' : 'bad', tx(lang, `${fmtPc(sr)} of our live streams stay on the channel as long videos (typical competitor ${fmtPc(srT)}).`,
    `हमारी ${fmtPc(sr)} लाइव स्ट्रीम चैनल पर लंबे वीडियो के रूप में रहती हैं (आम प्रतिस्पर्धी ${fmtPc(srT)})।`)]);
  const liveShare = pc(us.liveAll.n, allUs), liveShareT = typ(n => pc(G[n].liveAll.n, G[n].all.n));
  notes.push(['', tx(lang, `Live is ${fmtPc(liveShare)} of our posts; typical competitor ${fmtPc(liveShareT)}.`, `हमारी पोस्ट में लाइव ${fmtPc(liveShare)}; आम प्रतिस्पर्धी ${fmtPc(liveShareT)}।`)]);
  const prem = pc(us.premiere.n, us.longNoLive.n), premT = typ(n => pc(G[n].premiere.n, G[n].longNoLive.n));
  notes.push(['', tx(lang, `${fmtPc(prem)} of our long uploads are premiered (typical competitor ${fmtPc(premT)}).`, `हमारे लंबे अपलोड में ${fmtPc(prem)} प्रीमियर होते हैं (आम प्रतिस्पर्धी ${fmtPc(premT)})।`)]);
  [['saved', 'saved'], ['upload', 'upload'], ['premiere', 'premiere']].forEach(([k]) => {
    const a = vpp(T[P][k]), t = typ(n => vpp(T[n][k]));
    if (a && t && T[P][k].n >= 20) {
      const better = a >= t;
      notes.push([better ? 'good' : 'bad', tx(lang, `${BK[k][1]}: ${num(a)} views per post vs typical competitor ${num(t)} (${better ? '+' : '−'}${Math.round(Math.abs(a / t - 1) * 100)}%).`,
        `${BK[k][2]}: प्रति पोस्ट ${num(a)} व्यूज़, आम प्रतिस्पर्धी ${num(t)} (${better ? '+' : '−'}${Math.round(Math.abs(a / t - 1) * 100)}%)।`)]);
    }
  });

  const [, , , getM, showM] = MEAS.find(m => m[0] === mk);
  const cellVal = (n, b) => (mk === 'share' ? pc(T[n][b].n, G[n].all.n) : getM(T[n][b]));
  const order = [...names].sort((a, b) => (cellVal(b, sortB) ?? -1) - (cellVal(a, sortB) ?? -1));
  const maxCell = Object.fromEntries(B.map(b => [b[0], Math.max(1e-9, ...names.map(n => cellVal(n, b[0]) ?? 0))]));

  return (
    <>
      <div className="fp-head" style={{ '--fc': '#C08A2E' }}>
        <div><div className="fp-kick">YouTube · {dayLabel(M0.start, lang)} – {dayLabel(M0.end, lang)}</div><h2>{tx(lang, 'Live & Long form', 'लाइव और लंबे वीडियो')}</h2>
          <div className="fp-def">{tx(lang, 'How each video was published, from the YouTube check: upload, premiere or live stream, and whether a live stream was kept as a long video.',
            'YouTube जाँच से हर वीडियो कैसे पब्लिश हुआ: अपलोड, प्रीमियर या लाइव स्ट्रीम, और क्या लाइव स्ट्रीम लंबे वीडियो के रूप में रखी गई।')}</div></div>
      </div>
      {unchecked > 0 && <p className="notice small">{tx(lang, `${unchecked.toLocaleString('en-US')} videos are not checked yet; they are counted by the length rule (Upload data → YouTube check).`,
        `${unchecked.toLocaleString('en-US')} वीडियो की जाँच अभी नहीं हुई; वे लंबाई के नियम से गिने गए हैं (डेटा अपलोड → YouTube जाँच)।`)}</p>}

      <section className="sx-panel" ref={ref1}>
        <header className="sx-h"><h2>{tx(lang, `${P}: how our videos were published`, `${P}: हमारे वीडियो कैसे पब्लिश हुए`)}</h2>
          <button className="png-b no-export" onClick={() => savePng(ref1.current, `${P} live and long form`)}>⤓ PNG</button></header>
        <div className="kd-stack">{B.map(b => T[P][b[0]].n > 0 && (
          <i key={b[0]} style={{ width: `${T[P][b[0]].n / allUs * 100}%`, background: b[3] }} title={`${lang === 'hi' ? b[2] : b[1]}: ${T[P][b[0]].n.toLocaleString('en-US')}`} />))}</div>
        <div className="kd-cards">
          {B.map(b => {
            const o = T[P][b[0]];
            return (
              <button key={b[0]} className="kd-card" style={{ '--kc': b[3] }} disabled={!o.n}
                onClick={() => drill({ channel: P, ...b[4], title: `${P} · ${lang === 'hi' ? b[2] : b[1]}` })}>
                <span className="kd-name"><i />{lang === 'hi' ? b[2] : b[1]}</span>
                <b>{o.n.toLocaleString('en-US')}</b>
                <span className="kd-sub">{fmtPc(pc(o.n, allUs))} {tx(lang, 'of our posts', 'हमारी पोस्ट का')}</span>
                <span className="kd-row">{tx(lang, 'Views', 'व्यूज़')} <b>{num(o.v)}</b> · {tx(lang, 'per post', 'प्रति पोस्ट')} <b>{num(vpp(o))}</b></span>
                <span className="kd-row">{tx(lang, 'Likes', 'लाइक')} <b>{num(o.l)}</b> · {tx(lang, 'Comments', 'कमेंट')} <b>{num(o.c)}</b></span>
                {o.n > 0 && <span className="kd-go">{tx(lang, 'Videos ›', 'वीडियो ›')}</span>}
              </button>
            );
          })}
        </div>
      </section>

      <section className="sx-panel">
        <header className="sx-h"><h2>{tx(lang, 'Your questions, answered', 'आपके सवालों के जवाब')}</h2></header>
        <div className="kd-ans">
          {answers.map(([k, label, kind, fmt]) => {
            const o = us[k];
            return (
              <button key={k} className="kd-a" onClick={() => drill({ channel: P, kind, fmt: fmt && !fmt.includes(',') ? fmt : undefined, title: `${P} · ${label}` })}>
                <span>{label}</span><b>{o.n.toLocaleString('en-US')}</b>
                <em>{fmtPc(pc(o.n, allUs))} {tx(lang, 'of our posts', 'हमारी पोस्ट का')} · {num(o.v)} {tx(lang, 'views', 'व्यूज़')}</em>
                <em>{tx(lang, `typical competitor ${Math.round(typ(n => G[n][k].n) ?? 0).toLocaleString('en-US')}`, `आम प्रतिस्पर्धी ${Math.round(typ(n => G[n][k].n) ?? 0).toLocaleString('en-US')}`)}</em>
              </button>
            );
          })}
        </div>
        <ul className="takeaways" style={{ marginTop: 14 }}>{notes.map(([t, n], i) => <li key={i} className={t}>{n}</li>)}</ul>
      </section>

      <section className="sx-panel" ref={ref2}>
        <header className="sx-h"><h2>{tx(lang, 'Every channel', 'हर चैनल')}</h2>
          <div className="row no-export" style={{ gap: 8 }}>
            <div className="sx-switch">{MEAS.map(([k, en, hi]) => <button key={k} aria-pressed={mk === k} onClick={() => setMk(k)}>{lang === 'hi' ? hi : en}</button>)}</div>
            <button className="png-b" onClick={() => savePng(ref2.current, 'live and long form every channel')}>⤓ PNG</button></div></header>
        <div className="sx-sub" style={{ marginBottom: 8 }}>{tx(lang, 'Click a column title to sort by it; click a number to see those videos. The bar on the left shows each channel’s mix of posts.',
          'किसी कॉलम के शीर्षक पर क्लिक करके उससे क्रम लगाएँ; वीडियो देखने के लिए नंबर पर क्लिक करें। बाईं ओर की पट्टी हर चैनल की पोस्ट का मिश्रण दिखाती है।')}</div>
        <div className="table-wrap" style={{ maxHeight: 'none' }}>
          <table className="kd-t">
            <thead><tr><th>{tx(lang, 'Channel', 'चैनल')}</th><th>{tx(lang, 'Mix of posts', 'पोस्ट का मिश्रण')}</th>
              {B.map(b => <th key={b[0]} className={'n sortable' + (sortB === b[0] ? ' on' : '')} onClick={() => setSortB(b[0])}><i style={{ background: b[3] }} />{lang === 'hi' ? b[2] : b[1]}{sortB === b[0] ? ' ↓' : ''}</th>)}</tr></thead>
            <tbody>{order.map(n => (
              <tr key={n} className={n === P ? 'ours' : ''}>
                <td><b>{n}</b></td>
                <td><div className="kd-mini">{B.map(b => T[n][b[0]].n > 0 && <i key={b[0]} style={{ width: `${T[n][b[0]].n / (G[n].all.n || 1) * 100}%`, background: b[3] }} />)}</div></td>
                {B.map(b => {
                  const v = cellVal(n, b[0]);
                  return (
                    <td key={b[0]} className="n kd-c" onClick={() => T[n][b[0]].n && drill({ channel: n, ...b[4], title: `${n} · ${lang === 'hi' ? b[2] : b[1]}` })}>
                      <span className="kd-bar"><i style={{ width: `${(v ?? 0) / maxCell[b[0]] * 100}%`, background: b[3] }} /></span>{showM(v)}
                    </td>
                  );
                })}
              </tr>
            ))}</tbody>
          </table>
        </div>
        <div className="chart-legend" style={{ marginTop: 10 }}>{B.map(b => <span key={b[0]}><i style={{ background: b[3] }} />{lang === 'hi' ? b[2] : b[1]}</span>)}</div>
      </section>

      <p className="sx-sub">{tx(lang, 'How it is worked out: YouTube reports live details only for videos that were broadcast. A broadcast whose video is as long as the broadcast is a live stream kept as a video; one whose video is under a minute was not kept; one 1–10 minutes longer than its video is a premiere (the countdown) — a stream trimmed by that much would look the same, so premieres are a close estimate. Streams over 12 hours are saved only as their last 12 hours.',
        'कैसे निकाला गया: YouTube लाइव जानकारी सिर्फ़ प्रसारित वीडियो के लिए देता है। जिस प्रसारण का वीडियो उतना ही लंबा है, वह रखी गई लाइव स्ट्रीम है; जिसका वीडियो एक मिनट से कम है, वह रखी नहीं गई; जो अपने वीडियो से 1–10 मिनट लंबा है, वह प्रीमियर है (काउंटडाउन) — इतनी कटी हुई स्ट्रीम भी ऐसी ही दिखेगी, इसलिए प्रीमियर एक नज़दीकी अनुमान है। 12 घंटे से लंबी स्ट्रीम के सिर्फ़ आख़िरी 12 घंटे सेव होते हैं।')}</p>
    </>
  );
}

/** Dashboard block: All posts · Shorts · Long form (no live) · Live, for Aaj Tak (large) and every channel. */
export function DashTypes({ d, Ms, open }) {
  const { lang } = useLang();
  const drill = useDrill();
  const M0 = Ms.short, P = M0.P, names = M0.names;
  const [by, setBy] = useState('posts');
  const ref = React.useRef(null);
  const T = useMemo(() => {
    const t = Object.fromEntries(names.map(n => [n, { posts: 0, short: 0, upload: 0, premiere: 0, saved: 0, nosave: 0, now: 0 }]));
    (d.kinds || []).forEach(([c, k, f, n]) => { if (t[c]) { t[c][bucket(k, f)] += n; t[c].posts += n; } });
    Object.values(t).forEach(o => { o.long = o.upload + o.premiere; o.live = o.saved + o.nosave + o.now; });
    return t;
  }, [d, names]);
  // main groups and what each is made of
  const MAIN = [
    ['posts', tx(lang, 'All posts', 'सभी पोस्ट'), '#111', {}, []],
    ['short', tx(lang, 'Shorts', 'शॉर्ट्स'), '#8A5FA8', { fmt: 'short' }, []],
    ['long', tx(lang, 'Long form (no live)', 'लंबे वीडियो (लाइव के बिना)'), '#3E6FA8', { fmt: 'video' },
      [['upload', tx(lang, 'normal uploads', 'सामान्य अपलोड'), { fmt: 'video', kind: 'upload' }], ['premiere', tx(lang, 'premieres', 'प्रीमियर'), { fmt: 'video', kind: 'premiere' }]]],
    ['live', tx(lang, 'Live', 'लाइव'), '#C08A2E', { kind: 'stream,nosave,live_now,upcoming' },
      [['saved', tx(lang, 'kept as video', 'वीडियो के रूप में रखे'), { kind: 'stream' }], ['nosave', tx(lang, 'not saved', 'सेव नहीं'), { kind: 'nosave' }], ['now', tx(lang, 'live now', 'अभी लाइव'), { kind: 'live_now,upcoming' }]]],
  ];
  const EXPLAIN = {
    posts: tx(lang, 'Every video the channel posted in the period: Shorts + Long form + Live.', 'अवधि में चैनल का हर वीडियो: शॉर्ट्स + लंबे वीडियो + लाइव।'),
    short: tx(lang, 'Vertical videos (taller than wide), checked with YouTube. Usually under a minute.', 'वर्टिकल वीडियो (चौड़ाई से ज़्यादा ऊँचे), YouTube से जाँचे। आमतौर पर एक मिनट से कम।'),
    long: tx(lang, 'Horizontal videos that were not live streams: normal uploads + premieres.', 'हॉरिज़ॉन्टल वीडियो जो लाइव स्ट्रीम नहीं थे: सामान्य अपलोड + प्रीमियर।'),
    upload: tx(lang, 'Recorded and uploaded the usual way; viewers can watch at once.', 'रिकॉर्ड करके सामान्य तरीके से अपलोड; दर्शक तुरंत देख सकते हैं।'),
    premiere: tx(lang, 'A recorded video first played at a set time with a countdown and live chat, then kept as a video.', 'रिकॉर्ड किया वीडियो जो तय समय पर काउंटडाउन और लाइव चैट के साथ पहली बार चला, फिर वीडियो के रूप में रहा।'),
    live: tx(lang, 'Broadcast live on YouTube, whether kept afterwards or not.', 'YouTube पर लाइव प्रसारित, बाद में रखा गया हो या नहीं।'),
    saved: tx(lang, 'A live stream that stays on the channel as a video after it ends (views keep adding up).', 'लाइव स्ट्रीम जो ख़त्म होने के बाद चैनल पर वीडियो के रूप में रहती है (व्यूज़ जुड़ते रहते हैं)।'),
    nosave: tx(lang, 'A live stream where only a short piece (under 60 s) was kept after it ended, so most of it cannot be watched again.', 'लाइव स्ट्रीम जिसका ख़त्म होने के बाद सिर्फ़ छोटा हिस्सा (60 सेकंड से कम) रखा गया, ज़्यादातर दोबारा नहीं देखा जा सकता।'),
    now: tx(lang, 'Still live (e.g. a 24×7 stream) or scheduled to go live when the data was checked.', 'जाँच के समय अभी भी लाइव (जैसे 24×7 स्ट्रीम) या लाइव होने के लिए तय।'),
  };
  const cols = MAIN.flatMap(([k, label, c, f, parts]) => [[k, label, c, f, false], ...parts.map(([pk, pl, pf]) => [pk, pl, c, pf, true])]);
  const rows = [...names].sort((a, b) => (a === P ? -1 : b === P ? 1 : T[b][by] - T[a][by]));
  const us = T[P];
  const pct = (a, b) => `${((a || 0) / (b || 1) * 100).toFixed(1)}%`;
  return (
    <section className="sx-panel" ref={ref}>
      <header className="sx-h"><h2>{tx(lang, `${P} · posts by type`, `${P} · प्रकार के हिसाब से पोस्ट`)}</h2>
        <div className="row no-export" style={{ gap: 8 }}>
          <button className="sx-link" onClick={() => open('kinds')}>{tx(lang, 'Live & Long form analysis →', 'लाइव और लंबे वीडियो विश्लेषण →')}</button>
          <button className="png-b" onClick={() => savePng(ref.current, 'posts by type')}>⤓ PNG</button></div></header>
      <div className="dt4">
        {MAIN.map(([k, label, c, f, parts]) => (
          <div key={k} className="dt4-card" style={{ '--kc': c }}>
            <button className="dt4-main" disabled={!us[k]} onClick={() => drill({ channel: P, ...f, title: `${P} · ${label}` })}>
              <span>{label}</span><b>{(us[k] || 0).toLocaleString('en-US')}</b>
              <em>{k === 'posts' ? tx(lang, 'Shorts + Long form + Live', 'शॉर्ट्स + लंबे वीडियो + लाइव') : tx(lang, `${pct(us[k], us.posts)} of our posts`, `हमारी पोस्ट का ${pct(us[k], us.posts)}`)}</em>
            </button>
            {parts.length > 0 && <div className="dt4-parts">{parts.map(([pk, pl, pf]) => (
              <button key={pk} disabled={!us[pk]} onClick={() => drill({ channel: P, ...pf, title: `${P} · ${label} · ${pl}` })}>
                <span>{pl}</span><b>{(us[pk] || 0).toLocaleString('en-US')}</b></button>))}</div>}
          </div>
        ))}
      </div>
      <div className="dt-stack">{[['short', '#8A5FA8'], ['long', '#3E6FA8'], ['live', '#C08A2E']].map(([k, c]) => us[k] > 0 &&
        <i key={k} style={{ width: `${us[k] / (us.posts || 1) * 100}%`, background: c }} title={`${k}: ${us[k]}`} />)}</div>
      <div className="table-wrap" style={{ maxHeight: 'none', marginTop: 12 }}>
        <table className="kd-t dt-t">
          <thead><tr><th>{tx(lang, 'Channel', 'चैनल')}</th>{cols.map(([k, label, c, , sub]) => (
            <th key={k} className={'n sortable tip' + (by === k ? ' on' : '') + (sub ? ' sub' : '')} data-tip={EXPLAIN[k]} title={EXPLAIN[k]} onClick={() => setBy(k)}>{!sub && <i style={{ background: c }} />}{sub ? `↳ ${label}` : label}{by === k ? ' ↓' : ''}</th>))}</tr></thead>
          <tbody>{rows.map(n => (
            <tr key={n} className={n === P ? 'ours' : ''}><td><b>{n}</b></td>
              {cols.map(([k, label, , f, sub]) => (
                <td key={k} className={'n kd-c' + (sub ? ' sub' : '')} onClick={() => T[n][k] && drill({ channel: n, ...f, title: `${n} · ${label}` })}>
                  {k !== 'posts' && !sub && T[n].posts ? <span className="muted small" style={{ fontWeight: 600, marginRight: 6 }}>{pct(T[n][k], T[n].posts)}</span> : null}
                  {T[n][k].toLocaleString('en-US')}</td>
              ))}</tr>
          ))}</tbody>
        </table>
      </div>
      <div className="dt-explain">
        <b>{tx(lang, 'What each column means', 'हर कॉलम का मतलब')}</b>
        <ul>{cols.map(([k, label, c, , sub]) => <li key={k} className={sub ? 'sub' : ''}><i style={{ background: c }} /><b>{sub ? `↳ ${label}` : label}</b>: {EXPLAIN[k]}</li>)}</ul>
      </div>
      <div className="sx-sub" style={{ marginTop: 8 }}>{tx(lang, 'Long form never includes live streams: a live stream kept on the channel as a video is counted under Live. Click any number to see the videos.',
        'लंबे वीडियो में लाइव स्ट्रीम कभी शामिल नहीं: चैनल पर वीडियो के रूप में रखी लाइव स्ट्रीम लाइव में गिनी जाती है। वीडियो देखने के लिए किसी भी नंबर पर क्लिक करें।')}</div>
    </section>
  );
}
