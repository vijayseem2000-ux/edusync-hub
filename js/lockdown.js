/**
 * EduSync Hub — Exam Lockdown & Anti-Tab-Switching Mode
 *  - Automatically enters Fullscreen on Quiz Start (and exits cleanly on submit/stop)
 *  - Debounced Tab Switch / Window Blur detection (`visibilitychange` & `blur`)
 *  - Auto-submits quiz on 3rd violation as "Auto-Submitted (Tab Switch Violation)"
 *  - Blocks right-click, copy/cut on quiz text, and common DevTools/new-tab shortcuts
 *  - CWSN & Accessibility Safe: Web Speech API, A-/A+, High Contrast, keyboard navigation
 *    and option clicks never trigger false violations.
 */
window.EduSync = window.EduSync || {};

EduSync.LOCKDOWN = (function () {
  const MAX_VIOLATIONS = 3;
  const DEBOUNCE_MS = 1200;

  let active = false;
  let tabSwitchCount = 0;
  let lastViolationAt = 0;
  let ignoreBlurUntil = 0;
  let onViolationLimitCallback = null;
  let shortcutToastShownAt = 0;

  function suppressBlurBriefly(ms = 900) {
    ignoreBlurUntil = Math.max(ignoreBlurUntil, Date.now() + ms);
  }

  function showWarningModal(count) {
    const modal = document.getElementById('lockdown-warn-modal');
    const title = document.getElementById('lockdownWarnTitle');
    const msg = document.getElementById('lockdownWarnMsg');
    if (title) title.textContent = `⚠ Warning (${count}/${MAX_VIOLATIONS})`;
    if (msg) {
      msg.textContent = `Warning (${count}/${MAX_VIOLATIONS}): Switching tabs or leaving the quiz screen is not allowed! ${MAX_VIOLATIONS - count} warning(s) remaining before automatic submission.`;
    }
    if (modal) modal.classList.remove('hidden');
  }

  function hideWarningModal() {
    document.getElementById('lockdown-warn-modal')?.classList.add('hidden');
  }

  function recordViolation() {
    if (!active) return;
    const now = Date.now();
    // Ignore rapid duplicate events (e.g., blur + visibilitychange firing together)
    if (now - lastViolationAt < DEBOUNCE_MS) return;
    lastViolationAt = now;

    tabSwitchCount++;
    updateLiveBadge();

    if (tabSwitchCount >= MAX_VIOLATIONS) {
      hideWarningModal();
      if (typeof onViolationLimitCallback === 'function') {
        onViolationLimitCallback();
      }
      return;
    }

    showWarningModal(tabSwitchCount);
  }

  function updateLiveBadge() {
    const badge = document.getElementById('quizLockdownBadge');
    if (!badge) return;
    if (tabSwitchCount === 0) {
      badge.className = 'badge badge-emerald';
      badge.textContent = '🛡 Lockdown Active (0/3)';
    } else if (tabSwitchCount < MAX_VIOLATIONS) {
      badge.className = 'badge badge-amber';
      badge.textContent = `⚠ Warnings: ${tabSwitchCount}/${MAX_VIOLATIONS}`;
    } else {
      badge.className = 'badge badge-red';
      badge.textContent = `⛔ Violation (${tabSwitchCount}/${MAX_VIOLATIONS})`;
    }
  }

  // ---------- Event Handlers ----------
  function onVisibilityChange() {
    if (!active) return;
    if (document.hidden || document.visibilityState === 'hidden') {
      recordViolation();
    }
  }

  function onWindowBlur() {
    if (!active) return;
    if (Date.now() < ignoreBlurUntil) return;
    // Do not penalize focus moves within the app itself (Accessibility Toolbar, TTS, selects)
    if (document.hasFocus && document.hasFocus()) return;
    recordViolation();
  }

  function onContextMenu(ev) {
    if (!active) return;
    ev.preventDefault();
  }

  function onCopyCut(ev) {
    if (!active) return;
    const tag = (ev.target && ev.target.tagName) ? ev.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea') return;
    ev.preventDefault();
  }

  function notifyShortcutBlocked() {
    const now = Date.now();
    if (now - shortcutToastShownAt > 2500) {
      shortcutToastShownAt = now;
      EduSync.APP.toast('Shortcuts & copy/paste are disabled during the live exam.', 'warn');
    }
  }

  function onKeyDown(ev) {
    if (!active) return;
    const key = String(ev.key || '').toLowerCase();
    const ctrlOrMeta = ev.ctrlKey || ev.metaKey;
    const tag = (ev.target && ev.target.tagName) ? ev.target.tagName.toLowerCase() : '';
    const isEditable = tag === 'input' || tag === 'textarea';

    if (
      ev.key === 'F12'
      || (ctrlOrMeta && ev.shiftKey && ['i', 'j', 'c'].includes(key))
      || (ctrlOrMeta && ['t', 'n', 'u'].includes(key))
      || (ctrlOrMeta && ['c', 'v', 'x'].includes(key) && !isEditable)
    ) {
      ev.preventDefault();
      ev.stopPropagation();
      notifyShortcutBlocked();
    }
  }

  function isInFullscreen() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement);
  }

  function enterFullscreen() {
    const el = document.documentElement;
    suppressBlurBriefly(1200);
    try {
      if (el.requestFullscreen) return el.requestFullscreen().catch(() => {});
      if (el.webkitRequestFullscreen) return el.webkitRequestFullscreen();
      if (el.msRequestFullscreen) return el.msRequestFullscreen();
    } catch (e) {}
  }

  function exitFullscreenSafely() {
    try {
      if (isInFullscreen()) {
        if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      }
    } catch (e) {}
  }

  // ---------- Public API ----------
  function start(onMaxViolations) {
    stop(true);
    active = true;
    tabSwitchCount = 0;
    lastViolationAt = 0;
    ignoreBlurUntil = 0;
    onViolationLimitCallback = onMaxViolations || null;

    document.body.classList.add('exam-lockdown');
    updateLiveBadge();

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('copy', onCopyCut);
    document.addEventListener('cut', onCopyCut);
    document.addEventListener('keydown', onKeyDown, true);

    // Ensure fullscreen is active (no-op if already entered during the click gesture)
    if (!isInFullscreen()) enterFullscreen();
  }

  function stop(keepFullscreen = false) {
    active = false;
    onViolationLimitCallback = null;
    document.body.classList.remove('exam-lockdown');

    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('blur', onWindowBlur);
    document.removeEventListener('contextmenu', onContextMenu);
    document.removeEventListener('copy', onCopyCut);
    document.removeEventListener('cut', onCopyCut);
    document.removeEventListener('keydown', onKeyDown, true);

    hideWarningModal();
    if (!keepFullscreen) exitFullscreenSafely();
  }

  function dismissWarningAndResume() {
    suppressBlurBriefly(800);
    hideWarningModal();
  }

  function getReport(wasAutoViolation = false) {
    let status = 'Clean';
    if (wasAutoViolation || tabSwitchCount >= MAX_VIOLATIONS) {
      status = 'Auto-Submitted - Violation';
    } else if (tabSwitchCount > 0) {
      status = 'Warning';
    }
    return {
      tabSwitchCount,
      fullscreenExits: 0,
      lockdownStatus: status
    };
  }

  return {
    start,
    stop,
    enterFullscreen,
    dismissWarningAndResume,
    suppressBlurBriefly,
    getReport,
    isActive: () => active,
    MAX_VIOLATIONS
  };
})();
