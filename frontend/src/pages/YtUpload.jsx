import React, { useEffect, useRef, useState } from 'react';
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
            <table>
              <thead><tr><th>{tx(lang, 'Channel', 'चैनल')}</th><th className="n">{tx(lang, 'Videos', 'वीडियो')}</th><th>{tx(lang, 'From', 'से')}</th><th>{tx(lang, 'To', 'तक')}</th></tr></thead>
              <tbody>{res.channels.map(c => <tr key={c.name}><td><b>{c.name}</b></td><td className="n">{c.videos.toLocaleString('en-US')}</td><td>{dayLabel(c.from, lang)}</td><td>{dayLabel(c.to, lang)}</td></tr>)}</tbody>
            </table>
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
            <table>
              <thead><tr><th>{tx(lang, 'File', 'फ़ाइल')}</th><th>{tx(lang, 'Dates', 'तारीख़ें')}</th><th className="n">{tx(lang, 'Channels', 'चैनल')}</th>
                <th className="n">{tx(lang, 'Videos in use', 'इस्तेमाल में वीडियो')}</th><th>{tx(lang, 'Uploaded', 'अपलोड')}</th><th></th></tr></thead>
              <tbody>{list.map(u => (
                <tr key={u.id}>
                  <td><b>{u.filename}</b></td><td>{range(u)}</td><td className="n">{u.channels.length}</td>
                  <td className="n" title={tx(lang, 'Videos later replaced by a newer file are counted there', 'जो वीडियो नई फ़ाइल से बदले गए, वे वहाँ गिने जाते हैं')}>{u.stored.toLocaleString('en-US')}</td>
                  <td className="small">{u.created_at ? dateTime(u.created_at, lang) : ''}</td>
                  <td><button className="btn small ghost" onClick={() => setDel(u)}>{tx(lang, 'Delete', 'हटाएँ')}</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
