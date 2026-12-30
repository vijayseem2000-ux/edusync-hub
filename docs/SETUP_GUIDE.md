# EduSync Hub v3.0 — Setup Guide & Evaluation Credentials

**Theme:** Flexible and Inclusive Smart Education Ecosystem  
**Target:** Punjab Information & Communication Technology Education Society (PICTES) Schools (Classes 6th–12th)  
**Author:** Vijay Kumar, Computer Faculty · Govt High School Sahri, Hoshiarpur (Reg ID: SH26-HSP-6346)

---

## 1. First-Time School Setup & Demo Credentials

When EduSync Hub opens for the **very first time** (no `edusync_school_registered` flag saved), the landing page displays **School Quiz Admin Sign Up** (Register School) where you enter school name, UDISE / School Code, District/Block, **School Quiz Admin** name, unique username, and salted SHA-256–hashed password. Afterward, startup shows **Sign In** directly.

- Once registered, future visits go straight to the Student Assessment Portal with your school automatically set as the **Active Device School**.
- Use **Switch / Register School** inside the **Staff Login** modal, or **Add School** / **Reset School** inside the Teacher/Admin Portal, to manage multiple schools or transfer a device.
- Evaluators can click **Evaluation Demo Mode (Skip Setup)** on the wizard to test immediately with these built-in accounts:

| Role | User ID | Password | Scope |
|------|---------|----------|-------|
| **Admin** | `admin` | `admin123` | Full Question Bank CRUD & bulk upload, Schools/Teachers management, All records, Cloud Sync |
| **Teacher 1** | `teacher.sahri` | `sahri123` | **GHS Sahri, Hoshiarpur** (`GHS-SAHRI-01`) only |
| **Teacher 2** | `teacher.model` | `model123` | **GSSS Model Town, Hoshiarpur** (`GSSS-MODEL-02`) only |

---

## 2. How to Run (Zero Build Step!)

### Option A — Instant Open (Offline / USB Drive / Lab PC)
Simply double-click `index.html` in Chrome, Edge, or Firefox.
- All CSS, JS, icons, and 294 trilingual seed questions are 100% self-contained.
- `IndexedDB` (with automatic `localStorage` fallback) stores all data locally.

### Option B — Full PWA Mode (Service Worker + Installable App)
Serve the folder over `http://localhost` (e.g., via VS Code Live Server, Python, or Node) or host on HTTPS (GitHub Pages, Netlify, school intranet):
```bash
# Python 3 (if installed)
python -m http.server 8080

# Node (if installed)
npx serve .
```
Open `http://localhost:8080` in your browser to register `sw.js` and install EduSync Hub onto PCs, Interactive Flat Panels, or Android phones.

---

## 3. Enabling Optional Cloud Sync (Google Sheets / Firebase)

### Google Sheets (Free Zero-Server Backend)
1. Create a Google Sheet and open **Extensions → Apps Script**.
2. Paste the contents of [`google-apps-script.gs`](./google-apps-script.gs) and save.
3. Click **Deploy → New deployment → Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
4. Copy the generated `https://script.google.com/macros/s/.../exec` URL.
5. In EduSync Hub, log in as **Admin** (`admin` / `admin123`), open **Cloud Sync & Data**, choose **Google Sheets**, paste the URL, and click **Save Settings** → **Test Connection**.

### Firebase Realtime Database
1. Select **Firebase Realtime Database** in Admin → Cloud Sync.
2. Paste your database URL (e.g., `https://your-project-default-rtdb.firebaseio.com`).
3. Ensure test/auth rules match your school's security policy.

---

## 4. Bulk Question Upload Format (CSV / Excel `.xlsx` / JSON)

Download ready-to-use templates directly inside **Admin Console → Question Bank**:
- **CSV / Excel Columns:**
  `class, subject, question_en, opt_en_0, opt_en_1, opt_en_2, opt_en_3, question_pa, opt_pa_0, opt_pa_1, opt_pa_2, opt_pa_3, question_hi, opt_hi_0, opt_hi_1, opt_hi_2, opt_hi_3, correct_index`
- `correct_index` is zero-based (`0` = Option A, `1` = Option B, `2` = Option C, `3` = Option D).
- For Excel/CSV files containing Punjabi (Gurmukhi) or Hindi (Devanagari), always save with **UTF-8 encoding**.
- The Question Bank uses **IndexedDB v2** with compound index `['class', 'subject']` and Admin table pagination (`50` per page) to smoothly support **100+ to 10,000+ questions**.

### Anti-Cheating Randomization & Audit Trail
- Each student attempt generates a unique **`attempt_seed`** combining `Class`, `Roll No.`, timestamp (`Date.now()` / `performance.now()`), and `crypto.getRandomValues` (with `Math.random()` fallback).
- A seeded **Fisher-Yates shuffle** selects up to **5 unique questions per subject** strictly filtered by the student's `class` and `subject` (with zero duplicate IDs in the same attempt; if fewer than 5 exist, all available are used without crashing).
- All **4 options (`A/B/C/D`)** are independently shuffled per question while tracking the remapped `correct_index` and `option_order`, ensuring exact grading.
- Question order is shuffled within each subject (plus optional full-quiz shuffling checkbox on the Registration screen).
- Every submitted record saves **`attempt_seed`** and **`selected_question_ids`** in `IndexedDB`/`localStorage`, displayed on the Individual Report Card and included in Excel/CSV exports and Google Sheets sync.

---

## 5. Folder Structure

```
EduSyncHub_App/
├── index.html                 # Main responsive SPA entry point
├── manifest.json              # PWA manifest
├── sw.js                      # Service Worker (offline-first app shell)
├── assets/
│   └── icon.svg               # Vector logo & PWA icon
├── css/
│   ├── styles.css             # Complete offline-ready design system, UDL & High Contrast
│   └── print.css              # Official Report Card & Class Summary @media print styles
├── js/
│   ├── config.js              # Subjects, mediums, grades, strict language helpers
│   ├── seed-meta.js           # Demo schools, teachers, sample records, Study Hub notes
│   ├── seed-6-8.js            # 126 seed questions (Classes 6th–8th)
│   ├── seed-9-10.js           # 84 seed questions (Classes 9th–10th)
│   ├── seed-11-12.js          # 84 seed questions (Classes 11th–12th)
│   ├── storage.js             # IndexedDB + localStorage fallback repository
│   ├── sync.js                # Offline sync queue + Google Sheets / Firebase hooks
│   ├── export-import.js       # Pure-JS .xlsx writer/reader, CSV & JSON import/export
│   ├── a11y.js                # UDL toolbar, dyslexia mode, TTS with smart voice fallback
│   ├── auth.js                # Role-based Admin & multi-school Teacher login
│   ├── quiz.js                # Fisher-Yates quiz engine, timer, scoring & report card
│   ├── teacher.js             # School-scoped teacher portal & analytics
│   ├── admin.js               # Admin CRUD, bulk upload, school/teacher manager, sync
│   └── app.js                 # Bootstrap, network badge, Service Worker registration
└── docs/
    ├── google-apps-script.gs  # Ready-to-deploy Google Sheets backend
    └── SETUP_GUIDE.md         # This guide
```

> **Note on Client-Side Auth:** Because EduSync Hub is designed to run immediately offline without a dedicated backend server, Admin and Teacher credentials are checked locally inside IndexedDB/localStorage for evaluation and school lab use. For public internet deployments with sensitive student PII, connect a server-side authentication backend (e.g., Firebase Auth).
