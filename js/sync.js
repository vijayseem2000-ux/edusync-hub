/**
 * EduSync Hub — 3-Tier Central Cloud Sync Engine (Offline-First + Auto-Retry)
 * Supports:
 *   1. Google Sheets / Apps Script Web App URL
 *   2. Supabase REST API (URL + anon key)
 *   3. Firebase Realtime Database REST endpoint
 *
 * Key Flows:
 *   - Background `question_bank_version` check & silent IndexedDB cache update
 *   - Queues student quiz records, student registrations & status updates (`Pending`/`In Progress`/`Completed`)
 *   - Pulls live school-level roster & statuses for the School Admin dashboard
 */
window.EduSync = window.EduSync || {};

EduSync.SYNC = (function () {
  const CFG = EduSync.CONFIG;
  const TABLES = (CFG && CFG.SUPABASE_TABLES) || {
    schools: 'schools',
    students: 'students',
    quizAttempts: 'quiz_attempts',
    questionBankMeta: 'question_bank_meta',
    questions: 'questions',
    teachers: 'teachers'
  };

  const DEFAULT_CONFIG = {
    provider: (CFG && CFG.DEFAULT_SYNC_PROVIDER) || 'supabase', // 'none' | 'gsheets' | 'supabase' | 'firebase'
    endpointUrl: (CFG && CFG.SUPABASE_URL) || '',
    apiKey: (CFG && CFG.SUPABASE_ANON_KEY) || '',
    autoSync: true,
    lastSyncAt: null,
    lastQbCheckAt: null
  };

  let supabaseClient = null;
  let supabaseClientKey = '';

  async function getConfig() {
    const saved = await EduSync.DB.getMeta('sync_config', null);
    const merged = { ...DEFAULT_CONFIG, ...(saved || {}) };
    // Auto-adopt Supabase defaults from config.js if saved config was unconfigured ('none' or blank URL)
    if ((!saved || saved.provider === 'none' || !saved.endpointUrl) && DEFAULT_CONFIG.endpointUrl) {
      merged.provider = DEFAULT_CONFIG.provider;
      merged.endpointUrl = DEFAULT_CONFIG.endpointUrl;
      merged.apiKey = DEFAULT_CONFIG.apiKey;
      merged.autoSync = true;
    }
    return merged;
  }

  async function saveConfig(cfg) {
    const prev = await getConfig();
    const merged = { ...prev, ...cfg };
    await EduSync.DB.setMeta('sync_config', merged);
    if (prev.endpointUrl !== merged.endpointUrl || prev.apiKey !== merged.apiKey) {
      supabaseClient = null;
      supabaseClientKey = '';
      if (typeof window !== 'undefined') {
        window._eduSyncSupabaseClient = null;
        window._eduSyncSupabaseClientKey = '';
      }
    }
    return merged;
  }

  function getSupabaseClient(cfg) {
    const url = (cfg && cfg.endpointUrl ? cfg.endpointUrl : DEFAULT_CONFIG.endpointUrl).replace(/\/+$/, '');
    const key = (cfg && cfg.apiKey) ? cfg.apiKey : DEFAULT_CONFIG.apiKey;
    if (!url || !key || typeof window === 'undefined' || !window.supabase || typeof window.supabase.createClient !== 'function') {
      return null;
    }
    const sig = `${url}::${key}`;
    if (window._eduSyncSupabaseClient && (!window._eduSyncSupabaseClientKey || window._eduSyncSupabaseClientKey === sig)) {
      supabaseClient = window._eduSyncSupabaseClient;
      supabaseClientKey = sig;
      return supabaseClient;
    }
    if (!supabaseClient || supabaseClientKey !== sig) {
      try {
        supabaseClient = window.supabase.createClient(url, key, {
          auth: { persistSession: false, autoRefreshToken: false }
        });
        supabaseClientKey = sig;
        window._eduSyncSupabaseClient = supabaseClient;
        window._eduSyncSupabaseClientKey = sig;
      } catch (e) {
        console.warn('[Supabase] Client init skipped (using REST/IndexedDB):', e.message);
        return null;
      }
    }
    return supabaseClient;
  }

  function supabaseHeaders(cfg, extra = {}) {
    return {
      apikey: cfg.apiKey || '',
      Authorization: cfg.apiKey ? `Bearer ${cfg.apiKey}` : '',
      'Content-Type': 'application/json',
      ...extra
    };
  }

  async function enqueueRecord(record) {
    await EduSync.DB.enqueueSync({ type: 'record', payload: record });
    const cfg = await getConfig();
    if (cfg.autoSync && cfg.provider !== 'none' && cfg.endpointUrl && navigator.onLine) {
      flushQueue().catch(() => {});
    }
  }

  async function enqueueEntity(type, payload) {
    await EduSync.DB.enqueueSync({ type, payload });
    const cfg = await getConfig();
    if (cfg.autoSync && cfg.provider !== 'none' && cfg.endpointUrl && navigator.onLine) {
      flushQueue().catch(() => {});
    }
  }

  async function pushStudentStatus(stId, status, extra = {}) {
    if (!stId) return;
    const student = await EduSync.DB.getStudentById(stId);
    if (!student) return;
    const updated = { ...student, status, ...extra, updatedAt: new Date().toISOString() };
    await EduSync.DB.saveStudent(updated);
    await enqueueEntity('student', updated);
  }

  function sanitizeStudentForCloud(payload) {
    if (!payload || typeof payload !== 'object') return payload;
    const copy = { ...payload };
    // Never send plain-text PIN to central server — keep only salted hash (pinHash / pinSalt)
    delete copy.accessPin;
    delete copy.plainPin;
    return copy;
  }

  async function pushItem(cfg, item) {
    if (!cfg.endpointUrl || cfg.provider === 'none') return false;
    const base = cfg.endpointUrl.replace(/\/+$/, '');
    const cleanPayload = item.type === 'student' ? sanitizeStudentForCloud(item.payload) : item.payload;

    if (cfg.provider === 'gsheets') {
      const res = await fetch(cfg.endpointUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'upsert_' + item.type, data: cleanPayload })
      });
      return res.ok;
    }

    if (cfg.provider === 'supabase') {
      const tableMap = {
        record: TABLES.quizAttempts,
        quiz_attempt: TABLES.quizAttempts,
        school: TABLES.schools,
        student: TABLES.students,
        teacher: TABLES.teachers,
        question: TABLES.questions
      };
      const table = tableMap[item.type] || `${item.type}s`;
      let onConflictCol = null;
      if (table === TABLES.schools) {
        onConflictCol = 'schoolCode';
      } else if (table === TABLES.students && cleanPayload && cleanPayload.stId && !cleanPayload.id) {
        onConflictCol = 'stId';
      }
      const refId = (onConflictCol && cleanPayload && cleanPayload[onConflictCol]) || (cleanPayload && cleanPayload.id) || '';
      const client = getSupabaseClient(cfg);
      if (client) {
        const { error } = onConflictCol
          ? await client.from(table).upsert(cleanPayload, { onConflict: onConflictCol })
          : await client.from(table).upsert(cleanPayload);
        if (!error) {
          console.log(`[Supabase] Synced ${table}`, refId);
          return true;
        }
        console.warn(`[Supabase] Upsert ${table} failed, keeping queued:`, error.message);
        return false;
      }
      const conflictQuery = onConflictCol ? `?on_conflict=${encodeURIComponent(onConflictCol)}` : '';
      const res = await fetch(`${base}/rest/v1/${table}${conflictQuery}`, {
        method: 'POST',
        headers: supabaseHeaders(cfg, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify(cleanPayload)
      });
      if (res.ok) {
        console.log(`[Supabase] Synced ${table} (REST)`, refId);
        return true;
      }
      console.warn(`[Supabase] REST upsert ${table} failed, keeping queued: HTTP ${res.status}`);
      return false;
    }

    if (cfg.provider === 'firebase') {
      const key = encodeURIComponent(cleanPayload.id || cleanPayload.stId || cleanPayload.schoolCode || EduSync.CONFIG.uid('fb'));
      const res = await fetch(`${base}/${item.type}s/${key}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cleanPayload)
      });
      return res.ok;
    }
    return false;
  }

  /**
   * Fetch one student record by ST_ID from the central cloud server (cross-device login).
   * Returns { student, school } or null if not found / offline / not configured.
   */
  async function fetchRemoteStudent(stId) {
    const cleanId = String(stId || '').trim().toUpperCase();
    if (!cleanId) return null;
    const cfg = await getConfig();
    if (cfg.provider === 'none' || !cfg.endpointUrl || !navigator.onLine) return null;

    const base = cfg.endpointUrl.replace(/\/+$/, '');
    try {
      let student = null;
      let school = null;
      if (cfg.provider === 'gsheets') {
        const sep = cfg.endpointUrl.includes('?') ? '&' : '?';
        const res = await fetch(`${cfg.endpointUrl}${sep}action=get_student&stId=${encodeURIComponent(cleanId)}`);
        if (!res.ok) return null;
        const d = await res.json();
        if (d && d.ok && d.student) {
          student = d.student;
          school = d.school || null;
        }
      } else if (cfg.provider === 'supabase') {
        const client = getSupabaseClient(cfg);
        if (client) {
          const { data: stRows, error: stErr } = await client
            .from(TABLES.students)
            .select('*')
            .ilike('stId', cleanId)
            .limit(1);
          if (!stErr && Array.isArray(stRows) && stRows[0]) {
            student = stRows[0];
            if (student.schoolCode) {
              const { data: scRows } = await client
                .from(TABLES.schools)
                .select('*')
                .eq('schoolCode', student.schoolCode)
                .limit(1);
              if (Array.isArray(scRows) && scRows[0]) school = scRows[0];
            }
          }
        } else {
          const res = await fetch(`${base}/rest/v1/${TABLES.students}?stId=ilike.${encodeURIComponent(cleanId)}&limit=1`, {
            headers: supabaseHeaders(cfg)
          });
          if (!res.ok) return null;
          const rows = await res.json();
          if (Array.isArray(rows) && rows[0]) {
            student = rows[0];
            const scRes = await fetch(`${base}/rest/v1/${TABLES.schools}?schoolCode=eq.${encodeURIComponent(student.schoolCode)}&limit=1`, {
              headers: supabaseHeaders(cfg)
            });
            if (scRes.ok) {
              const scRows = await scRes.json();
              if (Array.isArray(scRows) && scRows[0]) school = scRows[0];
            }
          }
        }
      } else if (cfg.provider === 'firebase') {
        const res = await fetch(`${base}/students/${encodeURIComponent(cleanId)}.json`);
        if (!res.ok) return null;
        const d = await res.json();
        if (d && d.stId) {
          student = d;
          const scRes = await fetch(`${base}/schools/${encodeURIComponent(d.schoolCode)}.json`);
          if (scRes.ok) school = await scRes.json();
        }
      }
      if (!student) return null;
      return { student, school };
    } catch (e) {
      console.warn('[Sync] Remote student lookup skipped (using local cache):', e.message);
      return null;
    }
  }

  let activeFlushPromise = null;
  let flushPending = false;

  async function flushQueue() {
    if (activeFlushPromise) {
      flushPending = true;
      return activeFlushPromise;
    }
    activeFlushPromise = (async () => {
      let totalSent = 0;
      let skipped = false;
      try {
        do {
          flushPending = false;
          const cfg = await getConfig();
          const queue = await EduSync.DB.getSyncQueue();
          if (!queue.length) {
            if (totalSent === 0) skipped = true;
            break;
          }
          if (cfg.provider === 'none' || !cfg.endpointUrl || !navigator.onLine) {
            skipped = true;
            break;
          }

          let sentThisPass = 0;
          for (const item of queue) {
            try {
              const ok = await pushItem(cfg, item);
              if (ok) {
                await EduSync.DB.dequeueSync(item.id);
                sentThisPass++;
                totalSent++;
              }
            } catch (e) {
              console.warn('[Sync] Failed to push item, keeping queued:', e.message);
              break;
            }
          }

          if (sentThisPass > 0) {
            await saveConfig({ lastSyncAt: new Date().toISOString() });
          } else {
            break;
          }
        } while (flushPending);

        const left = (await EduSync.DB.getSyncQueue()).length;
        return { sent: totalSent, remaining: left, skipped };
      } finally {
        activeFlushPromise = null;
      }
    })();
    return activeFlushPromise;
  }

  // ---------- Question Bank Version Auto-Sync (Background Silent Check) ----------
  async function getRemoteQbVersion(cfg) {
    const base = cfg.endpointUrl.replace(/\/+$/, '');
    if (cfg.provider === 'gsheets') {
      const sep = cfg.endpointUrl.includes('?') ? '&' : '?';
      const res = await fetch(`${cfg.endpointUrl}${sep}action=get_qb_version`);
      if (!res.ok) return null;
      const d = await res.json();
      return d && d.version !== undefined ? Number(d.version) : null;
    }
    if (cfg.provider === 'supabase') {
      const parseMetaVer = (rows) => {
        if (!Array.isArray(rows) || !rows[0]) return null;
        const row = rows[0];
        const raw = row.value !== undefined ? row.value : (row.version !== undefined ? row.version : null);
        return raw !== null && Number.isFinite(Number(raw)) ? Number(raw) : null;
      };
      const client = getSupabaseClient(cfg);
      if (client) {
        const { data, error } = await client.from(TABLES.questionBankMeta).select('*').limit(10);
        if (!error && Array.isArray(data) && data.length) {
          const keyed = data.find((r) => r.key === 'question_bank_version' || r.id === 'question_bank_version');
          return parseMetaVer(keyed ? [keyed] : data);
        }
        return null;
      }
      const res = await fetch(`${base}/rest/v1/${TABLES.questionBankMeta}?select=*&limit=10`, {
        headers: supabaseHeaders(cfg)
      });
      if (!res.ok) return null;
      const rows = await res.json();
      const keyed = Array.isArray(rows) ? rows.find((r) => r.key === 'question_bank_version' || r.id === 'question_bank_version') : null;
      return parseMetaVer(keyed ? [keyed] : rows);
    }
    if (cfg.provider === 'firebase') {
      const res = await fetch(`${base}/meta/question_bank_version.json`);
      if (!res.ok) return null;
      const v = await res.json();
      return v !== null && v !== undefined ? Number(v) : null;
    }
    return null;
  }

  async function pullQuestions(replaceAll = false) {
    const cfg = await getConfig();
    if (cfg.provider === 'none' || !cfg.endpointUrl) {
      throw new Error('Configure a Google Apps Script, Supabase, or Firebase URL first.');
    }
    if (!navigator.onLine) {
      throw new Error('Device is offline. Using cached IndexedDB Question Bank.');
    }

    const base = cfg.endpointUrl.replace(/\/+$/, '');
    let res;
    if (cfg.provider === 'gsheets') {
      const sep = cfg.endpointUrl.includes('?') ? '&' : '?';
      res = await fetch(`${cfg.endpointUrl}${sep}action=get_questions`);
    } else if (cfg.provider === 'supabase') {
      const client = getSupabaseClient(cfg);
      if (client) {
        const { data: qData, error: qErr } = await client.from(TABLES.questions).select('*');
        if (qErr) throw new Error(qErr.message);
        const normalized = EduSync.IO.normalizeImportedQuestions(qData || []);
        if (!normalized.length) throw new Error('No valid questions found in Supabase.');
        if (replaceAll) await EduSync.DB.replaceQuestionsBank(normalized);
        else await EduSync.DB.saveQuestionsBulk(normalized);
        const remoteVersion = await getRemoteQbVersion(cfg);
        if (remoteVersion !== null) await EduSync.DB.setQbVersion(remoteVersion);
        await saveConfig({ lastSyncAt: new Date().toISOString(), lastQbCheckAt: new Date().toISOString() });
        return { count: normalized.length, version: remoteVersion };
      }
      res = await fetch(`${base}/rest/v1/${TABLES.questions}?select=*`, { headers: supabaseHeaders(cfg) });
    } else {
      res = await fetch(`${base}/questions.json`);
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    let rows = [];
    let remoteVersion = null;
    if (Array.isArray(data)) rows = data;
    else if (data && Array.isArray(data.questions)) {
      rows = data.questions;
      if (data.version !== undefined) remoteVersion = Number(data.version);
    } else if (data && typeof data === 'object') rows = Object.values(data);

    const normalized = EduSync.IO.normalizeImportedQuestions(rows);
    if (!normalized.length) throw new Error('No valid questions found at endpoint.');

    if (replaceAll) await EduSync.DB.replaceQuestionsBank(normalized);
    else await EduSync.DB.saveQuestionsBulk(normalized);

    if (remoteVersion !== null) await EduSync.DB.setQbVersion(remoteVersion);
    await saveConfig({ lastSyncAt: new Date().toISOString(), lastQbCheckAt: new Date().toISOString() });
    return { count: normalized.length, version: remoteVersion };
  }

  /**
   * Silent background check run on app startup (when online) & on `online` event.
   * Compares server `question_bank_version` against local IndexedDB; if newer, updates silently.
   */
  async function checkAndSyncQuestionBank(silentIfSame = true) {
    try {
      const cfg = await getConfig();
      if (cfg.provider === 'none' || !cfg.endpointUrl || !navigator.onLine) return { updated: false, skipped: true };

      const localVer = await EduSync.DB.getQbVersion();
      const remoteVer = await getRemoteQbVersion(cfg);
      await saveConfig({ lastQbCheckAt: new Date().toISOString() });

      if (remoteVer !== null && remoteVer > localVer) {
        const res = await pullQuestions(true);
        await EduSync.DB.setQbVersion(remoteVer);
        EduSync.APP.toast(`Question bank updated to v${remoteVer.toFixed(1)} (${res.count} MCQs)`, 'success');
        return { updated: true, version: remoteVer, count: res.count };
      }

      if (!silentIfSame) {
        EduSync.APP.toast(`Question bank is up to date (v${localVer.toFixed(1)}).`, 'info');
      }
      return { updated: false, version: localVer };
    } catch (e) {
      console.warn('[Sync] QB version check skipped (using local cache):', e.message);
      return { updated: false, error: e.message };
    }
  }

  // Super Admin: Publish entire Question Bank + version number to central cloud server
  async function publishQuestionBank() {
    const cfg = await getConfig();
    const version = await EduSync.DB.getQbVersion();
    const questions = await EduSync.DB.getQuestions();
    if (cfg.provider === 'none' || !cfg.endpointUrl) {
      return { ok: false, offline: true, message: `Saved locally as v${version.toFixed(1)}. Configure cloud sync to push to all devices.` };
    }
    if (!navigator.onLine) {
      return { ok: false, offline: true, message: `Offline — saved locally as v${version.toFixed(1)}. Will sync when online.` };
    }

    const base = cfg.endpointUrl.replace(/\/+$/, '');
    try {
      if (cfg.provider === 'gsheets') {
        const res = await fetch(cfg.endpointUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'publish_question_bank', version, questions })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      } else if (cfg.provider === 'supabase') {
        const client = getSupabaseClient(cfg);
        const metaRow = { id: 1, key: 'question_bank_version', value: version, version: String(version), updatedAt: new Date().toISOString() };
        const CHUNK_SIZE = 100;
        if (client) {
          for (let i = 0; i < questions.length; i += CHUNK_SIZE) {
            const batch = questions.slice(i, i + CHUNK_SIZE);
            const { error: qErr } = await client.from(TABLES.questions).upsert(batch, { onConflict: 'id' });
            if (qErr) throw new Error(qErr.message);
          }
          const { error: mErr } = await client.from(TABLES.questionBankMeta).upsert(metaRow, { onConflict: 'id' });
          if (mErr) throw new Error(mErr.message);
        } else {
          for (let i = 0; i < questions.length; i += CHUNK_SIZE) {
            const batch = questions.slice(i, i + CHUNK_SIZE);
            const qRes = await fetch(`${base}/rest/v1/${TABLES.questions}?on_conflict=id`, {
              method: 'POST',
              headers: supabaseHeaders(cfg, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
              body: JSON.stringify(batch)
            });
            if (!qRes.ok) throw new Error(`Questions HTTP ${qRes.status}`);
          }
          const mRes = await fetch(`${base}/rest/v1/${TABLES.questionBankMeta}?on_conflict=id`, {
            method: 'POST',
            headers: supabaseHeaders(cfg, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
            body: JSON.stringify(metaRow)
          });
          if (!mRes.ok) throw new Error(`Meta HTTP ${mRes.status}`);
        }
      } else if (cfg.provider === 'firebase') {
        const res = await fetch(`${base}/questions.json`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(questions) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        await fetch(`${base}/meta/question_bank_version.json`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(version) });
      }
      await saveConfig({ lastSyncAt: new Date().toISOString() });
      return { ok: true, message: `Published Question Bank v${version.toFixed(1)} (${questions.length} MCQs) to central server!` };
    } catch (e) {
      return { ok: false, message: `Publish failed: ${e.message}` };
    }
  }

  // Pull central roster + latest quiz statuses/records for one school
  async function pullSchoolStatus(schoolCode) {
    const cfg = await getConfig();
    if (cfg.provider === 'none' || !cfg.endpointUrl || !navigator.onLine) {
      return { ok: false, offline: true, message: 'Offline — showing locally cached school statuses.' };
    }

    const base = cfg.endpointUrl.replace(/\/+$/, '');
    try {
      let students = [];
      let records = [];
      if (cfg.provider === 'gsheets') {
        const sep = cfg.endpointUrl.includes('?') ? '&' : '?';
        const res = await fetch(`${cfg.endpointUrl}${sep}action=get_school_status&schoolCode=${encodeURIComponent(schoolCode)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const d = await res.json();
        students = d.students || [];
        records = d.records || [];
      } else if (cfg.provider === 'supabase') {
        const client = getSupabaseClient(cfg);
        if (client) {
          const [sr, rr] = await Promise.all([
            client.from(TABLES.students).select('*').eq('schoolCode', schoolCode),
            client.from(TABLES.quizAttempts).select('*').eq('schoolCode', schoolCode)
          ]);
          if (!sr.error && Array.isArray(sr.data)) students = sr.data;
          if (!rr.error && Array.isArray(rr.data)) records = rr.data;
        } else {
          const [sr, rr] = await Promise.all([
            fetch(`${base}/rest/v1/${TABLES.students}?schoolCode=eq.${encodeURIComponent(schoolCode)}`, { headers: supabaseHeaders(cfg) }),
            fetch(`${base}/rest/v1/${TABLES.quizAttempts}?schoolCode=eq.${encodeURIComponent(schoolCode)}`, { headers: supabaseHeaders(cfg) })
          ]);
          if (sr.ok) students = await sr.json();
          if (rr.ok) records = await rr.json();
        }
      } else if (cfg.provider === 'firebase') {
        const [sr, rr] = await Promise.all([
          fetch(`${base}/students.json`),
          fetch(`${base}/records.json`)
        ]);
        const sObj = sr.ok ? await sr.json() : {};
        const rObj = rr.ok ? await rr.json() : {};
        students = Object.values(sObj || {}).filter((x) => x && x.schoolCode === schoolCode);
        records = Object.values(rObj || {}).filter((x) => x && x.schoolCode === schoolCode);
      }

      if (students.length) await EduSync.DB.saveStudentsBulk(students);
      for (const r of records) {
        if (r && r.id) await EduSync.DB.saveRecord(r);
      }
      await saveConfig({ lastSyncAt: new Date().toISOString() });
      return { ok: true, studentsCount: students.length, recordsCount: records.length, message: `Synced ${students.length} student(s) & ${records.length} record(s) from server.` };
    } catch (e) {
      return { ok: false, message: `Server sync failed: ${e.message}` };
    }
  }

  async function testConnection() {
    const cfg = await getConfig();
    if (!cfg.endpointUrl) return { ok: false, message: 'No endpoint URL provided.' };
    if (!navigator.onLine) return { ok: false, message: 'Currently offline.' };

    const base = cfg.endpointUrl.replace(/\/+$/, '');
    try {
      let res;
      if (cfg.provider === 'supabase') {
        const client = getSupabaseClient(cfg);
        if (client) {
          const { error } = await client.from(TABLES.questionBankMeta).select('*').limit(1);
          if (!error) return { ok: true, message: `Connected to Supabase (${TABLES.questionBankMeta} ready)!` };
          return { ok: false, message: `Supabase error: ${error.message}` };
        }
        res = await fetch(`${base}/rest/v1/${TABLES.questionBankMeta}?select=*&limit=1`, { headers: supabaseHeaders(cfg) });
      } else if (cfg.provider === 'firebase') {
        res = await fetch(`${base}/meta.json`);
      } else {
        res = await fetch(`${cfg.endpointUrl}${cfg.endpointUrl.includes('?') ? '&' : '?'}action=ping`);
      }
      if (res.ok) return { ok: true, message: `Connected (HTTP ${res.status})` };
      return { ok: false, message: `Server returned HTTP ${res.status}` };
    } catch (e) {
      return { ok: false, message: `Connection failed: ${e.message}` };
    }
  }

  return {
    getConfig,
    saveConfig,
    getSupabaseClient,
    enqueueRecord,
    enqueueEntity,
    pushStudentStatus,
    fetchRemoteStudent,
    flushQueue,
    pullQuestions,
    checkAndSyncQuestionBank,
    publishQuestionBank,
    pullSchoolStatus,
    testConnection
  };
})();
