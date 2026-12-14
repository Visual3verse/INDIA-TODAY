import React from 'react';
import { useLang } from '../i18n.jsx';

/** In-page confirm step for anything that changes data. */
export default function Confirm({ question, detail, onConfirm, onCancel, busy }) {
  const { t } = useLang();
  return (
    <div className="notice" role="alertdialog" aria-label={question}>
      <strong>{question}</strong>
      {detail && <div className="muted small" style={{ marginTop: 4 }}>{detail}</div>}
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn primary" onClick={onConfirm} disabled={busy}>{t('confirm')}</button>
        <button className="btn ghost" onClick={onCancel} disabled={busy}>{t('cancel')}</button>
      </div>
    </div>
  );
}
