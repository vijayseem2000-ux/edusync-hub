/**
 * EduSync Hub — UDL & CWSN Accessibility Manager + Smart Punjabi/Hindi/English Read Aloud
 *  Playback Priority for Read Aloud:
 *    1. Pre-generated local `.wav` file (`audio/{question.id}_{lang}.wav`) — instant & offline
 *    2. Online Indic Parler-TTS (`ai4bharat/indic-parler-tts`: Gurpreet/Divya/Mary) when online
 *       with in-memory caching and timeout guard
 *    3. Browser Web Speech API (`speechSynthesis`) with:
 *       - Smart voice fallback (`pa-IN` -> `hi-IN` -> `en-IN` -> default)
 *       - AUTOMATIC Gurmukhi-to-Devanagari transliteration when a Punjabi (`pa`) voice is missing
 *         so Hindi voices (`Google हिन्दी` / `Microsoft Swara/Kalpana/Hemant`) ALWAYS speak
 *         Punjabi questions clearly instead of staying silent!
 */
window.EduSync = window.EduSync || {};

EduSync.A11Y = (function () {
  const PREFS_KEY = 'edusync_v3_a11y_prefs';
  const PARLER_TIMEOUT_MS = 14000;

  let state = {
    fontScale: 1,
    highContrast: false,
    dyslexia: false,
    autoRead: false
  };

  let voices = [];
  let fallbackNotifiedFor = {};
  let activeSpeakBtn = null;
  let activeSpeakBtnOrigText = '';
  let activeHighlightEl = null;

  let isSpeaking = false;
  let isPaused = false;
  let activeAudio = null;
  let activeMode = null; // 'audio' | 'tts' | null
  let playToken = 0;

  // In-memory cache of generated Indic Parler-TTS audio URLs (avoids re-fetching same question)
  const parlerCache = new Map();

  // ---------- Gurmukhi (U+0A00–U+0A7F) -> Devanagari (U+0900–U+097F) Transliterator ----------
  // Lets Hindi voices read Punjabi clearly offline when Windows/Chrome lacks a native `pa-IN` voice.
  const GUR_TO_DEV_SPECIAL = {
    '\u0A01': '\u0901', // Adak Bindi -> Chandrabindu
    '\u0A02': '\u0902', // Bindi -> Anusvara
    '\u0A03': '\u0903', // Visarga
    '\u0A3C': '\u093C', // Nukta
    '\u0A4D': '\u094D', // Virama
    '\u0A59': '\u0959', // Khha -> ख़
    '\u0A5A': '\u095A', // Ghha -> ग़
    '\u0A5B': '\u095B', // Za -> ज़
    '\u0A5C': '\u095C', // Rra -> ड़
    '\u0A5E': '\u095E', // Fa -> फ़
    '\u0A70': '\u0902', // Tippi -> Anusvara
    '\u0A72': '\u0907', // Iri carrier -> इ
    '\u0A73': '\u0909'  // Ura carrier -> उ
  };

  function isGurmukhiText(str) {
    return /[\u0A00-\u0A7F]/.test(String(str || ''));
  }

  function gurmukhiToDevanagari(input) {
    const s = String(input || '');
    if (!isGurmukhiText(s)) return s;

    // Normalize precomposed nukta consonants & common Ura/Iri vowel combos first
    let normalized = s
      .replace(/\u0A72\u0A3F/g, '\u0907') // ਇ -> इ
      .replace(/\u0A72\u0A40/g, '\u0908') // ਈ -> ई
      .replace(/\u0A72\u0A47/g, '\u090F') // ਏ -> ए
      .replace(/\u0A73\u0A41/g, '\u0909') // ਉ -> उ
      .replace(/\u0A73\u0A42/g, '\u090A') // ਊ -> ऊ
      .replace(/\u0A73\u0A4B/g, '\u0913') // ਓ -> ओ
      .replace(/\u0A38\u0A3C/g, '\u0936') // ਸ + nukta (ਸ਼) -> श
      .replace(/\u0A16\u0A3C/g, '\u0959') // ਖ + nukta -> ख़
      .replace(/\u0A17\u0A3C/g, '\u095A') // ਗ + nukta -> ग़
      .replace(/\u0A1C\u0A3C/g, '\u095B') // ਜ + nukta -> ज़
      .replace(/\u0A2B\u0A3C/g, '\u095E') // ਫ + nukta -> फ़
      .replace(/\u0A32\u0A3C/g, '\u0933'); // ਲ + nukta -> ळ

    let out = '';
    for (let i = 0; i < normalized.length; i++) {
      const ch = normalized[i];
      const code = normalized.charCodeAt(i);

      // Gurmukhi Addak (ੱ, U+0A71) doubles the following consonant via virama
      if (code === 0x0A71) {
        const nextCode = normalized.charCodeAt(i + 1);
        if (nextCode >= 0x0A15 && nextCode <= 0x0A39) {
          out += String.fromCharCode(nextCode - 0x0100) + '\u094D';
        }
        continue;
      }

      if (GUR_TO_DEV_SPECIAL[ch]) {
        out += GUR_TO_DEV_SPECIAL[ch];
        continue;
      }

      // Gurmukhi digits ੦–੯ -> ASCII digits 0–9 for reliable speech
      if (code >= 0x0A66 && code <= 0x0A6F) {
        out += String(code - 0x0A66);
        continue;
      }

      // Parallel Unicode block shift (U+0A05..U+0A4C -> U+0905..U+094C)
      if ((code >= 0x0A05 && code <= 0x0A39) || (code >= 0x0A3E && code <= 0x0A4C)) {
        out += String.fromCharCode(code - 0x0100);
        continue;
      }

      out += ch;
    }

    return out;
  }

  // ---------- Browser Voices ----------
  function loadVoices() {
    if (!('speechSynthesis' in window)) return;
    try {
      const list = window.speechSynthesis.getVoices();
      if (list && list.length) voices = list;
    } catch (e) {}
  }

  function initVoices() {
    loadVoices();
    if ('speechSynthesis' in window) {
      if (typeof window.speechSynthesis.onvoiceschanged !== 'undefined') {
        window.speechSynthesis.onvoiceschanged = loadVoices;
      }
      setTimeout(loadVoices, 400);
      setTimeout(loadVoices, 1500);
    }
  }

  function hasNativePunjabiVoice() {
    loadVoices();
    const norm = (s) => String(s || '').toLowerCase().replace('_', '-');
    return voices.some((v) => norm(v.lang) === 'pa-in' || norm(v.lang).startsWith('pa-') || norm(v.lang) === 'pa');
  }

  function pickVoice(langCode = 'en-IN') {
    loadVoices();
    if (!voices.length) return { voice: null, fallback: false, usedLang: langCode, isHindiForPunjabi: false };

    const norm = (s) => String(s || '').toLowerCase().replace('_', '-');
    const target = norm(langCode);
    const base = target.split('-')[0];

    // 1. Exact match (e.g., pa-in, hi-in, en-in)
    let match = voices.find((v) => norm(v.lang) === target);
    if (match) return { voice: match, fallback: false, usedLang: match.lang, isHindiForPunjabi: false };

    // 2. Prefix match (e.g., pa, hi, en)
    match = voices.find((v) => norm(v.lang).startsWith(base + '-') || norm(v.lang) === base);
    if (match) return { voice: match, fallback: false, usedLang: match.lang, isHindiForPunjabi: false };

    // 3. Punjabi missing -> Hindi voice + Gurmukhi-to-Devanagari transliteration
    if (base === 'pa') {
      match = voices.find((v) => norm(v.lang) === 'hi-in') || voices.find((v) => norm(v.lang).startsWith('hi'));
      if (match) {
        return {
          voice: match,
          fallback: true,
          usedLang: match.lang,
          isHindiForPunjabi: true,
          note: 'No native Punjabi voice on this PC — reading Punjabi clearly using Hindi voice.'
        };
      }
    }

    // 4. Fall back to Indian English or any English voice
    match = voices.find((v) => norm(v.lang) === 'en-in') || voices.find((v) => norm(v.lang).startsWith('en'));
    if (match) {
      return {
        voice: match,
        fallback: true,
        usedLang: match.lang,
        isHindiForPunjabi: false,
        note: `${langCode} voice unavailable — using ${match.lang} fallback.`
      };
    }

    // 5. Final fallback: system default voice
    const def = voices.find((v) => v.default) || voices[0];
    return {
      voice: def,
      fallback: true,
      usedLang: def.lang,
      isHindiForPunjabi: false,
      note: `Using default system voice (${def.name}).`
    };
  }

  function langShortName(langCode) {
    const b = String(langCode || '').toLowerCase().slice(0, 2);
    if (b === 'pa') return 'Punjabi';
    if (b === 'hi') return 'Hindi';
    return 'English';
  }

  function shortLangCode(langCode) {
    const b = String(langCode || '').toLowerCase().slice(0, 2);
    if (b === 'pa' || b === 'hi' || b === 'en') return b;
    return 'en';
  }

  function updateSpeechControlsUI(statusText = '') {
    const stopBtn = document.getElementById('a11yStopSpeechBtn');
    const pauseBtn = document.getElementById('a11yPauseSpeechBtn');
    const statusEl = document.getElementById('a11ySpeechStatus');

    if (stopBtn) stopBtn.classList.toggle('hidden', !isSpeaking);
    if (pauseBtn) {
      pauseBtn.classList.toggle('hidden', !isSpeaking || !activeMode);
      pauseBtn.textContent = isPaused ? '▶ Resume' : '⏸ Pause';
      pauseBtn.title = isPaused ? 'Resume Read Aloud' : 'Pause Read Aloud';
    }
    if (statusEl) {
      if (isSpeaking && statusText) {
        statusEl.textContent = statusText;
        statusEl.classList.remove('hidden');
      } else {
        statusEl.classList.add('hidden');
        statusEl.textContent = '';
      }
    }
  }

  function clearHighlights() {
    if (activeSpeakBtn) {
      activeSpeakBtn.classList.remove('speaking');
      if (activeSpeakBtnOrigText) activeSpeakBtn.textContent = activeSpeakBtnOrigText;
      activeSpeakBtn = null;
      activeSpeakBtnOrigText = '';
    }
    if (activeHighlightEl) {
      activeHighlightEl.classList.remove('is-reading');
      activeHighlightEl = null;
    }
  }

  function stopSpeaking() {
    playToken++;
    isSpeaking = false;
    isPaused = false;
    activeMode = null;
    if (activeAudio) {
      try {
        activeAudio.onended = null;
        activeAudio.onerror = null;
        activeAudio.pause();
        activeAudio.currentTime = 0;
        activeAudio.src = '';
      } catch (e) {}
      activeAudio = null;
    }
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
    clearHighlights();
    updateSpeechControlsUI('');
  }

  function togglePause() {
    if (!isSpeaking) return;
    if (!isPaused) {
      isPaused = true;
      if (activeMode === 'audio' && activeAudio) {
        try { activeAudio.pause(); } catch (e) {}
      } else if ('speechSynthesis' in window) {
        try { window.speechSynthesis.pause(); } catch (e) {}
      }
      updateSpeechControlsUI('⏸ Paused');
    } else {
      isPaused = false;
      if (activeMode === 'audio' && activeAudio) {
        try { activeAudio.play().catch(() => {}); } catch (e) {}
      } else if ('speechSynthesis' in window) {
        try { window.speechSynthesis.resume(); } catch (e) {}
      }
      updateSpeechControlsUI('🔊 Reading…');
    }
  }

  function playWithSpeechSynthesis(cleanText, langCode, myToken, finish) {
    if (myToken !== playToken) return;
    if (!('speechSynthesis' in window)) {
      EduSync.APP.toast('Text-to-Speech is not supported on this browser.', 'warn');
      finish();
      return;
    }

    activeMode = 'tts';
    const picked = pickVoice(langCode);

    // Crucial fix for silent Punjabi on Windows/Chrome:
    // If no native `pa-IN` voice exists, transliterate Gurmukhi -> Devanagari so `hi-IN` speaks it clearly!
    let textToSpeak = cleanText;
    let utteranceLang = (picked.voice && picked.voice.lang) ? picked.voice.lang : langCode;
    if (shortLangCode(langCode) === 'pa' && (picked.isHindiForPunjabi || (!hasNativePunjabiVoice() && isGurmukhiText(cleanText)))) {
      textToSpeak = gurmukhiToDevanagari(cleanText);
      if (picked.voice && picked.voice.lang && picked.voice.lang.toLowerCase().startsWith('hi')) {
        utteranceLang = picked.voice.lang;
      } else {
        utteranceLang = 'hi-IN';
      }
    }

    const utterance = new SpeechSynthesisUtterance(textToSpeak);
    if (picked.voice) utterance.voice = picked.voice;
    utterance.lang = utteranceLang;
    utterance.rate = state.dyslexia ? 0.85 : 0.92;
    utterance.pitch = 1;

    if (picked.fallback && picked.note && !fallbackNotifiedFor[langCode]) {
      fallbackNotifiedFor[langCode] = true;
      EduSync.APP.toast(picked.note, 'info');
    }

    utterance.onend = () => { if (myToken === playToken) finish(); };
    utterance.onerror = () => { if (myToken === playToken) finish(); };

    try {
      // Chrome bug fix: ensure engine isn't stuck paused before speaking
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
    } catch (e) {
      finish();
    }
  }

  function playAudioUrl(url, myToken, onSuccessEnd, onFail) {
    try {
      const audio = new Audio(url);
      activeAudio = audio;
      activeMode = 'audio';
      audio.onended = () => { if (myToken === playToken) onSuccessEnd(); };
      audio.onerror = () => { if (myToken === playToken) onFail(); };

      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch((err) => {
          if (myToken !== playToken) return;
          if (err && err.name === 'AbortError') return;
          onFail();
        });
      }
    } catch (e) {
      onFail();
    }
  }

  async function tryIndicParlerOnline(cleanText, langShort, myToken, btnEl, finish, fallbackTTS) {
    // Only invoke live Indic Parler-TTS automatically for Punjabi when online & no native `pa-IN` voice,
    // OR when explicitly cached already.
    const cacheKey = `${langShort}::${cleanText}`;
    if (parlerCache.has(cacheKey)) {
      updateSpeechControlsUI(`🔊 Reading in ${langShortName(langShort)} (AI)…`);
      playAudioUrl(parlerCache.get(cacheKey), myToken, finish, fallbackTTS);
      return true;
    }

    if (langShort !== 'pa' || !navigator.onLine || typeof window.getIndicParlerAudioUrl !== 'function') {
      return false;
    }

    const waitLbl = '⏳ Loading Punjabi AI voice…';
    if (btnEl && myToken === playToken) btnEl.textContent = waitLbl;
    updateSpeechControlsUI(waitLbl);

    try {
      const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), PARLER_TIMEOUT_MS));
      const url = await Promise.race([
        window.getIndicParlerAudioUrl(cleanText, 'pa'),
        timeoutPromise
      ]);
      if (myToken !== playToken) return true;
      parlerCache.set(cacheKey, url);
      if (btnEl) btnEl.textContent = '🔊 Reading in Punjabi…';
      updateSpeechControlsUI('🔊 Reading in Punjabi (AI)…');
      playAudioUrl(url, myToken, finish, fallbackTTS);
      return true;
    } catch (e) {
      if (myToken !== playToken) return true;
      if (btnEl) btnEl.textContent = '🔊 Reading in Punjabi…';
      return false;
    }
  }

  /**
   * Plays: 1) Local `.wav` (`audio/{id}_{lang}.wav`)
   *        2) Online Indic Parler-TTS for Punjabi (cached)
   *        3) Browser Web Speech API (with automatic Gurmukhi->Devanagari transliteration for Hindi voices!)
   */
  function speak(text, langCode = 'en-IN', btnEl = null, highlightEl = null, audioSrc = null) {
    const cleanText = String(text || '').replace(/\s+/g, ' ').trim();
    if (!cleanText && !audioSrc) return;

    // Clicking the same active button again acts as Stop
    if (isSpeaking && btnEl && btnEl === activeSpeakBtn) {
      stopSpeaking();
      return;
    }

    stopSpeaking();
    const myToken = ++playToken;
    isSpeaking = true;
    isPaused = false;

    const langShort = shortLangCode(langCode);
    const label = `Reading in ${langShortName(langCode)}…`;
    if (btnEl) {
      activeSpeakBtn = btnEl;
      activeSpeakBtnOrigText = btnEl.textContent;
      btnEl.classList.add('speaking');
      btnEl.textContent = `🔊 ${label}`;
    }
    if (highlightEl) {
      activeHighlightEl = highlightEl;
      activeHighlightEl.classList.add('is-reading');
    }
    updateSpeechControlsUI(`🔊 ${label}`);

    const finish = () => {
      if (myToken !== playToken) return;
      isSpeaking = false;
      isPaused = false;
      activeMode = null;
      if (activeAudio) {
        try {
          activeAudio.onended = null;
          activeAudio.onerror = null;
        } catch (e) {}
        activeAudio = null;
      }
      clearHighlights();
      updateSpeechControlsUI('');
    };

    const fallbackToBrowserTTS = () => {
      if (myToken !== playToken) return;
      if (activeAudio) {
        try {
          activeAudio.onended = null;
          activeAudio.onerror = null;
          activeAudio.pause();
        } catch (e) {}
        activeAudio = null;
      }
      updateSpeechControlsUI(`🔊 ${label}`);
      playWithSpeechSynthesis(cleanText, langCode, myToken, finish);
    };

    const fallbackAfterLocalWav = async () => {
      if (myToken !== playToken) return;
      if (activeAudio) {
        try { activeAudio.onended = null; activeAudio.onerror = null; activeAudio.pause(); } catch (e) {}
        activeAudio = null;
      }
      const handledByParler = await tryIndicParlerOnline(cleanText, langShort, myToken, btnEl, finish, fallbackToBrowserTTS);
      if (!handledByParler && myToken === playToken) {
        fallbackToBrowserTTS();
      }
    };

    // 1. Try pre-generated local Indic Parler-TTS `.wav` file first
    if (audioSrc) {
      playAudioUrl(audioSrc, myToken, finish, fallbackAfterLocalWav);
      return;
    }

    // 2. Otherwise try online Indic Parler-TTS (for Punjabi) -> browser Web Speech API
    fallbackAfterLocalWav();
  }

  // ---------- Preferences ----------
  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(state)); } catch (e) {}
  }

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        state = {
          fontScale: typeof parsed.fontScale === 'number' ? parsed.fontScale : 1,
          highContrast: !!parsed.highContrast,
          dyslexia: !!parsed.dyslexia,
          autoRead: !!parsed.autoRead
        };
      }
    } catch (e) {}
  }

  function applyUI() {
    document.documentElement.style.setProperty('--font-scale', state.fontScale.toFixed(2));
    document.body.classList.toggle('high-contrast', !!state.highContrast);
    document.body.classList.toggle('dyslexia-mode', !!state.dyslexia);

    const scaleEl = document.getElementById('a11yScaleReadout');
    if (scaleEl) scaleEl.textContent = `${Math.round(state.fontScale * 100)}%`;

    const hcBtn = document.getElementById('a11yContrastBtn');
    if (hcBtn) {
      hcBtn.classList.toggle('active', !!state.highContrast);
      hcBtn.setAttribute('aria-pressed', String(!!state.highContrast));
    }

    const dysBtn = document.getElementById('a11yDyslexiaBtn');
    if (dysBtn) {
      dysBtn.classList.toggle('active', !!state.dyslexia);
      dysBtn.setAttribute('aria-pressed', String(!!state.dyslexia));
    }

    const ttsBtn = document.getElementById('a11yTtsBtn');
    if (ttsBtn) {
      ttsBtn.classList.toggle('tts-on', !!state.autoRead);
      ttsBtn.textContent = state.autoRead ? '🔊 Auto Read-Aloud: ON' : '🔊 Auto Read-Aloud: OFF';
      ttsBtn.setAttribute('aria-pressed', String(!!state.autoRead));
    }
  }

  function adjustFont(delta) {
    state.fontScale = Math.min(1.45, Math.max(0.85, Number((state.fontScale + delta).toFixed(2))));
    savePrefs();
    applyUI();
  }

  function resetFont() {
    state.fontScale = 1;
    savePrefs();
    applyUI();
  }

  function toggleContrast() {
    state.highContrast = !state.highContrast;
    savePrefs();
    applyUI();
    EduSync.APP.toast(state.highContrast ? 'High Contrast Mode Enabled' : 'Standard Theme Restored', 'info');
  }

  function toggleDyslexia() {
    state.dyslexia = !state.dyslexia;
    savePrefs();
    applyUI();
    EduSync.APP.toast(state.dyslexia ? 'Dyslexia-Friendly Font & Spacing ON' : 'Standard Typography Restored', 'info');
  }

  function toggleAutoRead(forceVal) {
    state.autoRead = typeof forceVal === 'boolean' ? forceVal : !state.autoRead;
    if (!state.autoRead) stopSpeaking();
    savePrefs();
    applyUI();
    EduSync.APP.toast(state.autoRead ? 'Audio Read-Aloud Enabled for Questions' : 'Audio Read-Aloud Turned OFF', 'info');
  }

  function applyCwsnDefaults() {
    if (state.fontScale < 1.1) state.fontScale = 1.1;
    state.autoRead = true;
    savePrefs();
    applyUI();
  }

  function init() {
    loadPrefs();
    applyUI();
    initVoices();
  }

  return {
    init,
    speak,
    stopSpeaking,
    togglePause,
    gurmukhiToDevanagari,
    adjustFont,
    resetFont,
    toggleContrast,
    toggleDyslexia,
    toggleAutoRead,
    applyCwsnDefaults,
    isAutoRead: () => !!state.autoRead,
    getVoiceCount: () => voices.length
  };
})();
