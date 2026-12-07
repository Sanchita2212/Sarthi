// Synthetic DEMO personas (labelled DEMO / SYNTHETIC in config). The generator in synthetic.js turns these into full records.
/** Row: [name, guardian, communityKey, program, attendance[last 8 sessions], daysSinceContact, note, lang, droppedFlag, enrolledDaysAgo?]
 *  Mandatory test personas (behaviour comes from these records + domain/risk.js, never from hardcoded labels):
 *  Sana Shaikh = prolonged gap | Imran Ansari = repeated absences | Deepak Jadhav = safety concern | Kavya Nair = 3 absences after consistent attendance | Meera Kale = new enrolment */
export const PERSONAS = [
['Rohan Kamble','Sunita Kamble','m','Life Skills',[1,1,1,1,1,0,1,1],2,'','mr'],
['Sana Shaikh','Rukhsar Shaikh','b','Livelihood',[0,0,0,0,0,0,0,0],12,'Family may be shifting out of the area','hi'],
['Aditya Pawar','Mahesh Pawar','l','Life Skills',[1,1,1,0,1,1,1,0],4,'','mr'],
['Pooja Yadav','Ramesh Yadav','s','Livelihood',[1,0,1,1,0,0,1,1],6,'Busy with exam preparation','hi'],
['Imran Ansari','Nasreen Ansari','b','Life Skills',[1,1,0,0,0,1,0,0],9,'','hi'],
['Kavya Nair','Lakshmi Nair','m','Livelihood',[1,1,1,1,1,0,0,0],4,'Was enthusiastic and brought friends; absent the last three sessions','en',0,140],
['Salman Khan','Farida Khan','l','Life Skills',[1,0,0,0,0,0,0,0],18,'Started working at a garage','hi',1],
['Neha Gaikwad','Vandana Gaikwad','s','Life Skills',[1,1,1,0,0,1,1,1],3,'','mr'],
['Deepak Jadhav','Sachin Jadhav','m','Livelihood',[1,1,0,1,1,0,0,0],11,'Mother raised a safety concern about evening sessions','mr'],
['Ayesha Siddiqui','Shabana Siddiqui','b','Life Skills',[1,1,1,1,0,1,1,1],2,'','hi'],
['Vikas Chauhan','Raju Chauhan','l','Livelihood',[0,1,0,0,1,0,0,0],14,'Works at a shop after school','hi'],
['Mansi Sawant','Rekha Sawant','s','Life Skills',[1,1,1,1,1,1,0,1],2,'','mr'],
['Faizan Qureshi','Zeenat Qureshi','b','Livelihood',[1,0,0,1,0,0,1,0],10,'','hi'],
['Anjali Mishra','Sunil Mishra','m','Life Skills',[1,1,1,1,1,1,1,1],1,'','hi',0,140],
['Yash Bhosale','Dattaram Bhosale','s','Livelihood',[1,1,1,0,0,0,1,1],5,'','mr'],
['Zoya Pathan','Salma Pathan','l','Life Skills',[1,1,1,1,0,0,0,0],7,'Exam week approaching','hi'],
['Meera Kale','Sunita Kale','s','Life Skills',[],2,'','mr',0,2],
];
export const PERSONA_REFS = ['Walk-in', 'School visit', 'Kavya Nair', 'Mobilizer visit', 'Anjali Mishra']; // referral sources by row index % 5; Meera is referred via a school visit
