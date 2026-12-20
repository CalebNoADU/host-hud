/**
 * Host Command HUD — Pixel 11 Pro Encrypted Companion PWA
 * Zero personal data in source. All state decrypted client-side via Web Crypto AES-256-GCM.
 */

const STORAGE_PAIR_KEY = 'host_hud_pair_v1';
const STORAGE_CACHE_KEY = 'host_hud_cache_v1';
const GIST_FILENAME = 'host_hud.enc.json';

let currentState = null;
let demoMode = false;

const $ = (id) => document.getElementById(id);

function announce(msg) {
  const live = $('liveStatus');
  if (live) live.textContent = msg;
}

function base64UrlToBytes(str) {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function getUkParts(date = new Date()) {
  const dtf = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(dtf.formatToParts(date).map((p) => [p.type, p.value]));
  const hour = parts.hour === '24' ? 0 : parseInt(parts.hour, 10);
  const minute = parseInt(parts.minute, 10);
  return {
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
    minutesOfDay: hour * 60 + minute,
    clock: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  };
}

function formatDelta(mins) {
  const a = Math.abs(Math.round(mins));
  const h = Math.floor(a / 60);
  const m = a % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

function loadPairConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_PAIR_KEY);
    if (!raw) return null;
    const cfg = JSON.parse(raw);
    return cfg?.gistId && cfg?.key ? cfg : null;
  } catch {
    return null;
  }
}

function savePairConfig(cfg) {
  localStorage.setItem(STORAGE_PAIR_KEY, JSON.stringify({ gistId: cfg.gistId.trim(), key: cfg.key.trim() }));
}

function clearPairConfig() {
  localStorage.removeItem(STORAGE_PAIR_KEY);
  localStorage.removeItem(STORAGE_CACHE_KEY);
}

function captureHashPairing() {
  if (!location.hash || location.hash.length < 2) return false;
  const params = new URLSearchParams(location.hash.slice(1));
  const gistId = params.get('gist');
  const key = params.get('key');
  if (gistId && key) {
    savePairConfig({ gistId, key });
    history.replaceState(null, '', location.pathname + location.search);
    return true;
  }
  return false;
}

async function decryptEnvelope(envelopeJson, keyBase64Url) {
  const env = typeof envelopeJson === 'string' ? JSON.parse(envelopeJson) : envelopeJson;
  if (!env || env.alg !== 'A256GCM' || !env.iv || !env.ct) {
    throw new Error('Unexpected encrypted payload format.');
  }
  const keyBytes = base64UrlToBytes(keyBase64Url);
  const iv = base64UrlToBytes(env.iv);
  const ct = base64UrlToBytes(env.ct);
  const cryptoKey = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['decrypt']);
  const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, cryptoKey, ct);
  return JSON.parse(new TextDecoder().decode(plainBuf));
}

async function fetchAndDecrypt(cfg) {
  const url = `https://api.github.com/gists/${encodeURIComponent(cfg.gistId)}`;
  const res = await fetch(url, {
    cache: 'no-store',
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) throw new Error(`Sync failed (HTTP ${res.status}). Check Gist ID and connection.`);
  const gist = await res.json();
  const fileObj = gist?.files?.[GIST_FILENAME];
  if (!fileObj?.content) throw new Error(`Missing ${GIST_FILENAME} in Gist.`);
  return decryptEnvelope(fileObj.content, cfg.key);
}

function getCheckedSet(dateKey) {
  try {
    return new Set(JSON.parse(localStorage.getItem(`host_hud_checks_${dateKey}`) || '[]'));
  } catch {
    return new Set();
  }
}

function toggleChecked(dateKey, id, checked) {
  const set = getCheckedSet(dateKey);
  if (checked) set.add(id);
  else set.delete(id);
  localStorage.setItem(`host_hud_checks_${dateKey}`, JSON.stringify([...set]));
}

function buildDemoState() {
  const uk = getUkParts();
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    ukDate: uk.dateKey,
    ukClock: uk.clock,
    freshness: 'fresh',
    today: {
      dayTitle: 'TODAY — Demo Preview',
      dayType: 'Sample Open Day · Client-side Encrypted PWA Preview',
      calendarAlert: null,
      syncedAt: 'Demo Mode',
      p0Items: [
        { id: 'demo-1', title: 'Scan pairing QR from MacBook HostHUD', detail: 'Decrypts your live daily briefing strictly on-device.', checked: false, links: [] },
        { id: 'demo-2', title: 'Install to Pixel Home Screen', detail: 'Chrome Menu → Add to Home screen → Install.', checked: false, links: [] },
      ],
      scheduleBlocks: [
        { startMin: 7 * 60, endMin: 12 * 60, timeRange: '07:00 – 12:00', title: 'Deep Work Block', detail: 'High-focus morning sprint' },
        { startMin: 12 * 60, endMin: 13 * 60, timeRange: '12:00 – 13:00', title: 'Lunch & Daylight Walk', detail: 'Hard 13:00 caffeine cut-off' },
        { startMin: 17 * 60 + 15, endMin: 18 * 60, timeRange: '17:15 – 18:00', title: 'Training', detail: 'Resistance or Zone 2 session' },
      ],
      deadlines: [
        { doBy: 'Wed', realDeadline: 'Thu', item: 'Example Task', nextStep: 'Pulled forward ahead of busy shift' },
      ],
    },
    registry: {
      workspaces: [
        { tier: 'P0', name: 'Workspace A', status: 'Active', nextAction: 'Pair device to view real items' },
      ],
    },
    gmail: { runTime: 'Demo', newDraftsCount: 0, newActionCount: 0, highlights: [] },
    stagedQueue: [],
    nightwatch: { runTime: 'Demo', testSummary: 'All checks green' },
    automations: [
      { id: 'demo-auto', label: 'Sync Relay', freshness: 'fresh' },
    ],
    links: { todayDocUrl: '', drivePackUrl: '' },
  };
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function render(state) {
  const uk = getUkParts();
  const nowMin = uk.minutesOfDay;
  const isCurfew = nowMin >= 21 * 60 || nowMin < 5 * 60 + 30;

  $('onboardingCard').hidden = true;
  document.title = `${state.today.dayTitle} | Host HUD`;
  $('dayTitle').textContent = state.today.dayTitle;

  const dot = $('freshDot');
  dot.className = `brand-dot ${state.freshness || 'stale'}`;
  const freshText = state.freshness === 'fresh' ? 'Fresh' : state.freshness === 'retrying' ? 'Retrying' : 'Stale';
  $('subMeta').textContent = `${uk.clock} UK · ${freshText}${demoMode ? ' · Demo' : ''} · ${state.today.dayType.slice(0, 48)}`;
  $('scheduleClockBadge').textContent = `${uk.clock} UK`;

  // Alert banner
  if (state.today.calendarAlert) {
    $('alertBanner').hidden = false;
    $('alertText').textContent = state.today.calendarAlert;
  } else {
    $('alertBanner').hidden = true;
  }

  // Current & Next block
  const blocks = [...(state.today.scheduleBlocks || [])].sort((a, b) => a.startMin - b.startMin);
  let cur = null;
  let nxt = null;
  for (const b of blocks) {
    if (!cur && nowMin >= b.startMin && nowMin < b.endMin) cur = b;
    else if (!nxt && b.startMin > nowMin) nxt = b;
  }

  const nowCard = $('nowCard');
  nowCard.classList.toggle('curfew', isCurfew);
  if (cur) {
    const span = Math.max(1, cur.endMin - cur.startMin);
    const prog = Math.min(1, Math.max(0, (nowMin - cur.startMin) / span));
    $('nowLabel').textContent = `NOW · ${cur.timeRange}`;
    $('nowRemaining').textContent = `${formatDelta(cur.endMin - nowMin)} left`;
    $('nowTitle').textContent = cur.title;
    $('nowDetail').textContent = cur.detail || '';
    $('nowProgress').value = prog;
    $('nowProgress').hidden = false;
  } else {
    $('nowLabel').textContent = isCurfew ? 'CURFEW WINDOW' : 'OPEN BUFFER';
    $('nowRemaining').textContent = `${uk.clock} UK`;
    $('nowTitle').textContent = isCurfew ? 'Screen Curfew Active' : 'No active scheduled block';
    $('nowDetail').textContent = isCurfew ? 'Wrap up, plug phone outside bedroom, wind down for sleep.' : 'Good window for light reset or next P0 item.';
    $('nowProgress').value = isCurfew ? 1 : 0;
  }

  if (nxt) {
    $('nextRow').hidden = false;
    $('nextText').textContent = `${nxt.timeRange} ${nxt.title}`;
    $('nextDelta').textContent = `in ${formatDelta(nxt.startMin - nowMin)}`;
  } else {
    $('nextRow').hidden = true;
  }

  // Anchors
  const anchorsGrid = $('anchorsGrid');
  anchorsGrid.replaceChildren();
  const defs = [
    { icon: '☕', label: 'Caffeine', target: 13 * 60 },
    { icon: '🍽', label: 'Kitchen', target: 20 * 60 + 30 },
    { icon: '🌙', label: 'Curfew', target: 21 * 60 },
    { icon: '🛏', label: 'Lights Out', target: 22 * 60 + 15 },
  ];
  for (const d of defs) {
    const passed = nowMin >= d.target;
    const tile = el('div', `anchor-tile${passed ? ' passed' : ''}`);
    const hh = String(Math.floor(d.target / 60)).padStart(2, '0');
    const mm = String(d.target % 60).padStart(2, '0');
    tile.append(
      el('span', 'a-label', `${d.icon} ${d.label}`),
      el('span', 'a-val', passed ? `${hh}:${mm} ✓` : formatDelta(d.target - nowMin)),
    );
    anchorsGrid.append(tile);
  }

  // Links
  const docUrl = state.links?.todayDocUrl;
  const docLink = $('todayDocLinkTop');
  if (docUrl) {
    docLink.href = docUrl;
    docLink.hidden = false;
  } else {
    docLink.hidden = true;
  }
  const driveUrl = state.links?.drivePackUrl;
  const driveLink = $('drivePackLink');
  if (driveUrl) {
    driveLink.href = driveUrl;
    driveLink.hidden = false;
  } else {
    driveLink.hidden = true;
  }

  // P0 items
  const checkedSet = getCheckedSet(uk.dateKey);
  const p0List = $('p0List');
  p0List.replaceChildren();
  for (const item of state.today.p0Items || []) {
    const isDone = item.checked || checkedSet.has(item.id);
    const row = el('div', `p0-item${isDone ? ' done' : ''}`);
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.id = `p0-${item.id}`;
    cb.checked = isDone;
    cb.addEventListener('change', () => {
      toggleChecked(uk.dateKey, item.id, cb.checked);
      row.classList.toggle('done', cb.checked);
    });
    const body = el('div', 'p0-body');
    const label = el('label', 'p0-title', item.title);
    label.htmlFor = cb.id;
    body.append(label);
    if (item.detail) body.append(el('p', 'p0-detail', item.detail));
    row.append(cb, body);
    p0List.append(row);
  }

  // Deadlines table
  const dlBody = $('deadlinesBody');
  dlBody.replaceChildren();
  for (const d of state.today.deadlines || []) {
    const tr = document.createElement('tr');
    tr.append(
      el('td', '', d.doBy),
      el('td', '', d.realDeadline),
      el('td', '', d.item),
    );
    dlBody.append(tr);
  }

  // Full schedule
  const schedList = $('scheduleList');
  schedList.replaceChildren();
  for (const b of blocks) {
    const isNow = cur && cur.startMin === b.startMin && cur.title === b.title;
    const isDone = nowMin >= b.endMin;
    const card = el('article', `sched-item${isNow ? ' now' : ''}${isDone ? ' done' : ''}`);
    const top = el('div', 'sched-top');
    top.append(el('span', 'sched-time', b.timeRange));
    if (isNow) top.append(el('span', 'chip', 'NOW'));
    else if (isDone) top.append(el('span', 'chip', 'Done'));
    card.append(top, el('h3', 'sched-title', b.title));
    if (b.detail) card.append(el('p', 'sched-detail', b.detail));
    schedList.append(card);
  }

  // Pulse & Queue
  $('pulseGmail').textContent = `Gmail Digest: ${state.gmail?.newDraftsCount ?? 0} new draft(s), ${state.gmail?.newActionCount ?? 0} new action (${state.gmail?.runTime || '—'})`;
  $('pulseNightwatch').textContent = `Nightwatch: ${state.nightwatch?.testSummary || '—'} (${state.nightwatch?.runTime || '—'})`;

  const autoList = $('automationList');
  autoList.replaceChildren();
  for (const a of state.automations || []) {
    const icon = a.freshness === 'fresh' ? '●' : a.freshness === 'retrying' ? '▲' : '○';
    autoList.append(el('span', `auto-pill ${a.freshness}`, `${icon} ${a.label}`));
  }

  const queueList = $('queueList');
  queueList.replaceChildren();
  for (const q of state.stagedQueue || []) {
    const card = el('article', 'card queue-card');
    card.append(el('h3', '', q.title));
    if (q.window) card.append(el('p', 'muted', q.window.slice(0, 140)));
    const actions = el('div', 'queue-actions');
    if (q.portalUrl) {
      const a = el('a', 'link-pill', 'Open Portal');
      a.href = q.portalUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      actions.append(a);
    }
    if (q.drivePdfUrl) {
      const a = el('a', 'link-pill', 'Cover Letter PDF');
      a.href = q.drivePdfUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      actions.append(a);
    }
    if (actions.childNodes.length) card.append(actions);
    queueList.append(card);
  }

  const wsList = $('workspacesList');
  wsList.replaceChildren();
  for (const w of state.registry?.workspaces || []) {
    const card = el('article', 'card queue-card');
    card.append(el('h3', '', `${w.tier} · ${w.name}`), el('p', 'muted', w.nextAction));
    wsList.append(card);
  }
}

function setActiveTab(name) {
  const tabs = document.querySelectorAll('[role="tab"]');
  for (const tab of tabs) {
    const active = tab.dataset.tab === name;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    const panel = document.getElementById(tab.getAttribute('aria-controls'));
    if (panel) panel.hidden = !active;
  }
}

function setupTabs() {
  const tablist = document.querySelector('[role="tablist"]');
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  for (const tab of tabs) {
    tab.addEventListener('click', () => setActiveTab(tab.dataset.tab));
  }
  tablist.addEventListener('keydown', (e) => {
    const idx = tabs.indexOf(document.activeElement);
    if (idx < 0) return;
    let next = idx;
    if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
    else return;
    e.preventDefault();
    tabs[next].focus();
    setActiveTab(tabs[next].dataset.tab);
  });
}

function showOnboarding() {
  $('onboardingCard').hidden = false;
  $('panel-now').hidden = true;
  $('panel-schedule').hidden = true;
  $('panel-queue').hidden = true;
}

async function syncLive(showErrors = false) {
  const cfg = loadPairConfig();
  if (!cfg) {
    if (!demoMode) showOnboarding();
    return;
  }
  demoMode = false;
  try {
    const state = await fetchAndDecrypt(cfg);
    currentState = state;
    localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(state));
    setActiveTab(document.querySelector('[role="tab"][aria-selected="true"]')?.dataset.tab || 'now');
    render(state);
    announce('Briefing synced and decrypted.');
  } catch (err) {
    if (showErrors) {
      $('dialogMsg').textContent = err.message || String(err);
    }
    announce('Offline or sync failed; showing cached state.');
  }
}

function setupDialog() {
  const dialog = $('settingsDialog');
  const openDialog = () => {
    const cfg = loadPairConfig();
    $('gistIdInput').value = cfg?.gistId || '';
    $('keyInput').value = cfg?.key || '';
    $('dialogMsg').textContent = '';
    if (!dialog.open) dialog.showModal();
  };

  // Fallback for browsers without declarative command/commandfor support
  if (!('commandForElement' in HTMLButtonElement.prototype)) {
    $('settingsBtn').addEventListener('click', openDialog);
  } else {
    $('settingsBtn').addEventListener('click', () => {
      const cfg = loadPairConfig();
      $('gistIdInput').value = cfg?.gistId || '';
      $('keyInput').value = cfg?.key || '';
      $('dialogMsg').textContent = '';
    });
  }

  $('openSettingsOnboardBtn').addEventListener('click', openDialog);

  // Light-dismiss fallback for browsers without closedby support (Safari)
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      const inside = r.top <= event.clientY && event.clientY <= r.bottom && r.left <= event.clientX && event.clientX <= r.right;
      if (!inside) dialog.close();
    });
  }

  $('savePairBtn').addEventListener('click', async () => {
    const gistId = $('gistIdInput').value.trim();
    const key = $('keyInput').value.trim();
    if (!gistId || !key) {
      $('dialogMsg').textContent = 'Please enter both Gist ID and AES-256-GCM key.';
      return;
    }
    $('dialogMsg').textContent = 'Testing decryption...';
    try {
      const state = await fetchAndDecrypt({ gistId, key });
      savePairConfig({ gistId, key });
      currentState = state;
      demoMode = false;
      localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(state));
      setActiveTab('now');
      render(state);
      dialog.close();
      announce('Paired and synced.');
    } catch (err) {
      $('dialogMsg').textContent = err.message || 'Decryption failed.';
    }
  });

  $('clearPairBtn').addEventListener('click', () => {
    clearPairConfig();
    currentState = null;
    demoMode = false;
    dialog.close();
    $('dayTitle').textContent = 'Host Command HUD';
    $('subMeta').textContent = 'Unpaired · Client-side AES-256-GCM';
    $('freshDot').className = 'brand-dot';
    showOnboarding();
    announce('Device unpaired.');
  });
}

function init() {
  setupTabs();
  setupDialog();

  $('refreshBtn').addEventListener('click', () => syncLive(false));
  $('previewDemoBtn').addEventListener('click', () => {
    demoMode = true;
    currentState = buildDemoState();
    setActiveTab('now');
    render(currentState);
  });

  const justPaired = captureHashPairing();

  // Instant offline cache render
  if (!justPaired) {
    try {
      const cached = localStorage.getItem(STORAGE_CACHE_KEY);
      if (cached && loadPairConfig()) {
        currentState = JSON.parse(cached);
        setActiveTab('now');
        render(currentState);
      }
    } catch {
      // ignore corrupted cache
    }
  }

  if (loadPairConfig()) {
    syncLive(false);
  } else {
    showOnboarding();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && loadPairConfig()) {
      syncLive(false);
    }
  });

  setInterval(() => {
    if (currentState) render(currentState);
  }, 30_000);

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init();
