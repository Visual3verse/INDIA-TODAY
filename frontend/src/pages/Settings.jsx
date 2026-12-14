import React, { useEffect, useState } from 'react';
import { api, send } from '../api.js';
import { useLang } from '../i18n.jsx';
import { PageHead } from '../components/Layout.jsx';
import DownloadData from '../components/DownloadData.jsx';
import { tx } from '../components/Bits.jsx';

/** Choose, from the page, which groups each main comparison covers and which channel is ours. */
export default function Settings({ meta, onChanged }) {
  const { lang } = useLang();
  const [sets, setSets] = useState([]);
  const [groups, setGroups] = useState([]);
  const [edit, setEdit] = useState({});
  const [msg, setMsg] = useState({});
  useEffect(() => {
    Promise.all([api('/api/competitor-sets'), api('/api/competitor-sets/groups')]).then(([s, g]) => { setSets(s); setGroups(g); });
  }, []);
  useEffect(() => {
    if (meta) setEdit(Object.fromEntries(meta.segments.map(s => [s.key, { sets: s.sets, primary: s.primary }])));
  }, [meta]);
  if (!meta) return <div className="loading">…</div>;

  const save = async key => {
    try {
      await send(`/api/segments/${key}`, 'PUT', edit[key]);
      setMsg({ ...msg, [key]: { ok: true, text: tx(lang, 'Saved. The analysis now uses this.', 'सेव हुआ। विश्लेषण अब इसी से होगा।') } });
      onChanged();
    } catch (e) { setMsg({ ...msg, [key]: { ok: false, text: e.message } }); }
  };

  return (
    <>
      <PageHead eyebrow={tx(lang, 'Analysis · settings', 'विश्लेषण · सेटिंग')}
        title={tx(lang, 'Comparison settings', 'तुलना की सेटिंग')}
        sub={tx(lang, 'For English, Hindi and Business: pick which groups are compared and which channel is ours (shown in red).',
          'अंग्रेज़ी, हिंदी और बिज़नेस के लिए: चुनें कि किन ग्रुपों की तुलना हो और हमारा चैनल कौन सा है (लाल में दिखेगा)।')}>
        <DownloadData name="comparison_settings" rows={() => meta.segments.map(s => ({ Comparison: s.name_en, Groups: s.sets.join(' | '), 'Our channel': s.primary }))} />
      </PageHead>
      <div className="stack">
        {meta.segments.map(s => {
          const e = edit[s.key] || { sets: [], primary: '' };
          const channels = sets.filter(x => e.sets.includes(x.competitor_set)).map(x => x.name).sort();
          const changed = JSON.stringify(e) !== JSON.stringify({ sets: s.sets, primary: s.primary });
          return (
            <div className="card" key={s.key}>
              <div className="card-head">
                <h3>{lang === 'hi' ? s.name_hi : s.name_en}</h3>
                <span className="muted small">{channels.length} {tx(lang, 'channels', 'चैनल')}</span>
              </div>
              <label className="field" style={{ marginBottom: 12 }}>{tx(lang, 'Our channel', 'हमारा चैनल')}
                <select value={e.primary} style={{ maxWidth: 360 }}
                  onChange={ev => setEdit({ ...edit, [s.key]: { ...e, primary: ev.target.value } })}>
                  {!channels.includes(e.primary) && <option value={e.primary}>{e.primary}</option>}
                  {channels.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <div className="field" style={{ marginBottom: 6 }}>{tx(lang, 'Groups included', 'शामिल ग्रुप')}</div>
              <div className="checks">
                {groups.map(g => {
                  const on = e.sets.includes(g);
                  return (
                    <label key={g} className={on ? 'on' : ''}>
                      <input type="checkbox" checked={on} onChange={() => setEdit({
                        ...edit, [s.key]: { ...e, sets: on ? e.sets.filter(x => x !== g) : [...e.sets, g] },
                      })} />{g}
                    </label>
                  );
                })}
              </div>
              <div className="row" style={{ marginTop: 14 }}>
                <button className="btn primary" disabled={!changed || !e.sets.length} onClick={() => save(s.key)}>{tx(lang, 'Save', 'सेव करें')}</button>
                {changed && <button className="btn ghost" onClick={() => setEdit({ ...edit, [s.key]: { sets: s.sets, primary: s.primary } })}>{tx(lang, 'Undo changes', 'बदलाव वापस लें')}</button>}
                {msg[s.key] && <span className={'msg ' + (msg[s.key].ok ? 'ok' : 'err')} style={{ margin: 0 }}>{msg[s.key].text}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
