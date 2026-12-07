import { useT } from '../../i18n/I18nProvider.jsx';

/** Locale-aware helpers shared by the Feedback screen files. */
export function useFmt() {
  const { lang } = useT(); const loc = { hi: 'hi-IN', mr: 'mr-IN' }[lang] || 'en-IN';
  return {
    date: (ts) => new Date(ts).toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric' }),
    month: (m) => new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).toLocaleDateString(loc, { month: 'short' }),
  };
}
export const STATE_CLS = { open: 'Medium', resolved: 'Low', positive: 'Active' };
