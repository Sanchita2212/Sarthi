// Builds the first-run (and reset-demo) state from the deterministic synthetic generator.
// Persisted state (if any) wins over seeds; see store/migrate.js for older saved shapes.
import { generateDataset } from '../data/synthetic.js';
import { generateFeedbackHistory } from '../data/feedbackHistory.js';
import { withFeedbackRisk } from '../domain/feedback.js';
import { DEMO_USER, SCHEMA_VERSION } from '../config/constants.js';
import { snapshotOf } from '../domain/riskHistory.js';
import { formatId, seqFrom } from './ids.js';

export const buildBaselineSnapshots = (beneficiaries, now) => beneficiaries.map((b, i) => ({ id: formatId('rs', i + 1), ...snapshotOf(b, now, 'baseline'), prev: null }));

export function buildInitialState(now) {
  const ds = generateDataset(now), feedback = [...ds.feedback, ...generateFeedbackHistory(ds, now)]; // the original 250 stay first and untouched; Phase 7 history is appended
  const state = { ...ds, feedback, recommendations: [], riskSnapshots: buildBaselineSnapshots(withFeedbackRisk({ beneficiaries: ds.beneficiaries, feedback }, now), now), events: [], audit: [], communications: [], user: DEMO_USER, schemaVersion: SCHEMA_VERSION };
  return { ...state, seq: seqFrom(state) };
}
