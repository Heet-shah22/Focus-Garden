(() => {
  'use strict';

  const STORAGE_KEY = 'focus-garden-v1';
  const RING_CIRCUMFERENCE = 2 * Math.PI * 108; // Matches r="108" in index.html
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const MODES = {
    work: {
      label: 'Work',
      defaultMinutes: 25,
      minMinutes: 1,
      maxMinutes: 180,
      presets: [15, 25, 45, 60, 90],
      readyText: 'Ready to focus',
      runningText: 'Focusing',
      pausedText: 'Paused',
    },
    shortBreak: {
      label: 'Short Break',
      defaultMinutes: 5,
      minMinutes: 1,
      maxMinutes: 60,
      presets: [3, 5, 10],
      readyText: 'Time for a short rest',
      runningText: 'Short break',
      pausedText: 'Break paused',
    },
    longBreak: {
      label: 'Long Break',
      defaultMinutes: 15,
      minMinutes: 1,
      maxMinutes: 60,
      presets: [10, 15, 20, 30],
      readyText: 'Time for a long rest',
      runningText: 'Long break',
      pausedText: 'Break paused',
    },
  };

  const MODE_ORDER = ['work', 'shortBreak', 'longBreak'];

  function clampMinutes(mode, value) {
    const cfg = MODES[mode] || MODES.work;
    const num = Math.round(Number(value));
    if (!Number.isFinite(num)) return cfg.defaultMinutes;
    return Math.min(cfg.maxMinutes, Math.max(cfg.minMinutes, num));
  }

  function getModeDurationMs(mode) {
    const mins = (state && state.durations && state.durations[mode]) || MODES[mode].defaultMinutes;
    return mins * 60 * 1000;
  }

  function getTodayKey() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function createId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return `task-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function getPreferredTheme() {
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  }

  const DESKTOP_BLOCKER_URL = 'http://127.0.0.1:47821';
  const DEFAULT_BLOCKED_SITES = 'youtube.com, instagram.com, reddit.com, x.com';
  const DEFAULT_BLOCKED_APPS = 'Discord, Spotify, Steam, WhatsApp';

  function createDefaultState() {
    const durations = {
      work: MODES.work.defaultMinutes,
      shortBreak: MODES.shortBreak.defaultMinutes,
      longBreak: MODES.longBreak.defaultMinutes,
    };
    return {
      tasks: [],
      filter: 'all',
      mode: 'work',
      durations,
      remainingMs: durations.work * 60 * 1000,
      isRunning: false,
      endTimestamp: null,
      todayKey: getTodayKey(),
      todaySessions: 0,
      soundEnabled: true,
      theme: getPreferredTheme(),
      focusLock: {
        enabled: false,
        blockedSites: DEFAULT_BLOCKED_SITES,
        blockedApps: DEFAULT_BLOCKED_APPS,
        appAction: 'minimize',
      },
    };
  }

  function loadState() {
    const fallback = createDefaultState();
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return fallback;

      const rawDurations = parsed.durations && typeof parsed.durations === 'object' ? parsed.durations : {};
      const durations = {
        work: clampMinutes('work', rawDurations.work ?? MODES.work.defaultMinutes),
        shortBreak: clampMinutes('shortBreak', rawDurations.shortBreak ?? MODES.shortBreak.defaultMinutes),
        longBreak: clampMinutes('longBreak', rawDurations.longBreak ?? MODES.longBreak.defaultMinutes),
      };

      const mode = Object.prototype.hasOwnProperty.call(MODES, parsed.mode) ? parsed.mode : 'work';
      const maxDuration = durations[mode] * 60 * 1000;
      const filter = ['all', 'active', 'done'].includes(parsed.filter) ? parsed.filter : 'all';
      const todayKey = getTodayKey();
      const sameDay = parsed.todayKey === todayKey;

      const tasks = Array.isArray(parsed.tasks)
        ? parsed.tasks
            .filter((t) => t && typeof t === 'object' && typeof t.text === 'string' && t.text.trim())
            .map((t) => ({
              id: typeof t.id === 'string' ? t.id : createId(),
              text: t.text.trim().slice(0, 160),
              completed: Boolean(t.completed),
              createdAt: typeof t.createdAt === 'number' ? t.createdAt : Date.now(),
            }))
        : [];

      let remainingMs =
        typeof parsed.remainingMs === 'number' && Number.isFinite(parsed.remainingMs)
          ? Math.min(Math.max(0, parsed.remainingMs), maxDuration)
          : maxDuration;

      let isRunning = Boolean(parsed.isRunning);
      let endTimestamp =
        typeof parsed.endTimestamp === 'number' && Number.isFinite(parsed.endTimestamp)
          ? parsed.endTimestamp
          : null;

      if (isRunning && endTimestamp !== null) {
        const left = endTimestamp - Date.now();
        if (left > 0) {
          remainingMs = Math.min(left, maxDuration);
        } else {
          remainingMs = maxDuration;
          isRunning = false;
          endTimestamp = null;
        }
      } else {
        isRunning = false;
        endTimestamp = null;
        if (remainingMs <= 0) remainingMs = maxDuration;
      }

      const rawLock = parsed.focusLock && typeof parsed.focusLock === 'object' ? parsed.focusLock : {};
      const focusLock = {
        enabled: Boolean(rawLock.enabled),
        blockedSites: typeof rawLock.blockedSites === 'string' ? rawLock.blockedSites.slice(0, 1000) : DEFAULT_BLOCKED_SITES,
        blockedApps: typeof rawLock.blockedApps === 'string' ? rawLock.blockedApps.slice(0, 600) : DEFAULT_BLOCKED_APPS,
        appAction: rawLock.appAction === 'close' ? 'close' : 'minimize',
      };

      return {
        tasks,
        filter,
        mode,
        durations,
        remainingMs,
        isRunning,
        endTimestamp,
        todayKey,
        todaySessions: sameDay && typeof parsed.todaySessions === 'number' ? Math.max(0, Math.floor(parsed.todaySessions)) : 0,
        soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
        theme: parsed.theme === 'dark' || parsed.theme === 'light' ? parsed.theme : getPreferredTheme(),
        focusLock,
      };
    } catch {
      return fallback;
    }
  }

  let state = loadState();
  let timerIntervalId = null;
  let toastTimeoutId = null;
  let lastRenderedSecond = null;

  // DOM references
  const root = document.documentElement;
  const themeToggle = document.getElementById('theme-toggle');
  const soundToggle = document.getElementById('sound-toggle');
  const sessionBadgeText = document.getElementById('session-badge-text');
  const sessionBadge = document.getElementById('session-badge');

  const timerCard = document.querySelector('.timer-card');
  const modeTabs = Array.from(document.querySelectorAll('.mode-tab'));
  const timerPanel = document.getElementById('timer-panel');
  const timerProgress = document.getElementById('timer-progress');
  const timerStatus = document.getElementById('timer-status');
  const timerDisplay = document.getElementById('timer-display');
  const toggleTimerBtn = document.getElementById('toggle-timer-btn');
  const toggleTimerLabel = document.getElementById('toggle-timer-label');
  const iconPlay = document.getElementById('toggle-timer-icon-play');
  const iconPause = document.getElementById('toggle-timer-icon-pause');
  const resetTimerBtn = document.getElementById('reset-timer-btn');
  const cycleDots = document.getElementById('cycle-dots');
  const durationPicker = document.getElementById('duration-picker');
  const durationPresetsEl = document.getElementById('duration-presets');
  const durationLabel = document.getElementById('duration-label');
  const durationDecBtn = document.getElementById('duration-dec-btn');
  const durationIncBtn = document.getElementById('duration-inc-btn');
  const customMinutesInput = document.getElementById('custom-minutes-input');

  const focusLockToggle = document.getElementById('focus-lock-toggle');
  const extStatusPill = document.getElementById('ext-status-pill');
  const extStatusText = document.getElementById('ext-status-text');
  const desktopStatusPill = document.getElementById('desktop-status-pill');
  const desktopStatusText = document.getElementById('desktop-status-text');
  const lockEmergencyBtn = document.getElementById('lock-emergency-btn');
  const blockedSitesInput = document.getElementById('blocked-sites-input');
  const blockedAppsInput = document.getElementById('blocked-apps-input');
  const blockedAppActionSelect = document.getElementById('blocked-app-action');

  let extConnected = false;
  let desktopConnected = false;
  let lockHeartbeatId = null;
  let desktopHealthTimerId = null;

  const gardenSvg = document.getElementById('garden-svg');
  const gardenPlants = document.getElementById('garden-plants');
  const gardenCaption = document.getElementById('garden-caption');
  const gardenProgressLabel = document.getElementById('garden-progress-label');

  const taskForm = document.getElementById('task-form');
  const taskInput = document.getElementById('task-input');
  const taskError = document.getElementById('task-error');
  const taskSummary = document.getElementById('task-summary');
  const filterBtns = Array.from(document.querySelectorAll('.filter-btn'));
  const clearCompletedBtn = document.getElementById('clear-completed-btn');
  const taskList = document.getElementById('task-list');
  const emptyState = document.getElementById('empty-state');
  const emptyStateTitle = document.getElementById('empty-state-title');
  const emptyStateText = document.getElementById('empty-state-text');

  const srAnnouncer = document.getElementById('sr-announcer');
  const toastEl = document.getElementById('toast');

  function saveState() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota or private-mode errors gracefully
    }
  }

  function ensureCurrentDay() {
    const today = getTodayKey();
    if (state.todayKey !== today) {
      state.todayKey = today;
      state.todaySessions = 0;
      saveState();
    }
  }

  function announce(message) {
    srAnnouncer.textContent = '';
    window.setTimeout(() => {
      srAnnouncer.textContent = message;
    }, 20);
  }

  function showToast(message) {
    if (!message) return;
    toastEl.textContent = message;
    toastEl.hidden = false;
    window.clearTimeout(toastTimeoutId);
    toastTimeoutId = window.setTimeout(() => {
      toastEl.hidden = true;
    }, 3200);
  }

  function notify(message, { toast = false } = {}) {
    announce(message);
    if (toast) showToast(message);
  }

  function formatTime(ms) {
    const totalSeconds = Math.ceil(Math.max(0, ms) / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  function playChime() {
    if (!state.soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99]; // Calm C-major triad

      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.16);

        gain.gain.setValueAtTime(0.0001, now + idx * 0.16);
        gain.gain.exponentialRampToValueAtTime(0.09, now + idx * 0.16 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.16 + 0.9);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.16);
        osc.stop(now + idx * 0.16 + 0.95);
      });

      window.setTimeout(() => {
        ctx.close().catch(() => {});
      }, 1500);
    } catch {
      // Audio playback blocked or unsupported
    }
  }

  function applyTheme() {
    root.dataset.theme = state.theme;
    const isDark = state.theme === 'dark';
    themeToggle.setAttribute('aria-pressed', String(isDark));
    themeToggle.setAttribute('aria-label', isDark ? 'Switch to light theme' : 'Switch to dark theme');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', isDark ? '#131c16' : '#f4f6f0');
  }

  function applySoundToggle() {
    soundToggle.setAttribute('aria-pressed', String(state.soundEnabled));
    soundToggle.setAttribute(
      'aria-label',
      state.soundEnabled
        ? 'Completion chime enabled. Click to mute.'
        : 'Completion chime muted. Click to enable.'
    );
  }

  function renderCycleAndStats() {
    ensureCurrentDay();
    const sessions = state.todaySessions;
    sessionBadgeText.textContent = `${sessions} ${sessions === 1 ? 'session' : 'sessions'}`;
    sessionBadge.setAttribute('aria-label', `${sessions} focus ${sessions === 1 ? 'session' : 'sessions'} completed today`);

    const filledInCycle = sessions === 0 ? 0 : ((sessions - 1) % 4) + 1;
    const dots = cycleDots.querySelectorAll('.cycle-dot');
    dots.forEach((dot, idx) => {
      dot.classList.toggle('is-filled', idx < filledInCycle);
    });
    cycleDots.setAttribute(
      'aria-label',
      `Pomodoro cycle progress: ${filledInCycle} of 4 work sessions`
    );
  }

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    return el;
  }

  function drawPlant(slotX, stage, variant) {
    const g = svgEl('g', { class: 'garden-plant' });
    const groundY = 92;

    if (stage <= 0) {
      // Sleeping seed mound
      g.appendChild(svgEl('ellipse', {
        cx: slotX,
        cy: groundY,
        rx: 7,
        ry: 3.5,
        fill: 'var(--garden-seed)',
        opacity: '0.85',
      }));
      return g;
    }

    if (stage === 1) {
      // Fresh sprout
      g.appendChild(svgEl('path', {
        d: `M${slotX} ${groundY} Q${slotX - 1} ${groundY - 12} ${slotX} ${groundY - 22}`,
        stroke: 'var(--garden-stem)',
        'stroke-width': 2.5,
        fill: 'none',
        'stroke-linecap': 'round',
      }));
      g.appendChild(svgEl('path', {
        d: `M${slotX} ${groundY - 14} C${slotX - 10} ${groundY - 18} ${slotX - 12} ${groundY - 26} ${slotX - 4} ${groundY - 26} C${slotX - 1} ${groundY - 26} ${slotX} ${groundY - 19} ${slotX} ${groundY - 14} Z`,
        fill: 'var(--garden-leaf)',
      }));
      g.appendChild(svgEl('path', {
        d: `M${slotX} ${groundY - 17} C${slotX + 10} ${groundY - 21} ${slotX + 11} ${groundY - 29} ${slotX + 3} ${groundY - 28} C${slotX + 1} ${groundY - 28} ${slotX} ${groundY - 21} ${slotX} ${groundY - 17} Z`,
        fill: 'var(--garden-leaf)',
      }));
      return g;
    }

    // Taller budding or blooming stem
    const height = stage === 2 ? 38 : [52, 60, 48, 58, 50][variant % 5];
    const curve = (variant % 2 === 0 ? -1 : 1) * 4;
    const topX = slotX + curve;
    const topY = groundY - height;

    g.appendChild(svgEl('path', {
      d: `M${slotX} ${groundY} Q${slotX + curve * 1.4} ${groundY - height * 0.55} ${topX} ${topY}`,
      stroke: 'var(--garden-stem)',
      'stroke-width': 3,
      fill: 'none',
      'stroke-linecap': 'round',
    }));

    // Stem leaves
    g.appendChild(svgEl('path', {
      d: `M${slotX + curve * 0.4} ${groundY - height * 0.35} C${slotX - 15} ${groundY - height * 0.42} ${slotX - 18} ${groundY - height * 0.62} ${slotX - 6} ${groundY - height * 0.56} Z`,
      fill: 'var(--garden-leaf)',
    }));
    g.appendChild(svgEl('path', {
      d: `M${slotX + curve * 0.5} ${groundY - height * 0.48} C${slotX + 16} ${groundY - height * 0.54} ${slotX + 18} ${groundY - height * 0.72} ${slotX + 7} ${groundY - height * 0.66} Z`,
      fill: 'var(--garden-stem)',
    }));

    if (stage === 2) {
      // Closed bud
      g.appendChild(svgEl('ellipse', {
        cx: topX,
        cy: topY - 4,
        rx: 5.5,
        ry: 8,
        fill: ['#d98f62', '#7ba7b7', '#c97b84', '#dfb654', '#9e84bd'][variant % 5],
      }));
      return g;
    }

    // Full bloom flower variants
    const palette = [
      { petal: '#df8c63', center: '#f7e2a3' }, // Marigold/terracotta
      { petal: '#f5f0e1', center: '#e3b34c' }, // Daisy
      { petal: '#82b5c4', center: '#f3e3b4' }, // Bluebell
      { petal: '#e3b64b', center: '#6f4b32' }, // Sunflower
      { petal: '#c48494', center: '#f7e6b7' }, // Wild rose
    ][variant % 5];

    const petalCount = variant === 3 ? 8 : 6;
    const petalRadius = variant === 3 ? 5.2 : 6.4;
    const orbit = variant === 3 ? 8.2 : 7.2;

    for (let i = 0; i < petalCount; i += 1) {
      const angle = (Math.PI * 2 * i) / petalCount;
      g.appendChild(svgEl('circle', {
        cx: (topX + Math.cos(angle) * orbit).toFixed(1),
        cy: (topY + Math.sin(angle) * orbit).toFixed(1),
        r: petalRadius,
        fill: palette.petal,
      }));
    }

    g.appendChild(svgEl('circle', {
      cx: topX,
      cy: topY,
      r: variant === 3 ? 6 : 4.8,
      fill: palette.center,
    }));

    return g;
  }

  function renderGarden() {
    ensureCurrentDay();
    const completedTasks = state.tasks.filter((t) => t.completed).length;
    const points = state.todaySessions * 2 + completedTasks;
    const slotXs = [54, 117, 180, 243, 306];

    gardenPlants.innerHTML = '';
    let bloomedCount = 0;

    slotXs.forEach((x, idx) => {
      // Distribute growth smoothly across the 5 slots (3 points to fully bloom each)
      const stage = Math.min(3, Math.max(0, points - idx * 3));
      if (stage >= 3) bloomedCount += 1;
      gardenPlants.appendChild(drawPlant(x, stage, idx));
    });

    gardenProgressLabel.textContent = `${bloomedCount}/5 bloomed`;

    let caption;
    let ariaSummary;
    if (points === 0) {
      caption = 'Complete a task or focus session to sprout your garden.';
      ariaSummary = 'Garden plot with 5 seeds waiting to grow.';
    } else if (bloomedCount === 0) {
      caption = 'New sprouts are coming up. Keep going gently.';
      ariaSummary = `Garden plot growing with ${points} growth points.`;
    } else if (bloomedCount < 5) {
      caption = `${bloomedCount} ${bloomedCount === 1 ? 'flower is' : 'flowers are'} in bloom today.`;
      ariaSummary = `Garden plot with ${bloomedCount} of 5 flowers in bloom.`;
    } else {
      caption = 'Your garden is in full bloom today. Lovely work.';
      ariaSummary = 'Garden plot with all 5 flowers in full bloom.';
    }

    gardenCaption.textContent = caption;
    gardenSvg.setAttribute('aria-label', ariaSummary);
  }

  function renderDurationPicker() {
    if (!durationPicker || !durationPresetsEl || !customMinutesInput) return;
    const cfg = MODES[state.mode];
    const currentMin = state.durations[state.mode];
    const disabled = state.isRunning;

    durationPicker.classList.toggle('is-disabled', disabled);
    if (durationLabel) durationLabel.textContent = `Custom ${cfg.label.toLowerCase()}`;

    durationPresetsEl.innerHTML = '';
    cfg.presets.forEach((mins) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-chip';
      btn.dataset.minutes = String(mins);
      btn.textContent = `${mins}m`;
      btn.disabled = disabled;
      btn.setAttribute('aria-pressed', String(mins === currentMin));
      btn.setAttribute('aria-label', `Set ${cfg.label} duration to ${mins} minutes`);
      btn.addEventListener('click', () => setModeDuration(state.mode, mins));
      durationPresetsEl.appendChild(btn);
    });

    customMinutesInput.min = String(cfg.minMinutes);
    customMinutesInput.max = String(cfg.maxMinutes);
    if (document.activeElement !== customMinutesInput) {
      customMinutesInput.value = String(currentMin);
    }
    customMinutesInput.disabled = disabled;
    durationDecBtn.disabled = disabled || currentMin <= cfg.minMinutes;
    durationIncBtn.disabled = disabled || currentMin >= cfg.maxMinutes;
  }

  function setModeDuration(mode, rawMinutes) {
    if (state.isRunning || !Object.prototype.hasOwnProperty.call(MODES, mode)) return;
    const mins = clampMinutes(mode, rawMinutes);
    state.durations[mode] = mins;
    if (state.mode === mode) {
      state.remainingMs = mins * 60 * 1000;
      state.endTimestamp = null;
    }
    saveState();
    renderTimer();
    notify(`${MODES[mode].label} duration set to ${mins} ${mins === 1 ? 'minute' : 'minutes'}.`);
  }

  function renderTimer() {
    const modeConfig = MODES[state.mode];
    root.dataset.mode = state.mode;

    modeTabs.forEach((tab) => {
      const tabMode = tab.dataset.mode;
      const selected = tabMode === state.mode;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      const tabTime = tab.querySelector('.tab-time');
      if (tabTime && state.durations[tabMode]) {
        tabTime.textContent = `${state.durations[tabMode]}m`;
      }
      if (selected) {
        timerPanel.setAttribute('aria-labelledby', tab.id);
      }
    });

    const formatted = formatTime(state.remainingMs);
    timerDisplay.textContent = formatted;

    const totalMs = getModeDurationMs(state.mode);
    const progress = totalMs > 0 ? (totalMs - state.remainingMs) / totalMs : 0;
    const offset = RING_CIRCUMFERENCE * Math.min(1, Math.max(0, progress));
    timerProgress.setAttribute('stroke-dasharray', String(RING_CIRCUMFERENCE.toFixed(3)));
    timerProgress.setAttribute('stroke-dashoffset', String(offset.toFixed(3)));

    const isAtFullDuration = Math.abs(state.remainingMs - totalMs) < 500;
    if (state.isRunning) {
      timerStatus.textContent = modeConfig.runningText;
    } else if (!isAtFullDuration) {
      timerStatus.textContent = modeConfig.pausedText;
    } else {
      timerStatus.textContent = modeConfig.readyText;
    }

    timerCard.classList.toggle('is-running', state.isRunning);
    toggleTimerLabel.textContent = state.isRunning ? 'Pause' : isAtFullDuration ? 'Start' : 'Resume';
    iconPlay.hidden = state.isRunning;
    iconPause.hidden = !state.isRunning;
    resetTimerBtn.disabled = !state.isRunning && isAtFullDuration;

    renderDurationPicker();
    syncFocusLock();

    if (state.isRunning) {
      document.title = `${formatted} · ${modeConfig.label} · Focus Garden`;
    } else {
      document.title = 'Focus Garden';
    }
  }

  function stopTickInterval() {
    if (timerIntervalId !== null) {
      window.clearInterval(timerIntervalId);
      timerIntervalId = null;
    }
  }

  function completeCurrentSession() {
    stopTickInterval();
    const finishedMode = state.mode;
    state.isRunning = false;
    state.endTimestamp = null;

    playChime();

    if (finishedMode === 'work') {
      ensureCurrentDay();
      state.todaySessions += 1;
      const takeLongBreak = state.todaySessions % 4 === 0;
      state.mode = takeLongBreak ? 'longBreak' : 'shortBreak';
      state.remainingMs = getModeDurationMs(state.mode);
      const breakMin = state.durations[state.mode];
      saveState();
      renderCycleAndStats();
      renderGarden();
      renderTimer();
      notify(
        takeLongBreak
          ? `Work session complete! Enjoy a ${breakMin}-minute long break.`
          : `Work session complete! Time for a ${breakMin}-minute short break.`,
        { toast: true }
      );
      document.title = 'Break time · Focus Garden';
    } else {
      state.mode = 'work';
      state.remainingMs = getModeDurationMs('work');
      saveState();
      renderTimer();
      notify('Break finished. Ready for your next focus session.', { toast: true });
      document.title = 'Ready · Focus Garden';
    }
  }

  function tickTimer() {
    if (!state.isRunning || state.endTimestamp === null) return;
    const left = state.endTimestamp - Date.now();
    if (left <= 0) {
      state.remainingMs = 0;
      completeCurrentSession();
      return;
    }

    state.remainingMs = left;
    const sec = Math.ceil(left / 1000);
    if (sec !== lastRenderedSecond) {
      lastRenderedSecond = sec;
      renderTimer();
    }
  }

  function startTickInterval() {
    stopTickInterval();
    lastRenderedSecond = Math.ceil(state.remainingMs / 1000);
    timerIntervalId = window.setInterval(tickTimer, 250);
  }

  function toggleTimer() {
    if (state.isRunning) {
      if (state.endTimestamp !== null) {
        state.remainingMs = Math.max(0, state.endTimestamp - Date.now());
      }
      state.isRunning = false;
      state.endTimestamp = null;
      stopTickInterval();
      saveState();
      renderTimer();
      notify(`${MODES[state.mode].label} timer paused at ${formatTime(state.remainingMs)}.`);
    } else {
      if (state.remainingMs <= 0) {
        state.remainingMs = getModeDurationMs(state.mode);
      }
      state.isRunning = true;
      state.endTimestamp = Date.now() + state.remainingMs;
      saveState();
      renderTimer();
      startTickInterval();
      notify(`${MODES[state.mode].label} timer started.`);
    }
  }

  function resetTimer() {
    stopTickInterval();
    state.isRunning = false;
    state.endTimestamp = null;
    state.remainingMs = getModeDurationMs(state.mode);
    saveState();
    renderTimer();
    notify(`${MODES[state.mode].label} timer reset to ${formatTime(state.remainingMs)}.`);
  }

  function switchMode(nextMode) {
    if (!Object.prototype.hasOwnProperty.call(MODES, nextMode)) return;
    if (state.mode === nextMode) return;
    stopTickInterval();
    state.mode = nextMode;
    state.isRunning = false;
    state.endTimestamp = null;
    state.remainingMs = getModeDurationMs(nextMode);
    saveState();
    renderTimer();
    notify(`Switched to ${MODES[nextMode].label} mode (${formatTime(state.remainingMs)}).`);
  }

  // Task list rendering and actions
  function renderTasks() {
    const total = state.tasks.length;
    const completed = state.tasks.filter((t) => t.completed).length;

    if (total === 0) {
      taskSummary.textContent = '0 tasks';
    } else {
      taskSummary.textContent = `${completed} of ${total} done`;
    }

    filterBtns.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.filter === state.filter));
    });

    clearCompletedBtn.hidden = completed === 0;

    const visibleTasks = state.tasks.filter((task) => {
      if (state.filter === 'active') return !task.completed;
      if (state.filter === 'done') return task.completed;
      return true;
    });

    taskList.innerHTML = '';

    if (visibleTasks.length === 0) {
      emptyState.hidden = false;
      if (total === 0) {
        emptyStateTitle.textContent = 'Your garden bed is clear';
        emptyStateText.textContent = 'Add a small, doable task above to get started.';
      } else if (state.filter === 'active') {
        emptyStateTitle.textContent = 'Everything is tended to';
        emptyStateText.textContent = 'All your tasks are complete. Add a new one whenever you are ready.';
      } else {
        emptyStateTitle.textContent = 'No completed tasks yet';
        emptyStateText.textContent = 'Check off a task to watch your garden grow.';
      }
      return;
    }

    emptyState.hidden = true;
    const fragment = document.createDocumentFragment();

    visibleTasks.forEach((task) => {
      const li = document.createElement('li');
      li.className = task.completed ? 'task-item is-completed' : 'task-item';
      li.dataset.id = task.id;

      const label = document.createElement('label');
      label.className = 'task-label';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'task-checkbox';
      checkbox.checked = task.completed;
      checkbox.addEventListener('change', () => toggleTask(task.id));

      const textSpan = document.createElement('span');
      textSpan.className = 'task-text';
      textSpan.textContent = task.text;

      label.appendChild(checkbox);
      label.appendChild(textSpan);

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'delete-btn';
      deleteBtn.setAttribute('aria-label', `Delete task: ${task.text}`);
      deleteBtn.title = 'Delete task';

      const trashSvg = svgEl('svg', {
        viewBox: '0 0 20 20',
        width: 16,
        height: 16,
        fill: 'none',
        'aria-hidden': 'true',
      });
      trashSvg.appendChild(svgEl('path', {
        d: 'M4.5 6H15.5M8 6V4.5C8 4.2 8.2 4 8.5 4H11.5C11.8 4 12 4.2 12 4.5V6M6 6L6.7 15.2C6.8 15.7 7.2 16 7.7 16H12.3C12.8 16 13.2 15.7 13.3 15.2L14 6',
        stroke: 'currentColor',
        'stroke-width': 1.6,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }));
      deleteBtn.appendChild(trashSvg);
      deleteBtn.addEventListener('click', () => deleteTask(task.id));

      li.appendChild(label);
      li.appendChild(deleteBtn);
      fragment.appendChild(li);
    });

    taskList.appendChild(fragment);
  }

  function clearTaskError() {
    taskError.hidden = true;
    taskError.textContent = '';
    taskInput.removeAttribute('aria-invalid');
  }

  function showTaskError(message) {
    taskError.textContent = message;
    taskError.hidden = false;
    taskInput.setAttribute('aria-invalid', 'true');
  }

  function addTask(rawText) {
    const text = rawText.trim();
    if (!text) {
      showTaskError('Please enter a task before adding.');
      taskInput.focus();
      return;
    }

    clearTaskError();
    state.tasks.unshift({
      id: createId(),
      text: text.slice(0, 160),
      completed: false,
      createdAt: Date.now(),
    });

    if (state.filter === 'done') {
      state.filter = 'all';
    }

    saveState();
    renderTasks();
    renderGarden();
    taskInput.value = '';
    taskInput.focus();
    notify(`Added task: ${text}`);
  }

  function toggleTask(id) {
    const task = state.tasks.find((t) => t.id === id);
    if (!task) return;

    const visibleBefore = Array.from(taskList.querySelectorAll('.task-item'));
    const domIdx = visibleBefore.findIndex((el) => el.dataset.id === id);

    task.completed = !task.completed;
    saveState();
    renderTasks();
    renderGarden();

    // Keep keyboard focus on the toggled checkbox, or move sensibly if filtered out
    const refreshed = taskList.querySelector(`li[data-id="${CSS.escape(id)}"] .task-checkbox`);
    if (refreshed) {
      refreshed.focus();
    } else {
      const visibleAfter = Array.from(taskList.querySelectorAll('.task-item'));
      if (visibleAfter.length > 0) {
        const target = visibleAfter[Math.min(domIdx, visibleAfter.length - 1)];
        const nextFocus = target.querySelector('.task-checkbox');
        if (nextFocus) nextFocus.focus();
      } else {
        taskInput.focus();
      }
    }

    notify(
      task.completed
        ? `Completed task: ${task.text}`
        : `Marked task active: ${task.text}`
    );
  }

  function deleteTask(id) {
    const idx = state.tasks.findIndex((t) => t.id === id);
    if (idx === -1) return;

    const visibleBefore = Array.from(taskList.querySelectorAll('.task-item'));
    const domIdx = visibleBefore.findIndex((el) => el.dataset.id === id);
    const [removed] = state.tasks.splice(idx, 1);

    saveState();
    renderTasks();
    renderGarden();

    // Restore sensible focus after deletion
    const visibleAfter = Array.from(taskList.querySelectorAll('.task-item'));
    if (visibleAfter.length > 0) {
      const target = visibleAfter[Math.min(domIdx, visibleAfter.length - 1)];
      const nextFocus = target.querySelector('.task-checkbox');
      if (nextFocus) nextFocus.focus();
    } else {
      taskInput.focus();
    }

    notify(`Deleted task: ${removed.text}`);
  }

  function clearCompletedTasks() {
    const count = state.tasks.filter((t) => t.completed).length;
    if (count === 0) return;
    state.tasks = state.tasks.filter((t) => !t.completed);
    saveState();
    renderTasks();
    renderGarden();
    taskInput.focus();
    notify(`Cleared ${count} completed ${count === 1 ? 'task' : 'tasks'}.`, { toast: true });
  }

  // Event listeners
  themeToggle.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    saveState();
    applyTheme();
    notify(`Switched to ${state.theme} theme.`);
  });

  soundToggle.addEventListener('click', () => {
    state.soundEnabled = !state.soundEnabled;
    saveState();
    applySoundToggle();
    notify(state.soundEnabled ? 'Completion chime enabled.' : 'Completion chime muted.');
  });

  modeTabs.forEach((tab, index) => {
    tab.addEventListener('click', () => switchMode(tab.dataset.mode));

    tab.addEventListener('keydown', (event) => {
      let targetIdx = null;
      if (event.key === 'ArrowRight') targetIdx = (index + 1) % MODE_ORDER.length;
      else if (event.key === 'ArrowLeft') targetIdx = (index - 1 + MODE_ORDER.length) % MODE_ORDER.length;
      else if (event.key === 'Home') targetIdx = 0;
      else if (event.key === 'End') targetIdx = MODE_ORDER.length - 1;

      if (targetIdx !== null) {
        event.preventDefault();
        const nextMode = MODE_ORDER[targetIdx];
        switchMode(nextMode);
        modeTabs[targetIdx].focus();
      }
    });
  });

  toggleTimerBtn.addEventListener('click', toggleTimer);
  resetTimerBtn.addEventListener('click', resetTimer);

  if (durationDecBtn && durationIncBtn && customMinutesInput) {
    durationDecBtn.addEventListener('click', () => {
      setModeDuration(state.mode, state.durations[state.mode] - 1);
    });
    durationIncBtn.addEventListener('click', () => {
      setModeDuration(state.mode, state.durations[state.mode] + 1);
    });
    customMinutesInput.addEventListener('change', () => {
      setModeDuration(state.mode, customMinutesInput.value);
    });
    customMinutesInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        setModeDuration(state.mode, customMinutesInput.value);
        customMinutesInput.blur();
      }
    });
  }

  taskForm.addEventListener('submit', (event) => {
    event.preventDefault();
    addTask(taskInput.value);
  });

  taskInput.addEventListener('input', () => {
    if (!taskError.hidden) clearTaskError();
  });

  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filter = btn.dataset.filter;
      saveState();
      renderTasks();
      notify(`Showing ${state.filter} tasks.`);
    });
  });

  clearCompletedBtn.addEventListener('click', clearCompletedTasks);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.isRunning) {
      tickTimer();
    }
  });

  // Optional Focus Lock bridge (Browser Extension + Local Windows Helper)
  function parseCommaList(str) {
    return String(str || '')
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function isFocusLockActiveNow() {
    return Boolean(
      state.focusLock &&
      state.focusLock.enabled &&
      state.isRunning &&
      state.mode === 'work'
    );
  }

  function renderFocusLockUI() {
    if (!focusLockToggle) return;
    focusLockToggle.checked = Boolean(state.focusLock.enabled);
    if (document.activeElement !== blockedSitesInput) blockedSitesInput.value = state.focusLock.blockedSites;
    if (document.activeElement !== blockedAppsInput) blockedAppsInput.value = state.focusLock.blockedApps;
    blockedAppActionSelect.value = state.focusLock.appAction;

    extStatusPill.classList.toggle('is-connected', extConnected);
    extStatusText.textContent = extConnected ? 'Extension: Ready' : 'Extension: Off';

    desktopStatusPill.classList.toggle('is-connected', desktopConnected);
    desktopStatusText.textContent = desktopConnected ? 'Desktop: Ready' : 'Desktop: Offline';

    lockEmergencyBtn.hidden = !isFocusLockActiveNow();
  }

  function buildLockPayload(forceInactive = false) {
    const active = !forceInactive && isFocusLockActiveNow();
    return {
      active,
      endsAt: active ? state.endTimestamp : null,
      blockedSites: parseCommaList(state.focusLock.blockedSites),
      blockedApps: parseCommaList(state.focusLock.blockedApps),
      action: state.focusLock.appAction,
    };
  }

  function syncFocusLock(forceInactive = false) {
    const payload = buildLockPayload(forceInactive);
    renderFocusLockUI();

    // 1. Notify Chrome/Edge extension (works over file://, localhost, and Vercel)
    try {
      window.postMessage({ type: 'FOCUS_GARDEN_LOCK', payload }, '*');
    } catch {
      // Ignore messaging failures
    }

    // 2. Notify optional local Windows desktop app blocker helper (127.0.0.1:47821)
    if (typeof window.fetch === 'function' && (desktopConnected || payload.active)) {
      window.fetch(`${DESKTOP_BLOCKER_URL}/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
        .then((res) => {
          const ok = res.ok;
          if (desktopConnected !== ok) {
            desktopConnected = ok;
            renderFocusLockUI();
          }
        })
        .catch(() => {
          if (desktopConnected) {
            desktopConnected = false;
            renderFocusLockUI();
          }
        });
    }

    // Maintain gentle 4s heartbeat while locked so desktop helper never hits fail-safe timeout
    if (payload.active && lockHeartbeatId === null) {
      lockHeartbeatId = window.setInterval(() => {
        if (isFocusLockActiveNow()) {
          syncFocusLock(false);
        } else {
          window.clearInterval(lockHeartbeatId);
          lockHeartbeatId = null;
        }
      }, 4000);
    } else if (!payload.active && lockHeartbeatId !== null) {
      window.clearInterval(lockHeartbeatId);
      lockHeartbeatId = null;
    }
  }

  function checkDesktopBlockerHealth() {
    if (typeof window.fetch !== 'function') return;
    window.fetch(`${DESKTOP_BLOCKER_URL}/health`, { method: 'GET' })
      .then((res) => res.ok)
      .then((ok) => {
        if (desktopConnected !== ok) {
          desktopConnected = ok;
          renderFocusLockUI();
        }
      })
      .catch(() => {
        if (desktopConnected) {
          desktopConnected = false;
          renderFocusLockUI();
        }
      });
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data || typeof event.data !== 'object') return;
    if (event.data.type === 'FOCUS_GARDEN_EXT_READY') {
      extConnected = true;
      renderFocusLockUI();
      if (isFocusLockActiveNow()) syncFocusLock(false);
    }
  });

  if (focusLockToggle) {
    focusLockToggle.addEventListener('change', () => {
      state.focusLock.enabled = focusLockToggle.checked;
      saveState();
      syncFocusLock(!state.focusLock.enabled);
      notify(
        state.focusLock.enabled
          ? 'Focus Lock enabled. Distracting sites & apps will pause during Work sessions.'
          : 'Focus Lock turned off. Everything is unlocked.',
        { toast: true }
      );
    });
    blockedSitesInput.addEventListener('change', () => {
      state.focusLock.blockedSites = blockedSitesInput.value.trim();
      saveState();
      syncFocusLock(false);
    });
    blockedAppsInput.addEventListener('change', () => {
      state.focusLock.blockedApps = blockedAppsInput.value.trim();
      saveState();
      syncFocusLock(false);
    });
    blockedAppActionSelect.addEventListener('change', () => {
      state.focusLock.appAction = blockedAppActionSelect.value === 'close' ? 'close' : 'minimize';
      saveState();
      syncFocusLock(false);
    });
    lockEmergencyBtn.addEventListener('click', () => {
      state.focusLock.enabled = false;
      saveState();
      syncFocusLock(true);
      notify('Focus Lock unlocked.', { toast: true });
    });
  }

  window.addEventListener('pagehide', () => {
    try {
      window.postMessage({ type: 'FOCUS_GARDEN_LOCK', payload: { active: false } }, '*');
      if (navigator.sendBeacon && desktopConnected) {
        const blob = new Blob([JSON.stringify({ active: false })], { type: 'application/json' });
        navigator.sendBeacon(`${DESKTOP_BLOCKER_URL}/state`, blob);
      }
    } catch {
      // Ignore unload cleanup errors
    }
  });

  // Initial render
  applyTheme();
  applySoundToggle();
  renderCycleAndStats();
  renderTimer();
  renderTasks();
  renderGarden();
  renderFocusLockUI();
  window.postMessage({ type: 'FOCUS_GARDEN_EXT_PING' }, '*');
  checkDesktopBlockerHealth();
  desktopHealthTimerId = window.setInterval(checkDesktopBlockerHealth, 8000);
  void desktopHealthTimerId;

  if (state.isRunning) {
    startTickInterval();
  }
})();
