import React, { useEffect, useRef, useState } from 'react';
import { api, send } from '../api.js';
import { useLang } from '../i18n.jsx';
import { full, monthLabel, dateTime } from '../format.js';
import { PageHead } from '../components/Layout.jsx';
import DownloadData from '../components/DownloadData.jsx';
import Confirm from '../components/Confirm.jsx';

const PAGE = 50;

export default function Convert({ runId, onChanged }) {
  const { lang, t } = useLang();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [run, setRun] = useState(null);
  const [over, setOver] = useState(false);
  const fileRef = useRef();

  useEffect(() => {
    if (runId) api(`/api/runs/${runId}`).then(setRun).catch(e => setErr(e.message));
    else setRun(null);
  }, [runId]);

  const upload = async f => {
    if (!f) return;
    setBusy(true); setErr(''); setRun(null);
    const fd = new FormData();
    fd.append('file', f);
    try {
      const r = await api('/api/convert', { method: 'POST', body: fd });
      setRun(r);
      window.location.hash = `/upload/${r.id}`;
      onChanged();
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  };

  return (
    <>
      <PageHead eyebrow={t('cvEyebrow')} title={t('cvTitle')} sub={t('cvSub')}>
        {run && <DownloadData name="output_table" rows={() =>
          api(`/api/runs/${run.id}/preview?limit=20000`).then(d => d.rows.map(r => ({
            Name: r.name, Data: r.data, Metrics: r.metric, 'Competitor Set': r.competitor_set,
            Platform: r.platform })))} />}
      </PageHead>

      <input type="file" accept=".xlsx,.xlsm" hidden ref={fileRef} onChange={e => upload(e.target.files[0])} />
      {!run && (
        <div className={'drop' + (over ? ' over' : '')} role="button" tabIndex={0}
          onClick={() => !busy && fileRef.current.click()}
          onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && fileRef.current.click()}
          onDragOver={e => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={e => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files[0]); }}>
          <div>
            <strong>{busy ? t('converting') : t('drop')}</strong>
            <span className="muted">{busy ? '' : t('dropOr')}</span>
            <div className="muted small" style={{ marginTop: 10 }}>{t('dropNote')}</div>
          </div>
        </div>
      )}
      {err && <p className="msg err">{err}</p>}
      {run && <Result run={run} setRun={setRun} onChanged={onChanged} onNew={() => { window.location.hash = '/upload'; }} />}
    </>
  );
}

function Result({ run, setRun, onChanged, onNew }) {
  const { lang, t } = useLang();
  return (
    <div className="stack">
      <div className="card" style={{ borderTop: '3px solid var(--red)' }}>
        <div className="card-head" style={{ alignItems: 'center' }}>
          <div>
            <h2 style={{ margin: 0 }}>✓ {t('ready')}: {full(run.rows)} {t('rows')}</h2>
            <div className="muted small">{run.filename} · {dateTime(run.created_at, lang)}</div>
          </div>
          <div className="row">
            <button className="btn ghost" onClick={onNew}>{t('newUpload')}</button>
            <a className="btn primary" href={`/api/runs/${run.id}/download`}>
              <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1v9m0 0L4.5 6.5M8 10l3.5-3.5M2 12v2h12v-2" stroke="currentColor" strokeWidth="1.8" fill="none" /></svg>
              {t('downloadOutput')}
            </a>
          </div>
        </div>
      </div>

      <div className="grid g6" style={{ gridTemplateColumns: 'repeat(4, minmax(0,1fr))' }}>
        <Kpi lead label={t('brandsInFile')} value={full(run.channels)} note={t('allKept')} />
        <Kpi label={t('rowsInOutput')} value={full(run.rows)} note="Sheet3" />
        <Kpi label={t('naBrands')} value={full(run.na_brands.length)} note={t('naNote')} />
        <Kpi label={t('textCells')} value={full(run.text_cells)} note={t('textNote')} />
      </div>

      {run.na_brands.length > 0 && <LeftOut run={run} setRun={setRun} onChanged={onChanged} />}

      <Approve run={run} setRun={setRun} onChanged={onChanged} />

      <Preview run={run} />
    </div>
  );
}

function Kpi({ label, value, note, lead }) {
  return (
    <div className={'kpi' + (lead ? ' lead' : '')}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value" style={{ fontSize: 28 }}>{value}</div>
      {note && <div className="kpi-row">{note}</div>}
    </div>
  );
}

function LeftOut({ run, setRun, onChanged }) {
  const { t } = useLang();
  const [groups, setGroups] = useState([]);
  const [pick, setPick] = useState({});
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/api/competitor-sets/groups').then(setGroups); }, []);
  const save = async () => {
    const chosen = Object.entries(pick).filter(([, g]) => g);
    if (!chosen.length) return;
    setBusy(true);
    try {
      for (const [name, g] of chosen) await send('/api/competitor-sets', 'PUT', { name, competitor_set: g });
      const r = await api(`/api/runs/${run.id}/refresh-sets`, { method: 'POST' });
      setRun(r); setPick({}); setMsg(t('savedGroups')); onChanged();
    } catch (e) { setMsg(e.message); }
    finally { setBusy(false); }
  };
  return (
    <div className="card">
      <h3>{t('leftTitle')} · {run.na_brands.length}</h3>
      <p style={{ marginTop: 0 }}>{t('leftMsg')}</p>
      <div className="table-wrap" style={{ maxHeight: 320 }}>
        <table>
          <thead><tr><th>{t('colName')}</th><th>{t('colSet')}</th></tr></thead>
          <tbody>
            {run.na_brands.map(n => (
              <tr key={n}>
                <td>{JSON.stringify(n).slice(1, -1).replace(/\\u00a0/g, '⍽')}</td>
                <td>
                  <select value={pick[n] || ''} onChange={e => setPick({ ...pick, [n]: e.target.value })} aria-label={n}>
                    <option value="">{t('chooseGroup')}</option>
                    {groups.map(g => <option key={g}>{g}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn" onClick={save} disabled={busy || !Object.values(pick).some(Boolean)}>
          {busy ? t('saving') : t('saveGroups')}
        </button>
        <a className="btn ghost" href="#/sets">{t('openSets')}</a>
        {msg && <span className="msg ok" style={{ margin: 0 }}>{msg}</span>}
      </div>
    </div>
  );
}

function Approve({ run, setRun, onChanged }) {
  const { lang, t } = useLang();
  const [ask, setAsk] = useState(false);
  const [other, setOther] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [month, setMonth] = useState(run.month.slice(0, 7));
  const open = async () => {
    const runs = await api('/api/runs');
    setOther(runs.find(r => r.month.slice(0, 7) === month && r.id !== run.id && r.status === 'approved') || null);
    setAsk(true);
  };
  const go = async path => {
    setBusy(true);
    try {
      const opts = path === 'approve'
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ month }) }
        : { method: 'POST' };
      setRun(await api(`/api/runs/${run.id}/${path}`, opts)); setDone(path === 'approve'); onChanged();
    }
    finally { setBusy(false); setAsk(false); }
  };
  const approved = run.status === 'approved';
  return (
    <div className="card" style={approved ? { borderLeft: '3px solid var(--green)' } : { borderLeft: '3px solid var(--red)' }}>
      <div className="card-head">
        <div>
          <h3>{t('apTitle')}</h3>
          <p className="muted" style={{ margin: 0 }}>{t('apSub')}</p>
        </div>
        <div style={{ textAlign: 'right' }}>
          {approved
            ? <><span className="tag" style={{ background: 'var(--green)' }}>{t('approved')}</span>
              <div className="muted small">{t('approvedOn')} {dateTime(run.approved_at, lang)}</div></>
            : <span className="tag dark">{t('draft')}</span>}
        </div>
      </div>
      <div style={{ marginTop: 12 }}>
        {done && <p className="msg ok" style={{ marginTop: 0 }}>{t('apDone')}</p>}
        {!ask && !approved && (
          <div className="row">
            <label className="field">{t('apMonth')}
              <input type="month" value={month} onChange={e => setMonth(e.target.value)} />
            </label>
            <button className="btn primary" onClick={open}>{t('apBtn')}</button>
          </div>
        )}
        {approved && <p className="muted small" style={{ marginTop: 0 }}>{t('apMonth')}: <b>{monthLabel(run.month, lang)}</b></p>}
        {!ask && approved && <button className="btn" onClick={() => go('unapprove')} disabled={busy}>{t('unapprove')}</button>}
        {ask && (
          <Confirm busy={busy} question={t('apConfirmQ')} onCancel={() => setAsk(false)} onConfirm={() => go('approve')}
            detail={[
              `${monthLabel(month + '-01', lang)} · ${full(run.rows)} ${t('rows')} · ${run.channels} ${t('trustChannels')}`,
              other ? ` · ${t('apReplace')} ${monthLabel(month + '-01', lang)} (${other.filename})` : '',
              run.na_brands.length ? ` · ${run.na_brands.length} ${t('apLeftWarn')}` : '',
            ].join('')} />
        )}
      </div>
    </div>
  );
}

function Preview({ run }) {
  const { lang, t } = useLang();
  const [q, setQ] = useState('');
  const [off, setOff] = useState(0);
  const [data, setData] = useState({ total: 0, rows: [] });
  useEffect(() => { setOff(0); }, [q, run.id]);
  useEffect(() => {
    const id = setTimeout(() => {
      api(`/api/runs/${run.id}/preview?limit=${PAGE}&offset=${off}&q=${encodeURIComponent(q)}`).then(setData);
    }, 200);
    return () => clearTimeout(id);
  }, [run.id, run.rows, q, off]);
  return (
    <div className="card">
      <div className="card-head">
        <div><h3>{t('preview')}</h3><div className="card-sub" style={{ marginTop: -8 }}>{t('previewSub')}</div></div>
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('search')} style={{ width: 300 }} aria-label={t('search')} />
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr>
            <th>{t('colName')}</th><th className="n">{t('colData')}</th><th>{t('colMetric')}</th>
            <th>{t('colSet')}</th><th>{t('colPlatform')}</th>
          </tr></thead>
          <tbody>
            {data.rows.map((r, i) => (
              <tr key={off + i}>
                <td>{r.name}</td>
                <td className="n">{r.data ?? ''}</td>
                <td>{r.metric}</td>
                <td style={r.competitor_set === '#N/A' ? { color: 'var(--red)', fontWeight: 800 } : null}>{r.competitor_set}</td>
                <td>{r.platform}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row" style={{ justifyContent: 'space-between', marginTop: 10 }}>
        <span className="muted small">
          {t('showing')} {data.total ? off + 1 : 0}–{Math.min(off + PAGE, data.total)} / {full(data.total)}

        </span>
        <div className="row">
          <button className="btn small" disabled={off === 0} onClick={() => setOff(Math.max(0, off - PAGE))}>{t('prev')}</button>
          <button className="btn small" disabled={off + PAGE >= data.total} onClick={() => setOff(off + PAGE)}>{t('next')}</button>
        </div>
      </div>
    </div>
  );
}
