import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api, send } from '../api.js';
import { useLang } from '../i18n.jsx';
import { PageHead } from '../components/Layout.jsx';
import DownloadData from '../components/DownloadData.jsx';

export default function Sets() {
  const { t } = useLang();
  const [sets, setSets] = useState([]);
  const [groups, setGroups] = useState([]);
  const [q, setQ] = useState('');
  const [g, setG] = useState('');
  const [nn, setNn] = useState('');
  const [ng, setNg] = useState('');
  const [msg, setMsg] = useState({ text: '', err: false });
  const [ask, setAsk] = useState(null);
  const fileRef = useRef();
  const load = async () => {
    const [s, gs] = await Promise.all([api('/api/competitor-sets'), api('/api/competitor-sets/groups')]);
    setSets(s); setGroups(gs);
  };
  useEffect(() => { load(); }, []);
  const list = useMemo(() => sets.filter(s =>
    (!g || s.competitor_set === g) &&
    (!q || s.name.toLowerCase().includes(q.toLowerCase()) || s.competitor_set.toLowerCase().includes(q.toLowerCase()))), [sets, q, g]);

  const save = async (name, cs) => {
    await send('/api/competitor-sets', 'PUT', { name, competitor_set: cs });
    setMsg({ text: `${t('csSaved')}: ${name} → ${cs}` });
  };
  const add = async () => {
    if (!nn.trim() || !ng.trim()) return setMsg({ text: t('csNeed'), err: true });
    await save(nn.trim(), ng.trim()); setNn(''); setNg(''); load();
  };
  const remove = async name => {
    await api('/api/competitor-sets/' + encodeURIComponent(name), { method: 'DELETE' });
    setAsk(null); setMsg({ text: `${t('csRemove')}: ${name}` }); load();
  };
  const upload = async f => {
    const fd = new FormData(); fd.append('file', f);
    try { const r = await api('/api/competitor-sets/upload', { method: 'POST', body: fd }); setMsg({ text: `${r.updated} ${t('csUpdated')}` }); load(); }
    catch (e) { setMsg({ text: e.message, err: true }); }
    fileRef.current.value = '';
  };

  return (
    <>
      <PageHead eyebrow={t('csEyebrow')} title={t('csTitle')} sub={t('csSub')}>
        <DownloadData name="competitor_sets" rows={() => list.map(s => ({ Name: s.name, 'Competitor Set': s.competitor_set }))} />
      </PageHead>
      <div className="stack">
        <div className="card">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div className="row">
              <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('csSearch')} style={{ width: 280 }} aria-label={t('csSearch')} />
              <select value={g} onChange={e => setG(e.target.value)} aria-label={t('csGroup')}>
                <option value="">{t('csAllGroups')}</option>
                {groups.map(x => <option key={x}>{x}</option>)}
              </select>
              <span className="muted small">{list.length} {t('csChannels')} · {groups.length} {t('csGroupsN')}</span>
            </div>
            <div className="row">
              <input type="file" accept=".xlsx" hidden ref={fileRef} onChange={e => e.target.files[0] && upload(e.target.files[0])} />
              <button className="btn" onClick={() => fileRef.current.click()}>{t('csUpload')}</button>
            </div>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <input value={nn} onChange={e => setNn(e.target.value)} placeholder={t('csNewName')} style={{ flex: 2 }} aria-label={t('csNewName')} />
            <input value={ng} onChange={e => setNg(e.target.value)} list="groups" placeholder={t('csGroup')} style={{ flex: 1 }} aria-label={t('csGroup')} />
            <button className="btn primary" onClick={add}>{t('csAdd')}</button>
          </div>
          <datalist id="groups">{groups.map(x => <option key={x} value={x} />)}</datalist>
          {msg.text && <p className={'msg ' + (msg.err ? 'err' : 'ok')}>{msg.text}</p>}
          {ask && (
            <div className="notice" style={{ marginTop: 10 }}>
              <strong>{t('csRemoveQ')}</strong> {ask}
              <div className="row" style={{ marginTop: 8 }}>
                <button className="btn primary" onClick={() => remove(ask)}>{t('confirm')}</button>
                <button className="btn ghost" onClick={() => setAsk(null)}>{t('cancel')}</button>
              </div>
            </div>
          )}
        </div>
        <div className="card" style={{ padding: 0 }}>
          <div className="table-wrap" style={{ border: 0, maxHeight: 640 }}>
            <table>
              <thead><tr><th>{t('colName')}</th><th>{t('colSet')}</th><th></th></tr></thead>
              <tbody>
                {list.map(s => (
                  <tr key={s.name}>
                    <td>{s.name}</td>
                    <td>
                      <input list="groups" defaultValue={s.competitor_set} style={{ width: 280 }} aria-label={`${t('csGroup')}: ${s.name}`}
                        onKeyDown={e => e.key === 'Enter' && e.target.blur()}
                        onBlur={e => { const v = e.target.value.trim(); if (v && v !== s.competitor_set) { save(s.name, v); s.competitor_set = v; } }} />
                    </td>
                    <td><button className="link" onClick={() => setAsk(s.name)}>{t('csRemove')}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
