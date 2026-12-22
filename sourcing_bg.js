/**
 * Zhunter Arise — Sourcing sheet: background part (loaded by sw.js next to background.js).
 *
 * Talks to the user's own Google Sheet (Apps Script web app, see sourcing_apps_script.gs).
 * Uses its own port name ("zh-sourcing") so it never collides with the main background's messages.
 *
 * Storage (chrome.storage.local):
 *   zsCfg     { url, token, sid, title, auto }   connection
 *   zsData    { costs, codes, gids, title, count, at }   last "view" answer (shown on Temu Seller Center)
 *   zsErr     last error text
 *   zsPending rows that could not be sent yet (retried on the next sync)
 *   zhLicState { active, until }   written by license.js
 */
(function () {
  'use strict';

  const PORT = 'zh-sourcing';
  const ALARM = 'zs-refresh';
  const EXEC_RE = /^https:\/\/script\.google\.com\/(?:a\/[^/]+\/)?macros\/s\/[A-Za-z0-9_-]+\/exec$/;
  const SELLER_RE = /^https:\/\/seller\.temu\.com\//;
  const MAX_PENDING = 3000;

  const get = keys => chrome.storage.local.get(keys);
  const set = obj => chrome.storage.local.set(obj);

  const REMOTE_LIC_URL = 'https://script.google.com/macros/s/AKfycbwrmqrKYUXLJkH75V4DQrZAb_fxOWY2rpihUQ8ReyAiMA7AaoAEVyJxJUIPzdYttWaB/exec';
  const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  function hexToDevId(hex) {
    if (!hex || !/^[0-9a-f]{20}$/i.test(hex)) return '';
    const bytes = hex.match(/../g).map(h => parseInt(h, 16));
    let bits = 0, val = 0, out = '';
    for (const b of bytes) {
      val = (val << 8) | b; bits += 8;
      while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; }
    }
    if (bits > 0) out += B32[(val << (5 - bits)) & 31];
    return out.match(/.{1,4}/g).join('-');
  }

  let _lastBgLicCheck = 0;
  async function checkRemoteRevokeBg(force = false) {
    if (!force && Date.now() - _lastBgLicCheck < 15000) return;
    _lastBgLicCheck = Date.now();
    try {
      const { zhLicDevice, zhLicState, zhTeamChatCfg } = await get(['zhLicDevice', 'zhLicState', 'zhTeamChatCfg']);
      const devId = (zhLicState && zhLicState.deviceId) || hexToDevId(zhLicDevice);
      if (!devId) return;
      const base = (zhTeamChatCfg && zhTeamChatCfg.url) || REMOTE_LIC_URL;
      const u = new URL(base);
      u.searchParams.set('action', 'license_check');
      u.searchParams.set('deviceId', devId);
      const r = await fetch(u.toString(), { signal: AbortSignal.timeout(5000) });
      const d = await r.json();
      if (!d || !d.ok) return;
      let blocked = String(d.status || '').toLowerCase() === 'revoked';
      if (!blocked && /^\d{4}-\d{2}-\d{2}$/.test(String(d.overrideExpiry || ''))) {
        const endMs = Date.parse(d.overrideExpiry + 'T23:59:59Z');
        if (!Number.isNaN(endMs) && Date.now() > endMs) blocked = true;
      }
      if (blocked) {
        try { await chrome.storage.local.remove('zhLicCode'); await chrome.storage.sync.remove('zhLicCode'); } catch (_) {}
        await set({
          zhLicState: { active: false, until: 0, memberName: '', deviceId: devId },
          zhLicRemote: { deviceId: devId, status: d.status || 'revoked', overrideExpiry: d.overrideExpiry || '', ts: Date.now() }
        });
      }
    } catch (_) {}
  }

  async function licensed() {
    await checkRemoteRevokeBg(false);
    const { zhLicState: l } = await get('zhLicState');
    return !!(l && l.active && (!l.until || Date.now() < l.until));
  }

  async function call(cfg, action, extra) {
    if (!cfg || !cfg.url || !cfg.token) throw new Error('Google Sheet connect nahi hai.');
    const r = await fetch(cfg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...(extra || {}), action, token: cfg.token }),
      signal: AbortSignal.timeout(90000)
    });
    if (!r.ok) throw new Error('Sheet ne HTTP ' + r.status + ' diya.');
    let d;
    try { d = await r.json(); } catch (e) { throw new Error('Sheet se jawab nahi aaya — Deploy mein "Who has access: Anyone" check karein.'); }
    if (!d || !d.ok) {
      const m = String(d && d.error || 'Sheet ne mana kar diya.');
      throw new Error(/invalid connection key/i.test(m) ? 'Script ki key match nahi hui — "Copy script" dobara paste karke New version deploy karein.' : m);
    }
    if (cfg.sid && d.spreadsheetId && d.spreadsheetId !== cfg.sid) throw new Error('Yeh URL kisi aur sheet ka hai.');
    return d;
  }

  // ── Sync (view) ─────────────────────────────────────────────
  let busy = null;
  async function refresh() {
    if (busy) return busy;
    busy = (async () => {
      const { zsCfg } = await get('zsCfg');
      if (!zsCfg || !zsCfg.sid) return { ok: false, error: 'Not connected' };
      try {
        await flushPending(zsCfg);
        const d = await call(zsCfg, 'view');
        const data = { costs: d.costs || {}, codes: d.codes || {}, gids: d.gids || {}, title: String(d.title || ''), count: d.count || 0, at: Date.now() };
        await set({ zsData: data, zsErr: '' });
        if (d.title && d.title !== zsCfg.title) await set({ zsCfg: { ...zsCfg, title: d.title } });
        return { ok: true, at: data.at, count: data.count };
      } catch (e) {
        const m = String(e && e.message || e);
        await set({ zsErr: m });
        return { ok: false, error: m };
      }
    })();
    try { return await busy; } finally { busy = null; }
  }

  async function flushPending(cfg) {
    const { zsPending } = await get('zsPending');
    if (!Array.isArray(zsPending) || !zsPending.length) return;
    await call(cfg, 'add', { rows: zsPending.slice(0, 1000) });
    await set({ zsPending: zsPending.slice(1000) });
  }

  // ── Rows from a Temu export / upload ────────────────────────
  async function addRows(rows) {
    rows = (Array.isArray(rows) ? rows : []).filter(r => r && /^https?:\/\//i.test(String(r.url || ''))).slice(0, 1000);
    if (!rows.length) return { ok: true, added: 0, updated: 0 };
    const { zsCfg } = await get('zsCfg');
    if (!zsCfg || !zsCfg.sid) return { ok: false, error: 'Google Sheet connect nahi hai.' };
    try {
      const d = await call(zsCfg, 'add', { rows });
      refresh().catch(() => {});
      return { ok: true, added: d.added || 0, updated: d.updated || 0 };
    } catch (e) {
      const { zsPending } = await get('zsPending');
      const queue = (Array.isArray(zsPending) ? zsPending : []).concat(rows).slice(-MAX_PENDING);
      await set({ zsPending: queue, zsErr: String(e && e.message || e) });
      return { ok: false, queued: rows.length, error: String(e && e.message || e) };
    }
  }

  // ── Connect / disconnect ────────────────────────────────────
  async function connect(url) {
    url = String(url || '').trim();
    if (!EXEC_RE.test(url)) throw new Error('Yeh Web app URL nahi hai. Woh https://script.google.com/macros/s/…/exec jaisa hota hai.');
    const { zsCfg } = await get('zsCfg');
    if (!zsCfg || !zsCfg.token) throw new Error('Pehle "Copy script" dabayein aur script sheet mein paste karein.');
    const d = await call({ url, token: zsCfg.token }, 'ping');
    const cfg = { ...zsCfg, url, sid: d.spreadsheetId, title: d.title || '', auto: zsCfg.auto !== false };
    await set({ zsCfg: cfg, zsErr: '' });
    chrome.alarms.create(ALARM, { periodInMinutes: 15 });
    const r = await refresh();
    return { ok: true, title: cfg.title, sid: cfg.sid, count: r.count || 0 };
  }

  async function disconnect() {
    const { zsCfg } = await get('zsCfg');
    // keep the key so the same script keeps working after a reconnect
    await set({ zsCfg: zsCfg && zsCfg.token ? { token: zsCfg.token, auto: zsCfg.auto } : {} });
    await chrome.storage.local.remove(['zsData', 'zsErr', 'zsPending']);
    try { chrome.alarms.clear(ALARM); } catch (e) { /* ignore */ }
    return { ok: true };
  }

  // ── Temu Seller Center: "+ Add source" / "✎ Edit" ────────────
  async function viewAdd(m) {
    if (!(await licensed())) return { ok: false, error: 'Zhunter Arise activate nahi hai.' };
    const { zsCfg } = await get('zsCfg');
    if (!zsCfg || !zsCfg.sid) return { ok: false, error: 'Zhunter Arise mein Google Sheet connect nahi hai.' };
    const d = m.data || {};
    try {
      const r = await call(zsCfg, 'viewAdd', {
        goodsId: String(d.goodsId || ''), url: String(d.url || ''), price: d.price ?? '',
        title: String(d.title || '').slice(0, 300), store: String(d.store || '').slice(0, 100),
        code: String(d.code || '').slice(0, 100), change: d.change === true
      });
      const { zsData } = await get('zsData');
      const data = zsData || { costs: {}, codes: {}, gids: {}, at: Date.now() };
      data.gids = { ...(data.gids || {}), [r.goodsId]: r.entry };
      await set({ zsData: data });
      refresh().catch(() => {});
      return { ok: true, tab: r.tab || '' };
    } catch (e) {
      return { ok: false, error: String(e && e.message || e) };
    }
  }

  async function forSeller() {
    if (!(await licensed())) return { ok: true, data: null };
    const x = await get(['zsData', 'zsCfg']);
    if (x.zsCfg && x.zsCfg.sid && (!x.zsData || Date.now() - (x.zsData.at || 0) > 10 * 60000)) refresh().catch(() => {});
    return { ok: true, data: x.zsCfg && x.zsCfg.sid ? (x.zsData || null) : null };
  }

  // ── Team identity ───────────────────────────────────────────
  async function me() {
    let { zsMe } = await get('zsMe');
    if (!zsMe || !zsMe.id) {
      zsMe = { id: 'u_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), name: '' };
      await set({ zsMe });
    }
    return zsMe;
  }
  async function setName(name) {
    const m = await me();
    m.name = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    await set({ zsMe: m });
    const { zsCfg } = await get('zsCfg');
    if (zsCfg && zsCfg.sid && m.name) { try { await call(zsCfg, 'memberUpsert', { memberId: m.id, name: m.name }); } catch (e) { /* ignore */ } }
    return { ok: true, me: m };
  }

  // ── Team share code (owner shares, members join the SAME sheet) ──
  function b64urlEncode(obj) {
    const s = JSON.stringify(obj);
    return btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64urlDecode(str) {
    const s = String(str).replace(/-/g, '+').replace(/_/g, '/');
    return decodeURIComponent(escape(atob(s + '==='.slice((s.length + 3) % 4))));
  }
  async function teamCode() {
    const { zsCfg } = await get('zsCfg');
    if (!zsCfg || !zsCfg.url || !zsCfg.token || !zsCfg.sid) return { ok: false, error: 'Pehle apni Google Sheet connect karein.' };
    return { ok: true, code: 'ZHT1.' + b64urlEncode({ u: zsCfg.url, k: zsCfg.token }) };
  }
  async function joinCode(code) {
    code = String(code || '').trim();
    let d;
    try { d = JSON.parse(b64urlDecode(code.replace(/^ZHT1\./, ''))); } catch (e) { throw new Error('Yeh team code sahi nahi hai.'); }
    if (!d || !EXEC_RE.test(d.u || '') || !d.k) throw new Error('Team code adhoora hai.');
    const ping = await call({ url: d.u, token: d.k }, 'ping');
    const cfg = { url: d.u, token: d.k, sid: ping.spreadsheetId, title: ping.title || '', auto: true };
    await set({ zsCfg: cfg, zsErr: '' });
    chrome.alarms.create(ALARM, { periodInMinutes: 15 });
    const m = await me();
    if (m.name) { try { await call(cfg, 'memberUpsert', { memberId: m.id, name: m.name }); } catch (e) { /* ignore */ } }
    refresh().catch(() => {});
    return { ok: true, title: cfg.title };
  }

  // ── Team Chat ───────────────────────────────────────────────
  async function chatGet(since) {
    if (!(await licensed())) return { ok: false, error: 'Zhunter Arise activate nahi hai.', locked: true };
    const { zsCfg } = await get('zsCfg');
    if (!zsCfg || !zsCfg.sid) return { ok: false, error: 'Team sheet connect nahi hai.', noteam: true };
    try {
      const d = await call(zsCfg, 'chatList', { since: Number(since) || 0 });
      return { ok: true, messages: d.messages || [], members: d.members || [], now: d.now || Date.now(), me: await me() };
    } catch (e) {
      return { ok: false, error: String(e && e.message || e) };
    }
  }
  async function chatSend(m) {
    if (!(await licensed())) return { ok: false, error: 'Zhunter Arise activate nahi hai.' };
    const { zsCfg } = await get('zsCfg');
    if (!zsCfg || !zsCfg.sid) return { ok: false, error: 'Team sheet connect nahi hai.' };
    const who = await me();
    if (!who.name) return { ok: false, error: 'Pehle apna naam set karein.', needName: true };
    const text = String(m.text || '').slice(0, 2000);
    const mentions = Array.isArray(m.mentions) ? m.mentions.slice(0, 20) : [];
    if (!text && !mentions.length) return { ok: false, error: 'Khaali message' };
    try {
      const d = await call(zsCfg, 'chatPost', { author: who.name, authorId: who.id, text, mentions, replyTo: String(m.replyTo || '') });
      return { ok: true, posted: d.posted };
    } catch (e) {
      return { ok: false, error: String(e && e.message || e) };
    }
  }

  // ── Port handling ───────────────────────────────────────────
  chrome.runtime.onConnect.addListener(port => {
    if (port.name !== PORT) return;
    const url = String(port.sender && (port.sender.url || (port.sender.tab && port.sender.tab.url)) || '');
    const fromExt = url.startsWith('chrome-extension://' + chrome.runtime.id + '/');
    const fromSeller = !fromExt && SELLER_RE.test(url);
    if (!fromExt && !fromSeller) { port.disconnect(); return; }

    port.onMessage.addListener(async m => {
      if (!m || typeof m.a !== 'string') return;
      let res;
      try {
        if (fromSeller) {
          if (m.a === 'get') res = await forSeller();
          else if (m.a === 'viewAdd') res = await viewAdd(m);
          else res = { ok: false, error: 'Not allowed here' };
        } else if (m.a === 'connect') res = await connect(m.url);
        else if (m.a === 'disconnect') res = await disconnect();
        else if (m.a === 'refresh') res = await refresh();
        else if (m.a === 'add') res = await addRows(m.rows);
        else if (m.a === 'teamCode') res = await teamCode();
        else if (m.a === 'joinCode') res = await joinCode(m.code);
        else if (m.a === 'me') res = { ok: true, me: await me() };
        else if (m.a === 'setName') res = await setName(m.name);
        else if (m.a === 'chatGet') res = await chatGet(m.since);
        else if (m.a === 'chatSend') res = await chatSend(m);
        else res = { ok: false, error: 'unknown' };
      } catch (e) {
        res = { ok: false, error: String(e && e.message || e) };
      }
      try { port.postMessage({ id: m.id, ...res }); } catch (e) { /* port closed */ }
    });
  });

  chrome.alarms.onAlarm.addListener(a => { if (a && a.name === ALARM) refresh().catch(() => {}); });
  chrome.runtime.onStartup.addListener(() => {
    get('zsCfg').then(({ zsCfg }) => {
      if (zsCfg && zsCfg.sid) { chrome.alarms.create(ALARM, { periodInMinutes: 15 }); refresh().catch(() => {}); }
    });
  });
})();
