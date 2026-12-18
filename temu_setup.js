/**
 * Zhunter Arise — Temu Export setup helpers
 *
 * 1. Store auto-detect
 *    Reads the store name from an open Temu Seller Center tab and adds / selects that store.
 *    (The built-in detector injects obfuscated code that depends on variables which do not
 *    exist inside the Temu tab, so it can never return a name. This one is self-contained.)
 *
 * 2. One template for all stores
 *    Temu's "General upload template" is the same for every store. Once a template is attached
 *    to any store it is kept as the shared template and copied to every store that has none —
 *    including stores added later. Optional: put a `temu_template.xlsx` in the extension folder
 *    and it is used automatically when no template was attached yet.
 *
 * Uses the app's own global functions: temuStores, temuActiveStoreName, temuSaveStores,
 * temuRenderStoreBar, temuUpdateTplStatus and State.data.settings.
 */
(function () {
  'use strict';

  const SHARED_KEY = 'zhTemuSharedTpl';
  const BUNDLED_TEMPLATE = 'temu_template.xlsx';

  // ── App bridges ─────────────────────────────────────────────
  const appReady = () => typeof window.temuStores === 'function' && typeof window.temuSaveStores === 'function';
  const stores = () => { try { return window.temuStores() || {}; } catch (e) { return {}; } };
  const activeName = () => { try { return window.temuActiveStoreName() || ''; } catch (e) { return ''; } };
  const hasTpl = s => !!(s && s.templateB64);
  const pickTpl = s => ({ templateB64: s.templateB64, templateName: s.templateName || 'template.xlsx', config: s.config || null });
  const findStore = (st, name) => Object.keys(st).find(k => k.trim().toLowerCase() === String(name).trim().toLowerCase());

  function refreshUi() {
    try { window.temuRenderStoreBar && window.temuRenderStoreBar(); } catch (e) { /* ignore */ }
    try { window.temuUpdateTplStatus && window.temuUpdateTplStatus(); } catch (e) { /* ignore */ }
  }

  function toast(msg, type) {
    try {
      if (typeof window.toast === 'function') return window.toast(msg, type === 'warn' ? 'warn' : 'ok');
    } catch (e) { /* ignore */ }
    console.info('[Zhunter Temu]', msg);
  }

  let origSave = null;
  let busy = false;
  async function save(st, active) {
    return (origSave || window.temuSaveStores)(st, active);
  }

  // ── Shared template ─────────────────────────────────────────
  async function readSaved() {
    try { return (await chrome.storage.local.get(SHARED_KEY))[SHARED_KEY] || null; } catch (e) { return null; }
  }

  async function rememberShared(tpl) {
    if (!tpl || !tpl.templateB64) return;
    const saved = await readSaved();
    if (saved && saved.templateB64 === tpl.templateB64 && JSON.stringify(saved.config) === JSON.stringify(tpl.config)) return;
    try { await chrome.storage.local.set({ [SHARED_KEY]: { ...pickTpl(tpl), savedAt: Date.now() } }); } catch (e) { /* ignore */ }
  }

  async function sharedTemplate() {
    const st = stores();
    const act = st[activeName()];
    if (hasTpl(act)) return pickTpl(act);
    const any = Object.values(st).find(hasTpl);
    if (any) return pickTpl(any);
    const saved = await readSaved();
    return saved && saved.templateB64 ? pickTpl(saved) : null;
  }

  /** Copy the shared template into every store without one. */
  async function fillMissingTemplates() {
    if (!appReady() || busy) return false;
    const st = stores();
    const act = st[activeName()];
    if (hasTpl(act)) await rememberShared(act);

    const missing = Object.keys(st).filter(n => !hasTpl(st[n]));
    if (!missing.length) return false;

    const tpl = await sharedTemplate();
    if (!tpl) return useBundledTemplate();

    busy = true;
    try {
      const next = { ...st };
      missing.forEach(n => { next[n] = { ...st[n], ...tpl }; });
      const ok = await save(next, activeName() || undefined);
      if (ok === true) {
        refreshUi();
        toast(missing.length === 1
          ? `Template "${tpl.templateName}" store "${missing[0]}" mein khud lag gaya ✓`
          : `Template ${missing.length} stores mein khud lag gaya ✓`);
        return true;
      }
    } finally { busy = false; }
    return false;
  }

  /** No template anywhere yet: load temu_template.xlsx from the extension, if it exists. */
  let bundledTried = false;
  async function useBundledTemplate() {
    if (bundledTried) return false;
    const act = activeName();
    if (!act || hasTpl(stores()[act])) return false;
    const input = document.getElementById('temuTplFile');
    if (!input) return false;
    bundledTried = true;
    try {
      const res = await fetch(chrome.runtime.getURL(BUNDLED_TEMPLATE));
      if (!res.ok) return false;
      const file = new File([await res.blob()], BUNDLED_TEMPLATE, {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
      const dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true })); // the app parses + saves it
      return true;
    } catch (e) { return false; }
  }

  // ── Store auto-detect ───────────────────────────────────────
  // Runs INSIDE the Temu Seller Center tab — must stay fully self-contained.
  function readStoreNameInPage() {
    const bad = /^(messages?|orders?|settings?|notifications?|help|log ?out|sign ?out|account|profile|english|language)$/i;
    const clean = t => String(t || '').replace(/\s*copy\s*$/i, '').split('\n')[0].trim();
    const selectors = [
      '#mms-layout-user-setting [class*="mall_name"]',
      '#mms-layout-user-setting [class*="mallName"]',
      '[class*="mall_name"]', '[class*="mallName"]', '[class*="MallName"]',
      '[class*="shop_name"]', '[class*="shopName"]',
      '[class*="store_name"]', '[class*="storeName"]',
      '[data-testid*="store"]', '[data-testid*="mall"]',
      '#mms-layout-user-setting'
    ];
    for (const sel of selectors) {
      for (const el of document.querySelectorAll(sel)) {
        const t = clean(el.innerText || el.textContent);
        if (t && t.length > 1 && t.length <= 50 && !bad.test(t)) return t;
      }
    }
    return '';
  }

  function isSellerCenter(url) {
    try {
      const h = new URL(url).hostname.toLowerCase();
      return /(^|\.)(temu\.com|kuajingmaihuo\.com)$/.test(h) && /seller/.test(h);
    } catch (e) { return false; }
  }

  async function detectStoreName() {
    let tabs = [];
    try { tabs = await chrome.tabs.query({}); } catch (e) { return { name: '', tabs: 0 }; }
    const sellerTabs = tabs.filter(t => t.url && isSellerCenter(t.url))
      .sort((a, b) => (b.active - a.active) || ((b.lastAccessed || 0) - (a.lastAccessed || 0)));
    for (const tab of sellerTabs) {
      try {
        const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readStoreNameInPage });
        if (res && res.result) return { name: res.result, tabs: sellerTabs.length };
      } catch (e) { /* tab not ready / no access — try next */ }
    }
    return { name: '', tabs: sellerTabs.length };
  }

  let detecting = false;
  async function autoDetectStore(manual) {
    if (!appReady() || detecting) return;
    detecting = true;
    setInfo('busy');
    try {
      const { name, tabs } = await detectStoreName();
      if (!name) {
        setInfo(tabs ? 'notfound' : 'notab');
        if (manual) toast(tabs ? 'Seller Center khula hai lekin store naam nahi mila — page poora load hone dein' : 'Temu Seller Center ka tab nahi mila', 'warn');
        return;
      }
      const st = stores();
      const existing = findStore(st, name);
      if (existing) {
        if (activeName() !== existing) {
          busy = true;
          try { if (await save(st, existing) === true) refreshUi(); } finally { busy = false; }
          toast(`Store "${existing}" select ho gaya (Seller Center se)`);
        } else if (manual) {
          toast(`Store "${existing}" detect ho gaya ✓`);
        }
        setInfo('found', existing);
      } else {
        const tpl = await sharedTemplate();
        const next = { ...st, [name]: tpl ? { ...tpl } : { templateB64: '', templateName: '', config: null } };
        busy = true;
        try {
          if (await save(next, name) === true) {
            refreshUi();
            toast(`Naya store "${name}" khud add ho gaya${tpl ? ' — template bhi lag gaya' : ''} ✓`);
          }
        } finally { busy = false; }
        setInfo('added', name);
        if (!tpl) useBundledTemplate();
      }
    } finally {
      detecting = false;
    }
  }

  // ── Small status line in the setup card ─────────────────────
  let info = null;
  function ensureInfo() {
    if (info && info.isConnected) return info;
    const card = document.getElementById('temuSetupCard');
    const header = card && card.querySelector('.temu-setup-header');
    if (!card) return null;
    info = document.createElement('div');
    info.id = 'zhTemuAutoInfo';
    info.className = 'zh-temu-auto';
    const text = document.createElement('span');
    text.className = 'zh-temu-auto-text';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-ghost btn-xs zh-temu-auto-btn';
    btn.textContent = 'Detect';
    btn.title = 'Temu Seller Center tab se store naam dobara padhein';
    btn.addEventListener('click', () => autoDetectStore(true));
    info.append(text, btn);
    if (header && header.nextSibling) card.insertBefore(info, header.nextSibling);
    else card.prepend(info);
    return info;
  }

  function setInfo(kind, name) {
    const el = ensureInfo();
    if (!el) return;
    const text = el.querySelector('.zh-temu-auto-text');
    el.dataset.state = kind;
    const msgs = {
      busy: 'Temu Seller Center se store dhoondh rahe hain…',
      notab: 'Temu Seller Center (login karke) ek tab mein kholein — store naam khud aa jayega.',
      notfound: 'Seller Center khula hai, lekin store naam abhi nahi mila. Page load hone ke baad Detect dabayein.',
      found: `Store auto-detect: ${name} ✓`,
      added: `Naya store auto-add hua: ${name} ✓`
    };
    text.textContent = msgs[kind] || '';
  }

  // ── Wiring ──────────────────────────────────────────────────
  function wrapSaveStores() {
    if (origSave || typeof window.temuSaveStores !== 'function') return;
    origSave = window.temuSaveStores;
    window.temuSaveStores = async function () {
      const r = await origSave.apply(this, arguments);
      if (r === true && !busy) setTimeout(fillMissingTemplates, 0);
      return r;
    };
  }

  function isModalOpen(m) {
    return m && !m.classList.contains('hidden') && getComputedStyle(m).display !== 'none';
  }

  let wasOpen = false;
  function onModalChange() {
    const m = document.getElementById('temuModal');
    const open = isModalOpen(m);
    if (open && !wasOpen) {
      ensureInfo();
      fillMissingTemplates().finally(() => autoDetectStore(false));
    }
    wasOpen = open;
  }

  let tabTimer = null;
  function onTabsChanged() {
    if (!wasOpen) return;
    clearTimeout(tabTimer);
    tabTimer = setTimeout(() => autoDetectStore(false), 1200);
  }

  function init() {
    if (!appReady()) return void setTimeout(init, 300);
    wrapSaveStores();
    const m = document.getElementById('temuModal');
    if (m) new MutationObserver(onModalChange).observe(m, { attributes: true, attributeFilter: ['class', 'style'] });

    // A template picked by hand: remember it for all stores once the app has saved it.
    const input = document.getElementById('temuTplFile');
    if (input) input.addEventListener('change', () => setTimeout(fillMissingTemplates, 1500));

    try {
      chrome.tabs.onActivated.addListener(onTabsChanged);
      chrome.tabs.onUpdated.addListener((id, change, tab) => {
        if (change.status === 'complete' && tab && tab.url && isSellerCenter(tab.url)) onTabsChanged();
      });
    } catch (e) { /* ignore */ }
    onModalChange();

    // "0 products — …" in the source line: show it as a warning instead of a normal status.
    const src = document.getElementById('temuSrcInfo');
    if (src) {
      const mark = () => src.classList.toggle('zh-src-empty', /^\s*(0\s+products?|no products?|—\s*$)/i.test(src.textContent || ''));
      new MutationObserver(mark).observe(src, { childList: true, characterData: true, subtree: true });
      mark();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
