export const COMMUNICATION_STATUSES = ['Draft', 'Reviewed', 'Approved', 'Archived'];
export const COMMUNICATION_CATEGORIES = [
  'attendance_reminder',
  'session_reminder',
  'missed_session',
  'guardian_engagement',
  'visit_followup',
  'programme_update',
  'feedback_followup',
  'custom',
];
export const COMMUNICATION_LANGUAGES = ['en', 'hi', 'mr'];
export const COMMUNICATION_CHANNELS = ['SMS', 'WhatsApp', 'Phone call script'];

export function validateCommunicationDraft(payload, state = null) {
  const errors = [];
  if (!COMMUNICATION_CATEGORIES.includes(payload?.category)) errors.push('category');
  if (!COMMUNICATION_LANGUAGES.includes(payload?.language)) errors.push('language');
  if (!COMMUNICATION_CHANNELS.includes(payload?.channel)) errors.push('channel');
  if (String(payload?.instructions || '').trim().length > 500) errors.push('instructions');
  if (String(payload?.text || '').trim().length > 2000) errors.push('text');
  if (!Array.isArray(payload?.sources)) errors.push('sources');
  if (state && (!payload?.sources?.length)) errors.push('source');
  if (state && payload?.sources?.length) {
    const validCount = payload.sources.reduce((count, ref) => {
      const [type, id] = String(ref).split(':');
      const found = type === 'beneficiary'
        ? (state.beneficiaries || []).some((item) => String(item.id) === id)
        : type === 'followup'
          ? (state.followups || []).some((item) => String(item.id) === id)
          : type === 'session'
            ? (state.sessions || []).some((item) => String(item.sid) === id)
            : type === 'feedback'
              ? (state.feedback || []).some((item) => String(item.fid) === id)
              : false;
      return count + (found ? 1 : 0);
    }, 0);
    if (validCount === 0) errors.push('source');
  }
  return errors;
}

const categoryCopy = (category, language) => {
  const copy = {
    en: {
      attendance_reminder: 'Hello, this is a reminder about the next participation session. Please remain available for the scheduled programme.',
      session_reminder: 'Hello, this is a reminder about an upcoming community session. Please confirm participation using the usual programme process.',
      missed_session: 'Hello, we noticed a recent session was missed. Please contact the mobilizer team if you would like support to participate again.',
      guardian_engagement: 'Hello, we would like to continue discussing the programme and hear any questions or concerns.',
      visit_followup: 'Hello, this is a follow-up to the recent field visit. Please respond when convenient.',
      programme_update: 'Hello, there is a programme update to share. Please contact the mobilizer team for the latest information.',
      feedback_followup: 'Hello, thank you for sharing feedback. We would like to continue the conversation and understand any follow-up needed.',
      custom: 'Hello, this is a programme-related message. Please contact the mobilizer team for the relevant information.',
    },
    hi: {
      attendance_reminder: 'नमस्ते, यह अगले भागीदारी सत्र की याद दिलाने का संदेश है। कृपया निर्धारित कार्यक्रम में उपलब्ध रहें।',
      session_reminder: 'नमस्ते, यह आने वाले समुदाय सत्र की याद दिलाने का संदेश है। कृपया सामान्य प्रक्रिया से भागीदारी की पुष्टि करें।',
      missed_session: 'नमस्ते, हाल में एक सत्र छूटने की जानकारी मिली है। फिर से जुड़ने में सहायता चाहिए तो मोबिलाइज़र टीम से संपर्क करें।',
      guardian_engagement: 'नमस्ते, हम कार्यक्रम पर चर्चा जारी रखना चाहते हैं और आपके प्रश्न या चिंताएँ सुनना चाहते हैं।',
      visit_followup: 'नमस्ते, यह हाल की फ़ील्ड विज़िट के बाद का फ़ॉलो-अप संदेश है। सुविधानुसार जवाब दें।',
      programme_update: 'नमस्ते, साझा करने के लिए एक कार्यक्रम अपडेट है। नवीनतम जानकारी के लिए मोबिलाइज़र टीम से संपर्क करें।',
      feedback_followup: 'नमस्ते, फ़ीडबैक साझा करने के लिए धन्यवाद। हमें आगे की बातचीत जारी रखनी है.',
      custom: 'नमस्ते, यह कार्यक्रम से जुड़ा संदेश है। संबंधित जानकारी के लिए मोबिलाइज़र टीम से संपर्क करें।',
    },
    mr: {
      attendance_reminder: 'नमस्कार, हे पुढील सहभाग सत्राची आठवण करून देणारा संदेश आहे. कृपया नियोजित कार्यक्रमासाठी उपलब्ध रहा.',
      session_reminder: 'नमस्कार, हे आगामी सामुदायिक सत्राची आठवण आहे. कृपया सामान्य प्रक्रियेनुसार सहभाग निश्चित करा.',
      missed_session: 'नमस्कार, नुकतेच एक सत्र चुकल्याची माहिती मिळाली. पुन्हा सहभागी होण्यासाठी मदत हव असल्यास मोबिलायझर संघाशी संपर्क करा.',
      guardian_engagement: 'नमस्कार, आम्ही कार्यक्रमाविषयी संवाद सुरू ठेवू इच्छितो आणि तुमचे प्रश्न किंवा चिंता ऐकू इच्छितो.',
      visit_followup: 'नमस्कार, हे नुकत्याच झालेल्या क्षेत्रभेटीनंतरचे पाठपुरावा संदेश आहे. सोईनुसार उत्तर द्या.',
      programme_update: 'नमस्कार, कार्यक्रमाविषयी एक अद्यतन आहे. अलीकडची माहिती मिळवण्यासाठी मोबिलायझर संघाशी संपर्क करा.',
      feedback_followup: 'नमस्कार, अभिप्राय दिल्याबद्दल धन्यवाद. पुढील चर्चा सुरू ठेवून आवश्यक पाठपुरावा समजून घ्यायचा आहे.',
      custom: 'नमस्कार, हा कार्यक्रमाशी संबंधित संदेश आहे. संबंधित माहितीसाठी मोबिलायझर संघाशी संपर्क करा.',
    },
  };
  return copy[language]?.[category] || copy.en.custom;
};

export function buildCommunicationPromptContext(state, payload) {
  const sourceIds = Array.isArray(payload?.sourceIds) ? payload.sourceIds : [];
  const sources = [];
  sourceIds.forEach((ref) => {
    const [type, id] = String(ref).split(':');
    if (type === 'beneficiary') {
      const record = (state.beneficiaries || []).find((item) => String(item.id) === id);
      if (record) sources.push({ type: 'beneficiary_record', id: `beneficiary-${record.id}`, community: record.c, programme: record.p });
    }
    if (type === 'followup') {
      const record = (state.followups || []).find((item) => String(item.id) === id);
      if (record) sources.push({ type: 'followup_record', id: record.id, reason: record.reason, priority: record.priority, status: record.state });
    }
    if (type === 'session') {
      const record = (state.sessions || []).find((item) => String(item.sid) === id);
      if (record) sources.push({ type: 'session_record', id: record.sid, status: record.status, format: record.f, community: record.c });
    }
    if (type === 'feedback') {
      const record = (state.feedback || []).find((item) => String(item.fid) === id);
      if (record) sources.push({ type: 'feedback_record', id: record.fid, category: record.cat || record.t, outcome: record.o });
    }
  });
  return sources;
}

export function buildCommunicationAIPrompt(state, payload) {
  const context = buildCommunicationPromptContext(state, payload);
  let instructions = String(payload.instructions || '').trim();
  const identifyingValues = [
    ...(state.beneficiaries || []).map((item) => item.n),
    ...(state.guardians || []).map((item) => item.n),
  ].filter(Boolean);
  identifyingValues.forEach((value) => {
    instructions = instructions.split(value).join('[name]');
  });
  instructions = instructions.replace(/\b(?:\+?\d[\d\s-]{7,}\d)\b/g, '[phone]');
  return [
    'Write a concise, respectful programme communication draft.',
    'Do not invent names, phone numbers, addresses, facts, dates, promises or eligibility.',
    'Do not imply contact or delivery has happened.',
    `Purpose: ${payload.category}`,
    `Language: ${payload.language}`,
    `Channel: ${payload.channel}`,
    `Additional instruction: ${instructions || 'None'}`,
    `Non-identifying source context: ${JSON.stringify(context)}`,
  ].join('\n');
}

export function generateLocalCommunicationDraft(payload) {
  const text = categoryCopy(payload.category, payload.language);
  return {
    text,
    language: payload.language,
    channel: payload.channel,
    category: payload.category,
  };
}

export function sanitizeCommunicationDraftText(state, text) {
  let safe = String(text || '');
  [...(state.beneficiaries || [])].forEach((beneficiary) => {
    if (beneficiary.n) safe = safe.split(beneficiary.n).join('[name]');
  });
  [...(state.guardians || [])].forEach((guardian) => {
    if (guardian.n) safe = safe.split(guardian.n).join('[name]');
  });
  [...(state.beneficiaries || [])].forEach((beneficiary) => {
    if (beneficiary.ph) safe = safe.split(beneficiary.ph).join('[phone]');
  });
  safe = safe.replace(/\b(?:\+?\d[\d\s-]{7,}\d)\b/g, '[phone]');
  return safe;
}

export function generateCommunicationDraft(state, payload, aiText = null) {
  const errors = validateCommunicationDraft(payload, state);
  if (errors.length) return { ok: false, errors, draft: null };
  const local = generateLocalCommunicationDraft(payload);
  if (typeof aiText === 'string' && aiText.trim()) {
    const safeText = sanitizeCommunicationDraftText(state, aiText);
    return {
      ok: true,
      errors: [],
      draft: {
        ...local,
        text: safeText.trim(),
        generation: 'ai',
      },
    };
  }
  return {
    ok: true,
    errors: [],
    draft: {
      ...local,
      generation: 'template',
    },
  };
}

export function transitionCommunicationDraft(draft, action, now) {
  const status = draft?.status || 'Draft';
  const allowed = action === 'reviewed'
    ? status === 'Draft'
    : action === 'approved'
      ? status === 'Reviewed'
      : action === 'archived'
        ? ['Draft', 'Reviewed', 'Approved'].includes(status)
        : false;
  if (!allowed) return null;
  const nextStatus = action === 'reviewed' ? 'Reviewed' : action === 'approved' ? 'Approved' : 'Archived';
  return {
    ...draft,
    status: nextStatus,
    history: [
      ...(draft.history || []),
      { action, ts: now },
    ],
  };
}
