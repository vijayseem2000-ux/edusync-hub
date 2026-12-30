/**
 * EduSync Hub — Seed Metadata (Schools, Teachers, Sample Records & Study Hub)
 */
window.EduSync = window.EduSync || {};

EduSync.SEED_SCHOOLS = [
  {
    schoolCode: 'GHS-SAHRI-01',
    schoolName: 'Govt High School Sahri, Hoshiarpur',
    district: 'Hoshiarpur',
    block: 'Hoshiarpur-I'
  },
  {
    schoolCode: 'GSSS-MODEL-02',
    schoolName: 'Govt Sr. Sec. School Model Town, Hoshiarpur',
    district: 'Hoshiarpur',
    block: 'Hoshiarpur-II'
  }
];

EduSync.SEED_TEACHERS = [
  {
    id: 'tch_sahri_01',
    userId: 'teacher.sahri',
    password: 'sahri123',
    name: 'Vijay Kumar',
    schoolCode: 'GHS-SAHRI-01',
    designation: 'Computer Faculty',
    role: 'teacher'
  },
  {
    id: 'tch_model_02',
    userId: 'teacher.model',
    password: 'model123',
    name: 'Gurpreet Kaur',
    schoolCode: 'GSSS-MODEL-02',
    designation: 'Mathematics Mistress',
    role: 'teacher'
  }
];

// Realistic pre-seeded student records so teachers & admins see immediate analytics
(function () {
  const d = (daysAgo) => {
    const dt = new Date(Date.now() - daysAgo * 86400000);
    return {
      date: dt.toISOString().slice(0, 10),
      time: dt.toLocaleString('en-IN')
    };
  };
  const d0 = d(0), d1 = d(1), d2 = d(2), d3 = d(3), d4 = d(4), d5 = d(5);

  EduSync.SEED_STUDENTS = [
    {
      stId: 'GHS-SAHRI-10A-001',
      schoolCode: 'GHS-SAHRI-01',
      classId: 'CLS-10A',
      class: '10th',
      section: 'A',
      roll: '07',
      name: 'Amanpreet Singh',
      cwsn: false,
      accessPin: '4821',
      status: 'Completed',
      reattemptAllowed: false,
      latestRecordId: 'rec_seed_01',
      latestScore: 30,
      latestMaxMarks: 35,
      latestCompletedAt: d0.time,
      updatedAt: new Date().toISOString()
    },
    {
      stId: 'GHS-SAHRI-10A-002',
      schoolCode: 'GHS-SAHRI-01',
      classId: 'CLS-10A',
      class: '10th',
      section: 'A',
      roll: '14',
      name: 'Simranjeet Kaur',
      cwsn: true,
      accessPin: '5932',
      status: 'Completed',
      reattemptAllowed: false,
      latestRecordId: 'rec_seed_02',
      latestScore: 26,
      latestMaxMarks: 35,
      latestCompletedAt: d1.time,
      updatedAt: new Date().toISOString()
    },
    {
      stId: 'GHS-SAHRI-8B-003',
      schoolCode: 'GHS-SAHRI-01',
      classId: 'CLS-8B',
      class: '8th',
      section: 'B',
      roll: '22',
      name: 'Rohit Sharma',
      cwsn: false,
      accessPin: '6418',
      status: 'Pending',
      reattemptAllowed: false,
      latestRecordId: null,
      latestScore: null,
      latestMaxMarks: 35,
      latestCompletedAt: null,
      updatedAt: new Date().toISOString()
    },
    {
      stId: 'GSSS-MODEL-12A-001',
      schoolCode: 'GSSS-MODEL-02',
      classId: 'CLS-12A',
      class: '12th',
      section: 'A',
      roll: '03',
      name: 'Harleen Kaur',
      cwsn: false,
      accessPin: '7205',
      status: 'Completed',
      reattemptAllowed: false,
      latestRecordId: 'rec_seed_04',
      latestScore: 32,
      latestMaxMarks: 35,
      latestCompletedAt: d0.time,
      updatedAt: new Date().toISOString()
    }
  ];

  EduSync.SEED_RECORDS = [
    {
      id: 'rec_seed_01',
      name: 'Amanpreet Singh',
      schoolCode: 'GHS-SAHRI-01',
      schoolName: 'Govt High School Sahri, Hoshiarpur',
      class: '10th',
      section: 'A',
      roll: '07',
      medium: 'pa',
      cwsn: false,
      total: 30,
      maxMarks: 35,
      percentage: 86,
      grade: 'A+ Exemplary',
      subjectScores: { English: 4, Punjabi: 5, Hindi: 4, Mathematics: 4, Science: 4, 'Social Science': 4, 'Computer Science': 5 },
      attempt_seed: 'ES-10TH-07-DEMO-SEED01',
      shuffle_across_quiz: false,
      selected_question_ids: [],
      timeTakenSec: 1210,
      date: d0.date,
      timestamp: d0.time,
      isDemoSeed: true
    },
    {
      id: 'rec_seed_02',
      name: 'Simranjeet Kaur',
      schoolCode: 'GHS-SAHRI-01',
      schoolName: 'Govt High School Sahri, Hoshiarpur',
      class: '10th',
      section: 'A',
      roll: '14',
      medium: 'en',
      cwsn: true,
      total: 26,
      maxMarks: 35,
      percentage: 74,
      grade: 'A Proficient',
      subjectScores: { English: 4, Punjabi: 4, Hindi: 4, Mathematics: 2, Science: 4, 'Social Science': 4, 'Computer Science': 4 },
      timeTakenSec: 1945,
      date: d1.date,
      timestamp: d1.time,
      isDemoSeed: true
    },
    {
      id: 'rec_seed_03',
      name: 'Rohit Sharma',
      schoolCode: 'GHS-SAHRI-01',
      schoolName: 'Govt High School Sahri, Hoshiarpur',
      class: '8th',
      section: 'B',
      roll: '22',
      medium: 'hi',
      cwsn: false,
      total: 19,
      maxMarks: 35,
      percentage: 54,
      grade: 'B Developing',
      subjectScores: { English: 2, Punjabi: 3, Hindi: 4, Mathematics: 2, Science: 3, 'Social Science': 3, 'Computer Science': 2 },
      timeTakenSec: 1480,
      date: d2.date,
      timestamp: d2.time,
      isDemoSeed: true
    },
    {
      id: 'rec_seed_04',
      name: 'Harleen Kaur',
      schoolCode: 'GSSS-MODEL-02',
      schoolName: 'Govt Sr. Sec. School Model Town, Hoshiarpur',
      class: '12th',
      section: 'A',
      roll: '03',
      medium: 'en',
      cwsn: false,
      total: 32,
      maxMarks: 35,
      percentage: 91,
      grade: 'A+ Exemplary',
      subjectScores: { English: 5, Punjabi: 4, Hindi: 4, Mathematics: 5, Science: 5, 'Social Science': 4, 'Computer Science': 5 },
      timeTakenSec: 1120,
      date: d0.date,
      timestamp: d0.time,
      isDemoSeed: true
    },
    {
      id: 'rec_seed_05',
      name: 'Jaspreet Singh',
      schoolCode: 'GSSS-MODEL-02',
      schoolName: 'Govt Sr. Sec. School Model Town, Hoshiarpur',
      class: '9th',
      section: 'C',
      roll: '19',
      medium: 'pa',
      cwsn: true,
      total: 16,
      maxMarks: 35,
      percentage: 46,
      grade: 'C Needs Guided Remediation',
      subjectScores: { English: 2, Punjabi: 4, Hindi: 2, Mathematics: 1, Science: 2, 'Social Science': 2, 'Computer Science': 3 },
      timeTakenSec: 2300,
      date: d3.date,
      timestamp: d3.time,
      isDemoSeed: true
    },
    {
      id: 'rec_seed_06',
      name: 'Ananya Verma',
      schoolCode: 'GSSS-MODEL-02',
      schoolName: 'Govt Sr. Sec. School Model Town, Hoshiarpur',
      class: '11th',
      section: 'A',
      roll: '11',
      medium: 'hi',
      cwsn: false,
      total: 27,
      maxMarks: 35,
      percentage: 77,
      grade: 'A Proficient',
      subjectScores: { English: 4, Punjabi: 3, Hindi: 5, Mathematics: 4, Science: 4, 'Social Science': 3, 'Computer Science': 4 },
      timeTakenSec: 1340,
      date: d4.date,
      timestamp: d4.time,
      isDemoSeed: true
    }
  ];
})();

// Offline Micro-Learning Study Hub notes across all 7 subjects
EduSync.STUDY_NOTES = [
  {
    subject: 'English',
    fixedLang: 'en',
    title: { en: 'English Grammar & Comprehension', pa: 'English Grammar & Comprehension', hi: 'English Grammar & Comprehension' },
    bullets: {
      en: [
        'Synonyms share meanings (Happy = Joyful); Antonyms oppose (Ancient × Modern).',
        'Parts of Speech: Noun (name), Verb (action), Adjective (describes noun), Adverb (describes verb).',
        'Subject-Verb Agreement: Singular subjects take singular verbs ("She goes to school").',
        'Active to Passive: Object becomes subject ("He writes a letter" → "A letter is written by him").'
      ]
    }
  },
  {
    subject: 'Punjabi',
    fixedLang: 'pa',
    title: { pa: 'ਪੰਜਾਬੀ ਵਿਆਕਰਣ ਅਤੇ ਸਾਹਿਤ' },
    bullets: {
      pa: [
        'ਗੁਰਮੁਖੀ ਲਿਪੀ ਵਿੱਚ 35 ਮੂਲ ਅੱਖਰ ਅਤੇ 3 ਸਵਰ ਵਾਹਕ (ੳ, ਅ, ੲ) ਹਨ।',
        'ਨਾਂਵ (ਨਾਮ), ਪੜਨਾਂਵ (ਨਾਂਵ ਦੀ ਥਾਂ ਵਰਤਿਆ ਜਾਣ ਵਾਲਾ), ਕਿਰਿਆ (ਕੰਮ ਦਾ ਹੋਣਾ) ਅਤੇ ਵਿਸ਼ੇਸ਼ਣ।',
        'ਵਿਰੋਧੀ ਸ਼ਬਦ: ਖੁਸ਼ × ਉਦਾਸ, ਸੱਚ × ਝੂਠ, ਦਿਨ × ਰਾਤ, ਉੱਚਾ × ਨੀਵਾਂ।',
        'ਵਚਨ ਬਦਲੋ: ਕਿਤਾਬ → ਕਿਤਾਬਾਂ, ਮੁੰਡਾ → ਮੁੰਡੇ, ਕਾਪੀ → ਕਾਪੀਆਂ।'
      ]
    }
  },
  {
    subject: 'Hindi',
    fixedLang: 'hi',
    title: { hi: 'हिंदी व्याकरण एवं साहित्य' },
    bullets: {
      hi: [
        'संज्ञा (नाम), सर्वनाम (संज्ञा के स्थान पर), विशेषण (गुण/दोष) और क्रिया (कार्य)।',
        'संधि विच्छेद: विद्यालय = विद्या + आलय, हिमालय = हिम + आलय, सूर्य + उदय = सूर्योदय।',
        'विलोम शब्द: मीठा × कड़वा, सत्य × असत्य, आदर × निरादर, अमृत × विष।',
        'हिंदी दिवस प्रतिवर्ष 14 सितंबर को मनाया जाता है।'
      ]
    }
  },
  {
    subject: 'Mathematics',
    fixedLang: null,
    title: { en: 'Mathematics Key Concepts', pa: 'ਗਣਿਤ ਦੇ ਮੁੱਖ ਨਿਯਮ', hi: 'गणित के मुख्य सूत्र' },
    bullets: {
      en: [
        'BODMAS Order: Brackets → Orders → Division → Multiplication → Addition → Subtraction.',
        'Geometry: Sum of interior angles in a triangle = 180°; Rectangle area = l × b.',
        'Algebra: (a + b)² = a² + 2ab + b² and a² − b² = (a − b)(a + b).',
        'Pythagoras Theorem: In a right triangle, h² = p² + b².'
      ],
      pa: [
        'BODMAS ਨਿਯਮ: ਬ੍ਰੈਕਟ → ਘਾਤ → ਭਾਗ → ਗੁਣਾ → ਜੋੜ → ਘਟਾਓ।',
        'ਤ੍ਰਿਭੁਜ ਦੇ ਤਿੰਨਾਂ ਕੋਣਾਂ ਦਾ ਜੋੜ 180° ਹੁੰਦਾ ਹੈ; ਆਇਤ ਦਾ ਖੇਤਰਫਲ = ਲੰਬਾਈ × ਚੌੜਾਈ।',
        'ਬੀਜਗਣਿਤ: (a + b)² = a² + 2ab + b² ਅਤੇ a² − b² = (a − b)(a + b)।',
        'ਪਾਇਥਾਗੋਰਸ ਪ੍ਰਮੇਯ: ਸਮਕੋਣ ਤ੍ਰਿਭੁਜ ਵਿੱਚ h² = p² + b²।'
      ],
      hi: [
        'BODMAS नियम: कोष्ठक → घात → भाग → गुणा → जोड़ → घटाव।',
        'त्रिभुज के तीनों कोणों का योग 180° होता है; आयत का क्षेत्रफल = लंबाई × चौड़ाई।',
        'बीजगणित: (a + b)² = a² + 2ab + b² और a² − b² = (a − b)(a + b)।',
        'पाइथागोरस प्रमेय: समकोण त्रिभुज में h² = p² + b²।'
      ]
    }
  },
  {
    subject: 'Science',
    fixedLang: null,
    title: { en: 'Science Essentials', pa: 'ਵਿਗਿਆਨ ਦੀਆਂ ਮੁੱਖ ਗੱਲਾਂ', hi: 'विज्ञान के मुख्य तथ्य' },
    bullets: {
      en: [
        'Photosynthesis uses sunlight, CO₂, and water to make glucose and release oxygen.',
        'Human heart has 4 chambers; normal body temperature is 37°C (98.6°F).',
        'SI Units: Force = Newton (N), Energy = Joule (J), Electric Current = Ampere (A).',
        'Neutral pH = 7; Acids have pH < 7 and Bases have pH > 7.'
      ],
      pa: [
        'ਪ੍ਰਕਾਸ਼ ਸੰਸ਼ਲੇਸ਼ਣ ਵਿੱਚ ਪੌਦੇ ਸੂਰਜੀ ਰੋਸ਼ਨੀ, CO₂ ਅਤੇ ਪਾਣੀ ਨਾਲ ਭੋਜਨ ਬਣਾ ਕੇ ਆਕਸੀਜਨ ਛੱਡਦੇ ਹਨ।',
        'ਮਨੁੱਖੀ ਦਿਲ ਦੇ 4 ਖਾਨੇ ਹੁੰਦੇ ਹਨ; ਸਰੀਰ ਦਾ ਆਮ ਤਾਪਮਾਨ 37°C (98.6°F) ਹੈ।',
        'SI ਇਕਾਈਆਂ: ਬਲ = ਨਿਊਟਨ (N), ਊਰਜਾ = ਜੂਲ (J), ਬਿਜਲੀ ਧਾਰਾ = ਐਂਪੀਅਰ (A)।',
        'ਉਦਾਸੀਨ pH = 7; ਤੇਜ਼ਾਬ ਦਾ pH < 7 ਅਤੇ ਖਾਰ ਦਾ pH > 7 ਹੁੰਦਾ ਹੈ।'
      ],
      hi: [
        'प्रकाश संश्लेषण में पौधे सूर्य के प्रकाश, CO₂ और जल से भोजन बनाकर ऑक्सीजन छोड़ते हैं।',
        'मानव हृदय में 4 कक्ष होते हैं; सामान्य शरीर तापमान 37°C (98.6°F) है।',
        'SI मात्रक: बल = न्यूटन (N), ऊर्जा = जूल (J), विद्युत धारा = एम्पियर (A)।',
        'उदासीन pH = 7; अम्ल का pH < 7 और क्षार का pH > 7 होता है।'
      ]
    }
  },
  {
    subject: 'Social Science',
    fixedLang: null,
    title: { en: 'Social Science & Civics', pa: 'ਸਮਾਜਿਕ ਵਿਗਿਆਨ ਅਤੇ ਨਾਗਰਿਕ ਸ਼ਾਸਤਰ', hi: 'सामाजिक विज्ञान एवं नागरिक शास्त्र' },
    bullets: {
      en: [
        'Indian Constitution came into effect on 26 January 1950 (Republic Day).',
        'Punjab is known as the "Land of Five Rivers" with Chandigarh as its capital.',
        'Parliament has two houses: Lok Sabha (Lower) and Rajya Sabha (Upper).',
        'Voting age in India is 18 years (61st Constitutional Amendment).'
      ],
      pa: [
        'ਭਾਰਤੀ ਸੰਵਿਧਾਨ 26 ਜਨਵਰੀ 1950 ਨੂੰ ਲਾਗੂ ਹੋਇਆ (ਗਣਤੰਤਰ ਦਿਵਸ)।',
        'ਪੰਜਾਬ ਨੂੰ "ਪੰਜ ਦਰਿਆਵਾਂ ਦੀ ਧਰਤੀ" ਕਿਹਾ ਜਾਂਦਾ ਹੈ; ਇਸਦੀ ਰਾਜਧਾਨੀ ਚੰਡੀਗੜ੍ਹ ਹੈ।',
        'ਸੰਸਦ ਦੇ ਦੋ ਸਦਨ ਹਨ: ਲੋਕ ਸਭਾ (ਹੇਠਲਾ) ਅਤੇ ਰਾਜ ਸਭਾ (ਉੱਪਰਲਾ)।',
        'ਭਾਰਤ ਵਿੱਚ ਵੋਟ ਪਾਉਣ ਦੀ ਉਮਰ 18 ਸਾਲ ਹੈ।'
      ],
      hi: [
        'भारतीय संविधान 26 जनवरी 1950 को लागू हुआ (गणतंत्र दिवस)।',
        'पंजाब को "पाँच नदियों की भूमि" कहते हैं; इसकी राजधानी चंडीगढ़ है।',
        'संसद के दो सदन हैं: लोकसभा (निम्न) और राज्यसभा (उच्च)।',
        'भारत में मतदान की आयु 18 वर्ष है।'
      ]
    }
  },
  {
    subject: 'Computer Science',
    fixedLang: null,
    title: { en: 'Computer Science & IT Basics', pa: 'ਕੰਪਿਊਟਰ ਸਾਇੰਸ ਅਤੇ ਆਈ.ਟੀ.', hi: 'कंप्यूटर साइंस एवं आई.टी.' },
    bullets: {
      en: [
        'CPU (Central Processing Unit) is the brain of the computer; RAM is volatile memory.',
        '1 Byte = 8 Bits; 1 KB = 1024 Bytes; 1 MB = 1024 KB.',
        'HTML structures web pages; CSS styles them; JavaScript adds interactivity.',
        'Shortcut keys: Ctrl+C (Copy), Ctrl+V (Paste), Ctrl+Z (Undo), F5 (Refresh).'
      ],
      pa: [
        'CPU (ਸੈਂਟਰਲ ਪ੍ਰੋਸੈਸਿੰਗ ਯੂਨਿਟ) ਕੰਪਿਊਟਰ ਦਾ ਦਿਮਾਗ ਹੈ; RAM ਅਸਥਾਈ ਮੈਮੋਰੀ ਹੈ।',
        '1 ਬਾਈਟ = 8 ਬਿੱਟ; 1 KB = 1024 ਬਾਈਟ; 1 MB = 1024 KB।',
        'HTML ਵੈੱਬ ਪੇਜ ਦਾ ਢਾਂਚਾ ਬਣਾਉਂਦਾ ਹੈ; CSS ਡਿਜ਼ਾਈਨ; JavaScript ਇੰਟਰਐਕਟੀਵਿਟੀ।',
        'ਸ਼ਾਰਟਕੱਟ ਕੁੰਜੀਆਂ: Ctrl+C (ਕਾਪੀ), Ctrl+V (ਪੇਸਟ), Ctrl+Z (ਅੰਡੂ), F5 (ਰਿਫ੍ਰੈਸ਼)।'
      ],
      hi: [
        'CPU (सेंट्रल प्रोसेसिंग यूनिट) कंप्यूटर का मस्तिष्क है; RAM अस्थायी मेमोरी है।',
        '1 बाइट = 8 बिट; 1 KB = 1024 बाइट; 1 MB = 1024 KB।',
        'HTML वेब पेज की संरचना बनाता है; CSS डिज़ाइन; JavaScript इंटरएक्टिविटी।',
        'शॉर्टकट कुंजियाँ: Ctrl+C (कॉपी), Ctrl+V (पेस्ट), Ctrl+Z (अनडू), F5 (रिफ्रेश)।'
      ]
    }
  }
];
