/**
 * EduSync Hub — Student Registration, Live Quiz Engine & Official Report Card
 *  - Strict Medium of Instruction Logic:
 *      English -> English only
 *      Punjabi -> Punjabi (Gurmukhi) only
 *      Hindi   -> Hindi (Devanagari) only
 *      Math, Science, Social Science, Computer Science -> Selected Medium (EN/PA/HI)
 *  - Fisher-Yates shuffle picks 5 random questions per subject (35 total) for selected Class (6th–12th)
 *  - Timer: 30:00 (General) / 45:00 (CWSN), auto-submits at 00:00
 *  - Report Card with Remediation Alert (<=2/5), Item Review & @media print PDF
 */
window.EduSync = window.EduSync || {};

EduSync.QUIZ = (function () {
  const CFG = EduSync.CONFIG;

  let activeQuiz = [];        // Array of 35 enriched question objects
  let answers = {};           // index -> chosen option index (0..3)
  let studentMeta = null;     // current attempt metadata
  let timerId = null;
  let timeLeftSec = CFG.STANDARD_TIME_SEC;
  let totalTimeSec = CFG.STANDARD_TIME_SEC;
  let activeFilter = 'ALL';
  let currentQuestionIdx = 0;
  let lastReportRecord = null;
  let reviewFilter = 'ALL';

  // ---------- Populate School Dropdown (Locked to Signed-In School for School Users!) ----------
  async function populateSchools() {
    const schools = await EduSync.DB.getSchools();
    const user = EduSync.AUTH.getUser();
    const activeCode = await EduSync.AUTH.getActiveSchoolCode();
    const selectEl = document.getElementById('regSchoolSelect');
    const lockNote = document.getElementById('regSchoolLockNote');

    const nameEl = document.getElementById('regName');
    const classEl = document.getElementById('regClass');
    const secEl = document.getElementById('regSection');
    const rollEl = document.getElementById('regRoll');
    const cwsnEl = document.getElementById('regCwsn');
    const stBanner = document.getElementById('regStudentBanner');

    if (selectEl) {
      selectEl.innerHTML = schools.map(
        (s) => `<option value="${CFG.esc(s.schoolCode)}">${CFG.esc(s.schoolName)} (${CFG.esc(s.schoolCode)})</option>`
      ).join('');

      if (user && (user.role === 'teacher' || user.role === 'student') && user.schoolCode) {
        if (schools.some((s) => s.schoolCode === user.schoolCode)) {
          selectEl.value = user.schoolCode;
        }
        selectEl.disabled = true;
        if (lockNote) {
          lockNote.textContent = `🔒 Locked to ${user.schoolName} (${user.schoolCode})`;
          lockNote.classList.remove('hidden');
        }
      } else {
        selectEl.disabled = false;
        if (lockNote) lockNote.classList.add('hidden');
        if (activeCode && schools.some((s) => s.schoolCode === activeCode)) {
          selectEl.value = activeCode;
        }
      }
    }

    // Pre-fill & lock student identity fields when logged in with ST_ID
    if (user && user.role === 'student') {
      if (nameEl) { nameEl.value = user.name || ''; nameEl.readOnly = true; }
      if (classEl) { classEl.value = user.class || '10th'; classEl.disabled = true; }
      if (secEl) { secEl.value = user.section || 'A'; secEl.disabled = true; }
      if (rollEl) { rollEl.value = user.roll || ''; rollEl.readOnly = true; }
      if (cwsnEl) {
        cwsnEl.checked = !!user.cwsn;
        cwsnEl.disabled = !!user.cwsn; // Keep School Admin-flagged CWSN active
      }
      if (stBanner) {
        const cwsnTag = user.cwsn ? ' · <span class="badge badge-purple">CWSN +15 min</span>' : '';
        const reTag = user.reattemptAllowed ? ' · <span class="badge badge-amber">Re-attempt Unlocked</span>' : '';
        stBanner.innerHTML = `🎓 Logged in as <strong>${CFG.esc(user.name)}</strong> · ST_ID: <span class="mono"><strong>${CFG.esc(user.stId)}</strong></span> · ${CFG.esc(user.classId || '')}${cwsnTag}${reTag}`;
        stBanner.classList.remove('hidden');
      }
    } else {
      if (nameEl) nameEl.readOnly = false;
      if (classEl) classEl.disabled = false;
      if (secEl) secEl.disabled = false;
      if (rollEl) rollEl.readOnly = false;
      if (cwsnEl) cwsnEl.disabled = false;
      if (stBanner) stBanner.classList.add('hidden');
    }
  }

  function syncSchoolSearchToSelect() {
    const searchInput = document.getElementById('regSchoolSearch');
    const selectEl = document.getElementById('regSchoolSelect');
    if (!searchInput || !selectEl) return;
    const val = searchInput.value.trim().toLowerCase();
    if (!val) return;
    const match = Array.from(selectEl.options).find(
      (o) => o.value.toLowerCase() === val || o.text.toLowerCase().includes(val)
    );
    if (match) selectEl.value = match.value;
  }

  function syncSchoolSelectToSearch() {
    const searchInput = document.getElementById('regSchoolSearch');
    const selectEl = document.getElementById('regSchoolSelect');
    if (searchInput && selectEl) searchInput.value = selectEl.value;
  }

  // ---------- Medium Radio Card Visual Selection (No Default Selection — Required!) ----------
  function updateStartButtonState() {
    const startBtn = document.getElementById('startQuizBtn');
    const chosen = getSelectedMedium();
    if (startBtn) {
      startBtn.classList.toggle('btn-start-locked', !chosen);
      startBtn.setAttribute('aria-disabled', String(!chosen));
    }
  }

  function clearMediumValidation() {
    document.getElementById('medCardsGrid')?.classList.remove('med-invalid');
    document.getElementById('medErrorMsg')?.classList.add('hidden');
  }

  function triggerMediumValidationError() {
    const grid = document.getElementById('medCardsGrid');
    const err = document.getElementById('medErrorMsg');
    if (err) err.classList.remove('hidden');
    if (grid) {
      grid.classList.remove('med-invalid');
      // Force reflow so shake replays reliably on repeated clicks
      void grid.offsetWidth;
      grid.classList.add('med-invalid');
      grid.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function resetMediumSelection() {
    document.querySelectorAll('input[name="regMedium"]').forEach((r) => { r.checked = false; });
    document.querySelectorAll('.med-opt-card').forEach((c) => c.classList.remove('selected'));
    clearMediumValidation();
    updateStartButtonState();
  }

  function bindMediumCards() {
    document.querySelectorAll('.med-opt-card input[type="radio"]').forEach((radio) => {
      radio.addEventListener('change', () => {
        document.querySelectorAll('.med-opt-card').forEach((c) => c.classList.remove('selected'));
        radio.closest('.med-opt-card')?.classList.add('selected');
        clearMediumValidation();
        updateStartButtonState();
        renderStudyHub(radio.value);
      });
    });
    updateStartButtonState();
  }

  function getSelectedMedium() {
    const checked = document.querySelector('input[name="regMedium"]:checked');
    return checked ? checked.value : null;
  }

  // ---------- Offline Study Hub (All 7 Subjects in Chosen Medium) ----------
  function renderStudyHub(mediumCode) {
    const med = mediumCode || getSelectedMedium();
    const sel = document.getElementById('studyMedSwitch');
    if (sel && sel.value !== med) sel.value = med;
    const grid = document.getElementById('studyHubGrid');
    if (!grid) return;

    grid.innerHTML = (EduSync.STUDY_NOTES || []).map((note) => {
      const effectiveLang = note.fixedLang || med;
      const title = note.title[effectiveLang] || note.title.en || note.subject;
      const bullets = note.bullets[effectiveLang] || note.bullets.en || [];
      const speechLang = CFG.getSpeechLang(effectiveLang);
      const readText = `${title}. ${bullets.join('. ')}`;

      return `
        <article class="study-card">
          <div class="study-card-head">
            <div>
              <strong>${CFG.getSubjectIcon(note.subject)} ${CFG.esc(title)}</strong>
              <div><span class="badge badge-blue">${CFG.esc(CFG.getLangLabel(effectiveLang))}</span></div>
            </div>
            <button type="button" class="speak-btn" data-study-speak="${CFG.esc(readText)}" data-study-lang="${speechLang}">
              🔊 Listen
            </button>
          </div>
          <ul>${bullets.map((b) => `<li>${CFG.esc(b)}</li>`).join('')}</ul>
        </article>
      `;
    }).join('');

    grid.querySelectorAll('[data-study-speak]').forEach((btn) => {
      btn.addEventListener('click', () => {
        EduSync.A11Y.speak(btn.dataset.studySpeak, btn.dataset.studyLang, btn);
      });
    });
  }

  // ---------- Pick Up to 5 Random Unique Questions Per Subject (Class-Scoped, Seeded Fisher-Yates) ----------
  async function buildQuizSet(selectedClass, medium, attemptSeed, shuffleAcrossQuiz) {
    const rng = CFG.createSeededRng(attemptSeed);
    const seenIds = new Set();
    let selected = [];
    const perSubj = CFG.QUESTIONS_PER_SUBJECT;
    const shortSubjects = [];

    for (const subj of CFG.SUBJECTS) {
      // Fast indexed lookup strictly filtered by selected Class + Subject
      const rawPool = await EduSync.DB.getQuestionsByClassSubject(selectedClass, subj.key);

      // Deduplicate by unique question ID so no duplicates can ever appear in an attempt
      const uniquePool = [];
      const localSeen = new Set();
      rawPool.forEach((q) => {
        if (!q || !q.id) return;
        if (seenIds.has(q.id) || localSeen.has(q.id)) return;
        localSeen.add(q.id);
        uniquePool.push(q);
      });

      // Seeded Fisher-Yates shuffle within this subject pool
      const shuffledPool = CFG.shuffle(uniquePool, rng);

      // Pick up to 5 (if fewer than 5 exist, use ALL available without crashing)
      const picked = shuffledPool.slice(0, perSubj);
      if (picked.length < perSubj) {
        shortSubjects.push(`${subj.short} (${picked.length}/${perSubj})`);
      }

      picked.forEach((q) => {
        seenIds.add(q.id);
        const loc = CFG.getLocalizedQuestion(q, medium);
        // Shuffle the 4 options (A/B/C/D) using the attempt PRNG & track new correct_index
        const mapped = CFG.shuffleOptionsWithMapping(loc.options, q.correct_index, rng);
        selected.push({
          ...q,
          displayLang: loc.lang,
          speechLang: loc.speechLang,
          langLabel: loc.langLabel,
          displayText: loc.text,
          displayOptions: mapped.options,
          option_order: mapped.optionOrder,
          original_correct_index: mapped.originalCorrectIndex,
          correct_index: mapped.correctIndex,
          usedFallback: loc.usedFallback
        });
      });
    }

    // Optional: Only shuffle across subjects if explicitly requested (kept false for fixed subject order)
    if (shuffleAcrossQuiz) {
      selected = CFG.shuffle(selected, rng);
    }

    return {
      questions: selected,
      shortSubjects,
      selectedQuestionIds: selected.map((q) => q.id)
    };
  }

  // ---------- Start Quiz ----------
  async function startQuiz(isDemoAutoFill = false) {
    const name = document.getElementById('regName').value.trim();
    const cls = document.getElementById('regClass').value;
    const section = document.getElementById('regSection').value;
    const roll = document.getElementById('regRoll').value.trim() || 'N/A';
    const user = EduSync.AUTH.getUser();
    // Enforce signed-in school's code & student identity for ST_ID / school users
    const stId = (user && user.role === 'student') ? user.stId : null;
    const classId = (user && user.role === 'student' && user.classId)
      ? user.classId
      : CFG.makeClassId(cls, section);
    const schoolCode = (user && (user.role === 'teacher' || user.role === 'student') && user.schoolCode)
      ? user.schoolCode
      : document.getElementById('regSchoolSelect').value;
    const medium = getSelectedMedium();
    const cwsn = document.getElementById('regCwsn').checked;
    // Keep subjects in fixed order (English -> Punjabi -> Hindi -> Math -> Science -> SST -> CS);
    // shuffle ONLY the 5 selected questions and their 4 options (A-D) within each subject.
    const shuffleAcrossQuiz = false;

    if (!name) {
      EduSync.APP.toast('Please enter the student full name to start.', 'warn');
      document.getElementById('regName').focus();
      return;
    }

    // Block duplicate quiz starts for same cycle unless School Admin unlocked a re-attempt
    if (stId) {
      const existingSt = await EduSync.DB.getStudentById(stId);
      if (existingSt && existingSt.status === 'Completed' && !existingSt.reattemptAllowed) {
        EduSync.APP.toast('Already completed! Ask your School Admin to unlock a re-attempt.', 'error');
        return;
      }
    }

    // Strict validation: student MUST intentionally choose a Medium of Instruction
    if (!medium) {
      triggerMediumValidationError();
      EduSync.APP.toast('Please choose your Medium of Instruction first.', 'warn');
      return;
    }
    clearMediumValidation();

    // Immediately lock teacher dashboard & enter fullscreen inside user click gesture
    if (EduSync.AUTH && EduSync.AUTH.lockTeacherAccess) {
      EduSync.AUTH.lockTeacherAccess();
    }
    EduSync.LOCKDOWN?.enterFullscreen?.();

    const schools = await EduSync.DB.getSchools();
    const school = schools.find((s) => s.schoolCode === schoolCode);
    const schoolName = school ? school.schoolName : (schoolCode || 'PICTES School');

    // Generate unique per-attempt anti-cheating seed (Roll No. + Timestamp + crypto.getRandomValues)
    const attemptSeed = CFG.createAttemptSeed(roll, cls);

    const quizBuilt = await buildQuizSet(cls, medium, attemptSeed, shuffleAcrossQuiz);
    activeQuiz = quizBuilt.questions;
    if (!activeQuiz.length) {
      EduSync.APP.toast(`No questions found for Class ${cls}. Please ask Admin to add or upload questions.`, 'error');
      return;
    }

    studentMeta = {
      name, class: cls, section, roll, schoolCode, schoolName, medium, cwsn,
      stId, classId,
      attemptSeed,
      shuffleAcrossQuiz,
      selectedQuestionIds: quizBuilt.selectedQuestionIds
    };
    if (stId) {
      EduSync.SYNC?.pushStudentStatus?.(stId, 'In Progress', {
        startedAt: new Date().toISOString(),
        cwsn: !!cwsn,
        medium
      })?.catch?.(() => {});
    }
    answers = {};
    activeFilter = 'ALL';
    currentQuestionIdx = 0;

    if (quizBuilt.shortSubjects.length > 0) {
      EduSync.APP.toast(`Note: Fewer than 5 questions in ${quizBuilt.shortSubjects.join(', ')}. Using all available.`, 'warn');
    }

    if (cwsn) {
      EduSync.A11Y.applyCwsnDefaults();
    }

    totalTimeSec = CFG.STANDARD_TIME_SEC + (cwsn ? CFG.CWSN_EXTRA_SEC : 0);
    timeLeftSec = totalTimeSec;

    // Update Quiz Header Bar
    document.getElementById('quizStudentName').textContent = `${name} (Roll ${roll})`;
    document.getElementById('quizStudentSub').textContent = `${schoolName} · Class ${cls}-${section} · Medium: ${CFG.getLangLabel(medium)} · Seed: ${attemptSeed}`;
    const cwsnBadge = document.getElementById('quizCwsnBadge');
    if (cwsnBadge) cwsnBadge.classList.toggle('hidden', !cwsn);
    const seedBadge = document.getElementById('quizSeedBadge');
    if (seedBadge) seedBadge.textContent = `🔐 Unique Paper · ${activeQuiz.length} Qs · Options Shuffled`;

    EduSync.APP.showView('quiz-view');
    syncNavDrawerForViewport();
    renderSubjectPills();
    renderNavigator();
    renderQuestions();
    updateProgress();
    startTimer();

    // Activate Exam Lockdown & Mandatory Fullscreen (auto-submit on 3rd violation)
    if (EduSync.LOCKDOWN) {
      EduSync.LOCKDOWN.start(() => {
        EduSync.APP.toast('Assessment auto-submitted due to repeated tab switching (3/3).', 'error');
        submitQuiz(true, true);
      });
    }

    if (isDemoAutoFill) {
      activeQuiz.forEach((q, idx) => {
        // Select realistic ~80% correct pattern using the SHUFFLED correct_index
        answers[idx] = (idx % 6 === 2) ? ((q.correct_index + 1) % 4) : q.correct_index;
      });
      renderQuestions();
      updateProgress();
      renderSubjectPills();
      renderNavigator();
      EduSync.APP.toast(`Demo filled ${activeQuiz.length} randomized questions (Seed: ${attemptSeed.slice(-8)})!`, 'success');
    } else if (cwsn) {
      EduSync.A11Y.speak(`Assessment started in C W S N mode. You have 45 minutes for ${activeQuiz.length} questions.`, 'en-IN');
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function autoFillDemo() {
    document.getElementById('regName').value = 'Harmanpreet Singh (Demo)';
    document.getElementById('regClass').value = '10th';
    document.getElementById('regSection').value = 'A';
    document.getElementById('regRoll').value = '12';
    // Ensure a medium is selected for demo mode (keep student's choice if already picked)
    if (!getSelectedMedium()) {
      const enRadio = document.querySelector('input[name="regMedium"][value="en"]');
      if (enRadio) {
        enRadio.checked = true;
        enRadio.dispatchEvent(new Event('change'));
      }
    }
    await startQuiz(true);
  }

  // ---------- Render Subject Quick-Jump Pills (Fixed Order 1..7) ----------
  function renderSubjectPills() {
    const bar = document.getElementById('subjectFilterPills');
    if (!bar) return;
    const curQ = activeQuiz[currentQuestionIdx];

    bar.innerHTML = CFG.SUBJECTS.map((subj, sIdx) => {
      const idxs = activeQuiz.map((q, i) => (q.subject === subj.key ? i : -1)).filter((i) => i >= 0);
      if (!idxs.length) return '';
      const ansCount = idxs.filter((i) => answers[i] !== undefined).length;
      const isActive = curQ && curQ.subject === subj.key;
      return `<button type="button" class="pill ${isActive ? 'active' : ''}" onclick="EduSync.QUIZ.filterSubject('${subj.key}')">
        ${sIdx + 1}. ${subj.icon} ${subj.short} <span class="pill-count">(${ansCount}/${idxs.length})</span>
      </button>`;
    }).join('');
  }

  function renderNavigator() {
    const grid = document.getElementById('qNavGrid');
    if (!grid) return;

    // Group 1..35 cleanly in 7 subject rows (5 buttons per row) matching fixed subject order
    const rowsHtml = CFG.SUBJECTS.map((subj) => {
      const idxs = activeQuiz.map((q, i) => (q.subject === subj.key ? i : -1)).filter((i) => i >= 0);
      if (!idxs.length) return '';
      const shortLbl = subj.key === 'Social Science' ? 'SST' : (subj.key === 'Computer Science' ? 'Comp.' : subj.short);
      const btns = idxs.map((i) => {
        const isAns = answers[i] !== undefined;
        const isCur = i === currentQuestionIdx;
        return `<button type="button" class="qnav-btn ${isAns ? 'answered' : ''} ${isCur ? 'current' : ''}"
          title="Q${i + 1} · ${CFG.esc(subj.key)} (${isCur ? 'Current' : (isAns ? 'Answered' : 'Unanswered')})"
          aria-current="${isCur ? 'step' : 'false'}"
          onclick="EduSync.QUIZ.jumpToQuestion(${i})">${i + 1}</button>`;
      }).join('');
      return `
        <div class="qnav-subj-row">
          <span class="qnav-subj-lbl" title="${CFG.esc(subj.key)}">${subj.icon} ${CFG.esc(shortLbl)}</span>
          <div class="qnav-row-btns">${btns}</div>
        </div>
      `;
    }).join('');

    grid.innerHTML = rowsHtml;

    const pill = document.getElementById('qNavSummaryPill');
    const mini = document.getElementById('qnavToggleCount');
    const answered = Object.keys(answers).length;
    const total = activeQuiz.length || CFG.TOTAL_QUESTIONS;
    if (pill) {
      pill.textContent = `${answered} / ${total} Answered`;
      pill.classList.toggle('complete', total > 0 && answered === total);
    }
    if (mini) {
      mini.textContent = `${answered}/${total}`;
    }
  }

  // Mobile collapsible Jump-to-Question accordion toggle
  function toggleNavDrawer(forceOpen) {
    const sidebar = document.getElementById('qnavSidebar');
    const btn = document.getElementById('qnavToggleBtn');
    if (!sidebar || !btn) return;
    const isCollapsed = sidebar.classList.contains('is-collapsed');
    const shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : isCollapsed;
    sidebar.classList.toggle('is-collapsed', !shouldOpen);
    btn.setAttribute('aria-expanded', String(shouldOpen));
  }

  function syncNavDrawerForViewport() {
    if (window.innerWidth < 600) {
      toggleNavDrawer(false);
    } else {
      toggleNavDrawer(true);
    }
  }

  function updateSingleQuestionChrome() {
    const total = activeQuiz.length || CFG.TOTAL_QUESTIONS;
    const q = activeQuiz[currentQuestionIdx];
    if (!q) return;

    const subjPos = CFG.SUBJECTS.findIndex((s) => s.key === q.subject);
    const subjBadge = document.getElementById('quizSubjectProgressBadge');
    if (subjBadge) {
      const num = subjPos >= 0 ? subjPos + 1 : 1;
      subjBadge.textContent = `${CFG.getSubjectIcon(q.subject)} Subject ${num} of ${CFG.SUBJECTS.length}: ${q.subject}`;
    }

    const qProg = document.getElementById('quizQuestionProgressText');
    if (qProg) qProg.textContent = `Question ${currentQuestionIdx + 1} of ${total}`;

    const counter = document.getElementById('quizNavCounter');
    if (counter) counter.textContent = `Q ${currentQuestionIdx + 1} / ${total}`;

    const prevBtn = document.getElementById('qPrevBtn');
    if (prevBtn) prevBtn.disabled = currentQuestionIdx <= 0;

    const nextBtn = document.getElementById('qNextBtn');
    if (nextBtn) {
      const isLast = currentQuestionIdx >= total - 1;
      nextBtn.textContent = isLast ? '✅ Submit Quiz' : 'Next →';
      nextBtn.className = isLast ? 'btn btn-emerald' : 'btn btn-primary';
    }
  }

  function jumpToQuestion(idx) {
    if (idx < 0 || idx >= activeQuiz.length) return;
    if (idx !== currentQuestionIdx) {
      EduSync.A11Y.stopSpeaking();
    }
    currentQuestionIdx = idx;
    renderQuestions();
    renderSubjectPills();
    renderNavigator();
    updateSingleQuestionChrome();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function prevQuestion() {
    if (currentQuestionIdx > 0) {
      jumpToQuestion(currentQuestionIdx - 1);
    }
  }

  function nextQuestion() {
    if (currentQuestionIdx >= activeQuiz.length - 1) {
      submitQuiz(false);
    } else {
      jumpToQuestion(currentQuestionIdx + 1);
    }
  }

  // Build localized speech string aligned to the exact SHUFFLED option order (A/B/C/D)
  function buildSpeechStringForLang(q, langCode) {
    const qText = q[`question_${langCode}`];
    const rawOpts = q[`options_${langCode}`];
    const order = Array.isArray(q.option_order) && q.option_order.length === 4 ? q.option_order : [0, 1, 2, 3];

    // Prefer exact stored text for requested language, or fall back to displayed text only if single-lang
    let text = '';
    let opts = [];
    if (qText && Array.isArray(rawOpts) && rawOpts.length >= 4 && rawOpts.every((o) => String(o || '').trim() !== '')) {
      text = qText;
      opts = order.map((origIdx) => rawOpts[origIdx] ?? '');
    } else if (langCode === q.displayLang) {
      text = q.displayText;
      opts = q.displayOptions;
    } else {
      return '';
    }

    const optLabels = langCode === 'pa'
      ? ['ਵਿਕਲਪ ਏ', 'ਵਿਕਲਪ ਬੀ', 'ਵਿਕਲਪ ਸੀ', 'ਵਿਕਲਪ ਡੀ']
      : langCode === 'hi'
        ? ['विकल्प ए', 'विकल्प बी', 'विकल्प सी', 'विकल्प डी']
        : ['Option A', 'Option B', 'Option C', 'Option D'];

    // Use ` ||| ` chunk separators so Read Aloud pauses naturally between question & each option
    return `${text} ||| ${optLabels[0]}: ${opts[0]} ||| ${optLabels[1]}: ${opts[1]} ||| ${optLabels[2]}: ${opts[2]} ||| ${optLabels[3]}: ${opts[3]}`;
  }

  function renderQuestions() {
    const container = document.getElementById('questionsList');
    if (!container) return;
    const letters = ['A', 'B', 'C', 'D'];
    const idx = currentQuestionIdx;
    const q = activeQuiz[idx];
    if (!q) {
      container.innerHTML = '';
      return;
    }

    const isAns = answers[idx] !== undefined;
    const optsHtml = q.displayOptions.map((opt, optIdx) => {
      const checked = answers[idx] === optIdx;
      return `
        <label class="option-card ${checked ? 'selected' : ''}">
          <input type="radio" name="quiz_q_${idx}" value="${optIdx}" ${checked ? 'checked' : ''}
            onchange="EduSync.QUIZ.selectAnswer(${idx}, ${optIdx})">
          <span class="opt-letter">${letters[optIdx]}</span>
          <span>${CFG.esc(opt)}</span>
        </label>
      `;
    }).join('');

    container.innerHTML = `
      <article id="qcard_${idx}" class="question-card quiz-single-card ${isAns ? 'answered' : ''}" data-subject="${CFG.esc(q.subject)}" lang="${q.displayLang}">
        <div class="q-header">
          <div class="q-tags">
            <span class="badge badge-blue">${CFG.getSubjectIcon(q.subject)} ${CFG.esc(q.subject)}</span>
            <span class="badge badge-slate">${CFG.esc(q.langLabel)}</span>
            <span class="badge ${isAns ? 'badge-emerald' : 'badge-amber'} q-status-badge">${isAns ? '✓ Answered' : 'Unanswered'}</span>
          </div>
          <div class="q-actions">
            <button type="button" class="speak-btn" onclick="EduSync.QUIZ.readQuestion(${idx}, this)" title="Read Question & Options Aloud">
              🔊 Read Aloud
            </button>
            <span class="q-num">Q${idx + 1}/${activeQuiz.length}</span>
          </div>
        </div>
        <p class="question-text" style="font-size:1.12rem;margin-bottom:16px;">${CFG.esc(q.displayText)}</p>
        <div class="options-grid">${optsHtml}</div>
      </article>
    `;
    updateSingleQuestionChrome();
  }

  function readQuestion(idx, btnEl) {
    const q = activeQuiz[idx];
    if (!q) return;

    const spoken = buildSpeechStringForLang(q, q.displayLang);
    if (!spoken) return;

    // Try pre-generated Indic Parler-TTS file first: ./audio/{question.id}_{lang}.wav
    const lang = q.displayLang || 'en';
    const audioSrc = q.id ? `./audio/${encodeURIComponent(q.id)}_${lang}.wav` : null;

    const cardEl = document.getElementById(`qcard_${idx}`);
    EduSync.A11Y.speak(spoken, q.speechLang, btnEl || null, cardEl || null, audioSrc);
  }

  function selectAnswer(qIdx, optIdx) {
    answers[qIdx] = optIdx;
    const card = document.getElementById(`qcard_${qIdx}`);
    if (card) {
      card.classList.add('answered');
      card.querySelectorAll('.option-card').forEach((lbl, i) => {
        lbl.classList.toggle('selected', i === optIdx);
      });
      const status = card.querySelector('.q-status-badge');
      if (status) {
        status.textContent = '✓ Answered';
        status.className = 'badge badge-emerald q-status-badge';
      }
    }
    if (EduSync.A11Y.isAutoRead()) {
      const q = activeQuiz[qIdx];
      if (q) {
        const lang = q.displayLang || 'en';
        const msg = lang === 'pa'
          ? `ਚੁਣਿਆ ਗਿਆ ਵਿਕਲਪ ${['ਏ', 'ਬੀ', 'ਸੀ', 'ਡੀ'][optIdx]}: ${q.displayOptions[optIdx]}`
          : lang === 'hi'
            ? `चुना गया विकल्प ${['ए', 'बी', 'सी', 'डी'][optIdx]}: ${q.displayOptions[optIdx]}`
            : `Selected Option ${['A', 'B', 'C', 'D'][optIdx]}: ${q.displayOptions[optIdx]}`;
        EduSync.A11Y.speak(msg, q.speechLang);
      }
    }
    updateProgress();
    renderSubjectPills();
    renderNavigator();
  }

  function filterSubject(subj) {
    const firstIdx = activeQuiz.findIndex((q) => q.subject === subj);
    if (firstIdx >= 0) {
      jumpToQuestion(firstIdx);
    }
  }

  function updateProgress() {
    const answered = Object.keys(answers).length;
    const total = activeQuiz.length || CFG.TOTAL_QUESTIONS;
    const pct = total ? Math.round((answered / total) * 100) : 0;
    const txt = document.getElementById('quizProgressText');
    const bar = document.getElementById('quizProgressFill');
    if (txt) txt.textContent = `Answered: ${answered}/${total}`;
    if (bar) bar.style.width = `${pct}%`;
  }

  // ---------- Countdown Timer ----------
  function startTimer() {
    clearInterval(timerId);
    updateTimerDisplay();
    timerId = setInterval(() => {
      timeLeftSec--;
      updateTimerDisplay();
      if (timeLeftSec <= 0) {
        clearInterval(timerId);
        EduSync.APP.toast('Time is up! Auto-submitting your assessment...', 'warn');
        submitQuiz(true);
      }
    }, 1000);
  }

  function updateTimerDisplay() {
    const el = document.getElementById('quizTimer');
    if (!el) return;
    el.textContent = `⏱️ ${CFG.formatTime(timeLeftSec)}`;
    el.classList.remove('warning', 'critical');
    if (timeLeftSec <= 60) el.classList.add('critical');
    else if (timeLeftSec <= 300) el.classList.add('warning');
  }

  function abortActiveQuiz() {
    clearInterval(timerId);
    timerId = null;
    studentMeta = null;
    activeQuiz = [];
    answers = {};
    lastReportRecord = null;
    EduSync.A11Y.stopSpeaking();
    EduSync.LOCKDOWN?.stop?.();
  }

  function isQuizOrReportActive() {
    return !!(timerId || studentMeta || lastReportRecord);
  }

  function confirmQuitQuiz() {
    EduSync.LOCKDOWN?.suppressBlurBriefly?.(1500);
    if (confirm('Leave this active assessment? Your unsaved answers will be discarded.')) {
      abortActiveQuiz();
      EduSync.APP.showView('home-view');
    }
  }

  // ---------- Submit & Compute Report ----------
  async function submitQuiz(isAuto = false, isViolationAuto = false) {
    if (!isAuto) {
      const unanswered = activeQuiz.length - Object.keys(answers).length;
      if (unanswered > 0) {
        EduSync.LOCKDOWN?.suppressBlurBriefly?.(2000);
        const proceed = confirm(`You still have ${unanswered} unanswered question(s). Submit final assessment now?`);
        if (!proceed) return;
      }
    }

    // Capture lockdown integrity report BEFORE stopping lockdown
    const lockdownReport = EduSync.LOCKDOWN
      ? EduSync.LOCKDOWN.getReport(isViolationAuto)
      : { tabSwitchCount: 0, fullscreenExits: 0, lockdownStatus: 'Clean' };
    EduSync.LOCKDOWN?.stop?.();

    clearInterval(timerId);
    EduSync.A11Y.stopSpeaking();

    const subjectScores = {};
    const subjectTotals = {};
    CFG.SUBJECTS.forEach((s) => { subjectScores[s.key] = 0; subjectTotals[s.key] = 0; });

    let total = 0;
    const itemReview = activeQuiz.map((q, idx) => {
      const selected = answers[idx] !== undefined ? answers[idx] : -1;
      const isCorrect = selected === q.correct_index;
      subjectTotals[q.subject] = (subjectTotals[q.subject] || 0) + 1;
      if (isCorrect) {
        subjectScores[q.subject] = (subjectScores[q.subject] || 0) + 1;
        total++;
      }
      return {
        qNum: idx + 1,
        questionId: q.id,
        subject: q.subject,
        lang: q.displayLang,
        speechLang: q.speechLang,
        question: q.displayText,
        options: q.displayOptions,
        optionOrder: q.option_order || [0, 1, 2, 3],
        selected,
        correct: q.correct_index,
        originalCorrect: q.original_correct_index ?? q.correct_index,
        isCorrect
      };
    });

    const maxMarks = activeQuiz.length;
    const pct = maxMarks ? Math.round((total / maxMarks) * 100) : 0;
    const gradeObj = CFG.getCompetencyGrade(total, maxMarks);
    const now = new Date();
    const record = {
      id: CFG.uid('rec'),
      stId: studentMeta.stId || null,
      classId: studentMeta.classId || CFG.makeClassId(studentMeta.class, studentMeta.section),
      name: studentMeta.name,
      schoolCode: studentMeta.schoolCode,
      schoolName: studentMeta.schoolName,
      class: studentMeta.class,
      section: studentMeta.section,
      roll: studentMeta.roll,
      medium: studentMeta.medium,
      cwsn: studentMeta.cwsn,
      attempt_seed: studentMeta.attemptSeed,
      shuffle_across_quiz: !!studentMeta.shuffleAcrossQuiz,
      selected_question_ids: studentMeta.selectedQuestionIds || activeQuiz.map((q) => q.id),
      total,
      maxMarks,
      percentage: pct,
      grade: gradeObj.label,
      subjectScores,
      subjectTotals,
      itemReview,
      timeTakenSec: Math.max(0, totalTimeSec - timeLeftSec),
      date: CFG.todayISO(),
      timestamp: now.toLocaleString('en-IN'),
      createdAt: now.toISOString(),
      autoSubmitted: isAuto,
      autoSubmitReason: isViolationAuto ? 'Auto-Submitted (Tab Switch Violation)' : (isAuto ? 'Time Expired' : 'Manual Submit'),
      tabSwitchCount: lockdownReport.tabSwitchCount,
      fullscreenExits: lockdownReport.fullscreenExits,
      lockdownStatus: lockdownReport.lockdownStatus
    };

    await EduSync.DB.saveRecord(record);
    // Queue for cloud sync (works offline & auto-flushes when online)
    await EduSync.SYNC.enqueueRecord(record);
    // Update central student status to Completed & lock reattemptAllowed flag for this cycle
    if (record.stId) {
      const curSt = await EduSync.DB.getStudentById(record.stId);
      if (curSt && curSt.status === 'Completed' && !curSt.reattemptAllowed) {
        EduSync.APP.toast('Duplicate submission blocked — already submitted for this cycle.', 'warn');
      } else {
        await EduSync.SYNC.pushStudentStatus(record.stId, 'Completed', {
          reattemptAllowed: false,
          attemptCount: (Number(curSt?.attemptCount) || 0) + 1,
          latestRecordId: record.id,
          latestScore: total,
          latestMaxMarks: maxMarks,
          latestPercentage: pct,
          latestCompletedAt: now.toISOString(),
          cwsn: !!record.cwsn,
          medium: record.medium
        }).catch(() => {});
      }
    }

    // Ensure teacher access remains locked after submission & show score-free confirmation
    if (EduSync.AUTH && EduSync.AUTH.lockTeacherAccess) {
      EduSync.AUTH.lockTeacherAccess();
    }

    // Clear active quiz memory so answers aren't left dangling
    activeQuiz = [];
    answers = {};
    lastReportRecord = null;
    timerId = null;

    // Populate clean student confirmation card (NO scores, percentages, grades, or answers!)
    document.getElementById('subName').textContent = record.name;
    document.getElementById('subClassSection').textContent = `${record.class} - ${record.section || 'A'}`;
    document.getElementById('subRoll').textContent = record.roll;
    document.getElementById('subDateTime').textContent = record.timestamp || record.date || '';

    const nextBtn = document.getElementById('subNextBtn');
    if (nextBtn) {
      const curUser = EduSync.AUTH?.getUser?.();
      nextBtn.textContent = (curUser && curUser.role === 'student')
        ? 'Done — Sign Out for Next Student →'
        : 'Start Next Student Quiz →';
    }

    EduSync.APP.showView('submitted-view');
    EduSync.APP.toast('Quiz submitted successfully!', 'success');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function startNextStudent() {
    const curUser = EduSync.AUTH?.getUser?.();
    if (curUser && curUser.role === 'student') {
      EduSync.A11Y.stopSpeaking();
      EduSync.AUTH.logout();
      resetMediumSelection();
      EduSync.AUTH.goToStep2SignIn(false);
      EduSync.APP.updateHeaderAuthButton();
      EduSync.APP.toast('Signed out. Next student can sign in with their ST_ID.', 'info');
      return;
    }

    // Reset student input fields for the next learner without logging out the school session
    const nameEl = document.getElementById('regName');
    const rollEl = document.getElementById('regRoll');
    const cwsnEl = document.getElementById('regCwsn');
    if (nameEl) nameEl.value = '';
    if (rollEl) rollEl.value = '';
    if (cwsnEl) cwsnEl.checked = false;
    resetMediumSelection();

    EduSync.A11Y.stopSpeaking();
    EduSync.APP.showView('home-view');
    populateSchools();
    setTimeout(() => nameEl?.focus(), 80);
  }

  // ---------- Render Official Student Report Card (EXCLUSIVELY FOR UNLOCKED TEACHER / ADMIN!) ----------
  let reportReturnView = 'home-view';

  function showReportCard(record, returnView = 'teacher-view') {
    // Strict security check: NEVER expose Report Cards unless Teacher/Admin dashboard is unlocked
    if (!EduSync.AUTH || !EduSync.AUTH.isDashboardUnlocked()) {
      EduSync.AUTH.requestTeacherAction('dashboard');
      return;
    }

    lastReportRecord = record;
    reportReturnView = returnView;
    reviewFilter = 'ALL';

    const maxMarks = record.maxMarks || CFG.TOTAL_QUESTIONS;
    const gradeObj = CFG.getCompetencyGrade(record.total, maxMarks);
    const weakSubjects = CFG.SUBJECTS
      .map((s) => s.key)
      .filter((k) => {
        const outOf = (record.subjectTotals && record.subjectTotals[k] !== undefined) ? record.subjectTotals[k] : 5;
        return outOf > 0 && (record.subjectScores?.[k] ?? 0) <= CFG.REMEDIATION_THRESHOLD;
      });

    document.getElementById('repSchoolTitle').textContent = record.schoolName || record.schoolCode;
    document.getElementById('repSchoolCode').textContent = `School Code: ${record.schoolCode} · ${CFG.BOARD_NAME}`;
    document.getElementById('repName').textContent = record.name;
    document.getElementById('repClassRoll').textContent = `${record.class} - ${record.section || 'A'} (Roll: ${record.roll})`;
    document.getElementById('repMedium').textContent = CFG.getLangLabel(record.medium);
    document.getElementById('repCwsn').textContent = record.cwsn ? 'CWSN Active (+15 min)' : 'Standard (30 min)';
    document.getElementById('repDate').textContent = record.timestamp || record.date || '';
    document.getElementById('repTimeTaken').textContent = CFG.formatTime(record.timeTakenSec || 0);
    const repTotalQsEl = document.getElementById('repTotalQs');
    if (repTotalQsEl) repTotalQsEl.textContent = `${maxMarks} (Shuffled Unique Set)`;
    const repSeedEl = document.getElementById('repAttemptSeed');
    if (repSeedEl) repSeedEl.textContent = record.attempt_seed || 'Legacy / Seed Record';
    const repIntegrityEl = document.getElementById('repIntegrity');
    if (repIntegrityEl) {
      const ts = Number(record.tabSwitchCount || 0);
      const st = record.lockdownStatus || (ts >= 3 ? 'Auto-Submitted - Violation' : (ts > 0 ? 'Warning' : 'Clean'));
      repIntegrityEl.textContent = `${st} (Tab Switches: ${ts})`;
      repIntegrityEl.style.color = st === 'Clean' ? 'var(--emerald-text)' : (st === 'Warning' ? 'var(--amber-text)' : 'var(--red-text)');
    }

    // Exact Paper Audit: selected_question_ids
    const auditWrap = document.getElementById('repPaperAudit');
    const auditIdsEl = document.getElementById('repSelectedQIds');
    const auditOrderEl = document.getElementById('repOrderMode');
    if (auditWrap && auditIdsEl) {
      const ids = Array.isArray(record.selected_question_ids) ? record.selected_question_ids : [];
      if (ids.length) {
        auditWrap.classList.remove('hidden');
        if (auditOrderEl) auditOrderEl.textContent = record.shuffle_across_quiz ? 'Mixed Across All Subjects (Shuffled A–D)' : 'Shuffled Within Each Subject (Shuffled A–D)';
        auditIdsEl.textContent = ids.join(', ');
      } else {
        auditWrap.classList.add('hidden');
      }
    }

    document.getElementById('repScoreVal').textContent = `${record.total} / ${maxMarks}`;
    document.getElementById('repPctVal').textContent = `${record.percentage}%`;
    document.getElementById('repGradeVal').textContent = gradeObj.label;

    const scoreBox = document.getElementById('repScoreBox');
    const gradeBox = document.getElementById('repGradeBox');
    if (scoreBox) scoreBox.className = `score-box ${gradeObj.color}`;
    if (gradeBox) gradeBox.className = `score-box ${gradeObj.color}`;

    // Subject-wise Breakdown Cards
    const breakdownEl = document.getElementById('repSubjectBreakdown');
    breakdownEl.innerHTML = CFG.SUBJECTS.map((subj) => {
      const s = record.subjectScores?.[subj.key] ?? 0;
      const outOf = (record.subjectTotals && record.subjectTotals[subj.key] !== undefined) ? record.subjectTotals[subj.key] : 5;
      const sPct = outOf ? Math.round((s / outOf) * 100) : 0;
      const isWeak = outOf > 0 && s <= CFG.REMEDIATION_THRESHOLD;
      const barCls = isWeak ? 'red' : (s === 3 ? 'amber' : 'blue');
      return `
        <div class="subject-score-card ${isWeak ? 'weak' : ''}">
          <div class="subj-top">
            <span>${subj.icon} ${subj.short}</span>
            <span class="subj-mark" style="color:${isWeak ? 'var(--red)' : (s >= 4 ? 'var(--emerald)' : 'var(--primary)')}">${s}/${outOf}</span>
          </div>
          <div class="progress-track light"><div class="progress-fill ${barCls}" style="width:${sPct}%"></div></div>
          <span class="text-xs text-muted">${outOf === 0 ? 'No questions in pool' : (isWeak ? '⚠ Needs Remediation' : (s >= Math.ceil(outOf * 0.8) ? '✓ Proficient' : 'Developing'))}</span>
        </div>
      `;
    }).join('');

    // Formative Remediation Alert
    const remEl = document.getElementById('repRemedialBox');
    if (weakSubjects.length > 0) {
      remEl.className = 'alert-box warn';
      remEl.innerHTML = `<strong>🎯 Formative Remediation Alert (Subjects ≤ 2/5):</strong> Immediate guided revision is recommended in <strong>${weakSubjects.join(', ')}</strong>. Review the item-level corrections below and revisit the <em>Offline Study Hub</em> for concept reinforcement.`;
    } else {
      remEl.className = 'alert-box success';
      remEl.innerHTML = `<strong>🌟 Strong Cross-Curricular Mastery:</strong> ${CFG.esc(gradeObj.remark)} No subject scored 2/5 or below.`;
    }

    // Back button label
    const backBtn = document.getElementById('repBackBtn');
    if (backBtn) {
      backBtn.textContent = returnView === 'teacher-view'
        ? '← Back to Teacher Dashboard'
        : returnView === 'admin-view'
          ? '← Back to Admin Dashboard'
          : 'Start Next Student Quiz';
    }

    // Item-level review section
    const revSection = document.getElementById('review-section');
    if (record.itemReview && record.itemReview.length) {
      revSection.classList.remove('hidden');
      renderReviewItems();
    } else {
      revSection.classList.add('hidden');
    }

    EduSync.APP.showView('result-view');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function setReviewFilter(mode) {
    reviewFilter = mode;
    renderReviewItems();
  }

  function renderReviewItems() {
    if (!lastReportRecord || !lastReportRecord.itemReview) return;
    const pills = document.getElementById('reviewFilterPills');
    const items = lastReportRecord.itemReview;
    const wrongCnt = items.filter((i) => i.selected !== -1 && !i.isCorrect).length;
    const skipCnt = items.filter((i) => i.selected === -1).length;
    const okCnt = items.filter((i) => i.isCorrect).length;

    if (pills) {
      pills.innerHTML = [
        ['ALL', `All (${items.length})`],
        ['WRONG', `Incorrect (${wrongCnt})`],
        ['SKIPPED', `Unanswered (${skipCnt})`],
        ['CORRECT', `Correct (${okCnt})`]
      ].map(([k, lbl]) => `<button type="button" class="pill ${reviewFilter === k ? 'active' : ''}" onclick="EduSync.QUIZ.setReviewFilter('${k}')">${lbl}</button>`).join('');
    }

    const filtered = items.filter((i) => {
      if (reviewFilter === 'WRONG') return i.selected !== -1 && !i.isCorrect;
      if (reviewFilter === 'SKIPPED') return i.selected === -1;
      if (reviewFilter === 'CORRECT') return i.isCorrect;
      return true;
    });

    const listEl = document.getElementById('repReviewList');
    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty-state">No questions in this filter category.</div>';
      return;
    }

    listEl.innerHTML = filtered.map((it) => {
      const cls = it.isCorrect ? 'correct' : (it.selected === -1 ? 'skipped' : 'wrong');
      const userAns = it.selected !== -1 ? it.options[it.selected] : 'Not Attempted';
      const rightAns = it.options[it.correct];
      return `
        <div class="review-item ${cls}" lang="${it.lang}">
          <div class="flex justify-between flex-wrap gap-2 mb-2">
            <strong>Q${it.qNum} · ${CFG.esc(it.subject)} ${it.questionId ? `<span class="mono text-xs text-muted">[${CFG.esc(it.questionId)}]</span>` : ''}</strong>
            <span class="badge ${it.isCorrect ? 'badge-emerald' : (it.selected === -1 ? 'badge-amber' : 'badge-red')}">
              ${it.isCorrect ? '✓ Correct (+1)' : (it.selected === -1 ? '○ Unanswered (0)' : '✕ Incorrect (0)')}
            </span>
          </div>
          <p style="margin:0 0 6px;font-weight:600;">${CFG.esc(it.question)}</p>
          <p style="margin:0;">Student Answer: <strong style="color:${it.isCorrect ? 'var(--emerald-text)' : 'var(--red-text)'}">${CFG.esc(userAns)}</strong></p>
          ${!it.isCorrect ? `<p style="margin:3px 0 0;">Correct Answer: <strong style="color:var(--emerald-text)">✓ ${CFG.esc(rightAns)}</strong></p>` : ''}
        </div>
      `;
    }).join('');
  }

  function printReportCard() {
    const includeReview = document.getElementById('printIncludeReview')?.checked;
    document.body.classList.add('print-report');
    document.body.classList.remove('print-class-summary');
    document.body.classList.toggle('hide-review-print', !includeReview);
    setTimeout(() => {
      window.print();
      setTimeout(() => {
        document.body.classList.remove('print-report', 'hide-review-print');
      }, 300);
    }, 60);
  }

  function backFromReport() {
    if (reportReturnView === 'teacher-view' && EduSync.AUTH.isDashboardUnlocked()) {
      EduSync.APP.showView('teacher-view');
      EduSync.TEACHER.render();
    } else if (reportReturnView === 'admin-view' && EduSync.AUTH.isDashboardUnlocked()) {
      EduSync.APP.showView('admin-view');
      EduSync.ADMIN.renderCurrentTab();
    } else {
      EduSync.AUTH.requestTeacherAction('dashboard');
    }
  }

  function init() {
    bindMediumCards();
    resetMediumSelection();
    populateSchools();
    renderStudyHub('en');
  }

  return {
    init,
    populateSchools,
    syncSchoolSearchToSelect,
    syncSchoolSelectToSearch,
    renderStudyHub,
    startQuiz,
    autoFillDemo,
    filterSubject,
    jumpToQuestion,
    toggleNavDrawer,
    prevQuestion,
    nextQuestion,
    readQuestion,
    selectAnswer,
    submitQuiz,
    confirmQuitQuiz,
    abortActiveQuiz,
    isQuizOrReportActive,
    startNextStudent,
    showReportCard,
    setReviewFilter,
    printReportCard,
    backFromReport
  };
})();
