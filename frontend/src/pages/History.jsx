import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useLang } from '../i18n.jsx';
import { full, monthLabel, dateTime } from '../format.js';
import { PageHead } from '../components/Layout.jsx';
import DownloadData from '../components/DownloadData.jsx';
import Confirm from '../components/Confirm.jsx';
import { tx } from '../components/Bits.jsx';

export default function History({ onChanged }) {
  const { lang, t } = useLang();
  const [runs, setRuns] = useState(null);
  const [ask, setAsk] = useState(null);           // {id, action}
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const load = () => api('/api/runs').then(setRuns);
  useEffect(() => { load(); }, []);

  const act = async (id, action) => {
    setBusy(true);
    try {
      if (action === 'delete') await api(`/api/runs/${id}`, { method: 'DELETE' });
      else await api(`/api/runs/${id}/${action}`, { method: 'POST' });
      await load(); onChanged();
    } catch (e) { setMsg(e.message); }
    finally { setBusy(false); setAsk(null); }
  };
  const rowsFor = () => (runs || []).map(r => ({
    Month: r.month.slice(0, 7), File: r.filename, Type: r.source === 'output' ? 'final output' : 'raw', Uploaded: r.created_at, Status: r.status,
    Channels: r.channels, Rows: r.rows, '#N/A brands': r.na_brands.length, 'Approved at': r.approved_at || '' }));

  return (
    <>
      <PageHead eyebrow={t('hiEyebrow')} title={t('hiTitle')} sub={t('hiSub')}>
        <DownloadData name="uploads" rows={rowsFor} />
      </PageHead>
      <div className="stack">
        <ImportOutput onDone={async run => { await load(); onChanged(); window.location.hash = `/upload/${run.id}`; }} />
        {ask && (
          <Confirm busy={busy}
            question={ask.action === 'delete' ? t('delQ') : t('apConfirmQ')}
            detail={ask.detail}
            onCancel={() => setAsk(null)} onConfirm={() => act(ask.id, ask.action)} />
        )}
        <div className="card" style={{ padding: 0 }}>
          <div className="table-wrap" style={{ border: 0 }}>
            <table>
              <thead><tr>
                <th>{t('colMonth')}</th><th>{t('colStatus')}</th><th>{t('colFile')}</th><th>{t('colUploaded')}</th>
                <th className="n">{t('colChannels')}</th><th className="n">{t('colRows')}</th><th className="n">{t('colLeft')}</th><th></th>
              </tr></thead>
              <tbody>
                {runs && !runs.length && <tr><td colSpan={8} className="muted">{t('nothing')}</td></tr>}
                {(runs || []).map(r => (
                  <tr key={r.id} className={r.status === 'approved' ? '' : ''}>
                    <td><b>{monthLabel(r.month, lang)}</b></td>
                    <td>{r.status === 'approved'
                      ? <span className="tag" style={{ background: 'var(--green)' }}>{t('approved')}</span>
                      : <span className="tag dark">{t('draft')}</span>}</td>
                    <td><a className="link" style={{ padding: 0 }} href={`#/upload/${r.id}`}>{r.filename}</a>
                      <span className="tag" style={{ marginLeft: 6, background: r.source === 'output' ? '#3E6FA8' : 'var(--g500)' }}>
                        {r.source === 'output' ? tx(lang, 'Final output', 'फ़ाइनल आउटपुट') : tx(lang, 'Raw', 'रॉ')}</span></td>
                    <td className="muted">{dateTime(r.created_at, lang)}</td>
                    <td className="n">{full(r.channels)}</td>
                    <td className="n">{full(r.rows)}</td>
                    <td className="n">{r.na_brands.length || '–'}</td>
                    <td>
                      <a className="link" href={`/api/runs/${r.id}/download`}>{t('download').split(' ')[0]}</a>
                      {r.status === 'approved'
                        ? <button className="link" onClick={() => act(r.id, 'unapprove')}>{t('unapprove')}</button>
                        : <button className="link" onClick={() => setAsk({ id: r.id, action: 'approve',
                          detail: `${monthLabel(r.month, lang)} · ${r.filename} · ${full(r.rows)} ${t('rows')}` })}>{t('approve')}</button>}
                      <button className="link" onClick={() => act(r.id, 'refresh-sets')}>{t('reapply')}</button>
                      <button className="link" onClick={() => setAsk({ id: r.id, action: 'delete',
                        detail: `${monthLabel(r.month, lang)} · ${r.filename}` })}>{t('del')}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        {msg && <p className="msg">{msg}</p>}
      </div>
    </>
  );
}

/** Upload a finished output file (Sheet3, or an older Sheet2 with a Date column) instead of raw data. */
function ImportOutput({ onDone }) {
  const { lang } = useLang();
  const [file, setFile] = useState(null);
  const [month, setMonth] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    if (!file) return;
    setBusy(true); setErr('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('month', month);
      const run = await api('/api/import-output', { method: 'POST', body: fd });
      onDone(run);
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };
  return (
    <div className="card" style={{ borderTop: '3px solid #3E6FA8' }}>
      <h3>{tx(lang, 'Upload a final output file', 'फ़ाइनल आउटपुट फ़ाइल अपलोड करें')}</h3>
      <div className="card-sub">{tx(lang,
        'Already have the finished, formatted file (not the raw data)? Upload it here. The app reads its Sheet3 (or an older Sheet2) with the columns Name, Data, Metrics, Competitor Set, Platform. The file is kept exactly as it is. Check it, then approve it like any other upload.',
        'तैयार, फ़ॉर्मैट की हुई फ़ाइल (रॉ डेटा नहीं) है? यहाँ अपलोड करें। ऐप उसकी Sheet3 (या पुरानी Sheet2) पढ़ता है, जिसमें Name, Data, Metrics, Competitor Set, Platform कॉलम हों। फ़ाइल जैसी है वैसी ही रखी जाती है। जाँचें, फिर बाकी अपलोड की तरह मंज़ूर करें।')}</div>
      <div className="row" style={{ alignItems: 'flex-end', gap: 12, marginTop: 8 }}>
        <label className="field">
          <span>{tx(lang, 'Output file (.xlsx)', 'आउटपुट फ़ाइल (.xlsx)')}</span>
          <input type="file" accept=".xlsx,.xlsm" onChange={e => setFile(e.target.files[0] || null)} />
        </label>
        <label className="field">
          <span>{tx(lang, 'Month (if the file has no Date column)', 'महीना (अगर फ़ाइल में Date कॉलम नहीं)')}</span>
          <input type="month" value={month} onChange={e => setMonth(e.target.value)} />
        </label>
        <button className="btn" disabled={!file || busy} onClick={go}>
          {busy ? tx(lang, 'Reading…', 'पढ़ रहे हैं…') : tx(lang, 'Upload output', 'आउटपुट अपलोड करें')}
        </button>
      </div>
      {err && <p className="msg" style={{ color: 'var(--red)' }}>{err}</p>}
    </div>
  );
}
