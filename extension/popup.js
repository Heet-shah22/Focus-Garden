(() => {
  const badge = document.getElementById('status-badge');
  const text = document.getElementById('status-text');
  const unlockBtn = document.getElementById('unlock-btn');

  function render(state) {
    const active = Boolean(state && state.active);
    badge.textContent = active ? 'Focus Lock Active' : 'Idle';
    badge.classList.toggle('is-on', active);
    if (active) {
      const n = (state.domains || []).length;
      text.textContent = `Blocking ${n} distracting ${n === 1 ? 'site' : 'sites'}.`;
      unlockBtn.hidden = false;
    } else {
      text.textContent = 'Website blocking is currently off.';
      unlockBtn.hidden = true;
    }
  }

  chrome.runtime.sendMessage({ type: 'GET_LOCK_STATE' }, render);
  unlockBtn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'EMERGENCY_UNLOCK' }, () => render({ active: false }));
  });
})();
