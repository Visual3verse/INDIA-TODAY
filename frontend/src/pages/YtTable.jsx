import React, { useEffect, useState } from 'react';
import { useLang } from '../i18n.jsx';
import { tx } from '../components/Bits.jsx';

/* "⊞ Table": the data behind a chart, as a table you can read and download (CSV for Excel). */

const cell = v => (v === null || v === undefined || Number.isNaN(v) ? '' : typeof v === 'number' ? (Number.isInteger(v) ? v : Math.round(v * 100) / 100) : v);

export function downloadCsv(name, columns, rows) {
  const head = columns.map(c => c.label);
  const lines = rows.map(r => columns.map(c => cell(r[c.k])));
  const text = [head, ...lines].map(l => l.map(x => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' }));
  a.download = `${String(name || 'data').replace(/[^a-z0-9ऀ-ॿ]+/gi, '_').replace(/^_|_$/g, '').toLowerCase()}.csv`;
  a.click();
}

/** columns: [{ k, label, show? }]; rows: objects; highlight(row) marks a row (Aaj Tak). */
export function TableBtn({ title, columns, rows, highlight, small = true }) {
  const { lang } = useLang();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={'tb-b no-export' + (small ? ' small' : '')} onClick={e => { e.stopPropagation(); setOpen(true); }} title={tx(lang, 'See the data behind this chart', 'इस चार्ट के पीछे का डेटा देखें')}>⊞ {tx(lang, 'Table', 'टेबल')}</button>
      {open && <TableModal title={title} columns={columns} rows={rows} highlight={highlight} onClose={() => setOpen(false)} />}
    </>
  );
}

function TableModal({ title, columns, rows, highlight, onClose }) {
  const { lang } = useLang();
  useEffect(() => {
    const k = e => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="tm-back" onClick={onClose}>
      <div className="tm" onClick={e => e.stopPropagation()} role="dialog" aria-label={title}>
        <header className="tm-h">
          <div><div className="vp-kick">{tx(lang, 'The data behind this chart', 'इस चार्ट के पीछे का डेटा')}</div><h2>{title}</h2></div>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn small" onClick={() => downloadCsv(title, columns, rows)}>⤓ {tx(lang, 'Download CSV', 'CSV डाउनलोड')}</button>
            <button className="vp-x" onClick={onClose} aria-label="Close">✕</button>
          </div>
        </header>
        <div className="tm-body">
          <table className="tm-t">
            <thead><tr>{columns.map(c => <th key={c.k} className={c.num === false ? '' : 'n'}>{c.label}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={i} className={highlight && highlight(r) ? 'ours' : ''}>
                {columns.map(c => <td key={c.k} className={c.num === false ? '' : 'n'}>{c.show ? c.show(r[c.k], r) : typeof r[c.k] === 'number' ? Number(cell(r[c.k])).toLocaleString('en-US') : (r[c.k] ?? '–')}</td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
        <div className="tm-f">{tx(lang, `${rows.length} rows · exact numbers · the CSV opens in Excel`, `${rows.length} पंक्तियाँ · सटीक आँकड़े · CSV एक्सेल में खुलती है`)}</div>
      </div>
    </div>
  );
}
