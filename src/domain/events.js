// Structured activity events + audit entries (pure builders). The reducer assigns ids from state.seq and appends them.
export const buildEvent = (type, { entity, entityId, bid = null, data = {} }, now, user) => ({ type, entity, entityId, bid, data, user: user?.id ?? null, ts: now });
export const buildAudit = ({ action, entity, entityId, prev = null, next = null }, now, user) => ({ action, entity, entityId, prev, next, user: user?.name ?? 'system', ts: now });
/** Events touching one beneficiary, newest first (timeline). */
export const eventsForBeneficiary = (events, bid) => events.filter((e) => e.bid === bid).sort((a, b) => b.ts - a.ts);
