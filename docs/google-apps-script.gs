/**
 * EduSync Hub — Ready-to-Deploy Google Apps Script Backend
 * Creates/uses two sheets in the bound Google Spreadsheet:
 *   1. "Questions" — multilingual question bank (Classes 6th–12th)
 *   2. "Records"   — submitted student quiz attempts across schools
 *
 * Deployment steps:
 *   1. Open Google Sheets -> Extensions -> Apps Script
 *   2. Paste this entire file and save.
 *   3. Click Deploy -> New deployment -> Web app
 *      - Execute as: Me
 *      - Who has access: Anyone
 *   4. Copy the Web App URL into EduSync Hub -> Admin Console -> Cloud Sync.
 */

function getOrCreateSheet(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'get_questions';

  if (action === 'ping') {
    return jsonOut({ ok: true, service: 'EduSync Hub Apps Script', timestamp: new Date().toISOString() });
  }

  if (action === 'get_questions') {
    var sheet = getOrCreateSheet('Questions', [
      'id', 'class', 'subject',
      'question_en', 'opt_en_0', 'opt_en_1', 'opt_en_2', 'opt_en_3',
      'question_pa', 'opt_pa_0', 'opt_pa_1', 'opt_pa_2', 'opt_pa_3',
      'question_hi', 'opt_hi_0', 'opt_hi_1', 'opt_hi_2', 'opt_hi_3',
      'correct_index'
    ]);
    var values = sheet.getDataRange().getValues();
    if (values.length < 2) return jsonOut([]);
    var headers = values[0];
    var out = values.slice(1).map(function (row) {
      var obj = {};
      headers.forEach(function (h, i) { obj[String(h).trim()] = row[i]; });
      return {
        id: obj.id,
        class: obj.class,
        subject: obj.subject,
        question_en: obj.question_en,
        options_en: [obj.opt_en_0, obj.opt_en_1, obj.opt_en_2, obj.opt_en_3],
        question_pa: obj.question_pa,
        options_pa: [obj.opt_pa_0, obj.opt_pa_1, obj.opt_pa_2, obj.opt_pa_3],
        question_hi: obj.question_hi,
        options_hi: [obj.opt_hi_0, obj.opt_hi_1, obj.opt_hi_2, obj.opt_hi_3],
        correct_index: Number(obj.correct_index) || 0
      };
    });
    return jsonOut(out);
  }

  return jsonOut({ ok: false, error: 'Unknown action: ' + action });
}

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents || '{}');
    var action = body.action || '';
    var d = body.data || {};

    if (action === 'upsert_record') {
      var rSheet = getOrCreateSheet('Records', [
        'id', 'date', 'timestamp', 'schoolCode', 'schoolName',
        'name', 'class', 'section', 'roll', 'medium', 'cwsn',
        'total', 'maxMarks', 'percentage', 'grade',
        'English', 'Punjabi', 'Hindi', 'Mathematics', 'Science', 'Social Science', 'Computer Science',
        'timeTakenSec', 'attempt_seed', 'shuffle_across_quiz', 'tabSwitchCount', 'fullscreenExits', 'lockdownStatus', 'selected_question_ids'
      ]);
      var s = d.subjectScores || {};
      var qIds = Array.isArray(d.selected_question_ids) ? d.selected_question_ids.join(', ') : '';
      rSheet.appendRow([
        d.id, d.date, d.timestamp, d.schoolCode, d.schoolName,
        d.name, d.class, d.section, d.roll, d.medium, d.cwsn ? 'YES' : 'NO',
        d.total, d.maxMarks, d.percentage, d.grade,
        s.English || 0, s.Punjabi || 0, s.Hindi || 0, s.Mathematics || 0,
        s.Science || 0, s['Social Science'] || 0, s['Computer Science'] || 0,
        d.timeTakenSec || 0,
        d.attempt_seed || '',
        d.shuffle_across_quiz ? 'YES' : 'NO',
        Number(d.tabSwitchCount || 0),
        Number(d.fullscreenExits || 0),
        d.lockdownStatus || 'Clean',
        qIds
      ]);
      return jsonOut({ ok: true, saved: d.id });
    }

    return jsonOut({ ok: false, error: 'Unsupported action: ' + action });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}
