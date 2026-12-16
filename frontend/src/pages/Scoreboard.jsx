import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { useLang } from '../i18n.jsx';
import { full, monthLabel, pct } from '../format.js';
import DownloadData from '../components/DownloadData.jsx';
import { savePng } from '../components/Charts.jsx';
import { Delta, MonthSelect, NoData, tx } from '../components/Bits.jsx';
import { PLATS, median, ranks } from '../analytics.js';
import { PLATFORM_COLOR, RED, kName, kVal, pName, short } from '../labels.js';
import { Rivals } from './Social.jsx';

/* Scoreboard: easy league tables. Every number is one channel's own value on one platform. No totals. */

const CORE4 = ['followers', 'engagement', 'views', 'posts'];
const MEDAL = ['🥇', '🥈', '🥉'];
const daysIn = iso => { const d = new Date(iso.slice(0, 10) + 'T00:00'); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); };
const pctChange = (v, pv) => (v === null || v === undefined || pv === null || pv === undefined || !pv ? null : Math.round((v - pv) / Math.abs(pv) * 1000) / 10);
const ratio = (a, b, f = 1) => (a === null || a === undefined || !b ? null : Math.round(a / b * f * 100) / 100);

/** League rows: competition ranking now and last month, change vs last month. */
function board(names, P, get, getPrev = () => null) {
  const cur = ranks(names, get), pr = ranks(names, getPrev);
  return names.map(n => {
    const v = get(n), pv = getPrev(n);
    return { name: n, primary: n === P, value: v, prev: pv, rank: cur.map[n] ?? null, prevRank: pr.map[n] ?? null, change: pctChange(v, pv) };
  }).filter(r => r.rank).sort((a, b) => a.rank - b.rank);
}

/* Video & reels measures per platform, from the Shareablee metrics. */
const VIDEO = {
  Facebook: [
    { id: 'count', en: 'Videos posted', hi: 'पोस्ट किए वीडियो', get: r => r['Native Video (Total) FB'] },
    { id: 'views', en: 'Video views', hi: 'वीडियो व्यूज़', get: r => r['Native Video Views (Lifetime Total) FB'] },
    { id: 'per', en: 'Views per video', hi: 'प्रति वीडियो व्यूज़', get: r => ratio(r['Native Video Views (Lifetime Total) FB'], r['Native Video (Total) FB']) },
    { id: 'share', en: 'Videos as % of posts', hi: 'पोस्ट में वीडियो %', pct: true, get: r => ratio(r['Native Video (Total) FB'], r['Posts (Total) FB'], 100) },
  ],
  Instagram: [
    { id: 'count', en: 'Reels posted', hi: 'पोस्ट की रील्स', get: r => r['Reels (Total) IG'] },
    { id: 'views', en: 'Reel views', hi: 'रील व्यूज़', get: r => r['Reel Views (Total)'] },
    { id: 'per', en: 'Views per reel', hi: 'प्रति रील व्यूज़', get: r => ratio(r['Reel Views (Total)'], r['Reels (Total) IG']) },
    { id: 'share', en: 'Reels as % of posts', hi: 'पोस्ट में रील्स %', pct: true, get: r => ratio(r['Reels (Total) IG'], r['Media (Total) IG'], 100) },
  ],
  Twitter: [
    { id: 'count', en: 'Video posts', hi: 'वीडियो पोस्ट', get: r => r['Video Posts (Total) X'] },
    { id: 'views', en: 'Video views', hi: 'वीडियो व्यूज़', get: r => r['Video Views (Total) X'] },
    { id: 'per', en: 'Views per video post', hi: 'प्रति वीडियो पोस्ट व्यूज़', get: r => ratio(r['Video Views (Total) X'], r['Video Posts (Total) X']) },
    { id: 'share', en: 'Videos as % of posts', hi: 'पोस्ट में वीडियो %', pct: true, get: r => ratio(r['Video Posts (Total) X'], r['Posts (Total) X'], 100) },
  ],
  YouTube: [
    { id: 'count', en: 'Videos posted', hi: 'पोस्ट किए वीडियो', get: r => r['Videos (Total) YouTube'] },
    { id: 'views', en: 'Video views', hi: 'वीडियो व्यूज़', get: r => r['Views (Total) YouTube'] },
    { id: 'per', en: 'Views per video', hi: 'प्रति वीडियो व्यूज़', get: r => ratio(r['Views (Total) YouTube'], r['Videos (Total) YouTube']) },
    { id: 'likes', en: 'Likes per video', hi: 'प्रति वीडियो लाइक', get: r => ratio(r['Likes (Total) YouTube'], r['Videos (Total) YouTube']) },
  ],
};

const SECTIONS = [
  ['league', 'League tables', 'लीग टेबल'],
  ['growth', 'Growth speed', 'बढ़त की रफ़्तार'],
  ['efficiency', 'Content efficiency', 'कंटेंट की असरदारी'],
  ['video', 'Video & reels', 'वीडियो और रील्स'],
  ['record', 'Best & worst months', 'सबसे अच्छे / खराब महीने'],
];

export default function Scoreboard({ meta, segKey }) {
  const { lang } = useLang();
  const [month, setMonth] = useState(null);
  const [model, setModel] = useState(null);
  const [on, setOn] = useState(null);
  const [p, setP] = useState('Instagram');
  const [sec, setSec] = useState('league');

  useEffect(() => { if (meta?.to) setMonth(m => m || meta.to); }, [meta]);
  useEffect(() => {
    if (!month) return;
    api(`/api/analysis/matrix?key=${segKey}&month=${month}`).then(m => {
      setModel(m);
      if (m.empty) return;
      setOn(prev => (prev && m.channels.every(n => n === m.primary || prev.has(n)) ? prev : new Set(m.channels.filter(n => n !== m.primary))));
    });
  }, [segKey, month]);

  const S = useMemo(() => {
    if (!model || model.empty || !on) return null;
    const P = model.primary;
    const names = model.channels.filter(n => n === P || on.has(n));
    const cur = (n, pp, k) => model.cur[n]?.[pp]?.[k] ?? null;
    const prev = (n, pp, k) => model.prev[n]?.[pp]?.[k] ?? null;
    const boards = {};
    PLATS.forEach(pp => { boards[pp] = {}; CORE4.forEach(k => { boards[pp][k] = board(names, P, n => cur(n, pp, k), n => prev(n, pp, k)); }); });
    return { P, names, cur, prev, boards };
  }, [model, on]);

  if (meta && !meta.months.length) return <NoData />;
  if (model?.empty) return <NoData />;
  if (!model || !S) return <div className="loading">…</div>;
  const { P } = S;
  if (!model.channels.includes(P)) return <div className="notice">{tx(lang, `${P} has no approved data in this month.`, `इस महीने ${P} का मंज़ूर डेटा नहीं है।`)}</div>;
  const segName = lang === 'hi' ? model.name_hi : model.name_en;
  const hasPrev = !!model.prev_month;

  const flat = () => S.names.flatMap(n => PLATS.flatMap(pp => CORE4.map(k => {
    const b = S.boards[pp][k].find(r => r.name === n);
    return { Month: model.month.slice(0, 7), Channel: n, Platform: pp, Measure: kName(k, 'en'), Value: b?.value ?? '', Rank: b?.rank ?? '',
      'Rank last month': b?.prevRank ?? '', 'Change %': b?.change ?? '' };
  })));

  return (
    <>
      <div className="banner">
        <div>
          <div className="banner-eyebrow">{tx(lang, 'India Today Group · Scoreboard', 'इंडिया टुडे ग्रुप · स्कोरबोर्ड')}</div>
          <h1 className="banner-title">{tx(lang, 'Social Media Analysis', 'सोशल मीडिया विश्लेषण')}</h1>
          <div className="banner-sub">
            <b>{short(P)}</b> {tx(lang, 'vs', 'बनाम')} {S.names.length - 1} {tx(lang, `${segName} competitors`, `${segName} प्रतिस्पर्धी`)} · {monthLabel(model.month, lang)}
            {hasPrev && <> · {tx(lang, 'arrows compare with', 'तीर तुलना करते हैं')} {monthLabel(model.prev_month, lang)}</>}
          </div>
        </div>
        <div className="actions banner-actions">
          <MonthSelect months={meta.months} value={month} onChange={setMonth} />
          <DownloadData name={`scoreboard_${short(P).replace(/[^a-z0-9]+/gi, '_')}`} rows={flat} />
          <a className="btn" href={`#/analysis/${segKey}`}>{tx(lang, 'Detailed analysis →', 'विस्तृत विश्लेषण →')}</a>
        </div>
      </div>

      <nav className="plattabs" aria-label="Comparison">
        {(meta.segments || []).map(s => (
          <a key={s.key} href={`#/scoreboard/${s.key}`} className={s.key === segKey ? 'on' : ''}>
            <i style={{ background: RED }} />{short(s.primary)}<span className="small" style={{ fontWeight: 600, opacity: 0.75 }}>{lang === 'hi' ? s.name_hi : s.name_en}</span>
          </a>
        ))}
      </nav>

      <Rivals model={model} on={on} setOn={setOn} />

      <Standings S={S} model={model} p={p} setP={setP} />

      {/* platform + section */}
      <nav className="plattabs" aria-label="Platform" style={{ marginTop: 20 }}>
        {PLATS.map(x => (
          <a key={x} href="#" onClick={e => { e.preventDefault(); setP(x); }} className={x === p ? 'on' : ''} style={{ '--pc': PLATFORM_COLOR[x] }}>
            <i />{pName(x, lang)}</a>
        ))}
      </nav>
      <div className="sectabs" role="tablist">
        {SECTIONS.map(([id, en, hi]) => (
          <button key={id} role="tab" aria-selected={sec === id} onClick={() => setSec(id)}>{lang === 'hi' ? hi : en}</button>
        ))}
      </div>

      {sec === 'league' && <LeagueSection S={S} p={p} />}
      {sec === 'growth' && <GrowthSection S={S} model={model} p={p} />}
      {sec === 'efficiency' && <EfficiencySection S={S} model={model} p={p} />}
      {sec === 'video' && <VideoSection S={S} model={model} p={p} />}
      {sec === 'record' && <RecordSection S={S} model={model} p={p} />}
    </>
  );
}

/* ---------------- building blocks ---------------- */

function Move({ rank, prevRank }) {
  if (!prevRank || !rank) return <span className="mv none">·</span>;
  const d = prevRank - rank;
  if (d > 0) return <span className="mv up" title={`was #${prevRank}`}>▲{d}</span>;
  if (d < 0) return <span className="mv down" title={`was #${prevRank}`}>▼{-d}</span>;
  return <span className="mv same" title={`was #${prevRank}`}>=</span>;
}

function Pos({ rank }) {
  return rank && rank <= 3 ? <span className="medal" aria-label={`#${rank}`}>{MEDAL[rank - 1]}</span> : <span className="lg-num">{rank || '–'}</span>;
}

/** A league table: position, move since last month, channel with a bar, value, change. Our row in red. */
function League({ title, sub, rows, fmt, tint, limit = 10, showChange = true, plain = false }) {
  const { lang } = useLang();
  const ref = useRef(null);
  const [all, setAll] = useState(false);
  const ranked = rows.filter(r => r.value !== null && r.value !== undefined);
  const max = Math.max(1e-9, ...ranked.map(r => Math.abs(r.value)));
  const us = ranked.find(r => r.primary);
  const shown = all ? ranked : ranked.slice(0, limit);
  const gap = !all && us && !shown.includes(us);
  const row = r => (
    <tr key={r.name} className={r.primary ? 'ours' : ''}>
      <td className="lg-pos"><Pos rank={r.rank} /></td>
      <td className="lg-move"><Move rank={r.rank} prevRank={r.prevRank} /></td>
      <td className="lg-name">
        <span>{short(r.name)}</span>
        <div className="lg-bar"><i style={{ width: `${Math.max(2, Math.abs(r.value) / max * 100)}%`, background: r.primary ? RED : tint }} /></div>
      </td>
      <td className="lg-val" title={full(r.value)}>{fmt(r.value)}</td>
      {showChange && <td className="lg-chg">{r.change !== null && r.change !== undefined ? <Delta v={r.change} /> : ''}</td>}
    </tr>
  );
  return (
    <div className="card league" ref={ref}>
      <div className="card-head">
        <div><h3>{title}</h3>{sub && <div className="card-sub">{sub}</div>}</div>
        <button className="btn small ghost no-export" onClick={() => savePng(ref.current, title)} title={tx(lang, 'Download as picture', 'तस्वीर डाउनलोड करें')}>⤓ PNG</button>
      </div>
      {us && (
        <div className="lg-us">
          <Pos rank={us.rank} /> <b>{short(us.name)}</b> {tx(lang, `is #${us.rank} of ${ranked.length}`, `${ranked.length} में #${us.rank}`)}
          {plain
            ? <span className="muted"> · {us.rank > 1 && ranked[0] ? `#1 ${short(ranked[0].name)}: ${fmt(ranked[0].value)} · ${tx(lang, 'us', 'हम')}: ${fmt(us.value)}`
              : ranked[1] ? `#2 ${short(ranked[1].name)}: ${fmt(ranked[1].value)}` : ''}</span>
            : <>
              {us.rank > 1 && ranked[0] && <span className="muted"> · {tx(lang, `#1 ${short(ranked[0].name)} has ${ratioText(ranked[0].value, us.value)}`, `#1 ${short(ranked[0].name)} के पास ${ratioText(ranked[0].value, us.value)}`)}</span>}
              {us.rank === 1 && ranked[1] && <span className="muted"> · {tx(lang, `${ratioText(us.value, ranked[1].value)} of #2 ${short(ranked[1].name)}`, `#2 ${short(ranked[1].name)} का ${ratioText(us.value, ranked[1].value)}`)}</span>}
            </>}
        </div>
      )}
      {ranked.length ? (
        <table className="lg"><tbody>
          {shown.map(row)}
          {gap && <><tr className="lg-gap"><td colSpan={showChange ? 5 : 4}>⋯</td></tr>{row(us)}</>}
        </tbody></table>
      ) : <p className="muted">{tx(lang, 'No data.', 'डेटा नहीं।')}</p>}
      {ranked.length > limit && (
        <button className="link no-export" style={{ marginTop: 6 }} onClick={() => setAll(a => !a)}>
          {all ? tx(lang, `Show top ${limit}`, `टॉप ${limit} दिखाएँ`) : tx(lang, `Show all ${ranked.length}`, `सभी ${ranked.length} दिखाएँ`)}</button>
      )}
    </div>
  );
}

/** "2.6× ours" style: how many times bigger, or the % more when close. */
function ratioText(a, b) {
  if (a === null || b === null || b === undefined || !b || a < 0 || b < 0) return '–';
  const x = a / b;
  return x >= 1.95 ? `${x >= 10 ? Math.round(x) : Math.round(x * 10) / 10}×` : `+${Math.round((x - 1) * 1000) / 10}%`;
}

/* ---------------- medal standings (all platforms at once) ---------------- */

function Standings({ S, model, p, setP }) {
  const { lang } = useLang();
  const ref = useRef(null);
  const cells = PLATS.map(pp => CORE4.map(k => ({ pp, k, r: S.boards[pp][k].find(x => x.primary), of: S.boards[pp][k].length })));
  const all = cells.flat().filter(c => c.r);
  const gold = all.filter(c => c.r.rank === 1).length, silver = all.filter(c => c.r.rank === 2).length, bronze = all.filter(c => c.r.rank === 3).length;
  const up = all.filter(c => c.r.prevRank && c.r.rank < c.r.prevRank).length, down = all.filter(c => c.r.prevRank && c.r.rank > c.r.prevRank).length;
  return (
    <div className="card" ref={ref}>
      <div className="card-head">
        <div>
          <h3>{tx(lang, `${short(S.P)} medal table`, `${short(S.P)} मेडल टेबल`)}</h3>
          <div className="card-sub">{tx(lang, 'Our position on every platform and measure. Click a platform to open its league tables.',
            'हर प्लेटफ़ॉर्म और पैमाने पर हमारी जगह। लीग टेबल देखने के लिए प्लेटफ़ॉर्म पर क्लिक करें।')}</div>
        </div>
        <button className="btn small ghost no-export" onClick={() => savePng(ref.current, 'medal table')}>⤓ PNG</button>
      </div>
      <div className="medal-sum">
        <div><span className="medal big">🥇</span><b>{gold}</b><small>{tx(lang, 'first places', 'पहले स्थान')}</small></div>
        <div><span className="medal big">🥈</span><b>{silver}</b><small>{tx(lang, 'second', 'दूसरे')}</small></div>
        <div><span className="medal big">🥉</span><b>{bronze}</b><small>{tx(lang, 'third', 'तीसरे')}</small></div>
        <div className="sep" />
        <div><span className="mv up big">▲</span><b>{up}</b><small>{tx(lang, 'moved up', 'ऊपर गए')}</small></div>
        <div><span className="mv down big">▼</span><b>{down}</b><small>{tx(lang, 'moved down', 'नीचे गए')}</small></div>
        <div className="muted small" style={{ alignSelf: 'center' }}>{tx(lang, `out of ${all.length} positions`, `${all.length} स्थानों में से`)}</div>
      </div>
      <div className="table-wrap" style={{ maxHeight: 'none', border: 0 }}>
        <table className="standings">
          <thead><tr><th></th>{CORE4.map(k => <th key={k}>{kName(k, lang)}</th>)}</tr></thead>
          <tbody>
            {PLATS.map((pp, i) => (
              <tr key={pp} className={pp === p ? 'sel' : ''} onClick={() => setP(pp)} style={{ cursor: 'pointer' }}>
                <th style={{ borderLeft: `5px solid ${PLATFORM_COLOR[pp]}` }}>{pName(pp, lang)}</th>
                {cells[i].map(({ k, r, of }) => (
                  <td key={k}>
                    {r ? <div className="st-cell">
                      <Pos rank={r.rank} />
                      <div>
                        <div className="st-val">{kVal(k, r.value, lang)} <Move rank={r.rank} prevRank={r.prevRank} /></div>
                        <div className="muted small">{tx(lang, `#${r.rank} of ${of}`, `${of} में #${r.rank}`)}</div>
                      </div>
                    </div> : <span className="muted">–</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------------- sections (one platform) ---------------- */

function LeagueSection({ S, p }) {
  const { lang } = useLang();
  const T = PLATFORM_COLOR[p];
  return (
    <div className="grid g2">
      {CORE4.map(k => (
        <League key={k} title={`${pName(p, lang)} · ${kName(k, lang)}`} rows={S.boards[p][k]} tint={T} fmt={v => kVal(k, v, lang)} />
      ))}
    </div>
  );
}

function GrowthSection({ S, model, p }) {
  const { lang } = useLang();
  const T = PLATFORM_COLOR[p];
  if (!model.prev_month) return <TwoMonths />;
  const gain = n => { const a = S.cur(n, p, 'followers'), b = S.prev(n, p, 'followers'); return a !== null && b !== null ? a - b : null; };
  const grow = k => n => pctChange(S.cur(n, p, k), S.prev(n, p, k));
  const signed = v => (v === null ? '–' : `${v > 0 ? '+' : ''}${kVal('followers', v, lang)}`);
  return (
    <>
      <CatchUp S={S} model={model} p={p} gain={gain} />
      <div className="grid g2" style={{ marginTop: 16 }}>
        <League title={tx(lang, `${pName(p, lang)} · followers gained`, `${pName(p, lang)} · नए फ़ॉलोअर्स`)}
          sub={tx(lang, `New followers in ${monthLabel(model.month, lang)} (followers now minus last month).`, `${monthLabel(model.month, lang)} में नए फ़ॉलोअर्स (अब के फ़ॉलोअर्स − पिछले महीने)।`)}
          rows={board(S.names, S.P, gain)} tint={T} fmt={signed} showChange={false} plain />
        <League title={tx(lang, `${pName(p, lang)} · follower growth %`, `${pName(p, lang)} · फ़ॉलोअर बढ़त %`)}
          sub={tx(lang, 'Growth relative to size, so small and big channels compare fairly.', 'आकार के हिसाब से बढ़त, ताकि छोटे और बड़े चैनलों की बराबर तुलना हो।')}
          rows={board(S.names, S.P, grow('followers'))} tint={T} fmt={v => pct(v)} showChange={false} plain />
        <League title={tx(lang, `${pName(p, lang)} · engagement change %`, `${pName(p, lang)} · एंगेजमेंट बदलाव %`)}
          rows={board(S.names, S.P, grow('engagement'))} tint={T} fmt={v => pct(v)} showChange={false} plain />
        <League title={tx(lang, `${pName(p, lang)} · video views change %`, `${pName(p, lang)} · वीडियो व्यूज़ बदलाव %`)}
          rows={board(S.names, S.P, grow('views'))} tint={T} fmt={v => pct(v)} showChange={false} plain />
      </div>
    </>
  );
}

/** Who is catching us, whom we are catching: gap in followers and months to close it at this month's speed. */
function CatchUp({ S, model, p, gain }) {
  const { lang } = useLang();
  const P = S.P, us = S.cur(P, p, 'followers'), ug = gain(P);
  if (us === null || ug === null) return null;
  const others = S.names.filter(n => n !== P && S.cur(n, p, 'followers') !== null && gain(n) !== null);
  const ahead = others.filter(n => S.cur(n, p, 'followers') > us).sort((a, b) => S.cur(a, p, 'followers') - S.cur(b, p, 'followers')).slice(0, 3);
  const behind = others.filter(n => S.cur(n, p, 'followers') <= us).sort((a, b) => S.cur(b, p, 'followers') - S.cur(a, p, 'followers')).slice(0, 3);
  const card = (n, isAhead) => {
    const them = S.cur(n, p, 'followers'), tg = gain(n), gap = Math.abs(them - us);
    const closing = isAhead ? ug - tg : tg - ug;          // followers per month the gap shrinks by
    const months = closing > 0 ? Math.ceil(gap / closing) : null;
    const far = months !== null && months > 36;
    const good = isAhead ? closing > 0 : (closing <= 0 || far);
    return (
      <div key={n} className={'cu ' + (good ? 'good' : 'bad')}>
        <div className="cu-name">{short(n)}</div>
        <div className="cu-gap">{isAhead ? tx(lang, `${kVal('followers', gap, lang)} ahead of us`, `हमसे ${kVal('followers', gap, lang)} आगे`) : tx(lang, `${kVal('followers', gap, lang)} behind us`, `हमसे ${kVal('followers', gap, lang)} पीछे`)}</div>
        <div className="muted small">{tx(lang, `They gained ${kVal('followers', tg, lang)} · we gained ${kVal('followers', ug, lang)}`, `उन्होंने ${kVal('followers', tg, lang)} जोड़े · हमने ${kVal('followers', ug, lang)}`)}</div>
        <div className="cu-verdict">
          {isAhead
            ? (far ? tx(lang, 'Closing slowly: not within 3 years at this speed', 'धीरे-धीरे पास: इस रफ़्तार से 3 साल में नहीं') : months ? tx(lang, `At this speed we pass them in ~${months} month${months > 1 ? 's' : ''}`, `इस रफ़्तार से ~${months} महीने में हम आगे`) : tx(lang, 'Gap is growing', 'अंतर बढ़ रहा है'))
            : (far ? tx(lang, 'Safe for now: they would need over 3 years at this speed', 'अभी सुरक्षित: इस रफ़्तार से उन्हें 3 साल से ज़्यादा लगेंगे') : months ? tx(lang, `At this speed they pass us in ~${months} month${months > 1 ? 's' : ''}`, `इस रफ़्तार से ~${months} महीने में वे आगे`) : tx(lang, 'Our lead is growing', 'हमारी बढ़त बढ़ रही है'))}
        </div>
      </div>
    );
  };
  return (
    <div className="card">
      <h3>{tx(lang, `${pName(p, lang)} followers · catching up`, `${pName(p, lang)} फ़ॉलोअर्स · कौन किसे पकड़ रहा है`)}</h3>
      <div className="card-sub">{tx(lang, `Channels just above and just below ${short(P)}. "Months" assumes this month's follower gains continue.`,
        `${short(P)} से ठीक ऊपर और ठीक नीचे के चैनल। "महीने" मानते हैं कि इस महीने जैसी बढ़त जारी रहेगी।`)}</div>
      <div className="grid g2">
        <div><div className="field" style={{ marginBottom: 6 }}>{tx(lang, 'Ahead of us', 'हमसे आगे')}</div>
          <div className="cu-list">{ahead.length ? ahead.map(n => card(n, true)) : <div className="cu good"><div className="cu-name">🥇 {tx(lang, 'Nobody: we are #1', 'कोई नहीं: हम नंबर 1')}</div></div>}</div></div>
        <div><div className="field" style={{ marginBottom: 6 }}>{tx(lang, 'Behind us', 'हमसे पीछे')}</div>
          <div className="cu-list">{behind.length ? behind.map(n => card(n, false)) : <span className="muted">–</span>}</div></div>
      </div>
    </div>
  );
}

function EfficiencySection({ S, model, p }) {
  const { lang } = useLang();
  const T = PLATFORM_COLOR[p];
  const perDay = (get, iso) => n => { const v = get(n); return v === null || !iso ? null : Math.round(v / daysIn(iso) * 10) / 10; };
  const ppd = board(S.names, S.P, perDay(n => S.cur(n, p, 'posts'), model.month), perDay(n => S.prev(n, p, 'posts'), model.prev_month));
  const epp = board(S.names, S.P, n => S.cur(n, p, 'eng_per_post'), n => S.prev(n, p, 'eng_per_post'));
  const usV = ppd.find(r => r.primary), usE = epp.find(r => r.primary);
  const medV = median(ppd.filter(r => !r.primary).map(r => r.value)), medE = median(epp.filter(r => !r.primary).map(r => r.value));
  let verdict = null;
  if (usV && usE && medV !== null && medE !== null) {
    const more = usV.value >= medV, better = usE.value >= medE;
    verdict = more && better ? ['good', tx(lang, 'We post more AND each post earns more than the typical rival. Strong position.', 'हम ज़्यादा पोस्ट करते हैं और हर पोस्ट ज़्यादा कमाती है। मज़बूत स्थिति।')]
      : more && !better ? ['bad', tx(lang, 'We post more than the typical rival, but each post earns less. Fewer, stronger posts could help.', 'हम ज़्यादा पोस्ट करते हैं, पर हर पोस्ट कम कमाती है। कम पर बेहतर पोस्ट मदद कर सकती हैं।')]
        : !more && better ? ['good', tx(lang, 'Our posts earn more than the typical rival, but we post less. More posts could pay off.', 'हमारी पोस्ट ज़्यादा कमाती हैं, पर हम कम पोस्ट करते हैं। ज़्यादा पोस्ट से फ़ायदा हो सकता है।')]
          : ['bad', tx(lang, 'We post less and each post earns less than the typical rival.', 'हम कम पोस्ट करते हैं और हर पोस्ट भी कम कमाती है।')];
  }
  return (
    <>
      {verdict && (
        <div className={'verdict ' + verdict[0]}>
          <div className="verdict-nums">
            <div><small>{tx(lang, 'Posts per day', 'प्रति दिन पोस्ट')}</small><b>{usV.value}</b><span className="muted small">{tx(lang, `typical rival ${medV}`, `आम प्रतिस्पर्धी ${medV}`)}</span></div>
            <div><small>{kName('eng_per_post', lang)}</small><b>{kVal('eng_per_post', usE.value, lang)}</b><span className="muted small">{tx(lang, `typical rival ${kVal('eng_per_post', medE, lang)}`, `आम प्रतिस्पर्धी ${kVal('eng_per_post', medE, lang)}`)}</span></div>
          </div>
          <p>{verdict[1]}</p>
        </div>
      )}
      <div className="grid g2" style={{ marginTop: 16 }}>
        <League title={`${pName(p, lang)} · ${kName('eng_per_post', lang)}`} rows={epp} tint={T} fmt={v => kVal('eng_per_post', v, lang)} />
        <League title={`${pName(p, lang)} · ${kName('views_per_post', lang)}`} rows={board(S.names, S.P, n => S.cur(n, p, 'views_per_post'), n => S.prev(n, p, 'views_per_post'))} tint={T} fmt={v => kVal('views_per_post', v, lang)} />
        <League title={`${pName(p, lang)} · ${kName('eng_rate', lang)}`} sub={tx(lang, 'How active each audience is, whatever its size.', 'हर ऑडियंस कितनी सक्रिय है, आकार चाहे जो हो।')}
          rows={board(S.names, S.P, n => S.cur(n, p, 'eng_rate'), n => S.prev(n, p, 'eng_rate'))} tint={T} fmt={v => kVal('eng_rate', v, lang)} />
        <League title={tx(lang, `${pName(p, lang)} · posts per day`, `${pName(p, lang)} · प्रति दिन पोस्ट`)} sub={tx(lang, 'Posts in the month divided by its days.', 'महीने की पोस्ट ÷ दिन।')}
          rows={ppd} tint={T} fmt={v => (v === null ? '–' : v.toLocaleString('en-US', { maximumFractionDigits: 1 }))} />
      </div>
    </>
  );
}

function VideoSection({ S, model, p }) {
  const { lang } = useLang();
  const T = PLATFORM_COLOR[p];
  const raw = (n, src) => src?.[n] || {};
  return (
    <div className="grid g2">
      {VIDEO[p].map(m => (
        <League key={m.id} title={`${pName(p, lang)} · ${lang === 'hi' ? m.hi : m.en}`}
          rows={board(S.names, S.P, n => m.get(raw(n, model.raw)) ?? null, n => (model.raw_prev ? m.get(raw(n, model.raw_prev)) ?? null : null))}
          tint={T} plain={!!m.pct} fmt={v => (v === null ? '–' : m.pct ? `${Math.round(v * 10) / 10}%` : kVal('views_per_post', v, lang))} />
      ))}
    </div>
  );
}

/** Best and worst months for us, months at #1, and our win–loss record against each rival. */
function RecordSection({ S, model, p }) {
  const { lang } = useLang();
  const ref = useRef(null);
  const months = model.months;
  const h = (n, k, i) => model.history[n]?.[p]?.[k]?.[i] ?? null;
  const rows = CORE4.map(k => {
    const vals = months.map((m, i) => ({ m, v: h(S.P, k, i), r: ranks(S.names, n => h(n, k, i)).map[S.P] ?? null })).filter(x => x.v !== null);
    if (!vals.length) return { k };
    const best = vals.reduce((a, b) => (b.v > a.v ? b : a)), worst = vals.reduce((a, b) => (b.v < a.v ? b : a));
    let streak = 0;
    for (let i = vals.length - 1; i >= 0 && vals[i].r === 1; i--) streak++;
    return { k, best, worst, top: vals.filter(x => x.r === 1).length, n: vals.length, streak, bestRank: Math.min(...vals.map(x => x.r || 99)) };
  });
  // win–loss record: every month × main measure, us against each rival
  const rec = S.names.filter(n => n !== S.P).map(n => {
    let w = 0, l = 0;
    months.forEach((_, i) => CORE4.forEach(k => {
      const a = h(S.P, k, i), b = h(n, k, i);
      if (a === null || b === null) return;
      if (a > b) w++; else if (a < b) l++;
    }));
    return { name: n, w, l };
  }).filter(r => r.w + r.l).sort((a, b) => b.l - a.l || a.w - b.w);
  return (
    <>
      {months.length < 2 && <div className="notice small" style={{ marginBottom: 12 }}>{tx(lang, 'Only one approved month so far: best and worst become meaningful as more months are approved.', 'अभी एक ही मंज़ूर महीना: ज़्यादा महीने मंज़ूर होने पर सबसे अच्छा/खराब महीना मायने रखेगा।')}</div>}
      <div className="grid g2">
        <div className="card" ref={ref}>
          <div className="card-head">
            <div><h3>{tx(lang, `${short(S.P)} on ${pName(p, lang)}: best & worst months`, `${pName(p, lang)} पर ${short(S.P)}: सबसे अच्छे / खराब महीने`)}</h3>
              <div className="card-sub">{tx(lang, `Across ${months.length} approved month${months.length > 1 ? 's' : ''}.`, `${months.length} मंज़ूर महीनों में।`)}</div></div>
            <button className="btn small ghost no-export" onClick={() => savePng(ref.current, 'best and worst months')}>⤓ PNG</button>
          </div>
          <div className="table-wrap" style={{ maxHeight: 'none' }}>
            <table>
              <thead><tr><th>{tx(lang, 'Measure', 'पैमाना')}</th><th>{tx(lang, 'Best month', 'सबसे अच्छा महीना')}</th><th>{tx(lang, 'Worst month', 'सबसे खराब महीना')}</th>
                <th className="n">{tx(lang, 'Months at #1', '#1 पर महीने')}</th><th className="n">{tx(lang, '#1 streak', '#1 लगातार')}</th></tr></thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.k}>
                    <td><b>{kName(r.k, lang)}</b></td>
                    <td>{r.best ? <><span className="good-t">▲ {monthLabel(r.best.m, lang)}</span><div className="muted small">{kVal(r.k, r.best.v, lang)} · #{r.best.r}</div></> : '–'}</td>
                    <td>{r.worst ? <><span className="bad-t">▼ {monthLabel(r.worst.m, lang)}</span><div className="muted small">{kVal(r.k, r.worst.v, lang)} · #{r.worst.r}</div></> : '–'}</td>
                    <td className="n">{r.n ? <><b>{r.top}</b> <span className="muted small">/ {r.n}</span></> : '–'}</td>
                    <td className="n">{r.streak ? <span>🔥 {r.streak}</span> : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <Record rec={rec} P={S.P} p={p} months={months.length} />
      </div>
    </>
  );
}

function Record({ rec, P, p, months }) {
  const { lang } = useLang();
  const ref = useRef(null);
  return (
    <div className="card" ref={ref}>
      <div className="card-head">
        <div><h3>{tx(lang, `${short(P)} vs each rival · ${pName(p, lang)}`, `${short(P)} बनाम हर प्रतिस्पर्धी · ${pName(p, lang)}`)}</h3>
          <div className="card-sub">{tx(lang, `Win–loss record: each month × followers, engagement, video views, posts (${months} month${months > 1 ? 's' : ''}). Toughest rivals first.`,
            `जीत–हार: हर महीना × फ़ॉलोअर्स, एंगेजमेंट, वीडियो व्यूज़, पोस्ट (${months} महीने)। सबसे कड़े प्रतिस्पर्धी पहले।`)}</div></div>
        <button className="btn small ghost no-export" onClick={() => savePng(ref.current, 'win loss record')}>⤓ PNG</button>
      </div>
      <table className="lg"><tbody>
        {rec.map(r => {
          const t = r.w + r.l, wp = Math.round(r.w / t * 100);
          return (
            <tr key={r.name}>
              <td className="lg-name"><span>{short(r.name)}</span>
                <div className="wl"><i className="w" style={{ width: `${wp}%` }} /><i className="l" style={{ width: `${100 - wp}%` }} /></div></td>
              <td className="lg-val"><span className="good-t">{r.w}W</span> – <span className="bad-t">{r.l}L</span></td>
              <td className="lg-chg">{r.l === 0 ? '✅' : r.w === 0 ? '❌' : `${wp}%`}</td>
            </tr>
          );
        })}
      </tbody></table>
      <div className="chart-legend" style={{ marginTop: 8 }}>
        <span><i style={{ background: 'var(--green)' }} />{tx(lang, 'We win', 'हम जीते')}</span><span><i style={{ background: '#111' }} />{tx(lang, 'They win', 'वे जीते')}</span>
      </div>
    </div>
  );
}

function TwoMonths() {
  const { lang } = useLang();
  return <div className="notice">{tx(lang, 'Growth needs two approved months. Approve the previous month too to see who is growing faster.',
    'बढ़त के लिए दो मंज़ूर महीने चाहिए। कौन तेज़ बढ़ रहा है देखने के लिए पिछला महीना भी मंज़ूर करें।')}</div>;
}
