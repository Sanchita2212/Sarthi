import { describe, expect, it } from 'vitest';
import { statusOf } from '../domain/beneficiary.js';
import { summarize } from '../domain/dashboard.js';
import { buildInitialState } from './initialState.js';

const NOW = 1_800_000_000_000;
describe('data consistency (spec 4.E)', () => {
  it('Active + At risk + Dropped === enrolled on the seed data', () => {
    const state = buildInitialState(NOW);
    expect(summarize(state, NOW).consistent).toBe(true);
    state.beneficiaries.forEach((b) => expect(['Active', 'At risk', 'Re-engaged', 'Dropped out']).toContain(statusOf(b, NOW)));
  });
});
