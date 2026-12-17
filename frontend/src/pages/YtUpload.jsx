import React, { useEffect, useRef, useState } from 'react';
import { STable } from './YtTable.jsx';
import { api } from '../api.js';
import { useLang } from '../i18n.jsx';
import { dateTime } from '../format.js';
import Confirm from '../components/Confirm.jsx';
import { tx } from '../components/Bits.jsx';
import { YtLogo, dayLabel } from './YouTube.jsx';

/** Upload the YouTube content file: one sheet per channel, one row per video. Nothing else to do. */
export default function YtUpload() {
  const { lang } = useLang();
  const [busy, setBusy] = useState(false);
  const [secs, setSecs] = useState(0);
  const [err, setErr] = useState('');
  const [res, setRes] = useState(null);
  const [list, setList] = useState(null);
  const [del, setDel] = useState(null);
  const [over, setOver] = useState(false);
  const [view, setView] = useState('');            // upload id the data viewer is limited to ('' = all)
  const fileRef = useRef();
  const load = () => api('/api/yt/uploads').then(setList).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!busy) return;
    setSecs(0);
    const t = setInterval(() => setSecs(s => s + 1), 1000);
    return () => clearInterval(t);
  }, [busy]);

  const upload = async f => {
    if (!f || busy) return;
    setBusy(true); setErr(''); setRes(null);
    const fd = new FormData();
    fd.append('file', f);
    try { setRes(await api('/api/yt/upload', { method: 'POST', body: fd })); load(); }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  };
  const remove = async () => {
    setBusy(true);
    try { await api(`/api/yt/uploads/${del.id}`, { method: 'DELETE' }); setDel(null); setRes(null); load(); }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };
  const range = u => `${dayLabel(u.from, lang)} – ${dayLabel(u.to, lang, { day: 'numeric', month: 'short', year: 'numeric' })}`;

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">{tx(lang, 'Data', 'डेटा')}</div>
          <h1 className="row" style={{ gap: 12, alignItems: 'center' }}><YtLogo size={30} /> {tx(lang, 'Upload YouTube data', 'यूट्यूब डेटा अपलोड करें')}</h1>
          <p>{tx(lang, 'The YouTube content Excel file: one sheet per channel, one row per video. The analysis updates straight away. Uploading a newer file for the same videos updates their views.',
            'यूट्यूब कंटेंट एक्सेल फ़ाइल: हर चैनल की एक शीट, हर वीडियो की एक पंक्ति। विश्लेषण तुरंत अपडेट होगा। उन्हीं वीडियो की नई फ़ाइल अपलोड करने पर उनके व्यूज़ अपडेट होंगे।')}</p>
        </div>
      </div>

      <input type="file" accept=".xlsx,.xlsm" hidden ref={fileRef} onChange={e => upload(e.target.files[0])} />
      <div className={'drop' + (over ? ' over' : '')} role="button" tabIndex={0}
        onClick={() => !busy && fileRef.current.click()}
        onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && !busy && fileRef.current.click()}
        onDragOver={e => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files[0]); }}>
        <div>
          <YtLogo size={30} />
          <strong style={{ marginTop: 10 }}>{busy ? tx(lang, `Reading the file… ${secs}s`, `फ़ाइल पढ़ी जा रही है… ${secs} सेकंड`) : tx(lang, 'Drop the YouTube Excel file here', 'यूट्यूब एक्सेल फ़ाइल यहाँ छोड़ें')}</strong>
          <span className="muted">{busy ? tx(lang, 'A big file (≈150,000 videos) takes about a minute. Keep this page open.', 'बड़ी फ़ाइल (≈1.5 लाख वीडियो) में लगभग एक मिनट लगता है। यह पेज खुला रखें।') : tx(lang, 'or click to choose it', 'या चुनने के लिए क्लिक करें')}</span>
          <div className="muted small" style={{ marginTop: 10 }}>{tx(lang, 'Needed columns: Property, Link to post, Total Video Views, Date Published (UTC). Likes, Comments, Video Length, Audience and Title are used when present.',
            'ज़रूरी कॉलम: Property, Link to post, Total Video Views, Date Published (UTC)। Likes, Comments, Video Length, Audience और Title हों तो इस्तेमाल होते हैं।')}</div>
        </div>
      </div>
      {err && <p className="msg err">{err}</p>}

      {res && (
        <div className="card" style={{ borderTop: `3px solid var(--green)`, marginTop: 16 }}>
          <div className="card-head" style={{ alignItems: 'center' }}>
            <div>
              <h2 style={{ margin: 0 }}>✓ {tx(lang, `${res.videos.toLocaleString('en-US')} videos from ${res.channels.length} channels`, `${res.channels.length} चैनलों के ${res.videos.toLocaleString('en-US')} वीडियो`)}</h2>
              <div className="muted small">{res.filename} · {range(res)} · {tx(lang, 'India time', 'भारतीय समय')}
                {res.replaced > 0 && <> · {tx(lang, `${res.replaced.toLocaleString('en-US')} were already stored and are now updated`, `${res.replaced.toLocaleString('en-US')} पहले से थे, अब अपडेट`)}</>}</div>
              {res.skipped_sheets?.length > 0 && <div className="small warn-t">{tx(lang, 'Skipped sheets (columns missing): ', 'छोड़ी गई शीट (कॉलम नहीं): ')}{res.skipped_sheets.join(', ')}</div>}
            </div>
            <a className="btn primary" href="#/youtube">{tx(lang, 'Open YouTube analysis →', 'यूट्यूब विश्लेषण खोलें →')}</a>
          </div>
          <div className="table-wrap" style={{ maxHeight: 'none' }}>
            <STable>
              <thead><tr><th>{tx(lang, 'Channel', 'चैनल')}</th><th className="n">{tx(lang, 'Videos', 'वीडियो')}</th><th>{tx(lang, 'From', 'से')}</th><th>{tx(lang, 'To', 'तक')}</th></tr></thead>
              <tbody>{res.channels.map(c => <tr key={c.name}><td><b>{c.name}</b></td><td className="n">{c.videos.toLocaleString('en-US')}</td><td>{dayLabel(c.from, lang)}</td><td>{dayLabel(c.to, lang)}</td></tr>)}</tbody>
            </STable>
          </div>
        </div>
      )}

      <div className="card" style={{ marginTop: 16 }}>
        <h3>{tx(lang, 'Uploaded files', 'अपलोड की गई फ़ाइलें')}</h3>
        {del && <Confirm busy={busy} question={tx(lang, `Delete "${del.filename}"?`, `"${del.filename}" हटाएँ?`)}
          detail={tx(lang, `Its ${del.stored.toLocaleString('en-US')} stored videos are removed from the analysis. This cannot be undone.`, `इसके ${del.stored.toLocaleString('en-US')} वीडियो विश्लेषण से हट जाएँगे। यह वापस नहीं होगा।`)}
          onConfirm={remove} onCancel={() => setDel(null)} />}
        {!list ? <div className="loading">…</div> : !list.length ? <p className="muted">{tx(lang, 'Nothing uploaded yet.', 'अभी कुछ अपलोड नहीं हुआ।')}</p> : (
          <div className="table-wrap" style={{ maxHeight: 'none' }}>
            <STable>
              <thead><tr><th>{tx(lang, 'File', 'फ़ाइल')}</th><th>{tx(lang, 'Dates', 'तारीख़ें')}</th><th className="n">{tx(lang, 'Channels', 'चैनल')}</th>
                <th className="n">{tx(lang, 'Videos in use', 'इस्तेमाल में वीडियो')}</th><th>{tx(lang, 'Uploaded', 'अपलोड')}</th><th></th></tr></thead>
              <tbody>{list.map(u => (
                <tr key={u.id}>
                  <td><b>{u.filename}</b></td><td>{range(u)}</td><td className="n">{u.channels.length}</td>
                  <td className="n" title={tx(lang, 'Videos later replaced by a newer file are counted there', 'जो वीडियो नई फ़ाइल से बदले गए, वे वहाँ गिने जाते हैं')}>{u.stored.toLocaleString('en-US')}</td>
                  <td className="small">{u.created_at ? dateTime(u.created_at, lang) : ''}</td>
                  <td className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                    <button className="btn small" onClick={() => { setView(u.id); document.getElementById('data-in-use')?.scrollIntoView({ behavior: 'smooth' }); }}>{tx(lang, 'View data', 'डेटा देखें')}</button>
                    <button className="btn small ghost" onClick={() => setDel(u)}>{tx(lang, 'Delete', 'हटाएँ')}</button></td>
                </tr>
              ))}</tbody>
            </STable>
          </div>
        )}
      </div>

      {list?.length > 0 && <ShortsCheck />}
      {list?.length > 0 && <DataInUse key={view + ':' + (list?.length || 0)} uploads={list} upload0={view} />}
    </>
  );
}

const FMTN = { short: ['Short', 'शॉर्ट'], video: ['Long form', 'लंबा वीडियो'], live: ['Live', 'लाइव'] };
const SORTS = [['views', 'Most views', 'सबसे ज़्यादा व्यूज़'], ['actions', 'Most actions', 'सबसे ज़्यादा एक्शन'], ['likes', 'Most likes', 'सबसे ज़्यादा लाइक'],
  ['comments', 'Most comments', 'सबसे ज़्यादा कमेंट'], ['newest', 'Newest', 'सबसे नए'], ['oldest', 'Oldest', 'सबसे पुराने']];
const PAGE = 50;
const n0 = v => (v ?? 0).toLocaleString('en-US');
const dur = s => (!s ? '–' : s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor(s % 3600 / 60)}m` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
const h12 = (h, m) => `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;

/** Every stored video the analysis uses, with filters: what you see here is exactly what the charts count. */
function DataInUse({ uploads, upload0 }) {
  const { lang } = useLang();
  const [f, setF] = useState({ upload_id: upload0 || '', channel: '', topic: '', fmt: '', q: '', start: '', end: '', sort: 'views' });
  const [page, setPage] = useState(0);
  const [res, setRes] = useState(null);
  const [qText, setQText] = useState('');
  useEffect(() => { const t = setTimeout(() => { setF(x => ({ ...x, q: qText })); setPage(0); }, 350); return () => clearTimeout(t); }, [qText]);
  useEffect(() => {
    const p = new URLSearchParams({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '')), offset: page * PAGE, limit: PAGE });
    setRes(r => (r ? { ...r, loading: true } : r));
    api(`/api/yt/videos?${p}`).then(setRes).catch(() => setRes({ total: 0, rows: [], channels: [], topic_names: [] }));
  }, [f, page]);
  const set = (k, v) => { setF(x => ({ ...x, [k]: v })); setPage(0); };
  const tn = Object.fromEntries((res?.topic_names || []).map(([k, en, hi]) => [k, lang === 'hi' ? hi : en]));
  const pages = res ? Math.max(1, Math.ceil(res.total / PAGE)) : 1;
  return (
    <div className="card" id="data-in-use" style={{ marginTop: 16 }}>
      <div className="card-head">
        <div><h3>{tx(lang, 'Data in use', 'इस्तेमाल हो रहा डेटा')}</h3>
          <div className="card-sub">{tx(lang, 'Every video the analysis counts, exactly as stored. Date and time are in IST; category is worked out from the title.',
            'विश्लेषण में गिना गया हर वीडियो, जैसा रखा गया है। तारीख़ और समय IST में; कैटेगरी शीर्षक से तय होती है।')}</div></div>
        {res && <b>{n0(res.total)} {tx(lang, 'videos', 'वीडियो')}</b>}
      </div>
      <div className="dv-filters">
        <select value={f.upload_id} onChange={e => set('upload_id', e.target.value)}>
          <option value="">{tx(lang, 'All files', 'सभी फ़ाइलें')}</option>{uploads.map(u => <option key={u.id} value={u.id}>{u.filename}</option>)}</select>
        <select value={f.channel} onChange={e => set('channel', e.target.value)}>
          <option value="">{tx(lang, 'All channels', 'सभी चैनल')}</option>{(res?.channels || []).map(c => <option key={c}>{c}</option>)}</select>
        <select value={f.topic} onChange={e => set('topic', e.target.value)}>
          <option value="">{tx(lang, 'All categories', 'सभी कैटेगरी')}</option>{(res?.topic_names || []).map(([k, en, hi]) => <option key={k} value={k}>{lang === 'hi' ? hi : en}</option>)}</select>
        <select value={f.fmt} onChange={e => set('fmt', e.target.value)}>
          <option value="">{tx(lang, 'All formats', 'सभी फ़ॉर्मेट')}</option>{Object.entries(FMTN).map(([k, [en, hi]]) => <option key={k} value={k}>{lang === 'hi' ? hi : en}</option>)}</select>
        <label>{tx(lang, 'from', 'से')} <input type="date" value={f.start} onChange={e => set('start', e.target.value)} /></label>
        <label>{tx(lang, 'to', 'तक')} <input type="date" value={f.end} onChange={e => set('end', e.target.value)} /></label>
        <input type="search" placeholder={tx(lang, 'Search titles…', 'शीर्षक खोजें…')} value={qText} onChange={e => setQText(e.target.value)} />
        <select value={f.sort} onChange={e => set('sort', e.target.value)}>{SORTS.map(([k, en, hi]) => <option key={k} value={k}>{lang === 'hi' ? hi : en}</option>)}</select>
      </div>
      {!res ? <div className="loading">…</div> : (
        <>
          <div className="table-wrap" style={{ maxHeight: 640, opacity: res.loading ? 0.5 : 1 }}>
            <STable className="dv">
              <thead><tr><th>{tx(lang, 'Channel', 'चैनल')}</th><th>{tx(lang, 'Title', 'शीर्षक')}</th><th>{tx(lang, 'Published (IST)', 'पोस्ट (IST)')}</th>
                <th>{tx(lang, 'Category', 'कैटेगरी')}</th><th>{tx(lang, 'Format', 'फ़ॉर्मेट')}</th><th className="n">{tx(lang, 'Length', 'लंबाई')}</th>
                <th className="n">{tx(lang, 'Views', 'व्यूज़')}</th><th className="n">{tx(lang, 'Likes', 'लाइक')}</th><th className="n">{tx(lang, 'Comments', 'कमेंट')}</th><th className="n">{tx(lang, 'Actions', 'एक्शन')}</th></tr></thead>
              <tbody>{res.rows.map(v => (
                <tr key={v.url} className={v.channel === 'Aaj Tak' ? 'ours' : ''}>
                  <td className="nowrap"><b>{v.channel}</b></td>
                  <td className="dv-title"><a href={v.url} target="_blank" rel="noopener noreferrer">{v.title}</a></td>
                  <td className="nowrap">{dayLabel(v.day, lang, { day: 'numeric', month: 'short', year: 'numeric' })}<div className="muted small">{h12(v.hour, v.minute)}</div></td>
                  <td className="nowrap small">{tn[v.topic] || v.topic}</td>
                  <td className="nowrap small">{FMTN[v.fmt]?.[lang === 'hi' ? 1 : 0]}</td>
                  <td className="n">{dur(v.length_s)}</td>
                  <td className="n"><b>{n0(v.views)}</b></td><td className="n">{n0(v.likes)}</td><td className="n">{n0(v.comments)}</td><td className="n">{n0(v.likes + v.comments)}</td>
                </tr>
              ))}</tbody>
            </STable>
          </div>
          <div className="row" style={{ marginTop: 10, alignItems: 'center', gap: 8 }}>
            <button className="btn small" disabled={page === 0} onClick={() => setPage(p => p - 1)}>← {tx(lang, 'Previous', 'पिछला')}</button>
            <span className="small">{tx(lang, `Page ${page + 1} of ${n0(pages)}`, `पेज ${page + 1} / ${n0(pages)}`)} · {n0(res.total)} {tx(lang, 'videos', 'वीडियो')}</span>
            <button className="btn small" disabled={page + 1 >= pages} onClick={() => setPage(p => p + 1)}>{tx(lang, 'Next', 'अगला')} →</button>
          </div>
        </>
      )}
    </div>
  );
}


/** Shorts check: which videos are vertical, asked from the official YouTube Data API. */
function ShortsCheck() {
  const { lang } = useLang();
  const [st, setSt] = useState(null);
  const [err, setErr] = useState('');
  const load = () => api('/api/yt/shapes').then(setSt).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!st?.running) return;
    const t = setInterval(load, 2500);
    return () => clearInterval(t);
  }, [st?.running]);
  const startCheck = () => api('/api/yt/shapes/start', { method: 'POST' }).then(setSt).catch(e => setErr(e.message));
  if (!st) return null;
  const pct = st.todo ? Math.round(st.done / st.todo * 100) : 0;
  const checked = st.vertical + st.horizontal + st.unavailable;
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <div className="card-head">
        <div><h3>{tx(lang, 'YouTube check: Shorts, uploads and live', 'YouTube जाँच: शॉर्ट्स, अपलोड और लाइव')}</h3>
          <div className="card-sub">{tx(lang, 'A Short is a vertical video. The app asks the official YouTube Data API for each video’s shape (only public video IDs are sent) and then counts Shorts and Long form by shape. Live stays Live. Videos not checked yet use the length rule. It runs by itself after each upload.',
            'शॉर्ट वर्टिकल वीडियो होता है। ऐप आधिकारिक YouTube Data API से हर वीडियो का आकार पूछता है (सिर्फ़ सार्वजनिक वीडियो ID भेजी जाती हैं) और फिर आकार से शॉर्ट्स और लंबे वीडियो गिनता है। लाइव, लाइव ही रहता है। जिन वीडियो की जाँच नहीं हुई, उनमें लंबाई का नियम लगता है। हर अपलोड के बाद यह अपने आप चलता है।')}</div></div>
        {st.has_key && !st.running && st.unchecked > 0 && <button className="btn primary" onClick={startCheck}>{tx(lang, `Check ${st.unchecked.toLocaleString('en-US')} videos`, `${st.unchecked.toLocaleString('en-US')} वीडियो जाँचें`)}</button>}
      </div>
      {!st.has_key && <p className="notice small">{tx(lang, 'No YouTube API key on this server. Add YT_API_KEY (see README) to turn the check on.', 'इस सर्वर पर YouTube API key नहीं है। जाँच चालू करने के लिए YT_API_KEY जोड़ें (README देखें)।')}</p>}
      {st.running && (
        <div className="sc-prog"><div className="sc-bar"><i style={{ width: `${pct}%` }} /></div>
          <span>{tx(lang, `Checking… ${st.done.toLocaleString('en-US')} of ${st.todo.toLocaleString('en-US')} (${pct}%)`, `जाँच हो रही है… ${st.todo.toLocaleString('en-US')} में ${st.done.toLocaleString('en-US')} (${pct}%)`)}</span></div>
      )}
      {st.error && <p className="msg err">{tx(lang, 'The check stopped: ', 'जाँच रुक गई: ')}{st.error}{/quota/i.test(st.error) ? tx(lang, ' — the free daily limit is used up; try again tomorrow, it continues where it stopped.', ' — मुफ़्त दैनिक सीमा पूरी; कल फिर चलाएँ, यह वहीं से आगे बढ़ेगी।') : ''}</p>}
      {err && <p className="msg err">{err}</p>}
      <div className="sc-nums">
        <div><span>{tx(lang, 'Vertical = Shorts', 'वर्टिकल = शॉर्ट्स')}</span><b>{st.vertical.toLocaleString('en-US')}</b></div>
        <div><span>{tx(lang, 'Horizontal = Long form', 'हॉरिज़ॉन्टल = लंबे वीडियो')}</span><b>{st.horizontal.toLocaleString('en-US')}</b></div>
        <div><span>{tx(lang, 'Not on YouTube any more', 'अब YouTube पर नहीं')}</span><b>{st.unavailable.toLocaleString('en-US')}</b></div>
        <div><span>{tx(lang, 'Not checked yet', 'अभी जाँच नहीं')}</span><b>{st.running ? '…' : (st.unchecked ?? 0).toLocaleString('en-US')}</b></div>
      </div>
      {st.by_channel && <PostTypes per={st.by_channel} />}
      {checked > 0 && <p className="small" style={{ marginTop: 10 }}>{tx(lang, `Corrected by the check: ${st.now_short.toLocaleString('en-US')} videos the length rule counted as Long form are vertical, now Shorts; ${st.now_long.toLocaleString('en-US')} counted as Shorts are horizontal, now Long form.`,
        `जाँच से सुधरे: लंबाई के नियम से लंबे गिने गए ${st.now_short.toLocaleString('en-US')} वीडियो वर्टिकल हैं, अब शॉर्ट्स; शॉर्ट्स गिने गए ${st.now_long.toLocaleString('en-US')} हॉरिज़ॉन्टल हैं, अब लंबे वीडियो।`)}</p>}
    </div>
  );
}

const TYPES = [
  ['posts', 'All posts', 'सभी पोस्ट', '#111'],
  ['short', 'Shorts', 'शॉर्ट्स', '#8A5FA8'],
  ['upload', 'Simple long uploads', 'सामान्य लंबे अपलोड', '#3E6FA8'],
  ['premiere', 'Premieres', 'प्रीमियर', '#2F9A7E'],
  ['saved', 'Live, kept as video', 'लाइव, वीडियो के रूप में रखे', '#C08A2E'],
  ['nosave', 'Live, not saved', 'लाइव, सेव नहीं', '#E4A3AA'],
  ['now', 'Live now / scheduled', 'अभी लाइव / तय', '#CB0F22'],
];

/** Posts of every channel by type: what the analysis is counting. */
function PostTypes({ per }) {
  const { lang } = useLang();
  const [by, setBy] = useState('posts');
  const rows = Object.entries(per).sort((a, b) => (a[0] === 'Aaj Tak' ? -1 : b[0] === 'Aaj Tak' ? 1 : b[1][by] - a[1][by]));
  return (
    <div style={{ marginTop: 16 }}>
      <h4 style={{ margin: '0 0 4px' }}>{tx(lang, 'Posts by type, every channel', 'हर चैनल की पोस्ट, प्रकार के हिसाब से')}</h4>
      <div className="muted small" style={{ marginBottom: 8 }}>{tx(lang, 'Live now / scheduled means live or upcoming at the time of the last check. Click a column title to sort.', 'अभी लाइव / तय का मतलब है आख़िरी जाँच के समय लाइव या आने वाला। क्रम के लिए कॉलम शीर्षक पर क्लिक करें।')}</div>
      <div className="table-wrap" style={{ maxHeight: 'none' }}>
        <table className="kd-t">
          <thead><tr><th>{tx(lang, 'Channel', 'चैनल')}</th>{TYPES.map(([k, en, hi, c]) => (
            <th key={k} className={'n sortable' + (by === k ? ' on' : '')} onClick={() => setBy(k)}><i style={{ background: c }} />{lang === 'hi' ? hi : en}{by === k ? ' ↓' : ''}</th>))}</tr></thead>
          <tbody>{rows.map(([ch, o]) => (
            <tr key={ch} className={ch === 'Aaj Tak' ? 'ours' : ''}><td><b>{ch}</b></td>
              {TYPES.map(([k]) => <td key={k} className="n">{k !== 'posts' && o.posts ? <span className="muted small" style={{ fontWeight: 600, marginRight: 6 }}>{(o[k] / o.posts * 100).toFixed(1)}%</span> : null}{(o[k] || 0).toLocaleString('en-US')}</td>)}
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}
