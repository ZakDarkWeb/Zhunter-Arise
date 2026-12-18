/**
 * Zhunter Arise — Sourcing sheet (Google Apps Script)
 *
 * Paste this whole file into your Google Sheet: Extensions → Apps Script → replace everything → Save.
 * Then: Deploy → New deployment → type "Web app" → Execute as: Me → Who has access: Anyone → Deploy.
 * Copy the "Web app URL" and paste it in Zhunter Arise → Settings → Google Sheet (Sourcing) → Connect.
 *
 * The extension sends this key with every request. Only someone with this key can read or write.
 * Do not share this script text after the key is filled in.
 */
var ZH_KEY = '__ZH_KEY__';
var ZH_SHEET = 'ZH Sources';
var ZH_HEAD = ['Date', 'Store', 'Title', 'Source link', 'Source key', 'Source price', 'Temu price', 'SKU code', 'Goods ID', 'Previous links'];
var C = { date: 0, store: 1, title: 2, url: 3, key: 4, price: 5, temu: 6, code: 7, gid: 8, prev: 9 };

// Team Chat tabs
var ZH_CHAT = 'ZH Chat';
var ZH_CHAT_HEAD = ['Time', 'Message ID', 'Author', 'Author ID', 'Text', 'Mentions', 'Reply to'];
var CH = { ts: 0, id: 1, author: 2, authorId: 3, text: 4, mentions: 5, replyTo: 6 };
var ZH_MEM = 'ZH Members';
var ZH_MEM_HEAD = ['Member ID', 'Name', 'Last seen'];
var MEM_MAX = 500;
var CHAT_MAX = 2000;

function doPost(e) {
  var req;
  try { req = JSON.parse(e && e.postData ? e.postData.contents : '{}'); } catch (err) { return zhOut({ ok: false, error: 'Bad request' }); }
  if (!req || req.token !== ZH_KEY || ZH_KEY.indexOf('__') === 0) return zhOut({ ok: false, error: 'invalid connection key' });
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var base = zhBase();
    if (req.action === 'ping') return zhOut(base);
    if (req.action === 'view') return zhOut(zhMerge(base, zhView()));
    if (req.action === 'add') return zhOut(zhMerge(base, zhAdd(req.rows)));
    if (req.action === 'viewAdd') return zhOut(zhMerge(base, zhViewAdd(req)));
    // Team Chat (shared sheet)
    if (req.action === 'chatList') return zhOut(zhMerge(base, zhChatList(req)));
    if (req.action === 'chatPost') return zhOut(zhMerge(base, zhChatPost(req)));
    if (req.action === 'memberUpsert') return zhOut(zhMerge(base, zhMemberUpsert(req)));
    if (req.action === 'memberList') return zhOut(zhMerge(base, { members: zhMembers() }));
    return zhOut({ ok: false, error: 'unsupported action' });
  } catch (err) {
    return zhOut({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return zhOut({ ok: true, info: 'Zhunter Arise sourcing sheet is running.' });
}

// ── helpers ──────────────────────────────────────────────────
function zhOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function zhMerge(a, b) { var o = {}, k; for (k in a) o[k] = a[k]; for (k in b) o[k] = b[k]; return o; }
function zhBase() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return { ok: true, spreadsheetId: ss.getId(), title: ss.getName(), tab: ZH_SHEET, v: 1 };
}

function zhSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(ZH_SHEET);
  if (!sh) {
    sh = ss.insertSheet(ZH_SHEET);
    sh.getRange(1, 1, 1, ZH_HEAD.length).setValues([ZH_HEAD]).setFontWeight('bold').setBackground('#EEF2FF');
    sh.setFrozenRows(1);
    sh.setColumnWidth(C.title + 1, 320);
    sh.setColumnWidth(C.url + 1, 320);
    sh.setColumnWidth(C.prev + 1, 260);
    sh.getRange('F:G').setNumberFormat('$#,##0.00');
    sh.getRange('H:I').setNumberFormat('@');
  }
  return sh;
}

function zhRows(sh) {
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, ZH_HEAD.length).getValues();
}

function zhNum(v) { var n = Number(String(v === undefined || v === null ? '' : v).replace(/[$,\s]/g, '')); return isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : ''; }
function zhStr(v, max) { return String(v === undefined || v === null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max || 500); }
function zhLow(v) { return zhStr(v).toLowerCase(); }
function zhLines(v, max) { return String(v === undefined || v === null ? '' : v).split(/\n+/).map(function (x) { return x.trim(); }).filter(String).join('\n').slice(0, max || 5000); }

/** Stable key for a source link: WALMART-123, AMAZON-B0XXXX, SAMSCLUB-123, else host + id. */
function zhKey(url) {
  var u = String(url || ''), m;
  var host = (u.match(/^https?:\/\/([^\/?#]+)/i) || [])[1] || '';
  host = host.toLowerCase().replace(/^www\./, '');
  if (/walmart\./.test(host) && (m = u.match(/\/ip\/(?:[^\/]+\/)?(\d{6,})/))) return 'WALMART-' + m[1];
  if (/samsclub\./.test(host) && (m = u.match(/(?:\/ip\/(?:[^\/]+\/)?|prod)(\d{6,})/i))) return 'SAMSCLUB-' + m[1];
  if (/amazon\./.test(host) && (m = u.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i))) return 'AMAZON-' + m[1].toUpperCase();
  if (/aliexpress\./.test(host) && (m = u.match(/\/item\/(\d{6,})/))) return 'ALIEXPRESS-' + m[1];
  if (/alibaba\./.test(host) && (m = u.match(/(\d{9,})\.html/))) return 'ALIBABA-' + m[1];
  if (host && (m = u.match(/(\d{6,})/))) return host.split('.')[0].toUpperCase() + '-' + m[1];
  return '';
}

// ── actions ──────────────────────────────────────────────────
/** Rows from a Temu export/upload. Updates the same store + SKU code, else appends. */
function zhAdd(rows) {
  if (!rows || !rows.length) return { added: 0, updated: 0 };
  rows = rows.slice(0, 1000);
  var sh = zhSheet(), data = zhRows(sh), now = new Date();
  var index = {};
  for (var i = 0; i < data.length; i++) {
    var k1 = zhLow(data[i][C.store]) + '|' + zhLow(data[i][C.code]);
    if (zhStr(data[i][C.code])) index[k1] = i;
  }
  var added = [], addedAt = {}, updated = 0;
  for (var r = 0; r < rows.length; r++) {
    var x = rows[r] || {};
    var url = zhStr(x.url, 2000);
    if (!/^https?:\/\//i.test(url)) continue;
    var code = zhStr(x.code, 100), store = zhStr(x.store, 100);
    var line = [now, store, zhStr(x.title, 300), url, zhStr(x.key, 100) || zhKey(url), zhNum(x.price), zhNum(x.temu), code, '', ''];
    var key = zhLow(store) + '|' + zhLow(code);
    if (code && index.hasOwnProperty(key)) {
      var row = data[index[key]];
      line[C.gid] = row[C.gid];
      line[C.prev] = row[C.prev];
      if (zhStr(row[C.url]) && zhStr(row[C.url]) !== url) line[C.prev] = zhLines([row[C.prev], row[C.url]].join('\n'));
      if (line[C.price] === '') line[C.price] = row[C.price];
      sh.getRange(index[key] + 2, 1, 1, ZH_HEAD.length).setValues([line]);
      data[index[key]] = line;
      updated++;
    } else if (code && addedAt.hasOwnProperty(key)) {
      added[addedAt[key]] = line;   // same SKU twice in one export: keep the last
    } else {
      added.push(line);
      if (code) addedAt[key] = added.length - 1;
    }
  }
  if (added.length) sh.getRange(sh.getLastRow() + 1, 1, added.length, ZH_HEAD.length).setValues(added);
  return { added: added.length, updated: updated };
}

/** Everything the extension shows on Temu Seller Center. */
function zhView() {
  var data = zhRows(zhSheet());
  var costs = {}, codes = {}, gids = {};
  for (var i = 0; i < data.length; i++) {
    var row = data[i], url = zhStr(row[C.url], 2000);
    if (!url) continue;
    var price = zhNum(row[C.price]), key = zhStr(row[C.key]) || zhKey(url);
    var entry = { url: url, price: price, store: zhStr(row[C.store]), title: zhStr(row[C.title], 200) };
    if (key && price !== '') costs[key] = price;
    var code = zhStr(row[C.code]).toUpperCase();
    if (code) {
      codes[zhLow(row[C.store]) + '|' + code] = entry;   // this store first
      if (!codes[code] || zhLow(row[C.store]) === '') codes[code] = entry;   // any store as fallback
    }
    var gid = zhStr(row[C.gid]);
    if (gid) gids[gid] = entry;
  }
  return { costs: costs, codes: codes, gids: gids, count: data.length };
}

/** "+ Add source" / "✎ Edit" from Temu Seller Center. */
function zhViewAdd(req) {
  var gid = zhStr(req.goodsId, 40), url = zhStr(req.url, 2000), code = zhStr(req.code, 100).toUpperCase();
  if (!/^\d{5,}$/.test(gid)) throw new Error('Goods ID missing');
  if (!/^https?:\/\//i.test(url)) throw new Error('Source link missing');
  var sh = zhSheet(), data = zhRows(sh), store = zhStr(req.store, 100), price = zhNum(req.price);
  var at = -1, i;
  for (i = 0; i < data.length && at < 0; i++) if (zhStr(data[i][C.gid]) === gid) at = i;
  if (at < 0 && code) {
    for (i = 0; i < data.length && at < 0; i++) {
      var c = zhStr(data[i][C.code]).toUpperCase();
      if (c && (c === code || code.indexOf(c + '-') === 0) && !zhStr(data[i][C.gid]) && (!store || !zhStr(data[i][C.store]) || zhLow(data[i][C.store]) === zhLow(store))) at = i;
    }
  }
  var line;
  if (at >= 0) {
    line = data[at].slice();
    var oldUrl = zhStr(line[C.url], 2000);
    if (oldUrl && oldUrl !== url) line[C.prev] = zhLines([line[C.prev], oldUrl].join('\n'));
    line[C.date] = new Date();
    line[C.url] = url;
    line[C.key] = zhKey(url);
    if (price !== '') line[C.price] = price;
    line[C.gid] = gid;
    if (!zhStr(line[C.store]) && store) line[C.store] = store;
    if (!zhStr(line[C.title])) line[C.title] = zhStr(req.title, 300);
    sh.getRange(at + 2, 1, 1, ZH_HEAD.length).setValues([line]);
  } else {
    line = [new Date(), store, zhStr(req.title, 300), url, zhKey(url), price, '', code, gid, ''];
    sh.getRange(sh.getLastRow() + 1, 1, 1, ZH_HEAD.length).setValues([line]);
  }
  return { goodsId: gid, entry: { url: url, price: zhNum(line[C.price]), store: zhStr(line[C.store]), title: zhStr(line[C.title], 200) } };
}

// ── Team Chat ────────────────────────────────────────────────
function zhChatSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(ZH_CHAT);
  if (!sh) {
    sh = ss.insertSheet(ZH_CHAT);
    sh.getRange(1, 1, 1, ZH_CHAT_HEAD.length).setValues([ZH_CHAT_HEAD]).setFontWeight('bold').setBackground('#EEF2FF');
    sh.setFrozenRows(1);
    sh.setColumnWidth(CH.text + 1, 360);
    sh.setColumnWidth(CH.mentions + 1, 220);
  }
  return sh;
}
function zhMemSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(ZH_MEM);
  if (!sh) {
    sh = ss.insertSheet(ZH_MEM);
    sh.getRange(1, 1, 1, ZH_MEM_HEAD.length).setValues([ZH_MEM_HEAD]).setFontWeight('bold').setBackground('#EEF2FF');
    sh.setFrozenRows(1);
  }
  return sh;
}

/** Return messages newer than req.since (epoch ms). */
function zhChatList(req) {
  var sh = zhChatSheet();
  var n = sh.getLastRow() - 1;
  var since = Number(req && req.since) || 0;
  var members = zhMembers();
  if (n < 1) return { messages: [], members: members, now: Date.now() };
  // Only read the tail (most recent 300 rows) for speed.
  var take = Math.min(n, 300);
  var start = 2 + (n - take);
  var rows = sh.getRange(start, 1, take, ZH_CHAT_HEAD.length).getValues();
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var ts = r[CH.ts] instanceof Date ? r[CH.ts].getTime() : Number(r[CH.ts]) || 0;
    if (ts <= since) continue;
    var mentions = [];
    try { mentions = JSON.parse(r[CH.mentions] || '[]'); } catch (e) { mentions = []; }
    out.push({
      ts: ts,
      id: zhStr(r[CH.id], 40),
      author: zhStr(r[CH.author], 60),
      authorId: zhStr(r[CH.authorId], 40),
      text: zhStr(r[CH.text], 2000),
      mentions: mentions,
      replyTo: zhStr(r[CH.replyTo], 40)
    });
  }
  return { messages: out, members: members, now: Date.now() };
}

/** Append a chat message. */
function zhChatPost(req) {
  var text = zhStr(req.text, 2000);
  var author = zhStr(req.author, 60) || 'Member';
  var authorId = zhStr(req.authorId, 40);
  if (!text && !(req.mentions && req.mentions.length)) throw new Error('Empty message');
  var id = zhStr(req.id, 40) || ('m_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
  var mentions = [];
  try { mentions = (req.mentions || []).slice(0, 20); } catch (e) { mentions = []; }
  var sh = zhChatSheet();
  var now = new Date();
  var line = [now, id, author, authorId, text, JSON.stringify(mentions), zhStr(req.replyTo, 40)];
  sh.appendRow(line);
  // Trim very old messages so the sheet never grows without bound.
  var n = sh.getLastRow() - 1;
  if (n > CHAT_MAX) sh.deleteRows(2, n - CHAT_MAX);
  if (authorId) zhMemberUpsert({ memberId: authorId, name: author });
  return { posted: { ts: now.getTime(), id: id, author: author, authorId: authorId, text: text, mentions: mentions, replyTo: zhStr(req.replyTo, 40) } };
}

function zhMembers() {
  var sh = zhMemSheet();
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  var rows = sh.getRange(2, 1, n, ZH_MEM_HEAD.length).getValues();
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var id = zhStr(rows[i][0], 40);
    if (!id) continue;
    out.push({ id: id, name: zhStr(rows[i][1], 60) || 'Member', seen: rows[i][2] instanceof Date ? rows[i][2].getTime() : Number(rows[i][2]) || 0 });
  }
  return out;
}

/** Register / rename a member and stamp last-seen. */
function zhMemberUpsert(req) {
  var id = zhStr(req.memberId, 40);
  if (!id) throw new Error('memberId missing');
  var name = zhStr(req.name, 60) || 'Member';
  var sh = zhMemSheet();
  var n = sh.getLastRow() - 1;
  var data = n > 0 ? sh.getRange(2, 1, n, ZH_MEM_HEAD.length).getValues() : [];
  var at = -1;
  for (var i = 0; i < data.length; i++) if (zhStr(data[i][0], 40) === id) { at = i; break; }
  var line = [id, name, new Date()];
  if (at >= 0) sh.getRange(at + 2, 1, 1, ZH_MEM_HEAD.length).setValues([line]);
  else {
    sh.appendRow(line);
    var m = sh.getLastRow() - 1;
    if (m > MEM_MAX) sh.deleteRows(2, m - MEM_MAX);
  }
  return { member: { id: id, name: name } };
}
