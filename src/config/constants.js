// Single place for magic numbers and storage keys. Rule: no literals like 864e5 elsewhere.
export const DAY = 864e5;
export const PROGRAMS = ['Life Skills', 'Livelihood'];
export const VISIT_TARGETS = { d: 3, w: 15, m: 60 }; // placeholder targets from prototype
export const VISIT_PERIOD_DAYS = { d: 1, w: 7, m: 30 };
export const RISK = { HIGH_MIN: 5, MEDIUM_MIN: 3, LOW_ATTENDANCE_PCT: 50, STALE_CONTACT_DAYS: 10, NOTE_REGEX: /exam|work|job|shift|safety|marriage/i };
export const ATTENDANCE_WINDOW = 8;
export const STORAGE = { STATE: 'sarthi_state_v1', LANG: 'sarthi_lang', THEME: 'sarthi_theme', ONBOARDED: 'sarthi_onboarded', QUEUE: 'sarthi_offline_queue', BACKUP_V1: 'sarthi_state_v1_backup', BACKUP_RESET: 'sarthi_state_pre_reset_backup', AUTH_USERS: 'sarthi_auth_users_v1', AUTH_SESSION: 'sarthi_auth_session_v1' };
export const LANGS = ['en', 'hi', 'mr'];
export const STATUS = { ACTIVE: 'Active', AT_RISK: 'At risk', REENGAGED: 'Re-engaged', DROPPED: 'Dropped out' };

// ---- Sarthi 2.0 additions ----
export const SCHEMA_VERSION = 5; // v5 adds local communication drafts and lifecycle history
export const SEED = 20260314; // fixed seed: the synthetic dataset is fully reproducible for a given `now`
export const DATA_LABEL = 'DEMO / SYNTHETIC';
// Development targets for the synthetic dataset (NOT real programme statistics).
export const TARGETS = { beneficiaries: 300, communities: 4, mobilizers: 12, attendanceSessionsPerCommunity: 20, visits: 500, feedback: 250, followups: 200, sessions: 80, outcomes: 60, knowledge: 15 };
export const DEMO_USER = { id: 'u-demo', name: 'Demo Supervisor', role: 'supervisor' };

export const FOLLOWUP = {
  PRIORITIES: ['High', 'Medium', 'Low'],
  REASONS: ['absences', 'lowAttendance', 'noContact', 'guardianConcern', 'safety', 'timing', 'transport', 'reengage', 'welcome', 'exam', 'work', 'other'], // label keys: fuReason_<key>
  STATE: { OPEN: 'open', DONE: 'completed' }, // stored; Pending / Due today / Overdue / Rescheduled are DERIVED in domain/followup.js
  STATUS: { PENDING: 'Pending', DUE_TODAY: 'Due today', OVERDUE: 'Overdue', COMPLETED: 'Completed', RESCHEDULED: 'Rescheduled' },
  PRIORITY_WEIGHT: { High: 30, Medium: 15, Low: 5 },
  RISK_WEIGHT: { High: 40, Medium: 15, Low: 0 },
  OVERDUE_BASE: 25, OVERDUE_PER_DAY: 2, OVERDUE_CAP_DAYS: 14, DUE_TODAY_BONUS: 20, SAFETY_BONUS: 10,
};
export const DUP_VISIT_DAYS = 7; // two different mobilizers visiting the same beneficiary within this window = duplicate visit
export const FIELD_MAP = { ASSIGNMENT_AGE_DAYS: 120, ACTIVITY_SPREAD: 0.0015, RECENT_VISIT_DAYS: 30, MAP_VISIT_LIMIT: 40 };
export const EVENT = {
  BENEFICIARY_REGISTERED: 'beneficiary_registered', ATTENDANCE_RECORDED: 'attendance_recorded', VISIT_COMPLETED: 'visit_completed',
  FEEDBACK_RECORDED: 'feedback_recorded', FOLLOWUP_CREATED: 'followup_created', FOLLOWUP_COMPLETED: 'followup_completed',
  FOLLOWUP_RESCHEDULED: 'followup_rescheduled', FOLLOWUP_REASSIGNED: 'followup_reassigned', SESSION_SCHEDULED: 'session_scheduled',
  SESSION_OUTCOME_RECORDED: 'session_outcome_recorded', BENEFICIARY_DROPPED: 'beneficiary_dropped_out', BENEFICIARY_REINSTATED: 'beneficiary_reinstated',
  NOTE_ADDED: 'note_added', VISIT_ATTEMPTED: 'visit_attempted', VOICE_LOG_SAVED: 'voice_log_saved', MOBILIZER_ASSIGNED: 'mobilizer_assigned', MOBILIZER_UNASSIGNED: 'mobilizer_unassigned', RISK_CHANGED: 'risk_changed',
  FEEDBACK_UPDATED: 'feedback_updated', FEEDBACK_RESOLVED: 'feedback_resolved', FEEDBACK_DELETED: 'feedback_deleted',
  RECOMMENDATION_CREATED: 'recommendation_created', RECOMMENDATION_REVIEWED: 'recommendation_reviewed',
  RECOMMENDATION_ACCEPTED: 'recommendation_accepted', RECOMMENDATION_DISMISSED: 'recommendation_dismissed',
  RECOMMENDATION_COMPLETED: 'recommendation_completed',
  COMMUNICATION_DRAFT_CREATED: 'communication_draft_created',
  COMMUNICATION_DRAFT_UPDATED: 'communication_draft_updated',
  COMMUNICATION_DRAFT_REVIEWED: 'communication_draft_reviewed',
  COMMUNICATION_DRAFT_APPROVED: 'communication_draft_approved',
  COMMUNICATION_DRAFT_ARCHIVED: 'communication_draft_archived',
};

// Community Health Index: weighted blend of five measured factors (each 0-100). Weights sum to 1; shown to users with the underlying values.
export const HEALTH = { WEIGHTS: { attendance: 0.3, retention: 0.25, lowRisk: 0.2, coverage: 0.15, receptiveness: 0.1 }, GOOD_MIN: 70, FAIR_MIN: 50, COVERAGE_DAYS: 14, TREND_MONTHS: 6 };

// Voice Log (Phase 6). Outcome keys are stored on visits as `res` (existing vocabulary); `contact` = someone was actually reached.
export const VOICE = {
  OUTCOMES: { guardianContacted: { res: 'Met guardian', contact: true }, childMet: { res: 'Met child', contact: true }, phoneAnswered: { res: 'Phone answered', contact: true }, notHome: { res: 'Not home', contact: false }, noAnswer: { res: 'No answer', contact: false } },
  VISIT_TYPES: ['home', 'phone', 'school', 'centre'],
  CATEGORIES: ['Safety', 'Timing', 'Cost / transport', 'Distrust', 'Exam / school', 'Other'], // same themes as feedback (data/communities.js)
  CONCERN_TO_REASON: { Safety: 'safety', Timing: 'timing', 'Cost / transport': 'other', Distrust: 'guardianConcern', 'Exam / school': 'exam', Other: 'guardianConcern' },
  SPEECH_LANGS: ['en-IN', 'hi-IN', 'mr-IN'],
  NOTE_MAX: 300,
};

// Feedback (Phase 7). Stored on a record: cat (category key), o (outcome), src (source key), vlid (Voice Log id when it came from Voice Log).
// DERIVED, never stored: sentiment (positive / negative), concern state (open / resolved), recommendations, risk signals.
export const FEEDBACK = {
  CATEGORIES: ['safety', 'timing', 'transport', 'family', 'education', 'financial', 'accessibility', 'positive', 'other'], // locale keys fbCat_<key>
  OUTCOMES: ['Interested', 'Undecided', 'Refused', 'Re-engaged', 'Safety concern', 'Resolved'], // locale keys fbOut_<outcome>
  RESOLVING: ['Resolved', 'Re-engaged'], // a concern with one of these outcomes is closed
  SOURCES: ['visit', 'phone', 'meeting', 'walkin', 'survey', 'voice_log', 'other'], // locale keys fbSrc_<key>
  MANUAL_SOURCES: ['visit', 'phone', 'meeting', 'walkin', 'survey', 'other'], // voice_log is assigned by the system only
  // Phase 1-6 records only have a theme string (t). categoryFromTheme() maps it; new records store both so older readers keep working.
  THEME_TO_CAT: { Safety: 'safety', Timing: 'timing', 'Cost / transport': 'transport', Distrust: 'family', 'Family concerns': 'family', 'Exam / school': 'education', Other: 'other' },
  CAT_TO_THEME: { safety: 'Safety', timing: 'Timing', transport: 'Cost / transport', family: 'Family concerns', education: 'Exam / school', financial: 'Cost / transport', accessibility: 'Other', positive: 'Other', other: 'Other' },
  // Explainable risk rule: unresolved safety concern +1; 3+ unresolved concerns in the window +1; capped, so feedback alone can never reach Medium (3) or High (5).
  RISK_WINDOW_DAYS: 45, RISK_SAFETY_POINTS: 1, RISK_MANY_OPEN: 3, RISK_MANY_POINTS: 1, RISK_CAP: 2,
  // Follow-up rules (domain/feedback.js): look back this far for unresolved concerns (safety has no look-back limit).
  RULE_WINDOW_DAYS: 90, REPEAT_MIN: 2, TIMING_COMMUNITY_MIN: 3, TIMING_COMMUNITY_DAYS: 30,
  // Community Health Index "receptiveness" factor: feedback from this many days back; an unresolved safety concern counts SAFETY_WEIGHT times against it.
  HEALTH_DAYS: 90, SAFETY_WEIGHT: 2,
  TREND_MONTHS: 6, NOTE_MAX: 300, GUARDIAN_NAME_MAX: 60,
};
