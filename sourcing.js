/**
 * Zhunter Arise — Google Sheet (Sourcing): side panel part.
 *
 *  - Settings › "Google Sheet · Sourcing" card: copy the Apps Script, connect the Web app URL, sync, disconnect.
 *  - After every Temu export / upload (temuHistAdd), the exported products' source link, source price,
 *    Temu price and SKU code are added to the sheet ("ZH Sources" tab). Same store + SKU code → row updated.
 *  - Network calls go through the background (sourcing_bg.js) on the "zh-sourcing" port.
 */
(function () {
  'use strict';

  const DAY = 86400000;
  const get = keys => chrome.storage.local.get(keys);
  const set = obj => chrome.storage.local.set(obj);

  // ── Port RPC to sourcing_bg.js ──────────────────────────────
  let port = null, seq = 0;
  const waits = new Map();
  function rpc(a, extra) {
    return new Promise(resolve => {
      try {
        if (!port) {
          port = chrome.runtime.connect({ name: 'zh-sourcing' });
          port.onMessage.addListener(m => { const w = waits.get(m && m.id); if (w) { waits.delete(m.id); w(m); } });
          port.onDisconnect.addListener(() => {
            port = null;
            for (const w of waits.values()) w({ ok: false, error: 'Background se rabta toot gaya — dobara try karein.' });
            waits.clear();
          });
        }
        const id = ++seq;
        const timer = setTimeout(() => { if (waits.delete(id)) resolve({ ok: false, error: 'Sheet ne waqt par jawab nahi diya.' }); }, 100000);
        waits.set(id, r => { clearTimeout(timer); resolve(r); });
        port.postMessage({ id, a, ...(extra || {}) });
      } catch (e) {
        resolve({ ok: false, error: String(e && e.message || e) });
      }
    });
  }

  function toast(msg, type) {
    try { if (typeof window.toast === 'function') return window.toast(msg, type || 'ok'); } catch (e) { /* ignore */ }
    console.info('[Zhunter Sheet]', msg);
  }

  // ── Export hook ─────────────────────────────────────────────
  const priceNum = v => { const n = parseFloat(String(v ?? '').replace(/[^0-9.]/g, '')); return n > 0 ? Math.round(n * 100) / 100 : ''; };

  function normUrl(u) {
    try {
      const x = new URL(String(u).trim());
      const host = x.hostname.toLowerCase().replace(/^www\./, '');
      const m = /(^|\.)amazon\./.test(host) && x.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i);
      if (m) return host + '/dp/' + m[1].toUpperCase();
      return host + x.pathname.replace(/\/+$/, '').toLowerCase();
    } catch (e) { return String(u || '').trim().toLowerCase(); }
  }

  function productLists() {
    const lists = [];
    try { if (Array.isArray(window.BulkState?.results)) lists.push(window.BulkState.results); } catch (e) { /* ignore */ }
    try { if (Array.isArray(window.MasterUIState?.allRows)) lists.push(window.MasterUIState.allRows); } catch (e) { /* ignore */ }
    try { if (Array.isArray(window.TemuSheetRows)) lists.push(window.TemuSheetRows); } catch (e) { /* ignore */ }
    return lists;
  }

  function sourcePriceFor(url) {
    const k = normUrl(url);
    for (const list of productLists()) {
      const p = list.find(x => x && x.url && normUrl(x.url) === k);
      if (p && priceNum(p.price) !== '') return priceNum(p.price);
    }
    return '';
  }

  function lastExportItems(rec) {
    try {
      // eslint-disable-next-line no-undef
      if (typeof TemuLast !== 'undefined' && TemuLast && Array.isArray(TemuLast.items) && TemuLast.items.length) return TemuLast.items;
    } catch (e) { /* ignore */ }
    return Array.isArray(rec && rec.items) ? rec.items : [];
  }

  async function sendExport(rec) {
    const store = rec && rec.store && rec.store !== '—' ? rec.store : '';
    const rows = lastExportItems(rec).map(it => ({
      store,
      title: it.title || '',
      url: it.url || '',
      price: sourcePriceFor(it.url),
      temu: priceNum(it.base),
      code: it.goods || String(it.sku || '').split('-').slice(0, 2).join('-')
    })).filter(r => /^https?:\/\//i.test(r.url));
    if (!rows.length) return;
    if (store) window.dispatchEvent(new CustomEvent('zh-listed-products', {detail:rows}));
    const { zsCfg } = await get('zsCfg');
    if (!zsCfg || !zsCfg.sid || zsCfg.auto === false) return;
    const r = await rpc('add', { rows });
    if (r.ok) toast(`Google Sheet: ${r.added || 0} naye, ${r.updated || 0} update ✓`);
    else if (r.queued) toast(`Sheet tak nahi pahunche — ${r.queued} links agli sync par jayenge`, 'warn');
    else toast('Google Sheet: ' + (r.error || 'save nahi hua'), 'warn');
    render();
  }

  function wrapHistAdd() {
    if (typeof window.temuHistAdd !== 'function' || window.temuHistAdd.__zs) return typeof window.temuHistAdd === 'function';
    const orig = window.temuHistAdd;
    const wrapped = async function (rec) {
      const result = await orig.apply(this, arguments);
      try { if (rec && (rec.kind === 'export' || rec.kind === 'upload')) sendExport(rec); } catch (e) { /* never break the export */ }
      return result;
    };
    wrapped.__zs = true;
    window.temuHistAdd = wrapped;
    return true;
  }

  // ── Settings card ───────────────────────────────────────────
  let card = null;

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function btn(text, cls, onClick) {
    const b = el('button', 'btn ' + (cls || 'btn-ghost btn-xs'), text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }
  const ago = t => {
    const s = Math.round((Date.now() - t) / 1000);
    return s < 60 ? 'abhi' : s < 3600 ? Math.round(s / 60) + ' min pehle' : s < DAY / 1000 ? Math.round(s / 3600) + ' ghante pehle' : new Date(t).toLocaleDateString();
  };

  async function copyScript(b) {
    let { zsCfg } = await get('zsCfg');
    zsCfg = zsCfg || {};
    if (!zsCfg.token) {
      zsCfg.token = Array.from(crypto.getRandomValues(new Uint8Array(32)), x => x.toString(16).padStart(2, '0')).join('');
      await set({ zsCfg });
    }
    try {
      const text = await (await fetch(chrome.runtime.getURL('sourcing_apps_script.gs'))).text();
      await navigator.clipboard.writeText(text.replace('__ZH_KEY__', zsCfg.token));
      if (b) { b.textContent = 'Copied ✓'; setTimeout(() => { b.textContent = 'Copy script'; }, 1800); }
      toast('Script copy ho gaya — Google Sheet ke Apps Script mein paste karein');
    } catch (e) {
      toast('Copy nahi hua: ' + (e && e.message || e), 'warn');
    }
  }

  function ensureCard() {
    if (card && card.isConnected) return card;
    const body = document.querySelector('#tab-settings .body');
    if (!body) return null;
    const lbl = el('span', 'lbl settings-lbl');
    lbl.innerHTML = '<svg class="i i-xs" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/></svg> Google Sheet · Sourcing';
    card = el('div', 'set zs-card');
    card.id = 'zsSheetCard';
    const lic = document.getElementById('zhLicenseCard');
    if (lic && lic.parentElement === body) lic.after(lbl, card);
    else body.prepend(lbl, card);
    return card;
  }

  async function render() {
    const c = ensureCard();
    if (!c) return;
    const x = await get(['zsCfg', 'zsData', 'zsErr', 'zsPending', 'zhLicState']);
    const lic = x.zhLicState;
    const licensed = !!(lic && lic.active && (!lic.until || Date.now() < lic.until));
    const cfg = x.zsCfg || {};
    const typed = document.getElementById('zsUrlInput')?.value || '';   // keep what the user is typing
    c.textContent = '';

    if (!licensed) {
      const it = el('div', 'it');
      const l = el('div', 'l');
      l.append(el('b', '', 'Google Sheet sourcing'), el('span', '', 'Pehle upar License se Temu Upload activate karein.'));
      it.append(l, el('span', 'zh-lic-pill locked', 'Locked'));
      c.append(it);
      return;
    }

    if (!cfg.sid) {
      const intro = el('div', 'it zh-lic-it-col');
      intro.append(el('div', 'zs-intro', 'Temu export/upload ke products ka source link, source price aur SKU aapki apni Google Sheet mein save honge, aur Temu Seller Center par har product ke neeche dikhenge.'));
      const steps = el('ol', 'zs-steps');
      [
        ['"Copy script" dabayein.', null],
        ['Nayi Google Sheet kholein → Extensions → Apps Script → sab mita kar paste → Save.', null],
        ['Deploy → New deployment → Web app → Execute as: Me, Who has access: Anyone → Deploy → Authorize.', null],
        ['Web app URL copy karke neeche paste karein → Connect.', null]
      ].forEach(([t]) => steps.append(el('li', '', t)));
      intro.append(steps);
      const row = el('div', 'zs-row');
      row.append(
        btn('Copy script', 'btn-primary btn-xs', e => copyScript(e.currentTarget)),
        btn('Nayi Google Sheet ↗', 'btn-ghost btn-xs', () => chrome.tabs.create({ url: 'https://sheets.new' }))
      );
      intro.append(row);
      c.append(intro);

      const form = el('div', 'it zh-lic-it-col');
      const label = el('label', 'zh-lic-label', 'Web app URL');
      const inp = el('input', 'inp zs-url');
      inp.type = 'url';
      inp.id = 'zsUrlInput';
      inp.placeholder = 'https://script.google.com/macros/s/…/exec';
      inp.spellcheck = false;
      inp.value = typed;
      label.htmlFor = inp.id;
      const msg = el('div', 'zh-lic-msg');
      const go = btn('Connect', 'btn-primary zh-lic-activate', async () => {
        go.disabled = true; go.textContent = 'Connecting…';
        msg.className = 'zh-lic-msg'; msg.textContent = '';
        const r = await rpc('connect', { url: inp.value });
        go.disabled = false; go.textContent = 'Connect';
        if (r.ok) { toast(`Google Sheet "${r.title}" connect ho gayi ✓`); render(); }
        else { msg.className = 'zh-lic-msg err'; msg.textContent = r.error || 'Connect nahi hua'; }
      });
      if (!cfg.token) {
        go.disabled = true;
        go.title = 'Pehle "Copy script" dabayein';
      }
      form.append(label, inp, msg, go);
      c.append(form);

      // Join an existing team sheet with a code from the owner.
      const join = el('div', 'it zh-lic-it-col');
      join.append(el('div', 'zs-or', 'Ya team code se judein'));
      const jl = el('label', 'zh-lic-label', 'Team code (owner se milega)');
      const ji = el('input', 'inp zs-url'); ji.id = 'zsJoinInput'; ji.placeholder = 'ZHT1.…'; ji.spellcheck = false; jl.htmlFor = ji.id;
      const jm = el('div', 'zh-lic-msg');
      const jb = btn('Join team', 'btn-secondary zh-lic-activate', async () => {
        jb.disabled = true; jb.textContent = 'Joining…'; jm.className = 'zh-lic-msg'; jm.textContent = '';
        const r = await rpc('joinCode', { code: ji.value });
        jb.disabled = false; jb.textContent = 'Join team';
        if (r.ok) { toast(`Team "${r.title}" se jud gaye ✓`); render(); }
        else { jm.className = 'zh-lic-msg err'; jm.textContent = r.error || 'Join nahi hua'; }
      });
      join.append(jl, ji, jm, jb);
      c.append(join);
      return;
    }

    // Connected
    const d = x.zsData || {};
    const head = el('div', 'it');
    const l = el('div', 'l');
    const title = el('b', '', d.title || cfg.title || 'Google Sheet');
    const sub = el('span', '', d.at ? `${d.count || 0} rows · sync ${ago(d.at)}` : 'Sync ho raha hai…');
    l.append(title, sub);
    head.append(l, el('span', 'zh-lic-pill ok', 'Connected'));
    c.append(head);

    if (x.zsErr || (Array.isArray(x.zsPending) && x.zsPending.length)) {
      const warn = el('div', 'it zh-lic-it-col');
      if (x.zsErr) warn.append(el('div', 'zh-lic-msg err', x.zsErr));
      if (x.zsPending && x.zsPending.length) warn.append(el('div', 'zh-lic-msg', `${x.zsPending.length} links abhi sheet mein jaane baaki hain (agli sync par jayenge).`));
      c.append(warn);
    }

    const auto = el('div', 'it');
    const al = el('div', 'l');
    al.append(el('b', '', 'Export/upload par sheet mein add karein'), el('span', '', 'Source link, source price, Temu price, SKU'));
    const sw = el('label', 'sw-wrap');
    const cb = el('input');
    cb.type = 'checkbox';
    cb.checked = cfg.auto !== false;
    cb.addEventListener('change', async () => {
      const { zsCfg } = await get('zsCfg');
      await set({ zsCfg: { ...(zsCfg || {}), auto: cb.checked } });
    });
    sw.append(cb, el('span', 'sw'));
    auto.append(al, sw);
    c.append(auto);

    // Team Chat row: display name + share code
    const team = el('div', 'it zh-lic-it-col zs-team');
    team.append(el('div', 'zs-team-title', '👥 Team Chat'));
    const me = (await rpc('me')).me || {};
    const nameRow = el('div', 'zs-row');
    const nameInp = el('input', 'inp zs-name-inp'); nameInp.placeholder = 'Chat mein aapka naam'; nameInp.maxLength = 40; nameInp.value = me.name || '';
    const nameBtn = btn(me.name ? 'Update name' : 'Set name', 'btn-secondary btn-xs', async () => {
      const v = nameInp.value.trim(); if (!v) return;
      const r = await rpc('setName', { name: v });
      if (r.ok) toast('Naam set ✓');
    });
    nameRow.append(nameInp, nameBtn);
    const shareRow = el('div', 'zs-row');
    shareRow.append(
      btn('📋 Share team code', 'btn-primary btn-xs', async e => {
        const r = await rpc('teamCode');
        if (!r.ok) return toast(r.error || 'Code nahi bana', 'warn');
        try { await navigator.clipboard.writeText(r.code); e.currentTarget.textContent = 'Copied ✓'; setTimeout(() => { e.currentTarget.textContent = '📋 Share team code'; }, 1600); toast('Team code copy ✓ — team ko bhejein'); }
        catch (err) { toast('Copy fail', 'warn'); }
      }),
      btn('💬 Open chat', 'btn-ghost btn-xs', () => { const b = document.getElementById('zcOpenBtn'); if (b) b.click(); })
    );
    team.append(el('div', 'zs-team-sub', 'Team ko "Share team code" bhejein — wo Settings mein "Join team" se paste karke isi sheet se jud jayenge aur chat kar sakenge.'), nameRow, shareRow);
    c.append(team);

    const actions = el('div', 'it zs-row');
    const syncBtn = btn('Sync now', 'btn-primary btn-xs', async () => {
      syncBtn.disabled = true; syncBtn.textContent = 'Syncing…';
      const r = await rpc('refresh');
      syncBtn.disabled = false; syncBtn.textContent = 'Sync now';
      if (!r.ok) toast('Sync: ' + (r.error || 'nahi hua'), 'warn');
      render();
    });
    actions.append(
      syncBtn,
      btn('Sheet kholein ↗', 'btn-ghost btn-xs', () => chrome.tabs.create({ url: `https://docs.google.com/spreadsheets/d/${cfg.sid}/edit` })),
      btn('Copy script', 'btn-ghost btn-xs', e => copyScript(e.currentTarget)),
      btn('Disconnect', 'btn-ghost btn-xs zs-danger', async () => {
        if (!confirm('Google Sheet disconnect karein? Sheet ka data delete nahi hoga.')) return;
        await rpc('disconnect');
        render();
      })
    );
    c.append(actions);
  }

  // ── Init ────────────────────────────────────────────────────
  function init() {
    // The License card is created by license.js; place ours right after it.
    let tries = 0;
    (function waitAndRender() {
      if (!document.getElementById('zhLicenseCard') && tries++ < 20) return void setTimeout(waitAndRender, 150);
      render();
    })();

    (function hook() { if (!wrapHistAdd()) setTimeout(hook, 300); })();

    chrome.storage.onChanged.addListener((ch, area) => {
      if (area === 'local' && (ch.zsCfg || ch.zsData || ch.zsErr || ch.zsPending || ch.zhLicState)) render();
    });
    get('zsCfg').then(({ zsCfg }) => { if (zsCfg && zsCfg.sid) rpc('refresh'); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
