/**
 * Zhunter Arise - Version 11.0.5 Enhancements & Temu Workflow Engine
 * 
 * Features & Fixes:
 * 1. Cleanly hide Temu export buttons from top header and bulk view.
 * 2. Permanent Universal State & Storage Synchronization (BulkState, MasterUIState/Library, IndexedDB).
 *    - Instant writes to chrome.storage.local without losing edits on extension cancel / tab close.
 *    - Dual-Key matching (ID and clean normalized URL) to bridge Bulk Hunt and Master Sheet.
 * 3. Temu Review Studio Instant Actions (In-place Delete & Paste, <10ms response, ZERO card collapse).
 * 4. Card Expansion Preservation: Keeps cards open while editing images/titles.
 * 5. Device Image Upload & Replace across all modals (Review Studio, Edit Modal, Stepper, Lightbox).
 * 6. High-Performance Canvas PNG & Compression Engine (resizes massive clipboard images to prevent lag).
 * 7. Multi-Host Public Image Uploader (Catbox + Tmpfiles) ensuring replaced images export cleanly to Temu.
 * 8. Simple, manual AI site launchers (Flow, ChatGPT, Gemini).
 */

(function () {
  'use strict';

  // Hidden + Tamper-Resistant Owner Signature / Watermark
  const _SIG_B64 = 'QmFzaXQ='; // 'Basit'
  const _SIG_OWNER = (typeof atob === 'function') ? atob(_SIG_B64) : 'Basit';
  const _SIG_PAYLOAD = Object.freeze({
    owner: _SIG_OWNER,
    app: 'Zhunter Arise',
    version: '11.0.5',
    sig: 'ZH-ARISE-BASIT-11.0.5'
  });

  try {
    if (!Object.prototype.hasOwnProperty.call(window, '__ZHUNTER_ARISE_OWNER__')) {
      Object.defineProperty(window, '__ZHUNTER_ARISE_OWNER__', {
        value: _SIG_OWNER,
        writable: false,
        configurable: false,
        enumerable: false
      });
    }
    if (!Object.prototype.hasOwnProperty.call(window, '__ZHUNTER_ARISE_SIGNATURE__')) {
      Object.defineProperty(window, '__ZHUNTER_ARISE_SIGNATURE__', {
        value: _SIG_PAYLOAD,
        writable: false,
        configurable: false,
        enumerable: false
      });
    }
    document.documentElement.dataset.zhWatermark = _SIG_OWNER;
    document.documentElement.dataset.zhSig = _SIG_B64;
  } catch (_) {}

  function enforceSignatureIntegrity() {
    try {
      if (document.documentElement.dataset.zhWatermark !== _SIG_OWNER) {
        document.documentElement.dataset.zhWatermark = _SIG_OWNER;
      }
      if (document.documentElement.dataset.zhSig !== _SIG_B64) {
        document.documentElement.dataset.zhSig = _SIG_B64;
      }
      if (document.body && document.body.dataset.watermark !== _SIG_OWNER) {
        document.body.dataset.watermark = _SIG_OWNER;
      }

      const metaAuthor = document.querySelector('meta[name="author"]');
      if (metaAuthor && metaAuthor.getAttribute('content') !== _SIG_OWNER) {
        metaAuthor.setAttribute('content', _SIG_OWNER);
      }

      // Restore visible signature in header subtitle & status bar if removed/edited
      const brandSub = document.getElementById('zhBrandSub') || document.querySelector('.brand-sub');
      if (brandSub && !brandSub.textContent.includes(_SIG_OWNER)) {
        brandSub.textContent = `By ${_SIG_OWNER} · Product Hunter`;
      }

      const footer = document.querySelector('footer.status-line');
      if (footer) {
        let badge = document.getElementById('zhSignatureBadge');
        if (!badge) {
          badge = document.createElement('span');
          badge.id = 'zhSignatureBadge';
          footer.appendChild(badge);
        }
        const expectedBadge = `Owner · ${_SIG_OWNER}`;
        if (badge.textContent !== expectedBadge) {
          badge.textContent = expectedBadge;
        }
        if (badge.title !== `Zhunter Arise · Owner: ${_SIG_OWNER}`) {
          badge.title = `Zhunter Arise · Owner: ${_SIG_OWNER}`;
        }
      }

      // Restore hidden DOM watermark if removed/edited
      if (document.body) {
        let wm = document.getElementById('zhWatermark');
        if (!wm) {
          wm = document.createElement('span');
          wm.id = 'zhWatermark';
          wm.setAttribute('aria-hidden', 'true');
          wm.style.cssText = 'position:fixed;bottom:3px;right:8px;font-size:9px;letter-spacing:0.6px;opacity:0.06;pointer-events:none;user-select:none;z-index:0;';
          document.body.appendChild(wm);
        }
        if (wm.dataset.owner !== _SIG_OWNER) wm.dataset.owner = _SIG_OWNER;
        if (wm.textContent !== _SIG_OWNER) wm.textContent = _SIG_OWNER;
      }
    } catch (_) {}
  }

  try {
    console.info(`%c⚡ Zhunter Arise v11.0.5 — Signed by ${_SIG_OWNER}`, 'color:#06b6d4;font-weight:bold;');
  } catch (_) {}

  // ══════════════════════════════════════════════════════════════
  // 1. HELPERS: URL NORMALIZATION & CANVAS COMPRESSION
  // ══════════════════════════════════════════════════════════════

  /**
   * The side panel's main state lives in a top-level `const State` inside sidepanel.js.
   * A top-level const is NOT a property of window, so `window.State` is always undefined.
   * Resolve it through the shared global lexical scope instead.
   */
  function appState() {
    try {
      // eslint-disable-next-line no-undef
      if (typeof State !== 'undefined' && State) return State;
    } catch (e) { /* ignore */ }
    return window.State || null;
  }

  // Query params that identify the product itself (kept when normalizing URLs).
  // Everything else (utm_*, ref, spm, qid, ...) is treated as tracking noise.
  const ID_PARAMS = new Set([
    'goods_id', 'id', 'itemid', 'item_id', 'productid', 'product_id', 'pid',
    'sku', 'skuid', 'sku_id', 'offerid', 'offer_id', 'asin', 'variant', 'variantid', 'itm'
  ]);

  /**
   * Normalize product URLs to match products between Bulk Hunt and Master Sheet.
   * Strips tracking params and trailing slashes but KEEPS identifying params, e.g.
   * temu.com/goods.html?goods_id=111 and ?goods_id=222 stay two different products.
   */
  function normalizeUrl(u) {
    if (!u || typeof u !== 'string') return '';
    try {
      const urlObj = new URL(u.trim());
      const host = urlObj.hostname.toLowerCase().replace(/^www\./, '');
      const path = urlObj.pathname.toLowerCase().replace(/\/+$/, '');

      // Amazon: the ASIN is the product identity, the rest of the path is SEO noise.
      if (/(^|\.)amazon\./.test(host)) {
        const m = path.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([a-z0-9]{10})/i);
        if (m) return `${host}/dp/${m[1]}`;
      }

      const keep = [];
      urlObj.searchParams.forEach((val, key) => {
        if (ID_PARAMS.has(key.toLowerCase()) && val) keep.push(`${key.toLowerCase()}=${val}`);
      });
      keep.sort();
      return host + path + (keep.length ? '?' + keep.join('&') : '');
    } catch (e) {
      return u.trim().toLowerCase().split('#')[0].replace(/\/+$/, '');
    }
  }

  /**
   * Find the row for a product. Exact id ALWAYS wins. The URL is only a fallback,
   * and only when exactly one row has that URL — otherwise we would edit the wrong product.
   */
  function findProductRow(list, productId, cleanUrl) {
    if (!Array.isArray(list)) return null;
    if (productId) {
      const byId = list.find(x => x && x.id === productId);
      if (byId) return byId;
    }
    if (!cleanUrl) return null;
    const byUrl = list.filter(x => x && x.url && normalizeUrl(x.url) === cleanUrl);
    return byUrl.length === 1 ? byUrl[0] : null;
  }

  /**
   * Apply edits to a row. An empty images array is ignored so a missing/unloaded
   * image list can never wipe a product's images.
   */
  function applyProductUpdates(target, updates) {
    if (!target) return;
    if (Array.isArray(updates.images) && updates.images.length) target.images = [...updates.images];
    if (updates.title !== undefined) target.title = updates.title;
    if (updates.price !== undefined) target.price = updates.price;
    if (updates.category !== undefined) target.category = updates.category;
  }

  /**
   * Compress and downscale an image Data URL to max dimensions and JPEG quality.
   * Prevents 10MB-20MB clipboard bitmaps from freezing the extension UI and storage.
   */
  function compressImage(dataUrl, maxDim = 1200, quality = 0.85) {
    return new Promise((resolve) => {
      if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
        resolve(dataUrl);
        return;
      }
      const img = new Image();
      img.onload = () => {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;

        // If already small enough, skip re-encoding
        if (width <= maxDim && height <= maxDim && dataUrl.length < 350000) {
          resolve(dataUrl);
          return;
        }

        if (width > height) {
          if (width > maxDim) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          }
        } else {
          if (height > maxDim) {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        // Fill white background so transparent PNG/WebP images don't turn black in JPEG
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        try {
          const compressed = canvas.toDataURL('image/jpeg', quality);
          resolve(compressed);
        } catch (e) {
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  /**
   * Copy any text string to system clipboard with dual fallback.
   */
  async function copyTextToClipboard(text) {
    if (!text || typeof text !== 'string') return false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {
      console.warn('[ZHunter] navigator.clipboard.writeText failed:', e);
    }

    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const res = document.execCommand('copy');
      ta.remove();
      return res;
    } catch (e) {
      console.error('[ZHunter] execCommand copy failed:', e);
      return false;
    }
  }

  /**
   * Convert any image URL / blob / dataURL to image/png Blob using Canvas
   * and write it directly to the system clipboard.
   */
  async function copyImageToClipboard(src) {
    if (!src) return false;
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';

      await new Promise((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => {
          fetch(src)
            .then(res => res.blob())
            .then(blob => {
              const url = URL.createObjectURL(blob);
              img.onload = () => {
                URL.revokeObjectURL(url);
                resolve();
              };
              img.onerror = reject;
              img.src = url;
            })
            .catch(reject);
        };
        img.src = src;
      });

      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width || 800;
      canvas.height = img.naturalHeight || img.height || 800;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);

      const pngBlob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!pngBlob) throw new Error('Canvas blob generation failed');

      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': pngBlob })
      ]);
      return true;
    } catch (err) {
      console.warn('[ZHunter] Direct canvas clipboard copy failed:', err);
      return await copyTextToClipboard(src);
    }
  }

  /**
   * Robust Multi-Stage Clipboard Reader:
   * 1. Direct navigator.clipboard.read() for binary image blobs (PNG, JPEG, WEBP).
   * 2. Direct navigator.clipboard.readText() for image URLs (http/https) or data URLs.
   * 3. Synthetic paste event via hidden contenteditable element (bypasses async clipboard restrictions).
   */
  async function readImageFromClipboard() {
    // ── STAGE 1: Direct navigator.clipboard.read() ──
    try {
      if (navigator.clipboard && typeof navigator.clipboard.read === 'function') {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          const type = item.types.find(t => t.startsWith('image/'));
          if (type) {
            const blob = await item.getType(type);
            const dataUrl = await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result);
              reader.onerror = reject;
              reader.readAsDataURL(blob);
            });
            if (dataUrl) return dataUrl;
          }
        }
      }
    } catch (err) {
      console.warn('[ZHunter] navigator.clipboard.read() failed:', err);
    }

    // ── STAGE 2: Direct navigator.clipboard.readText() ──
    try {
      if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
        const text = (await navigator.clipboard.readText() || '').trim();
        if (text) {
          // If it's already a Base64 data URL
          if (/^data:image\/[a-z0-9.+_-]+;base64,/i.test(text)) {
            return text;
          }
          // If it's an HTTP/HTTPS image URL
          if (/^https?:\/\/.+/i.test(text)) {
            try {
              const headResp = await fetch(text, { method: 'GET', mode: 'cors' });
              const blob = await headResp.blob();
              if (blob && blob.type.startsWith('image/')) {
                return await new Promise((res, rej) => {
                  const r = new FileReader();
                  r.onload = () => res(r.result);
                  r.onerror = rej;
                  r.readAsDataURL(blob);
                });
              }
            } catch (e) {
              if (/\.(png|jpe?g|webp|gif|bmp|svg)(\?.*)?$/i.test(text) || text.includes('media-amazon.com') || text.includes('alicdn.com') || text.includes('walmartimages.com')) {
                return text;
              }
            }
            return text;
          }
        }
      }
    } catch (err) {
      console.warn('[ZHunter] navigator.clipboard.readText() failed:', err);
    }

    // ── STAGE 3: Synthetic paste via hidden contenteditable ──
    try {
      const pasteData = await new Promise((resolve) => {
        const el = document.createElement('div');
        el.contentEditable = 'true';
        el.style.position = 'fixed';
        el.style.left = '-9999px';
        el.style.top = '0';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.focus();

        let handled = false;
        const onPaste = async (e) => {
          if (handled) return;
          handled = true;
          document.removeEventListener('paste', onPaste);
          el.remove();

          if (e.clipboardData && e.clipboardData.items) {
            for (const item of e.clipboardData.items) {
              if (item.type.startsWith('image/')) {
                const file = item.getAsFile();
                if (file) {
                  const reader = new FileReader();
                  reader.onload = () => resolve(reader.result);
                  reader.onerror = () => resolve(null);
                  reader.readAsDataURL(file);
                  return;
                }
              }
            }
            const txt = (e.clipboardData.getData('text/plain') || '').trim();
            if (txt && (/^data:image\//i.test(txt) || /^https?:\/\//i.test(txt))) {
              resolve(txt);
              return;
            }
          }
          resolve(null);
        };

        document.addEventListener('paste', onPaste, { once: true });
        const success = document.execCommand('paste');
        if (!success) {
          setTimeout(() => {
            if (!handled) {
              handled = true;
              document.removeEventListener('paste', onPaste);
              el.remove();
              resolve(null);
            }
          }, 300);
        }
      });

      if (pasteData) return pasteData;
    } catch (err) {
      console.warn('[ZHunter] Synthetic execCommand paste failed:', err);
    }

    return null;
  }

  /**
   * Fast file-to-compressed-JPEG converter using ObjectURL (avoids huge base64 intermediate).
   */
  function compressFile(file, maxDim = 1200, quality = 0.85) {
    return new Promise((resolve) => {
      if (!file) { resolve(null); return; }
      const objUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          let width = img.naturalWidth || img.width;
          let height = img.naturalHeight || img.height;
          if (width > height) {
            if (width > maxDim) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            }
          } else {
            if (height > maxDim) {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch (e) {
          const r = new FileReader();
          r.onload = () => resolve(r.result);
          r.onerror = () => resolve(null);
          r.readAsDataURL(file);
        } finally {
          URL.revokeObjectURL(objUrl);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = () => resolve(null);
        r.readAsDataURL(file);
      };
      img.src = objUrl;
    });
  }

  /**
   * Open native file picker to select image(s) from local device (fast pre-compressed).
   */
  function pickImagesFromDevice(multiple = false) {
    return new Promise(resolve => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/png,image/jpeg,image/webp,image/gif,image/*';
      input.multiple = multiple;
      input.style.display = 'none';

      input.onchange = async () => {
        const files = Array.from(input.files || []);
        if (!files.length) {
          resolve([]);
          return;
        }

        const dataUrls = [];
        for (const file of files) {
          try {
            const compressed = await compressFile(file, 1200, 0.85);
            if (compressed) dataUrls.push(compressed);
          } catch (e) {
            console.error('[ZHunter] File read error:', e);
          }
        }
        resolve(dataUrls);
      };

      input.oncancel = () => resolve([]);
      document.body.appendChild(input);
      input.click();
      setTimeout(() => input.remove(), 60000);
    });
  }

  /**
   * Show toast safely.
   */
  function showToast(msg, type = 'ok') {
    if (typeof window.toast === 'function') {
      window.toast(msg, type);
    } else {
      console.log(`[ZHunter ${type}]: ${msg}`);
    }
  }

  // ══════════════════════════════════════════════════════════════
  // 2. PERMANENT PRODUCT SYNCHRONIZATION ENGINE (LIBRARY + BULK)
  // ══════════════════════════════════════════════════════════════

  /**
   * Helper to find a product across any available in-memory store by ID or URL.
   */
  function getProductById(productId) {
    if (productId === undefined || productId === null || productId === '') return null;
    const pid = String(productId);
    let prod = window.BulkState?.results?.find(x => String(x.id) === pid);
    if (!prod) prod = window.MasterUIState?.allRows?.find(x => String(x.id) === pid);
    if (!prod) prod = window.MasterUIState?.filteredRows?.find(x => String(x.id) === pid);
    if (!prod && Array.isArray(window.TemuSheetRows)) prod = window.TemuSheetRows.find(x => String(x.id) === pid);
    return prod || null;
  }

  function resolveItemIndex(card, imgItem, btn) {
    const raw = btn?.dataset?.iidx ?? imgItem?.dataset?.iidx;
    if (raw !== undefined && raw !== '') {
      const parsed = parseInt(raw, 10);
      if (Number.isInteger(parsed) && parsed >= 0) return parsed;
    }
    if (card && imgItem) {
      const items = Array.from(card.querySelectorAll('.temu-rv-img-item')).filter(it => it.dataset.deleting !== '1');
      const idx = items.indexOf(imgItem);
      if (idx >= 0) return idx;
    }
    return -1;
  }

  async function resolveReviewProduct(card) {
    if (card && card._zhProduct && Array.isArray(card._zhProduct.images)) {
      return { product: card._zhProduct, productId: card._zhProduct.id || card.dataset?.id || '' };
    }
    const productId = card?.dataset?.id || '';
    let product = getProductById(productId);
    const cardTitle = (card?.querySelector('.temu-rv-title-inp')?.value || card?.querySelector('.temu-rv-title-snippet')?.textContent || '').trim();
    const domImgs = Array.from(card?.querySelectorAll('.temu-rv-img-thumb') || []).map(el => el.getAttribute('src') || el.src).filter(Boolean);

    if (!product && typeof window.getMasterRows === 'function') {
      try {
        const rows = await window.getMasterRows();
        if (Array.isArray(rows)) {
          if (productId) product = rows.find(x => String(x.id) === String(productId));
          if (!product && cardTitle) product = rows.find(x => (x.title || '').trim() === cardTitle);
          if (!product && domImgs[0]) product = rows.find(x => Array.isArray(x.images) && x.images[0] === domImgs[0]);
        }
      } catch (_) {}
    }

    if (!product && domImgs.length) {
      product = {
        id: productId || ('rv_' + Date.now().toString(36)),
        title: cardTitle,
        images: domImgs,
        url: card?.dataset?.url || ''
      };
    } else if (product) {
      if ((!Array.isArray(product.images) || !product.images.length) && domImgs.length) {
        product.images = domImgs;
      } else if (domImgs.length && Array.isArray(product.images) && domImgs.length === product.images.length) {
        // Keep in-memory images synced with any DOM replacements
        domImgs.forEach((src, i) => {
          if (src && src !== product.images[i] && (src.startsWith('data:image/') || /^https?:\/\//i.test(src))) {
            product.images[i] = src;
          }
        });
      }
    }

    if (card && product) card._zhProduct = product;
    return { product, productId: product?.id || productId };
  }

  let _syncWriteQueue = Promise.resolve();

  function enqueueMasterWrite(task) {
    const next = _syncWriteQueue.then(task, task);
    _syncWriteQueue = next.catch(() => {});
    return next;
  }

  /**
   * Universal Synchronizer:
   * Permanently and IMMEDIATELY updates a product across ALL states:
   * 1. window.BulkState.results (Bulk Hunt session)
   * 2. window.MasterUIState.allRows (Library in-memory)
   * 3. chrome.storage.local (MASTER_KEY - Library persistent storage on disk!)
   * 4. IndexedDB (ZHunterMedia -> images)
   * 5. Live re-renders the Library tab if visible.
   */
  async function syncProductEverywhere(productId, updates = {}) {
    if (!productId && !updates.url) return false;

    // 1. Resolve product reference and its URL
    const product = getProductById(productId);
    const targetUrl = updates.url || product?.url || '';
    const cleanTargetUrl = normalizeUrl(targetUrl);

    // 2. Immediately update in-memory BulkState.results
    try {
      if (window.BulkState?.results && Array.isArray(window.BulkState.results)) {
        const bItem = findProductRow(window.BulkState.results, productId, cleanTargetUrl);
        applyProductUpdates(bItem, updates);
      }
    } catch (e) {
      console.warn('[ZHunter] BulkState sync warning:', e);
    }

    // 3. Immediately update in-memory MasterUIState.allRows
    try {
      if (window.MasterUIState?.allRows && Array.isArray(window.MasterUIState.allRows)) {
        const mItem = findProductRow(window.MasterUIState.allRows, productId, cleanTargetUrl);
        applyProductUpdates(mItem, updates);
      }
    } catch (e) {
      console.warn('[ZHunter] MasterUIState sync warning:', e);
    }

    // 4. Update window.TemuSheetRows
    try {
      if (window.TemuSheetRows && Array.isArray(window.TemuSheetRows)) {
        const tItem = findProductRow(window.TemuSheetRows, productId, cleanTargetUrl);
        applyProductUpdates(tItem, updates);
      }
    } catch (e) {
      console.warn('[ZHunter] TemuSheetRows sync warning:', e);
    }

    // 5. CRITICAL: Persist IMMEDIATELY to chrome.storage.local (MASTER_KEY for Library!)
    // Serialized via enqueueMasterWrite so concurrent edits never overwrite each other.
    try {
      if (typeof window.getMasterRows === 'function' && typeof window.setMasterRows === 'function') {
        await enqueueMasterWrite(async () => {
          const masterRows = await window.getMasterRows();
          if (Array.isArray(masterRows)) {
            const matched = findProductRow(masterRows, productId, cleanTargetUrl);
            const urlAlreadyInLibrary = !!cleanTargetUrl &&
              masterRows.some(x => x && x.url && normalizeUrl(x.url) === cleanTargetUrl);
            let changed = false;

            if (matched) {
              // Update existing product in Library (exact id first, unique URL as fallback)
              applyProductUpdates(matched, updates);
              changed = true;
            } else if (product && (product.title || updates.title || (Array.isArray(updates.images) && updates.images.length)) && !urlAlreadyInLibrary) {
              changed = true;
              // If product was in Bulk Hunt but not yet in Library, add it to Library now!
              const newRow = {
                id: (productId && productId.startsWith('m_')) ? productId : ('m_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8)),
                title: updates.title !== undefined ? updates.title : (product.title || ''),
                url: targetUrl || product.url || '',
                platform: product.platform || 'other',
                price: updates.price !== undefined ? updates.price : (product.price || ''),
                images: (Array.isArray(updates.images) && updates.images.length) ? [...updates.images] : (Array.isArray(product.images) ? [...product.images] : []),
                date: new Date().toISOString()
              };
              masterRows.unshift(newRow);
            }

            // Nothing to change → don't rewrite the Library. Rewriting it here could
            // overwrite products the main app saved a moment ago.
            if (!changed) return;

            // Write directly to disk (chrome.storage.local)
            await window.setMasterRows(masterRows);

            // Keep MasterUIState.allRows in sync
            if (window.MasterUIState) {
              window.MasterUIState.allRows = masterRows;
            }

            // Live update Library UI if rendered
            if (typeof window.filterAndRenderMasterRows === 'function') {
              window.filterAndRenderMasterRows();
            }
          }
        });
      }
    } catch (err) {
      console.warn('[ZHunter] Direct Master storage save error:', err);
    }

    // 6. Update IndexedDB (ZHunterMedia -> images)
    if (Array.isArray(updates.images) && updates.images.length) {
      try {
        const req = indexedDB.open('ZHunterMedia', 1);
        req.onsuccess = (ev) => {
          const db = ev.target.result;
          if (db.objectStoreNames.contains('images')) {
            const tx = db.transaction('images', 'readwrite');
            const store = tx.objectStore('images');
            store.put({ id: productId, images: updates.images });
            if (cleanTargetUrl) {
              store.put({ id: cleanTargetUrl, images: updates.images });
            }
          }
        };
      } catch (e) {
        console.warn('[ZHunter] IndexedDB sync warning:', e);
      }
    }

    return true;
  }

  /**
   * Helper mapped directly to syncProductEverywhere.
   */
  async function persistProductImageUpdate(productId, imgIndex, newUrlOrDataUrl) {
    const prod = getProductById(productId);
    if (prod && Array.isArray(prod.images)) {
      prod.images[imgIndex] = newUrlOrDataUrl;
      return await syncProductEverywhere(productId, { images: prod.images, url: prod.url });
    }
    return false;
  }

  // ══════════════════════════════════════════════════════════════
  // 3. TEMU REVIEW STUDIO ENGINE: INSTANT ACTIONS & ZERO COLLAPSE
  // ══════════════════════════════════════════════════════════════

  const TemuOpenCards = new Set();
  let _titleInputCommitTimer = null;

  function attachRetryUploadBtn(imgItem, dataUrl, product, productId, card, thumbImg) {
    const actions = imgItem?.querySelector('.temu-rv-img-actions');
    if (!actions || actions.querySelector('.temu-retry-upload-btn')) return;
    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'temu-rv-img-btn temu-retry-upload-btn';
    retryBtn.dataset.action = 'retry_upload';
    retryBtn.title = 'Retry public host upload';
    retryBtn.textContent = '↻';
    retryBtn.onclick = async (ev) => {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      retryBtn.disabled = true;
      retryBtn.textContent = '⏳';
      const ok = await runBackgroundPublicUpload(dataUrl, { product, productId, card, imgItem, thumbImg });
      if (ok) retryBtn.remove();
      else {
        retryBtn.disabled = false;
        retryBtn.textContent = '↻';
      }
    };
    actions.appendChild(retryBtn);
  }

  async function runBackgroundPublicUpload(dataUrl, { product, productId, card, imgItem, thumbImg }) {
    if (typeof window.uploadImageToPublicHost !== 'function') return false;
    try {
      const publicUrl = await window.uploadImageToPublicHost(dataUrl);
      if (publicUrl && typeof publicUrl === 'string' && /^https?:\/\//i.test(publicUrl)) {
        const latestIdx = product.images.indexOf(dataUrl);
        if (latestIdx === -1) return true;
        product.images[latestIdx] = publicUrl;
        await syncProductEverywhere(productId, { images: product.images, url: product.url });
        if (thumbImg && thumbImg.isConnected) thumbImg.src = publicUrl;
        if (latestIdx === 0) {
          const cardThumb = card?.querySelector('.temu-rv-thumb');
          if (cardThumb) cardThumb.src = publicUrl;
        }
        imgItem?.querySelector('.temu-retry-upload-btn')?.remove();
        showToast('Public image URL ready! 🌐', 'ok');
        return true;
      }
      throw new Error('Invalid public URL returned');
    } catch (err) {
      console.warn('[ZHunter] Background upload warning:', err);
      attachRetryUploadBtn(imgItem, dataUrl, product, productId, card, thumbImg);
      showToast('Public upload failed — saved locally. Click ↻ to retry.', 'warn');
      return false;
    }
  }

  function initTemuReviewEnhancements() {
    const reviewList = document.getElementById('temuReviewList');
    if (!reviewList) return;

    // ── 1. Track card open/closed state on header click & product delete ──
    reviewList.addEventListener('click', (e) => {
      // If user clicks delete-product button, snapshot all other open cards before sidepanel re-renders
      const delProdBtn = e.target.closest('.temu-rv-del-btn');
      if (delProdBtn) {
        const delCard = delProdBtn.closest('.temu-rv-card');
        document.querySelectorAll('#temuReviewList .temu-rv-card').forEach(c => {
          if (c === delCard) {
            if (c.dataset.id) TemuOpenCards.delete(c.dataset.id);
            return;
          }
          const exp = c.querySelector('.temu-rv-expanded');
          if (exp && !exp.classList.contains('hidden') && c.dataset.id) {
            TemuOpenCards.add(c.dataset.id);
          }
        });
        return;
      }

      const row = e.target.closest('.temu-rv-collapsed-row');
      if (!row) return;

      // Skip if clicking inputs, buttons, checkboxes, or delete buttons inside header
      if (
        e.target.closest('.temu-rv-chk-wrap') ||
        e.target.closest('.temu-rv-edit-wrap') ||
        e.target.closest('.temu-rv-del-btn') ||
        e.target.closest('input') ||
        e.target.closest('button')
      ) {
        return;
      }

      const card = row.closest('.temu-rv-card');
      const productId = card?.dataset.id;
      if (!productId) return;

      setTimeout(() => {
        const expanded = card.querySelector('.temu-rv-expanded');
        if (expanded && !expanded.classList.contains('hidden')) {
          TemuOpenCards.add(productId);
        } else {
          TemuOpenCards.delete(productId);
        }
      }, 10);
    }, true);

    // ── 2. Helper to restore open state for all open cards ───────
    function restoreOpenCards() {
      document.querySelectorAll('#temuReviewList .temu-rv-card').forEach(card => {
        const pId = card.dataset.id;
        if (pId && TemuOpenCards.has(pId)) {
          card.classList.add('open');
          const exp = card.querySelector('.temu-rv-expanded');
          if (exp) exp.classList.remove('hidden');
          const caret = card.querySelector('.temu-rv-chev, .temu-rv-caret');
          if (caret) caret.style.transform = 'rotate(180deg)';
        }
      });
    }

    // ── 3. Intercept window.temuRenderReview + observe #temuReviewList mutations ──
    let _enhancingReview = false;
    function syncReviewCards() {
      if (_enhancingReview) return;
      _enhancingReview = true;
      try {
        restoreOpenCards();
        enhanceAllReviewCards();
      } finally {
        _enhancingReview = false;
      }
    }

    const reviewObserver = new MutationObserver((mutations) => {
      if (_enhancingReview) return;
      const hasCardChange = mutations.some(m => m.type === 'childList' && (m.addedNodes.length || m.removedNodes.length));
      if (hasCardChange) syncReviewCards();
    });
    reviewObserver.observe(reviewList, { childList: true });

    if (typeof window.temuRenderReview === 'function') {
      const origRenderReview = window.temuRenderReview;
      window.temuRenderReview = async function (...args) {
        document.querySelectorAll('#temuReviewList .temu-rv-card').forEach(card => {
          const exp = card.querySelector('.temu-rv-expanded');
          if (exp && !exp.classList.contains('hidden') && card.dataset.id) {
            TemuOpenCards.add(card.dataset.id);
          }
        });

        const res = await origRenderReview.apply(this, args);
        syncReviewCards();
        return res;
      };
    }

    // ── 4. Inject Buttons: Device Replace + Copy Title (Expanded & Collapsed) ───
    function enhanceAllReviewCards() {
      // A) Inject Device Replace button on all thumbnails
      document.querySelectorAll('#temuReviewList .temu-rv-img-item').forEach(item => {
        const actions = item.querySelector('.temu-rv-img-actions');
        if (!actions || actions.querySelector('.temu-device-replace-btn')) return;

        const delBtn = actions.querySelector('button[data-action="del"], .btn-danger');
        const iidx = delBtn?.dataset?.iidx || item.dataset?.iidx || '0';

        const devBtn = document.createElement('button');
        devBtn.type = 'button';
        devBtn.className = 'temu-rv-img-btn temu-device-replace-btn';
        devBtn.dataset.action = 'device_replace';
        devBtn.dataset.iidx = iidx;
        devBtn.title = 'Replace with image from PC';
        devBtn.innerHTML = '📁';
        devBtn.style.color = 'var(--accent, #6366f1)';

        const pasteBtn = actions.querySelector('button[data-action="paste_img"]');
        if (pasteBtn && pasteBtn.parentNode) {
          pasteBtn.parentNode.insertBefore(devBtn, pasteBtn.nextSibling);
        } else {
          actions.appendChild(devBtn);
        }
      });

      // B) Inject "📋 Copy Title" button inside expanded title wrap
      document.querySelectorAll('#temuReviewList .temu-rv-title-wrap').forEach(wrap => {
        if (wrap.querySelector('.temu-rv-copy-title-btn')) return;

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'btn btn-xs temu-rv-copy-title-btn';
        copyBtn.dataset.action = 'copy_title';
        copyBtn.title = 'Copy full title to clipboard';
        copyBtn.innerHTML = '📋 Copy';

        wrap.appendChild(copyBtn);
      });

      // C) Inject sleek inline copy button in collapsed header next to title snippet
      document.querySelectorAll('#temuReviewList .temu-rv-collapsed-row').forEach(row => {
        if (row.querySelector('.temu-rv-quick-copy-title')) return;

        const snippet = row.querySelector('.temu-rv-title-snippet');
        if (!snippet) return;

        snippet.title = 'Double click to copy title';

        const quickCopy = document.createElement('button');
        quickCopy.type = 'button';
        quickCopy.className = 'temu-rv-quick-copy-title';
        quickCopy.dataset.action = 'quick_copy_title';
        quickCopy.title = 'Copy title to clipboard';
        quickCopy.innerHTML = '📋';
        quickCopy.style.background = 'none';
        quickCopy.style.border = 'none';
        quickCopy.style.cursor = 'pointer';
        quickCopy.style.fontSize = '12px';
        quickCopy.style.padding = '0 4px';
        quickCopy.style.opacity = '0.75';
        quickCopy.style.flexShrink = '0';
        quickCopy.style.transition = 'opacity 0.2s';
        quickCopy.onmouseover = () => quickCopy.style.opacity = '1';
        quickCopy.onmouseout = () => quickCopy.style.opacity = '0.75';

        snippet.parentNode.insertBefore(quickCopy, snippet.nextSibling);
      });

      // D) Inject "+ Paste New Image" & "+ Add from PC" bar in each product's image section
      document.querySelectorAll('#temuReviewList .temu-rv-card').forEach(card => {
        const gallery = card.querySelector('.temu-rv-gallery');
        if (!gallery || card.querySelector('.temu-rv-add-img-bar')) return;
        const bar = document.createElement('div');
        bar.className = 'temu-rv-add-img-bar';

        const pasteNewBtn = document.createElement('button');
        pasteNewBtn.type = 'button';
        pasteNewBtn.className = 'btn btn-xs temu-rv-add-paste-btn';
        pasteNewBtn.dataset.action = 'add_paste_img';
        pasteNewBtn.title = 'Paste new image from clipboard or URL';
        pasteNewBtn.textContent = '📋 Paste New Image';

        const devNewBtn = document.createElement('button');
        devNewBtn.type = 'button';
        devNewBtn.className = 'btn btn-xs temu-rv-add-device-btn';
        devNewBtn.dataset.action = 'add_device_img';
        devNewBtn.title = 'Add new image(s) from PC';
        devNewBtn.textContent = '📁 Add from PC';

        bar.append(pasteNewBtn, devNewBtn);
        gallery.parentNode.insertBefore(bar, gallery);
        recoverMissingReviewTitle(card);
      });
    }

    const _titleRecoverTried = new Set();
    function cleanFetchedTitle(raw) {
      return String(raw || '')
        .replace(/\s+/g, ' ')
        .replace(/^Amazon\.com\s*:\s*/i, '')
        .replace(/\s*[:|\-–]\s*Amazon\.[a-z.]+\s*$/i, '')
        .replace(/\s*-\s*Walmart\.com\s*$/i, '')
        .trim();
    }

    async function recoverMissingReviewTitle(card) {
      try {
        const titleInp = card?.querySelector('.temu-rv-title-inp');
        if (!titleInp || titleInp.value.trim()) return;
        const { product, productId } = await resolveReviewProduct(card);
        const targetUrl = (product?.url || card?.dataset?.url || '').trim();
        if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) return;
        const dedupKey = productId || targetUrl;
        if (_titleRecoverTried.has(dedupKey)) return;
        _titleRecoverTried.add(dedupKey);

        let foundTitle = '';
        // 1) Try open matching Chrome tab first
        try {
          if (chrome?.tabs?.query) {
            const normTarget = normalizeUrl(targetUrl);
            const tabs = await new Promise(r => chrome.tabs.query({}, r));
            const match = (tabs || []).find(t => t.url && normalizeUrl(t.url) === normTarget);
            if (match) {
              if (chrome.scripting?.executeScript) {
                try {
                  const res = await chrome.scripting.executeScript({
                    target: { tabId: match.id },
                    func: () => {
                      const el = document.querySelector('#productTitle, #title, h1[data-automation-id="product-title"], h1');
                      return (el && el.textContent) || document.querySelector('meta[property="og:title"]')?.content || document.title || '';
                    }
                  });
                  foundTitle = cleanFetchedTitle(res?.[0]?.result || '');
                } catch (_) {}
              }
              if (!foundTitle && match.title) foundTitle = cleanFetchedTitle(match.title);
            }
          }
        } catch (_) {}

        // 2) Fallback: direct fetch HTML and extract #productTitle / og:title / <title>
        if (!foundTitle) {
          const ctrl = new AbortController();
          const tid = setTimeout(() => ctrl.abort(), 7000);
          const resp = await fetch(targetUrl, { signal: ctrl.signal, credentials: 'include' }).catch(() => null);
          clearTimeout(tid);
          if (resp && resp.ok) {
            const html = await resp.text();
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const raw = doc.querySelector('#productTitle, #title, h1')?.textContent
              || doc.querySelector('meta[name="title"]')?.getAttribute('content')
              || doc.querySelector('meta[property="og:title"]')?.getAttribute('content')
              || doc.querySelector('title')?.textContent
              || '';
            foundTitle = cleanFetchedTitle(raw);
          }
        }

        if (foundTitle && !titleInp.value.trim()) {
          titleInp.value = foundTitle.slice(0, 180);
          titleInp.dispatchEvent(new Event('input', { bubbles: true }));
          const snippet = card.querySelector('.temu-rv-title-snippet');
          if (snippet) snippet.textContent = titleInp.value;
          if (product) product.title = titleInp.value;
          await syncProductEverywhere(productId, { title: titleInp.value, url: targetUrl });
        }
      } catch (_) {}
    }

    function buildReviewGalleryItem(dataUrl, idx) {
      const item = document.createElement('div');
      item.className = 'temu-rv-img-item';
      item.dataset.iidx = String(idx);

      const thumb = document.createElement('img');
      thumb.className = 'temu-rv-img-thumb' + (idx === 0 ? ' main-img' : '');
      thumb.src = dataUrl;
      thumb.alt = `img ${idx + 1}`;
      thumb.loading = 'lazy';

      const actions = document.createElement('div');
      actions.className = 'temu-rv-img-actions';

      if (idx === 0) {
        const mainLbl = document.createElement('span');
        mainLbl.className = 'temu-rv-img-main-lbl';
        mainLbl.textContent = 'Main';
        actions.appendChild(mainLbl);
      } else {
        const mainBtn = document.createElement('button');
        mainBtn.type = 'button';
        mainBtn.className = 'temu-rv-img-btn';
        mainBtn.dataset.action = 'main';
        mainBtn.dataset.iidx = String(idx);
        mainBtn.title = 'Set as main image';
        mainBtn.textContent = 'Main';
        actions.appendChild(mainBtn);
      }

      const pasteBtn = document.createElement('button');
      pasteBtn.type = 'button';
      pasteBtn.className = 'temu-rv-img-btn';
      pasteBtn.dataset.action = 'paste_img';
      pasteBtn.dataset.iidx = String(idx);
      pasteBtn.title = 'Paste image';
      pasteBtn.textContent = '📋';

      const devBtn = document.createElement('button');
      devBtn.type = 'button';
      devBtn.className = 'temu-rv-img-btn temu-device-replace-btn';
      devBtn.dataset.action = 'device_replace';
      devBtn.dataset.iidx = String(idx);
      devBtn.title = 'Replace with image from PC';
      devBtn.textContent = '📁';
      devBtn.style.color = 'var(--accent, #6366f1)';

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'temu-rv-img-btn btn-danger';
      delBtn.dataset.action = 'del';
      delBtn.dataset.iidx = String(idx);
      delBtn.title = 'Delete image';
      delBtn.textContent = '✕';

      actions.append(pasteBtn, devBtn, delBtn);
      item.append(thumb, actions);
      return { item, thumb };
    }

    async function appendImagesToReviewCard(card, rawUrls) {
      const { product, productId } = await resolveReviewProduct(card);
      if (!product) {
        showToast('Product data not found', 'warn');
        return 0;
      }
      if (!Array.isArray(product.images)) product.images = [];
      const gallery = card.querySelector('.temu-rv-gallery');
      let added = 0;

      for (const raw of rawUrls) {
        if (!raw) continue;
        let dataUrl = raw;
        if (typeof raw === 'string' && raw.startsWith('data:image/')) {
          dataUrl = await compressImage(raw, 1200, 0.85);
        }
        const newIdx = product.images.length;
        product.images.push(dataUrl);
        let imgItem = null, thumbImg = null;
        if (gallery) {
          const built = buildReviewGalleryItem(dataUrl, newIdx);
          imgItem = built.item;
          thumbImg = built.thumb;
          gallery.appendChild(imgItem);
        }
        if (newIdx === 0) {
          const cardThumb = card.querySelector('.temu-rv-thumb');
          if (cardThumb) cardThumb.src = dataUrl;
        }
        if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
          runBackgroundPublicUpload(dataUrl, { product, productId, card, imgItem, thumbImg });
        }
        added++;
      }

      if (added > 0) {
        const imgCountSpan = card.querySelector('.temu-rv-imgs-lbl, .temu-rv-imgs-section span');
        if (imgCountSpan) imgCountSpan.textContent = `Images (${product.images.length})`;
        await syncProductEverywhere(productId, { images: product.images, url: product.url });
        if (productId) TemuOpenCards.add(productId);
      }
      return added;
    }

    // ── 5. CAPTURING CLICK HANDLER: In-Place Delete, Paste, Device, Main, Copy Title ──
    reviewList.addEventListener('click', async (e) => {
      // ──────────────────────────────────────────────────────────
      // 0) COPY TITLE (EXPANDED BUTTON & COLLAPSED ICON)
      // ──────────────────────────────────────────────────────────
      const copyTitleBtn = e.target.closest('button[data-action="copy_title"], button[data-action="quick_copy_title"]');
      if (copyTitleBtn && copyTitleBtn.closest('#temuReviewList')) {
        e.preventDefault();
        e.stopPropagation();

        const card = copyTitleBtn.closest('.temu-rv-card');
        const productId = card?.dataset?.id;
        const titleInp = card?.querySelector('.temu-rv-title-inp');
        const snippet = card?.querySelector('.temu-rv-title-snippet');
        const product = getProductById(productId);

        const titleText = (titleInp?.value || product?.title || snippet?.textContent || '').trim();
        if (titleText) {
          const ok = await copyTextToClipboard(titleText);
          if (ok) {
            showToast('Title copied to clipboard! 📋', 'ok');
            const origHtml = copyTitleBtn.innerHTML;
            copyTitleBtn.innerHTML = '✅ Copied!';
            setTimeout(() => { copyTitleBtn.innerHTML = origHtml; }, 1500);
          } else {
            showToast('Clipboard write failed', 'warn');
          }
        }
        return;
      }

      // ──────────────────────────────────────────────────────────
      // A) DELETE IMAGE (IN-PLACE, ZERO COLLAPSE, <5ms)
      // ──────────────────────────────────────────────────────────
      const delBtn = e.target.closest('button[data-action="del"], .temu-rv-img-item button.btn-danger');
      if (delBtn && delBtn.closest('#temuReviewList')) {
        const imgItem = delBtn.closest('.temu-rv-img-item');
        const card = delBtn.closest('.temu-rv-card');
        const iidx = resolveItemIndex(card, imgItem, delBtn);
        if (!imgItem || iidx < 0) return;

        e.preventDefault();
        e.stopImmediatePropagation();

        const { product, productId } = await resolveReviewProduct(card);

        if (!product || !Array.isArray(product.images)) {
          showToast('Product images data not found', 'warn');
          return;
        }

        if (iidx >= product.images.length) return;

        if (product.images.length <= 1) {
          showToast('Kam az kam ek image zaruri he!', 'warn');
          return;
        }

        // Delete from array in-memory
        product.images.splice(iidx, 1);

        // Mark deleting and re-index remaining items synchronously so rapid clicks never desync
        imgItem.dataset.deleting = '1';
        imgItem.style.transition = 'all 0.12s ease-out';
        imgItem.style.opacity = '0';
        imgItem.style.transform = 'scale(0.8)';
        imgItem.style.pointerEvents = 'none';
        setTimeout(() => imgItem.remove(), 120);

        const gallery = card.querySelector('.temu-rv-gallery');
        if (gallery) {
          const items = Array.from(gallery.querySelectorAll('.temu-rv-img-item')).filter(it => it.dataset.deleting !== '1');
          items.forEach((it, newIdx) => {
            it.dataset.iidx = newIdx;
            const thumb = it.querySelector('.temu-rv-img-thumb');
            if (thumb) {
              thumb.alt = `img ${newIdx + 1}`;
              thumb.classList.toggle('main-img', newIdx === 0);
            }
            it.querySelectorAll('button[data-iidx]').forEach(b => b.dataset.iidx = newIdx);
            it.querySelectorAll('input[data-iidx]').forEach(inp => inp.dataset.iidx = newIdx);

            const actions = it.querySelector('.temu-rv-img-actions');
            if (actions && newIdx === 0) {
              const existingMainLbl = it.querySelector('.temu-rv-img-main-lbl');
              const existingMainBtn = it.querySelector('button[data-action="main"]');
              if (existingMainBtn) existingMainBtn.remove();
              if (!existingMainLbl) {
                const lbl = document.createElement('span');
                lbl.className = 'temu-rv-img-main-lbl';
                lbl.textContent = 'Main';
                actions.prepend(lbl);
              }
              const cardThumb = card.querySelector('.temu-rv-thumb');
              if (cardThumb && product.images[0]) {
                cardThumb.src = product.images[0];
              }
            }
          });
        }

        // Update card header image count badge: "Images (N)"
        const imgCountSpan = card.querySelector('.temu-rv-imgs-lbl, .temu-rv-imgs-section span');
        if (imgCountSpan) {
          imgCountSpan.textContent = `Images (${product.images.length})`;
        }

        // Universal permanent sync (Library + Bulk)
        await syncProductEverywhere(productId, { images: product.images, url: product.url });

        if (productId) TemuOpenCards.add(productId);
        showToast('Image removed ✓', 'ok');
        return;
      }

      // ──────────────────────────────────────────────────────────
      // B) PASTE IMAGE (MULTI-STAGE CLIPBOARD, ZERO COLLAPSE, <50ms)
      // ──────────────────────────────────────────────────────────
      const pasteBtn = e.target.closest('button[data-action="paste_img"]');
      if (pasteBtn && pasteBtn.closest('#temuReviewList')) {
        e.preventDefault();
        e.stopImmediatePropagation();

        const card = pasteBtn.closest('.temu-rv-card');
        const imgItem = pasteBtn.closest('.temu-rv-img-item');
        const iidx = resolveItemIndex(card, imgItem, pasteBtn);
        const { product, productId } = await resolveReviewProduct(card);

        if (!product || !Array.isArray(product.images) || iidx < 0 || iidx >= product.images.length) {
          showToast('Product images data not found', 'warn');
          return;
        }

        const origText = pasteBtn.innerHTML;
        pasteBtn.innerHTML = '⏳';
        pasteBtn.disabled = true;

        try {
          let rawDataUrl = await readImageFromClipboard();

          // If still null, prompt user with easy URL input or direct device picker fallback
          if (!rawDataUrl) {
            const pastedInput = window.prompt("Clipboard me direct image nahi mili. Image ka URL (Link) paste karein ya Cancel karke PC se image select karein:");
            if (pastedInput && pastedInput.trim()) {
              rawDataUrl = pastedInput.trim();
            } else {
              // Open device file picker directly as fallback!
              const chosen = await pickImagesFromDevice(false);
              if (chosen && chosen.length && chosen[0]) {
                rawDataUrl = chosen[0];
              }
            }
          }

          if (!rawDataUrl) {
            showToast('Koi image select nahi ki gayi.', 'warn');
            return;
          }

          // If it's a data URL, compress large bitmaps
          let dataUrl = rawDataUrl;
          if (typeof rawDataUrl === 'string' && rawDataUrl.startsWith('data:image/')) {
            dataUrl = await compressImage(rawDataUrl, 1200, 0.85);
          }

          // Re-resolve current index in case user reordered/deleted while picker was open
          const curIdx = parseInt(pasteBtn.dataset.iidx ?? imgItem?.dataset?.iidx, 10);
          const targetIdx = (Number.isInteger(curIdx) && curIdx >= 0 && curIdx < product.images.length) ? curIdx : Math.min(iidx, product.images.length - 1);

          // Update in-place in DOM instantly
          const thumbImg = imgItem?.querySelector('.temu-rv-img-thumb');
          if (thumbImg) thumbImg.src = dataUrl;

          if (targetIdx === 0) {
            const cardThumb = card.querySelector('.temu-rv-thumb');
            if (cardThumb) cardThumb.src = dataUrl;
          }

          // Update product in-memory
          product.images[targetIdx] = dataUrl;

          // Universal permanent sync (Library + Bulk)
          await syncProductEverywhere(productId, { images: product.images, url: product.url });

          if (productId) TemuOpenCards.add(productId);
          showToast('Image pasted! ✅', 'ok');

          // If it's a dataUrl, upload in background to get a public direct URL for Temu
          if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
            runBackgroundPublicUpload(dataUrl, { product, productId, card, imgItem, thumbImg });
          }
        } finally {
          pasteBtn.innerHTML = origText;
          pasteBtn.disabled = false;
        }
        return;
      }

      // ──────────────────────────────────────────────────────────
      // C) DEVICE REPLACE IMAGE (IN-PLACE, ZERO COLLAPSE, <50ms)
      // ──────────────────────────────────────────────────────────
      const devBtn = e.target.closest('button[data-action="device_replace"]');
      if (devBtn && devBtn.closest('#temuReviewList')) {
        e.preventDefault();
        e.stopImmediatePropagation();

        const card = devBtn.closest('.temu-rv-card');
        const imgItem = devBtn.closest('.temu-rv-img-item');
        const iidx = resolveItemIndex(card, imgItem, devBtn);
        const { product, productId } = await resolveReviewProduct(card);

        if (!product || !Array.isArray(product.images) || iidx < 0 || iidx >= product.images.length) {
          showToast('Product images data not found', 'warn');
          return;
        }

        const chosen = await pickImagesFromDevice(false);
        if (!chosen.length || !chosen[0]) return;

        const dataUrl = await compressImage(chosen[0], 1200, 0.85);
        const curIdx = parseInt(devBtn.dataset.iidx ?? imgItem?.dataset?.iidx, 10);
        const targetIdx = (Number.isInteger(curIdx) && curIdx >= 0 && curIdx < product.images.length) ? curIdx : Math.min(iidx, product.images.length - 1);

        // Update in DOM
        const thumbImg = imgItem?.querySelector('.temu-rv-img-thumb');
        if (thumbImg) thumbImg.src = dataUrl;

        if (targetIdx === 0) {
          const cardThumb = card.querySelector('.temu-rv-thumb');
          if (cardThumb) cardThumb.src = dataUrl;
        }

        // Update product
        product.images[targetIdx] = dataUrl;

        // Universal permanent sync (Library + Bulk)
        await syncProductEverywhere(productId, { images: product.images, url: product.url });

        if (productId) TemuOpenCards.add(productId);
        showToast('Image replaced from device! Uploading in background...', 'ok');

        // Background upload
        runBackgroundPublicUpload(dataUrl, { product, productId, card, imgItem, thumbImg });
        return;
      }

      // ──────────────────────────────────────────────────────────
      // C2) ADD NEW IMAGE (PASTE FROM CLIPBOARD / URL, OR FROM PC)
      // ──────────────────────────────────────────────────────────
      const addPasteBtn = e.target.closest('button[data-action="add_paste_img"]');
      if (addPasteBtn && addPasteBtn.closest('#temuReviewList')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const card = addPasteBtn.closest('.temu-rv-card');
        if (!card) return;
        const origText = addPasteBtn.textContent;
        addPasteBtn.textContent = '⏳ Pasting…';
        addPasteBtn.disabled = true;
        try {
          let raw = await readImageFromClipboard();
          if (!raw) {
            const pastedInput = window.prompt('Clipboard me direct image nahi mili. Image ka URL (Link) paste karein ya Cancel karke PC se select karein:');
            if (pastedInput && pastedInput.trim()) raw = pastedInput.trim();
            else {
              const chosen = await pickImagesFromDevice(true);
              if (chosen && chosen.length) {
                const count = await appendImagesToReviewCard(card, chosen);
                if (count) showToast(`${count} new image(s) added ✓`, 'ok');
                return;
              }
            }
          }
          if (!raw) { showToast('Koi image select nahi ki gayi.', 'warn'); return; }
          const count = await appendImagesToReviewCard(card, [raw]);
          if (count) showToast('New image pasted! ✅', 'ok');
        } finally {
          addPasteBtn.textContent = origText;
          addPasteBtn.disabled = false;
        }
        return;
      }

      const addDevBtn = e.target.closest('button[data-action="add_device_img"]');
      if (addDevBtn && addDevBtn.closest('#temuReviewList')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const card = addDevBtn.closest('.temu-rv-card');
        if (!card) return;
        const chosen = await pickImagesFromDevice(true);
        if (!chosen || !chosen.length) return;
        const count = await appendImagesToReviewCard(card, chosen);
        if (count) showToast(`${count} new image(s) added from PC! ✅`, 'ok');
        return;
      }

      // ──────────────────────────────────────────────────────────
      // D) SET MAIN IMAGE (IN-PLACE, ZERO COLLAPSE)
      // ──────────────────────────────────────────────────────────
      const mainBtn = e.target.closest('button[data-action="main"]');
      if (mainBtn && mainBtn.closest('#temuReviewList')) {
        e.preventDefault();
        e.stopImmediatePropagation();

        const card = mainBtn.closest('.temu-rv-card');
        const clickedItem = mainBtn.closest('.temu-rv-img-item');
        const iidx = resolveItemIndex(card, clickedItem, mainBtn);
        const { product, productId } = await resolveReviewProduct(card);

        if (!product || !Array.isArray(product.images) || iidx <= 0 || iidx >= product.images.length) return;

        const moved = product.images.splice(iidx, 1)[0];
        product.images.unshift(moved);

        const gallery = card.querySelector('.temu-rv-gallery');
        if (gallery && clickedItem) {
          gallery.prepend(clickedItem);

          const items = gallery.querySelectorAll('.temu-rv-img-item');
          items.forEach((it, newIdx) => {
            it.dataset.iidx = newIdx;
            it.querySelectorAll('button[data-iidx]').forEach(b => b.dataset.iidx = newIdx);
            const thumb = it.querySelector('.temu-rv-img-thumb');
            const actions = it.querySelector('.temu-rv-img-actions');
            if (thumb) {
              if (newIdx === 0) thumb.classList.add('main-img');
              else thumb.classList.remove('main-img');
            }
            if (actions) {
              it.querySelectorAll('.temu-rv-img-main-lbl').forEach(l => l.remove());
              it.querySelectorAll('button[data-action="main"]').forEach(b => b.remove());
              if (newIdx === 0) {
                const lbl = document.createElement('span');
                lbl.className = 'temu-rv-img-main-lbl';
                lbl.textContent = 'Main';
                actions.prepend(lbl);
              } else {
                const setMainBtn = document.createElement('button');
                setMainBtn.type = 'button';
                setMainBtn.className = 'temu-rv-img-btn';
                setMainBtn.dataset.action = 'main';
                setMainBtn.dataset.iidx = newIdx;
                setMainBtn.title = 'Set as main product image';
                setMainBtn.textContent = 'Main';
                actions.prepend(setMainBtn);
              }
            }
          });

          const cardThumb = card.querySelector('.temu-rv-thumb');
          if (cardThumb && product.images[0]) {
            cardThumb.src = product.images[0];
          }
        }

        await syncProductEverywhere(productId, { images: product.images, url: product.url });
        if (productId) TemuOpenCards.add(productId);
        showToast('Main image set! ✓', 'ok');
        return;
      }

      // ──────────────────────────────────────────────────────────
      // E) AI OPTIMIZE TITLE (DETECT COMPLETION & PERMANENT SYNC)
      // ──────────────────────────────────────────────────────────
      const aiBtn = e.target.closest('.temu-rv-ai-btn');
      if (aiBtn && aiBtn.closest('#temuReviewList')) {
        const card = aiBtn.closest('.temu-rv-card');
        const productId = card?.dataset.id;
        const titleInp = card?.querySelector('.temu-rv-title-inp');
        const oldVal = titleInp?.value || '';
        const product = getProductById(productId);

        // Monitor title input for Groq API response landing
        let checks = 0;
        const checkInterval = setInterval(async () => {
          checks++;
          if (titleInp && titleInp.value && titleInp.value !== oldVal) {
            clearInterval(checkInterval);
            const generatedTitle = titleInp.value;
            const snippet = card.querySelector('.temu-rv-title-snippet');
            if (snippet) snippet.textContent = generatedTitle;
            await syncProductEverywhere(productId, { title: generatedTitle, url: product?.url });
            console.log('[ZHunter] AI Title synced to Library & Storage:', generatedTitle);
          } else if (checks > 120) {
            clearInterval(checkInterval);
          }
        }, 150);
      }
    }, true);

    // ── 6. Dynamic Title & Price Sync (Input + Change + Blur) ────
    reviewList.addEventListener('input', (e) => {
      const card = e.target.closest('.temu-rv-card');
      const productId = card?.dataset.id;
      if (!productId) return;
      const product = getProductById(productId);

      if (e.target.classList.contains('temu-rv-title-inp')) {
        const newTitle = e.target.value;
        const snippet = card.querySelector('.temu-rv-title-snippet');
        if (snippet) snippet.textContent = newTitle;

        // In-memory instant update
        if (product) product.title = newTitle;

        // Debounced persistent storage commit
        clearTimeout(_titleInputCommitTimer);
        _titleInputCommitTimer = setTimeout(() => {
          syncProductEverywhere(productId, { title: newTitle, url: product?.url });
        }, 200);
      } else if (e.target.classList.contains('temu-rv-price-inp')) {
        const newPrice = e.target.value;
        const badge = card.querySelector('.temu-rv-price-badge');
        if (badge) badge.textContent = '$' + newPrice;
        if (product) product.price = newPrice;
      }
    });

    // Immediate commit on change / blur (when user finishes editing or clicks away)
    reviewList.addEventListener('change', async (e) => {
      const card = e.target.closest('.temu-rv-card');
      const productId = card?.dataset.id;
      if (!productId) return;
      const product = getProductById(productId);

      if (e.target.classList.contains('temu-rv-title-inp')) {
        clearTimeout(_titleInputCommitTimer);
        const newTitle = e.target.value;
        await syncProductEverywhere(productId, { title: newTitle, url: product?.url });
      } else if (e.target.classList.contains('temu-rv-price-inp')) {
        const newPrice = e.target.value;
        await syncProductEverywhere(productId, { price: newPrice, url: product?.url });
      }
    });

    // ── 7. MutationObserver to keep cards open on external re-renders
    const observer = new MutationObserver(() => {
      restoreOpenCards();
      enhanceAllReviewCards();
    });
    observer.observe(reviewList, { childList: true });

    // ── 8. Global Keyboard Paste (Ctrl+V) on Review Studio ──
    let _lastHoveredImgItem = null;
    let _lastHoveredCard = null;

    reviewList.addEventListener('mouseover', (e) => {
      const item = e.target.closest('.temu-rv-img-item');
      if (item) _lastHoveredImgItem = item;
      const card = e.target.closest('.temu-rv-card');
      if (card) _lastHoveredCard = card;
    });

    document.addEventListener('paste', async (e) => {
      // Only handle if active in Review Studio and not typing inside an input/textarea
      const reviewTab = document.getElementById('tab-temu-review');
      const isReviewVisible = !reviewTab || !reviewTab.classList.contains('hidden');
      if (!isReviewVisible) return;

      const activeTag = document.activeElement ? document.activeElement.tagName.toLowerCase() : '';
      if (activeTag === 'input' || activeTag === 'textarea') return;

      const targetItem = _lastHoveredImgItem || document.querySelector('#temuReviewList .temu-rv-img-item:hover');
      const targetCard = _lastHoveredCard || document.querySelector('#temuReviewList .temu-rv-card:hover');

      const pasteBtn = targetItem?.querySelector('button[data-action="paste_img"]') || 
                       targetCard?.querySelector('button[data-action="paste_img"]');
      if (pasteBtn) {
        pasteBtn.click();
      }
    });

    // ── 9. Drag-and-Drop Image Replace on Review Studio Thumbnails ──
    reviewList.addEventListener('dragover', (e) => {
      const imgItem = e.target.closest('.temu-rv-img-item');
      if (!imgItem) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      imgItem.classList.add('zh-drop-over');
    });

    reviewList.addEventListener('dragleave', (e) => {
      const imgItem = e.target.closest('.temu-rv-img-item');
      if (imgItem && !imgItem.contains(e.relatedTarget)) {
        imgItem.classList.remove('zh-drop-over');
      }
    });

    reviewList.addEventListener('drop', async (e) => {
      const imgItem = e.target.closest('.temu-rv-img-item');
      if (!imgItem) return;
      e.preventDefault();
      e.stopPropagation();
      imgItem.classList.remove('zh-drop-over');

      const card = imgItem.closest('.temu-rv-card');
      const iidx = resolveItemIndex(card, imgItem, null);
      const { product, productId } = await resolveReviewProduct(card);
      if (!product || !Array.isArray(product.images) || iidx < 0 || iidx >= product.images.length) return;

      let dataUrl = null;
      const files = Array.from(e.dataTransfer?.files || []).filter(f => f.type.startsWith('image/'));
      if (files.length) {
        dataUrl = await compressFile(files[0], 1200, 0.85);
      } else {
        const uri = (e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain') || '').trim();
        if (/^https?:\/\/|^data:image\//i.test(uri)) {
          dataUrl = uri.startsWith('data:image/') ? await compressImage(uri, 1200, 0.85) : uri;
        }
      }
      if (!dataUrl) return;

      const thumbImg = imgItem.querySelector('.temu-rv-img-thumb');
      if (thumbImg) thumbImg.src = dataUrl;
      if (iidx === 0) {
        const cardThumb = card.querySelector('.temu-rv-thumb');
        if (cardThumb) cardThumb.src = dataUrl;
      }
      product.images[iidx] = dataUrl;
      await syncProductEverywhere(productId, { images: product.images, url: product.url });
      if (productId) TemuOpenCards.add(productId);
      showToast('Image dropped & replaced! ✓', 'ok');

      if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
        runBackgroundPublicUpload(dataUrl, { product, productId, card, imgItem, thumbImg });
      }
    });

    enhanceAllReviewCards();
  }

  // ══════════════════════════════════════════════════════════════
  // 4. TEMU EXPORT PROTECTION HOOK
  // ══════════════════════════════════════════════════════════════

  function initExportProtection() {
    const exportBtn = document.getElementById('temuExportBtn');
    if (!exportBtn) return;

    exportBtn.addEventListener('click', async () => {
      console.log('[ZHunter] Pre-export sync initiating...');
      if (window.BulkState?.results && Array.isArray(window.BulkState.results)) {
        for (const bItem of window.BulkState.results) {
          const cleanBUrl = normalizeUrl(bItem.url);
          const mItem = window.MasterUIState?.allRows?.find(x => 
            x.id === bItem.id || 
            (cleanBUrl && x.url && normalizeUrl(x.url) === cleanBUrl)
          );
          if (mItem) {
            if (Array.isArray(mItem.images) && mItem.images.length) {
              bItem.images = [...mItem.images];
            }
            if (mItem.title) bItem.title = mItem.title;
            if (mItem.price) bItem.price = mItem.price;
          }
        }
      }
    }, true);
  }

  // ══════════════════════════════════════════════════════════════
  // 5. ENHANCE PRODUCT EDIT MODAL (#editModal & #editImagesGrid)
  // ══════════════════════════════════════════════════════════════

  function initEditModalEnhancements() {
    const editGrid = document.getElementById('editImagesGrid');
    const uploadBtn = document.getElementById('editAddDeviceImgBtn');
    const pasteBtn = document.getElementById('editPasteImgBtn');
    const editModal = document.getElementById('editModal');
    const saveBtn = document.getElementById('saveEditBtn');
    const editTitleInp = document.getElementById('editTitle');

    // Title Copy Button in Edit Modal
    if (editTitleInp) {
      const lbl = editTitleInp.previousElementSibling;
      if (lbl && !lbl.querySelector('.edit-title-copy-btn')) {
        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'edit-title-copy-btn btn btn-ghost btn-xs';
        copyBtn.innerHTML = '📋 Copy';
        copyBtn.title = 'Copy title to clipboard';
        copyBtn.style.fontSize = '10.5px';
        copyBtn.style.padding = '1px 6px';
        copyBtn.style.marginLeft = '8px';
        copyBtn.style.cursor = 'pointer';
        copyBtn.onclick = async (e) => {
          e.preventDefault();
          e.stopPropagation();
          const t = editTitleInp.value.trim();
          if (t) {
            const ok = await copyTextToClipboard(t);
            if (ok) showToast('Title copied! 📋', 'ok');
          }
        };
        lbl.appendChild(copyBtn);
      }
    }

    if (!editGrid) return;

    // Upload from Device button
    if (uploadBtn) {
      uploadBtn.onclick = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const urls = await pickImagesFromDevice(true);
        if (!urls.length) return;

        if (Array.isArray(appState()?.editImages)) {
          for (const u of urls) {
            const comp = await compressImage(u, 1200, 0.85);
            appState().editImages.push(comp);
          }
          renderEnhancedEditImages();
          showToast(`${urls.length} image(s) uploaded from device!`, 'ok');
        }
      };
    }

    // Paste Image button
    if (pasteBtn) {
      pasteBtn.onclick = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        pasteBtn.disabled = true;
        pasteBtn.textContent = 'Pasting…';
        try {
          let dataUrl = await readImageFromClipboard();
          if (!dataUrl) {
            const pastedInput = window.prompt("Clipboard me direct image nahi mili. Image ka URL (Link) paste karein ya Cancel karke PC se image select karein:");
            if (pastedInput && pastedInput.trim()) {
              dataUrl = pastedInput.trim();
            } else {
              const chosen = await pickImagesFromDevice(false);
              if (chosen && chosen.length && chosen[0]) dataUrl = chosen[0];
            }
          }
          if (dataUrl) {
            let comp = dataUrl;
            if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
              comp = await compressImage(dataUrl, 1200, 0.85);
            }
            if (Array.isArray(appState()?.editImages)) {
              appState().editImages.push(comp);
              renderEnhancedEditImages();
              showToast('Image pasted! ✅', 'ok');
            }
          }
        } finally {
          pasteBtn.disabled = false;
          pasteBtn.textContent = '📋 Paste Image';
        }
      };
    }

    // Save Changes button permanent synchronization
    if (saveBtn) {
      saveBtn.addEventListener('click', async () => {
        const editId = document.getElementById('editLinkId')?.value;
        const editUrl = document.getElementById('editUrl')?.value;
        const editTitle = document.getElementById('editTitle')?.value;
        const editPrice = document.getElementById('editPrice')?.value;
        const editCategory = document.getElementById('editCategory')?.value;
        const editImages = Array.isArray(appState()?.editImages) ? [...appState().editImages] : null;

        if (editId || editUrl) {
          // The app's own Save handler runs on this same click and writes the Library
          // asynchronously. Wait for it, so we read its fresh data instead of a stale copy
          // and don't overwrite fields we don't touch (notes, tags, video, ...).
          await new Promise(r => setTimeout(r, 400));
          const updates = { url: editUrl, title: editTitle, price: editPrice, category: editCategory };
          if (editImages && editImages.length) updates.images = editImages;
          await syncProductEverywhere(editId, updates);
          showToast('Product saved permanently to Library! ✓', 'ok');
        }
      });
    }

    function renderEnhancedEditImages() {
      if (!editGrid) return;
      const images = appState()?.editImages || [];
      editGrid.innerHTML = '';

      if (!images.length) {
        editGrid.innerHTML = '<span class="edit-imgs-empty">No images added yet</span>';
        return;
      }

      images.forEach((imgUrl, idx) => {
        const wrap = document.createElement('div');
        wrap.className = 'edit-img-wrap';
        wrap.dataset.index = idx;

        const img = document.createElement('img');
        img.src = imgUrl;
        img.alt = `Product image ${idx + 1}`;
        wrap.appendChild(img);

        const overlay = document.createElement('div');
        overlay.className = 'edit-img-overlay';

        // 1. Replace from Device
        const replaceBtn = document.createElement('button');
        replaceBtn.type = 'button';
        replaceBtn.className = 'edit-img-overlay-btn';
        replaceBtn.innerHTML = '📁 Replace';
        replaceBtn.title = 'Replace with image from device';
        replaceBtn.onclick = async (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const chosen = await pickImagesFromDevice(false);
          if (chosen.length && chosen[0]) {
            const comp = await compressImage(chosen[0], 1200, 0.85);
            appState().editImages[idx] = comp;
            img.src = comp;
            showToast(`Image ${idx + 1} replaced from device!`, 'ok');
          }
        };

        // 2. Paste
        const pasteOverlayBtn = document.createElement('button');
        pasteOverlayBtn.type = 'button';
        pasteOverlayBtn.className = 'edit-img-overlay-btn';
        pasteOverlayBtn.innerHTML = '📋 Paste';
        pasteOverlayBtn.title = 'Paste from clipboard over this image';
        pasteOverlayBtn.onclick = async (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          let dataUrl = await readImageFromClipboard();
          if (!dataUrl) {
            const pastedInput = window.prompt("Clipboard me direct image nahi mili. Image ka URL (Link) paste karein ya Cancel karke PC se image select karein:");
            if (pastedInput && pastedInput.trim()) {
              dataUrl = pastedInput.trim();
            } else {
              const chosen = await pickImagesFromDevice(false);
              if (chosen && chosen.length && chosen[0]) dataUrl = chosen[0];
            }
          }
          if (dataUrl) {
            let comp = dataUrl;
            if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
              comp = await compressImage(dataUrl, 1200, 0.85);
            }
            appState().editImages[idx] = comp;
            img.src = comp;
            showToast(`Image ${idx + 1} replaced! ✅`, 'ok');
          }
        };

        // 3. Copy
        const copyOverlayBtn = document.createElement('button');
        copyOverlayBtn.type = 'button';
        copyOverlayBtn.className = 'edit-img-overlay-btn';
        copyOverlayBtn.innerHTML = '📋 Copy';
        copyOverlayBtn.title = 'Copy this image to clipboard';
        copyOverlayBtn.onclick = async (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const ok = await copyImageToClipboard(appState().editImages[idx]);
          if (ok) showToast(`Image ${idx + 1} copied to clipboard!`, 'ok');
          else showToast('Failed to copy image', 'warn');
        };

        // 4. Set Main (if not index 0)
        if (idx > 0) {
          const setMainOverlayBtn = document.createElement('button');
          setMainOverlayBtn.type = 'button';
          setMainOverlayBtn.className = 'edit-img-overlay-btn';
          setMainOverlayBtn.innerHTML = '★ Main';
          setMainOverlayBtn.title = 'Make this the main image';
          setMainOverlayBtn.onclick = (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            const imgs = appState()?.editImages;
            if (!Array.isArray(imgs)) return;
            const moved = imgs.splice(idx, 1)[0];
            imgs.unshift(moved);
            renderEnhancedEditImages();
            showToast('Main image updated!', 'ok');
          };
          overlay.appendChild(setMainOverlayBtn);
        }

        // 5. Delete
        const delOverlayBtn = document.createElement('button');
        delOverlayBtn.type = 'button';
        delOverlayBtn.className = 'edit-img-overlay-btn btn-del';
        delOverlayBtn.innerHTML = '🗑️ Delete';
        delOverlayBtn.title = 'Remove this image';
        delOverlayBtn.onclick = (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          appState().editImages.splice(idx, 1);
          renderEnhancedEditImages();
          showToast('Image removed', 'ok');
        };

        overlay.appendChild(replaceBtn);
        overlay.appendChild(pasteOverlayBtn);
        overlay.appendChild(copyOverlayBtn);
        overlay.appendChild(delOverlayBtn);
        wrap.appendChild(overlay);

        editGrid.appendChild(wrap);
      });
    }

    // Drag-and-drop image files onto #editImagesGrid to add fast
    editGrid.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      editGrid.classList.add('zh-drop-over');
    });
    editGrid.addEventListener('dragleave', (e) => {
      if (!editGrid.contains(e.relatedTarget)) editGrid.classList.remove('zh-drop-over');
    });
    editGrid.addEventListener('drop', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      editGrid.classList.remove('zh-drop-over');
      const files = Array.from(e.dataTransfer?.files || []).filter(f => f.type.startsWith('image/'));
      const imgs = appState()?.editImages;
      if (!files.length || !Array.isArray(imgs)) return;
      for (const f of files) {
        const comp = await compressFile(f, 1200, 0.85);
        if (comp) imgs.push(comp);
      }
      renderEnhancedEditImages();
      showToast(`${files.length} image(s) added!`, 'ok');
    });

    if (editModal) {
      const observer = new MutationObserver(() => {
        if (!editModal.classList.contains('hidden')) {
          setTimeout(() => {
            if (editGrid && (!editGrid.querySelector('.edit-img-overlay') || editGrid.querySelectorAll('.edit-img-wrap').length === 0)) {
              if (Array.isArray(appState()?.editImages) && appState().editImages.length) {
                renderEnhancedEditImages();
              }
            }
          }, 30);
        }
      });
      observer.observe(editModal, { attributes: true, attributeFilter: ['class'] });
    }

    window.zhunterRenderEditImages = renderEnhancedEditImages;
  }

  // ══════════════════════════════════════════════════════════════
  // 6. ENHANCE AI STUDIO / STEPPER MODAL (#temuStepImgsContainer)
  // ══════════════════════════════════════════════════════════════

  function initStepperModalEnhancements() {
    const container = document.getElementById('temuStepImgsContainer');
    const prodNameEl = document.getElementById('temuStepProdName');

    if (prodNameEl) {
      prodNameEl.title = 'Click to copy product title';
      prodNameEl.style.cursor = 'pointer';
      prodNameEl.onclick = async () => {
        const t = prodNameEl.textContent.trim();
        if (t && t !== 'Product Title') {
          const ok = await copyTextToClipboard(t);
          if (ok) showToast('Product title copied! 📋', 'ok');
        }
      };
    }

    if (!container) return;

    function enhanceStepperCards() {
      const cards = container.querySelectorAll('.temu-step-img-card');
      if (!cards.length) return;

      cards.forEach((card, idx) => {
        if (card.querySelector('.card-device-btn')) return;

        const btnGroup = card.querySelector('div[style*="display:flex"], div[style*="display: flex"]') || card;

        const deviceBtn = document.createElement('button');
        deviceBtn.type = 'button';
        deviceBtn.className = 'btn btn-ghost btn-xs card-device-btn';
        deviceBtn.innerHTML = '📁 Device';
        deviceBtn.title = 'Replace this image with a file from device';

        deviceBtn.onclick = async (e) => {
          e.preventDefault();
          e.stopPropagation();

          const chosen = await pickImagesFromDevice(false);
          if (!chosen.length || !chosen[0]) return;
          const dataUrl = await compressImage(chosen[0], 1200, 0.85);

          const cardImg = card.querySelector('.card-img') || card.querySelector('img');
          if (cardImg) cardImg.src = dataUrl;

          const stepper = window.TemuImgStepper;
          const currentJob = stepper?.queue?.[stepper.currentIndex];
          const product = currentJob?.product;
          const targetIndex = currentJob?.targetIndices?.[idx] !== undefined ? currentJob.targetIndices[idx] : idx;

          if (product && Array.isArray(product.images)) {
            product.images[targetIndex] = dataUrl;
            await syncProductEverywhere(product.id, { images: product.images, url: product.url });
          }

          showToast(`Image ${targetIndex + 1} replaced from device!`, 'ok');
          if (typeof window.temuStepSetStatus === 'function') {
            window.temuStepSetStatus(`Image ${targetIndex + 1} replaced from device!`, 'ok');
          }
        };

        const pasteBtn = card.querySelector('.card-paste-btn') || card.querySelector('button[title*="Paste"]');
        if (pasteBtn && pasteBtn.parentNode) {
          pasteBtn.parentNode.insertBefore(deviceBtn, pasteBtn.nextSibling);
        } else {
          btnGroup.appendChild(deviceBtn);
        }
      });
    }

    const observer = new MutationObserver(() => {
      enhanceStepperCards();
    });
    observer.observe(container, { childList: true, subtree: true });

    enhanceStepperCards();
  }

  // ══════════════════════════════════════════════════════════════
  // 7. ENHANCE LIGHTBOX MODAL (#lightboxModal)
  // ══════════════════════════════════════════════════════════════

  function initLightboxEnhancements() {
    const lightboxModal = document.getElementById('lightboxModal');
    const lightboxImg = document.getElementById('lightboxImg');
    const copyBtn = document.getElementById('lightboxCopyImgBtn');
    const replaceDeviceBtn = document.getElementById('lightboxReplaceDeviceBtn');
    const pasteBtn = document.getElementById('lightboxPasteImgBtn');

    // Lightbox Prev / Next image navigation (buttons + Left/Right arrow keys)
    const imgArea = lightboxModal?.querySelector('.lightbox-img-area');
    function getLightboxImageList() {
      const currentProdId = document.getElementById('editLinkId')?.value;
      const product = getProductById(currentProdId);
      if (product && Array.isArray(product.images) && product.images.length > 1) {
        return product.images;
      }
      if (Array.isArray(appState()?.editImages) && appState().editImages.length > 1) {
        return appState().editImages;
      }
      if (Array.isArray(appState()?.images) && appState().images.length > 1) {
        return appState().images;
      }
      return null;
    }

    function updateLightboxMeta() {
      const counterEl = document.getElementById('lightboxCounter');
      const setMainBtn = document.getElementById('lightboxSetMainBtn');
      const list = getLightboxImageList();
      if (!list || !lightboxImg?.src) {
        if (counterEl) counterEl.classList.add('hidden');
        if (setMainBtn) setMainBtn.classList.add('hidden');
        return;
      }
      const curIdx = list.indexOf(lightboxImg.src);
      const displayIdx = curIdx !== -1 ? curIdx + 1 : 1;
      if (counterEl) {
        counterEl.textContent = `${displayIdx} / ${list.length}`;
        counterEl.classList.remove('hidden');
      }
      if (setMainBtn) {
        const currentProdId = document.getElementById('editLinkId')?.value;
        const canSetMain = !!(currentProdId && getProductById(currentProdId) && curIdx > 0);
        setMainBtn.classList.toggle('hidden', !canSetMain);
      }
    }

    function navigateLightbox(delta) {
      if (!lightboxImg || !lightboxImg.src) return;
      const list = getLightboxImageList();
      if (!list || list.length < 2) return;
      const curIdx = list.indexOf(lightboxImg.src);
      const baseIdx = curIdx !== -1 ? curIdx : 0;
      const nextIdx = (baseIdx + delta + list.length) % list.length;
      lightboxImg.src = list[nextIdx];
      updateLightboxMeta();
    }

    const lbBar = lightboxModal?.querySelector('.lightbox-bar');
    const lbActions = lightboxModal?.querySelector('.lightbox-actions');
    if (lbBar && !document.getElementById('lightboxCounter')) {
      const counterEl = document.createElement('span');
      counterEl.id = 'lightboxCounter';
      counterEl.className = 'zh-lb-counter hidden';
      lbBar.insertBefore(counterEl, lbBar.firstChild);
    }
    if (lbActions && !document.getElementById('lightboxSetMainBtn')) {
      const setMainBtn = document.createElement('button');
      setMainBtn.id = 'lightboxSetMainBtn';
      setMainBtn.type = 'button';
      setMainBtn.className = 'btn btn-ghost btn-xs hidden';
      setMainBtn.textContent = '★ Set Main';
      setMainBtn.title = 'Set this image as the main product image';
      setMainBtn.onclick = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const currentProdId = document.getElementById('editLinkId')?.value;
        const product = getProductById(currentProdId);
        if (!product || !Array.isArray(product.images) || !lightboxImg?.src) return;
        const curIdx = product.images.indexOf(lightboxImg.src);
        if (curIdx <= 0) return;
        const moved = product.images.splice(curIdx, 1)[0];
        product.images.unshift(moved);
        await syncProductEverywhere(currentProdId, { images: product.images, url: product.url });
        updateLightboxMeta();
        showToast('Main image set! ★', 'ok');
      };
      lbActions.prepend(setMainBtn);
    }

    if (lightboxModal) {
      new MutationObserver(() => {
        if (!lightboxModal.classList.contains('hidden')) {
          setTimeout(updateLightboxMeta, 15);
        }
      }).observe(lightboxModal, { attributes: true, attributeFilter: ['class'] });
    }

    if (imgArea && !document.getElementById('lightboxPrevBtn')) {
      const prevBtn = document.createElement('button');
      prevBtn.id = 'lightboxPrevBtn';
      prevBtn.type = 'button';
      prevBtn.className = 'zh-lb-nav zh-lb-prev';
      prevBtn.title = 'Previous image (←)';
      prevBtn.setAttribute('aria-label', 'Previous image');
      prevBtn.textContent = '‹';
      prevBtn.onclick = (e) => { e.stopPropagation(); navigateLightbox(-1); };

      const nextBtn = document.createElement('button');
      nextBtn.id = 'lightboxNextBtn';
      nextBtn.type = 'button';
      nextBtn.className = 'zh-lb-nav zh-lb-next';
      nextBtn.title = 'Next image (→)';
      nextBtn.setAttribute('aria-label', 'Next image');
      nextBtn.textContent = '›';
      nextBtn.onclick = (e) => { e.stopPropagation(); navigateLightbox(1); };

      imgArea.appendChild(prevBtn);
      imgArea.appendChild(nextBtn);

      document.addEventListener('keydown', (e) => {
        if (!lightboxModal || lightboxModal.classList.contains('hidden')) return;
        if (e.key === 'ArrowLeft') { e.preventDefault(); navigateLightbox(-1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); navigateLightbox(1); }
      });
    }

    if (copyBtn) {
      copyBtn.onclick = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!lightboxImg || !lightboxImg.src) {
          showToast('No image to copy', 'warn');
          return;
        }
        copyBtn.textContent = 'Copying…';
        const ok = await copyImageToClipboard(lightboxImg.src);
        copyBtn.textContent = '📋 Copy Image';
        if (ok) showToast('Image copied to clipboard as PNG!', 'ok');
        else showToast('Failed to copy image', 'warn');
      };
    }

    async function syncLightboxImageUpdate(prevSrc, newUrlOrDataUrl) {
      const currentProdId = document.getElementById('editLinkId')?.value;
      const currentProdUrl = document.getElementById('editUrl')?.value;
      if (!currentProdId && !currentProdUrl) return;

      const product = getProductById(currentProdId);
      if (product && Array.isArray(product.images) && product.images.length > 0) {
        const matchIdx = prevSrc ? product.images.indexOf(prevSrc) : -1;
        const targetIdx = matchIdx !== -1 ? matchIdx : 0;
        product.images[targetIdx] = newUrlOrDataUrl;
        if (Array.isArray(appState()?.editImages) && targetIdx < appState().editImages.length) {
          appState().editImages[targetIdx] = newUrlOrDataUrl;
        }
        await syncProductEverywhere(currentProdId || product.id, {
          images: product.images,
          url: currentProdUrl || product.url
        });
      } else {
        // Product not in memory: replace inside the edit modal's image list instead of
        // saving a single-image list (that used to wipe all the other images).
        const editImgs = appState()?.editImages;
        if (Array.isArray(editImgs) && editImgs.length) {
          const i = prevSrc ? editImgs.indexOf(prevSrc) : -1;
          editImgs[i !== -1 ? i : 0] = newUrlOrDataUrl;
          await syncProductEverywhere(currentProdId, { images: [...editImgs], url: currentProdUrl });
        } else {
          console.warn('[ZHunter] Lightbox replace: product images not loaded, Library not changed.');
        }
      }
    }

    if (replaceDeviceBtn) {
      replaceDeviceBtn.onclick = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        const chosen = await pickImagesFromDevice(false);
        if (!chosen.length || !chosen[0]) return;
        const dataUrl = await compressImage(chosen[0], 1200, 0.85);
        const prevSrc = lightboxImg?.src || '';

        if (lightboxImg) lightboxImg.src = dataUrl;
        await syncLightboxImageUpdate(prevSrc, dataUrl);
        showToast('Image replaced from device!', 'ok');
      };
    }

    if (pasteBtn) {
      pasteBtn.onclick = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        pasteBtn.textContent = 'Pasting…';
        try {
          let dataUrl = await readImageFromClipboard();
          if (!dataUrl) {
            const pastedInput = window.prompt("Clipboard me direct image nahi mili. Image ka URL (Link) paste karein ya Cancel karke PC se image select karein:");
            if (pastedInput && pastedInput.trim()) {
              dataUrl = pastedInput.trim();
            } else {
              const chosen = await pickImagesFromDevice(false);
              if (chosen && chosen.length && chosen[0]) dataUrl = chosen[0];
            }
          }
          if (dataUrl) {
            let comp = dataUrl;
            if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
              comp = await compressImage(dataUrl, 1200, 0.85);
            }
            const prevSrc = lightboxImg?.src || '';
            if (lightboxImg) lightboxImg.src = comp;
            await syncLightboxImageUpdate(prevSrc, comp);
            showToast('Image replaced from clipboard! ✅', 'ok');
          }
        } finally {
          pasteBtn.textContent = '📋 Paste';
        }
      };
    }
  }

  // ══════════════════════════════════════════════════════════════
  // 8. SIMPLE MANUAL AI STUDIO LAUNCHERS (SKIP AUTOMATION)
  // ══════════════════════════════════════════════════════════════

  function initAiStudioLaunchers() {
    const flowBtn = document.getElementById('temuStepFlowBtn');
    const gptBtn = document.getElementById('temuStepGptBtn');
    const geminiBtn = document.getElementById('temuStepGeminiBtn');
    const lightboxFlowBtn = document.getElementById('lightboxFlowBtn');

    async function handleAiLaunch(siteName, targetUrl, { copyPrompt = true } = {}) {
      let copiedPrompt = false;
      if (copyPrompt) {
        const promptTxt = document.getElementById('temuStepPromptTxt')?.value?.trim();
        if (promptTxt) {
          copiedPrompt = await copyTextToClipboard(promptTxt);
        }
      }

      try {
        if (chrome?.tabs?.create) {
          chrome.tabs.create({ url: targetUrl });
        } else {
          window.open(targetUrl, '_blank', 'noopener');
        }
      } catch (e) {
        window.open(targetUrl, '_blank', 'noopener');
      }

      const statusEl = document.getElementById('temuStepStatus');
      if (statusEl) {
        statusEl.textContent = copiedPrompt
          ? `${siteName} opened! Prompt copied to clipboard. Paste into ${siteName}, edit, then click 📋 Paste on the image card.`
          : `${siteName} opened!`;
      }
      showToast(copiedPrompt ? `${siteName} opened! Prompt copied to clipboard.` : `${siteName} opened!`, 'ok');
    }

    if (flowBtn) {
      flowBtn.addEventListener('click', (e) => {
        e.stopImmediatePropagation();
        e.preventDefault();
        handleAiLaunch('Google Flow', 'https://flow.google.com/');
      }, true);
    }

    if (gptBtn) {
      gptBtn.addEventListener('click', (e) => {
        e.stopImmediatePropagation();
        e.preventDefault();
        handleAiLaunch('ChatGPT', 'https://chatgpt.com/');
      }, true);
    }

    if (geminiBtn) {
      geminiBtn.addEventListener('click', (e) => {
        e.stopImmediatePropagation();
        e.preventDefault();
        handleAiLaunch('Gemini', 'https://gemini.google.com/');
      }, true);
    }

    if (lightboxFlowBtn) {
      lightboxFlowBtn.addEventListener('click', async (e) => {
        e.stopImmediatePropagation();
        e.preventDefault();
        const img = document.getElementById('lightboxImg');
        let copiedImg = false;
        if (img?.src) {
          copiedImg = await copyImageToClipboard(img.src);
        }
        handleAiLaunch('Google Flow', 'https://flow.google.com/', { copyPrompt: !copiedImg });
      }, true);
    }
  }

  // ══════════════════════════════════════════════════════════════
  // 9. ENSURE TOP HEADER TEMU PILL IS HIDDEN & BULK TEMU OPEN WORKS
  // ══════════════════════════════════════════════════════════════

  function enforceTemuButtonRemoval() {
    const topPill = document.getElementById('topTemuStorePill');
    if (topPill) {
      if (!topPill.classList.contains('hidden')) {
        topPill.classList.add('hidden');
      }
      if (topPill.style.getPropertyValue('display') !== 'none') {
        topPill.style.setProperty('display', 'none', 'important');
      }
    }

    const bulkBtn = document.getElementById('bulkTemuOpenBtn');
    if (bulkBtn) {
      if (bulkBtn.classList.contains('hidden')) {
        bulkBtn.classList.remove('hidden');
      }
      if (bulkBtn.style.getPropertyValue('display')) {
        bulkBtn.style.removeProperty('display');
      }
      if (!bulkBtn.dataset.listenerAttached) {
        bulkBtn.dataset.listenerAttached = 'true';
        bulkBtn.addEventListener('click', () => {
          const temuModal = document.getElementById('temuModal');
          if (temuModal) {
            temuModal.classList.remove('hidden');
          }
        });
      }
    }
  }

  // ══════════════════════════════════════════════════════════════
  // 10. UNLOAD & LIFECYCLE FLUSH (PREVENT DATA LOSS ON TAB CLOSE)
  // ══════════════════════════════════════════════════════════════

  function initLifecycleFlush() {
    function flushActiveInputs() {
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.classList.contains('temu-rv-title-inp') || activeEl.classList.contains('temu-rv-price-inp'))) {
        const card = activeEl.closest('.temu-rv-card');
        const productId = card?.dataset?.id;
        if (productId) {
          const product = getProductById(productId);
          if (activeEl.classList.contains('temu-rv-title-inp')) {
            syncProductEverywhere(productId, { title: activeEl.value, url: product?.url });
          } else {
            syncProductEverywhere(productId, { price: activeEl.value, url: product?.url });
          }
        }
      }
    }

    window.addEventListener('beforeunload', flushActiveInputs);
    window.addEventListener('pagehide', flushActiveInputs);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flushActiveInputs();
      }
    });
  }

  // ══════════════════════════════════════════════════════════════
  // 11. INITIALIZE ON DOM READY
  // ══════════════════════════════════════════════════════════════

  function syncThemeToggleIcon() {
    try {
      const btn = document.getElementById('themeToggleBtn');
      if (!btn) return;
      const isLight = document.body.classList.contains('light-mode') || document.documentElement.classList.contains('light-mode');
      if (!btn.querySelector('svg')) {
        btn.innerHTML = isLight
          ? '<svg class="i ico-moon" viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>'
          : '<svg class="i ico-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4"/></svg>';
      }
    } catch (_) {}
  }

  function initBulkEmptyQuickPaste() {
    const bulkList = document.getElementById('bulkTabsList');
    if (!bulkList) return;

    function enhanceBulkEmpty() {
      const emptyEl = bulkList.querySelector('.bulk-empty, .empty');
      if (!emptyEl || emptyEl.querySelector('.zh-paste-quick-btn')) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-xs btn-ghost zh-paste-quick-btn';
      btn.textContent = 'Paste links instead →';
      btn.style.marginTop = '8px';
      btn.onclick = () => {
        const details = document.getElementById('bulkQueueDetails');
        if (details) {
          details.open = true;
          details.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
        setTimeout(() => document.getElementById('queueAddInput')?.focus(), 80);
      };
      emptyEl.appendChild(btn);
    }

    new MutationObserver(enhanceBulkEmpty).observe(bulkList, { childList: true, subtree: true });
    enhanceBulkEmpty();
  }

  /**
   * Light (white) theme is the default. The app keeps the theme in chrome.storage.local
   * "zakUIState.theme" and falls back to dark when nothing is saved. When the user never chose a
   * theme, switch to light through the app's own Settings › Theme button (it applies + saves it).
   */
  function ensureDefaultLightTheme() {
    setTimeout(() => {
      try {
        chrome.storage.local.get('zakUIState', (r) => {
          const ui = (r && r.zakUIState) || {};
          if (ui.theme) return; // the user already picked dark or light
          const lightBtn = document.querySelector('#themeSeg button[data-theme="light"]');
          if (!lightBtn) return;
          const before = new Set(document.querySelectorAll('.toast-item'));
          lightBtn.click();
          // hide the "Light mode activated" toast — the user did not click anything
          setTimeout(() => document.querySelectorAll('.toast-item').forEach(t => { if (!before.has(t)) t.remove(); }), 0);
        });
      } catch (e) { /* ignore */ }
    }, 700);
  }

  // Prevent MV3 CSP inline event handler errors from obfuscated innerHTML templates
  (function installCspSafeInnerHtml() {
    try {
      const desc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
      if (desc && typeof desc.set === 'function') {
        Object.defineProperty(Element.prototype, 'innerHTML', {
          configurable: true,
          enumerable: desc.enumerable,
          get: desc.get,
          set(val) {
            if (typeof val === 'string' && /\son(?:error|load)\s*=/i.test(val)) {
              val = val
                .replace(/\sonerror\s*=\s*(?:"[^"]*"|'[^']*')/gi, ' data-zh-hide-err="1"')
                .replace(/\sonload\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');
            }
            return desc.set.call(this, val);
          }
        });
      }
      document.addEventListener('error', (e) => {
        const t = e.target;
        if (t && t.tagName === 'IMG' && (t.dataset?.zhHideErr || t.dataset?.onerror === 'hide')) {
          t.style.display = 'none';
        }
      }, true);
    } catch (_) {}
  })();

  // ══════════════════════════════════════════════════════════════
  // 12. TEAM CHAT CONFIG (GOOGLE SHEETS CHAT ONLY)
  // ══════════════════════════════════════════════════════════════
  const TEAM_SYNC_KEY = 'zhunter_team_sync_v1';
  const IS_TEAM_BUILD = true;
  const OWNER_API_KEY = '';

  function readOwnerKey() {
    try {
      const request = new XMLHttpRequest();
      request.open('GET', chrome.runtime.getURL('owner-settings.local.json'), false);
      request.send();
      return request.status === 200 ? String(JSON.parse(request.responseText).apiKey || '') : '';
    } catch (_) { return ''; }
  }
  const DEFAULT_CHAT_URL = 'https://script.google.com/macros/s/AKfycbwrmqrKYUXLJkH75V4DQrZAb_fxOWY2rpihUQ8ReyAiMA7AaoAEVyJxJUIPzdYttWaB/exec';
  let _teamSyncCfg = { member: IS_TEAM_BUILD ? '' : `${_SIG_OWNER} (Owner)`, url: DEFAULT_CHAT_URL, secret: '', productSync: true };

  async function getLicAccess() {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(['zhLicState'], (res) => {
          const st = (res && res.zhLicState) || {};
          resolve({ active: Boolean(st.active), deviceId: String(st.deviceId || '') });
        });
      } catch (_) {
        resolve({ active: !IS_TEAM_BUILD, deviceId: '' });
      }
    });
  }

  let protocolReady = false;
  async function teamRequest(action, fields = {}) {
    if ((_teamSyncCfg.url || '').trim() !== DEFAULT_CHAT_URL) throw Error('Use the configured team deployment URL');
    if (!protocolReady) {
      const url = new URL(DEFAULT_CHAT_URL);
      url.searchParams.set('action','chat_protocol');
      if (_teamSyncCfg.secret) url.searchParams.set('secret',_teamSyncCfg.secret);
      const info = await (await fetch(url, {cache:'no-store'})).json();
      if (info.protocol !== 2) throw Error('Owner must update the existing Apps Script deployment');
      protocolReady = true;
    }
    const auth = {};
    if (IS_TEAM_BUILD) {
      if (!(await getLicAccess()).active) throw Error('Activate your license first');
      const local = await chrome.storage.local.get('zhLicCode');
      auth.licenseCode = local.zhLicCode || (await chrome.storage.sync.get('zhLicCode')).zhLicCode;
    } else { auth.ownerKey = OWNER_API_KEY; }
    const res = await fetch(DEFAULT_CHAT_URL, {method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},
      body:JSON.stringify({...fields,...auth,action,protocol:2,secret:_teamSyncCfg.secret || ''})});
    const result = await res.json();
    if (!res.ok || !result.ok || result.protocol !== 2) throw Error(result.error || 'Team sheet request failed');
    return result;
  }

  async function loadTeamSyncConfig() {
    try {
      if (!chrome?.storage?.local) return _teamSyncCfg;
      const res = await chrome.storage.local.get([TEAM_SYNC_KEY, 'zhLicState']);
      if (res && res[TEAM_SYNC_KEY]) {
        _teamSyncCfg = { ..._teamSyncCfg, ...res[TEAM_SYNC_KEY] };
      }
      if (!_teamSyncCfg.url) {
        _teamSyncCfg.url = DEFAULT_CHAT_URL;
      }
      const licName = res?.zhLicState?.active && res?.zhLicState?.memberName ? String(res.zhLicState.memberName).trim() : '';
      if (licName) {
        _teamSyncCfg.member = licName;
      } else if (!IS_TEAM_BUILD && !_teamSyncCfg.member) {
        _teamSyncCfg.member = `${_SIG_OWNER} (Owner)`;
      }
    } catch (_) {}
    return _teamSyncCfg;
  }

  async function saveTeamSyncConfig(patch) {
    _teamSyncCfg = { ..._teamSyncCfg, ...patch };
    try {
      if (chrome?.storage?.local) {
        await chrome.storage.local.set({ [TEAM_SYNC_KEY]: _teamSyncCfg });
      }
    } catch (_) {}
    updateTeamSyncStatusUI();
  }

  function updateTeamSyncStatusUI() {
    const statusEl = document.getElementById('teamSyncStatus');
    if (!statusEl) return;
    if (!_teamSyncCfg.url) {
      statusEl.textContent = 'Not configured';
      statusEl.style.color = 'var(--ink-3)';
    } else if (!_teamSyncCfg.member) {
      statusEl.textContent = 'Enter Member Name';
      statusEl.style.color = 'var(--warn)';
    } else {
      statusEl.textContent = `Ready as ${_teamSyncCfg.member} ✓`;
      statusEl.style.color = 'var(--ok)';
    }
  }

  async function syncListedProductsToSheet(rows, status = 'listed') {
    if (!_teamSyncCfg.productSync || !_teamSyncCfg.url) return;
    if (!Array.isArray(rows) || !rows.length) return;
    for (let offset=0; offset<rows.length; offset+=40) {
      const items=rows.slice(offset,offset+40).filter(row=>row.store && row.url);
      if (items.length) await teamRequest('product_add',{items});
    }
  }

  async function initTeamSync() {
    await loadTeamSyncConfig();
    const memEl = document.getElementById('teamMemberName');
    const urlEl = document.getElementById('teamSyncUrl');
    const secEl = document.getElementById('teamSyncSecret');
    const prodSyncEl = document.getElementById('teamProductSyncEnabled');
    const testBtn = document.getElementById('teamSyncTestBtn');
    const copyScriptBtn = document.getElementById('teamChatCopyScriptBtn');

    if (prodSyncEl) {
      prodSyncEl.checked = _teamSyncCfg.productSync !== false;
      prodSyncEl.onchange = () => saveTeamSyncConfig({ productSync: prodSyncEl.checked });
    }

    if (copyScriptBtn) {
      copyScriptBtn.onclick = async () => {
        const script = await (await fetch(chrome.runtime.getURL('team_apps_script.gs'))).text();
        const ok = await copyTextToClipboard(script);
        showToast(ok ? 'Chat script copied! Paste in Extensions → Apps Script ✓' : 'Copy failed', ok ? 'ok' : 'err');
      };
    }

    if (memEl) {
      memEl.value = _teamSyncCfg.member || '';
      memEl.onchange = () => saveTeamSyncConfig({ member: memEl.value.trim() });
    }
    try {
      chrome?.storage?.onChanged?.addListener(async (changes, area) => {
        if (area === 'local' && changes.zhLicState?.newValue?.memberName) {
          const licName = String(changes.zhLicState.newValue.memberName).trim();
          if (licName) {
            saveTeamSyncConfig({ member: licName });
            if (memEl) memEl.value = licName;
          }
        }
      });
    } catch (_) {}
    window.addEventListener('zh-listed-products', event => {
      syncListedProductsToSheet(event.detail).catch(err=>showToast(String(err.message || err),'err'));
    });
    if (urlEl) {
      urlEl.value = _teamSyncCfg.url || '';
      urlEl.onchange = () => saveTeamSyncConfig({ url: urlEl.value.trim() });
    }
    if (secEl) {
      secEl.value = _teamSyncCfg.secret || '';
      secEl.onchange = () => saveTeamSyncConfig({ secret: secEl.value });
    }
    updateTeamSyncStatusUI();

    if (testBtn) {
      testBtn.onclick = async () => {
        const url = (urlEl?.value || '').trim();
        const member = (memEl?.value || '').trim();
        if (!/^https:\/\/script\.google\.com\//i.test(url)) {
          showToast('Valid Google Apps Script Web App URL paste karein!', 'warn');
          return;
        }
        await saveTeamSyncConfig({
          member: member || _teamSyncCfg.member,
          url,
          secret: secEl?.value || ''
        });
        testBtn.disabled = true;
        testBtn.textContent = 'Checking…';
        try {
          const data = await teamRequest('chat_list',{limit:1});
          showToast(data && data.ok ? 'Team Chat connected! ✓' : 'Connection failed — check secret/permissions', (data && data.ok) ? 'ok' : 'err');
        } catch (err) {
          showToast(String(err?.message || 'Connection failed — check Web App URL & permissions'), 'err');
        } finally {
          testBtn.disabled = false;
          testBtn.textContent = 'Test Chat';
        }
      };
    }
  }

  // ══════════════════════════════════════════════════════════════
  // 13. TEAM CHAT ENGINE (FREE GOOGLE SHEETS POLLING CHAT)
  // ══════════════════════════════════════════════════════════════
  function initTeamChat() {
    const chatBtn = document.getElementById('teamChatBtn');
    const modal = document.getElementById('teamChatModal');
    const closeBtn = document.getElementById('teamChatCloseBtn');
    const clearBtn = document.getElementById('teamChatClearBtn');
    const refreshBtn = document.getElementById('teamChatRefreshBtn');
    const msgList = document.getElementById('teamChatMessages');
    const inputEl = document.getElementById('teamChatInput');
    const sendBtn = document.getElementById('teamChatSendBtn');
    const shareBtn = document.getElementById('chatShareProductBtn');
    const attachPreview = document.getElementById('chatAttachmentPreview');
    const attachTitleEl = document.getElementById('chatAttachmentTitle');
    const attachClearBtn = document.getElementById('chatAttachmentClearBtn');
    const memberBadge = document.getElementById('chatMemberBadge');
    const unreadBadge = document.getElementById('teamChatUnread');
    if (!chatBtn || !modal || !msgList) return;

    let _chatMessages = [];
    let _teamMembers = [];
    let _lastSeenId = '';
    let _unreadCount = 0;
    let _pendingAttachment = null;
    let _pollTimer = null;
    let _clearedAtMs = 0;
    const CHAT_CLEAR_KEY = 'zhunter_chat_cleared_at';

    try {
      chrome?.storage?.local?.get(CHAT_CLEAR_KEY, (r) => {
        if (r && r[CHAT_CLEAR_KEY]) _clearedAtMs = Number(r[CHAT_CLEAR_KEY]) || 0;
      });
    } catch (_) {}

    function isModalOpen() {
      return !modal.classList.contains('hidden');
    }

    function updateUnreadUI() {
      if (!unreadBadge) return;
      if (_unreadCount > 0 && !isModalOpen()) {
        unreadBadge.textContent = _unreadCount > 99 ? '99+' : String(_unreadCount);
        unreadBadge.classList.remove('hidden');
      } else {
        unreadBadge.classList.add('hidden');
      }
    }

    function formatChatTime(iso) {
      if (!iso) return '';
      try {
        const d = new Date(iso);
        return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      } catch (_) {
        return '';
      }
    }

    function appendMemberWithRole(container, rawName) {
      container.textContent = '';
      const str = String(rawName || 'Member').trim();
      const isOwner = /\(owner\)$/i.test(str);
      const cleanName = str.replace(/\s*\(owner\)$/i, '').trim() || str;
      const nameEl = document.createElement('span');
      nameEl.textContent = cleanName;
      container.appendChild(nameEl);
      if (isOwner) {
        const badge = document.createElement('span');
        badge.className = 'zh-owner-tag';
        badge.textContent = 'OWNER';
        container.appendChild(badge);
      }
    }

    function getKnownMembers() {
      const set = new Set();
      _teamMembers.forEach(n => { const c = String(n || '').replace(/\s*\(owner\)$/i, '').trim(); if (c) set.add(c); });
      _chatMessages.forEach(m => { const c = String(m.member || '').replace(/\s*\(owner\)$/i, '').trim(); if (c) set.add(c); });
      return Array.from(set).sort((a, b) => a.localeCompare(b));
    }

    function appendMessageWithMentions(el, text) {
      el.textContent = '';
      const parts = String(text || '').split(/(@[A-Za-z0-9_.\-]+)/g);
      for (const part of parts) {
        if (/^@[A-Za-z0-9_.\-]+$/.test(part)) {
          const sp = document.createElement('span');
          sp.className = 'zh-mention-tag';
          sp.textContent = part;
          el.appendChild(sp);
        } else if (part) {
          el.appendChild(document.createTextNode(part));
        }
      }
    }

    function renderChatMessages() {
      if (memberBadge) {
        if (_teamSyncCfg.member) {
          appendMemberWithRole(memberBadge, _teamSyncCfg.member);
        } else {
          memberBadge.textContent = 'Set name in Settings';
        }
      }
      if (!_teamSyncCfg.url || !/^https:\/\/script\.google\.com\//i.test(_teamSyncCfg.url.trim())) {
        msgList.innerHTML = '';
        const empty = document.createElement('div');
        empty.className = 'zh-chat-empty';
        empty.textContent = 'Team Chat use karne ke liye Settings → Team Sync me Google Apps Script URL aur Member Name save karein.';
        msgList.appendChild(empty);
        return;
      }
      if (!_chatMessages.length) {
        msgList.innerHTML = '';
        const empty = document.createElement('div');
        empty.className = 'zh-chat-empty';
        empty.textContent = 'Abhi koi message nahi hai. Apni team ko pehla message bhejein!';
        msgList.appendChild(empty);
        return;
      }

      const wasAtBottom = (msgList.scrollHeight - msgList.scrollTop - msgList.clientHeight) < 40;
      msgList.innerHTML = '';
      const myName = (_teamSyncCfg.member || '').replace(/\s*\(owner\)$/i, '').trim().toLowerCase();

      for (const m of _chatMessages) {
        const senderClean = (m.member || '').replace(/\s*\(owner\)$/i, '').trim().toLowerCase();
        const isMine = myName && senderClean === myName;
        const mentionsMe = !isMine && myName && m.message && new RegExp('(?:^|\\s)@' + myName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:\\b|\\s|$)', 'i').test(m.message);
        const row = document.createElement('div');
        row.className = 'zh-chat-msg' + (isMine ? ' mine' : '') + (mentionsMe ? ' mentioned-me' : '');

        const meta = document.createElement('div');
        meta.className = 'zh-chat-meta';
        const sender = document.createElement('span');
        sender.className = 'zh-chat-sender';
        appendMemberWithRole(sender, m.member || 'Member');
        const time = document.createElement('span');
        time.textContent = formatChatTime(m.ts);
        meta.appendChild(sender);
        if (time.textContent) meta.appendChild(time);

        const bubble = document.createElement('div');
        bubble.className = 'zh-chat-bubble';
        bubble.title = 'Double-click to copy message';
        bubble.ondblclick = async () => {
          const copyVal = [m.message, m.productUrl].filter(Boolean).join('\n');
          if (copyVal && await copyTextToClipboard(copyVal)) {
            showToast('Message copied!', 'ok');
          }
        };
        if (m.message) {
          const txt = document.createElement('div');
          appendMessageWithMentions(txt, m.message);
          bubble.appendChild(txt);
        }
        if (m.productUrl) {
          const link = document.createElement('a');
          link.className = 'zh-chat-prod-link';
          link.href = m.productUrl;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = '🔗 ' + (m.productTitle || m.productUrl);
          bubble.appendChild(link);
        }

        row.appendChild(meta);
        row.appendChild(bubble);
        msgList.appendChild(row);
      }

      if (wasAtBottom || _chatMessages.length <= 15) {
        msgList.scrollTop = msgList.scrollHeight;
      }
    }

    async function fetchChatMessages({ silent = false } = {}) {
      if (!_teamSyncCfg.url || !/^https:\/\/script\.google\.com\//i.test(_teamSyncCfg.url.trim())) {
        if (!silent) renderChatMessages();
        return;
      }
      try {
        const lic = await getLicAccess();
        if (IS_TEAM_BUILD && !lic.active) {
          _chatMessages = [];
          if (!silent) renderChatMessages();
          return;
        }
        const data = await teamRequest('chat_list',{limit:60});
        if (data && data.revoked) {
          if (window.zhLicenseRefresh) window.zhLicenseRefresh();
          _chatMessages = [];
          if (!silent) renderChatMessages();
          return;
        }
        if (data && data.ok && Array.isArray(data.messages)) {
          if (Array.isArray(data.members)) _teamMembers = data.members;
          let prevLast = _lastSeenId;
          if (!prevLast) {
            try {
              const st = await chrome.storage.local.get('zhChatLastSeenId');
              if (st && st.zhChatLastSeenId) prevLast = st.zhChatLastSeenId;
            } catch (_) {}
          }
          _chatMessages = data.messages.filter(m => {
            if (!_clearedAtMs || !m.ts) return true;
            const t = Date.parse(m.ts);
            return Number.isNaN(t) || t > _clearedAtMs;
          });
          const newest = _chatMessages[_chatMessages.length - 1];
          if (newest && newest.id) {
            if (!isModalOpen() && prevLast && newest.id !== prevLast) {
              const prevIdx = _chatMessages.findIndex(x => x.id === prevLast);
              const delta = prevIdx >= 0 ? (_chatMessages.length - 1 - prevIdx) : 1;
              if (delta > 0) {
                _unreadCount += delta;
                const myName = (_teamSyncCfg.member || '').replace(/\s*\(owner\)$/i, '').trim().toLowerCase();
                const senderName = String(newest.member || '').replace(/\s*\(owner\)$/i, '').trim();
                if (senderName && senderName.toLowerCase() !== myName) {
                  const preview = newest.message ? newest.message.slice(0, 45) : (newest.productTitle ? 'Shared a product' : 'New message');
                  const isMentioned = myName && newest.message && new RegExp('(?:^|\\s)@' + myName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:\\b|\\s|$)', 'i').test(newest.message);
                  showToast(`${isMentioned ? '🔔 ' + senderName + ' mentioned you' : '💬 ' + senderName}: ${preview}`, 'ok');
                }
              }
            }
            _lastSeenId = newest.id;
            try { chrome.storage.local.set({ zhChatLastSeenId: newest.id }); } catch (_) {}
          }
          if (isModalOpen()) {
            _unreadCount = 0;
            renderChatMessages();
          }
          updateUnreadUI();
        }
      } catch (err) {
        if (!silent) showToast(String(err.message || err),'err');
      }
    }

    async function sendChatMessage() {
      const text = (inputEl?.value || '').trim();
      if (!text && !_pendingAttachment) return;
      if (!_teamSyncCfg.url || !/^https:\/\/script\.google\.com\//i.test(_teamSyncCfg.url.trim())) {
        showToast('Pehle Settings → Team Sync me Web App URL save karein!', 'warn');
        return;
      }
      const attachment = _pendingAttachment;
      const lic = await getLicAccess();
      if (IS_TEAM_BUILD && !lic.active) {
        showToast('License locked/revoked — Team Chat band hai', 'err');
        return;
      }

      // Optimistic instant UI update (<10ms)
      const tmpId = 'tmp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
      _chatMessages.push({
        id: tmpId,
        ts: new Date().toISOString(),
        member: _teamSyncCfg.member || 'Me',
        message: text,
        productTitle: attachment?.title || '',
        productUrl: attachment?.url || ''
      });
      if (inputEl) inputEl.value = '';
      if (_pendingAttachment === attachment) {
        _pendingAttachment = null;
        attachPreview?.classList.add('hidden');
      }
      renderChatMessages();
      if (msgList) msgList.scrollTop = msgList.scrollHeight;
      inputEl?.focus();

      try {
        await teamRequest('chat_send', { message: text, productId: attachment?.id || '' });
        fetchChatMessages({ silent: true });
      } catch (err) {
        _chatMessages = _chatMessages.filter(m => m.id !== tmpId);
        renderChatMessages();
        showToast(String(err?.message || 'Message send failed — check connection/URL'), 'err');
      }
    }

    async function openChatModal() {
      await loadTeamSyncConfig();
      if (IS_TEAM_BUILD && !(await getLicAccess()).active) {
        showToast("Activate your license in Settings to open Team Chat.", "warn");
        return;
      }
      modal.classList.remove('hidden');
      modal.setAttribute('aria-hidden', 'false');
      _unreadCount = 0;
      updateUnreadUI();
      renderChatMessages();
      fetchChatMessages();
      clearInterval(_pollTimer);
      _pollTimer = setInterval(() => {
        if (isModalOpen()) fetchChatMessages({ silent: true });
      }, 4000);
      setTimeout(() => inputEl?.focus(), 60);
    }

    function closeChatModal() {
      modal.classList.add('hidden');
      modal.setAttribute('aria-hidden', 'true');
      clearInterval(_pollTimer);
      _pollTimer = null;
    }

    chatBtn.addEventListener('click', openChatModal);
    closeBtn?.addEventListener('click', closeChatModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeChatModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isModalOpen()) closeChatModal();
    });
    refreshBtn?.addEventListener('click', () => fetchChatMessages());
    clearBtn?.addEventListener('click', async () => {
      _clearedAtMs = Date.now();
      _chatMessages = [];
      _unreadCount = 0;
      updateUnreadUI();
      try {
        await chrome?.storage?.local?.set({ [CHAT_CLEAR_KEY]: _clearedAtMs });
      } catch (_) {}
      renderChatMessages();

      if (!IS_TEAM_BUILD && _teamSyncCfg.url && window.confirm('Clear chat history for EVERYONE on the team sheet as well? (Cancel = New Chat only on your screen)')) {
        try {
          await fetch(_teamSyncCfg.url.trim(), {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ action: 'chat_clear', secret: _teamSyncCfg.secret || '', ownerKey: OWNER_API_KEY })
          });
          showToast('Chat cleared for everyone ✓', 'ok');
          return;
        } catch (_) {}
      }
      showToast('New chat started ✓', 'ok');
    });
    // ── Listed Products Browser inside Team Chat ──
    const prodBtn = document.getElementById('teamChatProductsBtn');
    const prodPanel = document.getElementById('teamProductsPanel');
    const prodListEl = document.getElementById('teamProdList');
    const prodSearchEl = document.getElementById('teamProdSearch');
    const prodMemberSel = document.getElementById('teamProdMemberFilter');
    const prodStoreSel = document.getElementById('teamProdStoreFilter');
    const chatFoot = modal.querySelector('.zh-chat-foot');
    let _loadedProducts = [];
    let _showingProducts = false;

    function renderListedProducts() {
      if (!prodListEl) return;
      const q = (prodSearchEl?.value || '').trim().toLowerCase();
      const memFilter = prodMemberSel?.value || 'all';
      const storeFilter = prodStoreSel?.value || 'all';

      const filtered = _loadedProducts.filter(p => {
        if (memFilter !== 'all' && (p.member || '').toLowerCase() !== memFilter) return false;
        if (storeFilter !== 'all' && (p.store || '').toLowerCase() !== storeFilter) return false;
        if (q && !(p.title || '').toLowerCase().includes(q) && !(p.store || '').toLowerCase().includes(q) && !(p.member || '').toLowerCase().includes(q)) return false;
        return true;
      });

      prodListEl.innerHTML = '';
      if (!filtered.length) {
        const empty = document.createElement('div');
        empty.className = 'zh-chat-empty';
        empty.textContent = IS_TEAM_BUILD
          ? 'Aapki koi listed product abhi tak sync nahi hui. Product hunt/export karne par yahan dikhegi!'
          : 'Koi listed product nahi mili.';
        prodListEl.appendChild(empty);
        return;
      }

      for (const p of filtered) {
        const row = document.createElement('div');
        row.className = 'zh-prod-row';
        if (p.image) {
          const img = document.createElement('img');
          img.className = 'zh-prod-thumb';
          img.src = p.image;
          img.alt = '';
          row.appendChild(img);
        }
        const info = document.createElement('div');
        info.className = 'zh-prod-info';
        const title = document.createElement('div');
        title.className = 'zh-prod-title';
        title.textContent = p.title || p.url || 'Product';
        const meta = document.createElement('div');
        meta.className = 'zh-prod-meta';
        const storeBadge = document.createElement('span');
        storeBadge.className = 'zh-prod-badge';
        storeBadge.textContent = p.store || 'store';
        meta.appendChild(storeBadge);
        if (!IS_TEAM_BUILD && p.member) {
          const memSpan = document.createElement('span');
          memSpan.textContent = p.member;
          meta.appendChild(memSpan);
        }
        if (p.price) {
          const priceSpan = document.createElement('span');
          priceSpan.textContent = p.price;
          meta.appendChild(priceSpan);
        }
        info.appendChild(title);
        info.appendChild(meta);
        row.appendChild(info);

        const shareProdBtn = document.createElement('button');
        shareProdBtn.type = 'button';
        shareProdBtn.className = 'btn btn-primary btn-xs';
        shareProdBtn.textContent = 'Share';
        shareProdBtn.onclick = () => {
          _pendingAttachment = { id:p.id, title: p.title || p.url, url: p.url };
          if (attachTitleEl) attachTitleEl.textContent = '📎 ' + _pendingAttachment.title;
          attachPreview?.classList.remove('hidden');
          toggleProductsView(false);
          inputEl?.focus();
        };
        row.appendChild(shareProdBtn);
        prodListEl.appendChild(row);
      }
    }

    async function fetchListedProducts() {
      if (!prodListEl || !_teamSyncCfg.url) return;
      const lic = await getLicAccess();
      if (IS_TEAM_BUILD && !lic.active) {
        prodListEl.innerHTML = '<div class="zh-chat-empty">Activation code expire ya locked hai.</div>';
        return;
      }
      prodListEl.innerHTML = '<div class="zh-chat-empty">Loading listed products…</div>';
      try {
        const data = await teamRequest('product_list');
        if (data && data.revoked) {
          if (window.zhLicenseRefresh) window.zhLicenseRefresh();
          prodListEl.innerHTML = '<div class="zh-chat-empty">Activation code expire ya locked hai.</div>';
          return;
        }
        if (data && data.ok && Array.isArray(data.products)) {
          _loadedProducts = data.products;
          if (prodMemberSel) {
            if (data.isOwner && !IS_TEAM_BUILD) {
              const members = Array.from(new Set(_loadedProducts.map(x => x.member).filter(Boolean)));
              prodMemberSel.innerHTML = '<option value="all">All members</option>';
              members.forEach(m => {
                const o = document.createElement('option');
                o.value = m.toLowerCase();
                o.textContent = m;
                prodMemberSel.appendChild(o);
              });
              prodMemberSel.classList.remove('hidden');
            } else {
              prodMemberSel.classList.add('hidden');
            }
          }
          if (prodStoreSel) {
            const stores = Array.from(new Set(_loadedProducts.map(x => x.store).filter(Boolean)));
            prodStoreSel.innerHTML = '<option value="all">All stores</option>';
            stores.forEach(s => {
              const o = document.createElement('option');
              o.value = s.toLowerCase();
              o.textContent = s;
              prodStoreSel.appendChild(o);
            });
          }
          renderListedProducts();
        }
      } catch (_) {
        prodListEl.innerHTML = '<div class="zh-chat-empty">Could not load products.</div>';
      }
    }

    function toggleProductsView(show) {
      _showingProducts = show !== undefined ? show : !_showingProducts;
      if (prodPanel) prodPanel.classList.toggle('hidden', !_showingProducts);
      msgList.classList.toggle('hidden', _showingProducts);
      if (chatFoot) chatFoot.classList.toggle('hidden', _showingProducts);
      if (prodBtn) prodBtn.textContent = _showingProducts ? '💬 Chat' : '📦 Products';
      if (_showingProducts) fetchListedProducts();
    }

    prodBtn?.addEventListener('click', () => toggleProductsView());
    prodSearchEl?.addEventListener('input', renderListedProducts);
    prodMemberSel?.addEventListener('change', renderListedProducts);
    prodStoreSel?.addEventListener('change', renderListedProducts);

    // ── @Mention Autocomplete Popup ──
    let mentionPop = null;
    let _mentionItems = [];
    let _mentionIdx = 0;
    let _mentionMatch = null;
    if (chatFoot && chatFoot.parentNode && inputEl) {
      mentionPop = document.createElement('div');
      mentionPop.className = 'zh-mention-pop hidden';
      chatFoot.parentNode.insertBefore(mentionPop, chatFoot);
    }

    function hideMentionPop() {
      _mentionMatch = null;
      _mentionItems = [];
      if (mentionPop) mentionPop.classList.add('hidden');
    }

    function insertMention(name) {
      if (!inputEl || !_mentionMatch) return;
      const val = inputEl.value;
      const before = val.slice(0, _mentionMatch.start);
      const after = val.slice(_mentionMatch.end);
      const token = '@' + name.replace(/\s+/g, '_') + ' ';
      inputEl.value = before + token + after;
      const pos = before.length + token.length;
      inputEl.setSelectionRange(pos, pos);
      hideMentionPop();
      inputEl.focus();
    }

    function renderMentionPop() {
      if (!mentionPop || !_mentionItems.length) { hideMentionPop(); return; }
      mentionPop.textContent = '';
      _mentionItems.forEach((name, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'zh-mention-item' + (idx === _mentionIdx ? ' active' : '');
        btn.textContent = '@' + name;
        btn.addEventListener('mousedown', (e) => {
          e.preventDefault();
          insertMention(name);
        });
        mentionPop.appendChild(btn);
      });
      mentionPop.classList.remove('hidden');
    }

    function updateMentionFromInput() {
      if (!inputEl) return;
      const pos = inputEl.selectionStart ?? inputEl.value.length;
      const before = inputEl.value.slice(0, pos);
      const m = /(?:^|\s)@([^\s@]{0,24})$/.exec(before);
      if (!m) { hideMentionPop(); return; }
      const q = m[1].toLowerCase();
      const myName = (_teamSyncCfg.member || '').replace(/\s*\(owner\)$/i, '').trim().toLowerCase();
      const all = getKnownMembers();
      const filtered = all.filter(n => n.toLowerCase().includes(q) && (all.length === 1 || n.toLowerCase() !== myName));
      if (!filtered.length) { hideMentionPop(); return; }
      _mentionMatch = { start: pos - m[1].length - 1, end: pos };
      _mentionItems = filtered.slice(0, 8);
      _mentionIdx = 0;
      renderMentionPop();
    }
    inputEl?.addEventListener('input', updateMentionFromInput);
    inputEl?.addEventListener('keyup', (e) => {
      if (['ArrowUp', 'ArrowDown', 'Enter', 'Tab', 'Escape'].includes(e.key)) return;
      updateMentionFromInput();
    });
    inputEl?.addEventListener('click', updateMentionFromInput);

    sendBtn?.addEventListener('click', () => { hideMentionPop(); sendChatMessage(); });
    inputEl?.addEventListener('keydown', (e) => {
      if (mentionPop && !mentionPop.classList.contains('hidden') && _mentionItems.length) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          _mentionIdx = (_mentionIdx + 1) % _mentionItems.length;
          renderMentionPop();
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          _mentionIdx = (_mentionIdx - 1 + _mentionItems.length) % _mentionItems.length;
          renderMentionPop();
          return;
        }
        if (e.key === 'Enter' || e.key === 'Tab') {
          e.preventDefault();
          insertMention(_mentionItems[_mentionIdx]);
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          hideMentionPop();
          return;
        }
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendChatMessage();
      }
    });

    shareBtn?.addEventListener('click', () => toggleProductsView(true));

    attachClearBtn?.addEventListener('click', () => {
      _pendingAttachment = null;
      attachPreview?.classList.add('hidden');
    });

    // Background unread check every 8s when Chat URL is configured
    setTimeout(() => {
      if (_teamSyncCfg.url) fetchChatMessages({ silent: true });
    }, 1500);
    setInterval(() => {
      if (!isModalOpen() && _teamSyncCfg.url && document.visibilityState === 'visible') {
        fetchChatMessages({ silent: true });
      }
    }, 8000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && !isModalOpen() && _teamSyncCfg.url) {
        fetchChatMessages({ silent: true });
      }
    });
  }

  function initOwnerLicenseManager() {
    if (IS_TEAM_BUILD) return;
    const body = document.querySelector('#tab-settings .body');
    if (!body || document.getElementById('zhOwnerLicenseCard')) return;

    const lbl = document.createElement('span');
    lbl.className = 'lbl settings-lbl zh-owner-only';
    lbl.innerHTML = '<svg class="i i-xs" viewBox="0 0 24 24"><path d="M12 2l7 4v6c0 5-3.5 9-7 10-3.5-1-7-5-7-10V6l7-4z"/></svg> Owner · Manage Team Licenses';

    const card = document.createElement('div');
    card.className = 'set zh-owner-only zh-owner-lic-card';
    card.id = 'zhOwnerLicenseCard';

    const topRow = document.createElement('div');
    topRow.className = 'it';
    const topLeft = document.createElement('div');
    topLeft.className = 'l';
    const topB = document.createElement('b');
    topB.textContent = 'Remote License Control';
    const topSub = document.createElement('span');
    topSub.textContent = 'Kisi bhi member ka license revoke ya expiry date kam/expire karein';
    topLeft.append(topB, topSub);
    const refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = 'btn btn-ghost btn-xs';
    refreshBtn.textContent = 'Refresh List';
    topRow.append(topLeft, refreshBtn);

    const formRow = document.createElement('div');
    formRow.className = 'it zh-lic-it-col';
    const devInp = document.createElement('input');
    devInp.type = 'text';
    devInp.className = 'inp';
    devInp.placeholder = 'Device ID (e.g. R35C-G3CR-WBGR-X7BH)';
    const metaGrid = document.createElement('div');
    metaGrid.className = 'zh-owner-lic-grid';
    const nameInp = document.createElement('input');
    nameInp.type = 'text';
    nameInp.className = 'inp';
    nameInp.placeholder = 'Member Name (optional)';
    const dateInp = document.createElement('input');
    dateInp.type = 'date';
    dateInp.className = 'inp';
    dateInp.title = 'Override Expiry Date (optional)';
    metaGrid.append(nameInp, dateInp);

    const btnRow = document.createElement('div');
    btnRow.className = 'zh-owner-lic-btns';
    const revokeBtn = document.createElement('button');
    revokeBtn.type = 'button';
    revokeBtn.className = 'btn btn-danger btn-xs';
    revokeBtn.textContent = 'Revoke / Remove';
    const setExpBtn = document.createElement('button');
    setExpBtn.type = 'button';
    setExpBtn.className = 'btn btn-ghost btn-xs';
    setExpBtn.textContent = 'Set Expiry';
    const restoreBtn = document.createElement('button');
    restoreBtn.type = 'button';
    restoreBtn.className = 'btn btn-primary btn-xs';
    restoreBtn.textContent = 'Activate';
    btnRow.append(revokeBtn, setExpBtn, restoreBtn);
    formRow.append(devInp, metaGrid, btnRow);

    const listWrap = document.createElement('div');
    listWrap.className = 'it zh-lic-it-col zh-owner-lic-list';
    listWrap.textContent = 'Click "Refresh List" to load team devices.';

    card.append(topRow, formRow, listWrap);

    const licCard = document.getElementById('zhLicenseCard');
    if (licCard && licCard.nextSibling) {
      body.insertBefore(card, licCard.nextSibling);
      body.insertBefore(lbl, card);
    } else {
      body.prepend(lbl, card);
    }

    async function sendLicenseAction(payload) {
      const url = _teamSyncCfg.url || DEFAULT_CHAT_URL;
      if (!url) { showToast('Team Sheet URL configured nahi hai', 'err'); return null; }
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'license_set',
          secret: _teamSyncCfg.secret || '',
          ownerKey: OWNER_API_KEY,
          ...payload
        })
      });
      return res.json();
    }

    function yesterdayIso() {
      const d = new Date(Date.now() - 86400000);
      return d.toISOString().slice(0, 10);
    }

    async function loadLicenses() {
      const url = _teamSyncCfg.url || DEFAULT_CHAT_URL;
      if (!url) return;
      refreshBtn.disabled = true;
      refreshBtn.textContent = 'Loading…';
      try {
        const u = new URL(url);
        u.searchParams.set('action', 'license_list');
        u.searchParams.set('ownerKey', OWNER_API_KEY);
        if (_teamSyncCfg.secret) u.searchParams.set('secret', _teamSyncCfg.secret);
        const res = await fetch(u.toString());
        const data = await res.json();
        if (!data || !data.ok) {
          listWrap.textContent = (data && data.error) ? data.error : 'Failed to load licenses (Code.gs update karein).';
          return;
        }
        const items = data.licenses || [];
        listWrap.textContent = '';
        if (!items.length) {
          const empty = document.createElement('span');
          empty.className = 'hint';
          empty.textContent = 'Abhi tak koi member device register nahi hui.';
          listWrap.append(empty);
          return;
        }
        const today = new Date().toISOString().slice(0, 10);
        items.forEach(item => {
          const row = document.createElement('div');
          row.className = 'zh-owner-lic-row';

          const info = document.createElement('div');
          info.className = 'zh-owner-lic-info';
          const titleLine = document.createElement('div');
          titleLine.className = 'zh-owner-lic-name';
          const strong = document.createElement('strong');
          strong.textContent = item.memberName || 'Unnamed';
          const isRevoked = item.status === 'revoked';
          const isExpired = !isRevoked && item.overrideExpiry && item.overrideExpiry < today;
          const badge = document.createElement('span');
          badge.className = 'zh-lic-pill ' + (isRevoked || isExpired ? 'locked' : 'ok');
          badge.textContent = isRevoked ? 'Revoked' : (isExpired ? 'Expired' : 'Active');
          titleLine.append(strong, badge);

          const meta = document.createElement('div');
          meta.className = 'zh-owner-lic-meta';
          const expText = item.overrideExpiry ? `Override: ${item.overrideExpiry}` : (item.note || 'Code expiry');
          meta.textContent = `${item.deviceId} · ${expText}`;
          info.append(titleLine, meta);

          const acts = document.createElement('div');
          acts.className = 'zh-owner-lic-acts';
          const toggleBtn = document.createElement('button');
          toggleBtn.type = 'button';
          toggleBtn.className = isRevoked ? 'btn btn-primary btn-xs' : 'btn btn-danger btn-xs';
          toggleBtn.textContent = isRevoked ? 'Restore' : 'Revoke';
          toggleBtn.addEventListener('click', async () => {
            toggleBtn.disabled = true;
            const r = await sendLicenseAction({
              deviceId: item.deviceId,
              memberName: item.memberName,
              status: isRevoked ? 'active' : 'revoked',
              overrideExpiry: isRevoked ? '' : item.overrideExpiry
            });
            if (r && r.ok) {
              showToast(isRevoked ? `${item.deviceId} restored ✓` : `${item.deviceId} revoked ✓`, 'ok');
              if (window.zhLicenseRefresh) window.zhLicenseRefresh();
              loadLicenses();
            } else {
              toggleBtn.disabled = false;
              showToast((r && r.error) || 'Update failed', 'err');
            }
          });

          const expNowBtn = document.createElement('button');
          expNowBtn.type = 'button';
          expNowBtn.className = 'btn btn-ghost btn-xs';
          expNowBtn.textContent = 'Expire Now';
          expNowBtn.addEventListener('click', async () => {
            expNowBtn.disabled = true;
            const r = await sendLicenseAction({
              deviceId: item.deviceId,
              memberName: item.memberName,
              status: 'active',
              overrideExpiry: yesterdayIso()
            });
            if (r && r.ok) {
              showToast(`${item.deviceId} expired ✓`, 'ok');
              if (window.zhLicenseRefresh) window.zhLicenseRefresh();
              loadLicenses();
            } else {
              expNowBtn.disabled = false;
              showToast((r && r.error) || 'Update failed', 'err');
            }
          });

          acts.append(toggleBtn, expNowBtn);
          row.append(info, acts);
          listWrap.append(row);
        });
      } catch (e) {
        listWrap.textContent = 'Error loading licenses.';
      } finally {
        refreshBtn.disabled = false;
        refreshBtn.textContent = 'Refresh List';
      }
    }

    refreshBtn.addEventListener('click', loadLicenses);
    revokeBtn.addEventListener('click', async () => {
      const id = devInp.value.trim().toUpperCase();
      if (!id) { showToast('Device ID likhein', 'err'); return; }
      const r = await sendLicenseAction({ deviceId: id, memberName: nameInp.value.trim(), status: 'revoked', overrideExpiry: '' });
      if (r && r.ok) { showToast(`${id} revoked ✓`, 'ok'); loadLicenses(); }
      else showToast((r && r.error) || 'Failed', 'err');
    });
    setExpBtn.addEventListener('click', async () => {
      const id = devInp.value.trim().toUpperCase();
      const dt = dateInp.value.trim();
      if (!id || !dt) { showToast('Device ID aur Date dono select karein', 'err'); return; }
      const r = await sendLicenseAction({ deviceId: id, memberName: nameInp.value.trim(), status: 'active', overrideExpiry: dt });
      if (r && r.ok) { showToast(`${id} expiry set to ${dt} ✓`, 'ok'); loadLicenses(); }
      else showToast((r && r.error) || 'Failed', 'err');
    });
    restoreBtn.addEventListener('click', async () => {
      const id = devInp.value.trim().toUpperCase();
      if (!id) { showToast('Device ID likhein', 'err'); return; }
      const r = await sendLicenseAction({ deviceId: id, memberName: nameInp.value.trim(), status: 'active', overrideExpiry: '' });
      if (r && r.ok) { showToast(`${id} activated ✓`, 'ok'); loadLicenses(); }
      else showToast((r && r.error) || 'Failed', 'err');
    });
  }

  function initCollapsibleSettings() {
    const body = document.querySelector('#tab-settings .body');
    if (!body) return;
    const apply = () => {
      const labels = Array.from(body.children).filter(el =>
        el.classList.contains('settings-lbl') || el.classList.contains('sec-lbl')
      );
      labels.forEach((lbl, idx) => {
        if (lbl.dataset.zhAcc === '1') return;
        const card = lbl.nextElementSibling;
        if (!card || !(card.classList.contains('set') || card.classList.contains('card') || card.id === 'teamSyncCard' || card.id === 'zhLicenseCard')) return;
        lbl.dataset.zhAcc = '1';
        lbl.classList.add('zh-acc-head');
        lbl.setAttribute('role', 'button');
        lbl.setAttribute('tabindex', '0');

        const chev = document.createElement('span');
        chev.className = 'zh-acc-chev';
        chev.textContent = '▾';
        lbl.appendChild(chev);

        const isLicense = card.id === 'zhLicenseCard';
        const collapsed = !isLicense;
        lbl.classList.toggle('collapsed', collapsed);
        card.classList.toggle('zh-acc-collapsed', collapsed);
        lbl.setAttribute('aria-expanded', String(!collapsed));

        const toggle = () => {
          const next = !card.classList.contains('zh-acc-collapsed');
          card.classList.toggle('zh-acc-collapsed', next);
          lbl.classList.toggle('collapsed', next);
          lbl.setAttribute('aria-expanded', String(!next));
        };
        lbl.addEventListener('click', toggle);
        lbl.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
        });
      });
    };
    apply();
    new MutationObserver(apply).observe(body, { childList: true });
  }

  function initHuntCountingAndNumbering() {
    const tabsList = document.getElementById('bulkTabsList');
    const queueList = document.getElementById('bulkQueueList');
    const statTabs = document.getElementById('bulkStatTabs');
    const statDone = document.getElementById('bulkStatDone');
    const statFail = document.getElementById('bulkStatFail');
    const progModal = document.getElementById('bulkProgressModal');

    let tabsPill = document.getElementById('zhBulkLiveCount');
    if (!tabsPill && tabsList) {
      const head = document.querySelector('#bulkTabsView .card-head .lbl');
      if (head) {
        tabsPill = document.createElement('span');
        tabsPill.id = 'zhBulkLiveCount';
        tabsPill.className = 'zh-live-count-pill';
        head.appendChild(tabsPill);
      }
    }

    let queuePill = document.getElementById('zhQueueLiveCount');
    if (!queuePill && queueList) {
      const head = document.querySelector('#bulkQueueView .card-head .lbl');
      if (head) {
        queuePill = document.createElement('span');
        queuePill.id = 'zhQueueLiveCount';
        queuePill.className = 'zh-live-count-pill';
        head.appendChild(queuePill);
      }
    }

    let _busy = false;
    function refreshCountsAndNumbers() {
      if (_busy) return;
      _busy = true;
      try {
        const numberRows = (container) => {
          if (!container) return 0;
          const rows = Array.from(container.children).filter(el =>
            !el.classList.contains('empty') && !el.classList.contains('skel')
          );
          rows.forEach((row, i) => {
            row.classList.add('zh-numbered-row');
            let badge = row.querySelector(':scope > .zh-link-num');
            if (!badge) {
              badge = document.createElement('span');
              badge.className = 'zh-link-num';
              row.prepend(badge);
            }
            const label = String(i + 1);
            if (badge.textContent !== label) badge.textContent = label;
          });
          return rows.length;
        };

        const tabRowsCount = numberRows(tabsList);
        const queueRowsCount = numberRows(queueList);

        const totalTabs = Number(statTabs?.textContent || 0) || tabRowsCount;
        const done = Number(statDone?.textContent || 0);
        const fail = Number(statFail?.textContent || 0);
        const hunting = Boolean(progModal && !progModal.classList.contains('hidden'));

        if (tabsPill) {
          if (hunting && totalTabs > 0) {
            tabsPill.textContent = `⚡ Hunting ${done + fail}/${totalTabs}`;
            tabsPill.classList.add('is-hunting');
          } else if (done + fail > 0 && totalTabs > 0) {
            tabsPill.textContent = `${totalTabs} links · ${done} done`;
            tabsPill.classList.remove('is-hunting');
          } else {
            tabsPill.textContent = `${totalTabs} ${totalTabs === 1 ? 'link' : 'links'}`;
            tabsPill.classList.remove('is-hunting');
          }
        }

        if (queuePill) {
          queuePill.textContent = `${queueRowsCount} ${queueRowsCount === 1 ? 'link' : 'links'}`;
        }
      } finally {
        _busy = false;
      }
    }

    refreshCountsAndNumbers();
    const obs = new MutationObserver(() => refreshCountsAndNumbers());
    [tabsList, queueList, statTabs, statDone, statFail].forEach(el => {
      if (el) obs.observe(el, { childList: true, characterData: true, subtree: true });
    });
    if (progModal) {
      obs.observe(progModal, { attributes: true, attributeFilter: ['class'] });
    }
  }

  function initAll() {
    ensureDefaultLightTheme();
    enforceSignatureIntegrity();
    syncThemeToggleIcon();
    enforceTemuButtonRemoval();
    initBulkEmptyQuickPaste();
    initTemuReviewEnhancements();
    initExportProtection();
    initEditModalEnhancements();
    initStepperModalEnhancements();
    initLightboxEnhancements();
    initAiStudioLaunchers();
    initLifecycleFlush();
    initTeamSync();
    initTeamChat();
    initOwnerLicenseManager();
    initCollapsibleSettings();
    initHuntCountingAndNumbering();

    const themeBtn = document.getElementById('themeToggleBtn');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        setTimeout(syncThemeToggleIcon, 0);
        setTimeout(syncThemeToggleIcon, 60);
      });
      new MutationObserver(() => syncThemeToggleIcon()).observe(themeBtn, { childList: true, attributes: true });
    }

    const observer = new MutationObserver(() => {
      enforceSignatureIntegrity();
      syncThemeToggleIcon();
      enforceTemuButtonRemoval();
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-watermark', 'data-owner'] });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    initAll();
  }

})();
