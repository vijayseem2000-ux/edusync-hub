/**
 * EduSync Hub — School-Level Teacher Dashboard
 * Strictly scoped to the logged-in teacher's assigned schoolCode.
 * Filters: Class, Section, Date, Subject (flags students scoring <=2/5 or sorts), Search, CWSN.
 * Exports: Excel (.xlsx), CSV (.csv), Class Summary PDF (@media print), Individual Report Card PDF.
 */
window.EduSync = window.EduSync || {};

EduSync.TEACHER = (function () {
  const CFG = EduSync.CONFIG;
  let schoolRecords = [];
  let filteredRecords = [];

  async function open() {
    const user = EduSync.AUTH.getUser();
    if (!user || user.role !== 'teacher') return;

    document.getElementById('teacherSchoolHeading').textContent = `🏫 ${user.schoolName}`;
    document.getElementById('teacherMetaLine').textContent = `${user.name} (${user.designation}) · User ID: ${user.userId} · School Code: ${user.schoolCode}`;

    await render();
  }

  async function render() {
    const user = EduSync.AUTH.getUser();
    if (!user || user.role !== 'teacher') return;

    const all = await EduSync.DB.getRecords();
    // STRICT SCHOOL ISOLATION: Teacher only ever sees their own school's records
    schoolRecords = all.filter((r) => r.schoolCode === user.schoolCode);
    await renderQuestionBankSummary();
    applyFilters();
  }

  // Render Question Bank Manager count badges (reflecting all 175 bundled CSV MCQs + full pool)
  async function renderQuestionBankSummary() {
    const sumEl = document.getElementById('tQbSummaryLine');
    const clsEl = document.getElementById('tQbClassBadges');
    const subjEl = document.getElementById('tQbSubjectBadges');
    if (!sumEl || !clsEl || !subjEl) return;

    const stats = await EduSync.DB.getQuestionPoolStats();
    sumEl.innerHTML = `Bundled CSV Bank (Classes 6–10): <strong>${stats.csvTotal} MCQs</strong> (35/class) · Total Loaded in Offline Pool: <strong>${stats.total} MCQs</strong>`;

    clsEl.innerHTML = `<span class="text-xs font-bold" style="align-self:center;margin-right:2px;">By Class:</span>` +
      CFG.CLASSES.map((c) => {
        const csvC = stats.csvByClass[c] || 0;
        const totC = stats.byClass[c] || 0;
        const label = csvC > 0 ? `${c}: ${totC} (${csvC} CSV)` : `${c}: ${totC}`;
        return `<span class="badge ${totC >= 35 ? 'badge-emerald' : 'badge-amber'}">${CFG.esc(label)}</span>`;
      }).join('');

    subjEl.innerHTML = `<span class="text-xs font-bold" style="align-self:center;margin-right:2px;">By Subject:</span>` +
      CFG.SUBJECTS.map((s) => {
        const csvS = stats.csvBySubject[s.key] || 0;
        const totS = stats.bySubject[s.key] || 0;
        const label = csvS > 0 ? `${s.icon} ${s.short}: ${totS} (${csvS} CSV)` : `${s.icon} ${s.short}: ${totS}`;
        return `<span class="badge badge-blue">${CFG.esc(label)}</span>`;
      }).join('');
  }

  async function handleQuestionUpload(inputEl) {
    const file = inputEl && inputEl.files ? inputEl.files[0] : null;
    if (!file) return;
    const statusEl = document.getElementById('tQbUploadStatus');
    try {
      const imported = await EduSync.IO.importQuestionsFile(file);
      if (!imported.length) {
        if (statusEl) statusEl.innerHTML = '<div class="alert-box warn" style="padding:8px 12px;margin:0;font-size:0.78rem;">No valid questions found. Check UTF-8 CSV headers using the template.</div>';
        return;
      }
      await EduSync.DB.saveQuestionsBulk(imported);
      if (statusEl) statusEl.innerHTML = `<div class="alert-box success" style="padding:8px 12px;margin:0;font-size:0.78rem;">✅ Loaded <strong>${imported.length}</strong> question(s) from <em>${CFG.esc(file.name)}</em> into the offline Question Bank!</div>`;
      EduSync.APP.toast(`Uploaded ${imported.length} questions!`, 'success');
      await renderQuestionBankSummary();
    } catch (e) {
      if (statusEl) statusEl.innerHTML = `<div class="alert-box warn" style="padding:8px 12px;margin:0;font-size:0.78rem;">⚠ Upload failed: ${CFG.esc(e.message)}</div>`;
      EduSync.APP.toast(e.message, 'error');
    } finally {
      if (inputEl) inputEl.value = '';
    }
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
    handleQuestionUpload,
    viewReport,
    deleteRecord,
    exportXLSX,
    exportCSV,
    printClassSummary,
    logout
  };
})();
