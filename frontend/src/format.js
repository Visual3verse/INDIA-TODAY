export const full = v => (v === null || v === undefined || v === '') ? '–'
  : typeof v === 'number' ? v.toLocaleString('en-US', { maximumFractionDigits: 1 }) : String(v);

export function monthLabel(iso, lang = 'en') {
  if (!iso) return '–';
  const d = new Date(iso.slice(0, 10) + 'T00:00');
  return d.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-GB', { month: 'short', year: 'numeric' });
}

export function dateTime(iso, lang = 'en') {
  if (!iso) return '–';
  const d = new Date(iso);
  return d.toLocaleString(lang === 'hi' ? 'hi-IN' : 'en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

/** Big numbers in international units: B (billion) / M (million) / K (thousand). */
export function compact(v, lang = 'en') {
  if (v === null || v === undefined) return '–';
  const a = Math.abs(v);
  const f = (x, u) => `${x.toLocaleString('en-US', { maximumFractionDigits: Math.abs(x) >= 100 ? 0 : Math.abs(x) >= 10 ? 1 : 2 })}${u}`;
  if (a >= 1e9) return f(v / 1e9, 'B');
  if (a >= 1e6) return f(v / 1e6, 'M');
  if (a >= 1e3) return f(v / 1e3, 'K');
  return v.toLocaleString('en-US', { maximumFractionDigits: 1 });
}

export const pct = v => v === null || v === undefined ? '–' : `${v > 0 ? '+' : ''}${v.toLocaleString('en-US', { maximumFractionDigits: 1 })}%`;

export const stamp = () => {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
};
