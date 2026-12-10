import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import en from './locales/en.js';
import hi from './locales/hi.js';
import mr from './locales/mr.js';
import { LANGS, STORAGE } from '../config/constants.js';
import { loadRaw, saveRaw } from '../services/storage.js';
import { localizeCommunity, localizeName, localizeText } from './localizeData.js';

const DICTS = { en, hi, mr };
const I18nContext = createContext(null);

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(() => { const l = loadRaw(STORAGE.LANG); return LANGS.includes(l) ? l : 'en'; });
  const setLang = useCallback((l) => { setLangState(l); saveRaw(STORAGE.LANG, l); document.documentElement.lang = l; }, []);
  // Rule: lookup order = current lang -> en -> the key itself. Placeholders use {name}.
  const t = useCallback((k, vars = {}) => Object.entries(vars).reduce((s, [n, v]) => s.replaceAll(`{${n}}`, v), DICTS[lang]?.[k] ?? en[k] ?? k), [lang]);
  const lName = useCallback((name) => localizeName(name, lang), [lang]);
  const lCommunity = useCallback((name) => localizeCommunity(name, lang), [lang]);
  const lText = useCallback((text) => localizeText(text, lang), [lang]);
  const value = useMemo(() => ({
    t,
    lang,
    setLang,
    localizeName: lName,
    localizeCommunity: lCommunity,
    localizeText: lText,
  }), [t, lang, setLang, lName, lCommunity, lText]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export const useT = () => { const v = useContext(I18nContext); if (!v) throw new Error('useT outside I18nProvider'); return v; };
