/**
 * EduSync Hub — Application Bootstrap, Navigation, Network Monitor & PWA Registration
 */
window.EduSync = window.EduSync || {};

EduSync.APP = (function () {
  function toast(message, type = 'info') {
    const wrap = document.getElementById('toastContainer');
    if (!wrap) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.setAttribute('role', 'status');
    el.textContent = message;
    wrap.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, 3600);
  }

  function showView(viewId) {
    // Auto-lock Teacher Dashboard whenever entering Student Quiz, Submitted screen, or Auth screens.
    // Keep unlocked ONLY while the teacher is actively viewing teacher-view, admin-view, or a student report (result-view).
    if (['home-view', 'quiz-view', 'submitted-view', 'signin-view', 'setup-view'].includes(viewId)) {
      EduSync.AUTH?.lockTeacherAccess?.();
    }

    // Apply playful "QUIZ TIME" theme on Step 1, Step 2 & Step 3 landing screens
    document.body.classList.toggle('quiz-time-theme', ['setup-view', 'signin-view', 'home-view'].includes(viewId));
    // Apply rich indigo-purple gradient background on the active Live Quiz screen
    document.body.classList.toggle('quiz-live-theme', viewId === 'quiz-view');

    document.querySelectorAll('.view-section').forEach((sec) => {
      sec.classList.toggle('hidden', sec.id !== viewId);
    });
    updateHeaderAuthButton();
    if (viewId === 'home-view') {
      EduSync.QUIZ?.populateSchools?.().catch(() => {});
    }
  }

  function updateNetworkBadge() {
    const badge = document.getElementById('netStatusBadge');
    const text = document.getElementById('netStatusText');
    if (!badge || !text) return;
    const online = navigator.onLine;
    badge.className = `net-badge ${online ? 'online' : 'offline'}`;
    text.textContent = online ? 'Online Mode' : 'Offline Mode Active';
  }

  async function updateActiveSchoolChip() {
    const banner = document.getElementById('activeSchoolBanner');
    const lbl = document.getElementById('activeSchoolLabel');
    if (!banner || !lbl) return;
    const activeCode = await EduSync.AUTH.getActiveSchoolCode();
    if (!activeCode) {
      banner.classList.add('hidden');
      return;
    }
    const schools = await EduSync.DB.getSchools();
    const sc = schools.find((s) => s.schoolCode === activeCode);
    lbl.textContent = sc ? `${sc.schoolName} (${sc.schoolCode})` : activeCode;
    banner.classList.remove('hidden');
  }

  function updateHeaderAuthButton() {
    const btn = document.getElementById('headerAuthBtn');
    const logoutBtn = document.getElementById('headerLogoutBtn');
    const homeBtn = document.getElementById('headerHomeBtn');
    if (!btn) return;
    const user = EduSync.AUTH.getUser();
    const activeView = Array.from(document.querySelectorAll('.view-section')).find((s) => !s.classList.contains('hidden'))?.id || '';

    // Show "🏠 Home" button whenever signed in and away from the Home Page or active Live Quiz
    if (homeBtn) {
      const showHome = !!user && activeView !== 'home-view' && activeView !== 'quiz-view';
      homeBtn.classList.toggle('hidden', !showHome);
    }

    // Hide staff/logout controls strictly on Step 1 (Sign Up), Step 2 (Sign In), and active LIVE QUIZ
    if (activeView === 'setup-view' || activeView === 'signin-view' || activeView === 'quiz-view' || !user) {
      btn.classList.add('hidden');
      if (logoutBtn) logoutBtn.classList.add('hidden');
      return;
    }

    // Students logged in with their own ST_ID NEVER see Teacher Dashboard button; show safe Sign Out on home/submitted only
    if (user.role === 'student') {
      btn.classList.add('hidden');
      if (logoutBtn) {
        logoutBtn.classList.remove('hidden');
        logoutBtn.innerHTML = '<span>Sign Out</span>';
        logoutBtn.title = 'Sign out so next student can sign in';
        logoutBtn.onclick = () => EduSync.AUTH.confirmAndLogout();
      }
      return;
    }

    const inUnlockedDashboard = EduSync.AUTH.isDashboardUnlocked() && (activeView === 'teacher-view' || activeView === 'admin-view' || activeView === 'result-view');

    // Keep Logout strictly inside the unlocked Teacher/Admin Dashboard so students cannot log out
    if (logoutBtn) {
      logoutBtn.classList.toggle('hidden', !inUnlockedDashboard);
      logoutBtn.innerHTML = '<span>Switch School / Logout</span>';
      logoutBtn.onclick = () => EduSync.AUTH.requestTeacherAction('logout');
    }

    btn.classList.remove('hidden');
    btn.textContent = inUnlockedDashboard
      ? (user.role === 'admin' ? '🛠️ Admin Dashboard' : '📊 Teacher Dashboard')
      : '🔒 Teacher Dashboard';
    btn.onclick = () => EduSync.AUTH.requestTeacherAction('dashboard');
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    // Service Workers only run on http(s) or localhost (skip silently on file://)
    if (location.protocol !== 'http:' && location.protocol !== 'https:') {
      return;
    }
    navigator.serviceWorker.register('./sw.js')
      .then((reg) => {
        console.log('[PWA] Service Worker registered:', reg.scope);
        const swBadge = document.getElementById('swStatusText');
        if (swBadge) swBadge.textContent = 'PWA Offline Cache Ready';
      })
      .catch((err) => console.warn('[PWA] SW registration skipped:', err.message));
  }

  function bindBulkDropzone() {
    const zone = document.getElementById('bulkDropzone');
    const input = document.getElementById('bulkFileInput');
    if (!zone || !input) return;

    zone.addEventListener('click', () => input.click());
    zone.addEventListener('dragover', (e) => {
      e.preventDefault();
      zone.classList.add('dragover');
    });
    zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.classList.remove('dragover');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        EduSync.ADMIN.handleBulkUploadFile(e.dataTransfer.files[0]);
      }
    });
    input.addEventListener('change', () => {
      if (input.files && input.files[0]) {
        EduSync.ADMIN.handleBulkUploadFile(input.files[0]);
        input.value = '';
      }
    });
  }

  async function init() {
    // 1. Accessibility toolbar & inline SVG illustrations first for immediate visual polish
    EduSync.A11Y.init();
    EduSync.ILLUSTRATIONS?.mountAll?.();

    // 2. Network badge & auto-sync when connectivity returns
    updateNetworkBadge();
    window.addEventListener('online', () => {
      updateNetworkBadge();
      toast('Back Online — syncing records & checking Question Bank version...', 'success');
      EduSync.SYNC.flushQueue().catch(() => {});
      EduSync.SYNC.checkAndSyncQuestionBank(true).catch(() => {});
    });
    window.addEventListener('offline', () => {
      updateNetworkBadge();
      toast('Offline Mode Active — quizzes & storage keep working uninterrupted!', 'warn');
    });

    // 3. Initialize IndexedDB (or localStorage fallback) & seed data
    const engine = await EduSync.DB.init();
    await EduSync.AUTH.migrateStudentPinHashes?.();
    const engEl = document.getElementById('storageEngineText');
    if (engEl) engEl.textContent = `Storage: ${engine}`;

    // 4. Initialize Student Quiz UI & populate schools
    await EduSync.QUIZ.init();
    await updateActiveSchoolChip();
    updateHeaderAuthButton();
    bindBulkDropzone();

    // 5. Strict Sequential 3-Step Flow:
    //    Step 1: No school registered in localStorage -> ONLY show Sign Up card
    //    Step 2: Registered, not logged in            -> ONLY show Sign In card
    //    Step 3: Signed in                            -> Unlock Student Quiz card (school locked)
    let lsRegFlag = null;
    try { lsRegFlag = localStorage.getItem('edusync_school_registered'); } catch (e) {}
    const regFlag = lsRegFlag ? JSON.parse(lsRegFlag) : await EduSync.AUTH.getRegistrationFlag();
    const sessionUser = EduSync.AUTH.getUser();

    if (!regFlag) {
      EduSync.AUTH.openSetupWizard(false);
    } else if (!sessionUser) {
      EduSync.AUTH.goToStep2SignIn(false);
    } else {
      showView('home-view');
    }

    // 6. Register Service Worker for full PWA offline caching
    registerServiceWorker();

    // 6b. Flush pending sync queue & silently check central server for newer Question Bank version when online
    if (navigator.onLine) {
      EduSync.SYNC.flushQueue().catch(() => {});
      setTimeout(() => {
        EduSync.SYNC.checkAndSyncQuestionBank(true).catch(() => {});
      }, 1500);
    }

    // 7. Close modals on Escape key
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.getElementById('login-modal')?.classList.add('hidden');
        document.getElementById('question-modal')?.classList.add('hidden');
        document.getElementById('reset-school-modal')?.classList.add('hidden');
        EduSync.AUTH.closeTeacherVerifyModal();
      }
    });
  }

  async function goHome() {
    const activeView = Array.from(document.querySelectorAll('.view-section')).find((s) => !s.classList.contains('hidden'))?.id || '';
    if (activeView === 'quiz-view') {
      EduSync.QUIZ?.confirmQuitQuiz?.();
      return;
    }
    const user = EduSync.AUTH.getUser();
    if (user) {
      showView('home-view');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    let lsRegFlag = null;
    try { lsRegFlag = localStorage.getItem('edusync_school_registered'); } catch (e) {}
    const regFlag = lsRegFlag ? JSON.parse(lsRegFlag) : await EduSync.AUTH.getRegistrationFlag();
    if (regFlag) {
      EduSync.AUTH.goToStep2SignIn(false);
    } else {
      EduSync.AUTH.openSetupWizard(false);
    }
  }

  return {
    init,
    toast,
    showView,
    goHome,
    updateHeaderAuthButton,
    updateActiveSchoolChip
  };
})();

document.addEventListener('DOMContentLoaded', () => {
  EduSync.APP.init();
});
