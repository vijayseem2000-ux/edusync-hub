/**
 * EduSync Hub — School Admin Central Dashboard
 * Strictly scoped to the logged-in school's `schoolCode`.
 * Features:
 *   1. Student Roster Registration (individual + bulk CSV upload) with auto Class_ID, ST_ID & Password
 *   2. Printable Student Login Slips (CSV / A4 PDF cut-out cards)
 *   3. Central Student Status & Reports Panel (Pending / In Progress / Completed) pulled from server
 *   4. Whole-school or Class_ID filtered Status Exports (Excel .xlsx / CSV / PDF)
 *   5. Read-only Question Bank version indicator (editing strictly locked to Super Admin)
 */
window.EduSync = window.EduSync || {};

EduSync.TEACHER = (function () {
  const CFG = EduSync.CONFIG;
  let schoolRecords = [];
  let filteredRecords = [];
  let schoolStudents = [];
  let filteredStudents = [];
  let localPinMap = {};      // Local-only Admin slip map: { [stId]: '4829' }
  const revealedPins = new Set(); // Track which PIN cells School Admin toggled visible
  let pendingBulkRows = [];  // Parsed & validated CSV rows waiting for "Generate IDs & Save"
  let lastBulkBatch = [];    // Just-saved batch with one-time plain 4-digit PINs for slips/export
  let stDropzoneBound = false;

  async function open() {
    const user = EduSync.AUTH.getUser();
    if (!user || user.role !== 'teacher') return;

    document.getElementById('teacherSchoolHeading').textContent = `🏫 ${user.schoolName}`;
    document.getElementById('teacherMetaLine').textContent = `${user.name} (${user.designation}) · School Code: ${user.schoolCode} · User ID: ${user.userId}`;
    bindStudentDropzone();

    await render();
  }

  function bindStudentDropzone() {
    if (stDropzoneBound) return;
    const zone = document.getElementById('stBulkDropzone');
    const input = document.getElementById('stCsvFileInput');
    if (!zone || !input) return;
    stDropzoneBound = true;

    zone.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      input.click();
    });
    zone.addEventListener('dragover', (e) => {
      e.preventDefault();
      zone.classList.add('dragover');
    });
    zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.classList.remove('dragover');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleStudentsCsvFile(e.dataTransfer.files[0]);
      }
    });
  }

  async function render() {
    const user = EduSync.AUTH.getUser();
    if (!user || user.role !== 'teacher') return;

    const [allRecs, students, pins] = await Promise.all([
      EduSync.DB.getRecords(),
      EduSync.DB.getStudentsBySchool(user.schoolCode),
      EduSync.DB.getLocalStudentPins()
    ]);
    localPinMap = pins || {};
    // STRICT SCHOOL ISOLATION: School Admin only ever sees their own school's records & students
    schoolRecords = allRecs.filter((r) => r.schoolCode === user.schoolCode);
    schoolStudents = (students || []).sort((a, b) => (a.stId || '').localeCompare(b.stId || ''));
    await renderQuestionBankSummary();
    populateClassIdFilter();
    applyStatusFilters();
    applyFilters();
  }

  // Read-only Question Bank Status (Add/Edit/Delete/Upload locked strictly to Super Admin!)
  async function renderQuestionBankSummary() {
    const sumEl = document.getElementById('tQbSummaryLine');
    const verBadge = document.getElementById('tQbVersionBadge');
    const clsEl = document.getElementById('tQbClassBadges');
    const subjEl = document.getElementById('tQbSubjectBadges');
    if (!sumEl || !clsEl || !subjEl) return;

    const [stats, ver] = await Promise.all([
      EduSync.DB.getQuestionPoolStats(),
      EduSync.DB.getQbVersion()
    ]);
    if (verBadge) verBadge.textContent = `v${ver.toFixed(1)} · Auto-Synced`;
    sumEl.innerHTML = `Version <strong>v${ver.toFixed(1)}</strong> · Offline Pool: <strong>${stats.total} MCQs</strong> (${stats.csvTotal} Class 6–10 core) · Managed strictly by <strong>Super Admin</strong>`;

    clsEl.innerHTML = `<span class="text-xs font-bold" style="align-self:center;margin-right:2px;">By Class:</span>` +
      CFG.CLASSES.map((c) => {
        const totC = stats.byClass[c] || 0;
        return `<span class="badge ${totC >= 35 ? 'badge-emerald' : 'badge-amber'}">${CFG.esc(`${c}: ${totC}`)}</span>`;
      }).join('');

    subjEl.innerHTML = `<span class="text-xs font-bold" style="align-self:center;margin-right:2px;">By Subject:</span>` +
      CFG.SUBJECTS.map((s) => {
        const totS = stats.bySubject[s.key] || 0;
        return `<span class="badge badge-blue">${CFG.esc(`${s.icon} ${s.short}: ${totS}`)}</span>`;
      }).join('');
  }

  // ---------- Exact Auto-ID Formatting: Class_ID = CLS-10A | ST_ID = {School_Code}-10A-001 ----------
  function parseStrictClass(rawVal) {
    const s = String(rawVal || '').trim().toLowerCase();
    const m = s.match(/^(6|7|8|9|10|11|12)(st|nd|rd|th)?$/);
    if (!m) return null;
    const n = m[1];
    return `${n}th`;
  }

  function normalizeRollKey(rollVal) {
    const r = String(rollVal || '').trim();
    if (!r) return '';
    return /^\d+$/.test(r) ? String(parseInt(r, 10)).padStart(3, '0') : r.toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  function normalizeMediumCode(rawMed) {
    const s = String(rawMed || '').trim().toLowerCase();
    if (!s) return '';
    if (s === 'pa' || s.startsWith('punj') || s.includes('ਪੰਜ')) return 'pa';
    if (s === 'hi' || s.startsWith('hind') || s.includes('हिन्') || s.includes('ਹਿੰ')) return 'hi';
    if (s === 'en' || s.startsWith('eng')) return 'en';
    return '';
  }

  function makeFormattedStId(schoolCode, cls, section, rollVal, existingSet) {
    const cleanSchool = String(schoolCode || 'SCH').trim().toUpperCase().replace(/\s+/g, '-');
    const num = String(cls || '10th').replace(/[^0-9]/g, '') || '10';
    const sec = String(section || 'A').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'A';
    const rollPad = normalizeRollKey(rollVal);

    if (rollPad) {
      let candidate = `${cleanSchool}-${num}${sec}-${rollPad}`;
      if (!existingSet.has(candidate)) {
        existingSet.add(candidate);
        return candidate;
      }
      let extra = 2;
      while (extra < 999) {
        const alt = `${candidate}-${extra}`;
        if (!existingSet.has(alt)) {
          existingSet.add(alt);
          return alt;
        }
        extra++;
      }
    }

    let seq = 1;
    while (seq < 9999) {
      const candidate = `${cleanSchool}-${num}${sec}-${String(seq).padStart(3, '0')}`;
      if (!existingSet.has(candidate)) {
        existingSet.add(candidate);
        return candidate;
      }
      seq++;
    }
    return `${cleanSchool}-${num}${sec}-${Date.now().toString().slice(-4)}`;
  }

  function makeClassRollDupKey(cls, sec, rollVal) {
    const r = normalizeRollKey(rollVal);
    if (!r) return '';
    const num = String(cls || '').replace(/[^0-9]/g, '');
    const s = String(sec || 'A').replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'A';
    return `${num}${s}::${r}`;
  }

  async function buildStudentObject(raw, user, existingSet) {
    const cls = CFG.normalizeClass(raw.class || '10th');
    const sec = String(raw.section || 'A').trim().toUpperCase().slice(0, 2) || 'A';
    const classId = CFG.makeClassId(cls, sec);
    const stId = makeFormattedStId(user.schoolCode, cls, sec, raw.roll, existingSet);
    const medium = normalizeMediumCode(raw.medium);
    // Cryptographically random 4-digit numeric PIN hashed securely with salt
    const pin = CFG.generatePin(4);
    const { salt, hash } = EduSync.AUTH.hashPassword(pin);
    return {
      student: {
        stId,
        classId,
        schoolCode: user.schoolCode,
        schoolName: user.schoolName,
        name: String(raw.name || '').trim(),
        class: cls,
        section: sec,
        roll: String(raw.roll || '').trim() || 'N/A',
        cwsn: raw.cwsn === true || /^(1|true|yes|y|cwsn)$/i.test(String(raw.cwsn || '').trim()),
        medium: medium || '',
        pinHash: hash,
        pinSalt: salt,
        status: 'Pending',
        reattemptAllowed: false,
        attemptCount: 0,
        latestRecordId: null,
        latestScore: null,
        latestMaxMarks: 35,
        latestPercentage: null,
        latestCompletedAt: null,
        createdAt: new Date().toISOString()
      },
      plainPin: pin
    };
  }

  async function registerStudentForm(ev) {
    ev.preventDefault();
    const user = EduSync.AUTH.getUser();
    if (!user || user.role !== 'teacher') return;

    const name = (document.getElementById('stRegName')?.value || '').trim();
    const cls = document.getElementById('stRegClass')?.value || '10th';
    const section = document.getElementById('stRegSection')?.value || 'A';
    const roll = (document.getElementById('stRegRoll')?.value || '').trim();
    const cwsn = !!document.getElementById('stRegCwsn')?.checked;
    if (!name) {
      EduSync.APP.toast('Student name is required.', 'warn');
      return;
    }

    // Warn on duplicate Class + Section + Roll_No in this school
    const dupKey = makeClassRollDupKey(cls, section, roll);
    if (dupKey && schoolStudents.some((s) => makeClassRollDupKey(s.class, s.section, s.roll) === dupKey)) {
      EduSync.APP.toast(`Duplicate entry: Class ${cls}-${section} Roll ${roll} is already registered in this school!`, 'warn');
      return;
    }

    const existingSet = new Set(schoolStudents.map((s) => s.stId));
    const built = await buildStudentObject({ name, class: cls, section, roll, cwsn }, user, existingSet);
    const studentObj = built.student;
    await EduSync.DB.saveStudent(studentObj);
    await EduSync.DB.setLocalStudentPin(studentObj.stId, built.plainPin);
    await EduSync.SYNC.enqueueEntity('student', studentObj);

    document.getElementById('stRegisterForm')?.reset();
    const msgEl = document.getElementById('stRegResultBox');
    if (msgEl) {
      msgEl.className = 'alert-box success mt-2';
      msgEl.innerHTML = `✅ Registered <strong>${CFG.esc(studentObj.name)}</strong> · Class ID: <span class="mono"><strong>${CFG.esc(studentObj.classId)}</strong></span> · ST_ID: <span class="mono"><strong>${CFG.esc(studentObj.stId)}</strong></span> · 4-Digit PIN: <span class="mono" style="font-size:1.05rem;"><strong>${CFG.esc(built.plainPin)}</strong></span>`;
      msgEl.classList.remove('hidden');
    }
    EduSync.APP.toast(`Student created: ${studentObj.stId} (PIN: ${built.plainPin})`, 'success');
    await render();
  }

  // ---------- Downloadable UTF-8 BOM Student CSV Template ----------
  function downloadStudentCsvTemplate() {
    const sample = [
      ['Student_Name', 'Class', 'Section', 'Roll_No', 'CWSN_Flag', 'Medium'],
      ['Gurpreet Kaur', '10th', 'A', '1', 'No', 'English'],
      ['ਹਰਜਿੰਦਰ ਸਿੰਘ', '10th', 'A', '2', 'Yes', 'Punjabi'],
      ['अमन शर्मा', '8th', 'B', '14', 'No', 'Hindi']
    ];
    EduSync.IO.exportCSV('EduSync_Students_Template.csv', sample);
    EduSync.APP.toast('Student CSV template downloaded (UTF-8 with BOM)!', 'success');
  }

  function parseSimpleCsv(text) {
    const clean = String(text || '').replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let cell = '';
    let inQuotes = false;
    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (inQuotes) {
        if (ch === '"' && clean[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') inQuotes = false;
        else cell += ch;
      } else {
        if (ch === '"') inQuotes = true;
        else if (ch === ',') { row.push(cell.trim()); cell = ''; }
        else if (ch === '\n' || ch === '\r') {
          if (ch === '\r' && clean[i + 1] === '\n') i++;
          row.push(cell.trim());
          if (row.some((c) => c !== '')) rows.push(row);
          row = []; cell = '';
        } else cell += ch;
      }
    }
    row.push(cell.trim());
    if (row.some((c) => c !== '')) rows.push(row);
    return rows;
  }

  function handleStudentsCsvUpload(inputEl) {
    const file = inputEl && inputEl.files ? inputEl.files[0] : null;
    if (!file) return;
    handleStudentsCsvFile(file).finally(() => {
      if (inputEl) inputEl.value = '';
    });
  }

  async function handleStudentsCsvFile(file) {
    const user = EduSync.AUTH.getUser();
    if (!user || user.role !== 'teacher') return;

    const statusEl = document.getElementById('stRegResultBox');
    try {
      const text = await file.text();
      const rows = parseSimpleCsv(text);
      if (rows.length < 2) throw new Error('CSV must include headers and at least one student row.');

      const headers = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
      const findCol = (preds) => headers.findIndex((h) => preds.some((p) => h.includes(p)));
      const iName = findCol(['studentname', 'name']);
      const iClass = findCol(['class']);
      const iSec = findCol(['section', 'sec']);
      const iRoll = findCol(['rollno', 'roll']);
      const iCwsn = findCol(['cwsnflag', 'cwsn', 'special']);
      const iMed = findCol(['medium', 'lang']);

      if (iName < 0) throw new Error('Missing "Student_Name" column in CSV header.');

      // Existing Class+Section+Roll_No keys already saved in this school
      const existingDupKeys = new Set(
        schoolStudents.map((s) => makeClassRollDupKey(s.class, s.section, s.roll)).filter(Boolean)
      );
      const seenInCsv = new Set();
      const previewStIds = new Set(schoolStudents.map((s) => s.stId));

      pendingBulkRows = [];
      for (let r = 1; r < rows.length; r++) {
        const cols = rows[r];
        const rawName = (cols[iName] || '').trim();
        const rawClass = iClass >= 0 ? (cols[iClass] || '').trim() : '';
        const rawSec = (iSec >= 0 ? (cols[iSec] || '').trim() : '') || 'A';
        const rawRoll = iRoll >= 0 ? (cols[iRoll] || '').trim() : '';
        const rawCwsn = iCwsn >= 0 ? (cols[iCwsn] || '').trim() : '';
        const rawMed = iMed >= 0 ? (cols[iMed] || '').trim() : '';

        const errors = [];
        if (!rawName) errors.push('Missing Student Name');

        const parsedCls = parseStrictClass(rawClass);
        if (!parsedCls) errors.push(`Invalid Class "${rawClass || 'blank'}" (6th–12th)`);

        const cleanSec = rawSec.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 2) || 'A';
        const dupKey = parsedCls ? makeClassRollDupKey(parsedCls, cleanSec, rawRoll) : '';
        if (dupKey && existingDupKeys.has(dupKey)) {
          errors.push(`Duplicate (already registered: ${parsedCls}-${cleanSec} Roll ${rawRoll})`);
        } else if (dupKey && seenInCsv.has(dupKey)) {
          errors.push(`Duplicate row in CSV (${parsedCls}-${cleanSec} Roll ${rawRoll})`);
        }
        if (dupKey) seenInCsv.add(dupKey);

        const isValid = errors.length === 0;
        const previewClassId = parsedCls ? CFG.makeClassId(parsedCls, cleanSec) : '—';
        const previewStId = isValid
          ? makeFormattedStId(user.schoolCode, parsedCls, cleanSec, rawRoll, previewStIds)
          : '—';

        pendingBulkRows.push({
          rowNum: r,
          name: rawName,
          class: parsedCls || rawClass,
          section: cleanSec,
          roll: rawRoll,
          cwsn: /^(1|true|yes|y|cwsn)$/i.test(rawCwsn),
          mediumRaw: rawMed,
          medium: normalizeMediumCode(rawMed),
          previewClassId,
          previewStId,
          isValid,
          errors
        });
      }

      renderBulkPreview(file.name);
      if (statusEl) statusEl.classList.add('hidden');
      document.getElementById('stBulkDoneCard')?.classList.add('hidden');
    } catch (e) {
      pendingBulkRows = [];
      document.getElementById('stBulkPreviewCard')?.classList.add('hidden');
      if (statusEl) {
        statusEl.className = 'alert-box warn mt-2';
        statusEl.textContent = `⚠ Could not parse CSV: ${e.message}`;
        statusEl.classList.remove('hidden');
      }
      EduSync.APP.toast(e.message, 'error');
    }
  }

  function renderBulkPreview(fileName = 'Uploaded CSV') {
    const card = document.getElementById('stBulkPreviewCard');
    const tbody = document.getElementById('stBulkPreviewTbody');
    const summaryEl = document.getElementById('stBulkPreviewSummary');
    const saveBtn = document.getElementById('stBulkSaveBtn');
    const fileEl = document.getElementById('stBulkPreviewFile');
    if (!card || !tbody) return;

    const validCount = pendingBulkRows.filter((r) => r.isValid).length;
    const errCount = pendingBulkRows.length - validCount;

    if (fileEl) fileEl.textContent = `Preview: ${fileName} (${pendingBulkRows.length} rows)`;
    if (summaryEl) {
      summaryEl.innerHTML = `
        <span class="badge badge-emerald">✓ Valid: ${validCount}</span>
        <span class="badge ${errCount > 0 ? 'badge-red' : 'badge-slate'}">⚠ Issues / Skipped: ${errCount}</span>
      `;
    }
    if (saveBtn) {
      saveBtn.disabled = validCount === 0;
      saveBtn.textContent = `⚡ Generate IDs & Save (${validCount} Valid)`;
    }

    tbody.innerHTML = pendingBulkRows.map((row) => `
      <tr class="${row.isValid ? '' : 'bulk-row-invalid'}">
        <td class="mono text-xs">${row.rowNum}</td>
        <td><strong>${CFG.esc(row.name || '—')}</strong></td>
        <td>${CFG.esc(row.class || '—')}</td>
        <td>${CFG.esc(row.section)}</td>
        <td class="mono">${CFG.esc(row.roll || '—')}</td>
        <td>${row.cwsn ? '<span class="badge badge-purple">Yes</span>' : 'No'}</td>
        <td>${row.medium ? `<span class="badge badge-blue">${row.medium.toUpperCase()}</span>` : '<span class="text-xs text-muted">—</span>'}</td>
        <td class="mono text-xs"><strong>${CFG.esc(row.previewClassId)}</strong></td>
        <td class="mono text-xs"><strong>${CFG.esc(row.previewStId)}</strong></td>
        <td class="text-xs">${row.isValid
          ? '<span class="badge badge-emerald">✓ Ready</span>'
          : `<span class="badge badge-red" title="${CFG.esc(row.errors.join('; '))}">✕ ${CFG.esc(row.errors.join('; '))}</span>`}</td>
      </tr>
    `).join('');

    card.classList.remove('hidden');
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function cancelBulkPreview() {
    pendingBulkRows = [];
    document.getElementById('stBulkPreviewCard')?.classList.add('hidden');
    const tbody = document.getElementById('stBulkPreviewTbody');
    if (tbody) tbody.innerHTML = '';
  }

  async function commitBulkStudents() {
    const user = EduSync.AUTH.getUser();
    if (!user || user.role !== 'teacher') return;

    const validRows = pendingBulkRows.filter((r) => r.isValid);
    if (!validRows.length) {
      EduSync.APP.toast('No valid rows to save.', 'warn');
      return;
    }

    const existingSet = new Set(schoolStudents.map((s) => s.stId));
    const toSave = [];
    const pinPairs = {};
    lastBulkBatch = [];

    for (const row of validRows) {
      const built = await buildStudentObject({
        name: row.name,
        class: row.class,
        section: row.section,
        roll: row.roll,
        cwsn: row.cwsn,
        medium: row.medium
      }, user, existingSet);
      toSave.push(built.student);
      pinPairs[built.student.stId] = built.plainPin;
      lastBulkBatch.push({
        ...built.student,
        plainPin: built.plainPin
      });
    }

    // Save locally to IndexedDB (salted SHA-256 hash in `students` + local slip map)
    await EduSync.DB.saveStudentsBulk(toSave);
    await EduSync.DB.setLocalStudentPinsBulk(pinPairs);

    // Queue all generated students to central cloud DB (plain PIN stripped automatically by sync.js)
    for (const st of toSave) {
      await EduSync.SYNC.enqueueEntity('student', st);
    }
    if (navigator.onLine) {
      EduSync.SYNC.flushQueue().catch(() => {});
    }

    const skippedCount = pendingBulkRows.length - validRows.length;
    cancelBulkPreview();

    const doneCard = document.getElementById('stBulkDoneCard');
    const doneMsg = document.getElementById('stBulkDoneMsg');
    if (doneMsg) {
      doneMsg.innerHTML = `Generated and saved <strong>${lastBulkBatch.length}</strong> unique student account(s)${skippedCount ? ` (${skippedCount} invalid/duplicate row(s) skipped)` : ''}. Distribute the 4-digit PINs now using the export buttons below.`;
    }
    if (doneCard) doneCard.classList.remove('hidden');

    EduSync.APP.toast(`Saved ${lastBulkBatch.length} students with auto-generated IDs & PINs!`, 'success');
    await render();
  }

  function buildBatchExportRows() {
    const user = EduSync.AUTH.getUser();
    const header = ['School Name', 'School Code', 'Student Name', 'Class_ID', 'Class', 'Section', 'Roll No.', 'ST_ID', '4-Digit PIN', 'CWSN', 'Preferred Medium'];
    const rows = [header];
    lastBulkBatch.forEach((st) => {
      rows.push([
        user ? user.schoolName : st.schoolName,
        st.schoolCode,
        st.name,
        st.classId,
        st.class,
        st.section,
        st.roll,
        st.stId,
        st.plainPin,
        st.cwsn ? 'Yes (+15m)' : 'No',
        st.medium ? st.medium.toUpperCase() : ''
      ]);
    });
    return rows;
  }

  function exportLastBatchCSV() {
    if (!lastBulkBatch.length) return EduSync.APP.toast('No recently generated batch available.', 'warn');
    const user = EduSync.AUTH.getUser();
    EduSync.IO.exportCSV(`EduSync_GeneratedIDs_${user.schoolCode}_${CFG.todayISO()}.csv`, buildBatchExportRows());
    EduSync.APP.toast('Exported Student IDs & PINs (CSV)!', 'success');
  }

  function exportLastBatchXLSX() {
    if (!lastBulkBatch.length) return EduSync.APP.toast('No recently generated batch available.', 'warn');
    const user = EduSync.AUTH.getUser();
    EduSync.IO.exportXLSX(`EduSync_GeneratedIDs_${user.schoolCode}_${CFG.todayISO()}.xlsx`, 'Student Login IDs', buildBatchExportRows());
    EduSync.APP.toast('Exported Student IDs & PINs (Excel .xlsx)!', 'success');
  }

  function printLastBatchSlipsPDF() {
    if (!lastBulkBatch.length) return EduSync.APP.toast('No recently generated batch available.', 'warn');
    const user = EduSync.AUTH.getUser();
    const area = document.getElementById('print-slips-area');
    if (!area) return;

    const cards = lastBulkBatch.map((st) => `
      <div class="student-slip-card">
        <div class="slip-head">EduSync Hub · ${CFG.esc(user.schoolCode)} ✂</div>
        <div class="slip-school">${CFG.esc(user.schoolName)}</div>
        <div class="slip-row"><span>Student Name:</span><strong>${CFG.esc(st.name)}</strong></div>
        <div class="slip-row"><span>Class_ID / Roll:</span><strong>${CFG.esc(st.classId)} · Roll ${CFG.esc(st.roll)}${st.cwsn ? ' (CWSN)' : ''}</strong></div>
        <div class="slip-cred">
          <div><span>ST_ID:</span> <strong class="mono">${CFG.esc(st.stId)}</strong></div>
          <div><span>PIN:</span> <strong class="mono" style="font-size:11.5pt;letter-spacing:2px;">${CFG.esc(st.plainPin)}</strong></div>
        </div>
      </div>
    `).join('');

    area.innerHTML = `<div class="slips-print-grid">${cards}</div>`;
    document.body.classList.add('print-slips');
    document.body.classList.remove('print-report', 'print-class-summary', 'print-status-report');
    setTimeout(() => {
      window.print();
      setTimeout(() => document.body.classList.remove('print-slips'), 300);
    }, 60);
  }

  function dismissBulkDoneCard() {
    lastBulkBatch = [];
    document.getElementById('stBulkDoneCard')?.classList.add('hidden');
  }

  async function refreshFromServer() {
    const user = EduSync.AUTH.getUser();
    if (!user || user.role !== 'teacher') return;
    const res = await EduSync.SYNC.pullSchoolStatus(user.schoolCode);
    EduSync.APP.toast(res.message || 'Checked server status.', res.ok ? 'success' : 'info');
    await render();
  }

  function populateClassIdFilter() {
    const sel = document.getElementById('stFilterClassId');
    if (!sel) return;
    const prev = sel.value || 'ALL';
    const classIds = Array.from(new Set(schoolStudents.map((s) => s.classId || CFG.makeClassId(s.class, s.section)))).sort();
    sel.innerHTML = `<option value="ALL">All Class IDs (${classIds.length})</option>` +
      classIds.map((cid) => `<option value="${CFG.esc(cid)}">${CFG.esc(cid)}</option>`).join('');
    if (prev === 'ALL' || classIds.includes(prev)) sel.value = prev;
  }

  // Merge student record with latest completed quiz attempt (respecting explicit reattemptAllowed flag)
  function resolveStudentStatus(st) {
    const matchedRec = schoolRecords.find(
      (r) => (r.stId && r.stId === st.stId) || (st.latestRecordId && r.id === st.latestRecordId)
    );
    const unlocked = !!st.reattemptAllowed;
    const status = unlocked
      ? 'Re-attempt Open'
      : (st.status === 'Completed' || matchedRec ? 'Completed' : (st.status || 'Pending'));
    const score = matchedRec ? matchedRec.total : st.latestScore;
    const maxMarks = matchedRec ? (matchedRec.maxMarks || 35) : (st.latestMaxMarks || 35);
    const pct = matchedRec ? matchedRec.percentage : st.latestPercentage;
    const completedAt = matchedRec ? (matchedRec.timestamp || matchedRec.date) : (st.latestCompletedAt ? new Date(st.latestCompletedAt).toLocaleString('en-IN') : '—');
    return { status, unlocked, score, maxMarks, pct, completedAt, recId: matchedRec ? matchedRec.id : st.latestRecordId };
  }

  function applyStatusFilters() {
    const fClassId = document.getElementById('stFilterClassId')?.value || 'ALL';
    const fStatus = document.getElementById('stFilterStatus')?.value || 'ALL';
    const fSearch = (document.getElementById('stFilterSearch')?.value || '').trim().toLowerCase();

    filteredStudents = schoolStudents.filter((st) => {
      const cid = st.classId || CFG.makeClassId(st.class, st.section);
      const info = resolveStudentStatus(st);
      if (fClassId !== 'ALL' && cid !== fClassId) return false;
      if (fStatus !== 'ALL' && info.status !== fStatus) return false;
      if (fSearch) {
        const hay = `${st.stId} ${st.name} ${cid} ${st.roll}`.toLowerCase();
        if (!hay.includes(fSearch)) return false;
      }
      return true;
    });

    renderStudentStatusTable();
  }

  function renderStudentStatusTable() {
    const tbody = document.getElementById('tStudentStatusTbody');
    const summaryEl = document.getElementById('tStatusSummaryCounts');
    if (!tbody) return;

    const counts = { Pending: 0, 'In Progress': 0, Completed: 0 };
    filteredStudents.forEach((st) => {
      const s = resolveStudentStatus(st).status;
      counts[s] = (counts[s] || 0) + 1;
    });
    if (summaryEl) {
      summaryEl.innerHTML = `
        <span class="badge badge-slate">Total: ${filteredStudents.length}</span>
        <span class="badge badge-amber">Pending: ${counts.Pending}</span>
        <span class="badge badge-blue">In Progress: ${counts['In Progress']}</span>
        <span class="badge badge-emerald">Completed: ${counts.Completed}</span>
      `;
    }

    if (!filteredStudents.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="empty-state">No registered students yet. Add students individually or upload a CSV above.</td></tr>';
      return;
    }

    tbody.innerHTML = filteredStudents.map((st) => {
      const cid = st.classId || CFG.makeClassId(st.class, st.section);
      const info = resolveStudentStatus(st);
      const badgeCls = info.status === 'Completed'
        ? 'badge-emerald'
        : (info.status === 'In Progress' || info.status === 'Re-attempt Open' ? 'badge-blue' : 'badge-amber');
      const scoreHtml = (info.score !== null && info.score !== undefined)
        ? `<strong>${info.score}/${info.maxMarks}</strong> <span class="text-xs text-muted">(${info.pct ?? Math.round((info.score / info.maxMarks) * 100)}%)</span>`
        : '—';
      const plainPin = localPinMap[st.stId] || '';
      const isRevealed = revealedPins.has(st.stId);
      const pinDisplay = plainPin
        ? `<button type="button" class="btn btn-sm btn-secondary mono" style="padding:2px 7px;font-size:0.75rem;" onclick="EduSync.TEACHER.togglePinCell('${CFG.esc(st.stId)}')" title="Click to show/hide PIN">${isRevealed ? CFG.esc(plainPin) : '••••'} ${isRevealed ? '🙈' : '👁'}</button>`
        : '<span class="text-xs text-muted">Hashed</span>';
      const showUnlockBtn = info.status === 'Completed';
      return `
        <tr>
          <td class="mono"><strong>${CFG.esc(st.stId)}</strong></td>
          <td><strong>${CFG.esc(st.name)}</strong>${st.cwsn ? ' <span class="badge badge-purple">CWSN</span>' : ''}</td>
          <td class="mono">${CFG.esc(cid)}<div class="text-xs text-muted">Roll: ${CFG.esc(st.roll || 'N/A')}</div></td>
          <td style="white-space:nowrap;">
            <div class="flex items-center gap-2">
              ${pinDisplay}
              <button type="button" class="btn btn-sm btn-outline" style="padding:2px 6px;font-size:0.7rem;" onclick="EduSync.TEACHER.resetStudentPin('${CFG.esc(st.stId)}')" title="Regenerate new 4-digit PIN">🔄</button>
            </div>
          </td>
          <td><span class="badge ${badgeCls}">${CFG.esc(info.status)}</span></td>
          <td class="mono">${scoreHtml}</td>
          <td class="text-xs">${CFG.esc(info.completedAt)}</td>
          <td>${st.cwsn ? '<span class="badge badge-purple">Yes</span>' : '<span class="text-xs text-muted">No</span>'}</td>
          <td>
            <div class="flex gap-2">
              ${showUnlockBtn ? `<button type="button" class="btn btn-sm btn-amber" onclick="EduSync.TEACHER.unlockReattempt('${CFG.esc(st.stId)}')" title="Unlock one re-attempt">🔓</button>` : ''}
              ${info.recId ? `<button type="button" class="btn btn-sm btn-primary" onclick="EduSync.TEACHER.viewReport('${CFG.esc(info.recId)}')" title="View Report Card">📄</button>` : ''}
              <button type="button" class="btn btn-sm btn-secondary" onclick="EduSync.TEACHER.deleteStudent('${CFG.esc(st.stId)}')" title="Remove student">🗑️</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function togglePinCell(stId) {
    if (revealedPins.has(stId)) revealedPins.delete(stId);
    else revealedPins.add(stId);
    renderStudentStatusTable();
  }

  async function resetStudentPin(stId) {
    const st = schoolStudents.find((s) => s.stId === stId);
    if (!st) return;
    if (!confirm(`Generate a new 4-digit PIN for "${st.name}" (${stId})? Their old PIN will stop working immediately.`)) return;

    const newPin = CFG.generatePin(4);
    const { salt, hash } = EduSync.AUTH.hashPassword(newPin);
    const updated = { ...st, pinHash: hash, pinSalt: salt, updatedAt: new Date().toISOString() };
    delete updated.accessPin;

    await EduSync.DB.saveStudent(updated);
    await EduSync.DB.setLocalStudentPin(stId, newPin);
    await EduSync.SYNC.enqueueEntity('student', updated);
    revealedPins.add(stId);

    const msgEl = document.getElementById('stRegResultBox');
    if (msgEl) {
      msgEl.className = 'alert-box info mt-2';
      msgEl.innerHTML = `🔄 New PIN generated for <strong>${CFG.esc(st.name)}</strong> (<span class="mono">${CFG.esc(stId)}</span>): <span class="mono" style="font-size:1.1rem;"><strong>${CFG.esc(newPin)}</strong></span>`;
      msgEl.classList.remove('hidden');
    }
    EduSync.APP.toast(`New PIN for ${stId}: ${newPin}`, 'success');
    await render();
  }

  async function unlockReattempt(stId) {
    const st = schoolStudents.find((s) => s.stId === stId);
    if (!st) return;
    if (!confirm(`Unlock one re-attempt for "${st.name}" (${stId})? Their previous report remains saved.`)) return;

    const updated = {
      ...st,
      status: 'Pending',
      reattemptAllowed: true,
      reattemptUnlockedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    await EduSync.DB.saveStudent(updated);
    await EduSync.SYNC.enqueueEntity('student', updated);
    EduSync.APP.toast(`Re-attempt unlocked for ${st.name} (${stId}).`, 'success');
    await render();
  }

  async function deleteStudent(stId) {
    if (!confirm(`Remove registered student "${stId}" from roster?`)) return;
    await EduSync.DB.deleteStudent(stId);
    EduSync.APP.toast(`Removed ${stId}`, 'info');
    await render();
  }

  function buildStatusExportRows() {
    const header = ['School Code', 'Class_ID', 'ST_ID', 'Student Name', 'Class', 'Section', 'Roll No.', 'CWSN', 'Status', 'Score', 'Max Marks', 'Percentage', 'Date / Time'];
    const rows = [header];
    filteredStudents.forEach((st) => {
      const info = resolveStudentStatus(st);
      const cid = st.classId || CFG.makeClassId(st.class, st.section);
      rows.push([
        st.schoolCode, cid, st.stId, st.name, st.class, st.section || 'A', st.roll || 'N/A',
        st.cwsn ? 'Yes' : 'No', info.status,
        info.score !== null && info.score !== undefined ? info.score : '',
        info.maxMarks || 35,
        info.pct !== null && info.pct !== undefined ? `${info.pct}%` : '',
        info.completedAt
      ]);
    });
    return rows;
  }

  function exportStatusXLSX() {
    if (!filteredStudents.length) return EduSync.APP.toast('No students to export.', 'warn');
    const user = EduSync.AUTH.getUser();
    const fClass = document.getElementById('stFilterClassId')?.value || 'ALL';
    EduSync.IO.exportXLSX(`EduSync_Status_${user.schoolCode}_${fClass}_${CFG.todayISO()}.xlsx`, 'Student Status', buildStatusExportRows());
    EduSync.APP.toast('Status Report (.xlsx) exported!', 'success');
  }

  function exportStatusCSV() {
    if (!filteredStudents.length) return EduSync.APP.toast('No students to export.', 'warn');
    const user = EduSync.AUTH.getUser();
    const fClass = document.getElementById('stFilterClassId')?.value || 'ALL';
    EduSync.IO.exportCSV(`EduSync_Status_${user.schoolCode}_${fClass}_${CFG.todayISO()}.csv`, buildStatusExportRows());
    EduSync.APP.toast('Status Report (.csv) exported!', 'success');
  }

  function printStatusPDF() {
    if (!filteredStudents.length) return EduSync.APP.toast('No students to print.', 'warn');
    const user = EduSync.AUTH.getUser();
    const fClass = document.getElementById('stFilterClassId')?.value || 'ALL';
    const area = document.getElementById('print-status-area');
    if (!area) return;

    const rowsHtml = filteredStudents.map((st, idx) => {
      const info = resolveStudentStatus(st);
      const cid = st.classId || CFG.makeClassId(st.class, st.section);
      return `<tr>
        <td>${idx + 1}</td>
        <td class="mono">${CFG.esc(st.stId)}</td>
        <td><strong>${CFG.esc(st.name)}</strong></td>
        <td class="mono">${CFG.esc(cid)}</td>
        <td>${CFG.esc(st.roll || 'N/A')}</td>
        <td>${st.cwsn ? 'Yes' : 'No'}</td>
        <td>${CFG.esc(info.status)}</td>
        <td style="text-align:center;">${info.score !== null && info.score !== undefined ? `${info.score}/${info.maxMarks}` : '—'}</td>
        <td>${CFG.esc(info.completedAt)}</td>
      </tr>`;
    }).join('');

    area.innerHTML = `
      <div class="report-header">
        <h2 class="report-title">${CFG.esc(user.schoolName)} — Student Quiz Status Report</h2>
        <p class="report-subtitle">${CFG.esc(CFG.BOARD_NAME)}</p>
        <p class="report-meta-line">School Code: ${CFG.esc(user.schoolCode)} · Filter: ${CFG.esc(fClass)} · Generated: ${new Date().toLocaleString('en-IN')}</p>
      </div>
      <table class="data-table">
        <thead><tr><th>#</th><th>ST_ID</th><th>Student Name</th><th>Class_ID</th><th>Roll</th><th>CWSN</th><th>Status</th><th>Score</th><th>Date/Time</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <div class="print-signatures">
        <div>___________________________<br>School Quiz Admin</div>
        <div>___________________________<br>Principal / Headmaster</div>
      </div>
    `;
    document.body.classList.add('print-status-report');
    document.body.classList.remove('print-report', 'print-class-summary', 'print-slips');
    setTimeout(() => {
      window.print();
      setTimeout(() => document.body.classList.remove('print-status-report'), 300);
    }, 60);
  }

  function exportStudentSlipsCSV() {
    if (!filteredStudents.length) return EduSync.APP.toast('No students to export login slips.', 'warn');
    const user = EduSync.AUTH.getUser();
    const rows = [['School Name', 'School Code', 'Class_ID', 'Roll No.', 'Student Name', 'ST_ID', 'PIN (4-Digit)', 'CWSN']];
    filteredStudents.forEach((st) => {
      const pinVal = localPinMap[st.stId] || '(Reset PIN to reissue)';
      rows.push([
        user.schoolName, st.schoolCode, st.classId || CFG.makeClassId(st.class, st.section),
        st.roll || 'N/A', st.name, st.stId, pinVal, st.cwsn ? 'Yes (+15m)' : 'No'
      ]);
    });
    EduSync.IO.exportCSV(`EduSync_LoginSlips_${user.schoolCode}_${CFG.todayISO()}.csv`, rows);
    EduSync.APP.toast('Student Login Slips CSV downloaded!', 'success');
  }

  function printStudentSlipsPDF() {
    if (!filteredStudents.length) return EduSync.APP.toast('No students to print login slips.', 'warn');
    const user = EduSync.AUTH.getUser();
    const area = document.getElementById('print-slips-area');
    if (!area) return;

    const cards = filteredStudents.map((st) => {
      const cid = st.classId || CFG.makeClassId(st.class, st.section);
      const pinVal = localPinMap[st.stId] || 'Reset PIN';
      return `
        <div class="student-slip-card">
          <div class="slip-head">EduSync Hub · ${CFG.esc(user.schoolCode)}</div>
          <div class="slip-school">${CFG.esc(user.schoolName)}</div>
          <div class="slip-row"><span>Name:</span><strong>${CFG.esc(st.name)}</strong></div>
          <div class="slip-row"><span>Class / Roll:</span><strong>${CFG.esc(cid)} · Roll ${CFG.esc(st.roll || 'N/A')}${st.cwsn ? ' (CWSN)' : ''}</strong></div>
          <div class="slip-cred">
            <div><span>ST_ID:</span> <strong class="mono">${CFG.esc(st.stId)}</strong></div>
            <div><span>PIN:</span> <strong class="mono" style="font-size:11pt;letter-spacing:1.5px;">${CFG.esc(pinVal)}</strong></div>
          </div>
        </div>
      `;
    }).join('');

    area.innerHTML = `<div class="slips-print-grid">${cards}</div>`;
    document.body.classList.add('print-slips');
    document.body.classList.remove('print-report', 'print-class-summary', 'print-status-report');
    setTimeout(() => {
      window.print();
      setTimeout(() => document.body.classList.remove('print-slips'), 300);
    }, 60);
  }

  function applyFilters() {
    const fClass = document.getElementById('tFilterClass')?.value || 'ALL';
    const fSection = document.getElementById('tFilterSection')?.value || 'ALL';
    const fDate = document.getElementById('tFilterDate')?.value || '';
    const fSubject = document.getElementById('tFilterSubject')?.value || 'ALL';
    const fSearch = (document.getElementById('tFilterSearch')?.value || '').trim().toLowerCase();
    const fCwsn = document.getElementById('tFilterCwsn')?.value || 'ALL';

    filteredRecords = schoolRecords.filter((r) => {
      if (fClass !== 'ALL' && r.class !== fClass) return false;
      if (fSection !== 'ALL' && (r.section || 'A') !== fSection) return false;
      if (fDate && r.date !== fDate) return false;
      if (fCwsn === 'CWSN' && !r.cwsn) return false;
      if (fCwsn === 'GENERAL' && r.cwsn) return false;
      if (fSearch) {
        const hay = `${r.name} ${r.roll} ${r.class} ${r.section}`.toLowerCase();
        if (!hay.includes(fSearch)) return false;
      }
      // When a Subject filter is selected, highlight/filter students who need remediation (<=2/5) in that subject
      if (fSubject !== 'ALL') {
        const s = r.subjectScores?.[fSubject];
        if (s === undefined) return false;
        if (s > CFG.REMEDIATION_THRESHOLD) return false;
      }
      return true;
    });

    renderStats();
    renderSubjectChart();
    renderTable();
  }

  function resetFilters() {
    ['tFilterClass', 'tFilterSection', 'tFilterSubject', 'tFilterCwsn'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = 'ALL';
    });
    const dEl = document.getElementById('tFilterDate');
    if (dEl) dEl.value = '';
    const sEl = document.getElementById('tFilterSearch');
    if (sEl) sEl.value = '';
    applyFilters();
  }

  function renderStats() {
    const count = filteredRecords.length;
    const sum = filteredRecords.reduce((a, r) => a + Number(r.total || 0), 0);
    const max = count ? Math.max(...filteredRecords.map((r) => Number(r.total || 0))) : 0;
    const avg = count ? (sum / count) : 0;
    const cwsnCount = filteredRecords.filter((r) => r.cwsn).length;
    const genCount = count - cwsnCount;

    document.getElementById('tStatTotal').textContent = count;
    document.getElementById('tStatAvg').textContent = `${avg.toFixed(1)} / 35`;
    document.getElementById('tStatAvgSub').textContent = count ? `${Math.round((avg / 35) * 100)}% class average` : 'No data';
    document.getElementById('tStatHigh').textContent = `${max} / 35`;
    document.getElementById('tStatCwsn').textContent = `${cwsnCount} / ${genCount}`;
    document.getElementById('tStatCwsnSub').textContent = 'CWSN vs. General';
  }

  function renderSubjectChart() {
    const wrap = document.getElementById('tSubjectChart');
    if (!wrap) return;
    if (!filteredRecords.length) {
      wrap.innerHTML = '<p class="text-sm text-muted">Complete an assessment or adjust filters to view subject mastery averages.</p>';
      return;
    }

    wrap.innerHTML = CFG.SUBJECTS.map((subj) => {
      const vals = filteredRecords.map((r) => Number(r.subjectScores?.[subj.key] ?? 0));
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      const pct = Math.round((avg / 5) * 100);
      const cls = avg <= 2.5 ? 'weak' : (avg >= 3.8 ? 'strong' : '');
      return `
        <div class="chart-row">
          <span><strong>${subj.icon} ${subj.short}</strong></span>
          <div class="chart-bar-track"><div class="chart-bar-fill ${cls}" style="width:${pct}%"></div></div>
          <span class="mono text-right"><strong>${avg.toFixed(1)}/5</strong></span>
        </div>
      `;
    }).join('');
  }

  function renderTable() {
    const tbody = document.getElementById('tRecordsTbody');
    const note = document.getElementById('tFilterNote');
    const fSubject = document.getElementById('tFilterSubject')?.value || 'ALL';
    if (note) {
      note.textContent = fSubject !== 'ALL'
        ? `Showing ${filteredRecords.length} student(s) scoring ≤ 2/5 in ${fSubject} (Formative Remediation Focus).`
        : `Showing ${filteredRecords.length} of ${schoolRecords.length} total records for your school.`;
    }

    if (!filteredRecords.length) {
      tbody.innerHTML = `<tr><td colspan="9" class="empty-state">No student records match the current filters.</td></tr>`;
      return;
    }

    tbody.innerHTML = filteredRecords.map((r) => {
      const weak = CFG.SUBJECTS
        .map((s) => s.short)
        .filter((_, idx) => (r.subjectScores?.[CFG.SUBJECTS[idx].key] ?? 0) <= CFG.REMEDIATION_THRESHOLD);
      const ts = Number(r.tabSwitchCount || 0);
      const lStatus = r.lockdownStatus || (ts >= 3 ? 'Auto-Submitted - Violation' : (ts > 0 ? 'Warning' : 'Clean'));
      const intBadgeCls = lStatus === 'Clean' ? 'badge-emerald' : (lStatus === 'Warning' ? 'badge-amber' : 'badge-red');
      const intLabel = lStatus === 'Auto-Submitted - Violation' ? `Violation (${ts})` : `Tab Switches: ${ts}`;
      return `
        <tr>
          <td>
            <strong>${CFG.esc(r.name)}</strong>
            ${r.cwsn ? '<span class="badge badge-purple" style="margin-left:4px;">CWSN</span>' : ''}
            <div class="text-xs text-muted">${CFG.esc(r.date || '')}</div>
          </td>
          <td>${CFG.esc(r.class)}-${CFG.esc(r.section || 'A')}<div class="text-xs text-muted">Roll: ${CFG.esc(r.roll)}</div></td>
          <td><span class="badge badge-blue">${CFG.esc(r.medium.toUpperCase())}</span></td>
          <td class="mono"><strong>${r.total}/${r.maxMarks || 35}</strong><div class="text-xs text-muted">${r.percentage}%</div></td>
          <td><span class="badge ${r.percentage >= 85 ? 'badge-emerald' : (r.percentage >= 70 ? 'badge-blue' : (r.percentage >= 50 ? 'badge-amber' : 'badge-red'))}">${CFG.esc(r.grade)}</span></td>
          <td class="text-xs">${weak.length ? `<span style="color:var(--red-text);font-weight:700;">${CFG.esc(weak.join(', '))}</span>` : '<span style="color:var(--emerald-text);">None</span>'}</td>
          <td><span class="badge ${intBadgeCls}" title="${CFG.esc(lStatus)}">${CFG.esc(intLabel)}</span></td>
          <td class="text-xs">${CFG.esc(CFG.formatTime(r.timeTakenSec || 0))}</td>
          <td>
            <div class="flex gap-2">
              <button type="button" class="btn btn-sm btn-primary" onclick="EduSync.TEACHER.viewReport('${CFG.esc(r.id)}')">📄 Report</button>
              <button type="button" class="btn btn-sm btn-secondary" onclick="EduSync.TEACHER.deleteRecord('${CFG.esc(r.id)}')" title="Delete Record">🗑️</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  async function viewReport(recId) {
    const rec = schoolRecords.find((r) => r.id === recId);
    if (!rec) return;
    EduSync.QUIZ.showReportCard(rec, 'teacher-view');
  }

  async function deleteRecord(recId) {
    const rec = schoolRecords.find((r) => r.id === recId);
    if (!rec) return;
    if (!confirm(`Delete student record for "${rec.name}"?`)) return;
    await EduSync.DB.deleteRecord(recId);
    EduSync.APP.toast('Record deleted.', 'info');
    await render();
  }

  function exportXLSX() {
    if (!filteredRecords.length) {
      EduSync.APP.toast('No filtered records to export.', 'warn');
      return;
    }
    const user = EduSync.AUTH.getUser();
    const rows = EduSync.IO.buildRecordsRows(filteredRecords);
    EduSync.IO.exportXLSX(`EduSync_${user.schoolCode}_${CFG.todayISO()}.xlsx`, 'Student Scores', rows);
    EduSync.APP.toast('Excel (.xlsx) marksheet exported!', 'success');
  }

  function exportCSV() {
    if (!filteredRecords.length) {
      EduSync.APP.toast('No filtered records to export.', 'warn');
      return;
    }
    const user = EduSync.AUTH.getUser();
    const rows = EduSync.IO.buildRecordsRows(filteredRecords);
    EduSync.IO.exportCSV(`EduSync_${user.schoolCode}_${CFG.todayISO()}.csv`, rows);
    EduSync.APP.toast('CSV marksheet exported (UTF-8 for Punjabi/Hindi)!', 'success');
  }

  function printClassSummary() {
    const user = EduSync.AUTH.getUser();
    if (!user) return;
    if (!filteredRecords.length) {
      EduSync.APP.toast('No filtered records to print.', 'warn');
      return;
    }

    const area = document.getElementById('print-class-area');
    const count = filteredRecords.length;
    const sum = filteredRecords.reduce((a, r) => a + Number(r.total || 0), 0);
    const max = Math.max(...filteredRecords.map((r) => Number(r.total || 0)));
    const avg = (sum / count).toFixed(1);
    const cwsnCount = filteredRecords.filter((r) => r.cwsn).length;

    const subjectCols = CFG.SUBJECTS.map((s) => `<th>${s.short}</th>`).join('');
    const bodyRows = filteredRecords.map((r, i) => {
      const cells = CFG.SUBJECTS.map((s) => `<td style="text-align:center;">${r.subjectScores?.[s.key] ?? 0}</td>`).join('');
      return `<tr>
        <td>${i + 1}</td>
        <td><strong>${CFG.esc(r.name)}</strong>${r.cwsn ? ' (CWSN)' : ''}</td>
        <td>${CFG.esc(r.class)}-${CFG.esc(r.section || 'A')}</td>
        <td>${CFG.esc(r.roll)}</td>
        <td>${CFG.esc(r.medium.toUpperCase())}</td>
        ${cells}
        <td style="text-align:center;"><strong>${r.total}/35</strong></td>
        <td>${CFG.esc(r.grade)}</td>
      </tr>`;
    }).join('');

    area.innerHTML = `
      <div class="report-header">
        <h2 class="report-title">${CFG.esc(user.schoolName)}</h2>
        <p class="report-subtitle">EduSync Hub — Class Summary Assessment Report</p>
        <p class="report-meta-line">School Code: ${CFG.esc(user.schoolCode)} · Generated by ${CFG.esc(user.name)} · Date: ${new Date().toLocaleString('en-IN')}</p>
      </div>
      <div class="info-grid" style="grid-template-columns:repeat(4,1fr);margin-bottom:14px;">
        <div class="info-cell"><span>Total Students</span><strong>${count}</strong></div>
        <div class="info-cell"><span>Average Score</span><strong>${avg} / 35 (${Math.round((avg / 35) * 100)}%)</strong></div>
        <div class="info-cell"><span>Highest Score</span><strong>${max} / 35</strong></div>
        <div class="info-cell"><span>CWSN / General</span><strong>${cwsnCount} / ${count - cwsnCount}</strong></div>
      </div>
      <table class="data-table">
        <thead><tr><th>#</th><th>Student Name</th><th>Class</th><th>Roll</th><th>Med</th>${subjectCols}<th>Total</th><th>Grade</th></tr></thead>
        <tbody>${bodyRows}</tbody>
      </table>
      <div class="print-signatures">
        <div>___________________________<br>Subject / Class Teacher</div>
        <div>___________________________<br>Principal / Headmaster</div>
      </div>
    `;

    document.body.classList.add('print-class-summary');
    document.body.classList.remove('print-report');
    setTimeout(() => {
      window.print();
      setTimeout(() => document.body.classList.remove('print-class-summary'), 300);
    }, 60);
  }

  function logout() {
    EduSync.AUTH.confirmAndLogout();
  }

  return {
    open,
    render,
    applyFilters,
    resetFilters,
    registerStudentForm,
    downloadStudentCsvTemplate,
    handleStudentsCsvUpload,
    cancelBulkPreview,
    commitBulkStudents,
    exportLastBatchCSV,
    exportLastBatchXLSX,
    printLastBatchSlipsPDF,
    dismissBulkDoneCard,
    refreshFromServer,
    applyStatusFilters,
    togglePinCell,
    resetStudentPin,
    unlockReattempt,
    deleteStudent,
    exportStatusXLSX,
    exportStatusCSV,
    printStatusPDF,
    exportStudentSlipsCSV,
    printStudentSlipsPDF,
    viewReport,
    deleteRecord,
    exportXLSX,
    exportCSV,
    printClassSummary,
    logout
  };
})();
