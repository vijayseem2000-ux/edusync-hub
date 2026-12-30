/**
 * EduSync Hub — Playful "QUIZ TIME" Inline SVG Art & Floating Accents
 * 100% self-contained copyright-free inline SVGs (works completely offline):
 *   - Rocket, Giant Pencil, Timer Clock, Golden Stars
 *   - Inclusive Student Scene (wheelchair + Read-Aloud headphones, books, tablet, grad cap)
 */
window.EduSync = window.EduSync || {};

EduSync.ILLUSTRATIONS = (function () {
  const QUIZ_TIME_SVG = `
<svg class="qt-decor-svg" viewBox="0 0 540 360" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Playful Quiz Time illustration with inclusive students, rocket, giant pencil, timer clock, and golden stars">
  <defs>
    <linearGradient id="qtGold" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fff07c"/>
      <stop offset="55%" stop-color="#ffdf3c"/>
      <stop offset="100%" stop-color="#f59e0b"/>
    </linearGradient>
    <linearGradient id="qtMint" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#34d399"/>
      <stop offset="100%" stop-color="#059669"/>
    </linearGradient>
    <linearGradient id="qtSky" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#60a5fa"/>
      <stop offset="100%" stop-color="#2563eb"/>
    </linearGradient>
    <linearGradient id="qtCoral" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fb7185"/>
      <stop offset="100%" stop-color="#e11d48"/>
    </linearGradient>
  </defs>

  <!-- Soft translucent purple glow orb behind students -->
  <circle cx="270" cy="212" r="142" fill="rgba(255,255,255,0.08)"/>
  <circle cx="270" cy="212" r="108" fill="rgba(250,204,21,0.12)"/>
  <ellipse cx="270" cy="322" rx="195" ry="18" fill="rgba(15,10,48,0.38)"/>

  <!-- Floating Rocket (top left) -->
  <g class="edu-float edu-float-1" transform="translate(36, 38) rotate(-26 40 50)">
    <!-- Flame -->
    <path d="M27 88 Q36 116 45 88 Z" fill="#f97316"/>
    <path d="M31 88 Q36 105 41 88 Z" fill="#fef08a"/>
    <!-- Fins -->
    <path d="M18 62 L6 80 L22 76 Z" fill="url(#qtCoral)"/>
    <path d="M54 62 L66 80 L50 76 Z" fill="url(#qtCoral)"/>
    <!-- Body -->
    <path d="M36 6 C18 24 18 54 20 82 L52 82 C54 54 54 24 36 6 Z" fill="#f8fafc" stroke="#1e1b4b" stroke-width="3"/>
    <path d="M36 6 C26 16 22 25 21 32 L51 32 C50 25 46 16 36 6 Z" fill="url(#qtCoral)" stroke="#1e1b4b" stroke-width="2.5"/>
    <!-- Window -->
    <circle cx="36" cy="50" r="10" fill="#38bdf8" stroke="#1e1b4b" stroke-width="3"/>
    <circle cx="33" cy="47" r="3" fill="#e0f2fe"/>
    <rect x="25" y="82" width="22" height="7" rx="3" fill="#334155"/>
  </g>

  <!-- Giant Playful Pencil (top right) -->
  <g class="edu-float edu-float-2" transform="translate(422, 26) rotate(32 45 65)">
    <rect x="24" y="8" width="26" height="14" rx="5" fill="#fb7185" stroke="#1e1b4b" stroke-width="3"/>
    <rect x="24" y="20" width="26" height="9" rx="2" fill="#e2e8f0" stroke="#1e1b4b" stroke-width="2.5"/>
    <rect x="24" y="29" width="26" height="68" fill="url(#qtGold)" stroke="#1e1b4b" stroke-width="3"/>
    <line x1="33" y1="29" x2="33" y2="97" stroke="#f59e0b" stroke-width="2.5"/>
    <line x1="41" y1="29" x2="41" y2="97" stroke="#f59e0b" stroke-width="2.5"/>
    <polygon points="24,97 50,97 37,124" fill="#fde68a" stroke="#1e1b4b" stroke-width="3" stroke-linejoin="round"/>
    <polygon points="32.5,114 41.5,114 37,124" fill="#1e1b4b"/>
  </g>

  <!-- Timer Clock Icon Badge (lower left) -->
  <g class="edu-float edu-float-3" transform="translate(28, 224)">
    <rect x="20" y="0" width="18" height="6" rx="3" fill="url(#qtGold)" stroke="#1e1b4b" stroke-width="2.5"/>
    <circle cx="29" cy="34" r="26" fill="#ffffff" stroke="#1e1b4b" stroke-width="3.5"/>
    <circle cx="29" cy="34" r="20" fill="#fef9c3"/>
    <line x1="29" y1="34" x2="29" y2="20" stroke="#1e1b4b" stroke-width="3.2" stroke-linecap="round"/>
    <line x1="29" y1="34" x2="41" y2="38" stroke="#e11d48" stroke-width="3" stroke-linecap="round"/>
    <circle cx="29" cy="34" r="3" fill="#1e1b4b"/>
  </g>

  <!-- Golden Stars & Sparkles -->
  <g class="edu-float edu-float-4">
    <path d="M162 42 L167 54 L180 55 L170 64 L173 77 L162 70 L151 77 L154 64 L144 55 L157 54 Z" fill="url(#qtGold)" stroke="#1e1b4b" stroke-width="2"/>
    <path d="M368 28 L372 37 L382 38 L374 44 L377 54 L368 48 L359 54 L362 44 L354 38 L364 37 Z" fill="url(#qtGold)" stroke="#1e1b4b" stroke-width="1.8"/>
    <path d="M476 238 L479 246 L488 247 L481 253 L483 262 L476 257 L469 262 L471 253 L464 247 L473 246 Z" fill="url(#qtGold)"/>
    <circle cx="122" cy="186" r="5" fill="#fde047"/>
    <circle cx="426" cy="184" r="6" fill="#34d399"/>
    <circle cx="242" cy="24" r="4.5" fill="#60a5fa"/>
  </g>

  <!-- ============ INCLUSIVE STUDENT GROUP (CENTER) ============ -->
  <!-- Left Student: Books -->
  <g transform="translate(116, 128)">
    <rect x="24" y="148" width="15" height="36" rx="6" fill="#1e293b"/>
    <rect x="46" y="148" width="15" height="36" rx="6" fill="#1e293b"/>
    <path d="M16 94 C16 80 26 72 43 72 C60 72 70 80 70 94 L72 152 L14 152 Z" fill="url(#qtSky)" stroke="#1e1b4b" stroke-width="2.5"/>
    <path d="M34 72 L43 88 L52 72" fill="#ffffff"/>
    <circle cx="43" cy="46" r="23" fill="#f1c27d" stroke="#1e1b4b" stroke-width="2.2"/>
    <path d="M20 44 C19 24 31 16 44 16 C59 16 68 25 66 45 C61 33 53 28 43 29 C33 28 25 33 20 44 Z" fill="#1e1b4b"/>
    <circle cx="19" cy="54" r="6.5" fill="#1e1b4b"/>
    <circle cx="67" cy="54" r="6.5" fill="#1e1b4b"/>
    <circle cx="35" cy="47" r="2.3" fill="#0f172a"/>
    <circle cx="51" cy="47" r="2.3" fill="#0f172a"/>
    <path d="M36 56 Q43 62 50 56" fill="none" stroke="#92400e" stroke-width="2.2" stroke-linecap="round"/>
    <rect x="17" y="110" width="52" height="11" rx="3" fill="#ffdf3c" stroke="#1e1b4b" stroke-width="1.8"/>
    <rect x="19" y="99" width="48" height="11" rx="3" fill="#34d399" stroke="#1e1b4b" stroke-width="1.8"/>
    <rect x="21" y="90" width="44" height="9" rx="3" fill="#fb7185" stroke="#1e1b4b" stroke-width="1.8"/>
    <circle cx="19" cy="112" r="5.5" fill="#f1c27d"/>
    <circle cx="67" cy="112" r="5.5" fill="#f1c27d"/>
  </g>

  <!-- Center Student (Inclusive): Wheelchair + Headphones + Tablet -->
  <g transform="translate(206, 112)">
    <g class="edu-wave">
      <path d="M10 38 Q1 50 10 62" fill="none" stroke="#ffdf3c" stroke-width="3" stroke-linecap="round"/>
      <path d="M120 38 Q129 50 120 62" fill="none" stroke="#ffdf3c" stroke-width="3" stroke-linecap="round"/>
    </g>
    <rect x="28" y="88" width="9" height="78" rx="4" fill="#1e1b4b"/>
    <rect x="30" y="146" width="66" height="10" rx="5" fill="#1e1b4b"/>
    <path d="M88 150 L104 186 L117 186" fill="none" stroke="#1e1b4b" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="104" cy="195" r="10" fill="#0f172a"/>
    <circle cx="104" cy="195" r="4" fill="#ffdf3c"/>
    <circle cx="46" cy="174" r="33" fill="#ffffff" stroke="#1e1b4b" stroke-width="7"/>
    <circle cx="46" cy="174" r="21" fill="none" stroke="#3b82f6" stroke-width="3"/>
    <circle cx="46" cy="174" r="7" fill="#ffdf3c"/>
    <path d="M38 92 C38 78 49 72 66 72 C83 72 94 80 94 94 L94 144 L38 144 Z" fill="url(#qtMint)" stroke="#1e1b4b" stroke-width="2.5"/>
    <path d="M56 72 L66 88 L76 72" fill="#ffffff"/>
    <path d="M70 136 L96 136 C102 136 104 142 104 150 L104 179" fill="none" stroke="#1e293b" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="65" cy="46" r="24" fill="#e0ac69" stroke="#1e1b4b" stroke-width="2.2"/>
    <path d="M40 44 C38 22 52 12 66 12 C80 12 92 22 90 44 C84 33 76 28 65 28 C54 28 46 33 40 44 Z" fill="#1d4ed8"/>
    <circle cx="65" cy="12" r="8.5" fill="#2563eb"/>
    <circle cx="57" cy="47" r="2.5" fill="#0f172a"/>
    <circle cx="73" cy="47" r="2.5" fill="#0f172a"/>
    <path d="M57 57 Q65 64 73 57" fill="none" stroke="#7c2d12" stroke-width="2.3" stroke-linecap="round"/>
    <!-- Golden Read-Aloud Headphones -->
    <path d="M38 46 C38 18 92 18 92 46" fill="none" stroke="#ffdf3c" stroke-width="5.5" stroke-linecap="round"/>
    <rect x="33" y="40" width="11" height="20" rx="5.5" fill="#ffdf3c" stroke="#1e1b4b" stroke-width="2"/>
    <rect x="86" y="40" width="11" height="20" rx="5.5" fill="#ffdf3c" stroke="#1e1b4b" stroke-width="2"/>
    <!-- Tablet -->
    <rect x="76" y="100" width="44" height="30" rx="5" fill="#1e1b4b"/>
    <rect x="80" y="104" width="36" height="22" rx="2.5" fill="#dbeafe"/>
    <line x1="85" y1="110" x2="106" y2="110" stroke="#1d4ed8" stroke-width="2.5" stroke-linecap="round"/>
    <line x1="85" y1="116" x2="100" y2="116" stroke="#10b981" stroke-width="2.5" stroke-linecap="round"/>
    <circle cx="110" cy="120" r="2.5" fill="#f59e0b"/>
  </g>

  <!-- Right Student: Graduation Cap & Notebook -->
  <g transform="translate(346, 128)">
    <rect x="24" y="148" width="15" height="36" rx="6" fill="#1e293b"/>
    <rect x="46" y="148" width="15" height="36" rx="6" fill="#1e293b"/>
    <path d="M16 94 C16 80 26 72 43 72 C60 72 70 80 70 94 L72 152 L14 152 Z" fill="url(#qtGold)" stroke="#1e1b4b" stroke-width="2.5"/>
    <path d="M34 72 L43 88 L52 72" fill="#ffffff"/>
    <circle cx="43" cy="46" r="23" fill="#c68642" stroke="#1e1b4b" stroke-width="2.2"/>
    <path d="M20 42 C20 24 30 16 43 16 C56 16 66 24 66 42 C61 34 53 30 43 30 C33 30 25 34 20 42 Z" fill="#0f172a"/>
    <polygon points="43,4 74,16 43,27 12,16" fill="#1e1b4b"/>
    <line x1="68" y1="17" x2="71" y2="32" stroke="#ffdf3c" stroke-width="2.5"/>
    <circle cx="71" cy="33" r="3" fill="#ffdf3c"/>
    <circle cx="35" cy="47" r="2.3" fill="#0f172a"/>
    <circle cx="51" cy="47" r="2.3" fill="#0f172a"/>
    <path d="M36 56 Q43 62 50 56" fill="none" stroke="#451a03" stroke-width="2.2" stroke-linecap="round"/>
    <rect x="16" y="104" width="42" height="27" rx="4" fill="#1d4ed8" stroke="#1e1b4b" stroke-width="2"/>
    <rect x="20" y="108" width="16" height="19" rx="2" fill="#ffffff"/>
    <rect x="38" y="108" width="16" height="19" rx="2" fill="#ffffff"/>
  </g>
</svg>
`;

  function buildPanelHTML(tagline, suffix = '0') {
    const svg = QUIZ_TIME_SVG.replace(/\b(qtGold|qtMint|qtSky|qtCoral)\b/g, `$1_${suffix}`);
    return `
      <div class="edu-visual-panel qt-hero-panel">
        <div class="qt-kicker">✨ EduSync Hub · Live Smart Assessment</div>
        <h2 class="qt-display-title">QUIZ TIME</h2>
        <p class="qt-subtitle">EduSync Hub · Presented by <strong>PICTES</strong> (Classes 6th–12th)</p>
        <div class="edu-svg-frame">${svg}</div>
        <p class="edu-visual-sub">${tagline}</p>
        <div class="edu-pill-strip" aria-label="Key capabilities">
          <span class="edu-feature-pill">● Offline-Ready</span>
          <span class="edu-feature-pill">♿ CWSN Audio</span>
          <span class="edu-feature-pill">📚 7 Subjects</span>
        </div>
      </div>
    `;
  }

  function mountAll() {
    document.querySelectorAll('[data-edu-hero]').forEach((el, idx) => {
      const tagline = el.getAttribute('data-edu-hero') || 'Empowering every learner across Classes 6th–12th.';
      el.innerHTML = buildPanelHTML(tagline, String(idx));
    });
  }

  return { mountAll };
})();
