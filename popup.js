/**
 * YouTube Independent Scroll v1.2 — Popup Script
 *
 * Three-mode selector: 0=OFF, 1=SPLIT, 2=SWAP
 */

document.addEventListener('DOMContentLoaded', async () => {
  const modeOptions = document.querySelectorAll('.mode-option');
  let currentMode = 0;

  // ─── Load current state ─────────────────────────────────────

  try {
    const data = await chrome.storage.local.get('mode');
    currentMode = (typeof data.mode === 'number') ? data.mode : 0;
    updateUI();
  } catch (e) {
    console.log('Could not load state:', e.message);
  }

  // ─── Mode selection handler ─────────────────────────────────

  modeOptions.forEach(option => {
    option.addEventListener('click', async () => {
      const newMode = parseInt(option.getAttribute('data-mode'), 10);
      if (newMode === currentMode) return;

      currentMode = newMode;

      // Save state
      await chrome.storage.local.set({ mode: currentMode });

      // Update badge
      chrome.runtime.sendMessage({ action: 'updateBadge', mode: currentMode });

      // Send to active tab's content script
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab && tab.url && tab.url.includes('youtube.com')) {
          await chrome.tabs.sendMessage(tab.id, {
            action: 'setMode',
            mode: currentMode
          });
        }
      } catch (e) {
        console.log('Could not reach content script:', e.message);
      }

      updateUI();
    });
  });

  // ─── UI Update ──────────────────────────────────────────────

  function updateUI() {
    modeOptions.forEach(option => {
      const optionMode = parseInt(option.getAttribute('data-mode'), 10);
      if (optionMode === currentMode) {
        option.classList.add('active');
      } else {
        option.classList.remove('active');
      }
    });
  }
});
