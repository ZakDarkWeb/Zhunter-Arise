/**
 * Zhunter Arise — Team Chat (side panel).
 *
 * A self-contained chat overlay (does not touch the obfuscated tab system). Opened by a 💬
 * button added to the header. Messages live in the shared team Google Sheet ("ZH Chat" tab)
 * and flow through sourcing_bg.js on the "zh-sourcing" port. @-mentions can reference a product
 * from the sheet or a team member. Locked behind the license, like Temu Upload.
 */
(function () {
  'use strict';

  const POLL_OPEN = 12000;   // while the chat is open
  const POLL_IDLE = 45000;   // while closed (to keep the unread badge fresh)
  const K_READ = 'zsChatRead';

  // ── Port RPC (shared with sourcing_bg.js) ───────────────────
  let port = null, seq = 0;
  const waits = new Map();
  function rpc(a, extra) {
    return new Promise(resolve => {
      try {
        if (!port) {
          port = chrome.runtime.connect({ name: 'zh-sourcing' });
          port.onMessage.addListener(msg => { const w = waits.get(msg && msg.id); if (w) { waits.delete(msg.id); w(msg); } });
          port.onDisconnect.addListener(() => { port = null; for (const w of waits.values()) w({ ok: false, error: 'disconnected' }); waits.clear(); });
        }
        const id = ++seq;
        const t = setTimeout(() => { if (waits.delete(id)) resolve({ ok: false, error: 'timeout' }); }, 100000);
        waits.set(id, r => { clearTimeout(t); resolve(r); });
        port.postMessage({ id, a, ...(extra || {}) });
      } catch (e) { resolve({ ok: false, error: String(e && e.message || e) }); }
    });
  }

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const get = k => new Promise(r => { try { chrome.storage.local.get(k, v => r(v || {})); } catch (e) { r({}); } });
  const set = o => new Promise(r => { try { chrome.storage.local.set(o, r); } catch (e) { r(); } });

  function timeLabel(ts) {
    const d = new Date(ts), now = new Date();
    const hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (d.toDateString() === now.toDateString()) return hm;
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + hm;
  }

  // ── State ───────────────────────────────────────────────────
  const S = { open: false, msgs: [], byId: new Set(), members: [], me: null, lastTs: 0, lastRead: 0, timer: null, licensed: false, hasTeam: true };

  // ── Product list for @mentions (from the sheet view in storage) ──
  async function products() {
    const { zsData } = await get('zsData');
    if (!zsData) return [];
    const out = [], seen = new Set();
    const push = (id, e) => {
      if (!e || !e.url) return;
      const key = (e.url || '') + '|' + (id || '');
      if (seen.has(e.url)) return; seen.add(e.url);
      out.push({ type: 'product', id: String(id || ''), label: (e.title || e.store || e.url).slice(0, 60), url: e.url, price: e.price || '', store: e.store || '' });
    };
    Object.keys(zsData.gids || {}).forEach(g => push(g, zsData.gids[g]));
    Object.keys(zsData.codes || {}).forEach(k => { if (k.indexOf('|') < 0) push(k, zsData.codes[k]); });
    return out.slice(0, 400);
  }

  // ══ UI ══════════════════════════════════════════════════════
  let root, listEl, composer, dropdown, badgeEl, headInfo, statusEl;

  function ensureButton() {
    const header = document.querySelector('.app-header');
    if (!header) return;
    const existing = document.getElementById('zcOpenBtn');
    if (existing) {
      if (!existing.dataset.zcBound) {
        existing.addEventListener('click', openChat);
        existing.dataset.zcBound = '1';
      }
      badgeEl = existing.querySelector('.zc-badge');
      return;
    }
    // No native button found → inject our own.
    const btn = el('button', 'hdr-btn zc-open-btn');
    btn.id = 'zcOpenBtn';
    btn.type = 'button';
    btn.title = 'Team Chat';
    btn.setAttribute('aria-label', 'Team Chat');
    btn.innerHTML = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11.5a8.5 8.5 0 0 1-12.2 7.7L3 21l1.8-5.8A8.5 8.5 0 1 1 21 11.5z"/></svg><span class="zc-badge" id="zcBadge" hidden></span>';
    btn.dataset.zcBound = '1';
    btn.addEventListener('click', openChat);
    const settings = document.getElementById('settingsBtn');
    if (settings) header.insertBefore(btn, settings); else header.appendChild(btn);
    badgeEl = document.getElementById('zcBadge');
  }

  function build() {
    if (root) return;
    root = el('div', 'modal-back hidden zc-back');
    root.id = 'zcModal';
    root.innerHTML = `
      <div class="zc-box">
        <div class="zc-head">
          <div class="zc-head-left">
            <span class="zc-head-ico"><svg class="i" viewBox="0 0 24 24"><path d="M21 11.5a8.5 8.5 0 0 1-12.2 7.7L3 21l1.8-5.8A8.5 8.5 0 1 1 21 11.5z"/></svg></span>
            <div><div class="zc-head-title">Team Chat</div><div class="zc-head-sub" id="zcHeadInfo">—</div></div>
          </div>
          <button class="modal-close" id="zcClose" type="button" aria-label="Close">✕</button>
        </div>
        <div class="zc-body" id="zcBody">
          <div class="zc-list" id="zcList"></div>
          <div class="zc-status" id="zcStatus" hidden></div>
        </div>
        <div class="zc-composer" id="zcComposer">
          <div class="zc-reply" id="zcReply" hidden></div>
          <div class="zc-input-row">
            <div class="zc-input" id="zcInput" contenteditable="true" role="textbox" aria-multiline="true" data-ph="Message… @ se product ya naam mention karein"></div>
            <button class="zc-send" id="zcSend" type="button" title="Bhejein (Enter)"><svg viewBox="0 0 24 24"><path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/></svg></button>
          </div>
          <div class="zc-drop hidden" id="zcDrop"></div>
        </div>
      </div>`;
    document.body.appendChild(root);
    listEl = root.querySelector('#zcList');
    composer = root.querySelector('#zcInput');
    dropdown = root.querySelector('#zcDrop');
    headInfo = root.querySelector('#zcHeadInfo');
    statusEl = root.querySelector('#zcStatus');
    root.querySelector('#zcClose').addEventListener('click', closeChat);
    root.addEventListener('click', e => { if (e.target === root) closeChat(); });
    root.querySelector('#zcSend').addEventListener('click', send);
    composer.addEventListener('keydown', onKey);
    composer.addEventListener('input', onInput);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.open) closeChat(); });
  }

  // ── Open / close ────────────────────────────────────────────
  async function openChat() {
    build();
    S.open = true;
    root.classList.remove('hidden');
    const r = await get(K_READ); S.lastRead = r[K_READ] || 0;
    await tick(true);
    schedule();
    renderComposerState();
    setTimeout(() => composer && composer.focus(), 60);
  }
  function closeChat() {
    S.open = false;
    if (root) root.classList.add('hidden');
    markRead();
    schedule();
  }

  function schedule() {
    clearTimeout(S.timer);
    const every = S.open ? POLL_OPEN : POLL_IDLE;
    S.timer = setTimeout(() => tick(false), every);
  }

  async function markRead() {
    if (S.lastTs > S.lastRead) { S.lastRead = S.lastTs; await set({ [K_READ]: S.lastRead }); }
    updateBadge();
  }

  function updateBadge() {
    const unread = S.msgs.filter(m => m.ts > S.lastRead && (!S.me || m.authorId !== S.me.id)).length;
    if (!badgeEl) return;
    if (unread > 0) { badgeEl.textContent = unread > 99 ? '99+' : String(unread); badgeEl.hidden = false; }
    else badgeEl.hidden = true;
  }

  // ── Poll ────────────────────────────────────────────────────
  async function tick(initial) {
    const r = await rpc('chatGet', { since: S.lastTs });
    if (r && r.ok) {
      S.licensed = true; S.hasTeam = true; S.me = r.me || S.me;
      if (Array.isArray(r.members)) S.members = r.members;
      let added = 0;
      for (const m of (r.messages || [])) {
        if (m && m.id && !S.byId.has(m.id)) { S.byId.add(m.id); S.msgs.push(m); added++; if (m.ts > S.lastTs) S.lastTs = m.ts; }
      }
      if (added) { S.msgs.sort((a, b) => a.ts - b.ts); if (S.open) renderList(initial); }
      if (S.open && initial) renderList(true);
      if (S.open) { if (!S.me || !S.me.name) renderComposerState(); }
      if (S.open) markRead(); else updateBadge();
    } else {
      S.licensed = !(r && r.locked);
      S.hasTeam = !(r && r.noteam);
      if (S.open) renderBlocked(r);
    }
    if (S.open || badgeEl) schedule();
  }

  // ── Render ──────────────────────────────────────────────────
  function renderBlocked(r) {
    if (!statusEl) return;
    listEl.innerHTML = '';
    statusEl.hidden = false;
    if (r && r.locked) {
      statusEl.innerHTML = '<div class="zc-empty"><b>Team Chat locked</b><span>Settings → License se Temu Upload activate karein, phir chat chalega.</span></div>';
    } else if (r && r.noteam) {
      statusEl.innerHTML = '<div class="zc-empty"><b>Koi team sheet nahi</b><span>Settings → Google Sheet se connect karein, ya owner ka <b>team code</b> "Join team" se paste karein.</span></div>';
    } else {
      statusEl.innerHTML = '<div class="zc-empty"><b>Connect nahi ho paya</b><span>' + esc((r && r.error) || 'Thodi der baad try karein') + '</span></div>';
    }
    headInfo.textContent = '—';
  }

  function renderComposerState() {
    const needName = S.licensed && S.hasTeam && (!S.me || !S.me.name);
    const comp = root.querySelector('#zcComposer');
    let nameBox = root.querySelector('#zcNameBox');
    if (needName) {
      comp.style.display = 'none';
      if (!nameBox) {
        nameBox = el('div', 'zc-name-box'); nameBox.id = 'zcNameBox';
        nameBox.innerHTML = '<div class="zc-name-title">Chat mein aapka naam</div><div class="zc-name-row"><input class="inp" id="zcNameInp" maxlength="40" placeholder="e.g. Basit"><button class="btn btn-primary btn-xs" id="zcNameSave" type="button">Save</button></div>';
        root.querySelector('#zcBody').appendChild(nameBox);
        nameBox.querySelector('#zcNameSave').addEventListener('click', async () => {
          const v = nameBox.querySelector('#zcNameInp').value.trim();
          if (!v) return;
          const res = await rpc('setName', { name: v });
          if (res && res.ok) { S.me = res.me; nameBox.remove(); comp.style.display = ''; renderList(true); setTimeout(() => composer.focus(), 50); }
        });
        nameBox.querySelector('#zcNameInp').addEventListener('keydown', e => { if (e.key === 'Enter') nameBox.querySelector('#zcNameSave').click(); });
        setTimeout(() => nameBox.querySelector('#zcNameInp').focus(), 50);
      }
    } else if (nameBox) { nameBox.remove(); comp.style.display = ''; }
  }

  function mentionChip(m) {
    if (!m) return '';
    const cls = m.type === 'product' ? 'zc-m zc-m-prod' : 'zc-m zc-m-person';
    const icon = m.type === 'product' ? '📦 ' : '@';
    return '<span class="' + cls + '" data-url="' + esc(m.url || '') + '">' + icon + esc(m.label) + '</span>';
  }

  // Replace \u0001<i>\u0001 tokens with mention chips; escape the rest. Any mention not
  // referenced by a token is appended at the end (safety for odd data).
  function renderBody(text, mentions) {
    const used = new Set();
    const parts = String(text || '').split(/\u0001(\d+)\u0001/);
    let html = '';
    for (let i = 0; i < parts.length; i++) {
      if (i % 2 === 1) { const idx = +parts[i]; used.add(idx); html += mentionChip(mentions[idx]); }
      else html += esc(parts[i]).replace(/\n/g, '<br>');
    }
    (mentions || []).forEach((m, i) => { if (!used.has(i)) html += (html ? ' ' : '') + mentionChip(m); });
    return html;
  }

  function renderList(scroll) {
    if (!listEl) return;
    statusEl.hidden = true;
    headInfo.textContent = (S.members.length ? S.members.length + ' member' + (S.members.length === 1 ? '' : 's') : 'Team') + (S.me && S.me.name ? ' · aap: ' + S.me.name : '');
    if (!S.msgs.length) {
      listEl.innerHTML = '<div class="zc-empty"><b>Abhi koi message nahi</b><span>Pehla message bhejein — @ se product ya team member mention karein.</span></div>';
      return;
    }
    const mine = S.me ? S.me.id : '';
    let html = '', lastAuthor = null, lastDay = null;
    for (const m of S.msgs) {
      const day = new Date(m.ts).toDateString();
      if (day !== lastDay) { html += '<div class="zc-day">' + esc(new Date(m.ts).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })) + '</div>'; lastDay = day; lastAuthor = null; }
      const isMine = m.authorId && m.authorId === mine;
      const grouped = m.authorId === lastAuthor;
      lastAuthor = m.authorId;
      const body = renderBody(m.text, m.mentions || []);
      html += '<div class="zc-msg' + (isMine ? ' mine' : '') + (grouped ? ' grouped' : '') + '">'
        + (grouped ? '' : '<div class="zc-msg-top"><span class="zc-author">' + esc(isMine ? 'Aap' : (m.author || 'Member')) + '</span><span class="zc-time">' + timeLabel(m.ts) + '</span></div>')
        + '<div class="zc-bubble">' + body + '</div></div>';
    }
    listEl.innerHTML = html;
    listEl.querySelectorAll('.zc-m-prod[data-url]').forEach(s => s.addEventListener('click', async () => {
      const u = s.dataset.url; if (!u) return;
      try { await navigator.clipboard.writeText(u); toast('Source link copy ✓'); } catch (e) { window.open(u, '_blank'); }
    }));
    if (scroll || isNearBottom()) listEl.scrollTop = listEl.scrollHeight;
  }
  function isNearBottom() { return listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 120; }

  function toast(msg) { try { if (window.toast) return window.toast(msg, 'ok'); } catch (e) {} }

  // ── Composer: @mentions ─────────────────────────────────────
  let dropItems = [], dropIdx = 0, prodCache = null;

  function onKey(e) {
    if (!dropdown.classList.contains('hidden')) {
      if (e.key === 'ArrowDown') { e.preventDefault(); dropIdx = Math.min(dropIdx + 1, dropItems.length - 1); paintDrop(); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); dropIdx = Math.max(dropIdx - 1, 0); paintDrop(); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(dropItems[dropIdx]); return; }
      if (e.key === 'Escape') { hideDrop(); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  }

  async function onInput() {
    const q = mentionQuery();
    if (q == null) { hideDrop(); return; }
    if (!prodCache) prodCache = await products();
    const needle = q.toLowerCase();
    const prods = prodCache.filter(p => p.label.toLowerCase().includes(needle) || (p.store || '').toLowerCase().includes(needle)).slice(0, 6);
    const people = S.members.filter(mm => (mm.name || '').toLowerCase().includes(needle) && (!S.me || mm.id !== S.me.id)).map(mm => ({ type: 'person', id: mm.id, label: mm.name })).slice(0, 5);
    dropItems = people.concat(prods);
    if (!dropItems.length) { hideDrop(); return; }
    dropIdx = 0; paintDrop(); dropdown.classList.remove('hidden');
  }

  // Returns the text typed after an "@" at the caret, or null.
  function mentionQuery() {
    const sel = window.getSelection();
    if (!sel || !sel.focusNode) return null;
    const node = sel.focusNode;
    if (node.nodeType !== 3) return null;
    const txt = node.textContent.slice(0, sel.focusOffset);
    const m = txt.match(/(^|\s)@([^\s@]{0,30})$/);
    return m ? m[2] : null;
  }

  function paintDrop() {
    dropdown.innerHTML = dropItems.map((it, i) =>
      '<div class="zc-drop-it' + (i === dropIdx ? ' on' : '') + '" data-i="' + i + '">'
      + (it.type === 'product' ? '<span class="zc-di-ic">📦</span>' : '<span class="zc-di-ic zc-di-p">@</span>')
      + '<span class="zc-di-label">' + esc(it.label) + '</span>'
      + (it.type === 'product' && it.store ? '<span class="zc-di-sub">' + esc(it.store) + '</span>' : '')
      + '</div>').join('');
    dropdown.querySelectorAll('.zc-drop-it').forEach(d => d.addEventListener('mousedown', e => { e.preventDefault(); pick(dropItems[+d.dataset.i]); }));
  }
  function hideDrop() { dropdown.classList.add('hidden'); dropItems = []; }

  function pick(item) {
    if (!item) return;
    const sel = window.getSelection();
    if (!sel || !sel.focusNode || sel.focusNode.nodeType !== 3) { hideDrop(); return; }
    const node = sel.focusNode, off = sel.focusOffset;
    const before = node.textContent.slice(0, off), after = node.textContent.slice(off);
    const cut = before.replace(/(^|\s)@([^\s@]{0,30})$/, '$1');
    const chip = el('span', item.type === 'product' ? 'zc-m zc-m-prod' : 'zc-m zc-m-person');
    chip.contentEditable = 'false';
    chip.textContent = (item.type === 'product' ? '📦 ' : '@') + item.label;
    chip.dataset.type = item.type; chip.dataset.id = item.id || ''; chip.dataset.label = item.label; chip.dataset.url = item.url || '';
    const frag = document.createDocumentFragment();
    frag.appendChild(document.createTextNode(cut));
    frag.appendChild(chip);
    const sp = document.createTextNode('\u00A0');
    frag.appendChild(sp);
    const afterNode = document.createTextNode(after);
    frag.appendChild(afterNode);
    node.replaceWith(frag);
    // caret after the space
    const range = document.createRange();
    range.setStart(sp, 1); range.collapse(true);
    sel.removeAllRanges(); sel.addRange(range);
    hideDrop();
    composer.focus();
  }

  // Serialize the composer: mentions become \u0001<index>\u0001 tokens inside the text,
  // so they render as chips at exactly the spot they were typed (no duplication).
  function collect() {
    let text = '', mentions = [];
    composer.childNodes.forEach(n => {
      if (n.nodeType === 3) text += n.textContent;
      else if (n.nodeType === 1 && n.classList.contains('zc-m')) {
        const label = n.dataset.label || n.textContent.replace(/^📦\s*|^@/, '');
        mentions.push({ type: n.dataset.type, id: n.dataset.id || '', label, url: n.dataset.url || '' });
        text += '\u0001' + (mentions.length - 1) + '\u0001';
      } else if (n.nodeType === 1) { text += n.textContent; }
    });
    return { text: text.replace(/\u00A0/g, ' ').replace(/[ \t]+\n/g, '\n').trim(), mentions };
  }

  async function send() {
    const { text, mentions } = collect();
    if (!text && !mentions.length) return;
    const sendBtn = root.querySelector('#zcSend'); sendBtn.disabled = true;
    const r = await rpc('chatSend', { text, mentions });
    sendBtn.disabled = false;
    if (r && r.ok) {
      composer.innerHTML = ''; hideDrop();
      if (r.posted && !S.byId.has(r.posted.id)) { S.byId.add(r.posted.id); S.msgs.push(r.posted); S.lastTs = Math.max(S.lastTs, r.posted.ts); renderList(true); markRead(); }
      tick(false);
    } else if (r && r.needName) { renderComposerState(); }
    else { toast((r && r.error) || 'Message nahi gaya'); }
  }

  // ── Init ────────────────────────────────────────────────────
  function init() {
    ensureButton();
    new MutationObserver(ensureButton).observe(document.body, { childList: true, subtree: true });
    // keep the unread badge warm while the panel is open
    rpc('chatGet', { since: 0 }).then(r => {
      if (r && r.ok) {
        S.me = r.me; S.members = r.members || [];
        for (const m of (r.messages || [])) { if (m.id && !S.byId.has(m.id)) { S.byId.add(m.id); S.msgs.push(m); if (m.ts > S.lastTs) S.lastTs = m.ts; } }
        get(K_READ).then(x => { S.lastRead = x[K_READ] || 0; updateBadge(); schedule(); });
      }
    });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.open) tick(false); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
