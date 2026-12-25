(() => {
  'use strict';

  // Only activate bridge on Focus Garden pages
  const isFocusGarden = () =>
    document.title.includes('Focus Garden') ||
    Boolean(document.getElementById('focus-lock-panel')) ||
    location.href.toLowerCase().includes('focus-garden');

  function announceReady() {
    window.postMessage({ type: 'FOCUS_GARDEN_EXT_READY', version: '1.0.0' }, '*');
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data || typeof event.data !== 'object') return;
    if (event.data.type === 'FOCUS_GARDEN_EXT_PING') {
      announceReady();
      return;
    }
    if (event.data.type !== 'FOCUS_GARDEN_LOCK') return;
    if (!isFocusGarden()) return;

    try {
      chrome.runtime.sendMessage({
        type: 'SET_LOCK_STATE',
        payload: event.data.payload || { active: false },
      }, () => {
        // Suppress lastError when extension reloads
        void chrome.runtime.lastError;
      });
    } catch {
      // Ignore if extension context was invalidated
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      if (isFocusGarden()) announceReady();
    });
  } else if (isFocusGarden()) {
    announceReady();
  }
})();
