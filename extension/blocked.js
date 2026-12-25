(() => {
  const params = new URLSearchParams(location.search);
  const site = params.get('site');
  const endsAtRaw = Number(params.get('endsAt'));
  const siteEl = document.getElementById('site-name');
  const cdWrap = document.getElementById('countdown');
  const cdTime = document.getElementById('countdown-time');

  if (site) siteEl.textContent = site;

  if (Number.isFinite(endsAtRaw) && endsAtRaw > Date.now()) {
    cdWrap.hidden = false;
    const render = () => {
      const left = Math.max(0, endsAtRaw - Date.now());
      const sec = Math.ceil(left / 1000);
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      cdTime.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      if (left <= 0 && site) {
        location.href = `https://${site}`;
      }
    };
    render();
    setInterval(render, 500);
  }
})();
