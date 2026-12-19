/**
 * Zhunter Arise v11.0.2 — Team Chat, Shared Product Catalog & License Control
 * Paste into: Google Sheet -> Extensions -> Apps Script -> Code.gs
 * Deploy as: Web app (Execute as: Me, Who has access: Anyone)
 */

const SECRET_KEY = ''; // Optional shared secret
const OWNER_KEY = PropertiesService.getScriptProperties().getProperty('ZH_OWNER_API_KEY') || 'BASIT-OWNER-2026';
const SHEET_CHAT = 'Team_Chat';
const SHEET_PRODUCTS = 'Listed_Products';
const SHEET_LICENSES = 'Licenses';
const SHEET_HISTORY = 'Code_History';

function getOrCreateSheet(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(headers);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#eef2ff');
    sh.setFrozenRows(1);
  }
  return sh;
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function isDeviceBlocked(ss, deviceId) {
  const id = String(deviceId || '').trim().toUpperCase();
  if (!id) return false;
  const sh = ss.getSheetByName(SHEET_LICENSES);
  if (!sh) return false;
  const lastRow = sh.getLastRow();
  if (lastRow <= 1) return false;
  const rows = sh.getRange(2, 1, lastRow - 1, 4).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim().toUpperCase() === id) {
      const st = String(rows[i][2] || 'active').trim().toLowerCase();
      if (st === 'revoked') return true;
      const rawExp = rows[i][3];
      let ov = '';
      if (rawExp instanceof Date && !isNaN(rawExp.getTime())) {
        ov = Utilities.formatDate(rawExp, 'UTC', 'yyyy-MM-dd');
      } else if (rawExp) {
        ov = String(rawExp).trim();
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(ov)) {
        const endMs = new Date(ov + 'T23:59:59Z').getTime();
        if (Date.now() > endMs) return true;
      }
      return false;
    }
  }
  return false;
}

// The license issuer signs the payload with P-256/SHA-256. All verification
// operands below are public; signing keys are never loaded by the web app.
function licenseIdentity(code) {
  if (!/^ZHA-[A-Za-z0-9_-]{100,460}$/.test(code || '')) throw Error('Activate your license first');
  const encoded = code.slice(4);
  const raw = Utilities.base64DecodeWebSafe(encoded.padEnd(Math.ceil(encoded.length / 4)*4,'='));
  const bytes = raw.map(b => b & 255);
  const size = bytes.length - 64;
  if (!(bytes[0] === 1 && size === 15 || bytes[0] === 2 && size === 16 + bytes[15])) throw Error('Invalid license format');
  const expiry = bytes[11] * 256 + bytes[12];
  if (expiry && Date.now() >= (expiry + 1) * 86400000) throw Error('License expired');
  const hex = a => a.map(v => (v & 255).toString(16).padStart(2,'0')).join('');
  const cache = CacheService.getScriptCache();
  const key = 'verified:' + hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw));
  if (!cache.get(key)) {
    const hash = hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw.slice(0,size)));
    if (!validIssuerSignature(hash, hex(bytes.slice(size,size+32)), hex(bytes.slice(size+32)))) throw Error('Invalid license');
    cache.put(key, '1', 1800);
  }
  let bits = bytes.slice(1,11).map(x=>x.toString(2).padStart(8,'0')).join('');
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const id = bits.match(/.{5}/g).map(x=>alphabet[parseInt(x,2)]).join('').match(/.{4}/g).join('-');
  const name = bytes[0] === 2 ? Utilities.newBlob(raw.slice(16,size)).getDataAsString('UTF-8').trim() : '';
  return { id, name: name || 'Member ' + id.slice(-4), owner: false };
}

function validIssuerSignature(hash, rHex, sHex) {
  const B0 = BigInt(0), B1 = BigInt(1), B2 = BigInt(2), B3 = BigInt(3);
  const p = BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
  const n = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
  const integer = h => BigInt('0x' + h);
  const r = integer(rHex), sigS = integer(sHex);
  if (r <= B0 || r >= n || sigS <= B0 || sigS >= n) return false;
  const mod = (a,m) => ((a % m) + m) % m;
  function inverse(a,m) {
    let x = B1, y = B0, b = m;
    while (b) { const q = a / b; [a,b] = [b,a % b]; [x,y] = [y,x-q*y]; }
    return mod(x,m);
  }
  function add(a,b) {
    if (!a || !b) return a || b;
    const [x,y] = a, [u,v] = b;
    if (x === u && mod(y+v,p) === B0) return null;
    const slope = x === u ? mod((B3*x*x-B3)*inverse(B2*y,p),p) : mod((v-y)*inverse(mod(u-x,p),p),p);
    const nextX = mod(slope*slope-x-u,p);
    return [nextX,mod(slope*(x-nextX)-y,p)];
  }
  function multiply(k,point) {
    let sum = null;
    while (k) { if (k & B1) sum = add(sum,point); point = add(point,point); k >>= B1; }
    return sum;
  }
  const generator = [integer('6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'),integer('4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')];
  const issuer = [integer('839f76aedc530361389d0310f485c32984cb52256322a83336b6f1f579c81f1a'),integer('2d31021b37ecbe03f70eb2eca0723d383038e37d6bba1a7ef7bb2c234d0ad413')];
  const w = inverse(sigS,n);
  const point = add(multiply(integer(hash)*w % n,generator),multiply(r*w % n,issuer));
  return !!point && point[0] % n === r;
}

function catalogRequest(ss, data) {
  const user = OWNER_KEY && data.ownerKey === OWNER_KEY ? {owner:true,id:'OWNER',name:'Basit (Owner)'} : licenseIdentity(data.licenseCode);
  if (!user.owner && isDeviceBlocked(ss,user.id)) throw Error('License revoked or expired');
  const safe = x => { const t=String(x || ''); return t.startsWith('=') ? "'" + t : t; };
  const chat = getOrCreateSheet(ss,SHEET_CHAT,['Id','Timestamp','Member','Message','Product Title','Product URL']);
  if (data.action === 'chat_list') {
    const limit = Math.min(150, Math.max(1, Number(data.limit) || 60));
    const count = Math.min(limit,chat.getLastRow()-1);
    const rows = count ? chat.getRange(chat.getLastRow()-count+1,1,count,6).getValues() : [];
    const licSh = ss.getSheetByName(SHEET_LICENSES);
    const memSet = new Set(['Basit']);
    if (licSh && licSh.getLastRow() > 1) {
      const licRows = licSh.getRange(2, 1, licSh.getLastRow() - 1, 3).getValues();
      licRows.forEach(lr => {
        const st = String(lr[2] || 'active').trim().toLowerCase();
        const nm = String(lr[1] || '').replace(/\s*\(owner\)$/i, '').trim();
        if (st !== 'revoked' && nm) memSet.add(nm);
      });
    }
    return {ok:true,members:Array.from(memSet),messages:rows.map(r=>({id:r[0],ts:r[1],member:r[2],message:r[3],productTitle:r[4],productUrl:r[5]}))};
  }
  const products = getOrCreateSheet(ss,SHEET_PRODUCTS,['Id','Timestamp','Member','Store','Title','Price','URL','Image','Status','Listing Device ID']);
  if (!products.getRange(1,10).getValue()) products.getRange(1,10).setValue('Listing Device ID');
  const access = getOrCreateSheet(ss,'Store_Access',['Device ID','Temu Store']);
  const norm = x => String(x || '').trim().toLowerCase();
  const stores = new Set(access.getDataRange().getValues().slice(1).filter(r=>norm(r[0])===norm(user.id)).map(r=>norm(r[1])).filter(Boolean));
  const rows = products.getDataRange().getValues().slice(1);
  const allowed = r => user.owner || (norm(r[9])===norm(user.id) && stores.has(norm(r[3])));
  if (data.action === 'product_list') return {ok:true,isOwner:user.owner,products:rows.filter(allowed).reverse().map(r=>({id:String(r[0]),ts:r[1],member:r[2],store:r[3],title:r[4],price:r[5],url:r[6],image:r[7],status:r[8]}))};
  if (data.action === 'product_add') {
    const items = Array.isArray(data.items) ? data.items : [];
    if (items.length>50) throw Error('Too many products');
    const dedup = r=>JSON.stringify([norm(r[9]),norm(r[3]),String(r[6]).trim()]);
    const known = new Set(rows.map(dedup)), incoming=[];
    for (const item of items) {
      const store = String(item.store || '').trim().slice(0,100);
      if (!store || (!user.owner && !stores.has(norm(store)))) throw Error('Owner must assign this Temu store to your device in Store_Access');
      if (!/^https?:\/\//i.test(item.url || '')) throw Error('Valid product link required');
      const row=[Utilities.getUuid(),new Date().toISOString(),safe(user.name),safe(store),safe(item.title),safe(item.price),String(item.url).slice(0,2000),/^https?:\/\//i.test(item.image || '')?item.image:'','listed',user.id];
      const k=dedup(row); if (!known.has(k)) { known.add(k); incoming.push(row); }
    }
    if(incoming.length) products.getRange(products.getLastRow()+1,1,incoming.length,10).setValues(incoming);
    return {ok:true,added:incoming.length};
  }
  const msg = String(data.message || '').trim().slice(0,1000);
  if (data.productTitle || data.productUrl) throw Error('Select a product from the catalog');
  const row = data.productId ? rows.find(r=>String(r[0])===String(data.productId) && allowed(r)) : null;
  if (data.productId && (!row || !/^https?:\/\//i.test(row[6]))) throw Error('Product unavailable for this license and store');
  if (!row && !msg) throw Error('Empty message');
  const id=Utilities.getUuid(), ts=new Date().toISOString();
  chat.appendRow([id,ts,safe(user.name),safe(msg),row?safe(row[4]):'',row?row[6]:'']);
  return {ok:true,id,ts};
}

function doPost(e) {
  try {
    const raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const data = JSON.parse(raw);
    if (SECRET_KEY && String(data.secret || '') !== SECRET_KEY) {
      return jsonOut({ ok: false, error: 'Invalid secret' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const now = new Date();
    const action = String(data.action || 'chat_send').trim();

    // 1. Clear Chat (Owner only)
    if (action === 'chat_clear') {
      if (!OWNER_KEY || String(data.ownerKey || '') !== OWNER_KEY) {
        return jsonOut({ ok: false, error: 'Owner key required' });
      }
      const chatSheet = getOrCreateSheet(ss, SHEET_CHAT, ['Id', 'Timestamp', 'Member', 'Message', 'Product Title', 'Product URL']);
      const lastRow = chatSheet.getLastRow();
      if (lastRow > 1) chatSheet.deleteRows(2, lastRow - 1);
      return jsonOut({ ok: true, cleared: true });
    }

    if (['chat_list','product_list','product_add','chat_send'].includes(action)) {
      if (data.protocol !== 2) throw Error('Update the extension to use Team Chat');
      const lock = LockService.getScriptLock();
      lock.waitLock(15000);
      try { return jsonOut({...catalogRequest(ss,data),protocol:2}); } finally {lock.releaseLock();}
    }

    // 3. Set / Revoke / Expire License (Owner only)
    if (action === 'license_set') {
      if (!OWNER_KEY || String(data.ownerKey || '') !== OWNER_KEY) {
        return jsonOut({ ok: false, error: 'Owner key required' });
      }
      const deviceId = String(data.deviceId || '').trim().toUpperCase();
      if (!deviceId) return jsonOut({ ok: false, error: 'Device ID required' });

      const licSheet = getOrCreateSheet(ss, SHEET_LICENSES, [
        'Device ID', 'Member Name', 'Status', 'Override Expiry', 'Updated At', 'Note'
      ]);
      const status = String(data.status || 'active').trim().toLowerCase() === 'revoked' ? 'revoked' : 'active';
      const overrideExpiry = String(data.overrideExpiry || '').trim().slice(0, 20);
      const memberName = String(data.memberName || '').trim().slice(0, 80);
      const note = String(data.note || '').trim().slice(0, 200);

      const lastRow = licSheet.getLastRow();
      let foundRow = -1;
      if (lastRow > 1) {
        const ids = licSheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = 0; i < ids.length; i++) {
          if (String(ids[i][0] || '').trim().toUpperCase() === deviceId) {
            foundRow = i + 2;
            break;
          }
        }
      }
      if (foundRow > 0) {
        const cur = licSheet.getRange(foundRow, 1, 1, 6).getValues()[0];
        licSheet.getRange(foundRow, 1, 1, 6).setValues([[
          deviceId,
          memberName || String(cur[1] || ''),
          status,
          overrideExpiry,
          now.toISOString(),
          note || String(cur[5] || '')
        ]]);
      } else {
        licSheet.appendRow([deviceId, memberName, status, overrideExpiry, now.toISOString(), note]);
      }
      return jsonOut({ ok: true, deviceId, status, overrideExpiry });
    }

    // 4. Save Generated Code History (Owner only)
    if (action === 'history_add') {
      if (!OWNER_KEY || String(data.ownerKey || '') !== OWNER_KEY) {
        return jsonOut({ ok: false, error: 'Owner key required' });
      }
      const items = Array.isArray(data.items) ? data.items : (data.item ? [data.item] : []);
      const hSheet = getOrCreateSheet(ss, SHEET_HISTORY, ['Name', 'Device ID', 'Expiry Day', 'Code', 'Created At']);
      const lastRow = hSheet.getLastRow();
      const existing = new Set();
      if (lastRow > 1) {
        hSheet.getRange(2, 4, lastRow - 1, 1).getValues().forEach(r => {
          if (r[0]) existing.add(String(r[0]).trim());
        });
      }
      let added = 0;
      for (const it of items) {
        const code = String(it.code || '').trim();
        if (!code || existing.has(code)) continue;
        existing.add(code);
        hSheet.appendRow([
          String(it.name || '').trim().slice(0, 80),
          String(it.device || '').trim().toUpperCase().slice(0, 30),
          Number(it.exp || 0),
          code,
          Number(it.created || Date.now())
        ]);
        added++;
      }
      return jsonOut({ ok: true, added });
    }

    throw Error('Unknown action');
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    const action = String(params.action || '').trim();
    if (SECRET_KEY && String(params.secret || '') !== SECRET_KEY) {
      return jsonOut({ ok: false, error: 'Invalid secret' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();

    if (action === 'chat_list' || action === 'product_list') throw Error('Use updated Team Chat');
    if (action === 'chat_protocol') return jsonOut({ ok:true, protocol:2 });

    // 3. License Check (auto-registers active device if not present)
    if (action === 'license_check') {
      const deviceId = String(params.deviceId || '').trim().toUpperCase();
      if (!deviceId) return jsonOut({ ok: false, error: 'Device ID required' });

      const licSheet = getOrCreateSheet(ss, SHEET_LICENSES, [
        'Device ID', 'Member Name', 'Status', 'Override Expiry', 'Updated At', 'Note'
      ]);
      const lastRow = licSheet.getLastRow();
      let foundRow = -1;
      let rowData = null;
      if (lastRow > 1) {
        const rows = licSheet.getRange(2, 1, lastRow - 1, 6).getValues();
        for (let i = 0; i < rows.length; i++) {
          if (String(rows[i][0] || '').trim().toUpperCase() === deviceId) {
            foundRow = i + 2;
            rowData = rows[i];
            break;
          }
        }
      }

      const reqMember = String(params.member || '').trim().slice(0, 80);
      if (foundRow > 0 && rowData) {
        const curMember = String(rowData[1] || '').trim();
        if (!curMember && reqMember) {
          licSheet.getRange(foundRow, 2).setValue(reqMember);
        }
        const status = String(rowData[2] || 'active').trim().toLowerCase() === 'revoked' ? 'revoked' : 'active';
        const rawExp = rowData[3];
        let overrideExpiry = '';
        if (rawExp instanceof Date && !isNaN(rawExp.getTime())) {
          overrideExpiry = Utilities.formatDate(rawExp, 'UTC', 'yyyy-MM-dd');
        } else if (rawExp) {
          overrideExpiry = String(rawExp).trim().slice(0, 20);
        }
        return jsonOut({ ok: true, deviceId, status, overrideExpiry, memberName: curMember || reqMember });
      }

      if (String(params.register || '') === '1') {
        const codeExpiry = String(params.codeExpiry || 'Lifetime').trim().slice(0, 40);
        licSheet.appendRow([deviceId, reqMember, 'active', '', new Date().toISOString(), 'Code: ' + codeExpiry]);
      }
      return jsonOut({ ok: true, deviceId, status: 'active', overrideExpiry: '', memberName: reqMember });
    }

    // 4. List All Licenses (Owner only)
    if (action === 'license_list') {
      if (!OWNER_KEY || String(params.ownerKey || '') !== OWNER_KEY) {
        return jsonOut({ ok: false, error: 'Owner key required' });
      }
      const licSheet = getOrCreateSheet(ss, SHEET_LICENSES, [
        'Device ID', 'Member Name', 'Status', 'Override Expiry', 'Updated At', 'Note'
      ]);
      const lastRow = licSheet.getLastRow();
      if (lastRow <= 1) return jsonOut({ ok: true, licenses: [] });
      const rows = licSheet.getRange(2, 1, lastRow - 1, 6).getValues();
      const licenses = rows.map(r => {
        let ov = '';
        if (r[3] instanceof Date && !isNaN(r[3].getTime())) {
          ov = Utilities.formatDate(r[3], 'UTC', 'yyyy-MM-dd');
        } else if (r[3]) {
          ov = String(r[3]).trim();
        }
        return {
          deviceId: String(r[0] || '').trim().toUpperCase(),
          memberName: String(r[1] || '').trim(),
          status: String(r[2] || 'active').trim().toLowerCase() === 'revoked' ? 'revoked' : 'active',
          overrideExpiry: ov,
          updatedAt: r[4] ? new Date(r[4]).toISOString() : '',
          note: String(r[5] || '').trim()
        };
      }).filter(x => x.deviceId);
      return jsonOut({ ok: true, licenses });
    }

    // 5. Team Performance / Daily Hunt Analytics (Owner only)
    if (action === 'analytics') {
      if (!OWNER_KEY || String(params.ownerKey || '') !== OWNER_KEY) {
        return jsonOut({ ok: false, error: 'Owner key required' });
      }
      const prodSheet = getOrCreateSheet(ss, SHEET_PRODUCTS, [
        'Id', 'Timestamp', 'Member', 'Store', 'Title', 'Price', 'URL', 'Image', 'Status', 'Listing Device ID'
      ]);
      const lastRow = prodSheet.getLastRow();
      if (lastRow <= 1) {
        return jsonOut({ ok: true, summary: { total: 0, today: 0, week: 0, membersCount: 0 }, leaderboard: [], recent: [] });
      }
      const rows = prodSheet.getRange(2, 1, lastRow - 1, 9).getValues();
      const now = new Date();
      const todayKey = Utilities.formatDate(now, ss.getSpreadsheetTimeZone() || 'UTC', 'yyyy-MM-dd');
      const weekAgoMs = now.getTime() - 7 * 86400000;

      const byMember = {};
      let total = 0, todayCnt = 0, weekCnt = 0;
      const recent = [];

      for (let i = rows.length - 1; i >= 0; i--) {
        const r = rows[i];
        const tsRaw = r[1] ? new Date(r[1]) : null;
        const tsMs = tsRaw && !isNaN(tsRaw.getTime()) ? tsRaw.getTime() : 0;
        const tsIso = tsMs ? tsRaw.toISOString() : '';
        const dayKey = tsMs ? Utilities.formatDate(tsRaw, ss.getSpreadsheetTimeZone() || 'UTC', 'yyyy-MM-dd') : '';
        const member = String(r[2] || 'Unknown').replace(/\s*\(owner\)$/i, '').trim() || 'Unknown';
        const store = String(r[3] || 'other').trim();
        const title = String(r[4] || '').trim();
        const price = String(r[5] || '').trim();
        const url = String(r[6] || '').trim();

        total++;
        const isToday = dayKey === todayKey;
        const isWeek = tsMs >= weekAgoMs;
        if (isToday) todayCnt++;
        if (isWeek) weekCnt++;

        if (!byMember[member]) {
          byMember[member] = { member, today: 0, week: 0, total: 0, stores: {}, lastTs: tsIso };
        }
        const m = byMember[member];
        m.total++;
        if (isToday) m.today++;
        if (isWeek) m.week++;
        if (store) m.stores[store] = (m.stores[store] || 0) + 1;
        if (tsIso && (!m.lastTs || tsIso > m.lastTs)) m.lastTs = tsIso;

        if (recent.length < 30) {
          recent.push({ ts: tsIso, member, store, title, price, url });
        }
      }

      const leaderboard = Object.keys(byMember).map(k => {
        const m = byMember[k];
        return {
          member: m.member,
          today: m.today,
          week: m.week,
          total: m.total,
          stores: Object.keys(m.stores),
          lastTs: m.lastTs
        };
      }).sort((a, b) => (b.today - a.today) || (b.week - a.week) || (b.total - a.total));

      return jsonOut({
        ok: true,
        summary: { total, today: todayCnt, week: weekCnt, membersCount: leaderboard.length },
        leaderboard,
        recent
      });
    }

    // 6. List Cloud Code History (Owner only)
    if (action === 'history_list') {
      if (!OWNER_KEY || String(params.ownerKey || '') !== OWNER_KEY) {
        return jsonOut({ ok: false, error: 'Owner key required' });
      }
      const hSheet = getOrCreateSheet(ss, SHEET_HISTORY, ['Name', 'Device ID', 'Expiry Day', 'Code', 'Created At']);
      const lastRow = hSheet.getLastRow();
      if (lastRow <= 1) return jsonOut({ ok: true, history: [] });
      const rows = hSheet.getRange(2, 1, lastRow - 1, 5).getValues();
      const history = rows.map(r => ({
        name: String(r[0] || ''),
        device: String(r[1] || ''),
        exp: Number(r[2] || 0),
        code: String(r[3] || ''),
        created: Number(r[4] || 0)
      })).filter(x => x.code).sort((a, b) => (b.created || 0) - (a.created || 0));
      return jsonOut({ ok: true, history });
    }

    return jsonOut({ ok: true, service: 'Zhunter Arise v11.2.2' });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}
