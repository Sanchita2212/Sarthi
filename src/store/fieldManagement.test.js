import { describe, expect, it } from 'vitest';
import { buildInitialState } from './initialState.js';
import { reducer, T } from './reducer.js';
import { migrateState } from './migrate.js';
import { findDuplicateVisit } from '../domain/fieldCoverage.js';

const NOW = new Date(2026, 10, 14, 12).getTime();
const seed = buildInitialState(NOW);
const run = (state, type, payload, now = NOW) => reducer(state, { type, payload, now });

describe('mobilizer assignment history', () => {
  it('adds and explicitly ends assignments without deleting their history', () => {
    let state = run(seed, T.ASSIGN_MOBILIZER_TO_COMMUNITY, { mob: 0, community: 'b' });
    const added = state.mobilizerAssignments.at(-1);
    expect(added).toMatchObject({ mob: 0, community: 'b', assignedAt: NOW, endedAt: null });
    expect(state.audit.at(-1).action).toBe('mobilizer.assignment_created');
    expect(state.events.at(-1).type).toBe('mobilizer_assigned');
    const count = state.mobilizerAssignments.length;
    expect(run(state, T.ASSIGN_MOBILIZER_TO_COMMUNITY, { mob: 0, community: 'b' })).toBe(state);
    state = run(state, T.REMOVE_MOBILIZER_ASSIGNMENT, { id: added.id }, NOW + 1000);
    expect(state.mobilizerAssignments).toHaveLength(count);
    expect(state.mobilizerAssignments.find((a) => a.id === added.id)).toMatchObject({ endedAt: NOW + 1000, removedBy: 'Demo Supervisor' });
    expect(state.events.at(-1).type).toBe('mobilizer_unassigned');
    expect(state.audit.at(-1).action).toBe('mobilizer.assignment_removed');
  });

  it('rejects invalid IDs and creates no audit or event for no-op changes', () => {
    expect(run(seed, T.ASSIGN_MOBILIZER_TO_COMMUNITY, { mob: 999, community: 'm' })).toBe(seed);
    expect(run(seed, T.ASSIGN_MOBILIZER_TO_COMMUNITY, { mob: 0, community: 'missing' })).toBe(seed);
    expect(run(seed, T.REMOVE_MOBILIZER_ASSIGNMENT, { id: 'missing' })).toBe(seed);
  });
});

describe('visit history and duplicate confirmation', () => {
  it('warns on a same-beneficiary, same-mobilizer, same-day, same-type visit and requires explicit confirmation', () => {
    const existing = seed.visits[0];
    const child = seed.beneficiaries.find((b) => b.id === existing.bid);
    const before = child.lcd;
    const candidate = { bid: existing.bid, mob: existing.mob, type: existing.type, res: 'Not home', note: 'Repeat', ts: existing.ts };
    expect(findDuplicateVisit(seed.visits, candidate)).toMatchObject({ vid: existing.vid });
    expect(run(seed, T.RECORD_VISIT, candidate, NOW)).toBe(seed);
    const saved = run(seed, T.RECORD_VISIT, { ...candidate, confirmDuplicate: true }, NOW);
    expect(saved.visits).toHaveLength(seed.visits.length + 1);
    expect(saved.beneficiaries.find((b) => b.id === existing.bid).lcd).toBe(before);
    expect(saved.events.at(-1).type).toBe('visit_attempted');
  });

  it('records deterministic illustrative visit coordinates for seed and newly recorded visits', () => {
    expect(seed.visits.every((v) => Number.isFinite(v.location?.lat) && Number.isFinite(v.location?.lng))).toBe(true);
    const b = seed.beneficiaries[0];
    const visit = { bid: b.id, mob: b.mob, type: 'home', res: 'Met guardian', ts: NOW };
    const one = run(seed, T.RECORD_VISIT, visit), two = run(seed, T.RECORD_VISIT, visit);
    expect(one.visits.at(-1).location).toEqual(two.visits.at(-1).location);
    expect(one.beneficiaries.find((x) => x.id === b.id).lcd).toBe(NOW);
    expect(one.events.at(-1).type).toBe('visit_completed');
  });

  it('preserves v2 records while migrating assignments and map locations', () => {
    const v2 = {
      ...seed, schemaVersion: 2, visits: seed.visits.map(({ location: _location, ...v }) => v),
      communities: Object.fromEntries(Object.entries(seed.communities).map(([id, community]) => {
        const { mapLocation: _mapLocation, ...oldCommunity } = community;
        return [id, oldCommunity];
      })),
    };
    delete v2.mobilizerAssignments;
    const migrated = migrateState(v2, NOW);
    expect(migrated.beneficiaries).toEqual(seed.beneficiaries);
    expect(migrated.visits).toHaveLength(seed.visits.length);
    expect(migrated.visits.every((v) => Number.isFinite(v.location?.lat))).toBe(true);
    expect(migrated.mobilizerAssignments).toHaveLength(seed.mobilizers.length);
    expect(migrated.schemaVersion).toBe(5);
  });
});
