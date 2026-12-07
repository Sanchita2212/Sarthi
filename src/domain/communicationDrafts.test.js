import { describe, expect, it } from 'vitest';
import {
  buildCommunicationAIPrompt,
  generateCommunicationDraft,
  generateLocalCommunicationDraft,
  transitionCommunicationDraft,
  validateCommunicationDraft,
} from './communicationDrafts.js';

const state = {
  beneficiaries: [{ id: 1, n: 'Private Name', ph: '9999999999', c: 'm', p: 'Life Skills' }],
  followups: [{ id: 'FU-1', bid: 1, reason: 'safety', priority: 'High', state: 'open' }],
  sessions: [{ sid: 'CS-1', c: 'm', f: 'Study circle', status: 'scheduled' }],
  feedback: [{ fid: 'FB-1', b: 1, cat: 'safety', o: 'Safety concern' }],
};

describe('communication drafts', () => {
  it('generates local drafts in all supported languages', () => {
    ['en', 'hi', 'mr'].forEach((language) => {
      const draft = generateLocalCommunicationDraft({ category: 'session_reminder', language, channel: 'SMS' });
      expect(draft.text.length).toBeGreaterThan(20);
    });
  });

  it('validates required fields', () => {
    expect(validateCommunicationDraft({ category: 'bad', language: 'fr', channel: 'Email', sources: [] })).toEqual([
      'category',
      'language',
      'channel',
    ]);
  });

  it('uses template fallback and never invents source records', () => {
    const result = generateCommunicationDraft(state, {
      category: 'missed_session',
      language: 'en',
      channel: 'WhatsApp',
      instructions: '',
      sources: ['beneficiary:1'],
    });
    expect(result.ok).toBe(true);
    expect(result.draft.generation).toBe('template');
    expect(result.draft.text).not.toMatch(/9999999999|Private Name|attendance 18/);
  });

  it('builds privacy-safe AI context without names or phones', () => {
    const prompt = buildCommunicationAIPrompt(state, {
      category: 'guardian_engagement',
      language: 'en',
      channel: 'SMS',
      instructions: '',
      sourceIds: ['beneficiary:1'],
    });
    expect(prompt).not.toContain('Private Name');
    expect(prompt).not.toContain('9999999999');
  });

  it('enforces review, approval and archive lifecycle transitions', () => {
    const draft = { id: 'CM-1', status: 'Draft', history: [], text: 'Hello' };
    const reviewed = transitionCommunicationDraft(draft, 'reviewed', 100);
    expect(reviewed.status).toBe('Reviewed');
    expect(transitionCommunicationDraft(reviewed, 'approved', 200).status).toBe('Approved');
    expect(transitionCommunicationDraft(draft, 'approved', 200)).toBeNull();
    expect(transitionCommunicationDraft(reviewed, 'archived', 300).status).toBe('Archived');
  });
});
