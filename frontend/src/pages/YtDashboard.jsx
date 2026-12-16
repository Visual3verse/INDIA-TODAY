import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useLang } from '../i18n.jsx';
import { tx } from '../components/Bits.jsx';
import { median, ranks } from '../analytics.js';
import { FMT, FMTS, act, catTotals, dayLabel, div, hourLabel, num } from './YouTube.jsx';

/* The main YouTube dashboard: answers at a glance, every block opens its detail.
   Each number is one channel's own videos; channels are compared, never added together. */

const cnt = v => (v === null || v === undefined ? '–' : v.toLocaleString('en-US'));
const rankOf = (names, get, n) => { const r = ranks(names, get); return { r: r.map[n] ?? null, of: r.of, map: r.map }; };
const ord = (r, lang) => (r ? `#${r}` : '–');
const posClass = (r, of) => (!r ? 'mid' : r === 1 ? 'win' : r <= 3 ? 'top' : r > Math.ceil(of * 2 / 3) ? 'low' : 'mid');

/** 1 … N slots, ours filled red: where we sit in the field. */
function Track({ r, of, light }) {
  return (
    <div className={'db-track' + (light ? ' light' : '')} aria-label={`#${r} of ${of}`}>
      {Array.from({ length: of }, (_, i) => <i key={i} className={i + 1 === r ? 'us' : i === 0 ? 'first' : ''} />)}
    </div>
  );
}

export default function Dashboard({ M, d, open }) {
  const { lang } = useLang();
  const P = M.P, N = M.names.length;
  const T = M.tot[P];
  const C = useMemo(() => catTotals(d, M.names), [d, M.names]);
  const tn = Object.fromEntries((d.topic_names || []).map(([k, en, hi]) => [k, lang === 'hi' ? hi : en]));

  const meters = [
    { k: 'v', label: tx(lang, 'Views', 'व्यूज़'), v: num(T.v), get: n => M.tot[n].v },
    { k: 'n', label: tx(lang, 'Videos posted', 'पोस्ट किए वीडियो'), v: cnt(T.n), get: n => M.tot[n].n },
    { k: 'a', label: tx(lang, 'Actions', 'एक्शन'), v: num(act(T)), get: n => act(M.tot[n]) },
    { k: 'pv', label: tx(lang, 'Views per video', 'प्रति वीडियो व्यूज़'), v: num(div(T.v, T.n)), get: n => div(M.tot[n].v, M.tot[n].n) },
  ].map(m => ({ ...m, ...rankOf(M.names, m.get, P) }));
  const vR = meters[0];

  return (
    <div className="db">
      {/* ---- hero ---- */}
      <section className="db-hero">
        <div className="db-hero-main">
          <div className="db-kicker">{P} · YouTube · {dayLabel(M.start, lang)} – {dayLabel(M.end, lang, { day: 'numeric', month: 'short', year: 'numeric' })}{M.topic ? '' : ''}</div>
          <div className="db-big">{ord(vR.r)}<span>{tx(lang, ` of ${N} on views`, ` / ${N} व्यूज़ में`)}</span></div>
          <div className="db-hero-sub">{tx(lang, `${cnt(T.n)} videos · ${num(T.v)} views · ${num(T.l)} likes · ${num(T.c)} comments`, `${cnt(T.n)} वीडियो · ${num(T.v)} व्यूज़ · ${num(T.l)} लाइक · ${num(T.c)} कमेंट`)}</div>
        </div>
        <div className="db-meters">
          {meters.map(m => (
            <button key={m.k} className="db-meter" onClick={() => open('periods', m.k)}>
              <span className="db-meter-l">{m.label}</span>
              <span className="db-meter-v">{m.v}</span>
              <Track r={m.r} of={m.of} light />
              <span className={'db-meter-r ' + posClass(m.r, m.of)}>{ord(m.r)} <small>/ {m.of}</small></span>
            </button>
          ))}
        </div>
      </section>

      <Answers M={M} C={C} tn={tn} open={open} />

      <div className="db-row">
        <Formats M={M} open={open} />
      </div>

      <Categories M={M} C={C} tn={tn} open={open} />

      <div className="db-row two">
        <Rhythm M={M} open={open} />
        <TopFive M={M} tn={tn} open={open} />
      </div>

      <HeadToHead M={M} open={open} />
    </div>
  );
}

/* ---- quick answers ---- */
function Answers({ M, C, tn, open }) {
  const { lang } = useLang();
  const P = M.P, N = M.names.length;
  const m = [
    ['subs', tx(lang, 'Subscribers', 'सब्सक्राइबर'), n => M.info[n].subscribers ?? null, 'v'],
    ['v', tx(lang, 'Views', 'व्यूज़'), n => M.tot[n].v, 'v'],
    ['n', tx(lang, 'Videos posted', 'पोस्ट किए वीडियो'), n => M.tot[n].n, 'n'],
    ['a', tx(lang, 'Actions', 'एक्शन'), n => act(M.tot[n]), 'a'],
    ['l', tx(lang, 'Likes', 'लाइक'), n => M.tot[n].l, 'l'],
    ['c', tx(lang, 'Comments', 'कमेंट'), n => M.tot[n].c, 'c'],
    ['pv', tx(lang, 'Views per video', 'प्रति वीडियो व्यूज़'), n => div(M.tot[n].v, M.tot[n].n), 'pv'],
    ['apv', tx(lang, 'Actions per video', 'प्रति वीडियो एक्शन'), n => div(act(M.tot[n]), M.tot[n].n), 'apv'],
  ].map(([k, name, get, go]) => ({ k, name, go, ...rankOf(M.names, get, P) })).filter(x => x.r);
  const best = [...m].sort((a, b) => a.r - b.r)[0], worst = [...m].sort((a, b) => b.r - a.r)[0];
  const fm = FMTS.map(f => ({ f, ...rankOf(M.names, n => M.totF[n][f].v || null, P), share: div(M.totF[P][f].n * 100, M.tot[P].n) })).sort((a, b) => a.r - b.r);
  const cats = Object.keys(C).filter(k => k !== 'other' && C[k][P].n >= 20).map(k => ({ k, share: div(C[k][P].v * 100, M.tot[P].v), ...rankOf(M.names, n => C[k][n].v || null, P) }));
  const big = [...cats].sort((a, b) => b.share - a.share)[0];
  const strong = [...cats].sort((a, b) => a.r - b.r || b.share - a.share)[0];
  const hours = Array.from({ length: 24 }, (_, h) => ({ h, n: M.hr[P][h].n, pv: div(M.hr[P][h].v, M.hr[P][h].n) })).filter(x => x.n >= 10).sort((a, b) => b.pv - a.pv);
  const dr = M.days.map(day => ranks(M.names, n => M.byDay[n][day]?.v ?? null).map[P]).filter(Boolean);
  const fname = f => (lang === 'hi' ? FMT[f][1] : FMT[f][0]);
  const cards = [
    { q: tx(lang, 'Where are we strongest?', 'हम सबसे मज़बूत कहाँ हैं?'), a: best.name, s: tx(lang, `#${best.r} of ${N}`, `${N} में #${best.r}`), c: 'win', go: () => open('periods', best.go) },
    { q: tx(lang, 'Where are we lacking?', 'हम कहाँ कमज़ोर हैं?'), a: worst.name, s: tx(lang, `#${worst.r} of ${N}`, `${N} में #${worst.r}`), c: 'low', go: () => open('periods', worst.go) },
    { q: tx(lang, 'Which format works best?', 'कौन सा फ़ॉर्मेट सबसे अच्छा?'), a: fname(fm[0].f), s: tx(lang, `#${fm[0].r} on views · ${Math.round(fm[0].share)}% of our videos`, `व्यूज़ में #${fm[0].r} · हमारे वीडियो का ${Math.round(fm[0].share)}%`), c: posClass(fm[0].r, fm[0].of), go: () => open('formats') },
    { q: tx(lang, 'Biggest category for us?', 'हमारी सबसे बड़ी कैटेगरी?'), a: big ? tn[big.k] : '–', s: big ? tx(lang, `${Math.round(big.share)}% of our views · #${big.r} of ${N}`, `हमारे व्यूज़ का ${Math.round(big.share)}% · ${N} में #${big.r}`) : '', c: big ? posClass(big.r, big.of) : 'mid', go: () => open('categories', null, big?.k) },
    { q: tx(lang, 'Category where we rank best?', 'किस कैटेगरी में सबसे अच्छी रैंक?'), a: strong ? tn[strong.k] : '–', s: strong ? tx(lang, `#${strong.r} of ${N} on views`, `व्यूज़ में ${N} में #${strong.r}`) : '', c: strong ? posClass(strong.r, strong.of) : 'mid', go: () => open('categories', null, strong?.k) },
    { q: tx(lang, 'Best time to post?', 'पोस्ट का सबसे अच्छा समय?'), a: hours[0] ? `${hourLabel(hours[0].h)} IST` : '–', s: hours[0] ? tx(lang, `${num(hours[0].pv)} views per video`, `${num(hours[0].pv)} प्रति वीडियो व्यूज़`) : '', c: 'mid', go: () => open('time') },
    { q: tx(lang, 'How often do we win the day?', 'कितने दिन हम आगे रहे?'), a: tx(lang, `${dr.filter(r => r === 1).length} of ${dr.length} days`, `${dr.length} में ${dr.filter(r => r === 1).length} दिन`), s: tx(lang, `top 3 on ${dr.filter(r => r <= 3).length} days`, `${dr.filter(r => r <= 3).length} दिन टॉप 3`), c: 'mid', go: () => open('periods', 'v') },
    { q: tx(lang, 'Do we post more than rivals?', 'क्या हम ज़्यादा पोस्ट करते हैं?'), a: `${cnt(Math.round(M.tot[P].n / M.days.length))} ${tx(lang, 'a day', 'प्रति दिन')}`, s: tx(lang, `typical rival ${cnt(Math.round(median(M.rivals.map(n => M.tot[n].n)) / M.days.length))} a day`, `आम प्रतिस्पर्धी ${cnt(Math.round(median(M.rivals.map(n => M.tot[n].n)) / M.days.length))} प्रति दिन`), c: 'mid', go: () => open('periods', 'n') },
  ];
  return (
    <section className="db-answers">
      {cards.map((x, i) => (
        <button key={i} className={'db-q ' + x.c} onClick={x.go}>
          <span className="db-q-q">{x.q}</span>
          <span className="db-q-a">{x.a}</span>
          <span className="db-q-s">{x.s}</span>
          <span className="db-go">→</span>
        </button>
      ))}
    </section>
  );
}

/* ---- formats: bullet bars, us vs #1 vs typical ---- */
function Formats({ M, open }) {
  const { lang } = useLang();
  const P = M.P;
  const rows = [
    ['n', tx(lang, 'Videos', 'वीडियो'), (n, f) => M.totF[n][f].n || null, cnt],
    ['v', tx(lang, 'Views', 'व्यूज़'), (n, f) => M.totF[n][f].v || null, num],
    ['a', tx(lang, 'Actions', 'एक्शन'), (n, f) => act(M.totF[n][f]) || null, num],
    ['pv', tx(lang, 'Views / video', 'व्यूज़ / वीडियो'), (n, f) => div(M.totF[n][f].v, M.totF[n][f].n), num],
    ['med', tx(lang, 'Middle video', 'बीच वाला वीडियो'), (n, f) => M.info[n].median?.[f] ?? null, num],
  ];
  return (
    <section className="db-panel">
      <header className="db-ph"><h2>{tx(lang, 'Shorts · Long videos · Live', 'शॉर्ट्स · लंबे वीडियो · लाइव')}</h2>
        <span className="db-legend"><i className="us" />{P}<i className="lead" />{tx(lang, '#1 channel', '#1 चैनल')}<i className="typ" />{tx(lang, 'typical rival', 'आम प्रतिस्पर्धी')}</span></header>
      <div className="db-fmts">
        {FMTS.map(f => {
          const vr = rankOf(M.names, n => M.totF[n][f].v || null, P);
          return (
            <button key={f} className="db-fmt" style={{ '--fc': FMT[f][2] }} onClick={() => open('formats')}>
              <div className="db-fmt-h"><b>{lang === 'hi' ? FMT[f][1] : FMT[f][0]}</b>
                <span className={'db-pill ' + posClass(vr.r, vr.of)}>{ord(vr.r)} {tx(lang, 'on views', 'व्यूज़ में')}</span></div>
              <div className="db-fmt-s">{tx(lang, `${Math.round(div(M.totF[P][f].n * 100, M.tot[P].n) ?? 0)}% of our videos`, `हमारे वीडियो का ${Math.round(div(M.totF[P][f].n * 100, M.tot[P].n) ?? 0)}%`)}</div>
              {rows.map(([k, name, get, fmt]) => {
                const vals = M.names.map(n => get(n, f)).filter(v => v !== null);
                const max = Math.max(1e-9, ...vals);
                const us = get(P, f), r = rankOf(M.names, n => get(n, f), P);
                const lead = Math.max(...vals), typ = median(M.rivals.map(n => get(n, f)));
                return (
                  <div key={k} className="db-bullet">
                    <span className="db-b-l">{name}</span>
                    <span className="db-b-v">{fmt(us)}</span>
                    <span className={'db-b-r ' + posClass(r.r, r.of)}>{ord(r.r)}</span>
                    <div className="db-b-track">
                      <i className="bar" style={{ width: `${(us ?? 0) / max * 100}%` }} />
                      {typ !== null && <i className="typ" style={{ left: `${typ / max * 100}%` }} />}
                      <i className="lead" style={{ left: `calc(${lead / max * 100}% - 2px)` }} />
                    </div>
                  </div>
                );
              })}
            </button>
          );
        })}
      </div>
    </section>
  );
}

/* ---- categories: rank ladder ---- */
const CAT_VIEW = [['v', 'Views', 'व्यूज़'], ['a', 'Actions', 'एक्शन'], ['pv', 'Views / video', 'व्यूज़ / वीडियो'], ['n', 'Videos', 'वीडियो']];
function Categories({ M, C, tn, open }) {
  const { lang } = useLang();
  const P = M.P;
  const [k, setK] = useState('v');
  const get = { v: o => o.v || null, a: o => (o.l + o.c) || null, pv: o => div(o.v, o.n), n: o => o.n || null }[k];
  const f = k === 'n' ? cnt : num;
  const rows = Object.keys(C).filter(t => C[t][P].n).map(t => {
    const r = rankOf(M.names, n => get(C[t][n]), P);
    const lead = M.names.find(n => r.map[n] === 1);
    return { t, r, lead, us: get(C[t][P]), leadV: lead ? get(C[t][lead]) : null, share: div(C[t][P].v * 100, M.tot[P].v) };
  }).sort((a, b) => b.share - a.share);
  const maxShare = Math.max(1, ...rows.map(x => x.share));
  return (
    <section className="db-panel">
      <header className="db-ph"><h2>{tx(lang, 'Categories', 'कैटेगरी')}</h2>
        <div className="db-switch">{CAT_VIEW.map(([id, en, hi]) => <button key={id} aria-pressed={k === id} onClick={() => setK(id)}>{lang === 'hi' ? hi : en}</button>)}</div></header>
      <div className="db-sub">{tx(lang, `Our biggest categories first. The row of dots is all ${M.names.length} channels from #1 (left) to last; the red dot is ${P}. Click a category to open it.`,
        `हमारी सबसे बड़ी कैटेगरी पहले। बिंदुओं की पंक्ति सभी ${M.names.length} चैनल है, #1 (बाएँ) से आख़िरी तक; लाल बिंदु ${P} है। खोलने के लिए कैटेगरी पर क्लिक करें।`)}</div>
      <div className="db-ladder">
        <div className="db-lad-h"><span>{tx(lang, 'Category', 'कैटेगरी')}</span><span>{tx(lang, 'Share of our views', 'हमारे व्यूज़ में हिस्सा')}</span><span>{tx(lang, 'Our position', 'हमारी जगह')}</span><span className="n">{tx(lang, 'Ours', 'हमारा')}</span><span>{tx(lang, '#1 channel', '#1 चैनल')}</span></div>
        {rows.map(x => (
          <button key={x.t} className="db-lad" onClick={() => open('categories', null, x.t)}>
            <span className="db-lad-n">{tn[x.t]}</span>
            <span className="db-share"><i style={{ width: `${x.share / maxShare * 100}%` }} /><b>{Math.round(x.share)}%</b></span>
            <span className="db-lad-t"><Track r={x.r.r} of={x.r.of} /><b className={posClass(x.r.r, x.r.of)}>{ord(x.r.r)}</b></span>
            <span className="n"><b>{f(x.us)}</b></span>
            <span className="db-lad-lead">{x.r.r === 1 ? <em>{tx(lang, 'We lead', 'हम आगे')}</em> : <>{x.lead} <small>{f(x.leadV)}</small></>}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

/* ---- rhythm: every day, every hour ---- */
function Rhythm({ M, open }) {
  const { lang } = useLang();
  const P = M.P;
  const days = M.days.filter(day => M.names.some(n => M.byDay[n][day])).map(day => {
    const r = ranks(M.names, n => M.byDay[n][day]?.v ?? null);
    return { day, r: r.map[P], of: r.of, v: M.byDay[P][day]?.v ?? null };
  });
  const hours = Array.from({ length: 24 }, (_, h) => ({ h, n: M.hr[P][h].n, pv: div(M.hr[P][h].v, M.hr[P][h].n) }));
  const ok = hours.filter(x => x.n >= 10), max = Math.max(1, ...ok.map(x => x.pv));
  const best = [...ok].sort((a, b) => b.pv - a.pv).slice(0, 3).map(x => x.h);
  return (
    <section className="db-panel">
      <header className="db-ph"><h2>{tx(lang, 'Every day · every hour (IST)', 'हर दिन · हर घंटा (IST)')}</h2></header>
      <button className="db-strip-btn" onClick={() => open('periods', 'v')}>
        <div className="db-sub">{tx(lang, 'Our rank on views each day', 'हर दिन व्यूज़ में हमारी रैंक')}</div>
        <div className="db-days">
          {days.map(x => <span key={x.day} className={'db-day ' + posClass(x.r, x.of)} title={`${dayLabel(x.day, lang)}: #${x.r} · ${num(x.v)}`}><b>{x.r}</b><small>{+x.day.slice(8)}</small></span>)}
        </div>
      </button>
      <button className="db-strip-btn" onClick={() => open('time')}>
        <div className="db-sub">{tx(lang, 'Our views per video by posting hour', 'पोस्ट के घंटे के हिसाब से हमारे प्रति वीडियो व्यूज़')}</div>
        <div className="db-hours">
          {hours.map(x => (
            <span key={x.h} className={'db-hour' + (best.includes(x.h) ? ' best' : '')} title={`${hourLabel(x.h)} IST: ${x.n} ${tx(lang, 'videos', 'वीडियो')} · ${num(x.pv)}`}
              style={{ '--a': x.n >= 10 ? 0.12 + 0.88 * Math.sqrt(x.pv / max) : 0 }}><small>{x.h % 3 === 0 ? hourLabel(x.h).replace(' ', '') : ''}</small></span>
          ))}
        </div>
        <div className="db-sub" style={{ marginTop: 6 }}>{tx(lang, `Best: ${best.map(h => hourLabel(h)).join(', ')} · darker = more views per video · blank = under 10 videos`, `सबसे अच्छा: ${best.map(h => hourLabel(h)).join(', ')} · गहरा = ज़्यादा व्यूज़ · ख़ाली = 10 से कम वीडियो`)}</div>
      </button>
      <div className="db-keys"><span className="win">#1</span><span className="top">{tx(lang, 'Top 3', 'टॉप 3')}</span><span className="mid">{tx(lang, 'Middle', 'बीच')}</span><span className="low">{tx(lang, 'Bottom third', 'नीचे')}</span></div>
    </section>
  );
}

/* ---- top five ---- */
function TopFive({ M, tn, open }) {
  const { lang } = useLang();
  const [rows, setRows] = useState(null);
  useEffect(() => { api(`/api/yt/top?start=${M.start}&end=${M.end}&channel=${encodeURIComponent(M.P)}&limit=5`).then(setRows).catch(() => setRows([])); }, [M.start, M.end, M.P]);
  return (
    <section className="db-panel">
      <header className="db-ph"><h2>{tx(lang, 'Our top videos', 'हमारे टॉप वीडियो')}</h2><button className="db-link" onClick={() => open('top')}>{tx(lang, 'All →', 'सभी →')}</button></header>
      {!rows ? <div className="loading">…</div> : rows.map((v, i) => (
        <div key={v.url} className="db-vid">
          <span className="db-vid-n">{i + 1}</span>
          <div className="db-vid-b">
            <a href={v.url} target="_blank" rel="noopener noreferrer">{v.title}</a>
            <div className="db-tags">
              <span>{dayLabel(v.day, lang, { weekday: 'short', day: 'numeric', month: 'short' })} · {hourLabel(v.hour)} IST</span>
              <button onClick={() => open('categories', null, v.topic)}>{tn[v.topic] || v.topic}</button>
              <span style={{ color: FMT[v.fmt][2] }}>{FMT[v.fmt][lang === 'hi' ? 1 : 0]}</span>
            </div>
          </div>
          <div className="db-vid-v"><b>{num(v.views)}</b><small>{num(v.likes + v.comments)} {tx(lang, 'actions', 'एक्शन')}</small></div>
        </div>
      ))}
    </section>
  );
}

/* ---- head to head: us vs each competitor ---- */
function HeadToHead({ M, open }) {
  const { lang } = useLang();
  const P = M.P;
  const ms = [
    ['v', tx(lang, 'Views', 'व्यूज़'), n => M.tot[n].v],
    ['n', tx(lang, 'Videos', 'वीडियो'), n => M.tot[n].n],
    ['l', tx(lang, 'Likes', 'लाइक'), n => M.tot[n].l],
    ['c', tx(lang, 'Comments', 'कमेंट'), n => M.tot[n].c],
    ['a', tx(lang, 'Actions', 'एक्शन'), n => act(M.tot[n])],
    ['pv', tx(lang, 'Views / video', 'व्यूज़ / वीडियो'), n => div(M.tot[n].v, M.tot[n].n)],
  ];
  const rivals = [...M.rivals].sort((a, b) => M.tot[b].v - M.tot[a].v);
  const chip = (us, them) => {
    if (!us || !them) return <span className="db-chip">–</span>;
    const x = us / them;
    const t = x >= 1.95 ? `${Math.round(x * 10) / 10}×` : x <= 0.513 ? `${Math.round(10 / x) / 10}× ↓` : `${x >= 1 ? '+' : '−'}${Math.round(Math.abs(x - 1) * 100)}%`;
    return <span className={'db-chip ' + (x >= 1 ? 'ahead' : 'behind')}>{t}</span>;
  };
  const wins = rivals.map(n => ms.filter(([, , g]) => (g(P) ?? 0) > (g(n) ?? 0)).length);
  return (
    <section className="db-panel">
      <header className="db-ph"><h2>{tx(lang, `${P} vs each competitor`, `${P} बनाम हर प्रतिस्पर्धी`)}</h2>
        <span className="db-legend"><span className="db-chip ahead">+20%</span>{tx(lang, 'we are ahead', 'हम आगे')}<span className="db-chip behind">−20%</span>{tx(lang, 'they are ahead', 'वे आगे')}</span></header>
      <div className="table-wrap" style={{ maxHeight: 'none', border: 0 }}>
        <table className="db-h2h">
          <thead><tr><th>{tx(lang, 'Competitor', 'प्रतिस्पर्धी')}</th>{ms.map(([k, name]) => <th key={k}>{name}</th>)}<th>{tx(lang, 'We lead on', 'हम आगे')}</th></tr></thead>
          <tbody>{rivals.map((n, i) => (
            <tr key={n} onClick={() => open('periods', 'v')}>
              <td><b>{n}</b></td>
              {ms.map(([k, , g]) => <td key={k}>{chip(g(P), g(n))}</td>)}
              <td><span className="db-score"><i style={{ width: `${wins[i] / ms.length * 100}%` }} /></span> {wins[i]}/{ms.length}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="db-sub">{tx(lang, `Each chip compares ${P} with that channel: +20% means we have 20% more; 2× means double; “2× ↓” means they have double ours.`,
        `हर चिप ${P} की उस चैनल से तुलना है: +20% यानी हमारे 20% ज़्यादा; 2× यानी दोगुना; “2× ↓” यानी उनके हमारे से दोगुने।`)}</div>
    </section>
  );
}
