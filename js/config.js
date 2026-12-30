/**
 * EduSync Hub — Global Configuration, Constants & Language Rules
 * Theme: Flexible and Inclusive Smart Education Ecosystem (PICTES Classes 6th–12th)
 */
window.EduSync = window.EduSync || {};

EduSync.CONFIG = {
  APP_NAME: 'EduSync Hub',
  VERSION: '3.0',
  SUBTITLE: 'Flexible & Inclusive Smart Education Ecosystem',
  BOARD_NAME: 'Punjab Information & Communication Technology Education Society (PICTES)',
  INITIATIVE: 'Mission Raftaar · Department of School Education, Punjab',
  DEVELOPER_CREDIT: 'Developed by Vijay Kumar, Computer Faculty · GHS Sahri, Hoshiarpur (SH26-HSP-6346)',

  // Classes supported
  CLASSES: ['6th', '7th', '8th', '9th', '10th', '11th', '12th'],
  SECTIONS: ['A', 'B', 'C', 'D', 'E'],

  // Media / Languages
  MEDIUMS: [
    { code: 'en', label: 'English', native: 'English', speechLang: 'en-IN', badge: 'EN' },
    { code: 'pa', label: 'Punjabi', native: 'ਪੰਜਾਬੀ', speechLang: 'pa-IN', badge: 'PA' },
    { code: 'hi', label: 'Hindi', native: 'हिन्दी', speechLang: 'hi-IN', badge: 'HI' }
  ],

  // 7 Core Subjects × 5 random questions = 35 Marks
  SUBJECTS: [
    { key: 'English', short: 'English', icon: '📘', fixedLang: 'en', labelPa: 'ਅੰਗਰੇਜ਼ੀ', labelHi: 'अंग्रेज़ी' },
    { key: 'Punjabi', short: 'Punjabi', icon: '📙', fixedLang: 'pa', labelPa: 'ਪੰਜਾਬੀ', labelHi: 'पंजाबी' },
    { key: 'Hindi', short: 'Hindi', icon: '📗', fixedLang: 'hi', labelPa: 'ਹਿੰਦੀ', labelHi: 'हिन्दी' },
    { key: 'Mathematics', short: 'Math', icon: '📐', fixedLang: null, labelPa: 'ਗਣਿਤ', labelHi: 'गणित' },
    { key: 'Science', short: 'Science', icon: '🔬', fixedLang: null, labelPa: 'ਵਿਗਿਆਨ', labelHi: 'विज्ञान' },
    { key: 'Social Science', short: 'Social Science', icon: '🌍', fixedLang: null, labelPa: 'ਸਮਾਜਿਕ ਵਿਗਿਆਨ', labelHi: 'सामाजिक विज्ञान' },
    { key: 'Computer Science', short: 'Computer', icon: '💻', fixedLang: null, labelPa: 'ਕੰਪਿਊਟਰ ਸਾਇੰਸ', labelHi: 'कंप्यूटर साइंस' }
  ],

  QUESTIONS_PER_SUBJECT: 5,
  TOTAL_QUESTIONS: 35,
  STANDARD_TIME_SEC: 30 * 60, // 30:00
  CWSN_EXTRA_SEC: 15 * 60,    // +15:00 = 45:00 total
  REMEDIATION_THRESHOLD: 2,   // <= 2/5 triggers Formative Remediation Alert

  // Storage keys
  IDB_NAME: 'edusync_hub_db',
  IDB_VERSION: 3,
  LS_PREFIX: 'edusync_v3_',
  DEFAULT_QB_VERSION: 1.0,

  // Supabase Cloud Backend Credentials (IndexedDB remains offline-first fallback)
  DEFAULT_SYNC_PROVIDER: 'supabase',
  SUPABASE_URL: 'https://wsozmnesyopzasbwhagc.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_w0mNdvqVe-x1upumRiU1GA_vG3W-a3W',
  SUPABASE_TABLES: {
    schools: 'schools',
    students: 'students',
    quizAttempts: 'quiz_attempts',
    questionBankMeta: 'question_bank_meta',
    questions: 'questions',
    teachers: 'teachers'
  },

  // Utility: Generate deterministic Class_ID (e.g., "10th", "A" -> "CLS-10A")
  makeClassId(cls, section = 'A') {
    const num = String(cls || '10th').replace(/[^0-9]/g, '') || '10';
    const sec = String(section || 'A').replace(/[^a-zA-Z0-9]/g, '').toUpperCase() || 'A';
    return `CLS-${num}${sec}`;
  },

  // Utility: Generate clean readable School_Code from UDISE or School Name
  generateSchoolCode(schoolName = '', udise = '') {
    const cleanUdise = String(udise || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (cleanUdise.length >= 4) return cleanUdise.slice(0, 14);
    const words = String(schoolName || 'SCH').trim().toUpperCase().replace(/[^A-Z0-9\s]/g, '').split(/\s+/).filter(Boolean);
    const prefix = words.slice(0, 3).map((w) => w.slice(0, 3)).join('-') || 'SCH';
    const suffix = String(Math.floor(100 + Math.random() * 900));
    return `${prefix}-${suffix}`;
  },

  // Utility: Generate short, teacher-friendly strong password
  generatePassword(length = 8) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    let out = '';
    if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
      const buf = new Uint32Array(length);
      window.crypto.getRandomValues(buf);
      for (let i = 0; i < length; i++) out += chars[buf[i] % chars.length];
    } else {
      for (let i = 0; i < length; i++) out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  },

  // Utility: Generate cryptographically random 4-digit numeric Student PIN (1000..9999)
  generatePin(length = 4) {
    if (length === 4) {
      if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
        const buf = new Uint32Array(1);
        window.crypto.getRandomValues(buf);
        return String(1000 + (buf[0] % 9000));
      }
      return String(1000 + Math.floor(Math.random() * 9000));
    }
    let out = '';
    for (let i = 0; i < length; i++) out += String(Math.floor(Math.random() * 10));
    return out;
  },

  // Default Admin credential (demo evaluation)
  DEFAULT_ADMIN: {
    userId: 'admin',
    password: 'admin123',
    name: 'District System Administrator',
    role: 'admin',
    title: 'PICTES EduSync Hub Admin'
  },

  // Strict Language Display Helper
  getEffectiveLanguage(subjectKey, studentMedium) {
    const subj = this.SUBJECTS.find(s => s.key === subjectKey);
    if (subj && subj.fixedLang) return subj.fixedLang;
    return ['en', 'pa', 'hi'].includes(studentMedium) ? studentMedium : 'en';
  },

  getSpeechLang(langCode) {
    if (langCode === 'pa') return 'pa-IN';
    if (langCode === 'hi') return 'hi-IN';
    return 'en-IN';
  },

  getLangLabel(langCode) {
    if (langCode === 'pa') return 'ਪੰਜਾਬੀ (Gurmukhi)';
    if (langCode === 'hi') return 'हिन्दी (Devanagari)';
    return 'English';
  },

  getShortSubject(subjectKey) {
    const subj = this.SUBJECTS.find(s => s.key === subjectKey);
    return subj ? subj.short : subjectKey;
  },

  getSubjectIcon(subjectKey) {
    const subj = this.SUBJECTS.find(s => s.key === subjectKey);
    return subj ? subj.icon : '📖';
  },

  getLocalizedQuestion(questionObj, studentMedium) {
    const lang = this.getEffectiveLanguage(questionObj.subject, studentMedium);
    let qText = questionObj[`question_${lang}`];
    let opts = questionObj[`options_${lang}`];

    // Strict fallback ONLY if a custom admin question left that language blank
    const usedFallback = (!qText || !Array.isArray(opts) || opts.length < 4 || opts.some(o => !String(o).trim()));
    if (usedFallback) {
      for (const tryLang of ['en', 'pa', 'hi']) {
        const candidateQ = questionObj[`question_${tryLang}`];
        const candidateO = questionObj[`options_${tryLang}`];
        if (candidateQ && Array.isArray(candidateO) && candidateO.length >= 4 && candidateO.every(o => String(o).trim() !== '')) {
          qText = candidateQ;
          opts = candidateO;
          break;
        }
      }
    }

    return {
      lang,
      speechLang: this.getSpeechLang(lang),
      langLabel: this.getLangLabel(lang),
      text: qText || 'Untitled Question',
      options: (opts || ['', '', '', '']).slice(0, 4),
      usedFallback
    };
  },

  getCompetencyGrade(score, total = 35) {
    const pct = total > 0 ? Math.round((score / total) * 100) : 0;
    if (pct >= 85) return { code: 'A+', label: 'A+ Exemplary', color: 'emerald', remark: 'Exemplary mastery across subjects. Ready for enrichment challenges.' };
    if (pct >= 70) return { code: 'A', label: 'A Proficient', color: 'blue', remark: 'Proficient competency. Continue consistent practice to reach mastery.' };
    if (pct >= 50) return { code: 'B', label: 'B Developing', color: 'amber', remark: 'Developing competency. Focused revision recommended in lower-scoring areas.' };
    return { code: 'C', label: 'C Needs Guided Remediation', color: 'red', remark: 'Needs guided remediation and foundational concept reinforcement.' };
  },

  // Utility: Fisher-Yates shuffle (pure, returns new array; accepts optional PRNG function)
  shuffle(arr, rng = Math.random) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  },

  // Utility: Generate a cryptographically strong, unique per-attempt seed string
  createAttemptSeed(roll = '', cls = '') {
    let randHex = '';
    if (typeof window !== 'undefined' && window.crypto && typeof window.crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(2);
      window.crypto.getRandomValues(buf);
      randHex = buf[0].toString(36).toUpperCase() + buf[1].toString(36).toUpperCase();
    } else {
      randHex = Math.random().toString(36).slice(2, 10).toUpperCase();
    }
    const tsPart = Date.now().toString(36).toUpperCase();
    const perfPart = (typeof performance !== 'undefined' && performance.now)
      ? Math.floor(performance.now() * 100).toString(36).toUpperCase()
      : '0';
    const rollPart = String(roll || 'NA').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8) || 'NA';
    const clsPart = String(cls || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    return `ES-${clsPart}-${rollPart}-${tsPart}-${perfPart}-${randHex}`;
  },

  // Utility: Deterministic 32-bit FNV-1a hash from seed string -> Mulberry32 PRNG
  createSeededRng(seedStr) {
    let h = 2166136261 >>> 0;
    const s = String(seedStr || 'edusync-default');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    let a = h >>> 0;
    return function nextRand() {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  },

  // Utility: Shuffle 4 options (A/B/C/D) using Fisher-Yates & remap correct_index accurately
  shuffleOptionsWithMapping(options, originalCorrectIndex, rng = Math.random) {
    const safeOpts = Array.isArray(options) ? options.slice(0, 4) : ['', '', '', ''];
    while (safeOpts.length < 4) safeOpts.push('');
    const origCorrect = Math.min(3, Math.max(0, parseInt(originalCorrectIndex, 10) || 0));

    // Pair each option with its original index [0..3], then shuffle pairs
    const indexed = safeOpts.map((text, origIdx) => ({ text, origIdx }));
    const shuffled = this.shuffle(indexed, rng);

    const newOptions = shuffled.map((item) => item.text);
    const optionOrder = shuffled.map((item) => item.origIdx); // e.g. [2,0,3,1]
    const newCorrectIndex = shuffled.findIndex((item) => item.origIdx === origCorrect);

    return {
      options: newOptions,
      optionOrder,
      correctIndex: newCorrectIndex >= 0 ? newCorrectIndex : 0,
      originalCorrectIndex: origCorrect
    };
  },

  // Utility: HTML escape to prevent XSS
  esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  // Utility: Generate compact unique ID
  uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  },

  // Utility: Format seconds to MM:SS
  formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  },

  // Utility: ISO local date YYYY-MM-DD
  todayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  },

  // Utility: Normalize class label (e.g., "6" -> "6th")
  normalizeClass(val) {
    const clean = String(val ?? '').trim().toLowerCase().replace(/^class\s*/i, '');
    const map = { '6': '6th', '6th': '6th', '7': '7th', '7th': '7th', '8': '8th', '8th': '8th', '9': '9th', '9th': '9th', '10': '10th', '10th': '10th', '11': '11th', '11th': '11th', '12': '12th', '12th': '12th' };
    return map[clean] || '10th';
  }
};
