// @vitest-environment jsdom
// Voice Log UI workflow: text -> extract -> edit -> review -> confirm -> reducer -> persisted state. jsdom, NOT a real browser (no real microphone).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App.jsx';
import { I18nProvider } from '../i18n/I18nProvider.jsx';
import { StoreProvider } from '../store/StoreProvider.jsx';
import { ToastProvider } from '../hooks/ToastProvider.jsx';
import en from '../i18n/locales/en.js';
import hi from '../i18n/locales/hi.js';
import mr from '../i18n/locales/mr.js';
import { STORAGE } from '../config/constants.js';

const SAMPLE = "Visited Deepak's home in Mandala. Mother worried about evening timing. Will follow up Saturday. Registered a new girl Meera Kale in Shivaji Nagar.";
const mount = () => { window.location.hash = '#/field'; return render(<I18nProvider><StoreProvider><ToastProvider><App /></ToastProvider></StoreProvider></I18nProvider>); };
const persisted = () => JSON.parse(localStorage.getItem(STORAGE.STATE));
beforeEach(() => { localStorage.clear(); window.scrollTo = () => {}; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); delete window.webkitSpeechRecognition; });
const type = async (user, text) => { const ta = screen.getByLabelText(en.vl_textLabel); await user.click(ta); await user.paste(text); };

describe('Voice Log screen', () => {
  it('works fully without a microphone: typing, extraction, review and save', async () => {
    const user = userEvent.setup(); mount();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(en.navVoice);
    expect(screen.getByRole('alert').textContent).toMatch(en.vl_speech_unsupported); expect(screen.getByRole('button', { name: new RegExp(en.vl_record) }).disabled).toBe(true);
    await type(user, SAMPLE); await user.click(screen.getByRole('button', { name: new RegExp(en.vl_extract) }));
    expect(screen.getByText(en.vl_dupFound)).toBeTruthy();                                   // Meera already exists
    expect(screen.getByRole('radio', { name: new RegExp(en.vl_dupLink.slice(0, 20)) }).checked).toBe(true); // default = link existing
    expect(screen.getByLabelText(en.vl_beneficiary).selectedOptions[0].textContent).toMatch(/Deepak Jadhav/);
    const before = persisted();
    await user.click(screen.getByRole('button', { name: new RegExp(en.vl_review) }));
    const dlg = screen.getByText(en.vl_confirmIntro).closest('.card'); expect(within(dlg).getAllByRole('listitem').length).toBe(5); // link, visit, note, feedback, follow-up
    await user.click(within(dlg).getByRole('button', { name: new RegExp(en.vl_confirmBtn) }));
    await waitFor(() => expect(persisted().voiceLogs).toHaveLength(1));
    const s = persisted(); expect(s.beneficiaries).toHaveLength(before.beneficiaries.length); expect(s.visits).toHaveLength(before.visits.length + 1); expect(s.followups).toHaveLength(before.followups.length + 1);
    expect(screen.getAllByTestId('vl-entry')).toHaveLength(1); expect(screen.getByLabelText(en.vl_textLabel).value).toBe('');
  });

  it('edited fields are what gets saved (follow-up date)', async () => {
    const user = userEvent.setup(); mount(); await type(user, SAMPLE); await user.click(screen.getByRole('button', { name: new RegExp(en.vl_extract) }));
    fireEvent.change(screen.getByLabelText(en.vl_due), { target: { value: '2026-12-05' } });
    await user.click(screen.getByRole('button', { name: new RegExp(en.vl_review) })); await user.click(within(screen.getByText(en.vl_confirmIntro).closest('.card')).getByRole('button', { name: new RegExp(en.vl_confirmBtn) }));
    await waitFor(() => expect(persisted().voiceLogs).toHaveLength(1));
    const fu = persisted().followups.at(-1), d = new Date(fu.due); expect([d.getFullYear(), d.getMonth() + 1, d.getDate()]).toEqual([2026, 12, 5]);
  });

  it('a separate Meera needs the explicit confirmation box, then creates a second record', async () => {
    const user = userEvent.setup(); mount(); await type(user, SAMPLE); await user.click(screen.getByRole('button', { name: new RegExp(en.vl_extract) }));
    const n0 = persisted().beneficiaries.length;
    await user.click(screen.getByRole('radio', { name: new RegExp(en.vl_dupNew) })); await user.click(screen.getByRole('button', { name: new RegExp(en.vl_review) }));
    expect(screen.getAllByRole('alert').some((a) => a.textContent.includes(en.vl_err_duplicateUnconfirmed.slice(0, 30)))).toBe(true); expect(persisted().voiceLogs ?? []).toHaveLength(0);
    await user.click(screen.getByRole('checkbox', { name: new RegExp(en.vl_dupConfirm.slice(0, 20)) })); await user.click(screen.getByRole('button', { name: new RegExp(en.vl_review) }));
    await user.click(within(screen.getByText(en.vl_confirmIntro).closest('.card')).getByRole('button', { name: new RegExp(en.vl_confirmBtn) }));
    await waitFor(() => expect(persisted().beneficiaries).toHaveLength(n0 + 1)); expect(persisted().beneficiaries.at(-1).n).toBe('Meera Kale');
  });

  it('empty text shows a message and does not extract', async () => {
    const user = userEvent.setup(); mount(); await user.click(screen.getByRole('button', { name: new RegExp(en.vl_extract) }));
    expect(screen.getAllByRole('alert').some((a) => a.textContent.includes(en.vl_emptyText))).toBe(true); expect(screen.queryByText(en.vl_reviewTitle)).toBeNull();
  });

  it('microphone permission denied: message shown, typing still works', async () => {
    window.webkitSpeechRecognition = class { start() { setTimeout(() => this.onerror?.({ error: 'not-allowed' }), 0); } stop() { this.onend?.(); } };
    const user = userEvent.setup(); mount(); await user.click(screen.getByRole('button', { name: new RegExp(en.vl_record) }));
    expect(await screen.findByText(en.vl_speech_denied)).toBeTruthy();
    await type(user, "Visited Deepak's home in Mandala. Mother worried about evening timing."); await user.click(screen.getByRole('button', { name: new RegExp(en.vl_extract) })); expect(screen.getByText(en.vl_reviewTitle)).toBeTruthy();
  });

  it('speech results are appended to the text box and Stop ends recording', async () => {
    let inst; window.webkitSpeechRecognition = class { constructor() { inst = this; } start() {} stop() { this.onend?.(); } };
    const user = userEvent.setup(); mount(); await user.click(screen.getByRole('button', { name: new RegExp(en.vl_record) }));
    expect(screen.getByText(en.vl_listening)).toBeTruthy(); expect(inst.lang).toBe('en-IN');
    const { act } = await import('@testing-library/react');
    act(() => inst.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'Visited Deepak in Mandala' }], { isFinal: true })] }));
    expect(screen.getByLabelText(en.vl_textLabel).value).toBe('Visited Deepak in Mandala');
    await user.click(screen.getByRole('button', { name: new RegExp(en.vl_stop) })); expect(screen.queryByText(en.vl_listening)).toBeNull();
  });

  it('offers on-device recognition after a network error when supported and installs its language pack on request', async () => {
    const instances = [];
    window.webkitSpeechRecognition = class {
      static available = vi.fn().mockResolvedValueOnce('downloadable').mockResolvedValueOnce('available');
      static install = vi.fn().mockResolvedValue(true);
      constructor() { instances.push(this); }
      start() { if (!this.processLocally) setTimeout(() => this.onerror?.({ error: 'network' }), 0); }
      stop() { this.onend?.(); }
    };
    const user = userEvent.setup(); mount();
    await user.click(screen.getByRole('button', { name: new RegExp(en.vl_record) }));
    expect(await screen.findByText(en.vl_speech_network)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: en.vl_speech_useOnDevice }));
    await waitFor(() => expect(screen.getByText(en.vl_listening)).toBeTruthy());
    expect(window.webkitSpeechRecognition.install).toHaveBeenCalledWith({ langs: ['en-IN'], quality: 'dictation' });
    expect(instances[0].processLocally).toBeUndefined();
    expect(instances[1].processLocally).toBe(true);
  });

  it('recognition language follows the selector (Hindi/Marathi)', async () => {
    let inst; window.webkitSpeechRecognition = class { constructor() { inst = this; } start() {} stop() {} };
    const user = userEvent.setup(); mount(); await user.selectOptions(screen.getByLabelText(en.vl_speechLang), 'mr-IN'); await user.click(screen.getByRole('button', { name: new RegExp(en.vl_record) })); expect(inst.lang).toBe('mr-IN');
  });
});

describe('localisation', () => {
  it('renders in Hindi and Marathi', () => {
    for (const [l, d] of [['hi', hi], ['mr', mr]]) { localStorage.setItem(STORAGE.LANG, l); const { unmount } = mount(); expect(screen.getByText(d.vl_intro)).toBeTruthy(); unmount(); }
  });
  it('hi and mr define every Voice Log key (no silent English fallbacks)', () => {
    const keys = Object.keys(en).filter((k) => /^vl_|^fuReason_timing$/.test(k)); expect(keys.length).toBeGreaterThan(100);
    expect(keys.filter((k) => !(k in hi))).toEqual([]); expect(keys.filter((k) => !(k in mr))).toEqual([]);
    for (const d of [hi, mr]) keys.forEach((k) => expect(d[k].trim().length).toBeGreaterThan(0));
  });
  it('placeholders {x} are preserved in every language', () => {
    Object.keys(en).filter((k) => /^vl_/.test(k)).forEach((k) => { const ph = (en[k].match(/\{\w+\}/g) || []).sort().join(); expect((hi[k].match(/\{\w+\}/g) || []).sort().join()).toBe(ph); expect((mr[k].match(/\{\w+\}/g) || []).sort().join()).toBe(ph); });
  });
});
