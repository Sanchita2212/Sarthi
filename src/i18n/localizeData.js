// Localizes synthetic & user-entered names, communities, and data phrases into Hindi (hi) and Marathi (mr).
// Returns the original string unchanged when lang === 'en'.

const NAME_PARTS_HI = {
  // FIRST_F
  Aarohi: 'आरोही', Bhavna: 'भावना', Chaitali: 'चैताली', Diya: 'दिया', Esha: 'ईशा',
  Farah: 'फ़राह', Gauri: 'गौरी', Heena: 'हीना', Isha: 'ईशा', Jyoti: 'ज्योति',
  Komal: 'कोमल', Lata: 'लता', Madhuri: 'माधुरी', Nikita: 'निकिता', Omisha: 'ओमिशा',
  Pallavi: 'पल्लवी', Rani: 'रानी', Shreya: 'श्रेया', Tanvi: 'तन्वी', Uma: 'उमा',
  Vaishnavi: 'वैष्णवी', Yamini: 'यामिनी', Zoha: 'ज़ोहा', Rutuja: 'ऋतुजा', Sakshi: 'साक्षी',
  Aditi: 'अदिति', Simran: 'सिमरन', Pratiksha: 'प्रतीक्षा', Nandini: 'नंदिनी', Rashmi: 'रश्मि',
  Sana: 'सना', Mansi: 'मानसी', Meera: 'मीरा', Priya: 'प्रिया', Neelam: 'नीलम',
  Mitali: 'मिताली', Deepali: 'दीपाली', Rutika: 'ऋतिका',
  // FIRST_M
  Aman: 'अमन', Bilal: 'बिलाल', Chetan: 'चेतन', Dhruv: 'ध्रुव', Eshan: 'ईशान',
  Farhan: 'फ़रहान', Gaurav: 'गौरव', Harsh: 'हर्ष', Irfan: 'इरफ़ान', Jayesh: 'जयेश',
  Kunal: 'कुणाल', Lokesh: 'लोकेश', Mohit: 'मोहित', Nitin: 'नितिन', Omkar: 'ओंकार',
  Pranav: 'प्रणव', Rizwan: 'रिज़वान', Sahil: 'साहिल', Tushar: 'तुषार', Uday: 'उदय',
  Vivek: 'विवेक', Yusuf: 'यूसुफ़', Zubair: 'ज़ुबैर', Ritesh: 'रितेश', Sagar: 'सागर',
  Akash: 'आकाश', Rohit: 'रोहित', Tanmay: 'तन्मय', Siddharth: 'सिद्धार्थ', Vaibhav: 'वैभव',
  Rahul: 'राहुल', Aarav: 'आरव', Imtiyaz: 'इम्तियाज़', Faisal: 'फ़ैसल',
  // GUARDIAN_FIRST_F
  Sunita: 'सुनीता', Rekha: 'रेखा', Vandana: 'वंदना', Shabana: 'शबाना', Zeenat: 'ज़ीनत',
  Salma: 'सलमा', Farida: 'फ़रीदा', Rukhsar: 'रुख़सार', Nasreen: 'नसरीन', Lakshmi: 'लक्ष्मी',
  Meena: 'मीना', Savita: 'सविता', Anita: 'अनीता', Kavita: 'कविता', Mangal: 'मंगल',
  Sheetal: 'शीतल', Rahima: 'रहीमा', Asha: 'आशा', Pushpa: 'पुष्पा', Shobha: 'शोभा',
  // GUARDIAN_FIRST_M
  Ramesh: 'रमेश', Mahesh: 'महेश', Raju: 'राजू', Sachin: 'सचिन', Sunil: 'सुनील',
  Dattaram: 'दत्ताराम', Anwar: 'अनवर', Salim: 'सलीम', Prakash: 'प्रकाश', Sanjay: 'संजय',
  Vijay: 'विजय', Ganesh: 'गणेश', Dilip: 'दिलीप', Rafiq: 'रफ़ीक़', Shankar: 'शंकर',
  Bharat: 'भारत', Nilesh: 'नीलेश', Santosh: 'संतोष', Imtiaz: 'इम्तियाज़', Arun: 'अरुण',
  // SURNAMES & Mobilizer surnames
  Kamble: 'कांबले', Shaikh: 'शेख', Pawar: 'पवार', Yadav: 'यादव', Ansari: 'अंसारी',
  Nair: 'नायर', Khan: 'खान', Gaikwad: 'गायकवाड़', Jadhav: 'जाधव', Siddiqui: 'सिद्दीकी',
  Chauhan: 'चौहान', Sawant: 'सावंत', Qureshi: 'कुरैशी', Mishra: 'मिश्रा', Bhosale: 'भोसले',
  Pathan: 'पठान', More: 'मोरे', Shinde: 'शिंदे', Kulkarni: 'कुलकर्णी', Deshmukh: 'देशमुख',
  Patil: 'पाटिल', Salvi: 'साल्वी', Naik: 'नाइक', Thorat: 'थोरात', Mane: 'माने',
  Gawade: 'गावडे', Rathod: 'राठौड़', Solanki: 'सोलंकी', Memon: 'मेमन', Sayyed: 'सैयद',
  Dalvi: 'दलवी', Chavan: 'चव्हाण', Waghmare: 'वाघमारे', Bansode: 'बनसोडे', Lad: 'लाड',
  Verma: 'वर्मा', Rane: 'राणे', Qazi: 'क़ाज़ी', Jagtap: 'जगताप', Surve: 'सुर्वे',
  Ghag: 'घाग', Lakdawala: 'लकड़ावाला', Tambe: 'तांबे', Parab: 'परब',
  Demo: 'डेमो', Supervisor: 'सुपरवाइज़र', Mobilizer: 'मोबिलाइज़र',
};

const NAME_PARTS_MR = {
  ...NAME_PARTS_HI,
  Kamble: 'कांबळे',
  Gaikwad: 'गायकवाड',
  Patil: 'पाटील',
  Salvi: 'साळवी',
  Naik: 'नाईक',
  Rathod: 'राठोड',
  Bansode: 'बनसोडे',
  Lakdawala: 'लाकडवाला',
  Lakshmi: 'लक्ष्मी',
  Nilesh: 'निलेश',
  Rutuja: 'ऋतुजा',
  Pratiksha: 'प्रतीक्षा',
  Supervisor: 'पर्यवेक्षक',
  Mobilizer: 'मोबिलायझर',
  Sana: 'सना',
  Shaikh: 'शेख',
  Mansi: 'मानसी',
};

const COMMUNITIES = {
  Mandala: { hi: 'मंडला', mr: 'मंडाला' },
  Baiganwadi: { hi: 'बैगनवाड़ी', mr: 'बैगनवाडी' },
  'Lallubhai Compound': { hi: 'लल्लूभाई कंपाउंड', mr: 'लल्लूभाई कंपाऊंड' },
  'Shivaji Nagar': { hi: 'शिवाजी नगर', mr: 'शिवाजी नगर' },
};

const DATA_PHRASES = {
  'Life Skills': { hi: 'जीवन कौशल', mr: 'जीवन कौशल्ये' },
  Livelihood: { hi: 'आजीविका', mr: 'उपजीविका' },
  'Met guardian': { hi: 'अभिभावक से मिले', mr: 'पालकांची भेट झाली' },
  'Met child': { hi: 'बच्चे से मिले', mr: 'मुलाची भेट झाली' },
  'Phone answered': { hi: 'फ़ोन पर बात हुई', mr: 'फोनवर बोलणे झाले' },
  'Not home': { hi: 'घर पर नहीं थे', mr: 'घरी नव्हते' },
  'No answer': { hi: 'कोई उत्तर नहीं मिला', mr: 'उत्तर मिळाले नाही' },
  'Attendance flag': { hi: 'उपस्थिति संकेत', mr: 'उपस्थिती सूचना' },
  'Lanes 1–6': { hi: 'गली 1–6', mr: 'गल्ली १–६' },
  'Lanes 1–4': { hi: 'गली 1–4', mr: 'गल्ली १–४' },
  'Lanes 5–9': { hi: 'गली 5–9', mr: 'गल्ली ५–९' },
  'Main road side': { hi: 'मुख्य सड़क की ओर', mr: 'मुख्य रस्त्याकडे' },
  'Lanes 7–12': { hi: 'गली 7–12', mr: 'गल्ली ७–१२' },
  'Lanes 5–8': { hi: 'गली 5–8', mr: 'गल्ली ५–८' },
  'Market lane': { hi: 'बाज़ार गली', mr: 'बाजार गल्ली' },
  'Temple side': { hi: 'मंदिर की ओर', mr: 'मंदिराकडे' },
  'Station road': { hi: 'स्टेशन रोड', mr: 'स्टेशन रोड' },
  'Lanes 10–14': { hi: 'गली 10–14', mr: 'गल्ली १०–१४' },
  'School side': { hi: 'स्कूल की ओर', mr: 'शाळेकडे' },
  'Evening safety, exam pressure': { hi: 'शाम की सुरक्षा, परीक्षा का दबाव', mr: 'संध्याकाळची सुरक्षितता, परीक्षेचा ताण' },
  'Session timing clashes': { hi: 'सत्र के समय का टकराव', mr: 'सत्राच्या वेळेची अडचण' },
  'Transport cost, early work': { hi: 'आवागमन खर्च, कम उम्र में काम', mr: 'प्रवास खर्च, लवकर काम' },
  'Low parent awareness': { hi: 'अभिभावकों में कम जागरूकता', mr: 'पालकांमध्ये कमी जागरूकता' },
  cricket: { hi: 'क्रिकेट', mr: 'क्रिकेट' },
  dance: { hi: 'नृत्य', mr: 'नृत्य' },
  music: { hi: 'संगीत', mr: 'संगीत' },
  studies: { hi: 'पढ़ाई', mr: 'अभ्यास' },
  careers: { hi: 'करियर', mr: 'करिअर' },
  quiz: { hi: 'प्रश्नोत्तरी', mr: 'प्रश्नमंजुषा' },
  Safety: { hi: 'सुरक्षा', mr: 'सुरक्षा' },
  Timing: { hi: 'समय', mr: 'वेळ' },
  'Cost / transport': { hi: 'खर्च / आवागमन', mr: 'खर्च / प्रवास' },
  Distrust: { hi: 'अविश्वास', mr: 'अविश्वास' },
  'Exam / school': { hi: 'परीक्षा / स्कूल', mr: 'परीक्षा / शाळा' },
  'Family concerns': { hi: 'पारिवारिक चिंताएँ', mr: 'कौटुंबिक चिंता' },
  Other: { hi: 'अन्य', mr: 'इतर' },
  // Session formats (data/sessions.js)
  'Cricket skills clinic': { hi: 'क्रिकेट कौशल शिविर', mr: 'क्रिकेट कौशल्य शिबिर' },
  'Parent meet-and-greet': { hi: 'अभिभावक मिलन एवं संवाद', mr: 'पालक भेट व संवाद' },
  'Daytime dance & music workshop': { hi: 'दिन की नृत्य एवं संगीत कार्यशाला', mr: 'दिवसाची नृत्य व संगीत कार्यशाळा' },
  'Career talk with local alumni': { hi: 'स्थानीय पूर्व छात्रों के साथ करियर संवाद', mr: 'स्थानिक माजी विद्यार्थ्यांशी करिअर संवाद' },
  'Flexible drop-in session': { hi: 'लचीला ड्रॉप-इन सत्र', mr: 'लवचिक ड्रॉप-इन सत्र' },
  'Study circle & exam-stress session': { hi: 'अध्ययन मंडल एवं परीक्षा तनाव सत्र', mr: 'अभ्यास गट व परीक्षा ताण सत्र' },
  'In-pocket family session': { hi: 'बस्ती में पारिवारिक सत्र', mr: 'वस्तीत कौटुंबिक सत्र' },
  'Weekend morning session': { hi: 'सप्ताहांत सुबह का सत्र', mr: 'आठवड्याच्या शेवटी सकाळचे सत्र' },
  'Peer ambassador visit': { hi: 'सहपाठी दूत विज़िट', mr: 'सहकारी दूत भेट' },
  'Travel-support pilot day': { hi: 'यात्रा सहायता पायलट दिवस', mr: 'प्रवास सहाय्य पायलट दिवस' },
  'Classroom talk': { hi: 'कक्षा संवाद', mr: 'वर्ग संवाद' },
  // Feedback risk reasons
  'Unresolved safety concern': { hi: 'अनसुलझी सुरक्षा चिंता', mr: 'न सुटलेली सुरक्षिततेची चिंता' },
};

// Lightweight phonetic transliterator for custom Latin names entered by users (e.g. during registration)
const DIGRAPHS = [
  ['sh', 'श'], ['ch', 'च'], ['th', 'थ'], ['dh', 'ध'], ['ph', 'फ'], ['bh', 'भ'],
  ['kh', 'ख'], ['gh', 'ग'], ['jh', 'झ'], ['ng', 'ंग'], ['aa', 'आ'], ['ee', 'ई'],
  ['oo', 'ऊ'], ['ai', 'ऐ'], ['au', 'औ'],
];
const CONSONANTS = {
  b: 'ब', c: 'क', d: 'द', f: 'फ़', g: 'ग', h: 'ह', j: 'ज', k: 'क', l: 'ल',
  m: 'म', n: 'न', p: 'प', q: 'क', r: 'र', s: 'स', t: 'त', v: 'व', w: 'व',
  x: 'क्स', y: 'य', z: 'ज़',
};
const MATRAS = { a: '', e: 'े', i: 'ि', o: 'ो', u: 'ु' };
const VOWELS_INIT = { a: 'अ', e: 'ए', i: 'इ', o: 'ओ', u: 'उ' };

export function transliterateToDevanagari(word) {
  if (!word || [...word].some((c) => c.charCodeAt(0) > 127)) return word;
  const w = word.toLowerCase();
  let out = '';
  let i = 0;
  let prevWasConsonant = false;

  while (i < w.length) {
    const two = w.slice(i, i + 2);
    const dig = DIGRAPHS.find(([k]) => k === two);
    if (dig) {
      const [, dev] = dig;
      if (['aa', 'ee', 'oo', 'ai', 'au'].includes(two)) {
        if (prevWasConsonant) {
          out += { aa: 'ा', ee: 'ी', oo: 'ू', ai: 'ै', au: 'ौ' }[two];
        } else {
          out += dev;
        }
        prevWasConsonant = false;
      } else {
        out += dev;
        prevWasConsonant = true;
      }
      i += 2;
      continue;
    }

    const ch = w[i];
    if (ch in VOWELS_INIT) {
      out += prevWasConsonant ? MATRAS[ch] : VOWELS_INIT[ch];
      prevWasConsonant = false;
    } else if (ch in CONSONANTS) {
      out += CONSONANTS[ch];
      prevWasConsonant = true;
    } else {
      out += ch;
      prevWasConsonant = false;
    }
    i += 1;
  }
  return out;
}

export function localizeName(name, lang) {
  if (!name || lang === 'en') return name || '';
  const dict = lang === 'mr' ? NAME_PARTS_MR : NAME_PARTS_HI;
  return String(name)
    .split(/\s+/)
    .map((part) => {
      if (!part) return '';
      const clean = part.replace(/[^a-zA-Z]/g, '');
      if (clean && dict[clean]) return part.replace(clean, dict[clean]);
      return transliterateToDevanagari(part);
    })
    .join(' ');
}

export function localizeCommunity(name, lang) {
  if (!name || lang === 'en') return name || '';
  return COMMUNITIES[name]?.[lang] || transliterateToDevanagari(name);
}

export function localizeText(text, lang) {
  if (!text || lang === 'en') return text || '';
  if (DATA_PHRASES[text]?.[lang]) return DATA_PHRASES[text][lang];

  const consecMatch = String(text).match(/^(\d+)\s+consecutive absences$/i);
  if (consecMatch) {
    const n = consecMatch[1];
    return lang === 'mr' ? `सलग ${n} गैरहजेरी` : `${n} लगातार अनुपस्थितियाँ`;
  }

  const attPctMatch = String(text).match(/^attendance (\d+)% over last (\d+) sessions$/i);
  if (attPctMatch) {
    const [, pct, len] = attPctMatch;
    return lang === 'mr'
      ? `मागील ${len} सत्रांत ${pct}% उपस्थिती`
      : `पिछले ${len} सत्रों में ${pct}% उपस्थिति`;
  }

  const noContactMatch = String(text).match(/^no contact in (\d+) days$/i);
  if (noContactMatch) {
    const d = noContactMatch[1];
    return lang === 'mr' ? `${d} दिवसांपासून संपर्क नाही` : `${d} दिनों से कोई संपर्क नहीं`;
  }

  const notesMentionMatch = String(text).match(/^notes mention [“"](.+)[”"]$/i);
  if (notesMentionMatch) {
    const word = notesMentionMatch[1];
    return lang === 'mr' ? `नोंदींमध्ये “${word}” चा उल्लेख` : `नोट्स में “${word}” का उल्लेख`;
  }

  const openConcernsMatch = String(text).match(/^(\d+)\s+unresolved feedback concerns?$/i);
  if (openConcernsMatch) {
    const n = openConcernsMatch[1];
    return lang === 'mr' ? `${n} न सुटलेल्या अभिप्राय तक्रारी` : `${n} अनसुलझी फ़ीडबैक चिंताएँ`;
  }

  return text;
}
