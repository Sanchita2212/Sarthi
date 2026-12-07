import { DAY, DATA_LABEL } from '../config/constants.js';
// Knowledge base seed documents. Rule: answers must only come from these passages.
export const KNOWLEDGE_DOCS = [
{t:'Sarthi Mobilization Playbook & Standard Operating Procedures',x:`Sarthi is the Magic Bus Mobilization Assistant for the Mankhurd Centre in Mumbai.
Community mobilization guidelines:
Mobilizers conduct daily door-to-door visits and community engagement across Mandala, Baiganwadi, Lallubhai Compound, and Shivaji Nagar.
Daily target is 3 visits, weekly target is 15 visits, and monthly target is 60 visits.
When parents express safety concerns regarding evening sessions, mobilizers should recommend daytime sessions, parent meet-and-greets, or in-pocket family sessions.
For timing clashes with school or madrasa hours, offer weekend morning or flexible drop-in sessions.
For exam periods in December and March, hold short study circles and exam-stress support sessions.
For monsoon season (June to September), schedule sessions in covered indoor venues or within the residential pockets to avoid waterlogged lanes.
When youth are working or travel fare is a barrier, highlight livelihood placement pathways and offer travel support pilots.`},
{t:'OASYS Attendance & Risk Flag Guidelines',x:`Magic Bus OASYS attendance tracking and early-warning dropout risk model:
Attendance is recorded for each session. Risk scores are calculated based on consecutive absences, overall attendance rate, and gap since last contact.
High risk indicates a risk score of 5 or higher: triggers immediate mobilizer follow-up, home visit, or guardian phone call.
Medium risk indicates a risk score of 3 or 4: placed on the supervisor watchlist.
Low risk indicates active engagement with a score below 3.
A child missing 3 or more consecutive sessions receives 3 risk points. 2 consecutive absences adds 2 points.
Attendance below 50% adds 2 points. No contact in 10 or more days adds 2 points.
Notes indicating exams, work, shifts, or safety concerns add 1 point.
Re-engaged status is assigned when a previously irregular child attends 2 consecutive sessions after prolonged absence.
Dropped-out youth can be reinstated at any time when they resume participation.`}
];

// ---- 13 further SYNTHETIC documents (labelled DEMO / SYNTHETIC; NOT real Magic Bus policy). ----
export const KB_CATEGORIES = ['Playbook', 'Risk & attendance', 'Safeguarding', 'Communication', 'Reporting', 'Data & privacy', 'Session design', 'Referrals', 'Field safety', 'Guardian engagement', 'Training', 'Onboarding', 'Seasonal plan'];
export const KNOWLEDGE_EXTRA = [
['Home Visit Etiquette (synthetic)', 'Field safety', `Mobilizers visit in pairs when entering an unfamiliar lane for the first time.\nIntroduce yourself and the programme before asking about the child.\nAsk permission before entering a home and leave if a guardian asks you to.\nKeep visits under 30 minutes and record the outcome the same day.`],
['Guardian Consent for Enrolment (synthetic)', 'Onboarding', `A guardian must agree to enrolment before a child is registered.\nRecord the guardian name, phone number and preferred language at registration.\nConsent can be withdrawn at any time; a withdrawn child is marked as dropped out.`],
['Referral and Champion Programme (synthetic)', 'Referrals', `Enrolled youth who bring a friend are recorded as referrers on the new child's profile.\nA champion is a youth with at least two successful referrals.\nChampions are thanked at the next community session; no cash rewards are offered.`],
['Safeguarding Escalation Steps (synthetic)', 'Safeguarding', `Any concern about a child's safety is recorded as a safety follow-up with High priority.\nThe mobilizer informs the supervisor on the same day.\nNever promise a guardian confidentiality that cannot be kept.`],
['Message Templates and Tone Guide (synthetic)', 'Communication', `Use the guardian's preferred language: English, Hindi or Marathi.\nWarm tone for routine reminders, formal tone for enrolment letters, urgent tone only after three or more missed sessions.\nAlways address the guardian by name and mention the child by first name.`],
['Monthly Reporting Checklist (synthetic)', 'Reporting', `Before sharing a monthly report confirm that Active, At risk and Dropped out add up to Enrolled.\nExport the attendance, retention and dropout tables.\nNote any community with fewer than three sessions held in the month.`],
['Data Privacy for Field Teams (synthetic)', 'Data & privacy', `Do not share child names or phone numbers over public messaging groups.\nAI drafts must be reviewed by a mobilizer before anything is saved or sent.\nSynthetic demo data must never be mixed with real beneficiary records.`],
['Designing a Community Session (synthetic)', 'Session design', `Choose a format that matches the community's interests and its most common objection.\nAvoid repeating a format that had low turnout twice unless the timing or venue has changed.\nRecord expected and actual attendance after every session.`],
['Handling Safety Objections (synthetic)', 'Guardian engagement', `Offer a parent meet-and-greet and a venue visit before the first session.\nPrefer daytime slots and keep the group inside the residential pocket where possible.\nFollow up within two days of the conversation.`],
['Mobilizer Onboarding Week (synthetic)', 'Training', `Week one: shadow an experienced mobilizer on three pocket walks.\nWeek two: lead attendance and record a visit with supervision.\nMobilizers complete a short quiz on the risk rules before working alone.`],
['Duplicate Visit Prevention (synthetic)', 'Playbook', `Check the visit history before visiting a child.\nIf another mobilizer visited within seven days, coordinate instead of visiting again.\nThe supervisor reviews duplicate-visit warnings every Friday.`],
['Re-engagement After Long Absence (synthetic)', 'Risk & attendance', `For a child absent for six or more sessions, make a guardian call first, then a home visit.\nOffer a flexible drop-in session as the first return point.\nMark the child re-engaged only after two consecutive sessions attended.`],
['Rainy Season Session Plan (synthetic)', 'Seasonal plan', `Move sessions to covered halls between June and September.\nConfirm the venue the day before and send a reminder to guardians.\nKeep an indoor game kit ready in each pocket.`],
];
export const buildKnowledge = (now) => [
  ...KNOWLEDGE_DOCS.map((d, i) => ({ id: `KD-${String(i + 1).padStart(2, '0')}`, t: d.t, x: d.x, cat: i === 0 ? 'Playbook' : 'Risk & attendance', ts: now - (40 - i) * DAY, src: DATA_LABEL })),
  ...KNOWLEDGE_EXTRA.map(([t, cat, x], i) => ({ id: `KD-${String(i + 3).padStart(2, '0')}`, t, x, cat, ts: now - (30 - i) * DAY, src: DATA_LABEL })),
];
