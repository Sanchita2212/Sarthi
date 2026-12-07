export const COMMUNITIES = {
m:{n:'Mandala',age:'13–17',int:['cricket','dance'],iss:'Evening safety, exam pressure',mapLocation:{lat:19.052, lng:72.928}},
b:{n:'Baiganwadi',age:'12–16',int:['music','studies'],iss:'Session timing clashes',mapLocation:{lat:19.061, lng:72.934}},
l:{n:'Lallubhai Compound',age:'14–18',int:['careers','cricket'],iss:'Transport cost, early work',mapLocation:{lat:19.047, lng:72.938}},
s:{n:'Shivaji Nagar',age:'12–15',int:['dance','quiz'],iss:'Low parent awareness',mapLocation:{lat:19.058, lng:72.923}}
};
/** Original 12 feedback rows [community, theme, outcome, note, referrer?] - kept as the first records of the generated set. */
export const FB_SEED = [
['m','Safety','Refused','Parents worried about evening sessions'],['m','Safety','Refused','Girls not allowed out after dark'],['m','Safety','Undecided','Wants to see the venue first'],['m','Exam / school','Undecided','Exams in December'],['b','Timing','Refused','Clashes with madrasa hours'],['b','Timing','Refused','Prefers weekend mornings'],['l','Cost / transport','Refused','No bus fare for the session'],['l','Cost / transport','Refused','Travel is too far'],['l','Distrust','Undecided','Unsure what the programme offers'],['s','Distrust','Undecided','Parents unsure what Magic Bus does'],['s','Distrust','Undecided','Wants to meet a mentor first'],['s','Other','Interested','Heard from a neighbour','Mansi Sawant']
];
export const OBJECTION_THEMES = ['Safety', 'Timing', 'Cost / transport', 'Distrust', 'Exam / school', 'Family concerns', 'Other'];
// Dominant objection themes per community (synthetic): used by the generator and as session-fit signal.
export const COMMUNITY_THEMES = {
  m: [['Safety', 40], ['Exam / school', 20], ['Family concerns', 15], ['Timing', 10], ['Cost / transport', 5], ['Distrust', 5], ['Other', 5]],
  b: [['Timing', 45], ['Family concerns', 15], ['Safety', 10], ['Exam / school', 10], ['Cost / transport', 10], ['Distrust', 5], ['Other', 5]],
  l: [['Cost / transport', 40], ['Distrust', 15], ['Family concerns', 10], ['Timing', 10], ['Safety', 10], ['Other', 10], ['Exam / school', 5]],
  s: [['Distrust', 40], ['Family concerns', 20], ['Safety', 10], ['Timing', 10], ['Exam / school', 10], ['Cost / transport', 5], ['Other', 5]],
};
export const FEEDBACK_NOTES = {
  'Safety': ['Parents worried about evening sessions', 'Girls not allowed out after dark', 'Wants to see the venue first', 'Concerned about the walk home'],
  'Timing': ['Clashes with school hours', 'Prefers weekend mornings', 'Child helps at home in the evening', 'Madrasa timing overlaps'],
  'Cost / transport': ['No bus fare for the session', 'Travel is too far', 'Cannot spare the fare daily', 'Asked about travel support'],
  'Distrust': ['Unsure what the programme offers', 'Wants to meet a mentor first', 'Asked who funds the programme', 'Heard mixed things from neighbours'],
  'Exam / school': ['Exams coming up', 'Board exam preparation', 'School asked to focus on studies', 'Tuition clashes with sessions'],
  'Family concerns': ['Elders unsure about mixed groups', 'Family travelling for a festival', 'Father wants child to earn first', 'Mother wants a relative to accompany'],
  'Other': ['Heard from a neighbour', 'Interested in the sports activities', 'Asked for the next session date', 'Brother attended earlier'],
};
