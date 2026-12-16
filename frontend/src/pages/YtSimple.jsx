import React, { useMemo, useState } from 'react';
import { useLang } from '../i18n.jsx';
import { tx } from '../components/Bits.jsx';
import { FMT, FMTS, catTotals, dayLabel, num } from './YouTube.jsx';

/* The simple view: Posts, Likes and Comments, for Shorts, Long videos and Live.
   No ranks: every list is sorted from most to least, Aaj Tak in red. */

const full = v => (v === null || v === undefined ? '–' : Math.round(v).toLocaleString('en-US'));
const fName = (f, lang) => (lang === 'hi' ? FMT[f][1] : FMT[f][0]);
const METRICS = lang => [
  ['n', tx(lang, 'Posts', 'पोस्ट')],
  ['l', tx(lang, 'Likes', 'लाइक')],
  ['c', tx(lang, 'Comments', 'कमेंट')],
];

/** Big numbers for Aaj Tak in one format. */
function BigNumbers({ M, compact }) {
  const { lang } = useLang();
  const o = M.tot[M.P];
  return (
    <div className={'sx-big' + (compact ? ' compact' : '')}>
      {METRICS(lang).map(([k, label]) => (
        <div key={k}><span>{label}</span><b title={full(o[k])}>{compact ? num(o[k]) : full(o[k])}</b></div>
      ))}
    </div>
  );
}

/** Every channel, sorted from most to least. */
function SortedBars({ rows, P, color, limit }) {
  const sorted = [...rows].filter(r => r.v).sort((a, b) => b.v - a.v);
  const max = Math.max(1, ...sorted.map(r => r.v));
  const shown = limit ? sorted.slice(0, limit) : sorted;
  if (limit && !shown.some(r => r.name === P)) { const us = sorted.find(r => r.name === P); if (us) shown.push(us); }
  return (
    <div className="sx-bars">
      {shown.map(r => (
        <div key={r.name} className={'sx-bar' + (r.name === P ? ' us' : '')}>
          <span className="sx-bar-n">{r.name}</span>
          <span className="sx-bar-t"><i style={{ width: `${r.v / max * 100}%`, background: r.name === P ? 'var(--red)' : color }} /></span>
          <span className="sx-bar-v" title={full(r.v)}>{num(r.v)}</span>
        </div>
      ))}
    </div>
  );
}

/** Posts, Likes and Comments for every channel in one format: three sorted lists. */
export function FormatNumbers({ M }) {
  const { lang } = useLang();
  const f = M.fmt, P = M.P;
  return (
    <>
      <section className="sx-panel" style={{ '--fc': FMT[f][2] }}>
        <header className="sx-h"><h2>{tx(lang, `${P} · ${fName(f, lang)}`, `${P} · ${fName(f, lang)}`)}</h2>
          <span className="sx-sub">{dayLabel(M.start, lang)} – {dayLabel(M.end, lang, { day: 'numeric', month: 'short', year: 'numeric' })}</span></header>
        <BigNumbers M={M} />
      </section>
      <section className="sx-panel">
        <header className="sx-h"><h2>{tx(lang, `Every channel · ${fName(f, lang)}`, `हर चैनल · ${fName(f, lang)}`)}</h2>
          <span className="sx-sub">{tx(lang, 'Sorted from most to least', 'सबसे ज़्यादा से सबसे कम')}</span></header>
        <div className="sx-3">
          {METRICS(lang).map(([k, label]) => (
            <div key={k}><h3 className="sx-mh">{fName(f, lang)} · {label}</h3>
              <SortedBars rows={M.names.map(n => ({ name: n, v: M.tot[n][k] }))} P={P} color={FMT[f][2]} /></div>
          ))}
        </div>
      </section>
    </>
  );
}

/** Categories in one format: ours sorted, and one click shows every channel in that category. */
export function CategoryNumbers({ M, d, t0 }) {
  const { lang } = useLang();
  const f = M.fmt, P = M.P;
  const [by, setBy] = useState('n');
  const [t, setT] = useState(t0 || null);
  const C = useMemo(() => catTotals(d, M.names, f), [d, M.names, f]);
  const tn = Object.fromEntries((d.topic_names || []).map(([k, en, hi]) => [k, lang === 'hi' ? hi : en]));
  const keys = Object.keys(C).filter(k => C[k][P].n).sort((a, b) => C[b][P][by] - C[a][P][by]);
  const max = k => Math.max(1, ...keys.map(x => C[x][P][k]));
  const sel = t && C[t] ? t : null;
  return (
    <>
      <section className="sx-panel">
        <header className="sx-h"><h2>{tx(lang, `${P} · ${fName(f, lang)} by category`, `${P} · कैटेगरी के हिसाब से ${fName(f, lang)}`)}</h2>
          <div className="sx-switch"><span>{tx(lang, 'Sort by', 'क्रम')}</span>{METRICS(lang).map(([k, label]) => <button key={k} aria-pressed={by === k} onClick={() => setBy(k)}>{label}</button>)}</div></header>
        <div className="sx-sub" style={{ marginBottom: 8 }}>{tx(lang, 'Click a category to see every channel in it.', 'हर चैनल देखने के लिए कैटेगरी पर क्लिक करें।')}</div>
        <div className="sx-cats">
          <div className="sx-cat sx-cat-h"><span>{tx(lang, 'Category', 'कैटेगरी')}</span>{METRICS(lang).map(([k, label]) => <span key={k}>{label}</span>)}</div>
          {keys.map(k => (
            <button key={k} className={'sx-cat' + (sel === k ? ' on' : '')} onClick={() => setT(sel === k ? null : k)}>
              <span className="sx-cat-n">{tn[k] || k}</span>
              {METRICS(lang).map(([m]) => (
                <span key={m} className="sx-cell"><i style={{ width: `${C[k][P][m] / max(m) * 100}%`, background: FMT[f][2] }} /><b title={full(C[k][P][m])}>{num(C[k][P][m])}</b></span>
              ))}
            </button>
          ))}
        </div>
      </section>
      {sel && (
        <section className="sx-panel" id="sx-cat-detail">
          <header className="sx-h"><h2>{tn[sel]} · {fName(f, lang)}</h2><button className="sx-x" onClick={() => setT(null)}>✕</button></header>
          <BigNumbers M={{ P, tot: { [P]: C[sel][P] } }} />
          <div className="sx-3" style={{ marginTop: 14 }}>
            {METRICS(lang).map(([k, label]) => (
              <div key={k}><h3 className="sx-mh">{tn[sel]} · {label}</h3>
                <SortedBars rows={M.names.map(n => ({ name: n, v: C[sel][n][k] }))} P={P} color={FMT[f][2]} /></div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

/** The dashboard: subscribers, then each format's three numbers and sorted lists, then categories. */
export default function SimpleDashboard({ Ms, d, open }) {
  const { lang } = useLang();
  const M0 = Ms.short, P = M0.P;
  const subs = [...M0.names].map(n => ({ name: n, v: M0.info[n].subscribers })).filter(x => x.v);
  return (
    <div className="sx">
      <section className="sx-panel sx-top">
        <div>
          <div className="sx-kick">{P} · YouTube · {dayLabel(M0.start, lang)} – {dayLabel(M0.end, lang, { day: 'numeric', month: 'short', year: 'numeric' })}</div>
          <div className="sx-subs"><b>{full(M0.info[P].subscribers)}</b><span>{tx(lang, 'subscribers', 'सब्सक्राइबर')}</span></div>
        </div>
        <div className="sx-topfmts">
          {FMTS.map(f => (
            <button key={f} className="sx-fmtcard" style={{ '--fc': FMT[f][2] }} onClick={() => open(f)}>
              <span className="sx-fmtname">{fName(f, lang)} →</span>
              <BigNumbers M={Ms[f]} compact />
            </button>
          ))}
        </div>
      </section>

      <div className="sx-cols">
        {FMTS.map(f => {
          const M = Ms[f];
          return (
            <section key={f} className="sx-panel sx-col" style={{ '--fc': FMT[f][2] }}>
              <header className="sx-h"><h2 style={{ color: FMT[f][2] }}>{fName(f, lang)}</h2><button className="sx-link" onClick={() => open(f)}>{tx(lang, 'Open →', 'खोलें →')}</button></header>
              {METRICS(lang).map(([k, label]) => (
                <div key={k} className="sx-mini"><h3 className="sx-mh">{fName(f, lang)} · {label}</h3>
                  <SortedBars rows={M.names.map(n => ({ name: n, v: M.tot[n][k] }))} P={P} color={FMT[f][2]} /></div>
              ))}
            </section>
          );
        })}
      </div>

      <div className="sx-cols">
        {FMTS.map(f => {
          const M = Ms[f];
          const C = catTotals(d, M.names, f);
          const tn = Object.fromEntries((d.topic_names || []).map(([k, en, hi]) => [k, lang === 'hi' ? hi : en]));
          const keys = Object.keys(C).filter(k => C[k][P].n).sort((a, b) => C[b][P].n - C[a][P].n);
          return (
            <section key={f} className="sx-panel sx-col">
              <header className="sx-h"><h2 style={{ color: FMT[f][2] }}>{tx(lang, `${fName(f, lang)} by category`, `कैटेगरी के हिसाब से ${fName(f, lang)}`)}</h2>
                <button className="sx-link" onClick={() => open(f, 'categories')}>{tx(lang, 'Open →', 'खोलें →')}</button></header>
              <table className="sx-ct">
                <thead><tr><th>{tx(lang, 'Category', 'कैटेगरी')}</th><th>{tx(lang, 'Posts', 'पोस्ट')}</th><th>{tx(lang, 'Likes', 'लाइक')}</th><th>{tx(lang, 'Comments', 'कमेंट')}</th></tr></thead>
                <tbody>{keys.map(k => (
                  <tr key={k} onClick={() => open(f, 'categories', null, k)}>
                    <td>{tn[k] || k}</td><td title={full(C[k][P].n)}>{num(C[k][P].n)}</td><td title={full(C[k][P].l)}>{num(C[k][P].l)}</td><td title={full(C[k][P].c)}>{num(C[k][P].c)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </section>
          );
        })}
      </div>
      <div className="sx-sub">{tx(lang, `Subscribers is the only number for the whole channel. Everything else is counted separately for Shorts, Long videos and Live. Hover a number to see it in full.`,
        `सब्सक्राइबर ही पूरे चैनल का आँकड़ा है। बाकी सब शॉर्ट्स, लंबे वीडियो और लाइव के लिए अलग गिना गया है। पूरा आँकड़ा देखने के लिए नंबर पर माउस ले जाएँ।`)}</div>
      <section className="sx-panel">
        <header className="sx-h"><h2>{tx(lang, 'Subscribers · every channel', 'सब्सक्राइबर · हर चैनल')}</h2></header>
        <SortedBars rows={subs} P={P} color="#52525B" />
      </section>
    </div>
  );
}
