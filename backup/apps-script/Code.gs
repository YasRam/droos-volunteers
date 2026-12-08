/**
 * نسخ احتياطي أسبوعي لبيانات «نشاط دروس التقوية» على جوجل درايف.
 *
 * أول مرة: شغّل الدالة setup واقبل الصلاحيات. هتطبع «كود الربط»،
 * حطه في الموقع: الإعدادات ← النسخ الاحتياطي.
 * بعد كده النسخة بتتعمل لوحدها كل جمعة الساعة 3 الفجر.
 * لو كان متركب قبل كده على «كل يوم»: شغّل setup تاني مرة واحدة عشان يتغير لكل أسبوع.
 *
 * - السر (token) بيفضل هنا في خصائص السكريبت بس؛ الموقع بيعرف بصمته (SHA-256) مش هو.
 * - بيحتفظ بآخر 3 نسخ (3 أسابيع): النسخة الرابعة بتمسح أقدم واحدة.
 * - صور البطايق بتتنسخ في فولدر «صور البطايق» جوه نفس الفولدر (الجديد بس كل يوم).
 * - لو النسخة فشلت، جوجل بيبعتلك إيميل.
 */

const FUNCTION_URL = 'https://vxeseshwjcnenddhiuby.supabase.co/functions/v1/backup';
// Public anon key (not a secret). Only needed if the function checks JWTs.
const ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ4ZXNlc2h3amNuZW5kZGhpdWJ5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU0MjY0NDQsImV4cCI6MjExMTAwMjQ0NH0.KJie-4aegTr71IJjlYPhTw90x_DcAq_rtYzqusY7LJ8';
const FOLDER_NAME = 'نسخ احتياطية - دروس التقوية';
const IMAGES_FOLDER = 'صور البطايق';
const KEEP = 3;
const HOUR = 3;

const props = PropertiesService.getScriptProperties();

/** Run once. Creates the token, the folder and the daily trigger; prints the link code. */
function setup() {
  let token = props.getProperty('TOKEN');
  if (!token) {
    token = (Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    props.setProperty('TOKEN', token);
  }
  folder_();
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'backup').forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('backup').timeBased().onWeekDay(ScriptApp.WeekDay.FRIDAY).atHour(HOUR).create();
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'syncSheets').forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('syncSheets').timeBased().everyHours(1).create();
  setupMail();
  const code = sha256Hex_(token);
  console.log('كود الربط (حطه في الموقع: الإعدادات ← النسخ الاحتياطي):\n' + code);
  return code;
}

/** Make a new secret (if you think the old one leaked). Then paste the new link code in the site. */
function resetToken() {
  props.deleteProperty('TOKEN');
  return setup();
}

/** The weekly job. Can also be run by hand. */
function backup() {
  const token = props.getProperty('TOKEN');
  if (!token) throw new Error('شغّل setup الأول');
  const res = UrlFetchApp.fetch(FUNCTION_URL, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-backup-token': token, Authorization: 'Bearer ' + ANON_KEY, apikey: ANON_KEY },
    payload: '{}',
    muteHttpExceptions: true,
  });
  const status = res.getResponseCode();
  if (status === 401) throw new Error('كود الربط مش متسجل في الموقع أو اتغير. شغّل setup وحط الكود في الإعدادات.');
  if (status !== 200) throw new Error('السيرفر رد بـ ' + status + ': ' + res.getContentText().slice(0, 300));

  const text = res.getContentText('UTF-8');
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    throw new Error('الرد مش JSON');
  }
  const name = 'droos-backup-' + Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd_HHmm') + '.json.gz';
  try {
    const blob = Utilities.gzip(Utilities.newBlob(text, 'application/json', name.replace(/\.gz$/, '')), name);
    const file = folder_().createFile(blob);
    file.setDescription('صفوف: ' + parsed.rows + ' · ' + JSON.stringify(parsed.counts));
    prune_();
    const images = copyImages_(token, parsed.tables && parsed.tables.volunteers);
    report_(token, name, { ok: true, bytes: blob.getBytes().length, rows: parsed.rows, tables: Object.keys(parsed.counts || {}).length, images: images });
  } catch (e) {
    report_(token, name, { ok: false, error: String(e && e.message || e) });
    throw e;
  }
}

function folder_() {
  const id = props.getProperty('FOLDER_ID');
  if (id) {
    try {
      const f = DriveApp.getFolderById(id);
      if (!f.isTrashed()) return f;
    } catch (e) {
      // folder deleted: make a new one
    }
  }
  const f = DriveApp.createFolder(FOLDER_NAME);
  f.setDescription('نسخ احتياطية يومية من بيانات نشاط دروس التقوية. فيها بيانات شخصية: ما تشاركش الفولدر.');
  props.setProperty('FOLDER_ID', f.getId());
  return f;
}

/** Copies ID card photos not yet in Drive. Returns how many photos the Drive folder holds. */
function copyImages_(token, volunteers) {
  const res = UrlFetchApp.fetch(FUNCTION_URL, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-backup-token': token, Authorization: 'Bearer ' + ANON_KEY, apikey: ANON_KEY },
    payload: JSON.stringify({ images: true }),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error('قايمة الصور: ' + res.getResponseCode() + ' ' + res.getContentText().slice(0, 200));
  const list = JSON.parse(res.getContentText()).images || [];
  const parent = folder_();
  const found = parent.getFoldersByName(IMAGES_FOLDER);
  const dir = found.hasNext() ? found.next() : parent.createFolder(IMAGES_FOLDER);

  const have = {};
  const it = dir.searchFiles('trashed = false');
  let count = 0;
  while (it.hasNext()) {
    have[it.next().getDescription()] = true;
    count++;
  }
  const who = {};
  (volunteers || []).forEach((v) => (who[v.id] = (v.code || '') + ' ' + (v.full_name_ar || '')));
  list.forEach((img) => {
    if (have[img.path]) return;
    const r = UrlFetchApp.fetch(img.url, { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) return;
    const vid = img.path.split('/')[0];
    const file = dir.createFile(r.getBlob().setName(((who[vid] || vid) + ' - ' + img.path.split('/').pop()).trim()));
    file.setDescription(img.path);
    count++;
  });
  return count;
}

/** Keep the newest KEEP files (3 weeks): a new one sends the oldest to the trash. */
function prune_() {
  const files = [];
  const it = folder_().searchFiles('trashed = false');
  while (it.hasNext()) {
    const f = it.next();
    if (/^droos-backup-\d{4}-\d{2}-\d{2}/.test(f.getName())) files.push(f);
  }
  files.sort((a, b) => (a.getName() < b.getName() ? 1 : -1)); // newest first
  files.slice(KEEP).forEach((f) => f.setTrashed(true));
}

function report_(token, name, report) {
  try {
    UrlFetchApp.fetch(FUNCTION_URL, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-backup-token': token, Authorization: 'Bearer ' + ANON_KEY, apikey: ANON_KEY },
      payload: JSON.stringify({ file_name: name, report: report }),
      muteHttpExceptions: true,
    });
  } catch (e) {
    console.warn('report failed: ' + e);
  }
}

function sha256Hex_(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)
    .map((b) => ((b + 256) % 256).toString(16).padStart(2, '0'))
    .join('');
}

// =====================================================================
// Reports into the branch's Google Sheets (button on the site)
//
// Deployed as a web app (execute as me, anyone can call). Every call carries the signed-in
// user's Supabase session; the script checks it and their «stats.view» permission with
// Supabase itself, then reads the report with that same session (so the database rules apply).
// The sheets are the ones linked in the site's settings; the script writes the month's tab.
// =====================================================================

const SUPABASE_URL = 'https://vxeseshwjcnenddhiuby.supabase.co';
const MONTH_TABS = ['يناير', 'فبراير', 'مارس', 'ابريل', 'مايو', 'يونيو', 'يوليو', 'اغسطس', 'سبتمبر', 'اكتوبر', 'نوفمبر', 'ديسمبر'];
const BRANCH = 'اسكندرية';

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const token = String(body.access_token || '');
    if (!token) throw new Error('لازم تكون داخل الموقع');
    const ctx = sb_('rpc/my_context', token, {});
    const perms = (ctx && ctx.permissions) || [];
    if (body.report === 'mail_daily') {
      if (perms.indexOf('mail.management') < 0) throw new Error('محتاج صلاحية إيميلات الإدارة');
      return json_(Object.assign({ ok: true }, mailDaily(true)));
    }
    if (body.report === 'certificate') {
      if (perms.indexOf('certificates.review') < 0) throw new Error('محتاج صلاحية شهادات التطوع');
      return json_(Object.assign({ ok: true }, certificateMail_(token, body)));
    }
    if (String(body.report || '').indexOf('mail_') === 0) {
      if (perms.indexOf('mail.management') < 0) throw new Error('محتاج صلاحية إيميلات الإدارة');
      try {
        return json_(Object.assign({ ok: true }, mailByHand_(token, body)));
      } catch (err) {
        // a hand-sent email that failed shows in «اللي اتبعت» too
        const kind = String(body.report).slice(5);
        if (kind !== 'check') {
          try { sb_('rpc/mail_mark_sent', token, { p_kind: kind, p_ids: [], p_subject: '', p_ok: false, p_error: String((err && err.message) || err), p_body: null }); } catch (e) { /* the error below says it all */ }
        }
        throw err;
      }
    }
    if (perms.indexOf('stats.view') < 0) throw new Error('محتاج صلاحية الإحصائيات');
    if (!/^\d{4}-\d{2}$/.test(String(body.month || ''))) throw new Error('الشهر مش مفهوم');
    const month = body.month + '-01';
    let result;
    if (body.report === 'eval') result = writeEval_(token, month);
    else if (body.report === 'meetings') result = writeMeetings_(token, month);
    else throw new Error('تقرير مش معروف');
    return json_(Object.assign({ ok: true }, result));
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

function doGet() {
  return json_({ ok: true, app: 'droos-volunteers sheets' });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Calls Supabase REST as the signed-in user. */
function sb_(path, token, payload) {
  const res = UrlFetchApp.fetch(SUPABASE_URL + '/rest/v1/' + path, {
    method: payload === undefined ? 'get' : 'post',
    contentType: 'application/json',
    headers: { apikey: ANON_KEY, Authorization: 'Bearer ' + token },
    payload: payload === undefined ? undefined : JSON.stringify(payload),
    muteHttpExceptions: true,
  });
  const code = res.getResponseCode();
  if (code === 401) throw new Error('الجلسة خلصت، ادخل الموقع تاني');
  if (code >= 300) throw new Error('السيرفر رد بـ ' + code + ': ' + res.getContentText().slice(0, 200));
  return JSON.parse(res.getContentText() || 'null');
}

function sheetUrl_(token, key) {
  const rows = sb_('app_settings?select=value&key=eq.' + key, token);
  const url = rows && rows[0] && rows[0].value;
  if (!url) throw new Error('لينك الشيت مش متحدد في الإعدادات');
  return url;
}

/**
 * Every hour: the current month (and last month during the first 3 days, to catch late entries)
 * is rewritten in the linked evaluation and meetings sheets. Nothing to press on the site.
 */
function syncSheets() {
  const token = props.getProperty('TOKEN');
  if (!token) throw new Error('شغّل setup الأول');
  const now = new Date();
  const ym = (d) => Utilities.formatDate(d, 'Africa/Cairo', 'yyyy-MM');
  const months = [ym(now)];
  if (Number(Utilities.formatDate(now, 'Africa/Cairo', 'd')) <= 3) months.push(ym(new Date(now.getFullYear(), now.getMonth() - 1, 15)));
  months.forEach((m) => {
    const res = UrlFetchApp.fetch(FUNCTION_URL, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-backup-token': token, Authorization: 'Bearer ' + ANON_KEY, apikey: ANON_KEY },
      payload: JSON.stringify({ sheets: { month: m } }),
      muteHttpExceptions: true,
    });
    if (res.getResponseCode() !== 200) throw new Error('تقارير ' + m + ': ' + res.getResponseCode() + ' ' + res.getContentText().slice(0, 200));
    const data = JSON.parse(res.getContentText());
    if (data.eval_sheet) fillEval_(SpreadsheetApp.openByUrl(data.eval_sheet), m + '-01', data.eval || []);
    if (data.meetings_sheet) fillMeetings_(SpreadsheetApp.openByUrl(data.meetings_sheet), m + '-01', data.meetings || []);
  });
}

const monthTab_ = (month) => MONTH_TABS[Number(month.slice(5, 7)) - 1];
const asDate_ = (iso) => {
  const p = iso.split('-').map(Number);
  return new Date(p[0], p[1] - 1, p[2]);
};

/** «تقييم فني» in the «اقتراح» layout: one row per day, columns C..Z. */
function writeEval_(token, month) {
  return fillEval_(SpreadsheetApp.openByUrl(sheetUrl_(token, 'report_sheet_eval')), month, sb_('rpc/report_eval', token, { p_month: month }));
}

function fillEval_(ss, month, rows) {
  const name = monthTab_(month);
  let sh = ss.getSheetByName(name);
  if (!sh) {
    const tpl = ss.getSheetByName('اقتراح');
    if (!tpl) throw new Error('مفيش تابة «' + name + '» ولا تابة «اقتراح» أنسخ منها');
    sh = tpl.copyTo(ss).setName(name);
  }
  // Data starts two rows under the row whose first cell is «اليوم»
  const head = sh.getRange(1, 1, 8, 1).getValues().map((r) => String(r[0]).trim());
  const dayRow = head.indexOf('اليوم');
  if (dayRow < 0) throw new Error('مش لاقي عمود «اليوم» في تابة ' + name);
  const first = dayRow + 3;
  sh.getRange(1, 1).setValue('شيت تقييم شهر ' + name + ' ' + month.slice(0, 4));

  const keys = ['classes', 'foundation', 'content', 'exam_primary', 'exam_prep', 'organizers', 'admin', 'meetings_desc', 'meetings', 'camps',
    'workshop_type', 'workshops', 'sports', 'trips', 'behavior', 'religious', 'quran', 'calls', 'media', 'courses_type', 'courses',
    'events', 'other_type', 'other'];
  const values = [];
  for (let i = 0; i < 31; i++) {
    const r = rows[i];
    values.push(r ? [asDate_(r.day)].concat(keys.map((k) => (r[k] === null || r[k] === undefined ? '' : r[k]))) : new Array(keys.length + 1).fill(''));
  }
  sh.getRange(first, 2, 31, keys.length + 1).setValues(values);
  return { url: ss.getUrl() + '#gid=' + sh.getSheetId(), rows: rows.length, tab: name };
}

/** «شيت الاجتماعات»: the month's tab gets every meeting of the month (rewritten each time). */
function writeMeetings_(token, month) {
  return fillMeetings_(SpreadsheetApp.openByUrl(sheetUrl_(token, 'report_sheet_meetings')), month, sb_('rpc/report_meetings', token, { p_month: month }));
}

function fillMeetings_(ss, month, rows) {
  const name = monthTab_(month);
  const headers = ['العدد', 'تاريخ الاجتماع', 'اسم الفرع / مركزي', 'اللجنة', 'هيد الاجتماع', 'دور هيد الاجتماع في الهيكل', 'عدد الحاضرين',
    'الهدف من الاجتماع', 'انجازات اللجنة', 'نوع الاجتماع', 'لينك المحضر'];
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.setRightToLeft(true);
    sh.getRange(1, 1, 1, headers.length).merge().setValue('نشاط دروس التقوية شهر ' + name + ' ' + month.slice(0, 4))
      .setHorizontalAlignment('center').setFontWeight('bold').setBackground('#d9ead3');
    sh.getRange(2, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#f3f3f3');
    sh.setFrozenRows(2);
  }
  const top = sh.getRange(1, 1, 6, 1).getValues().map((r) => String(r[0]).trim());
  const hdr = top.indexOf('العدد');
  if (hdr < 0) throw new Error('مش لاقي عمود «العدد» في تابة ' + name);
  const first = hdr + 2;
  const last = sh.getLastRow();
  if (last >= first) sh.getRange(first, 1, last - first + 1, headers.length).clearContent();
  if (rows.length) {
    sh.getRange(first, 1, rows.length, headers.length).setValues(rows.map((r) => [
      r.n, asDate_(r.meeting_date), BRANCH, r.committee, r.head || '', r.head_role || '', r.attendees,
      r.goal || '', r.achievements || '', r.meeting_type || '', r.minutes_link || '',
    ]));
  }
  return { url: ss.getUrl() + '#gid=' + sh.getSheetId(), rows: rows.length, tab: name };
}


// =====================================================================
// Management emails (الإدارة). The script answers the management's own email with «reply all»,
// so it has to run on the account that talks to the management: droosmng@gmail.com.
//   mailDaily   every day at dawn: the follow-up rows not sent yet (Excel) + meetings with photos
//   (the changes to rows already sent go in the same dawn email)
//   by hand     from the site (mail.management): access list, updates, requests
// Turned on from the site: التقارير ← إيميلات الإدارة.
// =====================================================================

const MAIL_HOUR = 5;
const EDITS_HOUR = 23;
const FOLLOWUP_HEADERS = ['التاريخ', 'اليوم', 'الاسم', 'الرقم', 'الحدث', 'نوع الحدث', 'السنة الدراسية', 'المكان', 'عدد الطلاب', 'الملاحظات'];
const FOLLOWUP_KEYS = ['date', 'day', 'name', 'phone', 'event', 'type', 'grade', 'place', 'students', 'notes'];

/** Creates the two daily mail triggers (setup() calls it too). */
function setupMail() {
  // one email a day at dawn (the changes go in it too): no separate night email
  ['mailDaily', 'mailEdits'].forEach((fn) =>
    ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === fn).forEach((t) => ScriptApp.deleteTrigger(t)));
  ScriptApp.newTrigger('mailDaily').timeBased().everyDays(1).atHour(MAIL_HOUR).create();
}

function edge_(payload) {
  const token = props.getProperty('TOKEN');
  if (!token) throw new Error('شغّل setup الأول');
  const res = UrlFetchApp.fetch(FUNCTION_URL, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-backup-token': token, Authorization: 'Bearer ' + ANON_KEY, apikey: ANON_KEY },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error('السيرفر رد بـ ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 200));
  return JSON.parse(res.getContentText());
}

/** «… {month}/{year}» → this month, like the management writes it (11/2026). */
function monthSubject_(tpl, date) {
  const d = date || new Date();
  return String(tpl || '')
    .replace('{month}', Utilities.formatDate(d, 'Africa/Cairo', 'M'))
    .replace('{year}', Utilities.formatDate(d, 'Africa/Cairo', 'yyyy'));
}

/** The management's email with this subject (newest first). */
function findThread_(subject, from) {
  if (!subject) return null;
  const clean = (x) => String(x || '').replace(/^\s*((re|fwd?|رد|إعادة توجيه)\s*:\s*)+/i, '').replace(/\s+/g, ' ').trim();
  const want = clean(subject);
  const phrase = want.replace(/"/g, '');
  // with the management's address first, then from anyone (the thread may have been started by us or by someone else there)
  const queries = [];
  if (from) queries.push('subject:"' + phrase + '" from:' + from);
  queries.push('subject:"' + phrase + '"');
  queries.push(phrase.split(' ').filter((w) => w.length > 2).map((w) => 'subject:' + w).join(' '));
  for (let i = 0; i < queries.length; i++) {
    const found = GmailApp.search(queries[i], 0, 20).find((t) => clean(t.getFirstMessageSubject()).indexOf(want) >= 0);
    if (found) return found;
  }
  return null;
}

function notifyMissing_(s, subject, kind) {
  const msg = 'ملقيناش إيميل الإدارة اللي عنوانه «' + subject + '» في ' + Session.getEffectiveUser().getEmail() +
    '. اللي كان هيتبعت (' + kind + ') مستني، وهيتبعت أول ما الإيميل يوصل.';
  if (s.error_email) MailApp.sendEmail({ to: s.error_email, subject: 'خطأ إيميلات الإدارة — دروس التقوية', body: msg });
  return msg;
}

/** Rows → an .xlsx blob: a yellow line between days, the same person twice on a day in red. */
function followupXlsx_(rows, name) {
  const lines = [];
  const colors = [];
  const seen = {};
  let lastDay = null;
  rows.forEach((r) => {
    if (lastDay !== null && r.date !== lastDay) {
      lines.push(FOLLOWUP_HEADERS.map(() => ''));
      colors.push(FOLLOWUP_HEADERS.map(() => '#fff2cc'));
    }
    lastDay = r.date;
    const key = r.date + '|' + r.name;
    const color = seen[key] ? '#f4cccc' : '#ffffff';
    seen[key] = true;
    lines.push(FOLLOWUP_KEYS.map((k) => (r[k] === null || r[k] === undefined ? '' : r[k])));
    colors.push(FOLLOWUP_HEADERS.map(() => color));
  });
  return xlsx_(name, FOLLOWUP_HEADERS, lines, colors);
}

/** Edits → .xlsx: changed cells say «قديم ← جديد» in orange; removed rows in red. */
function editsXlsx_(edits, name) {
  const headers = ['التعديل'].concat(FOLLOWUP_HEADERS);
  const lines = [];
  const colors = [];
  edits.forEach((e) => {
    const removed = !e.new;
    const row = [removed ? 'اتشال' : 'اتعدل'];
    const color = [removed ? '#f4cccc' : '#ffffff'];
    FOLLOWUP_KEYS.forEach((k) => {
      const a = e.old && e.old[k] !== undefined && e.old[k] !== null ? String(e.old[k]) : '';
      const b = !removed && e.new[k] !== undefined && e.new[k] !== null ? String(e.new[k]) : '';
      if (removed) { row.push(a); color.push('#f4cccc'); }
      else if (a !== b) { row.push(a + ' ← ' + b); color.push('#fce5cd'); }
      else { row.push(b); color.push('#ffffff'); }
    });
    lines.push(row);
    colors.push(color);
  });
  return xlsx_(name, headers, lines, colors);
}

function xlsx_(name, headers, lines, colors) {
  const ss = SpreadsheetApp.create(name);
  try {
    const sh = ss.getActiveSheet();
    sh.setRightToLeft(true);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#d9ead3');
    if (lines.length) {
      sh.getRange(2, 1, lines.length, headers.length).setValues(lines).setBackgrounds(colors);
    }
    sh.setFrozenRows(1);
    SpreadsheetApp.flush();
    const url = 'https://www.googleapis.com/drive/v3/files/' + ss.getId() +
      '/export?mimeType=application%2Fvnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const res = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
    return res.getBlob().setName(name + '.xlsx');
  } finally {
    DriveApp.getFileById(ss.getId()).setTrashed(true);
  }
}

function meetingText_(m) {
  const what = m.event === 'يوم عائلي' ? 'يوم عائلي' : 'اجتماع';
  return [
    'فى يوم ' + m.day + ' ' + m.date + ' تم عقد ' + what + ' ' + BRANCH + (m.committee ? ' ل ' + m.committee : '') +
      ' وعدد الحاضرين ' + m.attendees + (m.type ? ' وتم ' + m.type : ''),
    m.head ? 'الهيد: ' + m.head + (m.head_role ? ' (' + m.head_role + ')' : '') : '',
    m.goal ? 'الهدف: ' + m.goal : '',
    m.achievements ? 'الإنجازات: ' + m.achievements : '',
  ].filter(Boolean).join('\n');
}

/** «DD/MM/YYYY» → a date in that month (to pick the month's email). */
function rowMonth_(ddmmyyyy) {
  const p = String(ddmmyyyy).split('/');
  return new Date(Number(p[2]), Number(p[1]) - 1, 15);
}

/** Splits items by the month they happened in: each month goes to that month's email. */
function byMonth_(items, dateOf) {
  const groups = {};
  items.forEach((it) => {
    const d = rowMonth_(dateOf(it));
    const k = Utilities.formatDate(d, 'Africa/Cairo', 'yyyy-MM');
    (groups[k] = groups[k] || { date: d, items: [] }).items.push(it);
  });
  return Object.keys(groups).sort().map((k) => groups[k]);
}

/** Every day at dawn. Can also be run by hand. */
/**
 * The dawn email, once a day: one reply per month's thread with what is new since the last one:
 * the new follow-up rows (Excel), the changes to rows sent before (Excel), and the new meetings
 * (their text and photos). Nothing new, nothing sent. force: sent by hand from the site.
 */
function mailDaily(force) {
  const data = edge_({ mail: 'batch' });
  const s = data.settings || {};
  if (!s.enabled && force !== true) return { sent: 0 };
  const edits = (edge_({ mail: 'edits' }).edits) || [];
  const today = Utilities.formatDate(new Date(), 'Africa/Cairo', 'dd-MM-yyyy');
  const months = {};
  const add = (date, key, item) => {
    const m = String(date).slice(-7); // DD/MM/YYYY -> MM/YYYY
    months[m] = months[m] || { date: date, rows: [], edits: [], meetings: [] };
    months[m][key].push(item);
  };
  (data.rows || []).forEach((r) => add(r.date, 'rows', r));
  edits.forEach((e) => add(e.old.date, 'edits', e));
  (data.meetings || []).forEach((m) => add(m.date, 'meetings', m));
  let sent = 0;
  const done = { rows: 0, edits: 0, meetings: 0 };
  const missing = [];
  Object.keys(months).forEach((k) => {
    const g = months[k];
    const subject = monthSubject_(s.followup_subject, toDate_(g.date));
    const thread = findThread_(subject, s.management_email);
    if (!thread) {
      missing.push(subject);
      edge_({ mail_sent: { kind: 'followup', ids: [], subject: subject, ok: false, error: notifyMissing_(s, subject, 'المتابعة اليومية') } });
      return;
    }
    const parts = [];
    const attachments = [];
    if (g.rows.length) {
      parts.push(s.followup_body + ' (' + g.rows.length + ')');
      attachments.push(followupXlsx_(g.rows, 'المتابعة اليومية ' + today));
    }
    if (g.edits.length) {
      parts.push(s.edits_body + ' (' + g.edits.length + ')');
      attachments.push(editsXlsx_(g.edits, 'التعديلات ' + today));
    }
    g.meetings.forEach((m) => {
      parts.push(meetingText_(m));
      (m.photo_urls || []).forEach((u, i) => {
        try { attachments.push(UrlFetchApp.fetch(u).getBlob().setName(m.date.replace(/\//g, '-') + ' صورة ' + (i + 1) + '.jpg')); } catch (e) { /* skip a photo that won't load */ }
      });
    });
    const body = parts.join('\n\n');
    thread.replyAll(body, { attachments: attachments });
    if (g.rows.length) edge_({ mail_sent: { kind: 'followup', ids: g.rows.map((r) => r.id), subject: subject, ok: true, body: body } });
    if (g.edits.length) edge_({ mail_sent: { kind: 'edits', ids: g.edits.map((e) => e.old.id), subject: subject, ok: true, body: body } });
    if (g.meetings.length) edge_({ mail_sent: { kind: 'meetings', ids: g.meetings.map((m) => m.id), subject: subject, ok: true, body: body } });
    done.rows += g.rows.length;
    done.edits += g.edits.length;
    done.meetings += g.meetings.length;
    sent++;
  });
  // what really went (not what was waiting), and the months whose email wasn't found
  return { sent: sent, rows: done.rows, edits: done.edits, meetings: done.meetings, missing: missing };
}

/** DD/MM/YYYY -> Date */
function toDate_(d) {
  const p = String(d).split('/').map(Number);
  return new Date(p[2], p[1] - 1, p[0]);
}

function mailByHand_(token, body) {
  const s = (sb_('mail_settings?select=*', token) || [])[0] || {};
  const kind = String(body.report).slice(5);
  const subjects = { access: s.access_subject, updates: s.updates_subject, requests: s.requests_subject, followup: monthSubject_(s.followup_subject) };
  if (kind === 'check') {
    const out = {};
    Object.keys(subjects).forEach((k) => {
      const t = findThread_(subjects[k], s.management_email);
      out[k] = t ? { subject: t.getFirstMessageSubject(), last: t.getLastMessageDate().toISOString(), messages: t.getMessageCount() } : null;
    });
    return { threads: out, account: Session.getEffectiveUser().getEmail() };
  }
  if (['access', 'updates', 'requests'].indexOf(kind) < 0) throw new Error('نوع إيميل مش معروف');
  const subject = subjects[kind];
  if (!subject) throw new Error('حط عنوان الإيميل ده في الإعدادات الأول');
  const thread = findThread_(subject, s.management_email);
  if (!thread) throw new Error('ملقيناش إيميل الإدارة اللي عنوانه «' + subject + '» في ' + Session.getEffectiveUser().getEmail());

  let plain;
  let html;
  let ids = [];
  if (kind === 'access') {
    ids = (body.ids || []).map(String);
    if (!ids.length) throw new Error('اختار المتطوعين الأول');
    const rows = (sb_('rpc/mail_access_rows', token, { p_ids: ids }) || [])
      .map((r) => Object.assign({}, r, { committee: r.committee || 'من غير لجنة' }))
      .sort((a, b) => a.committee.localeCompare(b.committee, 'ar') || String(a.name).localeCompare(String(b.name), 'ar'));
    const note = String(body.note || '').trim();
    // one row per name, grouped under its committee
    const groups = [];
    rows.forEach((r) => {
      const last = groups[groups.length - 1];
      if (last && last.committee === r.committee) last.rows.push(r);
      else groups.push({ committee: r.committee, rows: [r] });
    });
    plain = (note ? note + '\n\n' : '') + groups.map((g) =>
      g.committee + ' (' + g.rows.length + ')\n' + g.rows.map((r, i) => (i + 1) + '. ' + r.name + ' — ' + (r.phone || '')).join('\n')).join('\n\n') +
      '\n\nالإجمالي: ' + rows.length;
    html = '<div dir="rtl">' + (note ? '<p>' + esc_(note).replace(/\n/g, '<br>') + '</p>' : '') +
      '<table dir="rtl" border="1" cellpadding="6" style="border-collapse:collapse">' +
      '<tr style="background:#d9ead3"><th>م</th><th>الاسم</th><th>الرقم</th></tr>' +
      groups.map((g) =>
        '<tr style="background:#f3f3f3"><td colspan="3"><b>' + esc_(g.committee) + '</b> (' + g.rows.length + ')</td></tr>' +
        g.rows.map((r, i) => '<tr><td>' + (i + 1) + '</td><td>' + esc_(r.name) + '</td><td>' + esc_(r.phone) + '</td></tr>').join('')).join('') +
      '<tr><td colspan="3"><b>الإجمالي: ' + rows.length + '</b></td></tr>' +
      '</table></div>';
  } else {
    plain = String(body.text || '').trim();
    if (!plain) throw new Error('اكتب الرسالة الأول');
    html = '<div dir="rtl">' + esc_(plain).replace(/\n/g, '<br>') + '</div>';
  }
  thread.replyAll(plain, { htmlBody: html });
  sb_('rpc/mail_mark_sent', token, { p_kind: kind, p_ids: ids, p_subject: subject, p_ok: true, p_error: null, p_body: plain });
  return { sent: true, subject: thread.getFirstMessageSubject() };
}

/**
 * A volunteer certificate to the management: a reply to the email with the subject that was written,
 * or a new email when there is none (the other management emails never start a new one).
 */
function certificateMail_(token, body) {
  const id = String(body.request || '');
  const info = sb_('rpc/certificate_mail_info', token, { p_request: id }) || {};
  const subject = String(body.subject || info.subject || '').trim();
  const plain = String(body.text || '').trim();
  try {
    if (!info.to) throw new Error('حط إيميل الإدارة في «إيميلات الإدارة» الأول');
    if (!subject) throw new Error('اكتب عنوان الإيميل');
    if (!plain) throw new Error('اكتب الرسالة');
    // the ID card photos, only from this project's storage
    const prefix = SUPABASE_URL + '/storage/v1/object/sign/id-cards/';
    const attachments = (body.photos || []).slice(0, 2).filter((u) => String(u).indexOf(prefix) === 0).map((u, i) => {
      const res = UrlFetchApp.fetch(String(u), { muteHttpExceptions: true });
      if (res.getResponseCode() !== 200) throw new Error('مقدرتش أجيب صورة البطاقة');
      const ext = (String(u).split('?')[0].match(/\.(\w+)$/) || [])[1] || 'jpg';
      return res.getBlob().setName((i ? 'البطاقة ضهر' : 'البطاقة وش') + '.' + ext);
    });
    const html = '<div dir="rtl">' + esc_(plain).replace(/\n/g, '<br>') + '</div>';
    const thread = findThread_(subject, info.to);
    if (thread) thread.replyAll(plain, { htmlBody: html, attachments: attachments });
    else GmailApp.sendEmail(info.to, subject, plain, { htmlBody: html, attachments: attachments });
    sb_('rpc/certificate_mailed', token, { p_request: id, p_subject: subject, p_ok: true, p_error: null, p_body: plain, p_new: !thread });
    return { sent: true, isNew: !thread, subject: thread ? thread.getFirstMessageSubject() : subject };
  } catch (err) {
    try { sb_('rpc/certificate_mailed', token, { p_request: id, p_subject: subject, p_ok: false, p_error: String((err && err.message) || err), p_body: plain }); } catch (e) { /* the error below says it all */ }
    throw err;
  }
}

/** Text made safe to put in an email's HTML. */
function esc_(v) {
  return String(v === null || v === undefined ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
