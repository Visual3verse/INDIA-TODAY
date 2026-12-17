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

/* ---------- sorting for any table: <STable> works like <table>; click a column title to sort ----------
   Values are read from what the cell shows: 1.2M, 23.4%, 1,234, #3, 10 h, 2.09× all sort as numbers; text sorts A→Z.
   Rows stay as React elements (keys kept), so nothing else changes. tfoot (totals) stays at the bottom.
   Set data-nosort on a <th> to leave that column out. */
const textOf = n => (n === null || n === undefined || typeof n === 'boolean' ? '' : typeof n === 'string' || typeof n === 'number' ? String(n)
  : Array.isArray(n) ? n.map(textOf).join(' ') : n.props ? textOf(n.props.children) : '');
const MULT = { k: 1e3, m: 1e6, b: 1e9, l: 1e5, cr: 1e7 };
export function sortValue(s) {
  const t = String(s).trim().replace(/^[★#↳▲▼\s]+/, '');
  const m = t.match(/^-?[\d,]*\.?\d+/);
  if (!m) return t === '' || t === '–' || t === '-' ? null : t.toLowerCase();
  const x = parseFloat(m[0].replace(/,/g, ''));
  const suf = t.slice(m[0].length).trim().toLowerCase().match(/^(cr|k|m|b|l)\b/);
  return x * (suf ? MULT[suf[1]] : 1);
}
const cellsOf = tr => React.Children.toArray(tr?.props?.children).filter(c => c && c.type);
export function STable({ children, ...rest }) {
  const { lang } = useLang();
  const [s, setS] = useState(null);                       // { i, dir }: dir 1 = low → high / A → Z, -1 = high → low
  const kids = React.Children.toArray(children);
  const body = kids.find(el => el.type === 'tbody');
  const bodyRows = body ? React.Children.toArray(body.props.children) : [];
  const valOf = (r, i) => sortValue(textOf(cellsOf(r)[i]?.props?.children));
  const click = i => setS(p => {
    if (p && p.i === i) return { i, dir: -p.dir };
    const numeric = bodyRows.some(r => typeof valOf(r, i) === 'number');
    return { i, dir: numeric ? -1 : 1 };                   // first click: numbers high → low, text A → Z
  });
  const out = kids.map(el => {
    if (el.type === 'thead') {
      const trs = React.Children.toArray(el.props.children);
      const last = trs.length - 1;
      return React.cloneElement(el, {}, trs.map((tr, ti) => ti !== last ? tr : React.cloneElement(tr, {}, cellsOf(tr).map((th, i) => {
        if (th.props['data-nosort'] !== undefined) return th;
        const on = s && s.i === i;
        return React.cloneElement(th, {
          className: `${th.props.className || ''} sortable${on ? ' on' : ''}`.trim(),
          title: th.props.title || tx(lang, 'Click to sort', 'क्रम के लिए क्लिक करें'),
          onClick: e => { th.props.onClick?.(e); click(i); },
        }, <>{th.props.children}<span className="st-arw">{on ? (s.dir > 0 ? ' ▲' : ' ▼') : ' ⇅'}</span></>);
      }))));
    }
    if (el.type === 'tbody' && s) {
      const vals = new Map(bodyRows.map(r => [r, valOf(r, s.i)]));
      const sorted = [...bodyRows].sort((a, b) => {
        const x = vals.get(a), y = vals.get(b);
        if (x === null && y === null) return 0;
        if (x === null) return 1;
        if (y === null) return -1;
        if (typeof x === 'number' && typeof y === 'number') return s.dir * (x - y);
        if (typeof x === 'number') return -1;
        if (typeof y === 'number') return 1;
        return s.dir * String(x).localeCompare(String(y));
      });
      return React.cloneElement(el, {}, sorted);
    }
    return el;
  });
  return <table {...rest}>{out}</table>;
}
