'use strict';

const ALARM_NAME = 'fg-lock-expiry';
const STATE_KEY = 'fgLockState';
const RULE_ID_BASE = 1000;
const MAX_RULES = 200;

function normalizeDomain(raw) {
  if (typeof raw !== 'string') return '';
  let d = raw.trim().toLowerCase();
  d = d.replace(/^https?:\/\//, '');
  d = d.replace(/^www\./, '');
  d = d.split('/')[0].split('?')[0].split('#')[0].split(':')[0];
  if (!d || d.length > 253 || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)) return '';
  return d;
}

async function clearBlockRules() {
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existing.map((r) => r.id);
  if (removeRuleIds.length) {
    await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds });
  }
}

function matchBlockedDomain(urlStr, domains) {
  if (!urlStr || !domains.length) return '';
  try {
    const u = new URL(urlStr);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    const host = u.hostname.toLowerCase();
    for (const d of domains) {
      if (host === d || host.endsWith('.' + d)) return d;
    }
  } catch {
    return '';
  }
  return '';
}

function blockedPageUrl(domain, endsAt) {
  return chrome.runtime.getURL(`blocked.html?site=${encodeURIComponent(domain)}&endsAt=${endsAt || ''}`);
}

async function redirectOpenBlockedTabs(domains, endsAt) {
  if (!domains.length || !chrome.tabs) return;
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (!tab.id || !tab.url) continue;
      const hit = matchBlockedDomain(tab.url, domains);
      if (hit) {
        await chrome.tabs.update(tab.id, { url: blockedPageUrl(hit, endsAt) });
      }
    }
  } catch {
    // Ignore tab permission/closed-tab race errors
  }
}

async function applyLockState(payload) {
  const active = Boolean(payload && payload.active);
  const endsAt = typeof payload?.endsAt === 'number' ? payload.endsAt : null;
  const now = Date.now();

  if (!active || (endsAt !== null && endsAt <= now)) {
    await clearBlockRules();
    await chrome.alarms.clear(ALARM_NAME);
    await chrome.storage.local.set({
      [STATE_KEY]: { active: false, endsAt: null, domains: [] },
    });
    return { active: false, domains: [] };
  }

  const rawSites = Array.isArray(payload.blockedSites) ? payload.blockedSites : [];
  const domains = Array.from(new Set(rawSites.map(normalizeDomain).filter(Boolean))).slice(0, MAX_RULES);

  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  const removeRuleIds = existing.map((r) => r.id);

  const addRules = domains.map((domain, idx) => ({
    id: RULE_ID_BASE + idx,
    priority: 1,
    action: {
      type: 'redirect',
      redirect: {
        extensionPath: `/blocked.html?site=${encodeURIComponent(domain)}&endsAt=${endsAt || ''}`,
      },
    },
    condition: {
      requestDomains: [domain],
      resourceTypes: ['main_frame'],
    },
  }));

  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds, addRules });
  await chrome.storage.local.set({
    [STATE_KEY]: { active: true, endsAt, domains },
  });

  // Also pause any already-open distracting tabs immediately
  await redirectOpenBlockedTabs(domains, endsAt);

  await chrome.alarms.clear(ALARM_NAME);
  if (endsAt && endsAt > now) {
    chrome.alarms.create(ALARM_NAME, { when: endsAt + 1000 });
  } else {
    // Fail-safe auto-unlock if no end timestamp is provided (max 3 hours)
    chrome.alarms.create(ALARM_NAME, { delayInMinutes: 180 });
  }

  return { active: true, domains };
}

// Fallback listener catches SPA/cached navigations immediately as well
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  const url = changeInfo.url || tab?.url;
  if (!url || (!url.startsWith('http://') && !url.startsWith('https://'))) return;
  const data = await chrome.storage.local.get(STATE_KEY);
  const s = data[STATE_KEY];
  if (!s || !s.active || !Array.isArray(s.domains) || !s.domains.length) return;
  if (s.endsAt && s.endsAt <= Date.now()) {
    await applyLockState({ active: false });
    return;
  }
  const hit = matchBlockedDomain(url, s.domains);
  if (hit) {
    chrome.tabs.update(tabId, { url: blockedPageUrl(hit, s.endsAt) }).catch(() => {});
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;

  if (message.type === 'SET_LOCK_STATE') {
    applyLockState(message.payload)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message.type === 'GET_LOCK_STATE') {
    chrome.storage.local.get(STATE_KEY).then((data) => {
      const s = data[STATE_KEY] || { active: false, endsAt: null, domains: [] };
      if (s.active && s.endsAt && s.endsAt <= Date.now()) {
        applyLockState({ active: false }).then(() => sendResponse({ active: false, endsAt: null, domains: [] }));
      } else {
        sendResponse(s);
      }
    });
    return true;
  }

  if (message.type === 'EMERGENCY_UNLOCK') {
    applyLockState({ active: false }).then(() => sendResponse({ ok: true, active: false }));
    return true;
  }

  return false;
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    applyLockState({ active: false });
  }
});

chrome.runtime.onStartup.addListener(async () => {
  const data = await chrome.storage.local.get(STATE_KEY);
  const s = data[STATE_KEY];
  if (s && s.active && s.endsAt && s.endsAt <= Date.now()) {
    await applyLockState({ active: false });
  }
});
