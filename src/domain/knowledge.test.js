import { describe, expect, it } from 'vitest';
import { answerKnowledgeQuestion, filterKnowledgeDocuments, knowledgeOverview } from './knowledge.js';

const docs = [
  { id: 'KD-1', t: 'Safety Escalation', cat: 'Safeguarding', x: 'Safety concerns require a high-priority follow-up.', ts: 300 },
  { id: 'KD-2', t: 'Session Planning', cat: 'Session design', x: 'Choose a format that fits the community objection.', ts: 200 },
];

describe('knowledge search', () => {
  it('filters by title or passage and category', () => {
    expect(filterKnowledgeDocuments(docs, { query: 'safety' }).map((doc) => doc.id)).toEqual(['KD-1']);
    expect(filterKnowledgeDocuments(docs, { category: 'Session design' }).map((doc) => doc.id)).toEqual(['KD-2']);
  });

  it('returns an empty list for unmatched document search', () => {
    expect(filterKnowledgeDocuments(docs, { query: 'Mars colony' })).toEqual([]);
  });

  it('summarizes totals, category count and recent documents', () => {
    expect(knowledgeOverview(docs)).toMatchObject({ total: 2, categories: 2 });
  });

  it('returns source documents for matching evidence', () => {
    const result = answerKnowledgeQuestion(docs, 'How do safety concerns escalate?');
    expect(result.insufficient).toBe(false);
    expect(result.sources[0]).toMatchObject({ id: 'KD-1', cat: 'Safeguarding' });
  });

  it('does not invent an answer when evidence is insufficient', () => {
    expect(answerKnowledgeQuestion(docs, 'Rocket fuel')).toEqual({
      answer: null,
      sources: [],
      insufficient: true,
      reason: 'no_match',
    });
  });
});
