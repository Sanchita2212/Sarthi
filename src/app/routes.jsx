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
import IntelligencePage from '../features/intelligence/IntelligencePage.jsx';
import KnowledgePage from '../features/knowledge/KnowledgePage.jsx';
import PlannerPage from '../features/planner/PlannerPage.jsx';
import ReportsPage from '../features/reports/ReportsPage.jsx';
import CommsPage from '../features/comms/CommsPage.jsx';

// group: sidebar group locale key | phone: show in bottom bar (label key override)
export const ROUTES = [
  { id: 'today', path: 'today', label: 'navToday', icon: 'home', group: 'homeGroup', phone: 'navToday', Component: TodayPage },
  { id: 'dashboard', path: 'dashboard', label: 'navSupervisor', icon: 'dashboard', group: 'homeGroup', Component: DashboardPage },
  { id: 'people', path: 'people', label: 'navPeople', icon: 'users', group: 'peopleGroup', phone: 'navPeople', Component: BeneficiariesPage },
  { id: 'risk', path: 'risk', label: 'navRisk', icon: 'alertTriangle', group: 'peopleGroup', Component: RiskBoardPage },
  { id: 'followups', path: 'followups', label: 'navFollowups', icon: 'calendar', group: 'peopleGroup', Component: FollowUpsPage },
  { id: 'communities', path: 'communities', label: 'navComm', icon: 'community', group: 'peopleGroup', Component: CommunitiesPage },
  { id: 'attendance', path: 'attendance', label: 'actAttendance', icon: 'checkCircle', phone: 'actAttendance', Component: AttendancePage },
  { id: 'field', path: 'field', label: 'navVoice', icon: 'mic', group: 'fieldGroup', phone: 'navVoice', Component: VoiceLogPage },
  { id: 'feedback', path: 'feedback', label: 'navFeedback', icon: 'feedback', group: 'fieldGroup', Component: FeedbackPage },
  { id: 'map', path: 'map', label: 'navMap', icon: 'map', group: 'fieldGroup', Component: FieldMapPage },
  { id: 'team', path: 'team', label: 'navTeam', icon: 'users', group: 'fieldGroup', Component: TeamPage },
  { id: 'planner', path: 'planner', label: 'navPlanner', icon: 'calendar', group: 'planGroup', phone: 'planGroup', Component: PlannerPage },
  { id: 'messages', path: 'messages', label: 'navComms', icon: 'chat', group: 'planGroup', Component: CommsPage },
  { id: 'reports', path: 'reports', label: 'navReports', icon: 'reports', group: 'reportsGroup', Component: ReportsPage },
  { id: 'kb', path: 'kb', label: 'navKB', icon: 'book', group: 'reportsGroup', Component: KnowledgePage },
  { id: 'intelligence', path: 'intelligence', label: 'navIntelligence', icon: 'sparkles', group: 'reportsGroup', Component: IntelligencePage },
];
export const NAV_GROUPS = ['homeGroup', 'peopleGroup', 'fieldGroup', 'planGroup', 'reportsGroup'].map((g) => ({ title: g, items: ROUTES.filter((r) => r.group === g) }));
export const PHONE_NAV = ROUTES.filter((r) => r.phone);
