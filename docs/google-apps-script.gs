/**
 * EduSync Hub v5 — 3-Tier Centralized Google Apps Script Backend
 * Creates/manages sheets automatically:
 *   - "Meta"      (question_bank_version & hub metadata)
 *   - "Questions" (Super Admin managed multilingual question bank)
 *   - "Schools"   (registered schools with School_Code / UDISE)
 *   - "Students"  (student rosters, ST_ID, Class_ID, quiz status)
 *   - "Records"   (submitted student attempts & exam integrity logs)
 *
 * Deployment:
 *   1. Open Google Sheets -> Extensions -> Apps Script
 *   2. Paste this entire file and save.
 *   3. Deploy -> New deployment -> Web app (Execute as: Me, Access: Anyone)
 *   4. Paste the Web App URL into Super Admin -> Cloud Sync & Data.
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

function upsertByKey(sheet, keyColIndex, keyValue, rowValues) {
  var values = sheet.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][keyColIndex]) === String(keyValue)) {
      sheet.getRange(i + 1, 1, 1, rowValues.length).setValues([rowValues]);
      return;
    }
  }
  sheet.appendRow(rowValues);
}

function getMetaValue(key, fallback) {
  var mSheet = getOrCreateSheet('Meta', ['key', 'value', 'updatedAt']);
  var rows = mSheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === key) return rows[i][1];
  }
  return fallback;
}

function setMetaValue(key, value) {
  var mSheet = getOrCreateSheet('Meta', ['key', 'value', 'updatedAt']);
  upsertByKey(mSheet, 0, key, [key, value, new Date().toISOString()]);
}

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'get_questions';

  if (action === 'ping') {
    return jsonOut({ ok: true, service: 'EduSync Hub v5', version: Number(getMetaValue('question_bank_version', 1.0)) });
  }

  if (action === 'get_qb_version') {
    return jsonOut({ ok: true, version: Number(getMetaValue('question_bank_version', 1.0)) });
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
    var out = [];
    if (values.length >= 2) {
      var headers = values[0];
      out = values.slice(1).map(function (row) {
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
    }
    return jsonOut({ ok: true, version: Number(getMetaValue('question_bank_version', 1.0)), questions: out });
  }

  if (action === 'get_student') {
    var reqId = String((e.parameter && e.parameter.stId) || '').toUpperCase();
    var sSheet = getOrCreateSheet('Students', [
      'stId', 'schoolCode', 'classId', 'class', 'section', 'roll', 'name',
      'cwsn', 'pinHash', 'pinSalt', 'status', 'reattemptAllowed', 'latestRecordId', 'latestScore', 'latestMaxMarks', 'latestCompletedAt', 'updatedAt'
    ]);
    var sVals = sSheet.getDataRange().getValues();
    var foundSt = null;
    if (sVals.length >= 2) {
      var headersS = sVals[0];
      for (var k = 1; k < sVals.length; k++) {
        if (String(sVals[k][0]).toUpperCase() === reqId) {
          foundSt = {};
          headersS.forEach(function (h, i) { foundSt[String(h)] = sVals[k][i]; });
          foundSt.cwsn = foundSt.cwsn === true || String(foundSt.cwsn).toUpperCase() === 'TRUE';
          foundSt.reattemptAllowed = foundSt.reattemptAllowed === true || String(foundSt.reattemptAllowed).toUpperCase() === 'TRUE';
          break;
        }
      }
    }
    if (!foundSt) return jsonOut({ ok: false, error: 'Student not found' });
    var schSheet = getOrCreateSheet('Schools', ['schoolCode', 'schoolName', 'udise', 'district', 'block', 'registeredBy', 'registeredAt']);
    var schVals = schSheet.getDataRange().getValues();
    var foundSch = null;
    if (schVals.length >= 2) {
      var hSch = schVals[0];
      for (var m = 1; m < schVals.length; m++) {
        if (String(schVals[m][0]) === String(foundSt.schoolCode)) {
          foundSch = {};
          hSch.forEach(function (h, i) { foundSch[String(h)] = schVals[m][i]; });
          break;
        }
      }
    }
    return jsonOut({ ok: true, student: foundSt, school: foundSch });
  }

  if (action === 'get_school_status') {
    var sc = String((e.parameter && e.parameter.schoolCode) || '');
    var stSheet = getOrCreateSheet('Students', [
      'stId', 'schoolCode', 'classId', 'class', 'section', 'roll', 'name',
      'cwsn', 'pinHash', 'pinSalt', 'status', 'reattemptAllowed', 'latestRecordId', 'latestScore', 'latestMaxMarks', 'latestCompletedAt', 'updatedAt'
    ]);
    var stVals = stSheet.getDataRange().getValues();
    var students = [];
    if (stVals.length >= 2) {
      var sh = stVals[0];
      stVals.slice(1).forEach(function (row) {
        var obj = {};
        sh.forEach(function (h, i) { obj[String(h)] = row[i]; });
        if (!sc || String(obj.schoolCode) === sc) students.push(obj);
      });
    }

    var rSheet = getOrCreateSheet('Records', [
      'id', 'date', 'timestamp', 'schoolCode', 'schoolName', 'stId', 'classId',
      'name', 'class', 'section', 'roll', 'medium', 'cwsn',
      'total', 'maxMarks', 'percentage', 'grade',
      'English', 'Punjabi', 'Hindi', 'Mathematics', 'Science', 'Social Science', 'Computer Science',
      'timeTakenSec', 'attempt_seed', 'shuffle_across_quiz', 'tabSwitchCount', 'fullscreenExits', 'lockdownStatus', 'selected_question_ids'
    ]);
    var rVals = rSheet.getDataRange().getValues();
    var records = [];
    if (rVals.length >= 2) {
      rVals.slice(1).forEach(function (row) {
        if (sc && String(row[3]) !== sc) return;
        records.push({
          id: row[0], date: row[1], timestamp: row[2], schoolCode: row[3], schoolName: row[4],
          stId: row[5], classId: row[6], name: row[7], class: row[8], section: row[9], roll: row[10],
          medium: row[11], cwsn: row[12] === 'YES',
          total: Number(row[13]) || 0, maxMarks: Number(row[14]) || 35, percentage: Number(row[15]) || 0, grade: row[16],
          subjectScores: {
            English: Number(row[17]) || 0, Punjabi: Number(row[18]) || 0, Hindi: Number(row[19]) || 0,
            Mathematics: Number(row[20]) || 0, Science: Number(row[21]) || 0,
            'Social Science': Number(row[22]) || 0, 'Computer Science': Number(row[23]) || 0
          },
          timeTakenSec: Number(row[24]) || 0, attempt_seed: row[25],
          tabSwitchCount: Number(row[27]) || 0, fullscreenExits: Number(row[28]) || 0, lockdownStatus: row[29] || 'Clean'
        });
      });
    }
    return jsonOut({ ok: true, students: students, records: records });
  }

  return jsonOut({ ok: false, error: 'Unknown action: ' + action });
}

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents || '{}');
    var action = body.action || '';
    var d = body.data || {};

    if (action === 'upsert_school') {
      var scSheet = getOrCreateSheet('Schools', ['schoolCode', 'schoolName', 'udise', 'district', 'block', 'registeredBy', 'registeredAt']);
      upsertByKey(scSheet, 0, d.schoolCode, [d.schoolCode, d.schoolName, d.udise || '', d.district || '', d.block || '', d.registeredBy || '', d.registeredAt || new Date().toISOString()]);
      return jsonOut({ ok: true, saved: d.schoolCode });
    }

    if (action === 'upsert_student') {
      var stSheet = getOrCreateSheet('Students', [
        'stId', 'schoolCode', 'classId', 'class', 'section', 'roll', 'name',
        'cwsn', 'pinHash', 'pinSalt', 'status', 'reattemptAllowed', 'latestRecordId', 'latestScore', 'latestMaxMarks', 'latestCompletedAt', 'updatedAt'
      ]);
      upsertByKey(stSheet, 0, d.stId, [
        d.stId, d.schoolCode, d.classId, d.class, d.section, d.roll, d.name,
        d.cwsn ? true : false, d.pinHash || d.passwordHash || '', d.pinSalt || d.passwordSalt || '',
        d.status || 'Pending', d.reattemptAllowed ? true : false,
        d.latestRecordId || '', d.latestScore !== null && d.latestScore !== undefined ? d.latestScore : '',
        d.latestMaxMarks || 35, d.latestCompletedAt || '', d.updatedAt || new Date().toISOString()
      ]);
      return jsonOut({ ok: true, saved: d.stId });
    }

    if (action === 'upsert_record') {
      var rSheet = getOrCreateSheet('Records', [
        'id', 'date', 'timestamp', 'schoolCode', 'schoolName', 'stId', 'classId',
        'name', 'class', 'section', 'roll', 'medium', 'cwsn',
        'total', 'maxMarks', 'percentage', 'grade',
        'English', 'Punjabi', 'Hindi', 'Mathematics', 'Science', 'Social Science', 'Computer Science',
        'timeTakenSec', 'attempt_seed', 'shuffle_across_quiz', 'tabSwitchCount', 'fullscreenExits', 'lockdownStatus', 'selected_question_ids'
      ]);
      var s = d.subjectScores || {};
      var qIds = Array.isArray(d.selected_question_ids) ? d.selected_question_ids.join(', ') : '';
      upsertByKey(rSheet, 0, d.id, [
        d.id, d.date, d.timestamp, d.schoolCode, d.schoolName, d.stId || '', d.classId || '',
        d.name, d.class, d.section, d.roll, d.medium, d.cwsn ? 'YES' : 'NO',
        d.total, d.maxMarks, d.percentage, d.grade,
        s.English || 0, s.Punjabi || 0, s.Hindi || 0, s.Mathematics || 0,
        s.Science || 0, s['Social Science'] || 0, s['Computer Science'] || 0,
        d.timeTakenSec || 0, d.attempt_seed || '', d.shuffle_across_quiz ? 'YES' : 'NO',
        Number(d.tabSwitchCount || 0), Number(d.fullscreenExits || 0), d.lockdownStatus || 'Clean', qIds
      ]);
      return jsonOut({ ok: true, saved: d.id });
    }

    if (action === 'publish_question_bank') {
      var qSheet = getOrCreateSheet('Questions', [
        'id', 'class', 'subject',
        'question_en', 'opt_en_0', 'opt_en_1', 'opt_en_2', 'opt_en_3',
        'question_pa', 'opt_pa_0', 'opt_pa_1', 'opt_pa_2', 'opt_pa_3',
        'question_hi', 'opt_hi_0', 'opt_hi_1', 'opt_hi_2', 'opt_hi_3',
        'correct_index'
      ]);
      if (qSheet.getLastRow() > 1) qSheet.deleteRows(2, qSheet.getLastRow() - 1);
      var qs = body.questions || [];
      if (qs.length) {
        var rows = qs.map(function (q) {
          var oe = q.options_en || ['', '', '', ''];
          var op = q.options_pa || ['', '', '', ''];
          var oh = q.options_hi || ['', '', '', ''];
          return [
            q.id, q.class, q.subject,
            q.question_en || '', oe[0] || '', oe[1] || '', oe[2] || '', oe[3] || '',
            q.question_pa || '', op[0] || '', op[1] || '', op[2] || '', op[3] || '',
            q.question_hi || '', oh[0] || '', oh[1] || '', oh[2] || '', oh[3] || '',
            Number(q.correct_index) || 0
          ];
        });
        qSheet.getRange(2, 1, rows.length, 19).setValues(rows);
      }
      setMetaValue('question_bank_version', Number(body.version) || 1.0);
      return jsonOut({ ok: true, published: qs.length, version: Number(body.version) || 1.0 });
    }

    return jsonOut({ ok: false, error: 'Unsupported action: ' + action });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}
