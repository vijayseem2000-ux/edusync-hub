# EduSync Hub v5.0 — 3-Tier Centralized + Offline-First Setup Guide

**Theme:** Flexible and Inclusive Smart Education Ecosystem  
**Target:** Punjab Information & Communication Technology Education Society (PICTES) Schools (Classes 6th–12th)  
**Author:** Vijay Kumar, Computer Faculty · Govt High School Sahri, Hoshiarpur (Reg ID: SH26-HSP-6346)

---

## 1. 3-Tier Role-Based Architecture

EduSync Hub now supports a **3-tier centralized + offline-first** workflow powered by **IndexedDB v3** locally and optional cloud sync (**Supabase REST API**, **Google Sheets Apps Script v5**, or **Firebase Realtime Database**):

| Tier | Login Credentials | Key Capabilities |
|------|-------------------|------------------|
| **1. Super Admin** *(Quiz Portal Admin)* | `admin` / `admin123` *(change in production)* | **Exclusive** Question Bank control (Add / Edit / Delete / Bulk CSV/XLSX/JSON upload). Automatically bumps `question_bank_version` (`v1.0 → v1.1`) and pushes to central server (`Publish to All Devices`). Manages Schools, Teachers, All Records & Cloud Sync settings. |
| **2. School Admin** *(Teacher / Head)* | `School_Code` **or** `Username` + `Password` | Registers school (auto-generates unique `School_Code` & secure `Password`, copy/print login slip). Registers students individually or via bulk CSV upload to auto-generate **`Class_ID`**, unique **`ST_ID`**, and a **4-digit numeric `PIN`** (salted SHA-256 hashed on server & IndexedDB). Can **view, reset/regenerate PIN**, **unlock re-attempts**, and print **Student Login Slips (CSV / A4 PDF)**. Views **Student Status & Reports** (`Pending` / `In Progress` / `Completed` / `Re-attempt Open`), exports Status Reports (`.xlsx` / `.csv` / PDF) filtered by `Class_ID`. **Question Bank editing is hidden/read-only.** |
| **3. Student** | Unique **`ST_ID`** + **4-digit `PIN`** | Logs in from any PC/tablet/mobile via the **Student Login** tab (`inputmode="numeric"`, `maxlength="4"`). Validates against central cloud server first and caches locally in IndexedDB so quizzes continue smoothly if offline. Duplicate submissions are **blocked** unless School Admin unlocks a re-attempt. Auto-loads Name, Class, Section, Roll & School (locked), picks Medium, applies CWSN if flagged, runs the 35-question randomized quiz, and auto-syncs back to School Admin. **Never sees scores or answers on submit.** |

### Sample Seed Accounts (Fresh DB / Offline Cache)
- **Super Admin:** `admin` / `admin123`
- **School Admin 1 (GHS Sahri):** `GHS-SAHRI-01` or `teacher.sahri` / `sahri123`
- **School Admin 2 (GSSS Model):** `GSSS-MODEL-02` or `teacher.model` / `model123`
- **Sample Student 1:** `GHS-SAHRI-10A-001` *(check School Admin Dashboard → Login Slips for generated PINs)*

> **Note:** Step 2 Sign In screen intentionally contains **no Demo login buttons** — users must enter valid credentials.

---

## 2. How to Run (Zero Build Step!)

### Option A — Instant Open (`file:///` / Lab PC / USB Drive)
Simply double-click `index.html` in Chrome, Edge, or Firefox.
- All CSS, JS, inline SVGs, 294 base seed questions + **175 bundled Class 6–10 CSV MCQs** (`questions.js`) work 100% offline.
- `IndexedDB` (v3, with `localStorage` fallback) caches schools, students, records, and questions locally.

### Option B — Full PWA Mode (GitHub Pages / HTTPS / Localhost)
Upload the contents of `EduSyncHub_App/` so `index.html` sits at the root of the repository (e.g. `https://vijayseem2000-ux.github.io/edusync-hub/`).
- `.nojekyll` ensures GitHub Pages serves every asset directly.
- `sw.js` (`edusync-hub-v5.0.0`) caches the app shell using strict relative `./` paths.

---

## 3. Central Cloud Backend Setup (Choose One)

Open **Super Admin Console → Cloud Sync & Data** to configure your preferred provider.

### Option A — Supabase (Recommended Central Backend)
1. Create a free project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run this schema once:
```sql
CREATE TABLE IF NOT EXISTS question_bank_meta (
  key TEXT PRIMARY KEY,
  value DOUBLE PRECISION,
  version DOUBLE PRECISION,
  "updatedAt" TIMESTAMPTZ DEFAULT now()
);
INSERT INTO question_bank_meta (key, value, version) VALUES ('question_bank_version', 1.0, 1.0)
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS schools (
  "schoolCode" TEXT PRIMARY KEY,
  "schoolName" TEXT NOT NULL,
  udise TEXT,
  district TEXT,
  block TEXT,
  "registeredBy" TEXT,
  "registeredAt" TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS teachers (
  id TEXT PRIMARY KEY,
  "userId" TEXT UNIQUE NOT NULL,
  "passwordHash" TEXT,
  "passwordSalt" TEXT,
  name TEXT,
  designation TEXT,
  "isSchoolAdmin" BOOLEAN DEFAULT false,
  "schoolCode" TEXT REFERENCES schools("schoolCode"),
  role TEXT DEFAULT 'teacher',
  "createdAt" TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS students (
  "stId" TEXT PRIMARY KEY,
  "classId" TEXT,
  "schoolCode" TEXT,
  "schoolName" TEXT,
  name TEXT NOT NULL,
  class TEXT,
  section TEXT,
  roll TEXT,
  cwsn BOOLEAN DEFAULT false,
  "pinHash" TEXT,
  "pinSalt" TEXT,
  status TEXT DEFAULT 'Pending',
  "reattemptAllowed" BOOLEAN DEFAULT false,
  "attemptCount" INT DEFAULT 0,
  "latestRecordId" TEXT,
  "latestScore" INT,
  "latestMaxMarks" INT DEFAULT 35,
  "latestPercentage" INT,
  "latestCompletedAt" TIMESTAMPTZ,
  "updatedAt" TIMESTAMPTZ DEFAULT now(),
  "createdAt" TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS quiz_attempts (
  id TEXT PRIMARY KEY,
  "stId" TEXT,
  "classId" TEXT,
  "schoolCode" TEXT,
  "schoolName" TEXT,
  name TEXT,
  class TEXT,
  section TEXT,
  roll TEXT,
  medium TEXT,
  cwsn BOOLEAN DEFAULT false,
  total INT,
  "maxMarks" INT DEFAULT 35,
  percentage INT,
  grade TEXT,
  "subjectScores" JSONB,
  "subjectTotals" JSONB,
  "itemReview" JSONB,
  "selected_question_ids" JSONB,
  "attempt_seed" TEXT,
  "tabSwitchCount" INT DEFAULT 0,
  "lockdownStatus" TEXT,
  "timeTakenSec" INT,
  date TEXT,
  timestamp TEXT,
  "createdAt" TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  class TEXT,
  subject TEXT,
  question_en TEXT,
  options_en JSONB,
  question_pa TEXT,
  options_pa JSONB,
  question_hi TEXT,
  options_hi JSONB,
  correct_index INT DEFAULT 0,
  source TEXT
);
```
3. Copy **Project URL** (`https://xxxx.supabase.co`) and **anon public key** from **Settings → API**.
4. In **EduSync Hub → Super Admin → Cloud Sync & Data**, choose **Supabase REST API**, paste both, and click **Save Settings → Test Connection**.
5. Click **🚀 Publish vX.X to All Devices** inside Question Bank to push your initial pool & version number.

### Option B — Google Sheets (Apps Script v5 — Free Zero-Server Backend)
1. Create a Google Sheet and open **Extensions → Apps Script**.
2. Paste [`google-apps-script.gs`](./google-apps-script.gs) (v5) and save.
3. Click **Deploy → New deployment → Web app**: Execute as **Me**, Who has access **Anyone**.
4. Copy the `/exec` URL into **Super Admin → Cloud Sync & Data → Google Sheets**.
5. It automatically manages `Meta`, `Questions`, `Schools`, `Students`, and `Records` tabs, including `get_qb_version`, `get_questions`, `publish_question_bank`, and `get_school_status`.

### Option C — Firebase Realtime Database
1. Select **Firebase Realtime Database** and paste your RTDB URL (`https://your-project-default-rtdb.firebaseio.com`).

---

## 4. Silent Question Bank Auto-Sync
- Whenever any PC, tablet, or smartphone opens EduSync Hub online (or reconnects after being offline), it silently checks `question_bank_version` on the central server in the background.
- If the server version is newer than the local IndexedDB version, it pulls the updated pool, replaces the local `questions` cache, and displays a toast notification: `"Question bank updated to vX.X (N MCQs)"`.
- If offline, the app runs seamlessly from the cached IndexedDB Question Bank.

---

## 5. Student Bulk CSV Format
Download the template from **School Admin Dashboard → Student Status & Reports → ⬇ Download Student CSV Template** (UTF-8 with BOM):
```csv
Student_Name,Class,Section,Roll_No,CWSN_Flag,Medium
Gurpreet Kaur,10th,A,1,No,English
ਹਰਜਿੰਦਰ ਸਿੰਘ,10th,A,2,Yes,Punjabi
अमन शर्मा,8th,B,14,No,Hindi
```
- Drag & drop or pick the `.csv` file to preview & validate every row before saving (missing name, invalid class, or duplicate `Class + Section + Roll_No`).
- Click **Generate IDs & Save** to auto-generate:
  - `Class_ID` (e.g., `CLS-10A`)
  - Unique `ST_ID` (`{School_Code}-{Class}{Section}-{Roll_No_padded}`, e.g., `GHS-SAHRI-01-10A-001`)
  - Random **4-digit numeric `PIN`** (salted SHA-256 hashed on server & local IndexedDB; immediate export/print slips available once distributed)

---

## 6. Question Bank Bulk CSV Format (Super Admin Only)
`id,class,subject,question_en,opt_en_0,opt_en_1,opt_en_2,opt_en_3,question_pa,opt_pa_0,opt_pa_1,opt_pa_2,opt_pa_3,question_hi,opt_hi_0,opt_hi_1,opt_hi_2,opt_hi_3,correct_index`
- Save UTF-8 encoded so Punjabi (Gurmukhi) and Hindi (Devanagari) scripts stay intact.
- After Add / Edit / Delete / Bulk Upload, the Super Admin version automatically increments (`+0.1`). Click **🚀 Publish vX.X to All Devices** to notify and update every connected device.

---

## 7. Security Note
Because EduSync Hub supports 100% offline lab deployment without a mandatory backend server, demo/cached credentials live locally in IndexedDB with salted SHA-256 hashing. For large-scale public internet deployments handling sensitive student data, enforce Row Level Security (RLS) policies in Supabase and rotate the default Super Admin password immediately.
