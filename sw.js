/* Zhunter Arise service worker entry: the main background plus the Google Sheet sourcing helper. */
try { importScripts('background.js'); } catch (e) { console.error('[Zhunter] background.js failed to load', e); }
try { importScripts('sourcing_bg.js'); } catch (e) { console.error('[Zhunter] sourcing_bg.js failed to load', e); }
