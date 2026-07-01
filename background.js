/**
 * YouTube Independent Scroll v1.2 — Background Service Worker
 *
 * Three-mode system: 0=OFF, 1=SPLIT, 2=SWAP
 */

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({ mode: 0 });
  updateBadge(0);
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'toggle-scroll') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.url && tab.url.includes('youtube.com')) {
      try {
        await chrome.tabs.sendMessage(tab.id, { action: 'cycleMode' });
      } catch (e) {
        console.log('Could not reach content script:', e.message);
      }
    }
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'getState') {
    chrome.storage.local.get('mode', (data) => {
      sendResponse({ mode: (typeof data.mode === 'number') ? data.mode : 0 });
    });
    return true;
  }

  if (message.action === 'setState') {
    chrome.storage.local.set({ mode: message.mode });
    updateBadge(message.mode);
    sendResponse({ success: true });
    return true;
  }

  if (message.action === 'updateBadge') {
    updateBadge(message.mode);
    sendResponse({ success: true });
    return true;
  }
});

function updateBadge(mode) {
  if (mode === 1) {
    chrome.action.setBadgeText({ text: 'ON' });
    chrome.action.setBadgeBackgroundColor({ color: '#4ade80' });
    chrome.action.setBadgeTextColor({ color: '#000000' });
  } else if (mode === 2) {
    chrome.action.setBadgeText({ text: 'SWAP' });
    chrome.action.setBadgeBackgroundColor({ color: '#8b5cf6' });
    chrome.action.setBadgeTextColor({ color: '#ffffff' });
  } else {
    chrome.action.setBadgeText({ text: '' });
  }
}
