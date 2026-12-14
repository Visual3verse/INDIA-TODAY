import React, { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../api.js';
import { useLang } from '../i18n.jsx';
import { full, monthLabel } from '../format.js';
import { PageHead } from '../components/Layout.jsx';
import DownloadData from '../components/DownloadData.jsx';
import { ChartCard } from '../components/Charts.jsx';
import { NoData, tx, nameW, useNarrow } from '../components/Bits.jsx';
import { PLATS } from '../analytics.js';
import { PLATFORM_COLOR, RED, kName, kVal, pName, short } from '../labels.js';
import Social, { AX, Tip } from './Social.jsx';

const STOP = new Set(['in', 'the', 'of', 'and', 'news', 'tv', 'india', '&', '-', 'live', 'hd', 'official']);

/** Category-wise (any Competitor Set) and keyword-wise (a word in the channel name) analysis. */
export default function Explore({ meta, mode0, arg0 }) {
  const { lang } = useLang();
  const [mode, setMode] = useState(mode0 === 'keyword' ? 'keyword' : 'category');
  const [cats, setCats] = useState(null);
  const [groups, setGroups] = useState(mode0 === 'category' && arg0 ? arg0.split('|') : []);
  const [qInput, setQInput] = useState(mode0 === 'keyword' ? arg0 || '' : '');
  const [q, setQ] = useState(mode0 === 'keyword' ? arg0 || '' : '');
  const [primary, setPrimary] = useState(null);
  const [p, setP] = useState('Instagram');
  const [k, setK] = useState('followers');

  useEffect(() => { if (meta?.months?.length) api('/api/analysis/categories').then(setCats); }, [meta]);
  useEffect(() => {          // keep the address in step, so a view can be bookmarked or shared
    const arg = mode === 'category' ? groups.join('|') : q;
    window.history.replaceState(null, '', `#/explore/${mode}${arg ? '/' + encodeURIComponent(arg) : ''}`);
  }, [mode, groups, q]);

  // keyword ideas: words that appear in several channel names (e.g. "Tak", "NDTV", "Times")
  const ideas = useMemo(() => {
    const c = {};
    (meta?.channels || []).forEach(n => new Set(short(n).split(/[\s\-_.]+/).map(w => w.trim()).filter(w => w.length > 2 && !STOP.has(w.toLowerCase())))
      .forEach(w => { c[w] = (c[w] || 0) + 1; }));
    return Object.entries(c).filter(([, x]) => x >= 3).sort((a, b) => b[1] - a[1]).slice(0, 16);
  }, [meta]);

  if (meta && !meta.months.length) return <NoData />;
  const list = cats?.categories || [];
  const query = mode === 'category' ? (groups.length ? { groups, primary } : null) : (q ? { q, primary } : null);
  const toggle = g => { setPrimary(null); setGroups(gs => (gs.includes(g) ? gs.filter(x => x !== g) : [...gs, g])); };
  const go = e => { e?.preventDefault(); setPrimary(null); setQ(qInput.trim()); };

  const rowsFor = () => list.map(c => Object.fromEntries([['Category', c.group], ['Channels', c.count],
    ...PLATS.flatMap(pp => ['followers', 'engagement', 'views'].flatMap(kk => [[`${pp} ${kName(kk, 'en')} #1`, c.leaders[pp]?.[kk]?.name || ''],
      [`${pp} ${kName(kk, 'en')} #1 value`, c.leaders[pp]?.[kk]?.value ?? '']]))]));

  return (
    <>
      <PageHead eyebrow={tx(lang, 'Social media analysis', 'सोशल मीडिया विश्लेषण')}
        title={tx(lang, 'Categories & keywords', 'कैटेगरी और कीवर्ड')}
        sub={tx(lang, 'Compare any category (Competitor Set), or every channel whose name contains a word. Each platform is compared on its own; nothing is added up.',
          'किसी भी कैटेगरी (Competitor Set) की, या जिन चैनलों के नाम में कोई शब्द हो उनकी तुलना करें। हर प्लेटफ़ॉर्म की तुलना अलग; कुछ भी जोड़ा नहीं जाता।')}>
        <DownloadData name="categories_overview" rows={rowsFor} />
      </PageHead>

      <nav className="plattabs" aria-label="Mode">
        <a href="#" className={mode === 'category' ? 'on' : ''} onClick={e => { e.preventDefault(); setMode('category'); setPrimary(null); }}>
          <i style={{ background: RED }} />{tx(lang, 'By category', 'कैटेगरी के हिसाब से')}</a>
        <a href="#" className={mode === 'keyword' ? 'on' : ''} onClick={e => { e.preventDefault(); setMode('keyword'); setPrimary(null); }}>
          <i style={{ background: '#111' }} />{tx(lang, 'By keyword', 'कीवर्ड के हिसाब से')}</a>
      </nav>

      {mode === 'category' ? (
        <>
          <div className="card" style={{ padding: '12px 16px', marginBottom: 16 }}>
            <div className="field" style={{ marginBottom: 8 }}>{tx(lang, 'Choose one or more categories', 'एक या ज़्यादा कैटेगरी चुनें')}</div>
            <div className="row" style={{ gap: 8 }}>
              {list.map(c => (
                <button key={c.group} className={'chip' + (groups.includes(c.group) ? ' on' : '')} onClick={() => toggle(c.group)}>
                  {groups.includes(c.group) ? '✓ ' : ''}{c.group} <span className="muted">· {c.count}</span>
                </button>
              ))}
              {groups.length > 0 && <button className="btn ghost small" onClick={() => setGroups([])}>{tx(lang, 'Clear', 'हटाएँ')}</button>}
            </div>
          </div>
          {!groups.length && cats && <CategoryOverview cats={cats} p={p} setP={setP} k={k} setK={setK} pick={g => { setGroups([g]); window.scrollTo(0, 0); }} />}
        </>
      ) : (
        <div className="card" style={{ padding: '12px 16px', marginBottom: 16 }}>
          <form className="row" style={{ gap: 8, alignItems: 'flex-end' }} onSubmit={go}>
            <label className="field" style={{ minWidth: 260 }}>
              <span>{tx(lang, 'Word in the channel name', 'चैनल के नाम में शब्द')}</span>
              <input value={qInput} onChange={e => setQInput(e.target.value)} placeholder={tx(lang, 'e.g. Tak, NDTV, Times', 'जैसे Tak, NDTV, Times')} />
            </label>
            <button className="btn" type="submit" disabled={!qInput.trim()}>{tx(lang, 'Analyse', 'विश्लेषण करें')}</button>
          </form>
          <div className="row" style={{ gap: 6, marginTop: 10, alignItems: 'center' }}>
            <span className="muted small">{tx(lang, 'Common words:', 'आम शब्द:')}</span>
            {ideas.map(([w, c]) => (
              <button key={w} className={'chip' + (q.toLowerCase() === w.toLowerCase() ? ' on' : '')} onClick={() => { setQInput(w); setQ(w); setPrimary(null); }}>
                {w} <span className="muted">· {c}</span></button>
            ))}
          </div>
          <p className="muted small" style={{ marginBottom: 0 }}>{tx(lang,
            'Shareablee files have numbers per channel, not the text of posts, so keywords search channel names (for example every “Tak” brand).',
            'Shareablee फ़ाइलों में हर चैनल के आँकड़े होते हैं, पोस्ट का टेक्स्ट नहीं, इसलिए कीवर्ड चैनल के नाम में खोजे जाते हैं (जैसे हर “Tak” ब्रांड)।')}</p>
        </div>
      )}

      {query && <Social key={JSON.stringify({ g: query.groups, q: query.q })} meta={meta} query={query} onPrimary={setPrimary} />}
    </>
  );
}

/** Every category: who is #1 on each platform. Leaders only, never totals. */
function CategoryOverview({ cats, p, setP, k, setK, pick }) {
  const { lang } = useLang();
  const narrow = useNarrow();
  const list = cats.categories.filter(c => c.group !== '#N/A');
  const data = list.map(c => ({ group: c.group, name: c.leaders[p]?.[k]?.name, value: c.leaders[p]?.[k]?.value ?? null, count: c.count }))
    .filter(d => d.value !== null).sort((a, b) => b.value - a.value);
  return (
    <>
      <ChartCard title={tx(lang, `Who leads each category · ${pName(p, lang)} ${kName(k, lang).toLowerCase()}`, `हर कैटेगरी में सबसे आगे · ${pName(p, lang)} ${kName(k, lang)}`)}
        sub={tx(lang, `The #1 channel of every category in ${monthLabel(cats.month, lang)}, and its value. Click a bar to analyse that category.`,
          `${monthLabel(cats.month, lang)} में हर कैटेगरी का नंबर 1 चैनल और उसका आँकड़ा। उस कैटेगरी का विश्लेषण देखने के लिए बार पर क्लिक करें।`)}
        right={<>
          <select value={p} onChange={e => setP(e.target.value)} aria-label="Platform">{PLATS.map(x => <option key={x} value={x}>{pName(x, lang)}</option>)}</select>
          <select value={k} onChange={e => setK(e.target.value)} aria-label="Measure">{['followers', 'engagement', 'views'].map(x => <option key={x} value={x}>{kName(x, lang)}</option>)}</select>
        </>}
        table={{ cols: [{ key: 'group', label: tx(lang, 'Category', 'कैटेगरी') }, { key: 'count', label: tx(lang, 'Channels', 'चैनल'), num: true },
          { key: 'name', label: tx(lang, '#1 channel', 'नंबर 1 चैनल'), fmt: v => short(v) }, { key: 'value', label: kName(k, lang), num: true, fmt: v => full(v) }], rows: data }}>
        <ResponsiveContainer width="100%" height={Math.max(200, data.length * 26 + 30)}>
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 70, left: 4, bottom: 4 }} barCategoryGap={4}
            onClick={e => e?.activePayload?.[0] && pick(e.activePayload[0].payload.group)} style={{ cursor: 'pointer' }}>
            <CartesianGrid horizontal={false} stroke="#EEEEEE" />
            <XAxis type="number" tick={AX} tickFormatter={v => kVal(k, v, lang)} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="group" width={nameW(narrow, 170)} interval={0} tick={{ fontSize: 12, fill: '#3F3F46', fontWeight: 700 }} axisLine={false} tickLine={false} />
            <Tooltip cursor={{ fill: '#F3F3F4' }} content={<Tip render={([x]) => (<>
              <div className="tt-title">{x.payload.group} · {x.payload.count} {tx(lang, 'channels', 'चैनल')}</div>
              <div className="tt-row"><span>#1</span><b>{short(x.payload.name)}</b></div>
              <div className="tt-row"><span>{kName(k, lang)}</span><b>{full(x.payload.value)}</b></div></>)} />} />
            <Bar dataKey="value" maxBarSize={16} radius={[0, 4, 4, 0]} isAnimationActive={false}>
              {data.map(d => <Cell key={d.group} fill={PLATFORM_COLOR[p]} />)}
              <LabelList dataKey="name" position="right" content={({ x, y, width, height, index }) => (
                <text x={x + width + 5} y={y + height / 2} dy={4} fontSize={11} fontWeight={700} fill="#3F3F46">{short(data[index].name)}</text>)} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <div className="card" style={{ marginTop: 16 }}>
        <h3>{tx(lang, 'All categories', 'सभी कैटेगरी')}</h3>
        <div className="card-sub">{tx(lang, 'The #1 channel on followers for each platform. Click a category to compare its channels.',
          'हर प्लेटफ़ॉर्म पर फ़ॉलोअर्स में नंबर 1 चैनल। चैनलों की तुलना के लिए कैटेगरी पर क्लिक करें।')}</div>
        <div className="table-wrap" style={{ maxHeight: 'none' }}>
          <table>
            <thead><tr>
              <th>{tx(lang, 'Category', 'कैटेगरी')}</th><th className="n">{tx(lang, 'Channels', 'चैनल')}</th>
              {PLATS.map(x => <th key={x} style={{ borderBottom: `3px solid ${PLATFORM_COLOR[x]}` }}>{pName(x, lang)} #1</th>)}
            </tr></thead>
            <tbody>
              {cats.categories.map(c => (
                <tr key={c.group}>
                  <td><button className="link" style={{ padding: 0 }} onClick={() => pick(c.group)}><b>{c.group}</b></button></td>
                  <td className="n">{c.count}</td>
                  {PLATS.map(x => {
                    const L = c.leaders[x]?.followers;
                    return <td key={x}>{L ? <>{short(L.name)} <span className="muted small">{kVal('followers', L.value, lang)}</span></> : '–'}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
