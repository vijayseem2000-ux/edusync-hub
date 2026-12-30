/**
 * EduSync Hub — Offline Export & Import Utilities (Zero External Libraries)
 *  - Export genuine Excel (.xlsx) files (uncompressed OOXML ZIP writer, UTF-8 safe for Punjabi/Hindi)
 *  - Export UTF-8 BOM CSV files (Excel-compatible)
 *  - Import Questions from JSON, CSV, or Excel (.xlsx via browser DecompressionStream)
 *  - Download sample CSV/JSON templates
 */
window.EduSync = window.EduSync || {};

EduSync.IO = (function () {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8');

  // ---------- XML Escaping ----------
  function xmlEsc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  // ---------- CRC32 for ZIP ----------
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  // ---------- Minimal Uncompressed ZIP Writer (STORE method 0) ----------
  function createZip(files) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    files.forEach((f) => {
      const nameBytes = encoder.encode(f.name);
      const dataBytes = f.data instanceof Uint8Array ? f.data : encoder.encode(f.data);
      const crc = crc32(dataBytes);

      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8 flag
      lv.setUint16(8, 0, true);      // STORE (no compression)
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0x5421, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, dataBytes.length, true);
      lv.setUint32(22, dataBytes.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      localParts.push(lh, dataBytes);

      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x5421, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, dataBytes.length, true);
      cv.setUint32(24, dataBytes.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);
      centralParts.push(ch);

      offset += lh.length + dataBytes.length;
    });

    const centralSize = centralParts.reduce((a, b) => a + b.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, eocd], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
  }

  function colIndexToLetter(idx) {
    let n = idx + 1;
    let s = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  // ---------- Export Genuine Excel (.xlsx) ----------
  function exportXLSX(filename, sheetName, rows) {
    const safeName = String(sheetName || 'Report').replace(/[\\/?*[\]:]/g, '').slice(0, 30) || 'Report';
    let rowsXml = '';
    rows.forEach((row, rIdx) => {
      const rNum = rIdx + 1;
      rowsXml += `<row r="${rNum}">`;
      row.forEach((cell, cIdx) => {
        const ref = `${colIndexToLetter(cIdx)}${rNum}`;
        if (typeof cell === 'number' && Number.isFinite(cell) && rIdx > 0) {
          rowsXml += `<c r="${ref}"><v>${cell}</v></c>`;
        } else {
          const styleAttr = rIdx === 0 ? ' s="1"' : '';
          rowsXml += `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${xmlEsc(cell)}</t></is></c>`;
        }
      });
      rowsXml += '</row>';
    });

    const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

    const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

    const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="${xmlEsc(safeName)}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

    const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1D4ED8"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
  </cellXfs>
</styleSheet>`;

    const sheet1 = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${rowsXml}</sheetData>
</worksheet>`;

    const blob = createZip([
      { name: '[Content_Types].xml', data: contentTypes },
      { name: '_rels/.rels', data: rootRels },
      { name: 'xl/workbook.xml', data: workbook },
      { name: 'xl/_rels/workbook.xml.rels', data: wbRels },
      { name: 'xl/styles.xml', data: styles },
      { name: 'xl/worksheets/sheet1.xml', data: sheet1 }
    ]);
    downloadBlob(blob, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
  }

  // ---------- Export CSV (UTF-8 BOM for Punjabi/Hindi Excel Support) ----------
  function csvCell(val) {
    const s = String(val ?? '');
    if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  }

  function exportCSV(filename, rows) {
    const content = '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    downloadBlob(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
  }

  // ---------- Export Student Records Helper ----------
  function buildRecordsRows(records) {
    const header = [
      'Student Name', 'School Code', 'School Name', 'Class', 'Section', 'Roll No.',
      'Medium', 'CWSN Mode', 'Total Score', 'Max Marks', 'Percentage (%)', 'Competency Grade',
      'English (5)', 'Punjabi (5)', 'Hindi (5)', 'Mathematics (5)', 'Science (5)',
      'Social Science (5)', 'Computer Science (5)', 'Remedial Subjects (<=2/5)',
      'Time Taken', 'Date', 'Timestamp', 'Attempt Seed', 'Question Order',
      'Tab Switches', 'Fullscreen Exits', 'Lockdown Status', 'Selected Question IDs'
    ];
    const body = records.map((r) => {
      const s = r.subjectScores || {};
      const weak = EduSync.CONFIG.SUBJECTS
        .map((sub) => sub.key)
        .filter((k) => (s[k] ?? 0) <= EduSync.CONFIG.REMEDIATION_THRESHOLD)
        .join('; ');
      const qIds = Array.isArray(r.selected_question_ids) ? r.selected_question_ids.join(', ') : '';
      return [
        r.name, r.schoolCode, r.schoolName, r.class, r.section || '', r.roll,
        EduSync.CONFIG.getLangLabel(r.medium), r.cwsn ? 'CWSN (+15m)' : 'General',
        Number(r.total ?? 0), Number(r.maxMarks ?? EduSync.CONFIG.TOTAL_QUESTIONS),
        Number(r.percentage ?? 0), r.grade,
        Number(s.English ?? 0), Number(s.Punjabi ?? 0), Number(s.Hindi ?? 0),
        Number(s.Mathematics ?? 0), Number(s.Science ?? 0),
        Number(s['Social Science'] ?? 0), Number(s['Computer Science'] ?? 0),
        weak || 'None', EduSync.CONFIG.formatTime(r.timeTakenSec || 0),
        r.date || '', r.timestamp || '',
        r.attempt_seed || '', r.shuffle_across_quiz ? 'Mixed All' : 'By Subject',
        Number(r.tabSwitchCount ?? 0), Number(r.fullscreenExits ?? 0),
        r.lockdownStatus || 'Clean', qIds
      ];
    });
    return [header, ...body];
  }

  // ---------- RFC-4180 CSV Parser ----------
  function parseCSV(text) {
    const clean = text.replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let cur = '';
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (inQuotes) {
        if (ch === '"' && clean[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cur);
        cur = '';
      } else if (ch === '\r' && clean[i + 1] === '\n') {
        row.push(cur);
        rows.push(row);
        row = [];
        cur = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(cur);
        rows.push(row);
        row = [];
        cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.length || row.length) {
      row.push(cur);
      rows.push(row);
    }
    return rows.filter((r) => r.some((cell) => String(cell).trim() !== ''));
  }

  // ---------- Pure-JS XLSX Reader (via DecompressionStream) ----------
  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('This browser cannot decompress .xlsx directly offline. Please upload as CSV or JSON.');
    }
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const out = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(out);
  }

  async function unzipEntries(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const dv = new DataView(arrayBuffer);
    const entries = {};

    // Locate End of Central Directory (search last 64KB)
    let eocdPos = -1;
    const minPos = Math.max(0, bytes.length - 65558);
    for (let i = bytes.length - 22; i >= minPos; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) {
        eocdPos = i;
        break;
      }
    }
    if (eocdPos < 0) throw new Error('Invalid .xlsx file structure.');

    const totalEntries = dv.getUint16(eocdPos + 10, true);
    let cdOffset = dv.getUint32(eocdPos + 16, true);

    for (let i = 0; i < totalEntries; i++) {
      if (dv.getUint32(cdOffset, true) !== 0x02014b50) break;
      const method = dv.getUint16(cdOffset + 10, true);
      const compSize = dv.getUint32(cdOffset + 20, true);
      const nameLen = dv.getUint16(cdOffset + 28, true);
      const extraLen = dv.getUint16(cdOffset + 30, true);
      const commentLen = dv.getUint16(cdOffset + 32, true);
      const localOffset = dv.getUint32(cdOffset + 42, true);
      const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));

      const lNameLen = dv.getUint16(localOffset + 26, true);
      const lExtraLen = dv.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + lNameLen + lExtraLen;
      const slice = bytes.subarray(dataStart, dataStart + compSize);

      if (name === 'xl/sharedStrings.xml' || name === 'xl/worksheets/sheet1.xml') {
        const raw = method === 0 ? slice : await inflateRaw(slice);
        entries[name] = decoder.decode(raw);
      }
      cdOffset += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  }

  function colLettersToIdx(ref) {
    const m = /^([A-Z]+)/i.exec(ref || '');
    if (!m) return 0;
    let idx = 0;
    const letters = m[1].toUpperCase();
    for (let i = 0; i < letters.length; i++) {
      idx = idx * 26 + (letters.charCodeAt(i) - 64);
    }
    return idx - 1;
  }

  async function parseXLSX(file) {
    const buf = await file.arrayBuffer();
    const entries = await unzipEntries(buf);
    if (!entries['xl/worksheets/sheet1.xml']) {
      throw new Error('Could not locate sheet1.xml inside .xlsx file.');
    }

    const parser = new DOMParser();
    const shared = [];
    if (entries['xl/sharedStrings.xml']) {
      const sDoc = parser.parseFromString(entries['xl/sharedStrings.xml'], 'application/xml');
      sDoc.querySelectorAll('si').forEach((si) => {
        const texts = Array.from(si.querySelectorAll('t')).map((t) => t.textContent || '');
        shared.push(texts.join(''));
      });
    }

    const wDoc = parser.parseFromString(entries['xl/worksheets/sheet1.xml'], 'application/xml');
    const rows = [];
    wDoc.querySelectorAll('row').forEach((rEl) => {
      const arr = [];
      rEl.querySelectorAll('c').forEach((cEl) => {
        const cIdx = colLettersToIdx(cEl.getAttribute('r'));
        const type = cEl.getAttribute('t');
        let val = '';
        if (type === 's') {
          const v = cEl.querySelector('v');
          val = v ? (shared[parseInt(v.textContent, 10)] ?? '') : '';
        } else if (type === 'inlineStr') {
          val = Array.from(cEl.querySelectorAll('t')).map((t) => t.textContent || '').join('');
        } else {
          const v = cEl.querySelector('v');
          val = v ? (v.textContent ?? '') : '';
        }
        arr[cIdx] = val;
      });
      if (arr.some((x) => String(x ?? '').trim() !== '')) rows.push(arr);
    });
    return rows;
  }

  // ---------- Normalize Imported Rows / Objects to Question Schema ----------
  function mapSubject(raw) {
    const s = String(raw || '').trim().toLowerCase();
    const map = {
      english: 'English', eng: 'English',
      punjabi: 'Punjabi', pun: 'Punjabi', pa: 'Punjabi',
      hindi: 'Hindi', hin: 'Hindi', hi: 'Hindi',
      math: 'Mathematics', maths: 'Mathematics', mathematics: 'Mathematics',
      science: 'Science', sci: 'Science',
      'social science': 'Social Science', sst: 'Social Science', 'social studies': 'Social Science', gk: 'Social Science',
      'computer science': 'Computer Science', computer: 'Computer Science', cs: 'Computer Science', it: 'Computer Science'
    };
    return map[s] || null;
  }

  function normalizeImportedQuestions(items) {
    const out = [];
    items.forEach((raw) => {
      if (!raw || typeof raw !== 'object') return;
      const subject = mapSubject(raw.subject);
      if (!subject) return;

      const optEn = Array.isArray(raw.options_en) ? raw.options_en : [raw.opt_en_0, raw.opt_en_1, raw.opt_en_2, raw.opt_en_3];
      const optPa = Array.isArray(raw.options_pa) ? raw.options_pa : [raw.opt_pa_0, raw.opt_pa_1, raw.opt_pa_2, raw.opt_pa_3];
      const optHi = Array.isArray(raw.options_hi) ? raw.options_hi : [raw.opt_hi_0, raw.opt_hi_1, raw.opt_hi_2, raw.opt_hi_3];

      const qEn = String(raw.question_en ?? raw.q ?? '').trim();
      const qPa = String(raw.question_pa ?? '').trim();
      const qHi = String(raw.question_hi ?? '').trim();
      if (!qEn && !qPa && !qHi) return;

      const correctIdx = Math.min(3, Math.max(0, parseInt(raw.correct_index ?? raw.correct ?? 0, 10) || 0));
      out.push({
        id: raw.id ? String(raw.id) : EduSync.CONFIG.uid('q_imp'),
        class: EduSync.CONFIG.normalizeClass(raw.class),
        subject,
        question_en: qEn,
        options_en: [0, 1, 2, 3].map((i) => String(optEn[i] ?? '').trim()),
        question_pa: qPa,
        options_pa: [0, 1, 2, 3].map((i) => String(optPa[i] ?? '').trim()),
        question_hi: qHi,
        options_hi: [0, 1, 2, 3].map((i) => String(optHi[i] ?? '').trim()),
        correct_index: correctIdx
      });
    });
    return out;
  }

  function rowsToObjects(rows) {
    if (rows.length < 2) return [];
    const headers = rows[0].map((h) => String(h ?? '').trim().toLowerCase());
    return rows.slice(1).map((r) => {
      const obj = {};
      headers.forEach((h, i) => {
        if (h) obj[h] = r[i] ?? '';
      });
      return obj;
    });
  }

  async function importQuestionsFile(file) {
    const name = file.name.toLowerCase();
    let objects = [];
    if (name.endsWith('.json')) {
      const txt = await file.text();
      const parsed = JSON.parse(txt);
      objects = Array.isArray(parsed) ? parsed : (parsed.questions || []);
    } else if (name.endsWith('.csv')) {
      const txt = await file.text();
      objects = rowsToObjects(parseCSV(txt));
    } else if (name.endsWith('.xlsx')) {
      const rows = await parseXLSX(file);
      objects = rowsToObjects(rows);
    } else {
      throw new Error('Unsupported file format. Please upload .csv, .xlsx, or .json.');
    }
    return normalizeImportedQuestions(objects);
  }

  // ---------- Download Sample Import Templates ----------
  const TEMPLATE_HEADERS = [
    'class', 'subject',
    'question_en', 'opt_en_0', 'opt_en_1', 'opt_en_2', 'opt_en_3',
    'question_pa', 'opt_pa_0', 'opt_pa_1', 'opt_pa_2', 'opt_pa_3',
    'question_hi', 'opt_hi_0', 'opt_hi_1', 'opt_hi_2', 'opt_hi_3',
    'correct_index'
  ];
  const TEMPLATE_SAMPLE = [
    '10th', 'Science',
    'What is the chemical symbol for Sodium?', 'So', 'Na', 'S', 'Sd',
    'ਸੋਡੀਅਮ ਦਾ ਰਸਾਇਣਕ ਚਿੰਨ੍ਹ ਕੀ ਹੈ?', 'So', 'Na', 'S', 'Sd',
    'सोडियम का रासायनिक प्रतीक क्या है?', 'So', 'Na', 'S', 'Sd',
    1
  ];

  function downloadTemplateCSV() {
    exportCSV('EduSync_Question_Import_Template.csv', [TEMPLATE_HEADERS, TEMPLATE_SAMPLE]);
  }

  function downloadTemplateJSON() {
    const sample = [{
      class: '10th',
      subject: 'Science',
      question_en: 'What is the chemical symbol for Sodium?',
      options_en: ['So', 'Na', 'S', 'Sd'],
      question_pa: 'ਸੋਡੀਅਮ ਦਾ ਰਸਾਇਣਕ ਚਿੰਨ੍ਹ ਕੀ ਹੈ?',
      options_pa: ['So', 'Na', 'S', 'Sd'],
      question_hi: 'सोडियम का रासायनिक प्रतीक क्या है?',
      options_hi: ['So', 'Na', 'S', 'Sd'],
      correct_index: 1
    }];
    downloadBlob(new Blob([JSON.stringify(sample, null, 2)], { type: 'application/json' }), 'EduSync_Question_Import_Template.json');
  }

  return {
    exportXLSX,
    exportCSV,
    buildRecordsRows,
    importQuestionsFile,
    normalizeImportedQuestions,
    downloadTemplateCSV,
    downloadTemplateJSON,
    downloadBlob
  };
})();
