# EduSync Hub v3.0

**Flexible and Inclusive Smart Education Ecosystem** for **Punjab Information & Communication Technology Education Society (PICTES) schools (Classes 6th to 12th)**.

## Highlights
- **Offline-First & Zero Dependencies:** Self-contained responsive CSS, PWA (`manifest.json` + `sw.js`), `IndexedDB` storage with automatic `localStorage` fallback, and live **Online / Offline Mode Active** badge.
- **Strict Multilingual Rules:**
  - English → English only
  - Punjabi → Punjabi (Gurmukhi) only
  - Hindi → Hindi (Devanagari) only
  - Math, Science, Social Science & Computer Science → chosen **Medium of Instruction** (EN / PA / HI)
- **Live 35-Mark Quiz Engine:** 7 subjects × 5 random questions via **Fisher-Yates shuffle**, filtered by Class (`6th–12th`) & Medium, `30:00` timer (`45:00` for CWSN), subject filter pills, `1–35` question navigator, and instant auto-submit.
- **UDL & CWSN Accessibility:** Persistent toolbar with font scaler (`A-`/`A+`), dyslexia-friendly font & spacing, black/yellow High Contrast Mode, per-question Read-Aloud, and **smart voice fallback** (`pa-IN` → `hi-IN` → `en-IN` → default voice).
- **Official Report Cards & Remediation Alerts:** Instant score, competency grade (`A+ Exemplary` to `C Needs Guided Remediation`), subject breakdown flagging `≤ 2/5`, filterable item-level answer review, and one-click PDF print layout.
- **Multi-School Role-Based Portals:**
  - **Admin Console:** Add/Edit/Delete & bulk upload (**CSV / Excel `.xlsx` / JSON**) questions, manage schools & teacher accounts, view cross-school records, and configure Google Sheets / Firebase sync.
  - **Teacher Portal:** Strictly isolated to each teacher's assigned school, with Class/Section/Date/Subject/CWSN filters, analytics charts, **genuine Excel (`.xlsx`) & UTF-8 CSV export**, printable **Class Summary PDF**, and individual Report Cards.
- **Rich Seed Dataset:** **294 authentic trilingual PICTES questions** (6 per subject × 7 subjects × 7 classes), 2 schools, 2 teachers, 1 admin, and 6 sample student records.

See [`docs/SETUP_GUIDE.md`](./docs/SETUP_GUIDE.md) for quick start instructions and demo login credentials (`admin`/`admin123`, `teacher.sahri`/`sahri123`, `teacher.model`/`model123`).
