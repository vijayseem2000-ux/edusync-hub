/**
 * EduSync Hub — Role-Based Authentication, Password Hashing & First-Time School Setup
 *  - Pure-JS offline-safe password hashing (salted SHA-256 works on both https:// and file://)
 *  - First-Time School Registration Wizard detection via `edusync_school_registered`
 *  - Multi-School Teacher / Head-Teacher isolation (strictly scoped to assigned schoolCode)
 *  - Password-protected "Reset / Re-register School" flow
 */
window.EduSync = window.EduSync || {};

EduSync.AUTH = (function () {
  const SESSION_KEY = 'edusync_v3_session';
  const REG_FLAG_KEY = 'edusync_school_registered';
  const ACTIVE_SCHOOL_KEY = 'edusync_active_school_code';
  let currentUser = null;
  let wizardIsAddMode = false; // false = first-time mandatory, true = Register Another School
  let isTeacherUnlocked = false; // Auto-locked on Student Quiz / Results; unlocked ONLY after password check
  let pendingTeacherAction = 'dashboard'; // 'dashboard' | 'logout'
  let lastGeneratedSchoolSlip = null;
  let signinRoleHint = 'student'; // 'student' | 'staff' (staff auto-routes School Admin & Super Admin)

  // ---------- Compact Pure-JS SHA-256 (works offline even on file://) ----------
  function sha256Hex(ascii) {
    function rightRotate(val, amt) { return (val >>> amt) | (val << (32 - amt)); }
    const mathPow = Math.pow;
    const maxWord = mathPow(2, 32);
    const lengthProperty = 'length';
    let i, j;
    let result = '';
    const words = [];
    const utf8 = unescape(encodeURIComponent(String(ascii)));
    const asciiBitLength = utf8[lengthProperty] * 8;

    let hash = [];
    let k = [];
    let primeCounter = 0;
    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    hash = hash.slice(0, 8);

    let padded = utf8 + '\x80';
    while ((padded[lengthProperty] % 64) - 56) padded += '\x00';
    for (i = 0; i < padded[lengthProperty]; i++) {
      j = padded.charCodeAt(i);
      words[i >> 2] |= j << ((3 - i) % 4) * 8;
    }
    words[words[lengthProperty]] = ((asciiBitLength / maxWord) | 0);
    words[words[lengthProperty]] = (asciiBitLength);

    for (j = 0; j < words[lengthProperty];) {
      const w = words.slice(j, j += 16);
      const oldHash = hash.slice(0);
      for (i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const a = hash[0], e = hash[4];
        const temp1 = hash[7]
          + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
          + ((e & hash[5]) ^ ((~e) & hash[6]))
          + k[i]
          + (w[i] = (i < 16) ? w[i] : (
            w[i - 16]
            + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
            + w[i - 7]
            + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
          ) | 0);
        const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
          + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
        hash.pop();
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (i = 0; i < 8; i++) {
      for (j = 3; j + 1; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += ((b < 16) ? '0' : '') + b.toString(16);
      }
    }
    return result;
  }

  function makeSalt() {
    if (window.crypto && window.crypto.getRandomValues) {
      const buf = new Uint32Array(2);
      window.crypto.getRandomValues(buf);
      return buf[0].toString(16) + buf[1].toString(16);
    }
    return Math.random().toString(16).slice(2) + Date.now().toString(16);
  }

  function hashPassword(password, salt) {
    const s = salt || makeSalt();
    return { salt: s, hash: sha256Hex(`${s}::edusync::${password}`) };
  }

  function verifyPassword(account, plainPwd) {
    if (!account) return false;
    if (account.pinHash && account.pinSalt) {
      return sha256Hex(`${account.pinSalt}::edusync::${plainPwd}`) === account.pinHash;
    }
    if (account.passwordHash && account.passwordSalt) {
      return sha256Hex(`${account.passwordSalt}::edusync::${plainPwd}`) === account.passwordHash;
    }
    // Backward compatibility for default seed demo accounts
    return account.password === plainPwd;
  }

  // Migrate any legacy/seed plain `accessPin` into salted SHA-256 `pinHash` + `pinSalt`
  // and move the display PIN into local-only `meta['student_pins_local']`.
  async function migrateStudentPinHashes() {
    try {
      const students = await EduSync.DB.getStudents();
      const pinPairs = {};
      const updated = [];
      for (const st of students) {
        if (st && st.accessPin && !st.pinHash) {
          const pinStr = String(st.accessPin);
          const { salt, hash } = hashPassword(pinStr);
          const clean = { ...st, pinHash: hash, pinSalt: salt };
          delete clean.accessPin;
          pinPairs[st.stId] = pinStr;
          updated.push(clean);
        }
      }
      if (updated.length) {
        await EduSync.DB.saveStudentsBulk(updated);
        await EduSync.DB.setLocalStudentPinsBulk(pinPairs);
      }
    } catch (e) {
      console.warn('[Auth] Student PIN migration skipped:', e.message);
    }
  }

  // ---------- Registration Flag & Active Device School ----------
  async function getRegistrationFlag() {
    const metaFlag = await EduSync.DB.getMeta(REG_FLAG_KEY, null);
    if (metaFlag) return metaFlag;
    try {
      const ls = localStorage.getItem(REG_FLAG_KEY);
      if (ls) return JSON.parse(ls);
    } catch (e) {}
    return null;
  }

  async function setRegistrationFlag(info) {
    await EduSync.DB.setMeta(REG_FLAG_KEY, info);
    try {
      if (info) localStorage.setItem(REG_FLAG_KEY, JSON.stringify(info));
      else localStorage.removeItem(REG_FLAG_KEY);
    } catch (e) {}
  }

  async function getActiveSchoolCode() {
    const metaCode = await EduSync.DB.getMeta(ACTIVE_SCHOOL_KEY, null);
    if (metaCode) return metaCode;
    try {
      return localStorage.getItem(ACTIVE_SCHOOL_KEY) || null;
    } catch (e) {
      return null;
    }
  }

  async function setActiveSchoolCode(code) {
    await EduSync.DB.setMeta(ACTIVE_SCHOOL_KEY, code);
    try {
      if (code) localStorage.setItem(ACTIVE_SCHOOL_KEY, code);
      else localStorage.removeItem(ACTIVE_SCHOOL_KEY);
    } catch (e) {}
  }

  // ---------- Session ----------
  function loadSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (raw) currentUser = JSON.parse(raw);
    } catch (e) {
      currentUser = null;
    }
    return currentUser;
  }

  function saveSession(user) {
    currentUser = user;
    try {
      if (user) sessionStorage.setItem(SESSION_KEY, JSON.stringify(user));
      else sessionStorage.removeItem(SESSION_KEY);
    } catch (e) {}
  }

  // ---------- 3-Tier Login (Super Admin | School Admin/Teacher | Student ST_ID) ----------
  async function login(userId, password, roleHint = 'any') {
    const id = String(userId || '').trim();
    const pwd = String(password || '');
    if (!id || !pwd) throw new Error('Please enter both ID / Username and Password.');

    // 1. Check Super Admin (Quiz Portal Admin) — auto-routed under Staff / Admin tab
    if (roleHint === 'any' || roleHint === 'staff' || roleHint === 'admin') {
      const admin = await EduSync.DB.getMeta('admin_creds', EduSync.CONFIG.DEFAULT_ADMIN);
      if (admin && id.toLowerCase() === admin.userId.toLowerCase() && verifyPassword(admin, pwd)) {
        const session = {
          role: 'admin',
          userId: admin.userId,
          name: admin.name,
          title: admin.title || 'Super Admin — PICTES EduSync Hub'
        };
        saveSession(session);
        return session;
      }
    }

    // 2. Check School Admin / Teacher (by Username OR School_Code case-insensitively)
    if (roleHint === 'any' || roleHint === 'staff' || roleHint === 'teacher') {
      const teachers = await EduSync.DB.getTeachers();
      const lowerId = id.toLowerCase();
      const found = teachers.find(
        (t) => (
          String(t.userId || '').toLowerCase() === lowerId
          || (t.isSchoolAdmin && String(t.schoolCode || '').toLowerCase() === lowerId)
          || String(t.schoolCode || '').toLowerCase() === lowerId
        ) && verifyPassword(t, pwd)
      );
      if (found) {
        const schools = await EduSync.DB.getSchools();
        const school = schools.find((s) => s.schoolCode === found.schoolCode);
        const session = {
          role: 'teacher',
          id: found.id,
          userId: found.userId,
          name: found.name,
          designation: found.designation || (found.isSchoolAdmin ? 'School Quiz Admin' : 'Teacher'),
          isSchoolAdmin: !!found.isSchoolAdmin,
          schoolCode: found.schoolCode,
          schoolName: school ? school.schoolName : found.schoolCode
        };
        saveSession(session);
        return session;
      }
    }

    // 3. Check Student Login (Cross-device ST_ID + 4-digit numeric PIN)
    if (roleHint === 'any' || roleHint === 'student') {
      if (roleHint === 'student' && !/^\d{4}$/.test(pwd)) {
        throw new Error('Please enter your 4-digit numeric PIN (numbers only).');
      }

      // 3a. Validate FIRST against central cloud server when online (so any PC/tablet/mobile works)
      let matchSt = null;
      let validatedFromCloud = false;
      if (EduSync.SYNC && EduSync.SYNC.fetchRemoteStudent && navigator.onLine) {
        const remote = await EduSync.SYNC.fetchRemoteStudent(id);
        if (remote && remote.student) {
          matchSt = remote.student;
          validatedFromCloud = true;
          // Cache student & school locally so quiz continues seamlessly even if internet drops mid-quiz
          await EduSync.DB.saveStudent(matchSt);
          if (remote.school && remote.school.schoolCode) {
            await EduSync.DB.saveSchool(remote.school);
          }
        }
      }

      // 3b. Offline / unconfigured fallback: look up cached IndexedDB student record
      if (!matchSt) {
        const students = await EduSync.DB.getStudents();
        matchSt = students.find((s) => String(s.stId || '').toLowerCase() === id.toLowerCase()) || null;
      }

      if (matchSt) {
        const pinOk = verifyPassword(matchSt, pwd) || (matchSt.accessPin && String(matchSt.accessPin) === pwd);
        if (!pinOk) {
          throw new Error('Incorrect 4-digit PIN for this ST_ID. Ask your School Admin to verify or reset your PIN.');
        }

        // Check duplicate submission lock for current quiz cycle unless School Admin explicitly unlocked a re-attempt
        const isCompleted = matchSt.status === 'Completed' && !matchSt.reattemptAllowed;
        if (isCompleted) {
          throw new Error('You have already submitted this quiz cycle. Ask your School Admin to unlock a re-attempt if needed.');
        }

        const schools = await EduSync.DB.getSchools();
        const school = schools.find((s) => s.schoolCode === matchSt.schoolCode);
        const session = {
          role: 'student',
          stId: matchSt.stId,
          userId: matchSt.stId,
          name: matchSt.name,
          class: matchSt.class,
          section: matchSt.section || 'A',
          classId: matchSt.classId || EduSync.CONFIG.makeClassId(matchSt.class, matchSt.section || 'A'),
          roll: matchSt.roll || 'N/A',
          cwsn: !!matchSt.cwsn,
          reattemptAllowed: !!matchSt.reattemptAllowed,
          schoolCode: matchSt.schoolCode,
          schoolName: school ? school.schoolName : (matchSt.schoolName || matchSt.schoolCode),
          validatedFromCloud
        };
        saveSession(session);
        return session;
      }
    }

    if (roleHint === 'student') {
      throw new Error('Student ID (ST_ID) not found. Check the login slip given by your teacher.');
    }
    if (roleHint === 'staff' || roleHint === 'teacher' || roleHint === 'admin') {
      throw new Error('Invalid School Code / Username or Password.');
    }
    throw new Error('Invalid ID / Username or Password. Check your credentials or register a school.');
  }

  function setSigninRoleHint(role = 'student') {
    const normalized = (role === 'staff' || role === 'teacher' || role === 'admin') ? 'staff' : 'student';
    signinRoleHint = normalized;
    document.querySelectorAll('.signin-role-pill').forEach((btn) => {
      const active = btn.dataset.role === normalized;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    const lbl = document.getElementById('fLoginUserLabel');
    const inp = document.getElementById('fLoginUserId');
    const pwdLbl = document.getElementById('fLoginPwdLabel');
    const pwdInp = document.getElementById('fLoginPassword');
    const forgotWrap = document.getElementById('fLoginForgotWrap');
    const studentNote = document.getElementById('fLoginStudentNote');
    const registerWrap = document.getElementById('fLoginRegisterWrap');
    const submitBtn = document.getElementById('fLoginSubmitBtn');
    const sub = document.getElementById('signinRoleSub');

    if (normalized === 'student') {
      if (lbl) lbl.textContent = 'Student ID (ST_ID)';
      if (inp) inp.placeholder = 'e.g., GHS-SAHRI-10A-001';
      if (pwdLbl) pwdLbl.textContent = '4-Digit PIN';
      if (pwdInp) {
        pwdInp.placeholder = '•••• (4 digits)';
        pwdInp.setAttribute('inputmode', 'numeric');
        pwdInp.setAttribute('pattern', '[0-9]{4}');
        pwdInp.setAttribute('maxlength', '4');
        pwdInp.value = pwdInp.value.replace(/[^0-9]/g, '').slice(0, 4);
      }
      if (forgotWrap) forgotWrap.classList.add('hidden');
      if (registerWrap) registerWrap.classList.add('hidden');
      if (studentNote) studentNote.classList.remove('hidden');
      if (submitBtn) submitBtn.textContent = 'Start Quiz Login →';
      if (sub) sub.textContent = 'Enter your ST_ID and 4-digit PIN to start your quiz';
    } else {
      if (lbl) lbl.textContent = 'School Code / Username';
      if (inp) inp.placeholder = 'e.g., GHS-SAHRI-01 or username';
      if (pwdLbl) pwdLbl.textContent = 'Password';
      if (pwdInp) {
        pwdInp.placeholder = 'Enter your password';
        pwdInp.removeAttribute('inputmode');
        pwdInp.removeAttribute('pattern');
        pwdInp.setAttribute('maxlength', '128');
      }
      if (forgotWrap) forgotWrap.classList.remove('hidden');
      if (registerWrap) registerWrap.classList.remove('hidden');
      if (studentNote) studentNote.classList.add('hidden');
      if (submitBtn) submitBtn.textContent = 'Sign In →';
      if (sub) sub.textContent = 'School Admin & Administrator sign in';
    }
    document.getElementById('frontLoginError')?.classList.add('hidden');
  }

  function sanitizeLoginPwdInput(inputEl) {
    if (!inputEl) return;
    if (signinRoleHint === 'student') {
      inputEl.value = inputEl.value.replace(/[^0-9]/g, '').slice(0, 4);
    }
  }

  function logout() {
    isTeacherUnlocked = false;
    saveSession(null);
    try {
      sessionStorage.removeItem('activeSchoolSession');
      localStorage.removeItem('activeSchoolSession');
    } catch (e) {}
  }

  // ---------- Teacher Re-Authentication Lock (Prevents Students From Viewing Records) ----------
  function lockTeacherAccess() {
    isTeacherUnlocked = false;
  }

  function isDashboardUnlocked() {
    return !!isTeacherUnlocked;
  }

  function requestTeacherAction(action = 'dashboard') {
    const user = getUser();
    if (!user) {
      goToStep2SignIn(false);
      return;
    }

    const activeView = Array.from(document.querySelectorAll('.view-section')).find((s) => !s.classList.contains('hidden'))?.id || '';
    const alreadyInUnlockedDashboard = isTeacherUnlocked && (activeView === 'teacher-view' || activeView === 'admin-view' || activeView === 'result-view');

    if (alreadyInUnlockedDashboard) {
      if (action === 'logout') confirmAndLogout();
      else openMyDashboard();
      return;
    }

    // Require exact password re-authentication before opening Dashboard or Logging out from Student mode
    pendingTeacherAction = action;
    const modal = document.getElementById('teacher-verify-modal');
    if (!modal) return;
    document.getElementById('tvModalTitle').textContent = action === 'logout'
      ? '🔒 Teacher Verification — Logout'
      : '🔒 Teacher Password Verification';
    document.getElementById('tvSubtitle').textContent = action === 'logout'
      ? 'Enter your school password to logout and switch school.'
      : 'Enter your school password to unlock Teacher Dashboard.';
    document.getElementById('tvSubmitBtn').textContent = action === 'logout'
      ? 'Verify & Logout →'
      : 'Unlock Dashboard →';
    document.getElementById('tvError').classList.add('hidden');
    document.getElementById('tvPasswordInput').value = '';
    modal.classList.remove('hidden');
    setTimeout(() => document.getElementById('tvPasswordInput')?.focus(), 60);
  }

  function closeTeacherVerifyModal() {
    document.getElementById('teacher-verify-modal')?.classList.add('hidden');
    document.getElementById('tvError')?.classList.add('hidden');
    const inp = document.getElementById('tvPasswordInput');
    if (inp) inp.value = '';
  }

  async function verifyTeacherPasswordSubmit(ev) {
    ev.preventDefault();
    const user = getUser();
    const pwd = document.getElementById('tvPasswordInput').value;
    const errEl = document.getElementById('tvError');
    errEl.classList.add('hidden');

    if (!user) {
      closeTeacherVerifyModal();
      goToStep2SignIn(false);
      return;
    }

    // Verify STRICTLY against the currently signed-in account's exact password
    let valid = false;
    if (user.role === 'admin') {
      const admin = await EduSync.DB.getMeta('admin_creds', EduSync.CONFIG.DEFAULT_ADMIN);
      valid = !!(admin && verifyPassword(admin, pwd));
    } else {
      const teachers = await EduSync.DB.getTeachers();
      const account = teachers.find(
        (t) => t.id === user.id || String(t.userId || '').toLowerCase() === String(user.userId || '').toLowerCase()
      );
      valid = !!(account && verifyPassword(account, pwd));
    }

    if (!valid) {
      errEl.textContent = 'Incorrect password. Teacher access only.';
      errEl.classList.remove('hidden');
      document.getElementById('tvPasswordInput').select();
      return;
    }

    const action = pendingTeacherAction;
    closeTeacherVerifyModal();

    if (action === 'logout') {
      if (EduSync.QUIZ && EduSync.QUIZ.abortActiveQuiz) EduSync.QUIZ.abortActiveQuiz();
      else if (EduSync.A11Y && EduSync.A11Y.stopSpeaking) EduSync.A11Y.stopSpeaking();
      logout();
      goToStep2SignIn(false);
      EduSync.APP.updateHeaderAuthButton();
      EduSync.APP.toast('Logged out safely. All saved records remain intact.', 'info');
    } else {
      isTeacherUnlocked = true;
      openMyDashboard();
      EduSync.APP.toast('Teacher Dashboard unlocked.', 'success');
    }
  }

  function goToStep2SignIn(prefillCreated = false) {
    closeLoginModal();
    EduSync.APP.showView('signin-view');
    document.getElementById('signinFormCard')?.classList.remove('hidden');
    document.getElementById('signinResetCard')?.classList.add('hidden');
    document.getElementById('frontLoginError')?.classList.add('hidden');
    document.getElementById('frontLoginSuccess')?.classList.add('hidden');
    // Default to clean Student tab on normal visits; open Staff / Admin when redirected from School Registration
    setSigninRoleHint(prefillCreated ? 'staff' : 'student');
    const uEl = document.getElementById('fLoginUserId');
    const pEl = document.getElementById('fLoginPassword');
    if (pEl) pEl.value = '';
    if (uEl) {
      uEl.value = (prefillCreated && lastCreatedUsername) ? lastCreatedUsername : '';
      setTimeout(() => (uEl.value ? pEl : uEl)?.focus(), 80);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---------- Offline Forgot Password (Step 2 Inline Card) ----------
  function openForgotPassword() {
    document.getElementById('signinFormCard')?.classList.add('hidden');
    document.getElementById('signinResetCard')?.classList.remove('hidden');
    document.getElementById('fpError')?.classList.add('hidden');
    document.getElementById('forgotPwdForm')?.reset();
    // Pre-fill username only if the user already typed one on Sign In
    const typedUser = (document.getElementById('fLoginUserId')?.value || '').trim();
    if (typedUser) document.getElementById('fpUsername').value = typedUser;
    setTimeout(() => {
      (typedUser ? document.getElementById('fpSchoolCode') : document.getElementById('fpUsername'))?.focus();
    }, 60);
  }

  function closeForgotPassword() {
    document.getElementById('signinResetCard')?.classList.add('hidden');
    document.getElementById('signinFormCard')?.classList.remove('hidden');
    document.getElementById('fpError')?.classList.add('hidden');
  }

  async function handleForgotPasswordSubmit(ev) {
    ev.preventDefault();
    const errEl = document.getElementById('fpError');
    const showErr = (msg) => {
      errEl.textContent = msg;
      errEl.classList.remove('hidden');
    };
    errEl.classList.add('hidden');

    const username = (document.getElementById('fpUsername').value || '').trim();
    const schoolCode = (document.getElementById('fpSchoolCode').value || '').trim().toUpperCase();
    const newPwd = document.getElementById('fpNewPwd').value;
    const confirmPwd = document.getElementById('fpConfirmPwd').value;

    if (!username || !schoolCode) {
      return showErr('Please enter both Username and Registered School Code / UDISE Code.');
    }
    if (newPwd.length < 6) {
      return showErr('New password must be at least 6 characters long.');
    }
    if (newPwd !== confirmPwd) {
      return showErr('New Password and Confirm New Password do not match.');
    }

    // Look up matching account by Username + School Code (case-insensitive)
    const teachers = await EduSync.DB.getTeachers();
    const match = teachers.find(
      (t) => String(t.userId || '').toLowerCase() === username.toLowerCase()
        && String(t.schoolCode || '').toUpperCase() === schoolCode
    );

    if (!match) {
      return showErr('No matching account found for that Username and School Code.');
    }

    // Update password using a fresh salted SHA-256 hash (remove any legacy plain-text field)
    const { salt, hash } = hashPassword(newPwd);
    const updated = { ...match, passwordHash: hash, passwordSalt: salt, passwordUpdatedAt: new Date().toISOString() };
    delete updated.password;
    await EduSync.DB.saveTeacher(updated);

    // Return to Sign In card with success banner & username pre-filled
    closeForgotPassword();
    const errLogin = document.getElementById('frontLoginError');
    const okLogin = document.getElementById('frontLoginSuccess');
    if (errLogin) errLogin.classList.add('hidden');
    if (okLogin) {
      okLogin.textContent = 'Password updated successfully. Please sign in with your new password.';
      okLogin.classList.remove('hidden');
    }
    const uEl = document.getElementById('fLoginUserId');
    const pEl = document.getElementById('fLoginPassword');
    if (uEl) uEl.value = match.userId;
    if (pEl) {
      pEl.value = '';
      setTimeout(() => pEl.focus(), 80);
    }
    EduSync.APP.toast('Password updated successfully!', 'success');
  }

  function confirmAndLogout() {
    if (!confirm('Are you sure you want to logout?')) return;

    // 1. Stop any running quiz timer & Read Aloud (speechSynthesis.cancel())
    if (EduSync.QUIZ && EduSync.QUIZ.abortActiveQuiz) {
      EduSync.QUIZ.abortActiveQuiz();
    } else if (EduSync.A11Y && EduSync.A11Y.stopSpeaking) {
      EduSync.A11Y.stopSpeaking();
    }

    // 2. Clear active user/session ONLY (preserve schools, registrations, question bank & records)
    logout();

    // 3. Hide Quiz/Dashboard/Results and return directly to Step 2 — Sign In
    goToStep2SignIn(false);
    EduSync.APP.updateHeaderAuthButton();
    EduSync.APP.toast('Logged out safely. All saved records remain intact.', 'info');
  }

  function getUser() {
    return currentUser || loadSession();
  }

  // ---------- First-Time School Registration Wizard ----------
  function togglePwdVisibility(inputId, btnEl) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const isHidden = input.type === 'password';
    input.type = isHidden ? 'text' : 'password';
    if (btnEl) {
      btnEl.textContent = isHidden ? '🙈 Hide' : '👁 Show';
      btnEl.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
    }
  }

  function openSetupWizard(addAnotherMode = false) {
    wizardIsAddMode = addAnotherMode;
    closeLoginModal();

    const formCard = document.getElementById('setupFormCard');
    const confirmCard = document.getElementById('setupConfirmCard');
    const errEl = document.getElementById('setupError');
    const cancelBtn = document.getElementById('setupCancelBtn');
    const heading = document.getElementById('setupHeading');
    const sub = document.getElementById('setupSub');
    const alreadyLink = document.getElementById('setupAlreadyRegLink');

    if (formCard) formCard.classList.remove('hidden');
    if (confirmCard) confirmCard.classList.add('hidden');
    if (errEl) { errEl.classList.add('hidden'); errEl.textContent = ''; }
    if (cancelBtn) cancelBtn.classList.toggle('hidden', !addAnotherMode);
    if (alreadyLink) alreadyLink.classList.toggle('hidden', addAnotherMode);

    if (heading) {
      heading.textContent = addAnotherMode
        ? '🏫 Register Another School'
        : '🏫 Register Your School (Sign Up)';
    }
    if (sub) {
      sub.textContent = addAnotherMode
        ? 'Add a new PICTES school and create its isolated School Quiz Admin account.'
        : 'Step 1 of 3 — Create your school profile and School Quiz Admin login to get started.';
    }

    const form = document.getElementById('setupWizardForm');
    if (form) form.reset();

    EduSync.APP.showView('setup-view');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function generateSetupCredentials() {
    const nameEl = document.getElementById('suSchoolName');
    const codeEl = document.getElementById('suSchoolCode');
    const pwdEl = document.getElementById('suPassword');
    const confEl = document.getElementById('suConfirmPassword');
    const userEl = document.getElementById('suUsername');
    const nameVal = nameEl ? nameEl.value.trim() : '';
    const existingCode = codeEl ? codeEl.value.trim() : '';
    const autoCode = EduSync.CONFIG.generateSchoolCode(nameVal, existingCode);
    if (codeEl && !existingCode) codeEl.value = autoCode;
    const autoPwd = EduSync.CONFIG.generatePassword(8);
    if (pwdEl) { pwdEl.value = autoPwd; pwdEl.type = 'text'; }
    if (confEl) { confEl.value = autoPwd; confEl.type = 'text'; }
    if (userEl && !userEl.value.trim()) {
      userEl.value = (codeEl ? codeEl.value : autoCode).toLowerCase().replace(/[^a-z0-9]/g, '');
    }
    EduSync.APP.toast(`Generated School Code & secure password! Save or print the slip after registering.`, 'success');
  }

  function copySchoolSlip() {
    if (!lastGeneratedSchoolSlip) {
      EduSync.APP.toast('No registration slip available yet.', 'warn');
      return;
    }
    const s = lastGeneratedSchoolSlip;
    const txt = [
      'EduSync Hub — School Admin Login Slip (PICTES)',
      '----------------------------------------------',
      `School Name  : ${s.schoolName}`,
      `School Code  : ${s.schoolCode}`,
      s.udise ? `UDISE Code   : ${s.udise}` : null,
      `District     : ${s.district || '—'}${s.block ? ' / ' + s.block : ''}`,
      `Admin Name   : ${s.headName}`,
      `Username     : ${s.username}`,
      `Password     : ${s.password}`,
      `Registered   : ${s.registeredAt}`,
      '----------------------------------------------',
      'Sign in using your School Code OR Username + Password.'
    ].filter(Boolean).join('\n');

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt)
        .then(() => EduSync.APP.toast('School Login Slip copied to clipboard!', 'success'))
        .catch(() => EduSync.APP.toast('Could not copy automatically — use Print Slip.', 'warn'));
    } else {
      EduSync.APP.toast('Use Print Slip to save a copy.', 'info');
    }
  }

  function printSchoolSlip() {
    if (!lastGeneratedSchoolSlip) return;
    const s = lastGeneratedSchoolSlip;
    const area = document.getElementById('print-slips-area');
    if (!area) return;
    const esc = EduSync.CONFIG.esc;
    area.innerHTML = `
      <div class="slip-print-single">
        <div class="report-header">
          <h2 class="report-title">EduSync Hub — School Admin Login Slip</h2>
          <p class="report-subtitle">${esc(EduSync.CONFIG.BOARD_NAME)}</p>
        </div>
        <div class="info-grid" style="grid-template-columns:repeat(2,1fr);margin:14px 0;">
          <div class="info-cell"><span>School Name</span><strong>${esc(s.schoolName)}</strong></div>
          <div class="info-cell"><span>School Code (Login ID)</span><strong class="mono" style="font-size:1.1rem;">${esc(s.schoolCode)}</strong></div>
          <div class="info-cell"><span>District / Block</span><strong>${esc([s.district, s.block].filter(Boolean).join(' · ') || '—')}</strong></div>
          <div class="info-cell"><span>School Quiz Admin</span><strong>${esc(s.headName)}</strong></div>
          <div class="info-cell"><span>Username</span><strong class="mono">${esc(s.username)}</strong></div>
          <div class="info-cell"><span>Password</span><strong class="mono" style="font-size:1.1rem;">${esc(s.password)}</strong></div>
        </div>
        <p style="font-size:10pt;color:#334155;margin:10px 0 0;">Keep this slip confidential. Sign in at Step 2 using <strong>School Code</strong> (or Username) + <strong>Password</strong>.</p>
      </div>
    `;
    document.body.classList.add('print-slips');
    document.body.classList.remove('print-report', 'print-class-summary', 'print-status-report');
    setTimeout(() => {
      window.print();
      setTimeout(() => document.body.classList.remove('print-slips'), 300);
    }, 60);
  }

  async function handleSetupSubmit(ev) {
    ev.preventDefault();
    const errEl = document.getElementById('setupError');
    const showErr = (msg) => {
      errEl.textContent = msg;
      errEl.classList.remove('hidden');
      errEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };
    errEl.classList.add('hidden');

    const schoolName = document.getElementById('suSchoolName').value.trim();
    const rawCode = document.getElementById('suSchoolCode').value.trim().toUpperCase().replace(/\s+/g, '-');
    const district = document.getElementById('suDistrict').value.trim();
    const block = document.getElementById('suBlock').value.trim();
    const headName = document.getElementById('suHeadName').value.trim();
    let username = document.getElementById('suUsername').value.trim();
    let password = document.getElementById('suPassword').value;
    const confirmPwd = document.getElementById('suConfirmPassword').value;

    // Validations (auto-generate School_Code or Password if left blank!)
    if (!schoolName) return showErr('School Name is required.');
    if (!headName) return showErr('School Quiz Admin Name is required.');

    const schoolCode = rawCode || EduSync.CONFIG.generateSchoolCode(schoolName, '');
    if (schoolCode.length < 3) return showErr('Please enter a valid School Code / UDISE Code (at least 3 characters).');

    if (!username) {
      username = schoolCode.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (username.length < 4) username = `sch${username}`;
    }
    if (/\s/.test(username)) return showErr('Username must not contain spaces.');
    if (username.length < 4) return showErr('Username must be at least 4 characters long.');

    if (!password && !confirmPwd) {
      password = EduSync.CONFIG.generatePassword(8);
    } else {
      if (password.length < 6) return showErr('Password must be at least 6 characters long.');
      if (password !== confirmPwd) return showErr('Password and Confirm Password do not match.');
    }

    // Uniqueness checks
    const [schools, teachers, admin] = await Promise.all([
      EduSync.DB.getSchools(),
      EduSync.DB.getTeachers(),
      EduSync.DB.getMeta('admin_creds', EduSync.CONFIG.DEFAULT_ADMIN)
    ]);

    if (schools.some((s) => s.schoolCode.toUpperCase() === schoolCode)) {
      return showErr(`School Code / UDISE "${schoolCode}" is already registered on this portal. Please use a unique code or sign in.`);
    }
    if (admin && admin.userId.toLowerCase() === username.toLowerCase()) {
      return showErr(`Username "${username}" is reserved. Please choose a different username.`);
    }
    if (teachers.some((t) => t.userId.toLowerCase() === username.toLowerCase())) {
      return showErr(`Username "${username}" is already taken. Please choose a unique username.`);
    }

    // Hash password with random salt (never store plain text!)
    const { salt, hash } = hashPassword(password);
    const nowIso = new Date().toISOString();

    const schoolObj = {
      schoolCode,
      schoolName,
      udise: /^\d{6,}$/.test(schoolCode.replace(/\D/g, '')) ? schoolCode : '',
      district,
      block,
      registeredBy: headName,
      registeredAt: nowIso
    };
    const accountObj = {
      id: EduSync.CONFIG.uid('tch_adm'),
      userId: username,
      passwordHash: hash,
      passwordSalt: salt,
      name: headName,
      designation: 'School Quiz Admin',
      isSchoolAdmin: true,
      schoolCode,
      role: 'teacher',
      createdAt: nowIso
    };

    await EduSync.DB.saveSchool(schoolObj);
    await EduSync.DB.saveTeacher(accountObj);
    // Queue for central cloud server sync when online
    EduSync.SYNC?.enqueueEntity?.('school', schoolObj)?.catch?.(() => {});
    EduSync.SYNC?.enqueueEntity?.('teacher', accountObj)?.catch?.(() => {});

    const regFlag = {
      registered: true,
      schoolCode,
      schoolName,
      district,
      block,
      username,
      headName,
      registeredAt: nowIso
    };
    await setRegistrationFlag(regFlag);
    await setActiveSchoolCode(schoolCode);

    // Refresh school dropdown in Student Portal
    await EduSync.QUIZ.populateSchools();

    // Remember for Step 2 Sign In prefill + Slip copy/print (memory-only for plain password)
    lastCreatedUsername = schoolCode;
    lastGeneratedSchoolSlip = {
      schoolName, schoolCode, udise: schoolObj.udise, district, block, headName, username, password,
      registeredAt: new Date(nowIso).toLocaleString('en-IN')
    };

    // Show confirmation card with generated School_Code & Password
    document.getElementById('scSchoolName').textContent = schoolName;
    document.getElementById('scSchoolCode').textContent = schoolCode;
    document.getElementById('scDistrict').textContent = [district, block].filter(Boolean).join(' · ') || '—';
    document.getElementById('scHeadName').textContent = headName;
    document.getElementById('scUsername').textContent = username;
    const pwdOut = document.getElementById('scPassword');
    if (pwdOut) pwdOut.textContent = password;

    document.getElementById('setupFormCard').classList.add('hidden');
    document.getElementById('setupConfirmCard').classList.remove('hidden');
    EduSync.APP.toast(`School "${schoolName}" registered! Code: ${schoolCode}`, 'success');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function finishSetupToPortal() {
    await EduSync.QUIZ.populateSchools();
    await EduSync.APP.updateActiveSchoolChip();
    document.getElementById('firstTimeHint')?.classList.add('hidden');
    EduSync.APP.showView('home-view');
    switchFrontAuthTab('signin', false);
    updateFrontAuthCard();
    EduSync.APP.updateHeaderAuthButton();
  }

  // Allow judges/evaluators to skip straight to demo schools without registering
  async function useDemoSchoolsMode() {
    const flag = {
      registered: true,
      schoolCode: 'GHS-SAHRI-01',
      schoolName: 'Govt High School Sahri, Hoshiarpur',
      username: 'teacher.sahri',
      isDemoMode: true,
      registeredAt: new Date().toISOString()
    };
    await setRegistrationFlag(flag);
    await setActiveSchoolCode('GHS-SAHRI-01');
    await EduSync.QUIZ.populateSchools();
    EduSync.APP.showView('home-view');
    EduSync.APP.updateActiveSchoolChip();
    EduSync.APP.toast('Loaded Evaluation Demo Mode (GHS Sahri active).', 'info');
  }

  // ---------- Password-Protected Reset / Re-Register School ----------
  async function openResetSchoolModal() {
    const modal = document.getElementById('reset-school-modal');
    if (!modal) return;
    document.getElementById('resetSchoolPwd').value = '';
    document.getElementById('resetSchoolError').classList.add('hidden');
    document.getElementById('resetKeepRecords').checked = true;
    modal.classList.remove('hidden');
    document.getElementById('resetSchoolPwd').focus();
  }

  function closeResetSchoolModal() {
    document.getElementById('reset-school-modal')?.classList.add('hidden');
  }

  async function handleResetSchoolSubmit(ev) {
    ev.preventDefault();
    const pwd = document.getElementById('resetSchoolPwd').value;
    const errEl = document.getElementById('resetSchoolError');
    const keepData = document.getElementById('resetKeepRecords').checked;
    errEl.classList.add('hidden');

    const user = getUser();
    let verified = false;

    // Verify against logged-in user OR Global Admin password
    if (user && user.role === 'teacher') {
      const teachers = await EduSync.DB.getTeachers();
      const t = teachers.find((x) => x.id === user.id || x.userId.toLowerCase() === user.userId.toLowerCase());
      if (t && verifyPassword(t, pwd)) verified = true;
    }
    if (!verified) {
      const admin = await EduSync.DB.getMeta('admin_creds', EduSync.CONFIG.DEFAULT_ADMIN);
      if (admin && verifyPassword(admin, pwd)) verified = true;
    }

    if (!verified) {
      errEl.textContent = 'Incorrect password. Enter your School Admin or Global Admin password to proceed.';
      errEl.classList.remove('hidden');
      return;
    }

    if (!keepData) {
      await EduSync.DB.clearRecords();
    }

    await setRegistrationFlag(null);
    await setActiveSchoolCode(null);
    logout();
    EduSync.APP.updateHeaderAuthButton();
    EduSync.APP.updateActiveSchoolChip();
    closeResetSchoolModal();
    openSetupWizard(false);
    EduSync.APP.toast('Device reset! You can now register a new school.', 'info');
  }

  // ---------- Login Modal ----------
  async function openLoginModal(tab = 'teacher') {
    const modal = document.getElementById('login-modal');
    if (!modal) return;
    modal.classList.remove('hidden');
    document.getElementById('loginUserId').value = '';
    document.getElementById('loginPassword').value = '';
    document.getElementById('loginError').classList.add('hidden');
    document.getElementById('loginUserId').focus();
    setLoginHint(tab);

    // Populate Switch School dropdown inside Login Modal
    const swSel = document.getElementById('loginSwitchSchool');
    if (swSel) {
      const schools = await EduSync.DB.getSchools();
      const active = await getActiveSchoolCode();
      swSel.innerHTML = schools.map(
        (s) => `<option value="${EduSync.CONFIG.esc(s.schoolCode)}" ${s.schoolCode === active ? 'selected' : ''}>${EduSync.CONFIG.esc(s.schoolName)} (${EduSync.CONFIG.esc(s.schoolCode)})</option>`
      ).join('');
    }
  }

  async function switchActiveSchool(code) {
    if (!code) return;
    await setActiveSchoolCode(code);
    await EduSync.QUIZ.populateSchools();
    EduSync.APP.updateActiveSchoolChip();
    EduSync.APP.toast(`Active device school switched to ${code}.`, 'success');
  }

  function closeLoginModal() {
    const modal = document.getElementById('login-modal');
    if (modal) modal.classList.add('hidden');
  }

  function setLoginHint(tab) {
    const hint = document.getElementById('loginRoleHint');
    if (!hint) return;
    hint.textContent = tab === 'admin'
      ? 'Sign in as Global Admin to manage Question Bank, Schools, Teachers & Cloud Sync.'
      : 'Sign in with your School Admin / Teacher Username or Global Admin credentials.';
  }

  function quickFill(userId, password) {
    document.getElementById('loginUserId').value = userId;
    document.getElementById('loginPassword').value = password;
    document.getElementById('loginError').classList.add('hidden');
  }

  async function handleLoginSubmit(ev) {
    ev.preventDefault();
    const errEl = document.getElementById('loginError');
    const id = document.getElementById('loginUserId').value;
    const pwd = document.getElementById('loginPassword').value;
    errEl.classList.add('hidden');
    try {
      const user = await login(id, pwd, 'any');
      closeLoginModal();
      if (user.schoolCode) await setActiveSchoolCode(user.schoolCode);
      await EduSync.QUIZ.populateSchools();
      EduSync.APP.toast(`Welcome, ${user.name}!`, 'success');
      EduSync.APP.showView('home-view');
      EduSync.APP.updateHeaderAuthButton();
    } catch (e) {
      errEl.textContent = e.message;
      errEl.classList.remove('hidden');
    }
  }

  // ---------- Inline Frontpage School Admin Sign In / Sign Up ----------
  let lastCreatedUsername = '';

  function switchFrontAuthTab(tab, showSwitch = false) {
    const isUp = tab === 'signup';
    const btnIn = document.getElementById('frontTabSignIn');
    const btnUp = document.getElementById('frontTabSignUp');
    const paneIn = document.getElementById('frontPaneSignIn');
    const paneUp = document.getElementById('frontPaneSignUp');
    const conf = document.getElementById('frontSignupConfirm');
    const loggedBox = document.getElementById('frontLoggedInBox');
    const tabsWrap = document.getElementById('frontAuthTabsWrap');
    const swBar = document.getElementById('frontAuthSwitch');
    const subEl = document.getElementById('frontAuthSub');

    // If user is signed in and clicks Register Another School, show form cleanly
    if (isUp && loggedBox && tabsWrap) {
      loggedBox.classList.add('hidden');
      tabsWrap.classList.remove('hidden');
    }

    if (swBar) swBar.classList.toggle('hidden', !showSwitch);
    if (subEl) {
      subEl.textContent = isUp
        ? 'One-time school registration to create your School Quiz Admin account'
        : 'Sign in to view your school records and print report cards';
    }
    if (btnIn) btnIn.classList.toggle('active', !isUp);
    if (btnUp) btnUp.classList.toggle('active', isUp);
    if (paneIn) paneIn.classList.toggle('hidden', isUp);
    if (paneUp) paneUp.classList.toggle('hidden', !isUp);
    if (conf) conf.classList.add('hidden');
    document.getElementById('frontLoginError')?.classList.add('hidden');
    document.getElementById('frontSignupError')?.classList.add('hidden');
  }

  function updateFrontAuthCard() {
    const loggedBox = document.getElementById('frontLoggedInBox');
    const tabsWrap = document.getElementById('frontAuthTabsWrap');
    if (!loggedBox || !tabsWrap) return;

    const user = getUser();
    if (user) {
      loggedBox.classList.remove('hidden');
      tabsWrap.classList.add('hidden');
      document.getElementById('frontUserGreeting').textContent = `Welcome, ${user.name}!`;
      document.getElementById('frontUserMeta').textContent = user.role === 'admin'
        ? `Global Administrator · User ID: ${user.userId}`
        : `${user.schoolName} (${user.schoolCode}) · ${user.designation}`;
    } else {
      loggedBox.classList.add('hidden');
      tabsWrap.classList.remove('hidden');
    }
  }

  function openMyDashboard() {
    const user = getUser();
    if (!user) return switchFrontAuthTab('signin');
    if (user.role === 'admin') {
      EduSync.APP.showView('admin-view');
      EduSync.ADMIN.open();
    } else {
      EduSync.APP.showView('teacher-view');
      EduSync.TEACHER.open();
    }
  }

  function frontLogout() {
    confirmAndLogout();
  }

  async function handleFrontLoginSubmit(ev) {
    ev.preventDefault();
    const errEl = document.getElementById('frontLoginError');
    const id = document.getElementById('fLoginUserId').value;
    const pwd = document.getElementById('fLoginPassword').value;
    errEl.classList.add('hidden');
    document.getElementById('frontLoginSuccess')?.classList.add('hidden');
    try {
      const user = await login(id, pwd, signinRoleHint || 'any');
      if (user.schoolCode) {
        await setActiveSchoolCode(user.schoolCode);
      }
      await EduSync.QUIZ.populateSchools();

      // Route based on 3-tier role:
      if (user.role === 'admin') {
        isTeacherUnlocked = true;
        EduSync.APP.showView('admin-view');
        EduSync.ADMIN.open();
        EduSync.APP.toast(`Signed in as Super Admin (${user.name}).`, 'success');
      } else if (user.role === 'student') {
        isTeacherUnlocked = false;
        EduSync.APP.showView('home-view');
        EduSync.APP.updateHeaderAuthButton();
        EduSync.APP.toast(`Welcome ${user.name} (${user.stId})! Choose your Medium to begin.`, 'success');
      } else {
        // School Admin / Teacher -> unlocks Step 3 Student Quiz with locked School; Dashboard stays behind password check
        EduSync.APP.showView('home-view');
        EduSync.APP.updateHeaderAuthButton();
        EduSync.APP.toast(`Signed in as ${user.name} (${user.schoolCode}). Open "Teacher Dashboard" anytime with your password.`, 'success');
      }
    } catch (e) {
      errEl.textContent = e.message;
      errEl.classList.remove('hidden');
    }
  }

  async function handleFrontSignupSubmit(ev) {
    ev.preventDefault();
    const errEl = document.getElementById('frontSignupError');
    const showErr = (msg) => {
      errEl.textContent = msg;
      errEl.classList.remove('hidden');
    };
    errEl.classList.add('hidden');

    const schoolName = document.getElementById('fSuSchoolName').value.trim();
    const schoolCode = document.getElementById('fSuSchoolCode').value.trim().toUpperCase().replace(/\s+/g, '-');
    const district = document.getElementById('fSuDistrict').value.trim();
    const headName = document.getElementById('fSuHeadName').value.trim();
    const username = document.getElementById('fSuUsername').value.trim();
    const password = document.getElementById('fSuPassword').value;
    const confirmPwd = document.getElementById('fSuConfirm').value;

    if (!schoolName) return showErr('School Name is required.');
    if (!schoolCode || schoolCode.length < 3) return showErr('Enter a valid School / UDISE Code (min 3 characters).');
    if (!headName) return showErr('School Quiz Admin Name is required.');
    if (/\s/.test(username)) return showErr('Username must not contain spaces.');
    if (username.length < 4) return showErr('Username must be at least 4 characters.');
    if (password.length < 6) return showErr('Password must be at least 6 characters.');
    if (password !== confirmPwd) return showErr('Passwords do not match.');

    const [schools, teachers, admin] = await Promise.all([
      EduSync.DB.getSchools(),
      EduSync.DB.getTeachers(),
      EduSync.DB.getMeta('admin_creds', EduSync.CONFIG.DEFAULT_ADMIN)
    ]);

    if (schools.some((s) => s.schoolCode.toUpperCase() === schoolCode)) {
      return showErr(`School Code "${schoolCode}" is already registered. Use Sign In instead.`);
    }
    if (admin && admin.userId.toLowerCase() === username.toLowerCase()) {
      return showErr(`Username "${username}" is reserved. Choose another.`);
    }
    if (teachers.some((t) => t.userId.toLowerCase() === username.toLowerCase())) {
      return showErr(`Username "${username}" is already taken. Choose another.`);
    }

    const { salt, hash } = hashPassword(password);
    const nowIso = new Date().toISOString();

    await EduSync.DB.saveSchool({ schoolCode, schoolName, district, block: '', registeredBy: headName, registeredAt: nowIso });
    await EduSync.DB.saveTeacher({
      id: EduSync.CONFIG.uid('tch_adm'),
      userId: username,
      passwordHash: hash,
      passwordSalt: salt,
      name: headName,
      designation: 'School Quiz Admin',
      isSchoolAdmin: true,
      schoolCode,
      role: 'teacher',
      createdAt: nowIso
    });

    await setRegistrationFlag({ registered: true, schoolCode, schoolName, district, username, headName, registeredAt: nowIso });
    await setActiveSchoolCode(schoolCode);
    await EduSync.QUIZ.populateSchools();
    await EduSync.APP.updateActiveSchoolChip();
    document.getElementById('firstTimeHint')?.classList.add('hidden');

    lastCreatedUsername = username;
    document.getElementById('fConfName').textContent = schoolName;
    document.getElementById('fConfCode').textContent = schoolCode;
    document.getElementById('fConfUser').textContent = username;
    document.getElementById('frontPaneSignUp').classList.add('hidden');
    document.getElementById('frontSignupConfirm').classList.remove('hidden');
    document.getElementById('frontSignupForm')?.reset();
    EduSync.APP.toast(`School "${schoolName}" registered!`, 'success');
  }

  function goToSignInAfterSignup() {
    switchFrontAuthTab('signin');
    if (lastCreatedUsername) {
      document.getElementById('fLoginUserId').value = lastCreatedUsername;
      document.getElementById('fLoginPassword').focus();
    }
  }

  return {
    hashPassword,
    verifyPassword,
    getRegistrationFlag,
    getActiveSchoolCode,
    setActiveSchoolCode,
    switchActiveSchool,
    login,
    logout,
    lockTeacherAccess,
    isDashboardUnlocked,
    requestTeacherAction,
    closeTeacherVerifyModal,
    verifyTeacherPasswordSubmit,
    confirmAndLogout,
    goToStep2SignIn,
    openForgotPassword,
    closeForgotPassword,
    handleForgotPasswordSubmit,
    getUser,
    togglePwdVisibility,
    openSetupWizard,
    handleSetupSubmit,
    finishSetupToPortal,
    useDemoSchoolsMode,
    openResetSchoolModal,
    closeResetSchoolModal,
    handleResetSchoolSubmit,
    openLoginModal,
    closeLoginModal,
    quickFill,
    handleLoginSubmit,
    switchFrontAuthTab,
    updateFrontAuthCard,
    openMyDashboard,
    frontLogout,
    handleFrontLoginSubmit,
    handleFrontSignupSubmit,
    setSigninRoleHint,
    sanitizeLoginPwdInput,
    migrateStudentPinHashes,
    generateSetupCredentials,
    copySchoolSlip,
    printSchoolSlip,
    goToSignInAfterSignup
  };
})();
