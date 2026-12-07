import { DUP_VISIT_DAYS, FIELD_MAP } from '../config/constants.js';
import { daysBetween, isSameDay, startOfDay } from './dates.js';
import { followUpStatus } from './followup.js';

const isInRange = (ts, from, to) => (from == null || startOfDay(ts) >= startOfDay(from)) && (to == null || startOfDay(ts) <= startOfDay(to));
const currentAssignments = (state) => (state.mobilizerAssignments || []).filter((x) => !x.endedAt);
const byRecent = (a, b) => b.ts - a.ts;

export function validateMobilizerAssignment(state, mob, community) {
  if (!state.mobilizers?.some((x) => x.i === mob)) return 'invalid_mobilizer';
  if (!Object.hasOwn(state.communities || {}, community)) return 'invalid_community';
  return null;
}

export function findDuplicateVisit(visits, candidate) {
  if (!candidate || candidate.bid == null || candidate.mob == null || candidate.ts == null) return null;
  const type = String(candidate.type || '').trim().toLowerCase();
  return (visits || []).find((visit) => {
    if (visit.vid === candidate.vid || visit.bid !== candidate.bid) return false;
    const sameMobilizerRepeat = visit.mob === candidate.mob
      && isSameDay(visit.ts, candidate.ts)
      && String(visit.type || '').trim().toLowerCase() === type;
    const crossMobilizerRepeat = visit.mob !== candidate.mob
      && Math.abs(daysBetween(visit.ts, candidate.ts)) <= DUP_VISIT_DAYS;
    return sameMobilizerRepeat || crossMobilizerRepeat;
  }) || null;
}

export function filterFieldVisits(state, filters = {}) {
  const beneficiaries = new Map((state.beneficiaries || []).map((b) => [b.id, b]));
  const mobilizers = new Map((state.mobilizers || []).map((m) => [m.i, m]));
  const query = String(filters.query || '').trim().toLocaleLowerCase();
  return (state.visits || []).filter((v) => {
    const b = beneficiaries.get(v.bid), community = b?.c;
    if (filters.community && community !== filters.community) return false;
    if (filters.mob != null && filters.mob !== '' && v.mob !== Number(filters.mob)) return false;
    if (filters.outcome && v.res !== filters.outcome) return false;
    if (filters.status === 'completed' && ['Not home', 'No answer'].includes(v.res)) return false;
    if (filters.status === 'attempted' && !['Not home', 'No answer'].includes(v.res)) return false;
    if (!isInRange(v.ts, filters.from, filters.to)) return false;
    if (query && ![b?.n, state.communities?.[community]?.n, mobilizers.get(v.mob)?.n, v.res, v.note, v.type].some((x) => String(x || '').toLocaleLowerCase().includes(query))) return false;
    return true;
  }).sort(byRecent).map((visit) => ({ visit, beneficiary: beneficiaries.get(visit.bid), mobilizer: mobilizers.get(visit.mob), community: beneficiaries.get(visit.bid)?.c }));
}

export function communityCoverage(state, filters = {}, now = Date.now()) {
  const communities = Object.keys(state.communities || {}).filter((c) => !filters.community || filters.community === c);
  const mobilizers = (state.mobilizers || []).filter((m) => filters.mob == null || filters.mob === '' || m.i === Number(filters.mob));
  const mobIds = new Set(mobilizers.map((m) => m.i));
  const assigned = new Set(currentAssignments(state).filter((a) => mobIds.has(a.mob) && communities.includes(a.community)).map((a) => a.community));
  const visits = filterFieldVisits(state, filters).filter(({ visit }) => mobIds.has(visit.mob));
  const visited = new Set(visits.map(({ community }) => community).filter((c) => communities.includes(c)));
  const visitCounts = new Map();
  visits.forEach(({ community }) => visitCounts.set(community, (visitCounts.get(community) || 0) + 1));
  const followups = (state.followups || []).filter((f) => {
    const b = state.beneficiaries.find((x) => x.id === f.bid);
    return (!filters.community || b?.c === filters.community)
      && (filters.mob == null || filters.mob === '' || f.mob === Number(filters.mob))
      && isInRange(f.state === 'completed' ? f.completed ?? f.due : f.due, filters.from, filters.to);
  });
  const overdueFollowups = followups.filter((f) => followUpStatus(f, now) === 'Overdue').length;
  const completedFollowups = followups.filter((f) => f.state === 'completed').length;
  const unassignedFollowups = followups.filter((f) => !state.mobilizers?.some((m) => m.i === f.mob)).length;
  const activeMobilizerIds = new Set(visits.map(({ visit }) => visit.mob));
  const total = communities.length;
  return {
    totalCommunities: total,
    assignedCommunities: assigned.size,
    unassignedCommunities: total - assigned.size,
    assignedCoverage: total ? Math.round((assigned.size / total) * 100) : 0,
    visitCoveredCommunities: visited.size,
    communitiesWithoutRecentVisits: total - visited.size,
    visitCoverage: total ? Math.round((visited.size / total) * 100) : 0,
    totalMobilizers: mobilizers.length,
    activeMobilizers: activeMobilizerIds.size,
    totalVisits: visits.length,
    completedFollowups,
    overdueFollowups,
    unassignedFollowups,
    visitsByCommunity: Object.fromEntries(communities.map((c) => [c, visitCounts.get(c) || 0])),
  };
}

export function mobilizerProfile(state, mobId, now = Date.now()) {
  const mobilizer = state.mobilizers?.find((m) => m.i === Number(mobId));
  if (!mobilizer) return null;
  const visits = (state.visits || []).filter((v) => v.mob === mobilizer.i).sort(byRecent);
  const followups = (state.followups || []).filter((f) => f.mob === mobilizer.i);
  const openFollowups = followups.filter((f) => f.state !== 'completed');
  const completedFollowups = followups.filter((f) => f.state === 'completed');
  const overdueFollowups = openFollowups.filter((f) => followUpStatus(f, now) === 'Overdue');
  const feedback = (state.feedback || []).filter((f) => f.mob === mobilizer.i).sort((a, b) => b.ts - a.ts);
  const assignments = currentAssignments(state).filter((a) => a.mob === mobilizer.i);
  const communityIds = [...new Set(assignments.map((a) => a.community))];
  const activities = [
    ...visits.map((visit) => ({ id: visit.vid, type: 'visit', ts: visit.ts, record: visit })),
    ...followups.flatMap((f) => (f.hist || []).map((entry, i) => ({ id: `${f.id}-${i}`, type: 'followup', ts: entry.ts, record: f, entry }))),
    ...feedback.map((record) => ({ id: record.fid, type: 'feedback', ts: record.ts, record })),
  ].sort(byRecent);
  const beneficiaries = (state.beneficiaries || []).filter((b) => b.mob === mobilizer.i);
  return {
    mobilizer,
    communityIds,
    communities: communityIds.map((id) => ({ id, community: state.communities[id] })),
    assignedBeneficiaries: beneficiaries.length,
    totalVisits: visits.length,
    recentVisits: visits.slice(0, 10),
    completedFollowups,
    pendingFollowups: openFollowups.length,
    overdueFollowups: overdueFollowups.length,
    workload: openFollowups.length,
    feedback,
    activities: activities.slice(0, 30),
    lastActivity: activities[0]?.ts ?? null,
  };
}

export function filterMobilizers(state, filters = {}, now = Date.now()) {
  const query = String(filters.query || '').trim().toLocaleLowerCase();
  return (state.mobilizers || []).map((m) => mobilizerProfile(state, m.i, now)).filter((p) => {
    if (filters.community && !p.communityIds.includes(filters.community)) return false;
    if (filters.activity === 'visits' && p.totalVisits === 0) return false;
    if (filters.activity === 'followups' && p.pendingFollowups === 0) return false;
    if (filters.activity === 'inactive' && (p.lastActivity == null || daysBetween(p.lastActivity, now) < FIELD_MAP.RECENT_VISIT_DAYS)) return false;
    if (filters.activity === 'recent' && (p.lastActivity == null || daysBetween(p.lastActivity, now) >= FIELD_MAP.RECENT_VISIT_DAYS)) return false;
    if (filters.workload === 'none' && p.workload > 0) return false;
    if (filters.workload === 'low' && (p.workload < 1 || p.workload > 5)) return false;
    if (filters.workload === 'high' && p.workload <= 5) return false;
    if (query && ![p.mobilizer.n, p.mobilizer.id, ...p.communities.map((x) => x.community?.n)].some((x) => String(x || '').toLocaleLowerCase().includes(query))) return false;
    return true;
  });
}

export function followUpDistribution(state, now = Date.now()) {
  const open = (state.followups || []).filter((f) => f.state !== 'completed');
  const byMobilizer = Object.fromEntries((state.mobilizers || []).map((m) => [m.i, open.filter((f) => f.mob === m.i).length]));
  const byCommunity = Object.fromEntries(Object.keys(state.communities || {}).map((c) => [c, open.filter((f) => state.beneficiaries.find((b) => b.id === f.bid)?.c === c).length]));
  const byPriority = Object.fromEntries(['High', 'Medium', 'Low'].map((p) => [p, open.filter((f) => f.priority === p).length]));
  return {
    unassigned: open.filter((f) => !state.mobilizers?.some((m) => m.i === f.mob)),
    overdue: open.filter((f) => followUpStatus(f, now) === 'Overdue'),
    byMobilizer,
    byCommunity,
    byPriority,
  };
}
