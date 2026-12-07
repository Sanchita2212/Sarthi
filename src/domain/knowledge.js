const normalize = (value) => String(value || '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/gi, ' ')
  .trim();

const terms = (value) => [...new Set(normalize(value).split(/\s+/).filter((term) => term.length >= 3))];

function matchingScore(doc, query) {
  const queryTerms = terms(query);
  if (!queryTerms.length) return 0;
  const title = normalize(doc.t);
  const passage = normalize(doc.x);
  let score = 0;
  queryTerms.forEach((term) => {
    if (title.includes(term)) score += 3;
    if (passage.includes(term)) score += 1;
  });
  return score;
}

export function filterKnowledgeDocuments(documents, { query = '', category = '' } = {}) {
  const q = normalize(query);
  return (documents || [])
    .filter((doc) => !category || doc.cat === category)
    .filter((doc) => {
      if (!q) return true;
      const haystack = normalize(`${doc.t} ${doc.x}`);
      return haystack.includes(q) || terms(q).every((term) => haystack.includes(term));
    })
    .sort((a, b) => (b.ts || 0) - (a.ts || 0) || String(a.t).localeCompare(String(b.t)));
}

export function knowledgeOverview(documents) {
  const docs = documents || [];
  const categories = new Set(docs.map((doc) => doc.cat).filter(Boolean));
  const recent = [...docs].sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 3);
  return { total: docs.length, categories: categories.size, recent };
}

export function answerKnowledgeQuestion(documents, question, limit = 3) {
  const query = String(question || '').trim();
  if (!query) return { answer: null, sources: [], insufficient: true, reason: 'empty' };

  const queryTerms = terms(query);
  if (!queryTerms.length) return { answer: null, sources: [], insufficient: true, reason: 'empty' };

  const ranked = (documents || [])
    .map((doc) => ({ doc, score: matchingScore(doc, query) }))
    .filter(({ score }) => score >= 3)
    .sort((a, b) => b.score - a.score || (b.doc.ts || 0) - (a.doc.ts || 0))
    .slice(0, limit);

  if (!ranked.length) return { answer: null, sources: [], insufficient: true, reason: 'no_match' };

  const sources = ranked.map(({ doc, score }) => ({ ...doc, relevance: score }));
  return {
    answer: null,
    sources,
    insufficient: false,
  };
}
