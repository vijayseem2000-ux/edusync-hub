/**
 * EduSync Hub — Modular Client-Side Storage Layer
 * Primary Engine: IndexedDB (large offline capacity, fast indexed reads)
 * Automatic Fallback: localStorage (if IndexedDB is unavailable/blocked)
 */
window.EduSync = window.EduSync || {};

EduSync.DB = (function () {
  const CFG = EduSync.CONFIG;
  const STORES = ['questions', 'schools', 'teachers', 'students', 'records', 'meta', 'syncQueue'];
  const KEY_PATHS = {
    questions: 'id',
    schools: 'schoolCode',
    teachers: 'id',
    students: 'stId',
    records: 'id',
    meta: 'key',
    syncQueue: 'id'
  };

  let idb = null;
  let engine = 'localStorage';

  // ---------- LocalStorage Fallback Helpers ----------
  function lsKey(store) {
    return `${CFG.LS_PREFIX}${store}`;
  }
  function lsReadAll(store) {
    try {
      const raw = localStorage.getItem(lsKey(store));
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }
  function lsWriteAll(store, arr) {
    try {
      localStorage.setItem(lsKey(store), JSON.stringify(arr));
      return true;
    } catch (e) {
      console.warn('[Storage] localStorage write failed:', e);
      return false;
    }
  }

  // ---------- IndexedDB Open ----------
  function openIndexedDB() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        return reject(new Error('IndexedDB not supported'));
      }
      let req;
      try {
        req = indexedDB.open(CFG.IDB_NAME, CFG.IDB_VERSION);
      } catch (e) {
        return reject(e);
      }
      req.onupgradeneeded = (ev) => {
        const db = ev.target.result;
        const tx = ev.target.transaction;
        STORES.forEach((store) => {
          if (!db.objectStoreNames.contains(store)) {
            db.createObjectStore(store, { keyPath: KEY_PATHS[store] });
          }
        });
        // Scalable indexes on `questions` store for large pools (1,000+ to 10,000+ questions)
        const qStore = tx.objectStore('questions');
        if (!qStore.indexNames.contains('by_class')) {
          qStore.createIndex('by_class', 'class', { unique: false });
        }
        if (!qStore.indexNames.contains('by_subject')) {
          qStore.createIndex('by_subject', 'subject', { unique: false });
        }
        if (!qStore.indexNames.contains('by_class_subject')) {
          qStore.createIndex('by_class_subject', ['class', 'subject'], { unique: false });
        }
        // Scalable indexes on `students` store for multi-school roster & Class_ID status views
        if (db.objectStoreNames.contains('students')) {
          const stStore = tx.objectStore('students');
          if (!stStore.indexNames.contains('by_school')) {
            stStore.createIndex('by_school', 'schoolCode', { unique: false });
          }
          if (!stStore.indexNames.contains('by_class_id')) {
            stStore.createIndex('by_class_id', 'classId', { unique: false });
          }
        }
      };
      req.onsuccess = (ev) => resolve(ev.target.result);
      req.onerror = () => reject(req.error || new Error('IDB open error'));
    });
  }

  // ---------- Generic Store Operations ----------
  function getAll(store) {
    if (engine === 'IndexedDB' && idb) {
      return new Promise((resolve, reject) => {
        const tx = idb.transaction(store, 'readonly');
        const req = tx.objectStore(store).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    }
    return Promise.resolve(lsReadAll(store));
  }

  function getOne(store, keyVal) {
    if (engine === 'IndexedDB' && idb) {
      return new Promise((resolve, reject) => {
        const tx = idb.transaction(store, 'readonly');
        const req = tx.objectStore(store).get(keyVal);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    }
    const kp = KEY_PATHS[store];
    const found = lsReadAll(store).find((item) => item[kp] === keyVal);
    return Promise.resolve(found || null);
  }

  function putOne(store, item) {
    if (engine === 'IndexedDB' && idb) {
      return new Promise((resolve, reject) => {
        const tx = idb.transaction(store, 'readwrite');
        tx.objectStore(store).put(item);
        tx.oncomplete = () => resolve(item);
        tx.onerror = () => reject(tx.error);
      });
    }
    const kp = KEY_PATHS[store];
    const list = lsReadAll(store);
    const idx = list.findIndex((x) => x[kp] === item[kp]);
    if (idx >= 0) list[idx] = item;
    else list.push(item);
    lsWriteAll(store, list);
    return Promise.resolve(item);
  }

  function putMany(store, items) {
    if (!Array.isArray(items) || items.length === 0) return Promise.resolve(0);
    if (engine === 'IndexedDB' && idb) {
      return new Promise((resolve, reject) => {
        const tx = idb.transaction(store, 'readwrite');
        const os = tx.objectStore(store);
        items.forEach((item) => os.put(item));
        tx.oncomplete = () => resolve(items.length);
        tx.onerror = () => reject(tx.error);
      });
    }
    const kp = KEY_PATHS[store];
    const map = new Map();
    lsReadAll(store).forEach((x) => map.set(x[kp], x));
    items.forEach((x) => map.set(x[kp], x));
    lsWriteAll(store, Array.from(map.values()));
    return Promise.resolve(items.length);
  }

  function removeOne(store, keyVal) {
    if (engine === 'IndexedDB' && idb) {
      return new Promise((resolve, reject) => {
        const tx = idb.transaction(store, 'readwrite');
        tx.objectStore(store).delete(keyVal);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    }
    const kp = KEY_PATHS[store];
    const list = lsReadAll(store).filter((x) => x[kp] !== keyVal);
    lsWriteAll(store, list);
    return Promise.resolve(true);
  }

  function clearStore(store) {
    if (engine === 'IndexedDB' && idb) {
      return new Promise((resolve, reject) => {
        const tx = idb.transaction(store, 'readwrite');
        tx.objectStore(store).clear();
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    }
    lsWriteAll(store, []);
    return Promise.resolve(true);
  }

  // ---------- Initialization & Seeding ----------
  async function seedDefaults(force = false) {
    const seededMeta = await getOne('meta', 'seeded_v3');
    if (seededMeta && !force) return false;

    if (force) {
      await clearStore('questions');
      await clearStore('schools');
      await clearStore('teachers');
      await clearStore('students');
      await clearStore('records');
      await clearStore('syncQueue');
    }

    await putMany('schools', EduSync.SEED_SCHOOLS || []);
    await putMany('teachers', EduSync.SEED_TEACHERS || []);
    await putMany('students', EduSync.SEED_STUDENTS || []);
    await putMany('questions', (EduSync.SEED_QUESTIONS || []).map(sanitizeQuestion));
    await putMany('records', EduSync.SEED_RECORDS || []);
    await putOne('meta', { key: 'seeded_v3', value: true, at: new Date().toISOString() });
    const qbVer = await getOne('meta', 'question_bank_version');
    if (!qbVer || force) {
      await putOne('meta', { key: 'question_bank_version', value: CFG.DEFAULT_QB_VERSION || 1.0 });
    }

    // Preserve admin password if not forced
    const existingAdmin = await getOne('meta', 'admin_creds');
    if (!existingAdmin || force) {
      await putOne('meta', { key: 'admin_creds', value: CFG.DEFAULT_ADMIN });
    }
    // Always merge bundled CSV questions (Classes 6th–10th) without duplicating IDs
    await mergeBundledCsvQuestions();
    return true;
  }

  // Merge all bundled Class 6th–10th CSV questions from `window.CSV_QUESTIONS` (skip duplicates by `id`)
  async function mergeBundledCsvQuestions() {
    const csvList = window.CSV_QUESTIONS || EduSync.CSV_QUESTIONS || [];
    if (!Array.isArray(csvList) || !csvList.length) return 0;

    const existing = await getAll('questions');
    const existingIds = new Set(existing.map((q) => String(q.id || '').trim()));
    const toInsert = [];

    csvList.forEach((raw) => {
      if (!raw || !raw.id) return;
      const cleanId = String(raw.id).trim();
      if (existingIds.has(cleanId)) return;
      existingIds.add(cleanId);
      const clean = sanitizeQuestion(raw);
      if (raw.source) clean.source = raw.source;
      toInsert.push(clean);
    });

    if (toInsert.length > 0) {
      await putMany('questions', toInsert);
    }
    return toInsert.length;
  }

  async function init() {
    try {
      idb = await openIndexedDB();
      engine = 'IndexedDB';
    } catch (e) {
      console.warn('[Storage] Falling back to localStorage:', e.message);
      idb = null;
      engine = 'localStorage';
    }
    await seedDefaults(false);
    // Guarantee demo students & qb version exist for pre-existing IndexedDB/localStorage users
    const existingStudents = await getAll('students');
    if (!existingStudents.length && Array.isArray(EduSync.SEED_STUDENTS) && EduSync.SEED_STUDENTS.length) {
      await putMany('students', EduSync.SEED_STUDENTS);
    }
    const existingQbVer = await getOne('meta', 'question_bank_version');
    if (!existingQbVer) {
      await putOne('meta', { key: 'question_bank_version', value: CFG.DEFAULT_QB_VERSION || 1.0 });
    }
    // Guarantee all 175 bundled CSV questions exist even for pre-existing IndexedDB/localStorage users
    await mergeBundledCsvQuestions();
    return engine;
  }

  // Normalize & guarantee unique ID / clean multilingual schema on save
  function sanitizeQuestion(q) {
    const out = {
      id: (q && q.id && String(q.id).trim()) ? String(q.id).trim() : CFG.uid('q'),
      class: CFG.normalizeClass(q.class),
      subject: String(q.subject || '').trim(),
      question_en: String(q.question_en || ''),
      options_en: [0, 1, 2, 3].map((i) => String((q.options_en && q.options_en[i]) ?? '')),
      question_pa: String(q.question_pa || ''),
      options_pa: [0, 1, 2, 3].map((i) => String((q.options_pa && q.options_pa[i]) ?? '')),
      question_hi: String(q.question_hi || ''),
      options_hi: [0, 1, 2, 3].map((i) => String((q.options_hi && q.options_hi[i]) ?? '')),
      correct_index: Math.min(3, Math.max(0, parseInt(q.correct_index, 10) || 0))
    };
    if (q && q.source) out.source = String(q.source);
    return out;
  }

  // Indexed fast lookup by Class + Subject (scales to 10,000+ question pools)
  function getQuestionsByClassSubject(cls, subject) {
    const normCls = CFG.normalizeClass(cls);
    if (engine === 'IndexedDB' && idb) {
      return new Promise((resolve, reject) => {
        try {
          const tx = idb.transaction('questions', 'readonly');
          const os = tx.objectStore('questions');
          if (os.indexNames.contains('by_class_subject')) {
            const req = os.index('by_class_subject').getAll(IDBKeyRange.only([normCls, subject]));
            req.onsuccess = () => resolve(req.result || []);
            req.onerror = () => reject(req.error);
          } else {
            const req = os.getAll();
            req.onsuccess = () => resolve((req.result || []).filter((q) => q.class === normCls && q.subject === subject));
            req.onerror = () => reject(req.error);
          }
        } catch (err) {
          getAll('questions').then((list) => resolve(list.filter((q) => q.class === normCls && q.subject === subject))).catch(reject);
        }
      });
    }
    return Promise.resolve(lsReadAll('questions').filter((q) => q.class === normCls && q.subject === subject));
  }

  async function getQuestionPoolStats() {
    const all = await getAll('questions');
    const bySubject = {};
    const byClass = {};
    const csvByClass = {};
    const csvBySubject = {};
    let csvTotal = 0;

    CFG.SUBJECTS.forEach((s) => { bySubject[s.key] = 0; csvBySubject[s.key] = 0; });
    CFG.CLASSES.forEach((c) => { byClass[c] = 0; csvByClass[c] = 0; });
    all.forEach((q) => {
      if (bySubject[q.subject] !== undefined) bySubject[q.subject]++;
      if (byClass[q.class] !== undefined) byClass[q.class]++;
      if (q.source === 'csv_bank_6_10') {
        csvTotal++;
        if (csvBySubject[q.subject] !== undefined) csvBySubject[q.subject]++;
        if (csvByClass[q.class] !== undefined) csvByClass[q.class]++;
      }
    });
    return { total: all.length, csvTotal, bySubject, byClass, csvBySubject, csvByClass };
  }

  // ---------- Domain Convenience API ----------
  return {
    init,
    getEngine: () => engine,
    seedDefaults,

    // Questions
    getQuestions: () => getAll('questions'),
    getQuestionsByClassSubject,
    getQuestionPoolStats,
    saveQuestion: (q) => putOne('questions', sanitizeQuestion(q)),
    saveQuestionsBulk: (qs) => putMany('questions', (qs || []).map(sanitizeQuestion)),
    deleteQuestion: (id) => removeOne('questions', id),
    mergeBundledCsvQuestions,

    // Schools
    getSchools: () => getAll('schools'),
    saveSchool: (s) => putOne('schools', s),
    deleteSchool: (code) => removeOne('schools', code),

    // Teachers / School Admins
    getTeachers: () => getAll('teachers'),
    saveTeacher: (t) => putOne('teachers', t),
    deleteTeacher: (id) => removeOne('teachers', id),

    // Students (with unique ST_ID & Class_ID; PINs stored hashed with salt)
    getStudents: () => getAll('students'),
    getStudentById: (stId) => getOne('students', stId),
    async getStudentsBySchool(schoolCode) {
      const all = await getAll('students');
      return all.filter((s) => s.schoolCode === schoolCode);
    },
    saveStudent: (s) => putOne('students', s),
    saveStudentsBulk: (list) => putMany('students', list || []),
    deleteStudent: (stId) => removeOne('students', stId),

    // Local-only Admin PIN Slip Map (never pushed to cloud server)
    async getLocalStudentPins() {
      const entry = await getOne('meta', 'student_pins_local');
      return (entry && entry.value && typeof entry.value === 'object') ? entry.value : {};
    },
    async setLocalStudentPin(stId, pin) {
      if (!stId) return;
      const map = await this.getLocalStudentPins();
      if (pin) map[stId] = String(pin);
      else delete map[stId];
      await putOne('meta', { key: 'student_pins_local', value: map });
    },
    async setLocalStudentPinsBulk(pairs) {
      const map = await this.getLocalStudentPins();
      Object.keys(pairs || {}).forEach((k) => { map[k] = String(pairs[k]); });
      await putOne('meta', { key: 'student_pins_local', value: map });
    },

    // Replace full Question Bank on central version sync
    async replaceQuestionsBank(list) {
      await clearStore('questions');
      await putMany('questions', (list || []).map(sanitizeQuestion));
      return (list || []).length;
    },

    // Question Bank Version helpers
    async getQbVersion() {
      const v = await getOne('meta', 'question_bank_version');
      return v ? Number(v.value) : (CFG.DEFAULT_QB_VERSION || 1.0);
    },
    async setQbVersion(num) {
      const val = Number(Number(num).toFixed(1));
      await putOne('meta', { key: 'question_bank_version', value: val, updatedAt: new Date().toISOString() });
      return val;
    },
    async bumpQbVersion() {
      const cur = await getOne('meta', 'question_bank_version');
      const next = Number(((cur ? Number(cur.value) : 1.0) + 0.1).toFixed(1));
      await putOne('meta', { key: 'question_bank_version', value: next, updatedAt: new Date().toISOString() });
      return next;
    },

    // Records (sorted newest first)
    async getRecords() {
      const list = await getAll('records');
      return list.sort((a, b) => (b.createdAt || b.date || '').localeCompare(a.createdAt || a.date || ''));
    },
    saveRecord: (r) => putOne('records', r),
    deleteRecord: (id) => removeOne('records', id),
    clearRecords: () => clearStore('records'),

    // Meta / Settings
    async getMeta(key, fallback = null) {
      const entry = await getOne('meta', key);
      return entry ? entry.value : fallback;
    },
    setMeta: (key, value) => putOne('meta', { key, value }),

    // Sync Queue
    getSyncQueue: () => getAll('syncQueue'),
    enqueueSync: (item) => putOne('syncQueue', { ...item, id: item.id || CFG.uid('sync'), queuedAt: new Date().toISOString() }),
    dequeueSync: (id) => removeOne('syncQueue', id),
    clearSyncQueue: () => clearStore('syncQueue')
  };
})();
