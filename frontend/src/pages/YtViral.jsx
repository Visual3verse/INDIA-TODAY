import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useLang } from '../i18n.jsx';
import { tx } from '../components/Bits.jsx';
import { FMT, FMTS, dayLabel, num } from './YouTube.jsx';
import { downloadCsv, STable } from './YtTable.jsx';

/* Viral news: the big stories, who covered them first, when we covered them, and what we missed. */

const ST = {
  first: ['We were first', 'हम पहले', '#0F7B3F'],
  'on time': ['On time (within 2 h)', 'समय पर (2 घंटे में)', '#5FB98A'],
  late: ['Late (2 h+)', 'देर से (2 घंटे+)', '#C2410C'],
  missed: ['Missed', 'छूट गई', '#CB0F22'],
};
const when = (iso, lang) => { if (!iso) return '–'; const [d, t] = iso.split('T'); const [h, m] = t.split(':').map(Number); return `${dayLabel(d, lang)}, ${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const lagText = (h, lang) => (h === null || h === undefined ? '' : h < 1 ? tx(lang, `${Math.round(h * 60)} min after the first`, `पहले से ${Math.round(h * 60)} मिनट बाद`)
  : h < 48 ? tx(lang, `${h} h after the first`, `पहले से ${h} घंटे बाद`) : tx(lang, `${Math.round(h / 24)} days after the first`, `पहले से ${Math.round(h / 24)} दिन बाद`));

export default function ViralTab({ range, d, P }) {
  const { lang } = useLang();
  const [fs, setFs] = useState('');
  const [res, setRes] = useState(null);
  const [st, setSt] = useState('all');
  const [tp, setTp] = useState('');
  const [open, setOpen] = useState(null);
  const tn = Object.fromEntries((d.topic_names || []).map(([k, en, hi]) => [k, lang === 'hi' ? hi : en]));
  useEffect(() => { setRes(null); api(`/api/yt/viral?start=${range[0]}&end=${range[1]}&fmt=${fs}&channel=${encodeURIComponent(P)}`).then(setRes).catch(() => setRes({ empty: true })); }, [range, fs, P]);
  if (!res) return <div className="loading">{tx(lang, 'Finding the stories… (a few seconds)', 'खबरें ढूँढी जा रही हैं… (कुछ सेकंड)')}</div>;
  if (res.empty) return <p className="muted">{tx(lang, 'No videos in this period.', 'इस अवधि में कोई वीडियो नहीं।')}</p>;
  const S = res.summary;
  const list = res.stories.filter(x => (st === 'all' || x.status === st) && (!tp || x.topic === tp));
  const topics = [...new Set(res.stories.map(x => x.topic))];
  const csv = () => downloadCsv(`viral stories ${res.start} ${res.end}`, [
    { k: 'title', label: 'Story (biggest video)' }, { k: 'topic', label: 'Category' }, { k: 'place', label: 'Place' }, { k: 'channels_covering', label: 'Channels covering' },
    { k: 'first_channel', label: 'First channel' }, { k: 'first_ist', label: 'First (IST)' }, { k: 'our_first_ist', label: `${P} first (IST)` },
    { k: 'lag_hours', label: 'Our lag (hours)' }, { k: 'status', label: 'Status' }, { k: 'seed_views', label: 'Biggest video views' }, { k: 'url', label: 'Link' }],
    list.map(x => ({ ...x, topic: tn[x.topic] || x.topic })));
  return (
    <>
      <div className="fp-head" style={{ '--fc': '#CB0F22' }}>
        <div><div className="fp-kick">YouTube · {dayLabel(res.start, lang)} – {dayLabel(res.end, lang)} · IST</div><h2>{tx(lang, 'Viral news', 'वायरल खबरें')}</h2>
          <div className="fp-def">{tx(lang, 'The biggest stories of the period, who covered them first, when we did, and what we missed.', 'अवधि की सबसे बड़ी खबरें, किसने पहले कवर किया, हमने कब, और क्या छूटा।')}</div></div>
        <div className="fp-subs">{[['', tx(lang, 'All formats', 'सभी फ़ॉर्मेट')], ...FMTS.map(f => [f, lang === 'hi' ? FMT[f][1] : FMT[f][0]])].map(([k, l]) => <button key={k} aria-pressed={fs === k} onClick={() => setFs(k)}>{l}</button>)}</div>
      </div>

      <div className="vr-sum">
        <button className={'vr-t' + (st === 'all' ? ' on' : '')} onClick={() => setSt('all')}><span>{tx(lang, 'Stories found', 'खबरें मिलीं')}</span><b>{S.stories}</b><em>{tx(lang, 'covered by 2+ channels', '2+ चैनलों ने कवर की')}</em></button>
        <button className={'vr-t' + (st === 'all' ? '' : '')} onClick={() => setSt('all')}><span>{tx(lang, `${P} covered`, `${P} ने कवर की`)}</span><b>{S.covered}</b><em>{S.stories ? `${Math.round(S.covered / S.stories * 100)}%` : ''}</em></button>
        {Object.entries(ST).map(([k, [en, hi, c]]) => (
          <button key={k} className={'vr-t' + (st === k ? ' on' : '')} style={{ '--sc': c }} onClick={() => setSt(st === k ? 'all' : k)}>
            <span>{lang === 'hi' ? hi : en}</span><b>{k === 'on time' ? S.covered - S.first - S.late : S[k]}</b><em>{tx(lang, 'click to list', 'सूची के लिए क्लिक')}</em></button>
        ))}
      </div>

      <section className="sx-panel">
        <header className="sx-h"><h2>{st === 'missed' ? tx(lang, 'What we missed', 'हमसे क्या छूटा') : st === 'all' ? tx(lang, 'Stories, biggest first', 'खबरें, सबसे बड़ी पहले') : (lang === 'hi' ? ST[st][1] : ST[st][0])} · {list.length}</h2>
          <div className="row no-export" style={{ gap: 8 }}>
            <select className="sx-select" value={tp} onChange={e => setTp(e.target.value)}><option value="">{tx(lang, 'All categories', 'सभी कैटेगरी')}</option>{topics.map(t => <option key={t} value={t}>{tn[t] || t}</option>)}</select>
            <button className="png-b" onClick={csv}>⤓ CSV</button></div></header>
        <div className="vr-list">
          {list.map((x, i) => {
            const [sen, shi, sc] = ST[x.status];
            const isOpen = open === i;
            return (
              <div key={x.url} className="vr-story">
                <div className="vr-top" onClick={() => setOpen(isOpen ? null : i)}>
                  <span className="vr-badge" style={{ background: sc }}>{lang === 'hi' ? shi : sen}</span>
                  <div className="vr-main">
                    <a href={x.url} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}>{x.title}</a>
                    <div className="vr-meta">
                      <span>{tn[x.topic] || x.topic}</span>{x.place && <span>{x.place}</span>}
                      <span>{tx(lang, `${x.channels_covering} channels`, `${x.channels_covering} चैनल`)}</span>
                      <span>{tx(lang, 'biggest video', 'सबसे बड़ा वीडियो')} {num(x.seed_views)} · {x.seed_channel}</span>
                    </div>
                    <div className="vr-when">
                      <span><b>{tx(lang, 'First', 'सबसे पहले')}:</b> {x.first_channel} · {when(x.first_ist, lang)}</span>
                      <span className={x.ours ? '' : 'miss'}><b>{P}:</b> {x.ours ? `${when(x.our_first_ist, lang)}${x.lag_hours ? ` · ${lagText(x.lag_hours, lang)}` : ''}` : tx(lang, 'not covered', 'कवर नहीं की')}</span>
                    </div>
                  </div>
                  <span className="vr-more">{isOpen ? '▲' : '▼'}</span>
                </div>
                {isOpen && (
                  <STable className="ct vr-t2">
                    <thead><tr><th>{tx(lang, 'Order', 'क्रम')}</th><th>{tx(lang, 'Channel', 'चैनल')}</th><th>{tx(lang, 'First video (IST)', 'पहला वीडियो (IST)')}</th><th className="n">{tx(lang, 'Videos', 'वीडियो')}</th>
                      <th className="n">{tx(lang, 'Views', 'व्यूज़')}</th><th className="n">{tx(lang, 'Likes', 'लाइक')}</th><th className="n">{tx(lang, 'Comments', 'कमेंट')}</th><th>{tx(lang, 'Biggest video', 'सबसे बड़ा वीडियो')}</th></tr></thead>
                    <tbody>{x.channels.map((c, k) => (
                      <tr key={c.channel} className={c.channel === P ? 'ours' : ''}><td>{k + 1}</td><td className="ct-n"><b>{c.channel}</b></td><td>{when(c.first_ist, lang)}</td>
                        <td className="n">{c.videos}</td><td className="n">{num(c.views)}</td><td className="n">{num(c.likes)}</td><td className="n">{num(c.comments)}</td>
                        <td className="vr-tt"><a href={c.top_url} target="_blank" rel="noopener noreferrer">{c.top_title}</a> · {num(c.top_views)}</td></tr>
                    ))}</tbody>
                  </STable>
                )}
              </div>
            );
          })}
        </div>
      </section>
      <p className="sx-sub">{tx(lang, 'How stories are found: the file has no story field, so videos are grouped when their titles share at least two distinctive words (names, places, unusual words) within 3 days of the story’s biggest video. It is a close estimate: two stories that share two unusual words can be joined, and a story told in completely different words is not found. Times are when the first video was published, in IST.',
        'खबरें कैसे मिलती हैं: फ़ाइल में खबर का कॉलम नहीं, इसलिए जिन वीडियो के शीर्षक में कम से कम दो ख़ास शब्द (नाम, जगह, अलग शब्द) मिलते हैं और जो खबर के सबसे बड़े वीडियो के 3 दिन के अंदर हैं, वे एक खबर माने जाते हैं। यह नज़दीकी अनुमान है। समय पहले वीडियो के पब्लिश होने का है, IST में।')}</p>
    </>
  );
}
