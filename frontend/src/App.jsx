import React, { useCallback, useEffect, useState } from 'react';
import { LangProvider, useLang } from './i18n.jsx';
import { api } from './api.js';
import { Masthead, Sidebar, Ticker, TrustBar } from './components/Layout.jsx';
import { finding, short } from './labels.js';
import { analyse } from './analytics.js';
import Convert from './pages/Convert.jsx';
import History from './pages/History.jsx';
import Sets from './pages/Sets.jsx';
import Social from './pages/Social.jsx';
import Trends from './pages/Trends.jsx';
import Explore from './pages/Explore.jsx';
import Scoreboard from './pages/Scoreboard.jsx';
import Channel from './pages/Channel.jsx';
import Settings from './pages/Settings.jsx';
import YouTube from './pages/YouTube.jsx';
import YtUpload from './pages/YtUpload.jsx';

/* The Shareablee conversion and its analysis are hidden for now (menu, home page, headlines).
   Nothing is deleted: set this to true to show them again; their pages also still open by link. */
export const SHOW_SHAREABLEE = false;

const useHash = () => {
  const get = () => window.location.hash.slice(1) || '';
  const [h, setH] = useState(get);
  useEffect(() => {
    const on = () => { setH(get()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return h;
};

function Shell() {
  const { lang } = useLang();
  const hash = useHash();
  const [meta, setMeta] = useState(null);
  const [ticker, setTicker] = useState([]);
  const [menu, setMenu] = useState(false);              // mobile: left menu open
  useEffect(() => { setMenu(false); }, [hash]);
  const refresh = useCallback(() => api('/api/meta').then(setMeta).catch(() => setMeta({ months: [], segments: [], channels: [] })), []);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    if (!SHOW_SHAREABLEE || !meta?.months?.length) { setTicker([]); return; }
    Promise.all((meta.segments || []).map(sg => api(`/api/analysis/matrix?key=${sg.key}`).then(m => {
      if (m.empty || !m.channels.includes(m.primary)) return [];
      const A = analyse(m, new Set(m.channels.filter(n => n !== m.primary)));
      return [...A.win.slice(0, 2), ...A.act.slice(0, 2)].map(f => ({ tag: short(m.primary), text: finding(f, m.primary, lang) }));
    }))).then(x => setTicker(x.flat())).catch(() => setTicker([]));
  }, [meta, lang]);

  const parts = hash.split('/').filter(Boolean).map(decodeURIComponent);
  const first = parts[0] || (!SHOW_SHAREABLEE ? 'youtube' : meta?.months?.length ? 'scoreboard' : 'upload');
  const route = '/' + (first === 'scoreboard' ? `scoreboard/${parts[1] || 'english'}` : first === 'analysis' ? `analysis/${parts[1] || 'english'}` : first === 'platform' ? `platform/${parts[1]}` : first);
  const plat = first === 'platform' ? parts[1] : first === 'trends' ? parts[2] : null;
  const seg = first === 'analysis' || first === 'trends' || first === 'scoreboard' ? parts[1] : first === 'platform' ? parts[2] : null;
  let page;
  if (!meta) page = <div className="loading">…</div>;
  else if (first === 'ask') page = <YouTube key="ask" meta={meta} only="ask" />;
  else if (first === 'youtube') page = <YouTube key="yt" meta={meta} />;
  else if (first === 'youtube-upload') page = <YtUpload />;
  else if (first === 'uploads') page = <History onChanged={refresh} />;
  else if (first === 'sets') page = <Sets />;
  else if (first === 'analysis') page = <Social key={parts[1]} meta={meta} segKey={parts[1] || 'english'} view={parts[2]} />;
  else if (first === 'scoreboard') page = <Scoreboard key={'s:' + (parts[1] || 'english')} meta={meta} segKey={parts[1] || 'english'} />;
  else if (first === 'explore') page = <Explore meta={meta} mode0={parts[1]} arg0={parts[2]} />;
  else if (first === 'trends') page = <Trends key={'t:' + (parts[1] || 'english')} meta={meta} segKey={parts[1] || 'english'} view={parts[2] || 'facebook'} />;
  else if (first === 'platform') page = <Social key={'p:' + (parts[2] || 'english')} meta={meta} segKey={parts[2] || 'english'} view={parts[1]} platformPage />;
  else if (first === 'channel') page = parts[1] ? <Social key={'c:' + parts[1]} meta={meta} channel={parts[1]} view={parts[2]} /> : <Channel meta={meta} />;
  else if (first === 'settings') page = <Settings meta={meta} onChanged={refresh} />;
  else page = <Convert runId={parts[1]} onChanged={refresh} />;

  return (
    <>
      <Masthead meta={meta} showUpdated={SHOW_SHAREABLEE} onMenu={() => setMenu(m => !m)} menuOpen={menu} />
      {SHOW_SHAREABLEE && <><Ticker items={ticker} /><TrustBar meta={meta} /></>}
      <div className="shell">
        <Sidebar route={route} meta={meta} seg={seg} plat={plat} open={menu} full={SHOW_SHAREABLEE} />
        {menu && <div className="backdrop" onClick={() => setMenu(false)} />}
        <main className="page">{page}</main>
      </div>
    </>
  );
}

export default function App() {
  return <LangProvider><Shell /></LangProvider>;
}
