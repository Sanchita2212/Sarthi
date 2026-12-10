// ONE registry drives the router, sidebar, bottom bar and help text. Add a screen = add one row.
import TodayPage from '../features/today/TodayPage.jsx';
import DashboardPage from '../features/dashboard/DashboardPage.jsx';
import BeneficiariesPage from '../features/beneficiaries/BeneficiariesPage.jsx';
import AttendancePage from '../features/attendance/AttendancePage.jsx';
import RiskBoardPage from '../features/risk/RiskBoardPage.jsx';
import CommunitiesPage from '../features/communities/CommunitiesPage.jsx';
import FollowUpsPage from '../features/followups/FollowUpsPage.jsx';
import VoiceLogPage from '../features/voice/VoiceLogPage.jsx';
import FeedbackPage from '../features/feedback/FeedbackPage.jsx';
import FieldMapPage from '../features/map/FieldMapPage.jsx';
import TeamPage from '../features/team/TeamPage.jsx';
import MobilizersPage from '../features/team/MobilizersPage.jsx';
import IntelligencePage from '../features/intelligence/IntelligencePage.jsx';
import KnowledgePage from '../features/knowledge/KnowledgePage.jsx';
import PlannerPage from '../features/planner/PlannerPage.jsx';
import ReportsPage from '../features/reports/ReportsPage.jsx';
import CommsPage from '../features/comms/CommsPage.jsx';

// group: sidebar group locale key | phone: show in bottom bar (label key override)
export const ROUTES = [
  { id: 'dashboard', path: 'dashboard', label: 'navSupervisor', mobilizerLabel: 'navDashboard', supervisorLabel: 'navSupervisor', icon: 'dashboard', group: 'homeGroup', roles: ['mobilizer', 'supervisor'], Component: DashboardPage },
  { id: 'today', path: 'today', label: 'navToday', icon: 'home', group: 'homeGroup', phone: 'navToday', roles: ['mobilizer', 'supervisor'], Component: TodayPage },
  { id: 'people', path: 'people', label: 'navPeople', icon: 'users', group: 'peopleGroup', phone: 'navPeople', roles: ['mobilizer', 'supervisor'], Component: BeneficiariesPage },
  { id: 'risk', path: 'risk', label: 'navRisk', icon: 'alertTriangle', group: 'peopleGroup', roles: ['mobilizer'], Component: RiskBoardPage },
  { id: 'mobilizers', path: 'mobilizers', label: 'navMobilizers', icon: 'userCheck', group: 'peopleGroup', roles: ['supervisor'], Component: MobilizersPage },
  { id: 'followups', path: 'followups', label: 'navFollowups', icon: 'calendar', group: 'peopleGroup', roles: ['supervisor'], Component: FollowUpsPage },
  { id: 'communities', path: 'communities', label: 'navComm', icon: 'community', group: 'peopleGroup', roles: ['mobilizer', 'supervisor'], Component: CommunitiesPage },
  { id: 'attendance', path: 'attendance', label: 'actAttendance', icon: 'checkCircle', phone: 'actAttendance', roles: ['mobilizer'], Component: AttendancePage },
  { id: 'field', path: 'field', label: 'navVoice', icon: 'mic', group: 'fieldGroup', phone: 'navVoice', roles: ['mobilizer'], Component: VoiceLogPage },
  { id: 'feedback', path: 'feedback', label: 'navFeedback', icon: 'feedback', group: 'fieldGroup', roles: ['mobilizer', 'supervisor'], Component: FeedbackPage },
  { id: 'map', path: 'map', label: 'navMap', icon: 'map', group: 'fieldGroup', phone: 'navMap', roles: ['supervisor'], Component: FieldMapPage },
  { id: 'team', path: 'team', label: 'navTeam', icon: 'users', group: 'fieldGroup', roles: ['supervisor'], Component: TeamPage },
  { id: 'planner', path: 'planner', label: 'navMobilizerPlan', mobilizerLabel: 'navMobilizerPlan', supervisorLabel: 'navMobilizerCalendar', icon: 'calendar', group: 'planGroup', phone: 'planGroup', roles: ['mobilizer', 'supervisor'], Component: PlannerPage },
  { id: 'messages', path: 'messages', label: 'navComms', icon: 'chat', group: 'planGroup', roles: ['mobilizer', 'supervisor'], Component: CommsPage },
  { id: 'reports', path: 'reports', label: 'navReports', icon: 'reports', group: 'reportsGroup', roles: ['mobilizer', 'supervisor'], Component: ReportsPage },
  { id: 'kb', path: 'kb', label: 'navKB', icon: 'book', group: 'reportsGroup', roles: ['mobilizer', 'supervisor'], Component: KnowledgePage },
  { id: 'intelligence', path: 'intelligence', label: 'navIntelligence', icon: 'sparkles', group: 'reportsGroup', roles: ['mobilizer', 'supervisor'], Component: IntelligencePage },
];

const GROUP_ORDER = ['homeGroup', 'peopleGroup', 'fieldGroup', 'planGroup', 'reportsGroup'];

export function navGroupsForRole(role) {
  const activeRole = role === 'supervisor' || role === 'mobilizer' ? role : null;
  const visible = activeRole
    ? ROUTES.filter((r) => !r.roles || r.roles.includes(activeRole)).map((r) => ({
        ...r,
        label: activeRole === 'mobilizer' ? (r.mobilizerLabel || r.label) : (r.supervisorLabel || r.label),
      }))
    : ROUTES;
  return GROUP_ORDER
    .map((g) => ({ title: g, items: visible.filter((r) => r.group === g) }))
    .filter((g) => g.items.length > 0);
}

export function phoneNavForRole(role) {
  const activeRole = role === 'supervisor' || role === 'mobilizer' ? role : null;
  if (!activeRole) return ROUTES.filter((r) => r.phone);
  return ROUTES.filter((r) => r.phone && (!r.roles || r.roles.includes(activeRole)));
}

export const NAV_GROUPS = navGroupsForRole(null);
export const PHONE_NAV = phoneNavForRole(null);
