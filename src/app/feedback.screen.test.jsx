// @vitest-environment jsdom
// jsdom render tests (NOT real-browser tests): the Feedback screen end to end through the real providers, router and reducer.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App.jsx';
import { I18nProvider } from '../i18n/I18nProvider.jsx';
import { StoreProvider } from '../store/StoreProvider.jsx';
import { ToastProvider } from '../hooks/ToastProvider.jsx';
import { buildInitialState } from '../store/initialState.js';
import { reducer, T } from '../store/reducer.js';
import { buildVoicePlan, extractVoiceLog, planToPayload } from '../domain/voiceLog.js';
import { STORAGE } from '../config/constants.js';
import en from '../i18n/locales/en.js';
import hi from '../i18n/locales/hi.js';

const mount = (path) => { window.location.hash = '#/' + path; return render(<I18nProvider><StoreProvider><ToastProvider><App /></ToastProvider></StoreProvider></I18nProvider>); };
const seed = (state) => localStorage.setItem(STORAGE.STATE, JSON.stringify(state));
const num = (id) => parseInt(screen.getByTestId(id).textContent, 10);
const rowsShown = () => screen.queryAllByTestId('fb-row').length;
const count = () => parseInt(screen.getByTestId('fb-count').textContent, 10);
const modal = () => within(document.querySelector('.modal-backdrop'));
beforeEach(() => { localStorage.clear(); window.scrollTo = () => {}; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('Feedback screen: overview + listing on seeded data', () => {
  it('renders the overview, the listing and suggestions, and every figure agrees', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {}); mount('feedback');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(en.navFeedback);
    expect(num('fb-total')).toBe(count()); expect(num('fb-total')).toBeGreaterThan(350);
    expect(rowsShown()).toBe(25); // paged
    expect(num('fb-unresolved')).toBeGreaterThan(0); expect(screen.getByTestId('fb-resolution').textContent).toMatch(/%$/);
    expect(screen.getAllByTestId('fb-suggestion').length).toBeGreaterThan(0); expect(err).not.toHaveBeenCalled();
  });
  it('filters change the listing AND the overview together', async () => {
    const user = userEvent.setup(); mount('feedback'); const total = count();
    await user.selectOptions(screen.getByLabelText(en.fb_fCategory), 'safety');
    expect(count()).toBeLessThan(total); expect(num('fb-total')).toBe(count());
    await user.selectOptions(screen.getByLabelText(en.fb_fOutcome), 'Safety concern');
    expect(num('fb-total')).toBe(count()); expect(count()).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: en.fb_clear })); expect(count()).toBe(total);
  });
  it('date range filter narrows the list', async () => {
    const user = userEvent.setup(); mount('feedback'); const total = count();
    const d = new Date(Date.now() - 20 * 864e5), iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    await user.type(screen.getByLabelText(en.fb_fFrom), iso); expect(count()).toBeLessThan(total); expect(count()).toBeGreaterThan(0);
  });
  it('shows Hindi strings when the language is Hindi', () => {
    localStorage.setItem(STORAGE.LANG, 'hi'); mount('feedback'); expect(screen.getByRole('button', { name: new RegExp(hi.fb_add) })).toBeTruthy(); expect(screen.getByText(hi.fb_overview)).toBeTruthy();
  });
});

describe('Feedback screen: add, edit, resolve through the UI', () => {
  const state = buildInitialState(Date.now()), kid = state.beneficiaries.find((b) => !b.d && b.en < Date.now() - 40 * 864e5 && !state.feedback.some((f) => f.b === b.id));
  it('adds feedback for a searched child with guardian info; counts and the listing move; a safety concern previews and creates a follow-up', async () => {
    const user = userEvent.setup(); seed(state); mount('feedback'); const total = num('fb-total'), unresolved = num('fb-unresolved');
    await user.click(screen.getByRole('button', { name: new RegExp(en.fb_add) }));
    await user.type(modal().getByLabelText(en.vl_searchBeneficiary), kid.n.slice(0, 6));
    await user.selectOptions(modal().getByLabelText(en.vl_beneficiary), String(kid.id));
    expect(modal().getByTestId('fb-guardian').textContent).toMatch(new RegExp(state.guardians.find((g) => g.id === kid.gid).n));
    await user.selectOptions(modal().getByLabelText(en.fb_category), 'safety'); await user.selectOptions(modal().getByLabelText(en.fb_outcome), 'Safety concern');
    await user.type(modal().getByLabelText(en.fb_notes), 'Mother worried about the walk home');
    expect(modal().getByTestId('fb-preview').textContent).toMatch(/Safety concern/);
    await user.click(modal().getByRole('button', { name: new RegExp(en.fb_save) }));
    expect(document.querySelector('.modal-backdrop')).toBeNull(); expect(num('fb-total')).toBe(total + 1); expect(num('fb-unresolved')).toBe(unresolved + 1); expect(count()).toBe(total + 1);
    await user.type(screen.getByLabelText(en.fb_fSearch), kid.n); expect(rowsShown()).toBe(1);
    await user.click(within(screen.getAllByTestId('fb-row')[0]).getByRole('button', { name: en.fb_details }));
    expect(modal().getByText(new RegExp(`FU-\\d+ · ${en.fuReason_safety} · ${en.fuPrioHigh}`))).toBeTruthy(); // the High follow-up it created is listed on the record
  });
  it('blocks a duplicate with a visible message and a disabled Save button', async () => {
    const user = userEvent.setup(); seed(state); mount('feedback'); await user.click(screen.getByRole('button', { name: new RegExp(en.fb_add) }));
    const fill = async () => { await user.selectOptions(modal().getByLabelText(en.vl_beneficiary), String(kid.id)); await user.selectOptions(modal().getByLabelText(en.fb_category), 'timing'); await user.selectOptions(modal().getByLabelText(en.fb_outcome), 'Undecided'); await user.type(modal().getByLabelText(en.fb_notes), 'Clashes with tuition'); };
    await user.type(modal().getByLabelText(en.vl_searchBeneficiary), kid.n.slice(0, 6)); await fill(); await user.click(modal().getByRole('button', { name: new RegExp(en.fb_save) }));
    await user.click(screen.getByRole('button', { name: new RegExp(en.fb_add) })); await user.type(modal().getByLabelText(en.vl_searchBeneficiary), kid.n.slice(0, 6)); await fill();
    expect(modal().getByRole('alert').textContent).toMatch(/already recorded/); expect(modal().getByRole('button', { name: new RegExp(en.fb_save) }).disabled).toBe(true);
  });
  it('requires a category and an outcome', async () => {
    const user = userEvent.setup(); mount('feedback'); await user.click(screen.getByRole('button', { name: new RegExp(en.fb_add) }));
    await user.click(modal().getByRole('button', { name: new RegExp(en.fb_save) }));
    expect(modal().getByRole('alert').textContent).toMatch(new RegExp(en.fbErr_category)); expect(document.querySelector('.modal-backdrop')).not.toBeNull();
  });
  it('edits a record (history shows the change) and resolves an unresolved one', async () => {
    const user = userEvent.setup(); seed(state); mount('feedback'); await user.type(screen.getByLabelText(en.fb_fSearch), 'FB-0001');
    await user.click(within(screen.getAllByTestId('fb-row')[0]).getByRole('button', { name: en.fb_details }));
    await user.click(modal().getByRole('button', { name: en.fb_edit })); await user.clear(modal().getByLabelText(en.fb_notes)); await user.type(modal().getByLabelText(en.fb_notes), 'Edited in test');
    await user.click(modal().getByRole('button', { name: new RegExp(en.fb_saveChanges) }));
    await user.click(within(screen.getAllByTestId('fb-row')[0]).getByRole('button', { name: en.fb_details }));
    expect(modal().getAllByTestId('fb-history').some((n) => /Updated/.test(n.textContent))).toBe(true);
    await user.click(modal().getByRole('button', { name: en.fb_resolve })); await user.click(modal().getAllByRole('button', { name: en.fb_resolve })[0]); // the panel's button precedes the footer button
    expect(document.querySelector('.modal-backdrop')).toBeNull(); await user.click(within(screen.getAllByTestId('fb-row')[0]).getByRole('button', { name: en.fb_details })); expect(modal().getAllByText(en.fb_st_resolved).length).toBeGreaterThan(0);
  });
});

describe('Voice Log -> Feedback -> original Voice Log entry', () => {
  it('feedback saved by Voice Log appears here automatically, and opens the original entry (and back)', async () => {
    const now = Date.now(), s0 = buildInitialState(now), kid = s0.beneficiaries.find((b) => !b.d && b.en < now - 40 * 864e5 && !s0.feedback.some((f) => f.b === b.id));
    const text = `Visited ${kid.n}'s home in ${s0.communities[kid.c].n}. Mother worried about safety at night.`, plan = buildVoicePlan(extractVoiceLog(text, s0, now), s0, now); plan.beneficiaryId = kid.id; plan.mob = kid.mob;
    const s1 = reducer(s0, { type: T.SAVE_VOICE_LOG, payload: planToPayload(plan, 'ui-sub-1', text), now }); expect(s1.feedback[0].vlid).toBeTruthy(); seed(s1);
    const user = userEvent.setup(); mount('feedback'); expect(num('fb-total')).toBe(s0.feedback.length + 1);
    await user.type(screen.getByLabelText(en.fb_fSearch), kid.n); const row = screen.getAllByTestId('fb-row')[0]; expect(row.textContent).toMatch(new RegExp(en.fbCat_safety));
    await user.click(within(row).getByRole('button', { name: en.fb_details }));
    await user.click(modal().getByTestId('fb-open-voice'));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(en.navVoice);
    const entry = document.querySelector('[data-focused="true"]'); expect(entry).not.toBeNull(); expect(entry.id).toBe(s1.feedback[0].vlid);
    await user.click(within(entry).getByTestId('vl-open-feedback')); expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(en.navFeedback); expect(modal().getByText(new RegExp(s1.feedback[0].fid))).toBeTruthy();
  });
});

describe('Communities screen shows the new feedback insights', () => {
  it('profile includes resolved / unresolved concerns, safety, top objections and the receptiveness explanation', async () => {
    const user = userEvent.setup(); mount('communities'); await user.click(screen.getAllByRole('button', { name: new RegExp(en.cmView) })[0]);
    const card = within(screen.getByTestId('cm-feedback-insights')); [en.cmFbResolved, en.cmFbUnresolved, en.cmFbSafety, en.cmFbTrend].forEach((k) => expect(card.getByText(k)).toBeTruthy()); expect(card.getByText(en.cmFbHow)).toBeTruthy();
  });
});

describe('every screen reads the same risk (feedback signal included)', () => {
  it('a child with an unresolved safety concern shows the feedback reason on the Risk Board when they are Medium/High', async () => {
    const now = Date.now(), s0 = buildInitialState(now), kid = s0.beneficiaries.find((b) => !b.d && b.a.length >= 8 && b.a.slice(-2).join() === '0,0' && b.a.slice(-3)[0] === 1);
    // two trailing absences (+2) is Low on its own; the unresolved safety concern (+1) makes it Medium
    const s1 = reducer(s0, { type: T.CREATE_FEEDBACK, payload: { b: kid.id, c: kid.c, cat: 'safety', o: 'Safety concern', note: 'n', src: 'visit', mob: kid.mob, ts: now - 864e5, gn: '' }, now });
    seed(s1); const user = userEvent.setup(); mount('risk'); await user.click(screen.getAllByText(new RegExp(kid.n.split(' ')[0]))[0]);
    expect(document.body.textContent).toMatch(/unresolved safety concern in feedback/);
  });
});
