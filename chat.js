/**
 * Zhunter Arise — Chat bridge.
 *
 * There is now ONE chat: the built-in Team Chat (header button #teamChatBtn / #teamChatModal).
 * The older separate "sourcing chat" overlay has been removed. This small bridge just makes the
 * Settings → Team Chat → "Open sourcing chat" button (#zcOpenBtn) open that same Team Chat, so
 * both entry points lead to the one chat.
 */
(function () {
  'use strict';

  function openTeamChat() {
    const t = document.getElementById('teamChatBtn');
    if (t) { t.click(); return true; }
    return false;
  }

  function wire() {
    const z = document.getElementById('zcOpenBtn');
    if (!z || z.dataset.zcBridged) return;
    z.dataset.zcBridged = '1';
    z.textContent = 'Open Team Chat';
    // keep the unread badge span the app updates, if present
    z.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openTeamChat();
    });
  }

  function init() {
    wire();
    // The Settings card can be (re)rendered; keep the button wired.
    try { new MutationObserver(wire).observe(document.body, { childList: true, subtree: true }); } catch (e) { /* ignore */ }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
