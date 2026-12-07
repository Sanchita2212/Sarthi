import { useMemo, useState } from 'react';
import { Field } from './Kit.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';

/** Select a child: recognised candidates first, plus a name search over everyone (300+ rows never render at once). */
export default function BeneficiaryPicker({ value, onChange, candidates, beneficiaries, communities }) {
  const { t } = useT(); const [q, setQ] = useState('');
  const opts = useMemo(() => {
    const seen = new Set(), out = [], add = (b) => { if (b && !seen.has(b.id)) { seen.add(b.id); out.push(b); } };
    add(beneficiaries.find((b) => b.id === value)); candidates.forEach((c) => add(beneficiaries.find((b) => b.id === c.id)));
    const s = q.trim().toLowerCase(); if (s.length >= 2) beneficiaries.filter((b) => b.n.toLowerCase().includes(s)).slice(0, 20).forEach(add);
    return out;
  }, [beneficiaries, candidates, value, q]);
  return (
    <>
      <Field label={t('vl_searchBeneficiary')}><input value={q} onChange={(e) => setQ(e.target.value)} /></Field>
      <Field label={t('vl_beneficiary')}>
        <select value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : +e.target.value)}>
          <option value="">{t('vl_noneSelected')}</option>
          {opts.map((b) => <option key={b.id} value={b.id}>{b.n} ({communities[b.c]?.n ?? b.c})</option>)}
        </select>
      </Field>
    </>
  );
}
