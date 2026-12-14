import React, { useState } from 'react';
import { useLang } from '../i18n.jsx';
import { PageHead } from '../components/Layout.jsx';
import { NoData, tx } from '../components/Bits.jsx';

/** Pick any channel: it is then analysed against its own competitors, platform by platform. */
export default function Channel({ meta }) {
  const { lang } = useLang();
  const [pick, setPick] = useState('');
  if (meta && !meta.months.length) return <NoData />;
  const go = v => { if (meta.channels.includes(v)) window.location.hash = `/channel/${encodeURIComponent(v)}`; };
  return (
    <>
      <PageHead eyebrow={tx(lang, 'Social media analysis', 'सोशल मीडिया विश्लेषण')} title={tx(lang, 'Any channel', 'कोई भी चैनल')}
        sub={tx(lang, 'Pick a channel. It is compared with its competitors on each platform, the same way as India Today.',
          'कोई चैनल चुनें। उसकी तुलना हर प्लेटफ़ॉर्म पर उसके प्रतिस्पर्धियों से होगी, इंडिया टुडे की तरह।')} />
      <div className="card">
        <label className="field">{tx(lang, 'Channel', 'चैनल')}
          <input list="all-channels" value={pick} style={{ width: 380 }} placeholder={tx(lang, 'Type a channel name', 'चैनल का नाम लिखें')}
            onChange={e => { setPick(e.target.value); go(e.target.value); }} />
        </label>
        <datalist id="all-channels">{meta.channels.map(c => <option key={c} value={c} />)}</datalist>
        <div className="checks" style={{ marginTop: 14 }}>
          {meta.segments.map(s => <a key={s.key} className="chip" href={`#/channel/${encodeURIComponent(s.primary)}`}>{s.primary}</a>)}
        </div>
      </div>
    </>
  );
}
