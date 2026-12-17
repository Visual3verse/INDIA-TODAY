import React from 'react';
import { useLang } from '../i18n.jsx';
import { dateTime, monthLabel } from '../format.js';
import { YtLogo } from '../pages/YouTube.jsx';

export function Masthead({ meta, onMenu, menuOpen, showUpdated = true }) {
  const { lang, setLang, t } = useLang();
  return (
    <header className="masthead">
      <button className="menu-btn" onClick={onMenu} aria-label="Menu" aria-expanded={!!menuOpen}>{menuOpen ? '✕' : '☰'}</button>
      <div className="logo" aria-hidden="true">IT</div>
      <div className="brand">
        <span className="brand-group">{t('group')}</span>
        <span className="brand-name">{t('product')}</span>
      </div>
      <div className="mast-right">
        {showUpdated && <span className="updated">{t('updated')} <b>{meta?.updated ? dateTime(meta.updated, lang) : t('never')}</b></span>}
        <div className="lang" role="group" aria-label="Language">
          <button aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button>
          <button aria-pressed={lang === 'hi'} onClick={() => setLang('hi')}>हिं</button>
        </div>
      </div>
    </header>
  );
}

export function TrustBar({ meta }) {
  const { lang, t } = useLang();
  if (!meta) return <div className="trust">&nbsp;</div>;
  if (!meta.months?.length) return <div className="trust"><span>{t('trustNone')}</span></div>;
  return (
    <div className="trust">
      <span><i className="dot" />{t('trustFrom')} <b>{monthLabel(meta.from, lang)}</b> {t('trustTo')} <b>{monthLabel(meta.to, lang)}</b></span>
      <span><b>{meta.months.length}</b> {t('trustMonths')} · <b>{meta.channels.length}</b> {t('trustChannels')}</span>
      <span>{t('trustNoDup')}</span>
    </div>
  );
}

const PLAT_LINKS = [['facebook', 'Facebook', 'फ़ेसबुक', '#3E6FA8'], ['instagram', 'Instagram', 'इंस्टाग्राम', '#8A5FA8'],
  ['twitter', 'X (Twitter)', 'X (ट्विटर)', '#111111'], ['youtube', 'YouTube', 'यूट्यूब', '#C08A2E']];

export function Sidebar({ route, meta, seg, plat, open, full = true }) {
  const { lang, t } = useLang();
  const link = (href, label, extra) => (
    <a href={'#' + href} className={route === href ? 'active' : ''}><span className="swatch" />{label}{extra}</a>
  );
  if (!full) return (
    <aside className={'sidebar' + (open ? ' open' : '')}>
      <nav className="nav">
        <a href="#/ask" className={'nav-ask' + (route === '/ask' ? ' active' : '')}><span className="nav-ask-i">✦</span>{lang === 'hi' ? 'AI से पूछें' : 'Ask AI'}<em>{lang === 'hi' ? 'चैट' : 'chat'}</em></a>
        <div className="nav-head yt-head"><YtLogo size={14} /> YouTube</div>
        <a href="#/youtube" className={route === '/youtube' ? 'active' : ''}><span className="swatch" />{lang === 'hi' ? 'यूट्यूब विश्लेषण' : 'YouTube analysis'}</a>
        <a href="#/youtube-upload" className={route === '/youtube-upload' ? 'active' : ''}><span className="swatch" />{lang === 'hi' ? 'डेटा अपलोड करें' : 'Upload data'}</a>
      </nav>
      <p className="nav-note">{lang === 'hi' ? 'यूट्यूब कंटेंट फ़ाइल अपलोड करें; विश्लेषण तुरंत अपडेट होता है। समय भारतीय समय (IST) में है।' : 'Upload the YouTube content file; the analysis updates straight away. Times are India time (IST).'}</p>
    </aside>
  );
  const has = meta?.months?.length;
  return (
    <aside className={'sidebar' + (open ? ' open' : '')}>
      <nav className="nav">
        <div className="nav-head">{t('navAnalysis')}</div>
        {has ? (
          <>
            {(meta.segments || []).map(s => link('/scoreboard/' + s.key, s.primary.replace(/ \(IN\)$/, ''),
              <span className="muted small" style={{ marginLeft: 'auto', fontWeight: 600 }}>{lang === 'hi' ? s.name_hi : s.name_en}</span>))}
            {link('/analysis/' + (seg || 'english'), lang === 'hi' ? 'विस्तृत विश्लेषण' : 'Detailed analysis')}
            {link('/explore', lang === 'hi' ? 'कैटेगरी और कीवर्ड' : 'Categories & keywords')}
            <div className="nav-head">{lang === 'hi' ? 'प्लेटफ़ॉर्म के हिसाब से' : 'By platform'}</div>
            {PLAT_LINKS.map(([k, en, hi, c]) => (
              <a key={k} href={`#/platform/${k}/${seg || 'english'}`} className={'plat' + (route === '/platform/' + k ? ' active' : '')} style={{ '--pc': c }}>
                <span className="swatch" />{lang === 'hi' ? hi : en}
              </a>
            ))}
            <div className="nav-head">{lang === 'hi' ? 'समय के साथ' : 'Over time'}</div>
            <a href={`#/trends/${seg || 'english'}/${plat || 'facebook'}`} className={route === '/trends' ? 'active' : ''}>
              <span className="swatch" />{lang === 'hi' ? 'रुझान' : 'Trends'}
              <span className="muted small" style={{ marginLeft: 'auto', fontWeight: 600 }}>{meta.months.length} {lang === 'hi' ? 'महीने' : (meta.months.length === 1 ? 'month' : 'months')}</span>
            </a>
            <div className="nav-head">{lang === 'hi' ? 'और' : 'More'}</div>
            {link('/channel', lang === 'hi' ? 'कोई भी चैनल' : 'Any channel')}
            {link('/settings', lang === 'hi' ? 'तुलना की सेटिंग' : 'Comparison settings')}
          </>
        ) : <div className="nav-note" style={{ marginTop: 4, borderTop: 0, paddingTop: 0 }}>{t('navSoon')}</div>}
        <div className="nav-head">{t('navData')}</div>
        {link('/upload', t('navConvert'))}
        {link('/uploads', t('navHistory'))}
        {link('/sets', t('navSets'))}
      </nav>
      <p className="nav-note">{t('navNote')}</p>
    </aside>
  );
}

export function Ticker({ items }) {
  const { lang } = useLang();
  if (!items?.length) return null;
  const row = items.map((it, i) => <span className="ticker-item" key={i}><b>{it.tag}</b>{it.text}</span>);
  return (
    <div className="ticker" aria-label="Headlines">
      <div className="ticker-label">{lang === 'hi' ? 'मुख्य बातें' : 'Headlines'}</div>
      <div className="ticker-track"><div className="ticker-move">{row}{row}</div></div>
    </div>
  );
}

export function PageHead({ eyebrow, title, sub, children }) {
  return (
    <div className="page-head">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {children && <div className="actions">{children}</div>}
    </div>
  );
}
