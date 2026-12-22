/* Zhunter Arise — Sourcing: bridge between the Temu Seller Center page script (sourcing_page.js, MAIN world)
   and the extension background (sourcing_bg.js, port "zh-sourcing"). Only sheet data goes to the page. */
(function () {
  'use strict';
  if (window.__zsBridge) return;
  window.__zsBridge = true;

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
            for (const w of waits.values()) w({ ok: false, error: 'Extension reload hua — yeh page reload karein.' });
            waits.clear();
          });
        }
        const id = ++seq;
        waits.set(id, resolve);
        port.postMessage({ id, a, ...(extra || {}) });
      } catch (e) {
        resolve({ ok: false, error: 'Extension reload hua — yeh page reload karein.' });
      }
    });
  }

  const send = data => window.postMessage({ zs: 'data', data }, location.origin);
  const clear = () => window.postMessage({ zs: 'clear' }, location.origin);
  const ask = () => rpc('get').then(r => { if (r && r.ok) send(r.data); else clear(); });

  window.addEventListener('message', ev => {
    if (ev.source !== window || !ev.data) return;
    if (ev.data.zs === 'req') ask();
    if (ev.data.zs === 'add' && ev.data.data) {
      const gid = String(ev.data.data.goodsId || '');
      rpc('viewAdd', { data: { ...ev.data.data, change: ev.data.data.change === true } }).then(r => {
        window.postMessage({ zs: 'added', goodsId: gid, ok: !!(r && r.ok), error: (r && r.error) || '', tab: (r && r.tab) || '' }, location.origin);
      });
    }
  });

  try {
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area === 'local' && (ch.zsData || ch.zsCfg || ch.zhLicState)) ask();
    });
  } catch (e) { /* extension reloaded */ }
  ask();
})();
