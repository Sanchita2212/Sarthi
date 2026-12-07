// @vitest-environment jsdom
// Render tests: mount the real app (providers + router) on each route with the seeded dataset and check it renders without errors.
// These are jsdom tests, NOT real-browser end-to-end tests.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App.jsx';
import { I18nProvider } from '../i18n/I18nProvider.jsx';
import { StoreProvider } from '../store/StoreProvider.jsx';
import { ToastProvider } from '../hooks/ToastProvider.jsx';
import { assessBeneficiaryEngagement } from '../domain/engagementIntelligence.js';
import { generateRecommendations } from '../domain/recommendationEngine.js';
import { buildInitialState } from '../store/initialState.js';
import { STORAGE } from '../config/constants.js';
import { ROUTES } from './routes.jsx';
import en from '../i18n/locales/en.js';
import hi from '../i18n/locales/hi.js';
import mr from '../i18n/locales/mr.js';

vi.mock('react-leaflet', async () => {
  const React = await import('react');
  const Marker = ({ children, eventHandlers }) => React.createElement('button', { type: 'button', onClick: () => eventHandlers?.click?.() }, children);
  return {
    MapContainer: ({ children }) => React.createElement('div', { 'data-testid': 'map-stub' }, children),
    TileLayer: () => null,
    CircleMarker: Marker,
    Popup: ({ children }) => React.createElement(React.Fragment, null, children),
    useMap: () => ({ getContainer: () => null, invalidateSize: () => {} }),
  };
});

const mount = (path) => { window.location.hash = '#/' + path; return render(<I18nProvider><StoreProvider><ToastProvider><App /></ToastProvider></StoreProvider></I18nProvider>); };
beforeEach(() => { localStorage.clear(); window.scrollTo = () => {}; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('every route renders on the seeded data without console errors', () => {
  for (const r of ROUTES) {
    it(`/${r.path}`, () => {
      const err = vi.spyOn(console, 'error').mockImplementation(() => {});
      mount(r.path);
      expect(screen.getAllByRole('heading', { level: 1 }).length).toBeGreaterThan(0);
      expect(err).not.toHaveBeenCalled();
    });
  }
});

describe('locale completeness for new keys', () => {
  it('hi and mr define every key that en defines (no silent English fallbacks)', () => {
    const missing = (d) => Object.keys(en).filter((k) => !(k in d) && /^(fu|cm|fb|team|map|intel|op|rec|kb|pl|rp|com|act[A-Z]|demo|systemNotifications|resetDemo|nav(Followups|Team|Intelligence|KB|Planner|Reports|Comms)|help_(followups|map|team|intelligence|kb|planner|reports|messages))/.test(k));
    expect(missing(hi)).toEqual([]); expect(missing(mr)).toEqual([]);
  });
});

describe('Intelligence dashboard', () => {
  const rows = () => [...document.querySelectorAll('[data-testid="intelligence-row"]')];
  it('derives overview totals from the current state and renders community and workload indicators', () => {
    mount('intelligence');
    const state = JSON.parse(localStorage.getItem(STORAGE.STATE));
    const expected = { Stable: 0, Watch: 0, Declining: 0, Critical: 0 };
    state.beneficiaries.forEach((b) => { expected[assessBeneficiaryEngagement(state, b.id, Date.now()).level]++; });
    expect(screen.getByTestId('intel-metric-total').querySelector('b').textContent).toBe(String(state.beneficiaries.length));
    Object.entries(expected).forEach(([level, count]) => {
      expect(screen.getByTestId(`intel-metric-${level.toLowerCase()}`).querySelector('b').textContent).toBe(String(count));
    });
    expect(screen.getByRole('heading', { name: en.opCommunityHealthTitle })).toBeTruthy();
    expect(screen.getByRole('heading', { name: en.opMobilizerOperationsTitle })).toBeTruthy();
    expect(screen.getAllByText(state.communities[state.beneficiaries[0].c].n).length).toBeGreaterThan(0);
  });

  it('filters beneficiaries by name, engagement level and community', async () => {
    const user = userEvent.setup();
    mount('intelligence');
    const search = screen.getByLabelText(en.intelSearchBeneficiary);
    await user.type(search, 'Sana Shaikh');
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toContain('Sana Shaikh');

    await user.clear(search);
    const level = rows()[0].dataset.engagement;
    await user.selectOptions(screen.getByLabelText(en.intelFilterLevel), level);
    expect(rows().length).toBeGreaterThan(0);
    expect(rows().every((row) => row.dataset.engagement === level)).toBe(true);

    await user.selectOptions(screen.getByLabelText(en.intelFilterLevel), '');
    const state = JSON.parse(localStorage.getItem(STORAGE.STATE));
    const communityId = state.beneficiaries[0].c;
    await user.selectOptions(screen.getByLabelText(en.intelFilterCommunity), communityId);
    expect(rows().length).toBeGreaterThan(0);
    expect(rows().every((row) => row.dataset.community === communityId)).toBe(true);
  });

  it('opens evidence with source references and does not change beneficiary risk data', async () => {
    const user = userEvent.setup();
    mount('intelligence');
    const search = screen.getByLabelText(en.intelSearchBeneficiary);
    await user.type(search, 'Sana Shaikh');
    const before = JSON.parse(localStorage.getItem(STORAGE.STATE));
    const originalBeneficiary = JSON.stringify(before.beneficiaries.find((b) => b.n === 'Sana Shaikh'));
    await within(rows()[0]).getByRole('button', { name: en.intelInspectEvidence }).click();
    const dialog = screen.getByRole('dialog', { name: en.intelEvidenceTitle });
    expect(dialog.textContent).toContain('AR-');
    expect(dialog.textContent).toContain(en.intelAttendanceEvidence);
    expect(JSON.stringify(JSON.parse(localStorage.getItem(STORAGE.STATE)).beneficiaries.find((b) => b.n === 'Sana Shaikh'))).toBe(originalBeneficiary);
  });

  it('clearly reports unavailable evidence rather than fabricating attendance history', async () => {
    const state = buildInitialState(Date.now());
    const beneficiary = state.beneficiaries[0];
    state.beneficiaries = state.beneficiaries.map((b) => b.id === beneficiary.id ? { ...b, a: [], hs: [] } : b);
    state.attendanceRecords = state.attendanceRecords.filter((record) => record.bid !== beneficiary.id);
    state.visits = state.visits.filter((visit) => visit.bid !== beneficiary.id);
    state.followups = state.followups.filter((followup) => followup.bid !== beneficiary.id);
    state.feedback = state.feedback.filter((feedback) => feedback.b !== beneficiary.id);
    localStorage.setItem(STORAGE.STATE, JSON.stringify(state));
    const user = userEvent.setup();
    mount('intelligence');
    await user.type(screen.getByLabelText(en.intelSearchBeneficiary), beneficiary.n);
    await within(rows()[0]).getByRole('button', { name: en.intelInspectEvidence }).click();
    expect(screen.getByRole('dialog', { name: en.intelEvidenceTitle }).textContent).toContain(en.intelEvidenceUnavailable);
  });

  it('filters community and mobilizer operations and opens dated evidence without changing beneficiaries', async () => {
    const user = userEvent.setup();
    mount('intelligence');
    const before = JSON.parse(localStorage.getItem(STORAGE.STATE));
    const riskSnapshot = before.beneficiaries.map(({ id, r, risk, score }) => ({ id, r, risk, score }));
    const communityFilter = screen.getByLabelText(en.opFilterCommunity);
    const communityId = communityFilter.querySelectorAll('option')[1].value;
    await user.selectOptions(communityFilter, communityId);
    const communityCards = [...document.querySelectorAll('.intelligence-community-card')];
    expect(communityCards).toHaveLength(1);
    await within(communityCards[0]).getByTestId('operational-community-evidence').click();
    const communityDialog = screen.getByRole('dialog', { name: new RegExp(en.opCommunityEvidenceTitle.split(' · ')[0]) });
    expect(communityDialog.textContent).toContain(en.opSectionParticipation);
    expect(communityDialog.textContent).toContain(en.opComparedPeriods.split(' · ')[0]);
    expect(communityDialog.textContent).toMatch(/AR-|Evidence unavailable/);
    await within(communityDialog).getByRole('button', { name: en.close }).click();

    const mobilizerFilter = screen.getByLabelText(en.opFilterMobilizer);
    const mobilizerId = mobilizerFilter.querySelectorAll('option')[1].value;
    await user.selectOptions(mobilizerFilter, mobilizerId);
    const mobilizerRows = [...document.querySelectorAll('.intelligence-mobilizer-row')];
    expect(mobilizerRows).toHaveLength(1);
    await within(mobilizerRows[0]).getByTestId('operational-mobilizer-evidence').click();
    const mobilizerDialog = screen.getByRole('dialog', { name: /Mobilizer operations evidence/ });
    expect(mobilizerDialog.textContent).toContain(en.opSectionAssignmentCoverage);
    expect(mobilizerDialog.textContent).toContain(en.opSectionWorkloadBalance);
    expect(mobilizerDialog.textContent).toContain(en.opComparedPeriods.split(' · ')[0]);
    const after = JSON.parse(localStorage.getItem(STORAGE.STATE));
    expect(after.beneficiaries.map(({ id, r, risk, score }) => ({ id, r, risk, score }))).toEqual(riskSnapshot);
  });
});

describe('Intelligence recommendation review', () => {
  const prepare = () => {
    const state = buildInitialState(Date.now());
    const beneficiary = state.beneficiaries[0];
    const now = Date.now();
    state.recommendations = [];
    state.visits = [
      { vid: 'V-REC-01', bid: beneficiary.id, mob: beneficiary.mob, ts: now - 2 * 864e5, type: 'phone', res: 'No answer' },
      { vid: 'V-REC-02', bid: beneficiary.id, mob: beneficiary.mob, ts: now - 864e5, type: 'phone', res: 'Not home' },
    ];
    state.feedback = [{ fid: 'FB-REC-01', b: beneficiary.id, c: beneficiary.c, cat: 'safety', o: 'Safety concern', ts: now - 864e5 }];
    state.followups = [];
    localStorage.setItem(STORAGE.STATE, JSON.stringify(state));
    return beneficiary;
  };

  it('shows actual evidence and requires a reason to dismiss; review transitions and history persist', async () => {
    const user = userEvent.setup();
    prepare();
    mount('intelligence');
    await waitFor(() => expect(document.querySelectorAll('[data-testid="recommendation-card"]').length).toBeGreaterThanOrEqual(2));

    await user.selectOptions(screen.getByLabelText(en.recFilterCategory), 'guardian_contact');
    const guardianCard = document.querySelector('[data-testid="recommendation-card"][data-category="guardian_contact"]');
    await within(guardianCard).getByRole('button', { name: en.recViewEvidence }).click();
    const evidenceDialog = screen.getByRole('dialog', { name: en.recEvidenceTitle });
    expect(evidenceDialog.textContent).toContain('V-REC-01');
    expect(evidenceDialog.textContent).toContain(en.teamResultNoAnswer);
    await within(evidenceDialog).getByRole('button', { name: en.close }).click();

    expect(within(guardianCard).queryByRole('button', { name: en.recAccept })).toBeNull();
    await within(guardianCard).getByRole('button', { name: en.recMarkReviewed }).click();
    expect(within(guardianCard).getByText(en.recStatus_Reviewed)).toBeTruthy();
    expect(within(guardianCard).getByRole('button', { name: en.recAccept })).toBeTruthy();
    await within(guardianCard).getByRole('button', { name: en.recAccept }).click();
    expect(within(guardianCard).getByText(en.recStatus_Accepted)).toBeTruthy();
    await within(guardianCard).getByRole('button', { name: en.recComplete }).click();
    expect(within(guardianCard).getByText(en.recStatus_Completed)).toBeTruthy();

    await user.selectOptions(screen.getByLabelText(en.recFilterCategory), 'feedback_resolution');
    const safetyCard = document.querySelector('[data-testid="recommendation-card"][data-category="feedback_resolution"]');
    await within(safetyCard).getByRole('button', { name: en.recDismiss }).click();
    const dismissDialog = screen.getByRole('dialog', { name: en.recDismissReason });
    expect(within(dismissDialog).getByRole('button', { name: en.recDismiss }).disabled).toBe(true);
    await user.type(within(dismissDialog).getByLabelText(en.recDismissReasonLabel), 'Already handled by the team');
    await within(dismissDialog).getByRole('button', { name: en.recDismiss }).click();
    expect(within(safetyCard).getByText(en.recStatus_Dismissed)).toBeTruthy();
    await within(safetyCard).getByRole('button', { name: en.recViewHistory }).click();
    const historyDialog = screen.getByRole('dialog', { name: en.recReviewHistory });
    expect(historyDialog.textContent).toContain('Already handled by the team');
    expect(historyDialog.textContent).toContain(en.recAction_dismissed);
  });

  it('filters recommendations by category, priority and status', async () => {
    const user = userEvent.setup();
    prepare();
    mount('intelligence');
    await waitFor(() => expect(document.querySelectorAll('[data-testid="recommendation-card"]').length).toBeGreaterThanOrEqual(2));
    await user.selectOptions(screen.getByLabelText(en.recFilterCategory), 'guardian_contact');
    await user.selectOptions(screen.getByLabelText(en.recFilterPriority), 'Medium');
    await user.selectOptions(screen.getByLabelText(en.recFilterStatus), 'New');
    const cards = [...document.querySelectorAll('[data-testid="recommendation-card"]')];
    expect(cards.length).toBeGreaterThan(0);
    expect(cards.every((card) => card.dataset.category === 'guardian_contact' && card.dataset.status === 'New')).toBe(true);
  });

  it('retains the evidence snapshot and explains deleted or missing source references', async () => {
    const state = buildInitialState(Date.now());
    const now = Date.now();
    state.attendanceSessions = [];
    state.attendanceRecords = [];
    state.visits = [];
    state.followups = [];
    state.mobilizerAssignments = [];
    state.feedback = [{ fid: 'FB-STALE', b: state.beneficiaries[0].id, c: state.beneficiaries[0].c, cat: 'safety', o: 'Safety concern', ts: now - 864e5 }];
    const generated = generateRecommendations(state, now).find((item) => item.category === 'feedback_resolution');
    expect(generated.evidence[0].id).toBe('FB-STALE');
    state.recommendations = [
      generated,
      { ...generated, id: 'REC-NO-EVIDENCE', fingerprint: 'persisted-without-evidence', evidence: [] },
      { ...generated, id: 'REC-MISSING-REFERENCE', fingerprint: 'persisted-without-reference', evidence: [{ type: 'feedback' }] },
    ];
    state.feedback = [];
    localStorage.setItem(STORAGE.STATE, JSON.stringify(state));
    mount('intelligence');

    const staleCard = document.querySelector(`[data-recommendation-id="${generated.id}"]`);
    await within(staleCard).getByRole('button', { name: en.recViewEvidence }).click();
    const staleDialog = screen.getByRole('dialog', { name: en.recEvidenceTitle });
    expect(staleDialog.textContent).toContain('FB-STALE');
    expect(staleDialog.textContent).toContain(en.recSourceUnavailable);
    await within(staleDialog).getByRole('button', { name: en.close }).click();

    const missingCard = document.querySelector('[data-recommendation-id="REC-NO-EVIDENCE"]');
    await within(missingCard).getByRole('button', { name: en.recViewEvidence }).click();
    expect(screen.getByRole('dialog', { name: en.recEvidenceTitle }).textContent).toContain(en.recEvidenceUnavailable);
    await within(screen.getByRole('dialog', { name: en.recEvidenceTitle })).getByRole('button', { name: en.close }).click();
    const missingReferenceCard = document.querySelector('[data-recommendation-id="REC-MISSING-REFERENCE"]');
    await within(missingReferenceCard).getByRole('button', { name: en.recViewEvidence }).click();
    const missingReferenceDialog = screen.getByRole('dialog', { name: en.recEvidenceTitle });
    expect(missingReferenceDialog.textContent).toContain(en.recEvidenceReferenceUnavailable);
    expect(missingReferenceDialog.textContent).toContain(en.recSourceUnavailable);
  });
});

describe('Follow-ups screen workflow (UI -> reducer -> queue)', () => {
  const counts = () => [...document.querySelectorAll('.grid .card b')].map((n) => +n.textContent); // [open, overdue, due today, completed]
  it('shows counts and the queue, completes a follow-up through the modal, and the counts move', async () => {
    const user = userEvent.setup(); mount('followups');
    const [open0, , , done0] = counts(); expect(open0).toBeGreaterThan(10); expect(done0).toBeGreaterThan(100);
    await user.click(screen.getAllByRole('button', { name: new RegExp(en.fuComplete) })[0]);
    await user.type(screen.getByLabelText(en.fuCompletionNotes), 'Spoke to guardian');
    await user.click(within(document.querySelector('.modal-backdrop')).getByRole('button', { name: new RegExp(en.fuComplete) }));
    const [open1, , , done1] = counts(); expect(open1).toBe(open0 - 1); expect(done1).toBe(done0 + 1);
  });
  it('blocks a duplicate unresolved follow-up for the same child and reason with a visible message', async () => {
    const user = userEvent.setup(); mount('followups?b=8'); // Deepak Jadhav has an open "safety" follow-up
    await user.selectOptions(screen.getByLabelText(en.fuChild), '8');
    await user.selectOptions(screen.getByLabelText(en.fuReason), 'safety');
    expect(screen.getByRole('alert').textContent).toMatch(/Deepak Jadhav/);
    expect(within(document.querySelector('details.card')).getByRole('button', { name: new RegExp(en.fuCreate) }).disabled).toBe(true);
  });
  it('creates a new follow-up for a different reason and the open count rises', async () => {
    const user = userEvent.setup(); mount('followups?b=8'); const open0 = counts()[0];
    await user.selectOptions(screen.getByLabelText(en.fuChild), '8'); await user.selectOptions(screen.getByLabelText(en.fuReason), 'exam');
    await user.click(within(document.querySelector('details.card')).getByRole('button', { name: new RegExp(en.fuCreate) }));
    expect(counts()[0]).toBe(open0 + 1);
  });
});

describe('Communities screen', () => {
  it('lists 4 communities with health scores and opens a profile with the calculation explained', async () => {
    const user = userEvent.setup(); mount('communities');
    expect(screen.getAllByRole('button', { name: new RegExp(en.cmView) })).toHaveLength(4);
    await user.click(screen.getAllByRole('button', { name: new RegExp(en.cmView) })[0]);
    expect(screen.getByText(new RegExp(en.cmHealth))).toBeTruthy(); expect(screen.getByText(en.cmHow)).toBeTruthy(); expect(screen.getByText(en.cmNote)).toBeTruthy(); expect(screen.getByTestId('demo-indicator').textContent).toContain(en.demoNotice);
  });
});

describe('Phase 8 Field Map and Team workspaces', () => {
  it('shows the synthetic map disclaimer and opens community-linked records', async () => {
    const user = userEvent.setup(); mount('map');
    expect(screen.getByTestId('map-stub')).toBeTruthy();
    expect(screen.getByText(en.mapDisclaimer)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: `${en.mapSelectCommunity}: Mandala` }));
    expect(screen.getByRole('region', { name: en.mapCommunityDetails })).toBeTruthy();
    expect(screen.getByRole('region', { name: en.mapCommunityDetails }).textContent).toContain(en.mapBeneficiaries);
  });
  it('assigns a mobilizer to a second community through reducer-backed controls', async () => {
    const user = userEvent.setup(); mount('team');
    await user.selectOptions(screen.getByLabelText(en.teamAddMobilizer), '1');
    await user.click(screen.getByRole('button', { name: en.teamAssign }));
    expect(document.querySelector('#team-assignments').textContent).toContain('Rahul Pawar');
    expect(screen.getByText(en.teamAssignmentAdded)).toBeTruthy();
  });
});

describe('existing screens still work on the 300-record dataset', () => {
  it('dashboard shows 300 enrolled and no consistency failure', () => {
    mount('dashboard'); expect(screen.getByText('300')).toBeTruthy(); expect(screen.queryByText(/consistency check failed/i)).toBeNull();
  });
});
