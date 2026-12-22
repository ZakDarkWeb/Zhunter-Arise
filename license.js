/**
 * Zhunter Arise — Activation / License gate for the Temu Upload feature.
 *
 * How it works (offline, no server):
 *  - Every install gets a random Device ID (shown in Settings › License and in the lock dialog).
 *  - The admin creates an activation code for that Device ID with license-admin/code-generator.html.
 *    The code is signed with the admin's PRIVATE key (ECDSA P-256), which never ships with the extension.
 *  - This file holds only the PUBLIC key. It verifies the signature, the Device ID and the expiry date.
 *  - Until a valid code is entered, every Temu Upload entry point is blocked and opens the lock dialog.
 *
 * Code format:  ZHA-<base64url(payload 15 bytes + signature 64 bytes)>
 *   payload = [version:1][deviceId:10][expiryDay:2 (days since 1970-01-01 UTC, 0 = lifetime)][issuedDay:2]
 */
(function () {
  'use strict';

  // ── Config ──────────────────────────────────────────────────
  const PUBLIC_KEY_JWK = {
    kty: 'EC',
    crv: 'P-256',
    x: 'g592rtxTA2E4nQMQ9IXDKYTLUiVjIqgzNrbx9XnIHxo',
    y: 'LTECGzfsvgP3DrLsoHI9ODA4431ruhp-97ssI00K1BM'
  };
  const CONTACT_TEXT = 'Activation code ke liye apna Device ID Basit ko bhejein.';
  const CODE_PREFIX = 'ZHA-';
  const PAYLOAD_LEN = 15;
  const SIG_LEN = 64;

  // Buttons that open / run the Temu upload workflow.
  const GATED_IDS = ['bulkTemuOpenBtn', 'bulkTemuBtn', 'masterTemuBtn', 'queueTemuBtn', 'topTemuStorePill', 'temuAutoBtn', 'temuExportBtn'];
  const GATED_SELECTOR = GATED_IDS.map(id => '#' + id).join(',');

  const K_DEVICE = 'zhLicDevice';
  const K_CODE = 'zhLicCode';
  const K_SEEN = 'zhLicLastSeen';
  const K_REMOTE = 'zhLicRemote';
  const DEFAULT_REMOTE_URL = 'https://script.google.com/macros/s/AKfycbwrmqrKYUXLJkH75V4DQrZAb_fxOWY2rpihUQ8ReyAiMA7AaoAEVyJxJUIPzdYttWaB/exec';
  const OWNER_BYPASS = false;
  const DAY_MS = 86400000;

  // ── Small helpers ───────────────────────────────────────────
  const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32 (no I, L, O, U)

  function b32encode(bytes) {
    let bits = 0, value = 0, out = '';
    for (const b of bytes) {
      value = (value << 8) | b; bits += 8;
      while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
    }
    if (bits > 0) out += B32[(value << (5 - bits)) & 31];
    return out;
  }

  function formatDeviceId(bytes) {
    return b32encode(bytes).match(/.{1,4}/g).join('-');
  }

  function b64urlDecode(str) {
    const s = str.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(s + '==='.slice((s.length + 3) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function sameBytes(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  function storageGet(area, keys) {
    return new Promise(res => {
      try { chrome.storage[area].get(keys, r => res(r || {})); } catch (e) { res({}); }
    });
  }
  function storageSet(area, obj) {
    return new Promise(res => {
      try { chrome.storage[area].set(obj, () => res()); } catch (e) { res(); }
    });
  }

  function fmtDate(day) {
    return new Date(day * DAY_MS).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  // ── Device ID ───────────────────────────────────────────────
  // Kept in both local and sync storage so a reinstall on the same Chrome profile keeps it.
  async function getDeviceBytes() {
    const sync = await storageGet('sync', [K_DEVICE]);
    const local = await storageGet('local', [K_DEVICE]);
    let hex = sync[K_DEVICE] || local[K_DEVICE];
    if (!hex || !/^[0-9a-f]{20}$/.test(hex)) {
      const rnd = crypto.getRandomValues(new Uint8Array(10));
      hex = Array.from(rnd, b => b.toString(16).padStart(2, '0')).join('');
    }
    if (sync[K_DEVICE] !== hex) await storageSet('sync', { [K_DEVICE]: hex });
    if (local[K_DEVICE] !== hex) await storageSet('local', { [K_DEVICE]: hex });
    return new Uint8Array(hex.match(/../g).map(h => parseInt(h, 16)));
  }

  // ── Verification ────────────────────────────────────────────
  let _pubKey = null;
  async function pubKey() {
    if (!_pubKey) {
      _pubKey = await crypto.subtle.importKey('jwk', PUBLIC_KEY_JWK, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    }
    return _pubKey;
  }

  /** Returns { ok, reason, expiryDay, memberName } */
  async function verifyCode(code, deviceBytes) {
    const clean = String(code || '').replace(/\s+/g, '');
    if (!clean.toUpperCase().startsWith(CODE_PREFIX)) return { ok: false, reason: 'Yeh Zhunter activation code nahi lagta (ZHA- se shuru hona chahiye).' };
    let raw;
    try { raw = b64urlDecode(clean.slice(CODE_PREFIX.length)); } catch (e) { return { ok: false, reason: 'Code adhoora ya galat copy hua hai.' }; }

    if (raw.length < PAYLOAD_LEN + SIG_LEN) return { ok: false, reason: 'Code adhoora ya galat copy hua hai.' };
    const ver = raw[0];
    let payloadLen = PAYLOAD_LEN;
    if (ver === 1) {
      if (raw.length !== PAYLOAD_LEN + SIG_LEN) return { ok: false, reason: 'Code adhoora ya galat copy hua hai.' };
    } else if (ver === 2) {
      if (raw.length < 16 + SIG_LEN) return { ok: false, reason: 'Code adhoora ya galat copy hua hai.' };
      const nameLen = raw[15];
      payloadLen = 16 + nameLen;
      if (raw.length !== payloadLen + SIG_LEN) return { ok: false, reason: 'Code adhoora ya galat copy hua hai.' };
    } else {
      return { ok: false, reason: 'Code adhoora ya galat copy hua hai.' };
    }

    const payload = raw.slice(0, payloadLen);
    const sig = raw.slice(payloadLen);
    let valid = false;
    try {
      valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await pubKey(), sig, payload);
    } catch (e) { valid = false; }
    if (!valid) return { ok: false, reason: 'Code valid nahi hai.' };

    if (!sameBytes(payload.slice(1, 11), deviceBytes)) {
      return { ok: false, reason: 'Yeh code kisi aur device ke liye bana hai.' };
    }

    const expiryDay = (payload[11] << 8) | payload[12];
    if (expiryDay !== 0) {
      const seen = (await storageGet('local', [K_SEEN]))[K_SEEN] || 0;
      const now = Date.now();
      if (seen && now < seen - 2 * DAY_MS) return { ok: false, reason: 'Computer ki date/time galat hai. Sahi karke dobara try karein.', expiryDay };
      if (now >= (expiryDay + 1) * DAY_MS) return { ok: false, reason: 'Activation code expire ya invalid ho gaya hai. Naya code lagayein.', expiryDay, expired: true };
    }
    let memberName = '';
    if (ver === 2 && payload[15] > 0) {
      try { memberName = new TextDecoder().decode(payload.slice(16, 16 + payload[15])).trim(); } catch (_) {}
    }
    return { ok: true, expiryDay, memberName };
  }

  function parseIsoDay(str) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || '').trim());
    if (!m) return 0;
    const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return isNaN(ms) ? 0 : Math.floor(ms / DAY_MS);
  }

  function applyRemotePolicy(localRes, remote) {
    if (!localRes || !localRes.ok || !remote) return localRes;
    if (String(remote.status || '').toLowerCase() === 'revoked') {
      return {
        ok: false,
        reason: 'Activation code expire ya invalid ho gaya hai. Naya code lagayein.',
        expiryDay: localRes.expiryDay || 0,
        revoked: true
      };
    }
    const ovDay = parseIsoDay(remote.overrideExpiry);
    if (ovDay > 0) {
      if (Date.now() >= (ovDay + 1) * DAY_MS) {
        return {
          ok: false,
          reason: 'Activation code expire ya invalid ho gaya hai. Naya code lagayein.',
          expiryDay: ovDay,
          expired: true
        };
      }
      const effDay = (!localRes.expiryDay || ovDay < localRes.expiryDay) ? ovDay : localRes.expiryDay;
      return { ...localRes, expiryDay: effDay };
    }
    return localRes;
  }

  let _remoteInFlight = null;
  async function fetchRemotePolicy(deviceId, memberName, expiryDay) {
    if (_remoteInFlight) return _remoteInFlight;
    _remoteInFlight = (async () => {
      try {
        const cfg = await storageGet('local', ['zhTeamChatCfg']);
        const base = (cfg.zhTeamChatCfg && cfg.zhTeamChatCfg.url) || DEFAULT_REMOTE_URL;
        if (!base) return null;
        const u = new URL(base);
        u.searchParams.set('action', 'license_check');
        u.searchParams.set('deviceId', deviceId);
        if (memberName) u.searchParams.set('member', memberName);
        u.searchParams.set('register', '1');
        u.searchParams.set('codeExpiry', expiryDay ? fmtDate(expiryDay) : 'Lifetime');
        if (cfg.zhTeamChatCfg && cfg.zhTeamChatCfg.secret) u.searchParams.set('secret', cfg.zhTeamChatCfg.secret);

        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), 5000);
        const res = await fetch(u.toString(), { method: 'GET', signal: ctrl.signal });
        clearTimeout(tid);
        const data = await res.json();
        if (!data || !data.ok) return null;
        const rec = {
          deviceId,
          status: data.status || 'active',
          overrideExpiry: data.overrideExpiry || '',
          ts: Date.now()
        };
        await storageSet('local', { [K_REMOTE]: rec });
        return rec;
      } catch (_) {
        return null;
      } finally {
        _remoteInFlight = null;
      }
    })();
    return _remoteInFlight;
  }

  // ── State ───────────────────────────────────────────────────
  const state = { checked: false, active: false, expiryDay: 0, memberName: '', reason: '', deviceId: '', deviceBytes: null };
  let _readyResolve;
  const ready = new Promise(r => { _readyResolve = r; });

  function applyStateFromResult(r) {
    state.active = r.ok;
    state.expiryDay = r.expiryDay || 0;
    state.memberName = r.ok ? (r.memberName || '') : '';
    state.reason = r.ok ? '' : r.reason;
  }

  async function refresh() {
    if (!state.deviceBytes) {
      state.deviceBytes = await getDeviceBytes();
      state.deviceId = formatDeviceId(state.deviceBytes);
    }
    if (OWNER_BYPASS) {
      state.active = true;
      state.expiryDay = 0;
      state.memberName = 'Basit';
      state.reason = '';
      await storageSet('local', { zhLicState: { active: true, until: 0, memberName: 'Basit', deviceId: state.deviceId } });
      state.checked = true;
      _readyResolve();
      applyLockUi();
      renderSettingsCard();
      return true;
    }
    const local = await storageGet('local', [K_CODE, K_SEEN, K_REMOTE]);
    let code = local[K_CODE];
    if (!code) code = (await storageGet('sync', [K_CODE]))[K_CODE];

    let baseResult = null;
    if (code) {
      baseResult = await verifyCode(code, state.deviceBytes);
      const cachedRemote = local[K_REMOTE] && local[K_REMOTE].deviceId === state.deviceId ? local[K_REMOTE] : null;
      applyStateFromResult(applyRemotePolicy(baseResult, cachedRemote));
    } else {
      state.active = false; state.expiryDay = 0; state.memberName = ''; state.reason = '';
    }
    const now = Date.now();
    if (!local[K_SEEN] || now > local[K_SEEN]) await storageSet('local', { [K_SEEN]: now });

    // Shared with the background & Team Chat.
    await storageSet('local', { zhLicState: { active: state.active, until: state.active && state.expiryDay ? (state.expiryDay + 1) * DAY_MS : 0, memberName: state.memberName, deviceId: state.deviceId } });

    state.checked = true;
    _readyResolve();
    applyLockUi();
    renderSettingsCard();

    // Non-blocking remote check for revocation / expiry override
    if (baseResult && baseResult.ok) {
      fetchRemotePolicy(state.deviceId, baseResult.memberName, baseResult.expiryDay).then(async (remote) => {
        if (!remote) return;
        const nextRes = applyRemotePolicy(baseResult, remote);
        const prevActive = state.active;
        const prevExp = state.expiryDay;
        const prevReason = state.reason;
        applyStateFromResult(nextRes);
        if (!state.active) {
          try { chrome.storage.local.remove(K_CODE); chrome.storage.sync.remove(K_CODE); } catch (_) {}
        }
        if (state.active !== prevActive || state.expiryDay !== prevExp || state.reason !== prevReason) {
          await storageSet('local', { zhLicState: { active: state.active, until: state.active && state.expiryDay ? (state.expiryDay + 1) * DAY_MS : 0, memberName: state.memberName, deviceId: state.deviceId } });
          applyLockUi();
          renderSettingsCard();
          if (!state.active) {
            const modal = document.getElementById('temuModal');
            if (modal && !modal.classList.contains('hidden')) {
              modal.classList.add('hidden');
              openDialog();
            }
            const chatM = document.getElementById('teamChatModal');
            if (chatM && !chatM.classList.contains('hidden')) {
              chatM.classList.add('hidden');
            }
          }
        }
      });
    }
    return state.active;
  }

  async function activate(code) {
    let r = await verifyCode(code, state.deviceBytes);
    if (!r.ok) return r;
    const remote = await fetchRemotePolicy(state.deviceId, r.memberName, r.expiryDay);
    if (remote) {
      r = applyRemotePolicy(r, remote);
      if (!r.ok) return r;
    }
    const clean = String(code).replace(/\s+/g, '');
    await storageSet('local', { [K_CODE]: clean });
    await storageSet('sync', { [K_CODE]: clean });
    await refresh();
    return r;
  }

  async function deactivate() {
    try { chrome.storage.local.remove(K_CODE); chrome.storage.sync.remove(K_CODE); } catch (e) { /* ignore */ }
    await refresh();
  }

  // ── Gate: block Temu entry points until activated ───────────
  window.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest && e.target.closest(GATED_SELECTOR);
    if (!btn || state.active) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!state.checked) {
      // License check still running (first ~100 ms): retry the click once it finishes.
      ready.then(() => { if (state.active) btn.click(); else openDialog(); });
      return;
    }
    openDialog();
  }, true);

  // Safety net: if the Temu window opens through any other path, close it again.
  function guardTemuModal() {
    const modal = document.getElementById('temuModal');
    if (!modal) return;
    const check = () => {
      if (state.active || !state.checked) return;
      const visible = !modal.classList.contains('hidden') && getComputedStyle(modal).display !== 'none';
      if (visible) {
        modal.classList.add('hidden');
        openDialog();
      }
    };
    new MutationObserver(check).observe(modal, { attributes: true, attributeFilter: ['class', 'style'] });
    ready.then(check);
  }

  function applyLockUi() {
    GATED_IDS.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle('zh-locked', !state.active);
    });
    document.documentElement.classList.toggle('zh-licensed', state.active);
    document.documentElement.classList.toggle('zh-unlicensed', state.checked && !state.active);
    if (state.checked && !state.active) {
      const activeBtn = document.querySelector('.tab-btn.active');
      const activeTab = activeBtn?.dataset?.tab;
      if (activeTab !== 'images' && activeTab !== 'settings') {
        const setBtn = document.getElementById('tab-btn-settings');
        if (setBtn) setBtn.click();
      }
    }
  }

  // ── Lock / activation dialog ────────────────────────────────
  let dialog = null;

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function buildDialog() {
    dialog = el('div', 'modal-back hidden zh-lic-back');
    dialog.id = 'zhLicenseModal';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'zhLicTitle');

    const box = el('div', 'modal-box modal-sm zh-lic-box');
    const head = el('div', 'modal-head');
    const title = el('h3', '', 'Temu Upload activate karein');
    title.id = 'zhLicTitle';
    const close = el('button', 'modal-close', '✕');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', closeDialog);
    head.append(title, close);

    const body = el('div', 'modal-body zh-lic-body');
    const lock = el('div', 'zh-lic-lock');
    lock.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
    const intro = el('p', 'zh-lic-intro', 'Temu Upload ek locked feature hai. ' + CONTACT_TEXT);

    body.append(lock, intro, buildDeviceRow(), ...buildCodeForm(() => closeDialog()));

    box.append(head, body);
    dialog.append(box);
    dialog.addEventListener('click', (e) => { if (e.target === dialog) closeDialog(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && dialog && !dialog.classList.contains('hidden')) closeDialog(); });
    document.body.append(dialog);
  }

  function buildDeviceRow() {
    const wrap = el('div', 'zh-lic-device');
    const lbl = el('span', 'zh-lic-label', 'Aapka Device ID');
    const row = el('div', 'zh-lic-device-row');
    const code = el('code', 'zh-lic-device-id', state.deviceId || '…');
    code.dataset.zhDevice = '1';
    const copy = el('button', 'btn btn-ghost btn-xs', 'Copy');
    copy.type = 'button';
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(state.deviceId); copy.textContent = 'Copied ✓'; }
      catch (e) { copy.textContent = 'Copy failed'; }
      setTimeout(() => { copy.textContent = 'Copy'; }, 1600);
    });
    row.append(code, copy);
    wrap.append(lbl, row);
    return wrap;
  }

  function buildCodeForm(onSuccess) {
    const lbl = el('label', 'zh-lic-label', 'Activation code');
    const ta = el('textarea', 'inp zh-lic-input');
    ta.rows = 3;
    ta.placeholder = 'ZHA-…';
    ta.spellcheck = false;
    ta.autocomplete = 'off';
    const id = 'zhLicInput' + Math.random().toString(36).slice(2, 7);
    ta.id = id; lbl.htmlFor = id;
    const msg = el('div', 'zh-lic-msg');
    msg.setAttribute('role', 'status');
    const btn = el('button', 'btn btn-primary zh-lic-activate', 'Activate');
    btn.type = 'button';
    btn.addEventListener('click', async () => {
      btn.disabled = true; btn.textContent = 'Checking…';
      msg.className = 'zh-lic-msg';
      msg.textContent = '';
      const r = await activate(ta.value);
      btn.disabled = false; btn.textContent = 'Activate';
      if (r.ok) {
        msg.className = 'zh-lic-msg ok';
        msg.textContent = 'Activated ✓';
        ta.value = '';
        setTimeout(onSuccess, 900);
      } else {
        msg.className = 'zh-lic-msg err';
        msg.textContent = r.reason;
      }
    });
    return [lbl, ta, msg, btn];
  }

  function openDialog() {
    if (!dialog) buildDialog();
    dialog.querySelectorAll('[data-zh-device]').forEach(c => { c.textContent = state.deviceId; });
    const msg = dialog.querySelector('.zh-lic-msg');
    if (msg && state.reason) { msg.className = 'zh-lic-msg err'; msg.textContent = state.reason; }
    dialog.classList.remove('hidden');
    setTimeout(() => dialog.querySelector('textarea')?.focus(), 50);
  }

  function closeDialog() {
    if (dialog) dialog.classList.add('hidden');
  }

  // ── Settings › License card ─────────────────────────────────
  let card = null;
  let cardKey = '';

  function renderSettingsCard() {
    const body = document.querySelector('#tab-settings .body');
    if (!body) return;
    // Only rebuild when the status changed, so typing in the code box is never wiped.
    const key = [state.active, state.expiryDay, state.reason, state.deviceId].join('|');
    if (card && key === cardKey) return;
    cardKey = key;
    if (!card) {
      const lbl = el('span', 'lbl settings-lbl zh-lic-lbl');
      lbl.innerHTML = '<svg class="i i-xs" viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg> License';
      card = el('div', 'set zh-lic-card');
      card.id = 'zhLicenseCard';
      body.prepend(lbl, card);
    }
    card.textContent = '';

    const status = el('div', 'it');
    const l = el('div', 'l');
    const b = el('b', '', 'Temu Upload');
    let sub;
    if (OWNER_BYPASS) {
      sub = 'Owner — Unlimited (No activation code needed)';
    } else if (state.active) {
      sub = 'Active';
    } else {
      sub = state.reason || 'Locked — activation code chahiye';
    }
    l.append(b, el('span', '', sub));
    const pill = el('span', 'zh-lic-pill ' + (state.active ? 'ok' : 'locked'), state.active ? 'Active' : 'Locked');
    status.append(l, pill);
    card.append(status);

    const dev = el('div', 'it zh-lic-it-col');
    dev.append(buildDeviceRow());
    card.append(dev);

    const form = el('div', 'it zh-lic-it-col');
    if (OWNER_BYPASS) {
      form.append(el('span', 'hint', 'Owner build active — is profile par code nahi lagta aur revoke nahi hota.'));
    } else if (state.active) {
      const off = el('button', 'btn btn-ghost btn-xs', 'Remove code from this device');
      off.type = 'button';
      off.addEventListener('click', () => { if (confirm('Activation code is device se hata dein? Temu Upload lock ho jayega.')) deactivate(); });
      form.append(off);
    } else {
      form.append(...buildCodeForm(() => {}));
    }
    card.append(form);
  }

  // ── Init ────────────────────────────────────────────────────
  function init() {
    window.zhLicenseRefresh = refresh;
    guardTemuModal();
    refresh();
    // Fast remote license check on focus, visibility, and every 15 seconds while open.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });
    window.addEventListener('focus', () => refresh());
    setInterval(refresh, 15 * 1000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
