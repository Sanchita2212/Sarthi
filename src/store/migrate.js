// Upgrades older saved state to the current shape WITHOUT discarding the user's data.
// v1 (original migrated prototype) -> v2 adds guardians, attendance history, follow-ups, snapshots, events, audit, communications.
import { DAY, DEMO_USER, FIELD_MAP, SCHEMA_VERSION } from '../config/constants.js';
import { syntheticActivityCoordinate } from '../data/fieldCoordinates.js';
import { COMMUNITIES } from '../data/communities.js';
import { buildBaselineSnapshots } from './initialState.js';
import { withFeedbackRisk } from '../domain/feedback.js';
import { seqFrom } from './ids.js';
import { normalizeSession } from '../domain/sessionPlanner.js';

const gid = (id) => `G-${String(id + 1).padStart(4, '0')}`;
export function migrateState(persisted, now) {
  if (!persisted || typeof persisted !== 'object' || !Array.isArray(persisted.beneficiaries)) return null;
  if (persisted.schemaVersion === SCHEMA_VERSION) {
    if (!Array.isArray(persisted.recommendations) || !Array.isArray(persisted.sessions) || !Array.isArray(persisted.sessionOutcomes) || !Array.isArray(persisted.communications)) {
      return {
      ...persisted,
      recommendations: Array.isArray(persisted.recommendations) ? persisted.recommendations : [],
      sessions: (persisted.sessions || []).map(normalizeSession),
      sessionOutcomes: (persisted.sessionOutcomes || []).map((outcome) => ({
        ...outcome,
        observations: outcome.observations || '',
        challenges: outcome.challenges || '',
        feedback: outcome.feedback || '',
      })),
      communications: Array.isArray(persisted.communications) ? persisted.communications : [],
      };
    }
    return persisted;
  }
  const beneficiaries = persisted.beneficiaries.map((b) => ({ rfid: -1, pk: '', ...b, gid: b.gid ?? gid(b.id) }));
  const communityIds = new Set([...Object.keys(COMMUNITIES), ...Object.keys(persisted.communities || {})]);
  const communities = Object.fromEntries([...communityIds].map((id) => {
    const saved = persisted.communities?.[id] || {};
    return [id, { ...(COMMUNITIES[id] || {}), ...saved, mapLocation: saved.mapLocation ?? COMMUNITIES[id]?.mapLocation }];
  }));
  const mobilizers = persisted.mobilizers ?? [];
  const mobilizerAssignments = persisted.mobilizerAssignments ?? mobilizers.map((m, i) => ({ id: `MA-${String(i + 1).padStart(4, '0')}`, mob: m.i, community: m.c, assignedAt: now - FIELD_MAP.ASSIGNMENT_AGE_DAYS * DAY, endedAt: null, by: 'migration' }));
  const state = {
    ...persisted, beneficiaries, communities, mobilizers, mobilizerAssignments,
    guardians: persisted.guardians ?? beneficiaries.map((b) => ({ id: b.gid, bid: b.id, n: b.g || 'Guardian', rel: 'Guardian', ph: b.ph || '', lang: b.lang || 'hi' })),
    attendanceSessions: persisted.attendanceSessions ?? [], attendanceRecords: persisted.attendanceRecords ?? [],
    visits: (persisted.visits ?? []).map((v) => {
      const visit = v.bid != null ? v : { ...v, bid: v.id };
      if (visit.location) return visit;
      const community = beneficiaries.find((b) => b.id === visit.bid)?.c;
      const location = syntheticActivityCoordinate(communities, community, visit.vid ?? `${visit.bid}:${visit.ts}`);
      return location ? { ...visit, location } : visit;
    }), feedback: persisted.feedback ?? [],
    followups: persisted.followups ?? [], sessions: persisted.sessions ?? [], sessionOutcomes: persisted.sessionOutcomes ?? [],
    knowledge: persisted.knowledge ?? [], communications: persisted.communications ?? [], events: persisted.events ?? [], audit: persisted.audit ?? [], recommendations: Array.isArray(persisted.recommendations) ? persisted.recommendations : [],
    user: persisted.user ?? DEMO_USER, schemaVersion: SCHEMA_VERSION,
  };
  state.riskSnapshots = persisted.riskSnapshots ?? buildBaselineSnapshots(withFeedbackRisk(state, now), now);
  state.sessions = (state.sessions || []).map(normalizeSession);
  state.sessionOutcomes = (state.sessionOutcomes || []).map((outcome) => ({
    ...outcome,
    observations: outcome.observations || '',
    challenges: outcome.challenges || '',
    feedback: outcome.feedback || '',
  }));
  state.communications = state.communications || [];
  return { ...state, seq: seqFrom(state) };
}
