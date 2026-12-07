import { Icon } from './Icon.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';
import { STATUS } from '../../config/constants.js';

export function RiskBadge({ level }) {
  const { t } = useT();
  const icon = level === 'High' ? 'alertTriangle' : level === 'Medium' ? 'shieldAlert' : 'checkCircle';
  const label = level === 'High' ? t('highRisk') : level === 'Medium' ? t('medRisk') : t('lowRisk');
  return <span className={`badge ${level}`} role="status"><Icon name={icon} /> {label}</span>;
}
const MAP = { [STATUS.DROPPED]: ['userMinus', 'Dropped', 'droppedOut'], [STATUS.AT_RISK]: ['alertTriangle', 'High', 'atRisk'], [STATUS.REENGAGED]: ['refresh', 'ReEngaged', 'reEngaged'], [STATUS.ACTIVE]: ['checkCircle', 'Active', 'active'] };
export function StatusBadge({ status }) {
  const { t } = useT(); const [icon, cls, key] = MAP[status] || MAP[STATUS.ACTIVE];
  return <span className={`badge ${cls}`} role="status"><Icon name={icon} /> {t(key)}</span>;
}
