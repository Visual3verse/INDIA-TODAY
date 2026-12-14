import React, { useEffect, useRef, useState } from 'react';
import { useLang } from '../i18n.jsx';
import { stamp } from '../format.js';

function save(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const cell = v => {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** rows: array of flat objects, or a function returning a promise of them (fetched live). */
export default function DownloadData({ name, rows }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const ref = useRef();
  useEffect(() => {
    const close = e => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const get = async () => (typeof rows === 'function' ? await rows() : rows) || [];
  const csv = async () => {
    const data = await get();
    const cols = data.length ? Object.keys(data[0]) : [];
    const text = [cols.map(cell).join(','), ...data.map(r => cols.map(c => cell(r[c])).join(','))].join('\r\n');
    save(new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' }), `${name}_${stamp()}.csv`);
    setOpen(false);
  };
  const json = async () => {
    const data = await get();
    save(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `${name}_${stamp()}.json`);
    setOpen(false);
  };
  return (
    <div className="menu" ref={ref}>
      <button className="btn" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1v9m0 0L4.5 6.5M8 10l3.5-3.5M2 12v2h12v-2" stroke="currentColor" strokeWidth="1.8" fill="none" /></svg>
        {t('download')}
      </button>
      {open && (
        <div className="menu-pop">
          <button onClick={csv}>{t('csv')}<small>{t('csvHint')}</small></button>
          <button onClick={json}>{t('json')}<small>{t('csvHint')}</small></button>
        </div>
      )}
    </div>
  );
}
