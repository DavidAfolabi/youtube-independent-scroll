/**
 * YouTube Independent Scroll v1.2 — Content Script
 *
 * Three-mode system:
 *   Mode 0 = OFF (normal YouTube)
 *   Mode 1 = SPLIT (independent scroll: video+comments left, recommendations right)
 *   Mode 2 = SWAP  (comments moved to right sidebar, recommendations stay with video)
 *
 * Also handles:
 * - Draggable divider between panels (throttled, no jitter)
 * - Double-click divider to reset width
 * - Floating toggle button (3 states, 50% opacity, full on hover)
 * - MutationObserver for SPA navigation
 * - Toast notifications
 */

(function () {
  'use strict';

  if (window.__ytIndependentScrollLoaded) return;
  window.__ytIndependentScrollLoaded = true;

  // Mode: 0 = OFF, 1 = SPLIT, 2 = SWAP
  let mode = 0;
  let toggleBtn = null;
  let toastEl = null;
  let observer = null;
  let currentUrl = location.href;

  // Divider state
  let dividerEl = null;
  let isDragging = false;
  let startX = 0;
  let startSecondaryWidth = 0;
  let defaultSecondaryWidth = null;
  let rafId = null; // for throttling drag

  let isSwapped = false;
  let commentsOriginalParent = null;
  let commentsOriginalNextSibling = null;
  let isFullscreen = false;

  // ─── SVG Logos ────────────────────────────────────────────────

  const LOGO_SVG_SPLIT = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="28" height="28">
    <rect x="1" y="1" width="46" height="46" rx="10" ry="10" fill="#dc1414"/>
    <polygon points="16,10 22,20 10,20" fill="white"/>
    <rect x="14" y="19" width="4" height="18" fill="white"/>
    <polygon points="32,38 38,28 26,28" fill="#ffd200"/>
    <rect x="30" y="10" width="4" height="19" fill="#ffd200"/>
  </svg>`;

  const LOGO_SVG_SWAP = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="28" height="28">
    <rect x="1" y="1" width="46" height="46" rx="10" ry="10" fill="#6d28d9"/>
    <g transform="rotate(90 24 24)">
      <polygon points="16,10 22,20 10,20" fill="white"/>
      <rect x="14" y="19" width="4" height="18" fill="white"/>
      <polygon points="32,38 38,28 26,28" fill="#ffd200"/>
      <rect x="30" y="10" width="4" height="19" fill="#ffd200"/>
    </g>
  </svg>`;

  const LOGO_SVG_OFF = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="28" height="28">
    <rect x="1" y="1" width="46" height="46" rx="10" ry="10" fill="#333"/>
    <polygon points="16,10 22,20 10,20" fill="#888"/>
    <rect x="14" y="19" width="4" height="18" fill="#888"/>
    <polygon points="32,38 38,28 26,28" fill="#888"/>
    <rect x="30" y="10" width="4" height="19" fill="#888"/>
  </svg>`;

  const MODE_LABELS = [
    '○ Independent Scroll: OFF',
    '✦ Split Mode: ON',
    '⇄ Swap Mode: Comments → Right'
  ];

  const MODE_TOOLTIPS = [
    'Independent Scroll: OFF (Ctrl+Shift+Y)',
    'Split Mode: ON (Ctrl+Shift+Y)',
    'Swap Mode: Comments → Right (Ctrl+Shift+Y)'
  ];

  // ─── Initialization ───────────────────────────────────────────

  async function init() {
    try {
      const data = await chrome.storage.local.get('mode');
      mode = (typeof data.mode === 'number') ? data.mode : 0;
    } catch (e) {
      mode = 0;
    }

    isFullscreen = !!document.fullscreenElement;
    document.addEventListener('fullscreenchange', () => {
      isFullscreen = !!document.fullscreenElement;
      if (isWatchPage()) {
        applyState();
      }
    });

    if (isWatchPage()) {
      captureDefaultWidth();
      applyState();
      injectToggleButton();
      injectToast();
    }

    setupNavigationObserver();
    chrome.runtime.onMessage.addListener(handleMessage);
  }

  // ─── State Management ─────────────────────────────────────────

  function applyState() {
    if (!isWatchPage() || isFullscreen) {
      document.documentElement.classList.remove('yt-independent-scroll-active', 'yt-independent-scroll-swap');
      removeDivider();
      undoSwap();
      updateToggleButton();
      return;
    }

    // Clean up all modes first
    document.documentElement.classList.remove('yt-independent-scroll-active', 'yt-independent-scroll-swap');
    removeDivider();

    if (mode === 0) {
      // OFF
      undoSwap();
      resetPanelWidths();
    } else if (mode === 1) {
      // SPLIT mode
      undoSwap();
      document.documentElement.classList.add('yt-independent-scroll-active');
      setTimeout(() => injectDivider(), 100);
    } else if (mode === 2) {
      // SWAP mode
      document.documentElement.classList.add('yt-independent-scroll-active', 'yt-independent-scroll-swap');
      doSwap();
      setTimeout(() => injectDivider(), 100);
    }

    updateToggleButton();
    
    // Force YouTube to recalculate the video player size when switching modes
    setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
  }

  /**
   * Cycle through modes: 0 → 1 → 2 → 0
   */
  async function cycleMode() {
    mode = (mode + 1) % 3;

    try {
      await chrome.storage.local.set({ mode });
      chrome.runtime.sendMessage({ action: 'updateBadge', mode });
    } catch (e) {
      console.log('Could not save state:', e.message);
    }

    applyState();
    showToast(MODE_LABELS[mode]);

    if (mode > 0) {
      resetScrollPositions();
    }
  }

  /**
   * Set mode directly (from background/popup messages).
   */
  async function setMode(newMode) {
    mode = newMode;
    try {
      await chrome.storage.local.set({ mode });
      chrome.runtime.sendMessage({ action: 'updateBadge', mode });
    } catch (e) {}

    applyState();
    showToast(MODE_LABELS[mode]);

    if (mode > 0) {
      resetScrollPositions();
    }
  }

  function resetScrollPositions() {
    const primary = document.querySelector('#primary');
    const secondary = document.querySelector('#secondary');
    if (primary) primary.scrollTop = 0;
    if (secondary) secondary.scrollTop = 0;
  }

  // ─── Watch Page Detection ─────────────────────────────────────

  function isWatchPage() {
    return location.pathname === '/watch';
  }

  // ─── Swap Mode (Mode 2) ───────────────────────────────────────

  /**
   * Move the #comments element from #primary into #secondary,
   * and move #related from #secondary into #primary (below the player).
   */
  function doSwap() {
    if (isSwapped) return;

    const comments = document.querySelector('#comments');
    const secondary = document.querySelector('#secondary');
    const secondaryInner = document.querySelector('#secondary-inner');
    const related = document.querySelector('#related');
    const below = document.querySelector('#below');

    if (!comments || !secondary || !related || !below) return;

    // Remember where comments were
    commentsOriginalParent = comments.parentElement;
    commentsOriginalNextSibling = comments.nextElementSibling;

    // Move related from secondary to below (in #primary, after metadata)
    below.appendChild(related);

    // Move comments from primary into secondary
    const targetContainer = secondaryInner || secondary;
    // Clear secondary and insert comments at top
    targetContainer.insertBefore(comments, targetContainer.firstChild);

    isSwapped = true;
  }

  /**
   * Restore original DOM positions.
   */
  function undoSwap() {
    if (!isSwapped) return;

    const comments = document.querySelector('#comments');
    const related = document.querySelector('#related');
    const secondaryInner = document.querySelector('#secondary-inner');
    const secondary = document.querySelector('#secondary');

    if (!comments || !related) return;

    // Move related back to secondary
    const targetContainer = secondaryInner || secondary;
    targetContainer.insertBefore(related, targetContainer.firstChild);

    // Move comments back to original position
    if (commentsOriginalParent) {
      if (commentsOriginalNextSibling && commentsOriginalNextSibling.parentElement === commentsOriginalParent) {
        commentsOriginalParent.insertBefore(comments, commentsOriginalNextSibling);
      } else {
        commentsOriginalParent.appendChild(comments);
      }
    }

    isSwapped = false;
    commentsOriginalParent = null;
    commentsOriginalNextSibling = null;
  }

  // ─── Panel Width Management ───────────────────────────────────

  function captureDefaultWidth() {
    if (defaultSecondaryWidth !== null) return;
    const secondary = document.querySelector('#secondary');
    if (secondary) {
      const w = secondary.getBoundingClientRect().width;
      if (w > 0) defaultSecondaryWidth = w;
    }
  }

  function resetPanelWidths() {
    const secondary = document.querySelector('#secondary');
    if (secondary) {
      secondary.style.removeProperty('width');
      secondary.style.removeProperty('max-width');
      secondary.style.removeProperty('min-width');
    }
    const watchFlexy = document.querySelector('ytd-watch-flexy');
    if (watchFlexy) {
      watchFlexy.style.removeProperty('--ytd-watch-flexy-player-width');
      watchFlexy.style.removeProperty('--ytd-watch-flexy-player-height');
    }
  }

  // ─── Draggable Divider (Fixed: no jitter) ─────────────────────

  function injectDivider() {
    if (document.querySelector('.yt-is-divider')) return;

    const columns = document.querySelector('ytd-watch-flexy #columns');
    const secondary = document.querySelector('#secondary');
    if (!columns || !secondary) return;

    captureDefaultWidth();

    dividerEl = document.createElement('div');
    dividerEl.className = 'yt-is-divider';
    dividerEl.setAttribute('title', 'Drag to resize · Double-click to reset');
    columns.insertBefore(dividerEl, secondary);

    dividerEl.addEventListener('mousedown', onDividerMouseDown);
    dividerEl.addEventListener('dblclick', onDividerDoubleClick);
  }

  function removeDivider() {
    const existing = document.querySelector('.yt-is-divider');
    if (existing) {
      existing.remove();
      dividerEl = null;
    }
    const resetToast = document.querySelector('.yt-is-divider-reset-toast');
    if (resetToast) resetToast.remove();
  }

  function onDividerMouseDown(e) {
    e.preventDefault();
    e.stopPropagation();

    isDragging = true;
    startX = e.clientX;

    const secondary = document.querySelector('#secondary');
    if (secondary) {
      startSecondaryWidth = secondary.getBoundingClientRect().width;
    }

    if (dividerEl) dividerEl.classList.add('yt-is-divider-dragging');
    document.documentElement.classList.add('yt-is-divider-active-drag');

    document.addEventListener('mousemove', onDividerMouseMove);
    document.addEventListener('mouseup', onDividerMouseUp);
  }

  /**
   * Throttled via requestAnimationFrame — no jitter.
   * Does NOT dispatch window resize during drag.
   */
  function onDividerMouseMove(e) {
    if (!isDragging) return;

    // Cancel any pending RAF to throttle
    if (rafId) cancelAnimationFrame(rafId);

    rafId = requestAnimationFrame(() => {
      const deltaX = e.clientX - startX;
      const newWidth = startSecondaryWidth - deltaX;

      const secondary = document.querySelector('#secondary');
      if (!secondary) return;

      const columns = document.querySelector('ytd-watch-flexy #columns');
      if (!columns) return;
      const columnsWidth = columns.getBoundingClientRect().width;

      const minWidth = 200;
      // Commented out the stricter limit because some people may prefer to extend the pane beyond this hard limit despite the video cropping.
      // const maxWidth = Math.min(columnsWidth * 0.4, 450, columnsWidth - 640);
      const maxWidth = columnsWidth * 0.5;
      const clampedWidth = Math.max(minWidth, Math.min(maxWidth, newWidth));

      // Set width directly via CSS — no resize event during drag
      secondary.style.width = clampedWidth + 'px';
      secondary.style.maxWidth = clampedWidth + 'px';
      secondary.style.minWidth = clampedWidth + 'px';

      // Dynamically resize video player variables to prevent cropping
      const watchFlexy = document.querySelector('ytd-watch-flexy');
      if (watchFlexy) {
        // approx 10px accounted for divider and standard padding
        const primaryWidth = columnsWidth - clampedWidth - 10; 
        if (primaryWidth > 0) {
          const height = Math.round(primaryWidth * 9 / 16);
          watchFlexy.style.setProperty('--ytd-watch-flexy-player-width', `${primaryWidth}px`, 'important');
          watchFlexy.style.setProperty('--ytd-watch-flexy-player-height', `${height}px`, 'important');
        }
      }
    });
  }

  /**
   * On mouse up, dispatch a single resize event to let the player adjust.
   */
  function onDividerMouseUp() {
    isDragging = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }

    if (dividerEl) dividerEl.classList.remove('yt-is-divider-dragging');
    document.documentElement.classList.remove('yt-is-divider-active-drag');

    document.removeEventListener('mousemove', onDividerMouseMove);
    document.removeEventListener('mouseup', onDividerMouseUp);

    // Single resize event after drag completes — no jitter
    window.dispatchEvent(new Event('resize'));
  }

  function onDividerDoubleClick(e) {
    e.preventDefault();
    e.stopPropagation();

    const secondary = document.querySelector('#secondary');
    if (!secondary) return;

    if (defaultSecondaryWidth) {
      secondary.style.width = defaultSecondaryWidth + 'px';
      secondary.style.maxWidth = defaultSecondaryWidth + 'px';
      secondary.style.minWidth = defaultSecondaryWidth + 'px';
    } else {
      resetPanelWidths();
    }

    // Single resize after reset
    window.dispatchEvent(new Event('resize'));
    showDividerResetToast();
  }

  function showDividerResetToast() {
    let resetToast = document.querySelector('.yt-is-divider-reset-toast');
    if (!resetToast) {
      resetToast = document.createElement('div');
      resetToast.className = 'yt-is-divider-reset-toast';
      document.body.appendChild(resetToast);
    }
    resetToast.textContent = '↔ Panel width reset to default';
    resetToast.classList.add('show');
    clearTimeout(resetToast._hideTimeout);
    resetToast._hideTimeout = setTimeout(() => {
      resetToast.classList.remove('show');
    }, 1500);
  }

  // ─── SPA Navigation Observer ──────────────────────────────────

  function setupNavigationObserver() {
    document.addEventListener('yt-navigate-finish', onNavigate);
    document.addEventListener('yt-page-data-updated', onNavigate);

    setInterval(() => {
      if (location.href !== currentUrl) {
        currentUrl = location.href;
        onNavigate();
      }
    }, 1000);

    observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'attributes' && mutation.target.tagName === 'YTD-WATCH-FLEXY') {
          if (mode > 0 && isWatchPage()) {
            requestAnimationFrame(() => applyState());
          }
        }
      }
    });

    const watchFlexy = document.querySelector('ytd-watch-flexy');
    if (watchFlexy) {
      observer.observe(watchFlexy, {
        attributes: true,
        attributeFilter: ['theater', 'fullscreen', 'is-two-columns_']
      });
    }
  }

  function onNavigate() {
    currentUrl = location.href;

    // Always undo swap when navigating (YouTube may rebuild DOM)
    if (isSwapped) {
      isSwapped = false;
      commentsOriginalParent = null;
      commentsOriginalNextSibling = null;
    }

    if (isWatchPage()) {
      setTimeout(() => {
        captureDefaultWidth();
        applyState();
        injectToggleButton();
        injectToast();

        const watchFlexy = document.querySelector('ytd-watch-flexy');
        if (watchFlexy && observer) {
          observer.disconnect();
          observer.observe(watchFlexy, {
            attributes: true,
            attributeFilter: ['theater', 'fullscreen', 'is-two-columns_']
          });
        }
      }, 500);
    } else {
      document.documentElement.classList.remove('yt-independent-scroll-active', 'yt-independent-scroll-swap');
      removeToggleButton();
      removeDivider();
    }
  }

  // ─── Toggle Button (3 states) ─────────────────────────────────

  function injectToggleButton() {
    if (document.querySelector('.yt-is-toggle-btn')) {
      updateToggleButton();
      return;
    }

    toggleBtn = document.createElement('button');
    toggleBtn.className = 'yt-is-toggle-btn';
    toggleBtn.setAttribute('aria-label', 'Toggle Independent Scroll Mode');
    toggleBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      cycleMode();
    });

    updateToggleButton();
    document.body.appendChild(toggleBtn);
  }

  function updateToggleButton() {
    if (!toggleBtn) {
      toggleBtn = document.querySelector('.yt-is-toggle-btn');
    }
    if (!toggleBtn) return;

    if (!isWatchPage() || isFullscreen) {
      toggleBtn.style.display = 'none';
      return;
    } else {
      toggleBtn.style.display = 'flex';
    }

    // Remove all state classes
    toggleBtn.classList.remove('yt-is-off', 'yt-is-on', 'yt-is-swap');

    if (mode === 0) {
      toggleBtn.classList.add('yt-is-off');
      toggleBtn.innerHTML = LOGO_SVG_OFF;
    } else if (mode === 1) {
      toggleBtn.classList.add('yt-is-on');
      toggleBtn.innerHTML = LOGO_SVG_SPLIT;
    } else if (mode === 2) {
      toggleBtn.classList.add('yt-is-swap');
      toggleBtn.innerHTML = LOGO_SVG_SWAP;
    }

    toggleBtn.setAttribute('data-tooltip', MODE_TOOLTIPS[mode]);
  }

  function removeToggleButton() {
    const btn = document.querySelector('.yt-is-toggle-btn');
    if (btn) {
      btn.remove();
      toggleBtn = null;
    }
  }

  // ─── Toast Notification ───────────────────────────────────────

  function injectToast() {
    if (document.querySelector('.yt-is-toast')) return;
    toastEl = document.createElement('div');
    toastEl.className = 'yt-is-toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastEl);
  }

  function showToast(message) {
    if (!toastEl) toastEl = document.querySelector('.yt-is-toast');
    if (!toastEl) injectToast();
    if (!toastEl) return;

    toastEl.innerHTML = message;
    toastEl.classList.add('yt-is-toast-show');
    clearTimeout(toastEl._hideTimeout);
    toastEl._hideTimeout = setTimeout(() => {
      toastEl.classList.remove('yt-is-toast-show');
    }, 2000);
  }

  // ─── Message Handling ─────────────────────────────────────────

  function handleMessage(message, sender, sendResponse) {
    if (message.action === 'setMode') {
      setMode(message.mode);
      sendResponse({ success: true });
    }

    if (message.action === 'cycleMode') {
      cycleMode();
      sendResponse({ success: true });
    }

    if (message.action === 'getState') {
      sendResponse({ mode });
    }

    // Backwards compat with old toggle
    if (message.action === 'toggle') {
      cycleMode();
      sendResponse({ success: true });
    }
  }

  // ─── Start ────────────────────────────────────────────────────

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
