// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { navGroupsForRole } from './routes.jsx';

describe('role-based portal navigation', () => {
  it('gives Mobilizer the exact requested menu structure', () => {
    const groups = navGroupsForRole('mobilizer');
    expect(groups.map((g) => [g.title, g.items.map((i) => i.id)])).toEqual([
      ['homeGroup', ['dashboard', 'today']],
      ['peopleGroup', ['people', 'risk', 'communities']],
      ['fieldGroup', ['field', 'feedback']],
      ['planGroup', ['planner', 'messages']],
      ['reportsGroup', ['reports', 'kb', 'intelligence']],
    ]);
  });

  it('gives Supervisor the exact requested menu structure', () => {
    const groups = navGroupsForRole('supervisor');
    expect(groups.map((g) => [g.title, g.items.map((i) => i.id)])).toEqual([
      ['homeGroup', ['dashboard', 'today']],
      ['peopleGroup', ['people', 'mobilizers', 'followups', 'communities']],
      ['fieldGroup', ['feedback', 'map', 'team']],
      ['planGroup', ['planner', 'messages']],
      ['reportsGroup', ['reports', 'kb', 'intelligence']],
    ]);
  });
});
