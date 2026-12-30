/**
 * EduSync Hub — Administrator Console
 * Tabs:
 *  1. Overview (KPIs & Class×Subject Question Coverage matrix)
 *  2. Question Bank (Add, Edit, Delete, Filter, Bulk Upload CSV/XLSX/JSON, Export)
 *  3. Schools & Teachers (Full CRUD for multi-school accounts)
 *  4. All Student Records (Cross-school viewing, filtering, Report Card, Export)
 *  5. Cloud Sync & Settings (Google Sheets / Firebase hooks, Sync Queue, Reset Seed Data)
 */
window.EduSync = window.EduSync || {};

EduSync.ADMIN = (function () {
  const CFG = EduSync.CONFIG;
  let currentTab = 'overview';
  let editingQuestionId = null;
  let editingTeacherId = null;
  let editingSchoolCode = null;
  let allRecordsCache = [];
  let qPage = 1;
  const Q_PAGE_SIZE = 50;

  async function open() {
    const user = EduSync.AUTH.getUser();
    if (!user || user.role !== 'admin') return;
    switchTab('overview');
  }

  function switchTab(tab) {
    currentTab = tab;
    document.querySelectorAll('#admin-view .admin-tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    document.querySelectorAll('#admin-view .admin-tab-pane').forEach((pane) => {
      pane.classList.toggle('hidden', pane.id !== `admin-pane-${tab}`);
    });
    renderCurrentTab();
  }

  async function renderCurrentTab() {
    if (currentTab === 'overview') await renderOverview();
    else if (currentTab === 'questions') await renderQuestions();
    else if (currentTab === 'schools') await renderSchoolsAndTeachers();
    else if (currentTab === 'records') await renderAllRecords();
    else if (currentTab === 'sync') await renderSyncSettings();
  }

  // ---------- TAB 1: OVERVIEW ----------
  async function renderOverview() {
    const [schools, teachers, questions, records, queue, qbVer] = await Promise.all([
      EduSync.DB.getSchools(),
      EduSync.DB.getTeachers(),
      EduSync.DB.getQuestions(),
      EduSync.DB.getRecords(),
      EduSync.DB.getSyncQueue(),
      EduSync.DB.getQbVersion()
    ]);

    document.getElementById('aStatSchools').textContent = schools.length;
    document.getElementById('aStatTeachers').textContent = teachers.length;
    document.getElementById('aStatQuestions').textContent = questions.length;
    document.getElementById('aStatRecords').textContent = records.length;
    const verEl = document.getElementById('aStatQbVersion');
    if (verEl) verEl.textContent = `Question Bank v${qbVer.toFixed(1)}`;
    const syncNote = document.getElementById('aStatSyncNote');
    if (syncNote) syncNote.textContent = `${queue.length} queued · ${EduSync.DB.getEngine()}`;

    // Coverage Matrix: Classes × Subjects (plus total per subject row for large-pool tracking)
    const head = `<tr><th>Class</th>${CFG.SUBJECTS.map((s) => `<th>${s.short}</th>`).join('')}<th>Total</th></tr>`;
    const subjTotals = {};
    CFG.SUBJECTS.forEach((s) => { subjTotals[s.key] = 0; });
    const body = CFG.CLASSES.map((cls) => {
      let rowTotal = 0;
      const cells = CFG.SUBJECTS.map((s) => {
        const cnt = questions.filter((q) => q.class === cls && q.subject === s.key).length;
        rowTotal += cnt;
        subjTotals[s.key] += cnt;
        const ok = cnt >= 5;
        return `<td style="text-align:center;"><span class="badge ${ok ? 'badge-emerald' : 'badge-amber'}">${cnt}</span></td>`;
      }).join('');
      return `<tr><td><strong>${cls}</strong></td>${cells}<td style="text-align:center;"><strong>${rowTotal}</strong></td></tr>`;
    }).join('');
    const totalRow = `<tr style="background:var(--bg-subtle);"><td><strong>Pool Total</strong></td>${CFG.SUBJECTS.map((s) => `<td style="text-align:center;"><strong>${subjTotals[s.key]}</strong></td>`).join('')}<td style="text-align:center;"><strong>${questions.length}</strong></td></tr>`;
    document.getElementById('adminCoverageTable').innerHTML = `<thead>${head}</thead><tbody>${body}${totalRow}</tbody>`;
  }

  // ---------- TAB 2: QUESTION BANK CRUD & BULK UPLOAD (PAGINATED FOR LARGE POOLS) ----------
  function setQuestionPage(delta) {
    qPage = Math.max(1, qPage + delta);
    renderQuestions(false);
  }

  async function renderQuestions(resetPage = true) {
    if (resetPage) qPage = 1;
    const [questions, qbVer] = await Promise.all([
      EduSync.DB.getQuestions(),
      EduSync.DB.getQbVersion()
    ]);
    const vb = document.getElementById('adminQbVersionBadge');
    if (vb) vb.textContent = `v${qbVer.toFixed(1)}`;
    const pubBtn = document.getElementById('adminPublishQbBtn');
    if (pubBtn) pubBtn.textContent = `🚀 Publish v${qbVer.toFixed(1)} to All Devices`;
    const fClass = document.getElementById('aqFilterClass')?.value || 'ALL';
    const fSubj = document.getElementById('aqFilterSubject')?.value || 'ALL';
    const fSearch = (document.getElementById('aqFilterSearch')?.value || '').trim().toLowerCase();

    const filtered = questions.filter((q) => {
      if (fClass !== 'ALL' && q.class !== fClass) return false;
      if (fSubj !== 'ALL' && q.subject !== fSubj) return false;
      if (fSearch) {
        const hay = `${q.id} ${q.question_en} ${q.question_pa} ${q.question_hi} ${q.subject}`.toLowerCase();
        if (!hay.includes(fSearch)) return false;
      }
      return true;
    });

    const totalPages = Math.max(1, Math.ceil(filtered.length / Q_PAGE_SIZE));
    if (qPage > totalPages) qPage = totalPages;
    const startIdx = (qPage - 1) * Q_PAGE_SIZE;
    const slice = filtered.slice(startIdx, startIdx + Q_PAGE_SIZE);

    document.getElementById('aqCountNote').textContent = `Showing ${filtered.length ? startIdx + 1 : 0}–${startIdx + slice.length} of ${filtered.length} filtered (${questions.length} total in pool).`;
    const pagerEl = document.getElementById('aqPager');
    if (pagerEl) {
      pagerEl.innerHTML = totalPages > 1
        ? `<button type="button" class="btn btn-sm btn-secondary" ${qPage <= 1 ? 'disabled' : ''} onclick="EduSync.ADMIN.setQuestionPage(-1)">← Prev</button>
           <span class="text-xs mono">Page ${qPage} / ${totalPages}</span>
           <button type="button" class="btn btn-sm btn-secondary" ${qPage >= totalPages ? 'disabled' : ''} onclick="EduSync.ADMIN.setQuestionPage(1)">Next →</button>`
        : '';
    }

    const tbody = document.getElementById('aqTbody');
    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No questions match your filter.</td></tr>';
      return;
    }

    tbody.innerHTML = slice.map((q) => {
      const langs = [
        q.question_en ? 'EN' : '',
        q.question_pa ? 'PA' : '',
        q.question_hi ? 'HI' : ''
      ].filter(Boolean);
      const preview = q.question_en || q.question_pa || q.question_hi || '';
      const ansLetter = ['A', 'B', 'C', 'D'][q.correct_index ?? 0];
      return `
        <tr>
          <td><span class="badge badge-slate">${CFG.esc(q.class)}</span><div class="mono text-xs text-muted">${CFG.esc(q.id)}</div></td>
          <td><strong>${CFG.esc(q.subject)}</strong></td>
          <td>${CFG.esc(preview.slice(0, 95))}${preview.length > 95 ? '…' : ''}</td>
          <td>${langs.map((l) => `<span class="badge badge-blue" style="margin-right:3px;">${l}</span>`).join('')}</td>
          <td class="mono"><strong>${ansLetter}</strong></td>
          <td>
            <div class="flex gap-2">
              <button type="button" class="btn btn-sm btn-secondary" onclick="EduSync.ADMIN.openQuestionModal('${CFG.esc(q.id)}')">✏️ Edit</button>
              <button type="button" class="btn btn-sm btn-danger" onclick="EduSync.ADMIN.deleteQuestion('${CFG.esc(q.id)}')">🗑️</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  async function openQuestionModal(qId = null) {
    editingQuestionId = qId;
    const modal = document.getElementById('question-modal');
    document.getElementById('qModalTitle').textContent = qId ? '✏️ Edit Question' : '➕ Add New Question';

    let q = {
      class: '10th', subject: 'Science',
      question_en: '', options_en: ['', '', '', ''],
      question_pa: '', options_pa: ['', '', '', ''],
      question_hi: '', options_hi: ['', '', '', ''],
      correct_index: 0
    };
    if (qId) {
      const list = await EduSync.DB.getQuestions();
      const found = list.find((item) => item.id === qId);
      if (found) q = found;
    }

    document.getElementById('qmClass').value = q.class;
    document.getElementById('qmSubject').value = q.subject;
    document.getElementById('qmCorrect').value = String(q.correct_index ?? 0);

    document.getElementById('qmQEn').value = q.question_en || '';
    document.getElementById('qmQPa').value = q.question_pa || '';
    document.getElementById('qmQHi').value = q.question_hi || '';

    for (let i = 0; i < 4; i++) {
      document.getElementById(`qmOptEn${i}`).value = (q.options_en && q.options_en[i]) || '';
      document.getElementById(`qmOptPa${i}`).value = (q.options_pa && q.options_pa[i]) || '';
      document.getElementById(`qmOptHi${i}`).value = (q.options_hi && q.options_hi[i]) || '';
    }

    modal.classList.remove('hidden');
  }

  function closeQuestionModal() {
    document.getElementById('question-modal').classList.add('hidden');
    editingQuestionId = null;
  }

  async function saveQuestionForm(ev) {
    ev.preventDefault();
    const subject = document.getElementById('qmSubject').value;
    const qEn = document.getElementById('qmQEn').value.trim();
    const qPa = document.getElementById('qmQPa').value.trim();
    const qHi = document.getElementById('qmQHi').value.trim();
    const optEn = [0, 1, 2, 3].map((i) => document.getElementById(`qmOptEn${i}`).value.trim());
    const optPa = [0, 1, 2, 3].map((i) => document.getElementById(`qmOptPa${i}`).value.trim());
    const optHi = [0, 1, 2, 3].map((i) => document.getElementById(`qmOptHi${i}`).value.trim());

    if (!qEn && !qPa && !qHi) {
      EduSync.APP.toast('Please enter the question in at least one language.', 'warn');
      return;
    }

    const qObj = {
      id: editingQuestionId || CFG.uid('q_adm'),
      class: document.getElementById('qmClass').value,
      subject,
      question_en: qEn, options_en: optEn,
      question_pa: qPa, options_pa: optPa,
      question_hi: qHi, options_hi: optHi,
      correct_index: parseInt(document.getElementById('qmCorrect').value, 10) || 0
    };

    await EduSync.DB.saveQuestion(qObj);
    const newVer = await EduSync.DB.bumpQbVersion();
    closeQuestionModal();
    EduSync.APP.toast(editingQuestionId ? `Question updated (QB v${newVer.toFixed(1)})!` : `Question added (QB v${newVer.toFixed(1)})!`, 'success');
    await renderQuestions();
  }

  async function deleteQuestion(id) {
    if (!confirm('Delete this question from the Question Bank?')) return;
    await EduSync.DB.deleteQuestion(id);
    const newVer = await EduSync.DB.bumpQbVersion();
    EduSync.APP.toast(`Question deleted (QB v${newVer.toFixed(1)}).`, 'info');
    await renderQuestions();
  }

  async function handleBulkUploadFile(file) {
    if (!file) return;
    const statusEl = document.getElementById('bulkUploadStatus');
    try {
      const imported = await EduSync.IO.importQuestionsFile(file);
      if (!imported.length) {
        statusEl.innerHTML = '<div class="alert-box warn">No valid questions detected. Check column headers using the template.</div>';
        return;
      }
      await EduSync.DB.saveQuestionsBulk(imported);
      const newVer = await EduSync.DB.bumpQbVersion();
      statusEl.innerHTML = `<div class="alert-box success">✅ Successfully imported <strong>${imported.length}</strong> question(s) from <em>${CFG.esc(file.name)}</em>! Local version bumped to <strong>v${newVer.toFixed(1)}</strong> — click "Publish" to push to all devices.</div>`;
      EduSync.APP.toast(`Imported ${imported.length} questions (v${newVer.toFixed(1)})!`, 'success');
      await renderQuestions();
    } catch (e) {
      statusEl.innerHTML = `<div class="alert-box warn">⚠ Import failed: ${CFG.esc(e.message)}</div>`;
      EduSync.APP.toast(e.message, 'error');
    }
  }

  async function publishQuestionBankNow() {
    const res = await EduSync.SYNC.publishQuestionBank();
    EduSync.APP.toast(res.message, res.ok ? 'success' : 'info');
    await renderQuestions(false);
  }

  async function exportAllQuestionsJSON() {
    const qs = await EduSync.DB.getQuestions();
    EduSync.IO.downloadBlob(new Blob([JSON.stringify(qs, null, 2)], { type: 'application/json' }), `EduSync_QuestionBank_${CFG.todayISO()}.json`);
    EduSync.APP.toast(`Exported ${qs.length} questions as JSON.`, 'success');
  }

  // ---------- TAB 3: SCHOOLS & TEACHERS ----------
  async function renderSchoolsAndTeachers() {
    const [schools, teachers] = await Promise.all([
      EduSync.DB.getSchools(),
      EduSync.DB.getTeachers()
    ]);

    // Populate school selector in Teacher form
    const tSchoolSel = document.getElementById('tmSchool');
    if (tSchoolSel) {
      tSchoolSel.innerHTML = schools.map(
        (s) => `<option value="${CFG.esc(s.schoolCode)}">${CFG.esc(s.schoolName)} (${CFG.esc(s.schoolCode)})</option>`
      ).join('');
    }

    document.getElementById('adminSchoolsTbody').innerHTML = schools.length
      ? schools.map((s) => `
          <tr>
            <td class="mono"><strong>${CFG.esc(s.schoolCode)}</strong></td>
            <td>${CFG.esc(s.schoolName)}</td>
            <td>${CFG.esc(s.district || '—')}</td>
            <td>${CFG.esc(s.block || '—')}</td>
            <td>
              <div class="flex gap-2">
                <button type="button" class="btn btn-sm btn-secondary" onclick="EduSync.ADMIN.editSchool('${CFG.esc(s.schoolCode)}')">✏️</button>
                <button type="button" class="btn btn-sm btn-danger" onclick="EduSync.ADMIN.deleteSchool('${CFG.esc(s.schoolCode)}')">🗑️</button>
              </div>
            </td>
          </tr>
        `).join('')
      : '<tr><td colspan="5" class="empty-state">No schools added yet.</td></tr>';

    document.getElementById('adminTeachersTbody').innerHTML = teachers.length
      ? teachers.map((t) => {
          const sc = schools.find((s) => s.schoolCode === t.schoolCode);
          const pwdBadge = t.passwordHash
            ? '<span class="badge badge-emerald">🔒 Hashed</span>'
            : `<span class="mono text-xs">${CFG.esc(t.password || '—')}</span>`;
          return `
            <tr>
              <td class="mono"><strong>${CFG.esc(t.userId)}</strong>${t.isSchoolAdmin ? ' <span class="badge badge-purple">Admin</span>' : ''}</td>
              <td>${CFG.esc(t.name)}<div class="text-xs text-muted">${CFG.esc(t.designation || '')}</div></td>
              <td>${CFG.esc(sc ? sc.schoolName : t.schoolCode)}<div class="text-xs mono text-muted">${CFG.esc(t.schoolCode)}</div></td>
              <td>${pwdBadge}</td>
              <td>
                <div class="flex gap-2">
                  <button type="button" class="btn btn-sm btn-secondary" onclick="EduSync.ADMIN.editTeacher('${CFG.esc(t.id)}')">✏️</button>
                  <button type="button" class="btn btn-sm btn-danger" onclick="EduSync.ADMIN.deleteTeacher('${CFG.esc(t.id)}')">🗑️</button>
                </div>
              </td>
            </tr>
          `;
        }).join('')
      : '<tr><td colspan="5" class="empty-state">No teacher accounts added yet.</td></tr>';
  }

  async function saveSchoolForm(ev) {
    ev.preventDefault();
    const code = document.getElementById('smCode').value.trim().toUpperCase();
    const name = document.getElementById('smName').value.trim();
    const district = document.getElementById('smDistrict').value.trim();
    const block = document.getElementById('smBlock').value.trim();
    if (!code || !name) {
      EduSync.APP.toast('School Code and School Name are required.', 'warn');
      return;
    }
    await EduSync.DB.saveSchool({ schoolCode: code, schoolName: name, district, block });
    editingSchoolCode = null;
    document.getElementById('schoolForm').reset();
    document.getElementById('smCode').readOnly = false;
    await EduSync.QUIZ.populateSchools();
    await renderSchoolsAndTeachers();
    EduSync.APP.toast(`School "${name}" saved!`, 'success');
  }

  async function editSchool(code) {
    const schools = await EduSync.DB.getSchools();
    const s = schools.find((x) => x.schoolCode === code);
    if (!s) return;
    editingSchoolCode = code;
    document.getElementById('smCode').value = s.schoolCode;
    document.getElementById('smCode').readOnly = true;
    document.getElementById('smName').value = s.schoolName;
    document.getElementById('smDistrict').value = s.district || '';
    document.getElementById('smBlock').value = s.block || '';
  }

  async function deleteSchool(code) {
    if (!confirm(`Delete school "${code}"? (Existing student records remain preserved.)`)) return;
    await EduSync.DB.deleteSchool(code);
    await EduSync.QUIZ.populateSchools();
    await renderSchoolsAndTeachers();
    EduSync.APP.toast('School removed.', 'info');
  }

  async function saveTeacherForm(ev) {
    ev.preventDefault();
    const userId = document.getElementById('tmUserId').value.trim();
    const password = document.getElementById('tmPassword').value;
    const name = document.getElementById('tmName').value.trim();
    const designation = document.getElementById('tmDesignation').value.trim() || 'Teacher';
    const schoolCode = document.getElementById('tmSchool').value;

    if (!userId || !password || !name || !schoolCode) {
      EduSync.APP.toast('All teacher fields are required.', 'warn');
      return;
    }

    // Store salted SHA-256 hash instead of plain text password
    const { salt, hash } = EduSync.AUTH.hashPassword(password);
    const teacher = {
      id: editingTeacherId || CFG.uid('tch'),
      userId,
      passwordHash: hash,
      passwordSalt: salt,
      name,
      designation,
      schoolCode,
      role: 'teacher'
    };
    await EduSync.DB.saveTeacher(teacher);
    editingTeacherId = null;
    document.getElementById('teacherForm').reset();
    await renderSchoolsAndTeachers();
    EduSync.APP.toast(`Teacher "${name}" (${userId}) saved!`, 'success');
  }

  async function editTeacher(id) {
    const teachers = await EduSync.DB.getTeachers();
    const t = teachers.find((x) => x.id === id);
    if (!t) return;
    editingTeacherId = id;
    document.getElementById('tmUserId').value = t.userId;
    document.getElementById('tmPassword').value = t.password || '';
    document.getElementById('tmName').value = t.name;
    document.getElementById('tmDesignation').value = t.designation || '';
    document.getElementById('tmSchool').value = t.schoolCode;
  }

  async function deleteTeacher(id) {
    if (!confirm('Delete this teacher login account?')) return;
    await EduSync.DB.deleteTeacher(id);
    await renderSchoolsAndTeachers();
    EduSync.APP.toast('Teacher account removed.', 'info');
  }

  // ---------- TAB 4: ALL STUDENT RECORDS ----------
  async function renderAllRecords() {
    const [schools, records] = await Promise.all([
      EduSync.DB.getSchools(),
      EduSync.DB.getRecords()
    ]);
    allRecordsCache = records;

    const scSel = document.getElementById('arFilterSchool');
    if (scSel) {
      const prev = scSel.value;
      scSel.innerHTML = `<option value="ALL">All Schools (${schools.length})</option>` +
        schools.map((s) => `<option value="${CFG.esc(s.schoolCode)}">${CFG.esc(s.schoolName)}</option>`).join('');
      if (prev && (prev === 'ALL' || schools.some((s) => s.schoolCode === prev))) scSel.value = prev;
    }
    filterAllRecords();
  }

  function filterAllRecords() {
    const fSchool = document.getElementById('arFilterSchool')?.value || 'ALL';
    const fClass = document.getElementById('arFilterClass')?.value || 'ALL';
    const fSearch = (document.getElementById('arFilterSearch')?.value || '').trim().toLowerCase();

    const filtered = allRecordsCache.filter((r) => {
      if (fSchool !== 'ALL' && r.schoolCode !== fSchool) return false;
      if (fClass !== 'ALL' && r.class !== fClass) return false;
      if (fSearch && !`${r.name} ${r.schoolCode} ${r.schoolName} ${r.roll}`.toLowerCase().includes(fSearch)) return false;
      return true;
    });

    const tbody = document.getElementById('arTbody');
    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No records match filters.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map((r) => `
      <tr>
        <td><strong>${CFG.esc(r.name)}</strong> ${r.cwsn ? '<span class="badge badge-purple">CWSN</span>' : ''}</td>
        <td>${CFG.esc(r.schoolName)}<div class="text-xs mono text-muted">${CFG.esc(r.schoolCode)}</div></td>
        <td>${CFG.esc(r.class)}-${CFG.esc(r.section || 'A')} (Roll ${CFG.esc(r.roll)})</td>
        <td class="mono"><strong>${r.total}/${r.maxMarks || 35}</strong> (${r.percentage}%)</td>
        <td><span class="badge badge-blue">${CFG.esc(r.grade)}</span></td>
        <td class="text-xs">${CFG.esc(r.date || '')}</td>
        <td><button type="button" class="btn btn-sm btn-primary" onclick="EduSync.ADMIN.viewReport('${CFG.esc(r.id)}')">📄 Report</button></td>
      </tr>
    `).join('');
  }

  function viewReport(id) {
    const rec = allRecordsCache.find((r) => r.id === id);
    if (rec) EduSync.QUIZ.showReportCard(rec, 'admin-view');
  }

  function exportAllRecordsXLSX() {
    if (!allRecordsCache.length) return EduSync.APP.toast('No records to export.', 'warn');
    EduSync.IO.exportXLSX(`EduSync_AllSchools_${CFG.todayISO()}.xlsx`, 'All Records', EduSync.IO.buildRecordsRows(allRecordsCache));
    EduSync.APP.toast('Exported all school records to Excel!', 'success');
  }

  function exportAllRecordsCSV() {
    if (!allRecordsCache.length) return EduSync.APP.toast('No records to export.', 'warn');
    EduSync.IO.exportCSV(`EduSync_AllSchools_${CFG.todayISO()}.csv`, EduSync.IO.buildRecordsRows(allRecordsCache));
    EduSync.APP.toast('Exported all school records to CSV!', 'success');
  }

  // ---------- TAB 5: CLOUD SYNC & SETTINGS ----------
  async function renderSyncSettings() {
    const cfg = await EduSync.SYNC.getConfig();
    const [queue, qbVer] = await Promise.all([
      EduSync.DB.getSyncQueue(),
      EduSync.DB.getQbVersion()
    ]);
    document.getElementById('syncProvider').value = cfg.provider || 'none';
    document.getElementById('syncEndpointUrl').value = cfg.endpointUrl || '';
    const keyEl = document.getElementById('syncApiKey');
    if (keyEl) keyEl.value = cfg.apiKey || '';
    document.getElementById('syncAuto').checked = !!cfg.autoSync;
    toggleSyncKeyVisibility();
    document.getElementById('syncQueueStatus').textContent = `QB Version: v${qbVer.toFixed(1)} · ${queue.length} item(s) queued · Last Sync: ${cfg.lastSyncAt ? new Date(cfg.lastSyncAt).toLocaleString('en-IN') : 'Never'}`;
  }

  function toggleSyncKeyVisibility() {
    const prov = document.getElementById('syncProvider')?.value || 'none';
    const wrap = document.getElementById('syncApiKeyWrap');
    if (wrap) wrap.classList.toggle('hidden', prov !== 'supabase');
  }

  async function saveSyncSettings(ev) {
    ev.preventDefault();
    await EduSync.SYNC.saveConfig({
      provider: document.getElementById('syncProvider').value,
      endpointUrl: document.getElementById('syncEndpointUrl').value.trim(),
      apiKey: (document.getElementById('syncApiKey')?.value || '').trim(),
      autoSync: document.getElementById('syncAuto').checked
    });
    EduSync.APP.toast('Sync settings saved!', 'success');
    await renderSyncSettings();
  }

  async function testSync() {
    const res = await EduSync.SYNC.testConnection();
    EduSync.APP.toast(res.message, res.ok ? 'success' : 'warn');
  }

  async function pushQueueNow() {
    const res = await EduSync.SYNC.flushQueue();
    if (res.skipped) EduSync.APP.toast(`Skipped sync (${res.remaining} pending). Configure URL and go online.`, 'warn');
    else EduSync.APP.toast(`Synced ${res.sent} item(s). Remaining: ${res.remaining}.`, 'success');
    await renderSyncSettings();
  }

  async function pullQuestionsNow() {
    try {
      const res = await EduSync.SYNC.pullQuestions(true);
      const count = typeof res === 'object' ? res.count : res;
      const ver = typeof res === 'object' && res.version !== null ? ` (v${res.version.toFixed(1)})` : '';
      EduSync.APP.toast(`Pulled & updated ${count} questions from cloud${ver}!`, 'success');
    } catch (e) {
      EduSync.APP.toast(e.message, 'error');
    }
  }

  async function resetDemoDatabase() {
    if (!confirm('Reset ALL data (Questions, Schools, Teachers, Student Records) back to the fresh seed dataset?')) return;
    await EduSync.DB.seedDefaults(true);
    await EduSync.QUIZ.populateSchools();
    EduSync.APP.toast('Database reset to clean demo seed dataset!', 'success');
    await renderCurrentTab();
  }

  function logout() {
    EduSync.AUTH.confirmAndLogout();
  }

  return {
    open,
    switchTab,
    renderCurrentTab,
    renderQuestions,
    setQuestionPage,
    openQuestionModal,
    closeQuestionModal,
    saveQuestionForm,
    deleteQuestion,
    handleBulkUploadFile,
    publishQuestionBankNow,
    exportAllQuestionsJSON,
    saveSchoolForm,
    editSchool,
    deleteSchool,
    saveTeacherForm,
    editTeacher,
    deleteTeacher,
    filterAllRecords,
    viewReport,
    exportAllRecordsXLSX,
    exportAllRecordsCSV,
    saveSyncSettings,
    toggleSyncKeyVisibility,
    testSync,
    pushQueueNow,
    pullQuestionsNow,
    resetDemoDatabase,
    logout
  };
})();
