/* Zhunter Arise — Sourcing on Temu Seller Center (MAIN world: a row's Goods ID and codes live in the page's React props).
   Under each product on "Manage products" and "Orders": the source link (↗), Copy, ✎ Edit and Source · Sell · Temu · Profit.
   A product without a source gets "＋ Add source" (saved in your Google Sheet). Nothing on Temu is clicked or changed.
   Based on ZHunter Source Links v1.3 (by Basit). Data comes from the user's sheet through sourcing_bridge.js. */
(function () {
  'use strict';
  if (window.__zsPage) return;
  window.__zsPage = true;

  const LEGACY_RE = /^([A-Za-z]{1,8})-([A-Za-z]+)-([A-Za-z0-9]+)/;   // old "ZH-WALMART-123" style codes
  const NAMES = { WALMART: 'Walmart', SAMSCLUB: "Sam's Club", AMAZON: 'Amazon', TEMU: 'Temu' };
  let D = null, V = 0;

  const hostName = u => {
    try {
      const h = new URL(u).hostname.replace(/^www\./, '');
      return /walmart/.test(h) ? 'Walmart' : /samsclub/.test(h) ? "Sam's Club" : /amazon\./.test(h) ? 'Amazon'
        : /aliexpress/.test(h) ? 'AliExpress' : /alibaba/.test(h) ? 'Alibaba' : h;
    } catch (_) { return 'Source'; }
  };
  const money = v => { const n = Number(v); return n > 0 ? '$' + n.toFixed(2) : ''; };
  function keyOfUrl(url) {
    try {
      const u = new URL(url), h = u.hostname.replace(/^www\./, '').toLowerCase(), s = u.pathname + u.search; let m;
      if (/walmart\./.test(h) && (m = s.match(/\/ip\/(?:[^/]+\/)?(\d{6,})/))) return 'WALMART-' + m[1];
      if (/samsclub\./.test(h) && (m = s.match(/(?:\/ip\/(?:[^/]+\/)?|prod)(\d{6,})/i))) return 'SAMSCLUB-' + m[1];
      if (/amazon\./.test(h) && (m = s.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i))) return 'AMAZON-' + m[1].toUpperCase();
    } catch (_) { /* not a link */ }
    return '';
  }
  const priceOf = url => { const k = keyOfUrl(url); return k && D && D.costs ? D.costs[k] : ''; };

  function storeName() {
    const el = document.querySelector('#mms-layout-user-setting [class*="mall_name"], [class*="mall_name"], [class*="mallName"]');
    return el ? String(el.textContent || '').replace(/\s+/g, ' ').replace(/\bCopy\b/i, '').trim().slice(0, 100) : '';
  }

  // what to show for one row: { url, name, price } or null
  function sourceOf(gid, code) {
    if (!D) return null;
    const g = D.gids && D.gids[gid];   // set from Seller Center (+ Add source / ✎ Edit) — wins
    if (g && g.url) return { url: g.url, name: hostName(g.url) + ' source', price: Number(g.price) > 0 ? g.price : priceOf(g.url) };

    const up = String(code || '').toUpperCase().trim();
    if (up && D.codes) {
      const store = storeName().toLowerCase();
      const parts = up.split('-');
      for (let n = parts.length; n >= 2; n--) {   // full SKU first, then without colour / size parts
        const c = parts.slice(0, n).join('-');
        const e = D.codes[store + '|' + c] || D.codes[c];
        if (e && e.url) return { url: e.url, name: hostName(e.url) + ' source', price: Number(e.price) > 0 ? e.price : priceOf(e.url) };
      }
    }

    const m = up.match(LEGACY_RE);
    if (m) {
      const sup = m[2].toUpperCase(), sid = m[3]; let url = '';
      if (sup === 'WALMART') url = `https://www.walmart.com/ip/${sid}`;
      else if (sup === 'AMAZON') url = `https://www.amazon.com/dp/${sid}`;
      else if (sup === 'SAMSCLUB') { const s = sid.replace(/^prod/i, ''); url = s.length >= 10 ? `https://www.samsclub.com/ip/${s}` : `https://www.samsclub.com/p/prod${s}`; }
      if (url) return { url, name: (NAMES[sup] || sup) + ' source', price: priceOf(url) };
    }
    return null;
  }

  function recordOf(tr) {
    const fk = Object.keys(tr).find(k => k.startsWith('__reactFiber'));
    let f = fk ? tr[fk] : null;
    for (let i = 0; f && i < 15; i++, f = f.return) {
      const p = f.memoizedProps || {};
      for (const k in p) { const v = p[k]; if (v && typeof v === 'object' && !(v instanceof Node) && v.goodsId && ('outGoodsSn' in v || 'skuSn' in v)) return v; }
    }
    return null;
  }
  function idCell(tr) { for (const td of tr.querySelectorAll('td')) if (/Goods ID/i.test(td.textContent || '')) return td; return null; }

  function style() {
    if (document.getElementById('zs-style')) return;
    const s = document.createElement('style'); s.id = 'zs-style';
    s.textContent = `.zs-card{box-sizing:border-box;width:100%;margin-top:6px;max-width:320px;padding:6px 8px;border:1px solid #b8dedd;border-left:3px solid #087573;border-radius:8px;background:linear-gradient(135deg,#ebf9f8,#F8FAFC);font:12px/1.3 system-ui,-apple-system,"Segoe UI",Arial,sans-serif;color:#0F172A;container-type:inline-size}
      .zs-h{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px}
      .zs-h a.zs-t{flex:1 1 auto;min-width:0;font-weight:700;color:#086b68;text-decoration:none;overflow-wrap:anywhere}
      @container (max-width: 240px){.zs-h a.zs-t{flex-basis:100%}}
      .zs-h a.zs-t:hover{text-decoration:underline}
      .zs-card button{height:22px;padding:0 7px;font:600 11px system-ui,Arial,sans-serif;color:#086b68;background:#fff;border:1px solid #a1d7d4;border-radius:6px;cursor:pointer}
      .zs-card button:hover{background:#e3f8f6}
      .zs-card.good{border-left-color:#059669}.zs-card.loss{border-left-color:#DC2626}
      .zs-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(58px,1fr));gap:4px;margin-top:5px}
      .zs-g div{display:flex;flex-direction:column;gap:1px;min-width:0;padding:3px 5px;background:#fff;border:1px solid #E2E8F0;border-radius:6px}
      .zs-g i{font-style:normal;font-size:9px;white-space:nowrap;font-weight:700;letter-spacing:.03em;text-transform:uppercase;color:#64748B}
      .zs-g b{font-size:12px;color:#0F172A;white-space:nowrap}.zs-g b.ok{color:#059669}.zs-g b.bad{color:#DC2626}
      .zs-note{margin-top:4px;font-size:11px;color:#B45309}
      .zs-brand{font-size:9px;font-weight:800;letter-spacing:.08em;color:#fff;background:linear-gradient(135deg,#087573,#086b68);border-radius:4px;padding:1px 4px}
      .zs-card.zs-none{border-left-color:#94A3B8;background:#fff}.zs-t0{flex:1;color:#64748B;font-weight:600}
      .zs-pop{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,.45)}
      .zs-form{display:flex;flex-direction:column;gap:10px;width:min(440px,calc(100vw - 32px));padding:16px;background:#fff;border:1px solid #b8dedd;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.25);font:13px system-ui,Arial,sans-serif;color:#0F172A}
      .zs-form b{font-size:15px}.zs-form .zs-sub{margin-top:-6px;font-size:12px;color:#64748B}
      .zs-form label{display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:700;color:#334155}
      .zs-form input{height:34px;padding:0 10px;font:13px system-ui,Arial,sans-serif;color:#0F172A;background:#fff;border:1px solid #CBD5E1;border-radius:6px}
      .zs-form input:focus{outline:none;border-color:#087573;box-shadow:0 0 0 3px rgba(7,151,146,.18)}
      .zs-form .zs-msg{min-height:16px;font-size:12px;color:#475569}.zs-form .zs-msg.bad{color:#DC2626}.zs-form .zs-msg.ok{color:#059669}
      .zs-form .zs-act{display:flex;gap:8px}
      .zs-form .zs-act button{height:34px;padding:0 18px;font:700 13px system-ui,Arial,sans-serif;border-radius:6px;cursor:pointer;border:1px solid #CBD5E1;background:#fff;color:#0F172A}
      .zs-form .zs-act .zs-save{color:#fff;background:linear-gradient(135deg,#087573,#086b68);border-color:transparent}.zs-form .zs-act .zs-save:disabled{opacity:.6;cursor:default}`;
    document.head.appendChild(s);
  }

  function card(src, key, opt) {
    opt = opt || {};
    const box = document.createElement('div'); box.className = 'zs-card' + (opt.tone ? ' ' + opt.tone : ''); box.dataset.key = key;
    const h = document.createElement('div'); h.className = 'zs-h';
    const brand = document.createElement('span'); brand.className = 'zs-brand'; brand.textContent = 'ZH'; brand.title = 'Zhunter Arise · Google Sheet';
    const a = document.createElement('a'); a.className = 'zs-t'; a.href = src.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.title = src.url; a.textContent = (opt.title || src.name) + ' ↗';
    a.addEventListener('click', e => e.stopPropagation());
    const cp = document.createElement('button'); cp.type = 'button'; cp.textContent = 'Copy'; cp.title = 'Source link copy karein';
    cp.addEventListener('click', async e => {
      e.preventDefault(); e.stopPropagation();
      try { await navigator.clipboard.writeText(src.url); cp.textContent = 'Copied ✓'; } catch (_) { cp.textContent = 'Not copied'; }
      setTimeout(() => { cp.textContent = 'Copy'; }, 1300);
    });
    h.append(brand, a, cp);
    if (opt.rec) {
      const ed = document.createElement('button'); ed.type = 'button'; ed.textContent = '✎ Edit'; ed.title = 'Source link / source price badlein';
      ed.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); openForm(opt.rec, src); });
      h.appendChild(ed);
    }
    box.appendChild(h);
    const cells = opt.cells || [{ label: 'Source', value: money(src.price) || '—' }];
    const g = document.createElement('div'); g.className = 'zs-g';
    for (const c of cells) {
      const d = document.createElement('div'); if (c.title) d.title = c.title;
      const l = document.createElement('i'); l.textContent = c.label;
      const v = document.createElement('b'); v.textContent = c.value; if (c.cls) v.className = c.cls;
      d.append(l, v); g.appendChild(d);
    }
    box.appendChild(g);
    if (opt.note) { const n = document.createElement('div'); n.className = 'zs-note'; n.textContent = opt.note; box.appendChild(n); }
    return box;
  }

  const profitCell = (sell, cost) => {
    if (!(sell > 0) || !(cost > 0)) return null;
    const p = sell - cost;
    return { label: 'Profit', value: (p < 0 ? '−$' : '$') + Math.abs(p).toFixed(2), cls: p > 0 ? 'ok' : 'bad', title: `Sell $${sell.toFixed(2)} − source $${cost.toFixed(2)}` };
  };

  function emptyCard(rec, key) {
    const box = document.createElement('div'); box.className = 'zs-card zs-none'; box.dataset.key = key;
    const h = document.createElement('div'); h.className = 'zs-h';
    const brand = document.createElement('span'); brand.className = 'zs-brand'; brand.textContent = 'ZH';
    const t = document.createElement('span'); t.className = 'zs-t0'; t.textContent = 'Source link nahi hai';
    const b = document.createElement('button'); b.type = 'button'; b.textContent = '＋ Add source'; b.title = 'Is listing ka source product link paste karein';
    b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); openForm(rec); });
    h.append(brand, t, b); box.appendChild(h);
    return box;
  }

  function openForm(rec, cur) {
    style();
    document.querySelector('.zs-pop')?.remove();
    const gid = String(rec.goodsId || ''), name = String(rec.goodsName || '').replace(/\s+/g, ' ').trim();
    const code = String(rec.outGoodsSn || rec.skuSn || '');
    const pop = document.createElement('div'); pop.className = 'zs-pop';
    pop.innerHTML = `<form class="zs-form" autocomplete="off"><b></b><div class="zs-sub"></div>
      <label>Source link<input name="url" type="url" required placeholder="https://www.walmart.com/ip/…"></label>
      <label>Source price ($)<input name="price" inputmode="decimal" placeholder="e.g. 12.48"></label>
      <div class="zs-msg"></div>
      <div class="zs-act"><button type="submit" class="zs-save">Save</button><button type="button" class="zs-cancel">Cancel</button></div></form>`;
    pop.querySelector('.zs-sub').textContent = (name ? name.slice(0, 90) + ' · ' : '') + 'Goods ID ' + gid;
    pop.querySelector('form > b').textContent = cur ? 'Source badlein' : 'Source add karein';
    const f = pop.querySelector('form'), msg = pop.querySelector('.zs-msg'), save = pop.querySelector('.zs-save');
    if (cur) { f.url.value = cur.url; if (Number(cur.price) > 0) f.price.value = Number(cur.price).toFixed(2); }
    const close = () => pop.remove();
    pop.addEventListener('click', e => { if (e.target === pop) close(); });
    pop.querySelector('.zs-cancel').addEventListener('click', close);
    f.addEventListener('input', () => { if (!pop.dataset.wait) { msg.textContent = ''; msg.className = 'zs-msg'; } });
    pop.addEventListener('keydown', e => { if (e.key === 'Escape') close(); e.stopPropagation(); });
    f.addEventListener('submit', e => {
      e.preventDefault();
      const url = f.url.value.trim(), pr = f.price.value.trim().replace(/[$,\s]/g, '');
      msg.className = 'zs-msg bad';
      if (!/^https?:\/\/\S+$/i.test(url)) { msg.textContent = 'Poora link paste karein (https:// se shuru).'; return; }
      if (/^https?:\/\/(?:[^/]+\.)?temu\.com(?:\/|$)/i.test(url)) { msg.textContent = 'Yeh Temu ka link hai — SOURCE product ka link dein (Walmart, Amazon …).'; return; }
      if (pr && !(Number(pr) > 0)) { msg.textContent = 'Price number nahi hai.'; return; }
      msg.className = 'zs-msg'; msg.textContent = 'Save ho raha hai…'; save.disabled = true;
      pop.dataset.wait = gid;
      window.postMessage({ zs: 'add', data: { goodsId: gid, url, price: pr ? Number(pr) : '', title: name, store: storeName(), code, change: !!cur } }, location.origin);
    });
    document.body.appendChild(pop);
    setTimeout(() => f.url.focus(), 30);
  }

  function paint() {
    const rows = document.querySelectorAll('tr[data-testid="beast-core-table-body-tr"]');
    if (!rows.length || !D) return;
    style();
    if (/\/orders?\.html/i.test(location.pathname) || (rows[0] && (() => { try { return !!orderRec(rows[0]); } catch (_) { return false; } })())) { paintOrders(rows); return; }
    for (const tr of rows) {
      let rec = null; try { rec = recordOf(tr); } catch (_) { rec = null; }
      const old = tr.querySelector('.zs-card');
      if (!rec) { if (old) old.remove(); continue; }
      const gid = String(rec.goodsId || ''), code = String(rec.outGoodsSn || rec.skuSn || '');
      const src = sourceOf(gid, code);
      if (!src) {
        const k0 = 'none|' + gid + '|' + V;
        if (old && old.dataset.key === k0) continue;
        if (old) old.remove();
        const td0 = idCell(tr); if (!td0) continue;
        const col0 = [...td0.querySelectorAll('div')].filter(d => /Goods ID/.test(d.textContent || '') && !d.closest('.zs-card')).pop();
        (col0 || td0).appendChild(emptyCard(rec, k0));
        continue;
      }
      const sell = parseFloat(rec.supplierPrice), sug = parseFloat(rec.restrictedTrafficSuggestTargetSupplierPrice), cost = Number(src.price) || 0;
      const key = code + '|' + gid + '|' + V + '|' + sell + '|' + sug;
      if (old && old.dataset.key === key) continue;
      if (old) old.remove();
      const td = idCell(tr); if (!td) continue;
      const cells = [{ label: 'Source', value: money(cost) || '—', title: 'Source price (Google Sheet se)' }];
      if (sell > 0) cells.push({ label: 'Sell', value: '$' + sell.toFixed(2), title: 'Temu par abhi base price' });
      if (sug > 0) cells.push({ label: 'Temu', value: '$' + sug.toFixed(2), cls: cost > 0 ? (sug > cost ? 'ok' : 'bad') : '', title: 'Temu ka suggested base price' });
      { const pc = profitCell(sell, cost); if (pc) cells.push(pc); }
      const tone = cost > 0 && sell > 0 ? (sell > cost ? 'good' : 'loss') : '';
      const col = [...td.querySelectorAll('div')].filter(d => /Goods ID/.test(d.textContent || '') && !d.closest('.zs-card')).pop();
      (col || td).appendChild(card(src, key, { rec, cells, tone, note: cost > 0 ? '' : 'Source price maloom nahi — ✎ Edit se daalein' }));
    }
  }

  // Orders page
  function orderRec(tr) {
    const fk = Object.keys(tr).find(k => k.startsWith('__reactFiber'));
    let f = fk ? tr[fk] : null;
    for (let i = 0; f && i < 15; i++, f = f.return) {
      const p = f.memoizedProps || {};
      if (p.recordCopy && Array.isArray(p.recordCopy.orderList)) return p.recordCopy;
      for (const k in p) { const v = p[k]; if (v && typeof v === 'object' && v.props && v.props.recordCopy && Array.isArray(v.props.recordCopy.orderList)) return v.props.recordCopy; }
    }
    return null;
  }
  function orderSell(tr) {
    const t = String(tr.innerText || '').replace(/\s+/g, ' ');
    const num = re => { const m = t.match(re); return m ? parseFloat(m[1].replace(/,/g, '')) : NaN; };
    const tot = num(/Total base price:?\s*\$\s*([\d,]+(?:\.\d+)?)/i);
    if (tot > 0) return tot;
    const b = num(/(?:Activity base price|(?:^|[^a-z])Base price):?\s*\$\s*([\d,]+(?:\.\d+)?)/);
    return b > 0 ? b : NaN;
  }
  function paintOrders(rows) {
    for (const tr of rows) {
      let rec = null; try { rec = orderRec(tr); } catch (_) { rec = null; }
      if (!rec) continue;
      const one = rec.orderList.length === 1, sellAll = one ? orderSell(tr) : NaN;
      for (const it of rec.orderList) {
        const gid = String(it.goodsId || ''), code = String((it.extCodeList || [])[0] || (it.extGoodsCodeList || [])[0] || '');
        if (!gid) continue;
        const qty = Number(it.quantity) || 1, src = sourceOf(gid, code);
        const key = 'o|' + gid + '|' + code + '|' + V + '|' + qty + '|' + sellAll;
        const leaf = [...tr.querySelectorAll('span, div')].find(e => !e.children.length && !e.closest('.zs-card') && (String(e.textContent || '').trim() === gid || new RegExp('Goods ID:?\\s*' + gid + '$').test(String(e.textContent || '').trim())));
        const idDiv = leaf && leaf.closest('div');
        const host = idDiv && idDiv.parentElement;
        if (!host) continue;
        const old = host.querySelector(`:scope > .zs-card[data-gid="${gid}"]`);
        if (old && old.dataset.key === key) continue;
        if (old) old.remove();
        const recLike = { goodsId: gid, goodsName: String(it.goodsName || it.originalGoodsName || ''), outGoodsSn: code };
        let box;
        if (!src) box = emptyCard(recLike, key);
        else {
          const each = Number(src.price) || 0, total = each * qty;
          const cells = [{ label: 'Buy', value: '× ' + qty }, { label: 'Each', value: money(each) || '—', title: 'Ek ka source price' }];
          if (qty > 1 && each > 0) cells.push({ label: 'Total', value: money(total) });
          if (sellAll > 0) cells.push({ label: 'Sell', value: '$' + sellAll.toFixed(2), title: 'Is order ka Temu base price' });
          { const pc = profitCell(sellAll, total); if (pc) cells.push(pc); }
          box = card(src, key, { rec: recLike, cells, title: 'Buy from ' + hostName(src.url), tone: sellAll > 0 && total > 0 ? (sellAll > total ? 'good' : 'loss') : '', note: each > 0 ? '' : 'Source price maloom nahi — ✎ Edit se daalein' });
        }
        box.dataset.gid = gid;
        host.appendChild(box);
      }
    }
  }

  let t = null, last = 0;
  const ours = n => n && n.nodeType === 1 && (/^zs-/.test(n.id || '') || /(^|\s)zs-/.test(typeof n.className === 'string' ? n.className : ''));
  function soon() {
    if (document.hidden) return;
    clearTimeout(t);
    t = setTimeout(() => { last = Date.now(); try { paint(); } catch (_) { /* page busy — next change tries again */ } }, Math.max(250, 1000 - (Date.now() - last)));
  }
  new MutationObserver(muts => {
    for (const m of muts) {
      if (ours(m.target) || (m.target.closest && m.target.closest('.zs-card'))) continue;
      if ([...m.addedNodes, ...m.removedNodes].every(ours)) continue;
      soon(); return;
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('visibilitychange', soon);
  setInterval(soon, 5000);

  window.addEventListener('message', ev => {
    if (ev.source !== window || !ev.data || ev.data.zs !== 'added') return;
    const pop = document.querySelector(`.zs-pop[data-wait="${CSS.escape(String(ev.data.goodsId || ''))}"]`); if (!pop) return;
    delete pop.dataset.wait;
    const msg = pop.querySelector('.zs-msg'), save = pop.querySelector('.zs-save');
    if (ev.data.ok) { msg.className = 'zs-msg ok'; msg.textContent = '✓ Google Sheet mein save ho gaya'; setTimeout(() => { pop.remove(); soon(); }, 1300); }
    else { msg.className = 'zs-msg bad'; msg.textContent = '✗ ' + (ev.data.error || 'Save nahi hua'); save.disabled = false; }
  });
  window.addEventListener('message', ev => {
    if (ev.source !== window || !ev.data) return;
    if (ev.data.zs === 'clear') {
      D = null; V++;
      document.querySelectorAll('.zs-card, .zs-pop, #zs-style').forEach(c => c.remove());
      return;
    }
    if (ev.data.zs !== 'data') return;
    const next = ev.data.data && typeof ev.data.data === 'object' ? ev.data.data : null;
    if (!next) document.querySelectorAll('.zs-card, .zs-pop').forEach(c => c.remove());
    D = next; V++;
    soon();
  });
  const ask = () => window.postMessage({ zs: 'req' }, location.origin);
  setTimeout(ask, 600);
  setInterval(() => { if (!document.hidden) ask(); }, 20000);
})();
