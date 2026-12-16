import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useLang } from '../i18n.jsx';
import { tx } from '../components/Bits.jsx';
import { median, ranks } from '../analytics.js';
import { FMT, FMTS, act, catTotals, dayLabel, div, hourLabel, num, pc, shares } from './YouTube.jsx';

/* The main YouTube dashboard. Everything is split into Shorts, Long videos and Live; the only
   number for the whole channel is subscribers. Every block opens its detail in the format's tab. */

const cnt = v => (v === null || v === undefined ? '–' : v.toLocaleString('en-US'));
const rankOf = (names, get, n) => { const r = ranks(names, get); return { r: r.map[n] ?? null, of: r.of, map: r.map }; };
const ord = r => (r ? `#${r}` : '–');
const posClass = (r, of) => (!r ? 'mid' : r === 1 ? 'win' : r <= 3 ? 'top' : r > Math.ceil(of * 2 / 3) ? 'low' : 'mid');
const fName = (f, lang) => (lang === 'hi' ? FMT[f][1] : FMT[f][0]);

/** 1 … N slots, ours filled red: where we sit in the field. */
function Track({ r, of, light }) {
  return (
    <div className={'db-track' + (light ? ' light' : '')} aria-label={`#${r} of ${of}`}>
      {Array.from({ length: of }, (_, i) => <i key={i} className={i + 1 === r ? 'us' : i === 0 ? 'first' : ''} />)}
    </div>
  );
}

/** Pick Shorts / Long videos / Live for a block. */
function FmtSwitch({ f, setF }) {
  const { lang } = useLang();
  return (
    <div className="db-switch">{FMTS.map(x => <button key={x} aria-pressed={f === x} onClick={() => setF(x)} style={f === x ? { background: FMT[x][2] } : null}>{fName(x, lang)}</button>)}</div>
  );
}

/** Per-format measures used across the dashboard. */
const MEAS = [
  ['n', 'Videos posted', 'पोस्ट किए वीडियो', (M, n) => M.tot[n].n || null, cnt],
  ['v', 'Views', 'व्यूज़', (M, n) => M.tot[n].v || null, v => num(v)],
  ['l', 'Likes', 'लाइक', (M, n) => M.tot[n].l || null, v => num(v)],
  ['c', 'Comments', 'कमेंट', (M, n) => M.tot[n].c || null, v => num(v)],
  ['a', 'Actions', 'एक्शन', (M, n) => act(M.tot[n]) || null, v => num(v)],
  ['pv', 'Views per video', 'प्रति वीडियो व्यूज़', (M, n) => div(M.tot[n].v, M.tot[n].n), v => num(v)],
  ['apv', 'Actions per video', 'प्रति वीडियो एक्शन', (M, n) => div(act(M.tot[n]), M.tot[n].n), v => num(v)],
  ['med', 'Middle video’s views', 'बीच वाले वीडियो के व्यूज़', (M, n) => M.info[n].median?.[M.fmt] ?? null, v => num(v)],
];

export default function Dashboard({ Ms, d, open }) {
  const { lang } = useLang();
  const M0 = Ms.short, P = M0.P, N = M0.names.length;
  const tn = Object.fromEntries((d.topic_names || []).map(([k, en, hi]) => [k, lang === 'hi' ? hi : en]));
  const subs = rankOf(M0.names, n => M0.info[n].subscribers ?? null, P);
  const ourN = f => Ms[f].tot[P].n;
  const fsh = Object.fromEntries(FMTS.map((f, i) => [f, shares(FMTS.map(ourN))[i]]));      // adds up to 100.0

  return (
    <div className="db">
      {/* ---- hero: subscribers + one badge per format ---- */}
      <section className="db-hero">
        <div className="db-hero-main">
          <div className="db-kicker">{P} · YouTube · {dayLabel(M0.start, lang)} – {dayLabel(M0.end, lang, { day: 'numeric', month: 'short', year: 'numeric' })}</div>
          <div className="db-big">{num(M0.info[P].subscribers)}<span>{tx(lang, 'subscribers', 'सब्सक्राइबर')}</span></div>
          <div className="db-hero-sub">{tx(lang, `${ord(subs.r)} of ${N} channels on subscribers · the only whole-channel number; everything else is per format`,
            `सब्सक्राइबर में ${N} चैनलों में ${ord(subs.r)} · यही एक पूरे चैनल का आँकड़ा है; बाकी सब फ़ॉर्मेट के हिसाब से`)}</div>
        </div>
        <div className="db-meters">
          {FMTS.map(f => {
            const M = Ms[f], v = rankOf(M.names, n => M.tot[n].v || null, P), pv = rankOf(M.names, n => div(M.tot[n].v, M.tot[n].n), P);
            return (
              <button key={f} className="db-meter" onClick={() => open(f)} style={{ borderTop: `4px solid ${FMT[f][2]}` }}>
                <span className="db-meter-l" style={{ color: '#fff' }}>{fName(f, lang)}</span>
                <span className="db-meter-s">{tx(lang, `${pc(fsh[f])} of our videos · ${cnt(ourN(f))} of ${cnt(FMTS.reduce((a, x) => a + ourN(x), 0))}`, `हमारे वीडियो का ${pc(fsh[f])} · ${cnt(FMTS.reduce((a, x) => a + ourN(x), 0))} में ${cnt(ourN(f))}`)}</span>
                <span className="db-meter-row"><small>{tx(lang, 'Views', 'व्यूज़')}</small><b>{num(M.tot[P].v)}</b><em className={posClass(v.r, v.of)}>{ord(v.r)}</em></span>
                <Track r={v.r} of={v.of} light />
                <span className="db-meter-row"><small>{tx(lang, 'Views / video', 'व्यूज़ / वीडियो')}</small><b>{num(div(M.tot[P].v, M.tot[P].n))}</b><em className={posClass(pv.r, pv.of)}>{ord(pv.r)}</em></span>
                <Track r={pv.r} of={pv.of} light />
                <span className="db-meter-go">{tx(lang, `Open ${fName(f, lang)} →`, `${fName(f, lang)} खोलें →`)}</span>
              </button>
            );
          })}
        </div>
      </section>

      <Answers Ms={Ms} d={d} tn={tn} open={open} />
      <Compare Ms={Ms} open={open} />
      <Categories Ms={Ms} d={d} tn={tn} open={open} />
      <div className="db-row two">
        <Rhythm Ms={Ms} open={open} />
        <TopFive Ms={Ms} tn={tn} open={open} />
      </div>
      <Rivals Ms={Ms} open={open} />
    </div>
  );
}

/* ---- quick answers, one column per format ---- */
function Answers({ Ms, d, tn, open }) {
  const { lang } = useLang();
  return (
    <section className="db-ans3">
      {FMTS.map(f => {
        const M = Ms[f], P = M.P, N = M.names.length;
        const ms = MEAS.map(([k, en, hi, get]) => ({ k, name: lang === 'hi' ? hi : en, ...rankOf(M.names, n => get(M, n), P) })).filter(x => x.r);
        const best = [...ms].sort((a, b) => a.r - b.r)[0], worst = [...ms].sort((a, b) => b.r - a.r)[0];
        const C = catTotals(d, M.names, f);
        const ks = Object.keys(C), sh = shares(ks.map(k => C[k][P].v));
        const cats = ks.map((k, i) => ({ k, i })).filter(({ k }) => k !== 'other' && C[k][P].n >= 10).map(({ k, i }) => ({ k, ...rankOf(M.names, n => C[k][n].v || null, P), share: sh[i] }));
        const bestCat = [...cats].sort((a, b) => a.r - b.r || b.share - a.share)[0];
        const weakCat = [...cats].filter(x => x.share >= 3).sort((a, b) => b.r - a.r || b.share - a.share)[0];
        const hrs = Array.from({ length: 24 }, (_, h) => ({ h, n: M.hr[P][h].n, pv: div(M.hr[P][h].v, M.hr[P][h].n) })).filter(x => x.n >= 10).sort((a, b) => b.pv - a.pv);
        const cards = [
          [tx(lang, 'Strongest', 'सबसे मज़बूत'), best?.name, best && tx(lang, `#${best.r} of ${N}`, `${N} में #${best.r}`), posClass(best?.r, N), () => open(f, 'overview')],
          [tx(lang, 'Lacking', 'कमज़ोर'), worst?.name, worst && tx(lang, `#${worst.r} of ${N}`, `${N} में #${worst.r}`), posClass(worst?.r, N), () => open(f, 'deep')],
          [tx(lang, 'Best category', 'सबसे अच्छी कैटेगरी'), bestCat ? tn[bestCat.k] : '–', bestCat && tx(lang, `#${bestCat.r} on views · ${pc(bestCat.share)} of our ${fName(f, lang).toLowerCase()} views`, `व्यूज़ में #${bestCat.r} · हमारे ${fName(f, lang)} व्यूज़ का ${pc(bestCat.share)}`), posClass(bestCat?.r, N), () => open(f, 'categories', null, bestCat?.k)],
          [tx(lang, 'Weakest big category', 'सबसे कमज़ोर बड़ी कैटेगरी'), weakCat ? tn[weakCat.k] : '–', weakCat && tx(lang, `#${weakCat.r} on views · ${pc(weakCat.share)} of our ${fName(f, lang).toLowerCase()} views`, `व्यूज़ में #${weakCat.r} · हमारे ${fName(f, lang)} व्यूज़ का ${pc(weakCat.share)}`), posClass(weakCat?.r, N), () => open(f, 'categories', null, weakCat?.k)],
          [tx(lang, 'Best time to post', 'पोस्ट का सबसे अच्छा समय'), hrs[0] ? `${hourLabel(hrs[0].h)} IST` : '–', hrs[0] && tx(lang, `${num(hrs[0].pv)} views per video`, `${num(hrs[0].pv)} प्रति वीडियो व्यूज़`), 'mid', () => open(f, 'time')],
        ];
        return (
          <div key={f} className="db-ans-col" style={{ '--fc': FMT[f][2] }}>
            <button className="db-ans-h" onClick={() => open(f)}>{fName(f, lang)} <span>→</span></button>
            {cards.map(([q, a, s, c, go], i) => (
              <button key={i} className={'db-ans ' + c} onClick={go}>
                <span className="db-q-q">{q}</span><span className="db-ans-a">{a || '–'}</span>{s && <span className="db-q-s">{s}</span>}
              </button>
            ))}
            <button className="db-ans-deep" onClick={() => open(f, 'deep')}>{tx(lang, 'Why? What worked, what we missed →', 'क्यों? क्या चला, क्या छूटा →')}</button>
          </div>
        );
      })}
    </section>
  );
}

/* ---- the three formats side by side ---- */
function Compare({ Ms, open }) {
  const { lang } = useLang();
  const P = Ms.short.P;
  return (
    <section className="db-panel">
      <header className="db-ph"><h2>{tx(lang, 'Shorts · Long videos · Live — every measure', 'शॉर्ट्स · लंबे वीडियो · लाइव — हर पैमाना')}</h2>
        <span className="db-legend"><i className="us" />{P}<i className="lead" />{tx(lang, '#1 channel', '#1 चैनल')}<i className="typ" />{tx(lang, 'typical competitor', 'आम प्रतिस्पर्धी')}</span></header>
      <div className="db-fmts">
        {FMTS.map(f => {
          const M = Ms[f];
          return (
            <button key={f} className="db-fmt" style={{ '--fc': FMT[f][2] }} onClick={() => open(f)}>
              <div className="db-fmt-h"><b>{fName(f, lang)}</b><span className="db-fmt-s">{tx(lang, 'value · rank', 'मान · रैंक')}</span></div>
              {MEAS.map(([k, en, hi, get, fmt]) => {
                const vals = M.names.map(n => get(M, n)).filter(v => v !== null);
                const max = Math.max(1e-9, ...vals);
                const us = get(M, P), r = rankOf(M.names, n => get(M, n), P);
                const lead = vals.length ? Math.max(...vals) : 0, typ = median(M.rivals.map(n => get(M, n)));
                return (
                  <div key={k} className="db-bullet">
                    <span className="db-b-l">{fName(f, lang)} · {lang === 'hi' ? hi : en}</span>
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

/* ---- categories: rank ladder, per format ---- */
const CAT_VIEW = [['v', 'Views', 'व्यूज़'], ['a', 'Actions', 'एक्शन'], ['pv', 'Views / video', 'व्यूज़ / वीडियो'], ['n', 'Videos', 'वीडियो']];
function Categories({ Ms, d, tn, open }) {
  const { lang } = useLang();
  const [f, setF] = useState('short');
  const [k, setK] = useState('v');
  const M = Ms[f], P = M.P;
  const C = useMemo(() => catTotals(d, M.names, f), [d, M.names, f]);
  const get = { v: o => o.v || null, a: o => (o.l + o.c) || null, pv: o => div(o.v, o.n), n: o => o.n || null }[k];
  const fm = k === 'n' ? cnt : num;
  const mname = (CAT_VIEW.find(x => x[0] === k) || [])[lang === 'hi' ? 2 : 1];
  const sh = Object.fromEntries(Object.keys(C).map((t, i, ks) => [t, shares(ks.map(x => C[x][P].v))[i]]));
  const rows = Object.keys(C).filter(t => C[t][P].n).map(t => {
    const r = rankOf(M.names, n => get(C[t][n]), P);
    const lead = M.names.find(n => r.map[n] === 1);
    return { t, r, lead, us: get(C[t][P]), leadV: lead ? get(C[t][lead]) : null, share: sh[t] };
  }).sort((a, b) => b.share - a.share);
  const maxShare = Math.max(1, ...rows.map(x => x.share));
  return (
    <section className="db-panel">
      <header className="db-ph"><h2>{tx(lang, `Categories · ${fName(f, lang)}`, `कैटेगरी · ${fName(f, lang)}`)}</h2>
        <div className="row" style={{ gap: 8 }}><FmtSwitch f={f} setF={setF} />
          <div className="db-switch">{CAT_VIEW.map(([id, en, hi]) => <button key={id} aria-pressed={k === id} onClick={() => setK(id)}>{lang === 'hi' ? hi : en}</button>)}</div></div></header>
      <div className="db-sub">{tx(lang, `Our biggest ${fName(f, lang).toLowerCase()} categories first. Dots: all ${M.names.length} channels from #1 (left) to last; red is ${P}. Click a category to open it.`,
        `हमारी सबसे बड़ी ${fName(f, lang)} कैटेगरी पहले। बिंदु: सभी ${M.names.length} चैनल, #1 (बाएँ) से आख़िरी तक; लाल ${P} है। खोलने के लिए क्लिक करें।`)}</div>
      <div className="db-ladder">
        <div className="db-lad-h"><span>{tx(lang, 'Category', 'कैटेगरी')}</span><span>{tx(lang, `Share of our ${fName(f, lang).toLowerCase()} views`, `हमारे ${fName(f, lang)} व्यूज़ में हिस्सा`)}</span>
          <span>{tx(lang, `Our position · ${mname}`, `हमारी जगह · ${mname}`)}</span><span className="n">{tx(lang, `Our ${mname.toLowerCase()}`, `हमारे ${mname}`)}</span><span>{tx(lang, '#1 channel', '#1 चैनल')}</span></div>
        {rows.map(x => (
          <button key={x.t} className="db-lad" onClick={() => open(f, 'categories', null, x.t)}>
            <span className="db-lad-n">{tn[x.t]}</span>
            <span className="db-share"><i style={{ width: `${x.share / maxShare * 100}%`, background: FMT[f][2] }} /><b>{pc(x.share)}</b></span>
            <span className="db-lad-t"><Track r={x.r.r} of={x.r.of} /><b className={posClass(x.r.r, x.r.of)}>{ord(x.r.r)}</b></span>
            <span className="n"><b>{fm(x.us)}</b></span>
            <span className="db-lad-lead">{x.r.r === 1 ? <em>{tx(lang, 'We lead', 'हम आगे')}</em> : <>{x.lead} <small>{fm(x.leadV)}</small></>}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

/* ---- every day · every hour, per format ---- */
function Rhythm({ Ms, open }) {
  const { lang } = useLang();
  const [f, setF] = useState('short');
  const M = Ms[f], P = M.P;
  const days = M.days.filter(day => M.names.some(n => M.byDay[n][day])).map(day => {
    const r = ranks(M.names, n => M.byDay[n][day]?.v ?? null);
    return { day, r: r.map[P], of: r.of, v: M.byDay[P][day]?.v ?? null };
  });
  const hours = Array.from({ length: 24 }, (_, h) => ({ h, n: M.hr[P][h].n, pv: div(M.hr[P][h].v, M.hr[P][h].n) }));
  const minN = f === 'live' ? 3 : 10;
  const ok = hours.filter(x => x.n >= minN), max = Math.max(1, ...ok.map(x => x.pv));
  const best = [...ok].sort((a, b) => b.pv - a.pv).slice(0, 3).map(x => x.h);
  return (
    <section className="db-panel">
      <header className="db-ph"><h2>{tx(lang, 'Every day · every hour (IST)', 'हर दिन · हर घंटा (IST)')}</h2><FmtSwitch f={f} setF={setF} /></header>
      <button className="db-strip-btn" onClick={() => open(f, 'periods', 'v')}>
        <div className="db-sub">{tx(lang, `Our rank on ${fName(f, lang).toLowerCase()} views each day`, `हर दिन ${fName(f, lang)} व्यूज़ में हमारी रैंक`)}</div>
        <div className="db-days">
          {days.map(x => <span key={x.day} className={'db-day ' + posClass(x.r, x.of)} title={`${dayLabel(x.day, lang)}: #${x.r} · ${num(x.v)}`}><b>{x.r ?? '–'}</b><small>{+x.day.slice(8)}</small></span>)}
        </div>
      </button>
      <button className="db-strip-btn" onClick={() => open(f, 'time')}>
        <div className="db-sub">{tx(lang, `Our ${fName(f, lang).toLowerCase()}: views per video by posting hour`, `हमारे ${fName(f, lang)}: पोस्ट के घंटे के हिसाब से प्रति वीडियो व्यूज़`)}</div>
        <div className="db-hours">
          {hours.map(x => (
            <span key={x.h} className={'db-hour' + (best.includes(x.h) ? ' best' : '')} title={`${hourLabel(x.h)} IST: ${x.n} ${tx(lang, 'videos', 'वीडियो')} · ${num(x.pv)}`}
              style={{ '--a': x.n >= minN ? 0.12 + 0.88 * Math.sqrt(x.pv / max) : 0 }}><small>{x.h % 3 === 0 ? hourLabel(x.h).replace(' ', '') : ''}</small></span>
          ))}
        </div>
        <div className="db-sub" style={{ marginTop: 6 }}>{tx(lang, `Best: ${best.map(h => hourLabel(h)).join(', ')} IST · darker = more views per video · blank = under ${minN} videos`, `सबसे अच्छा: ${best.map(h => hourLabel(h)).join(', ')} IST · गहरा = ज़्यादा · ख़ाली = ${minN} से कम वीडियो`)}</div>
      </button>
      <div className="db-keys"><span className="win">#1</span><span className="top">{tx(lang, 'Top 3', 'टॉप 3')}</span><span className="mid">{tx(lang, 'Middle', 'बीच')}</span><span className="low">{tx(lang, 'Bottom third', 'नीचे')}</span></div>
    </section>
  );
}

/* ---- top five, per format ---- */
function TopFive({ Ms, tn, open }) {
  const { lang } = useLang();
  const [f, setF] = useState('short');
  const M = Ms[f];
  const [rows, setRows] = useState(null);
  useEffect(() => { setRows(null); api(`/api/yt/top?start=${M.start}&end=${M.end}&channel=${encodeURIComponent(M.P)}&fmt=${f}&limit=5`).then(setRows).catch(() => setRows([])); }, [M.start, M.end, M.P, f]);
  return (
    <section className="db-panel">
      <header className="db-ph"><h2>{tx(lang, `Our top ${fName(f, lang).toLowerCase()}`, `हमारे टॉप ${fName(f, lang)}`)}</h2>
        <div className="row" style={{ gap: 8 }}><FmtSwitch f={f} setF={setF} /><button className="db-link" onClick={() => open(f, 'top')}>{tx(lang, 'All →', 'सभी →')}</button></div></header>
      {!rows ? <div className="loading">…</div> : rows.map((v, i) => (
        <div key={v.url} className="db-vid">
          <span className="db-vid-n">{i + 1}</span>
          <div className="db-vid-b">
            <a href={v.url} target="_blank" rel="noopener noreferrer">{v.title}</a>
            <div className="db-tags">
              <span>{dayLabel(v.day, lang, { weekday: 'short', day: 'numeric', month: 'short' })} · {hourLabel(v.hour)} IST</span>
              <button onClick={() => open(f, 'categories', null, v.topic)}>{tn[v.topic] || v.topic}</button>
            </div>
          </div>
          <div className="db-vid-v"><b>{num(v.views)}</b><small>{tx(lang, 'views', 'व्यूज़')} · {num(v.likes + v.comments)} {tx(lang, 'actions', 'एक्शन')}</small></div>
        </div>
      ))}
    </section>
  );
}

/* ---- us vs each competitor, per format ---- */
function Rivals({ Ms, open }) {
  const [f, setF] = useState('short');
  return <HeadToHead M={Ms[f]} open={() => open(f, 'rivals')} switcher={<FmtSwitch f={f} setF={setF} />} />;
}

export function HeadToHead({ M, open, switcher }) {
  const { lang } = useLang();
  const P = M.P, fn = fName(M.fmt, lang);
  const ms = [
    ['n', tx(lang, 'Videos', 'वीडियो'), n => M.tot[n].n],
    ['v', tx(lang, 'Views', 'व्यूज़'), n => M.tot[n].v],
    ['l', tx(lang, 'Likes', 'लाइक'), n => M.tot[n].l],
    ['c', tx(lang, 'Comments', 'कमेंट'), n => M.tot[n].c],
    ['a', tx(lang, 'Actions', 'एक्शन'), n => act(M.tot[n])],
    ['pv', tx(lang, 'Views / video', 'व्यूज़ / वीडियो'), n => div(M.tot[n].v, M.tot[n].n)],
    ['apv', tx(lang, 'Actions / video', 'एक्शन / वीडियो'), n => div(act(M.tot[n]), M.tot[n].n)],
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
      <header className="db-ph"><h2>{tx(lang, `${P} vs each competitor · ${fn}`, `${P} बनाम हर प्रतिस्पर्धी · ${fn}`)}</h2>
        <div className="row" style={{ gap: 8 }}>{switcher}<span className="db-legend"><span className="db-chip ahead">+20%</span>{tx(lang, 'we are ahead', 'हम आगे')}<span className="db-chip behind">−20%</span>{tx(lang, 'they are ahead', 'वे आगे')}</span></div></header>
      <div className="table-wrap" style={{ maxHeight: 'none', border: 0 }}>
        <table className="db-h2h">
          <thead><tr><th>{tx(lang, 'Competitor', 'प्रतिस्पर्धी')}</th>{ms.map(([k, name]) => <th key={k}>{fn} · {name}</th>)}<th>{tx(lang, 'We lead on', 'हम आगे')}</th></tr></thead>
          <tbody>{rivals.map((n, i) => (
            <tr key={n} onClick={open}>
              <td><b>{n}</b></td>
              {ms.map(([k, , g]) => <td key={k} title={`${P}: ${num(g(P))} · ${n}: ${num(g(n))}`}>{chip(g(P), g(n))}</td>)}
              <td><span className="db-score"><i style={{ width: `${wins[i] / ms.length * 100}%` }} /></span> {wins[i]}/{ms.length}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="db-sub">{tx(lang, `Each chip compares ${P}’s ${fn.toLowerCase()} with that channel’s: +20% means we have 20% more; 2× means double; “2× ↓” means they have double ours. Hover a chip for both numbers.`,
        `हर चिप ${P} के ${fn} की उस चैनल से तुलना है: +20% यानी हमारे 20% ज़्यादा; 2× यानी दोगुना; “2× ↓” यानी उनके हमारे से दोगुने। दोनों आँकड़े देखने के लिए चिप पर माउस ले जाएँ।`)}</div>
    </section>
  );
}
