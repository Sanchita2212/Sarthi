import { ScreenHeader, EmptyState } from '../../components/ui/Kit.jsx';
import { useT } from '../../i18n/I18nProvider.jsx';

// Route is wired (nav, help text, i18n) but the screen body is not ported yet. See docs/MIGRATION.md.
export default function Placeholder({ id, from }) {
  const { t } = useT();
  return (
    <>
      <ScreenHeader id={id} title={t('nav' + ({ communities: 'Comm', field: 'Voice', feedback: 'Feedback', team: 'Map', planner: 'Planner', messages: 'Comms', reports: 'Reports', kb: 'KB' }[id] || ''))} />
      <EmptyState icon="refresh" title="Screen not ported yet">Prototype source: <code>{from}</code>. Pure logic for this screen should go in <code>src/domain/</code>, the UI in <code>src/features/{id}/</code>.</EmptyState>
    </>
  );
}
