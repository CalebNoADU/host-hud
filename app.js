/**
 * Host Command HUD — Pixel 11 Pro Encrypted Companion PWA
 * Blunt Swiss-industrial UI. Zero personal data in source; AES-256-GCM decrypted client-side.
 */

const STORAGE_PAIR_KEY = 'host_hud_pair_v1';
const STORAGE_CACHE_KEY = 'host_hud_cache_v1';
const STORAGE_COMPACT_KEY = 'host_hud_compact_v1';
const STORAGE_SURFACE_KEY = 'host_hud_surface_v2';
const GIST_FILENAME = 'host_hud.enc.json';

let currentState = null;
let demoMode = false;
let compactMode = localStorage.getItem(STORAGE_COMPACT_KEY) === '1';
let surfaceMode = localStorage.getItem(STORAGE_SURFACE_KEY) || 'antigravity';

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
    month: 'short',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(dtf.formatToParts(date).map((p) => [p.type, p.value]));
  const hour = parts.hour === '24' ? 0 : parseInt(parts.hour, 10);
  const minute = parseInt(parts.minute, 10);
  const numMonth = String(new Date(date.toLocaleString('en-US', { timeZone: 'Europe/London' })).getMonth() + 1).padStart(2, '0');
  return {
    dateKey: `${parts.year}-${numMonth}-${parts.day}`,
    shortDate: `${parts.weekday} ${parseInt(parts.day, 10)} ${parts.month}`.toUpperCase(),
    minutesOfDay: hour * 60 + minute,
    clock: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  };
}

function formatDelta(mins) {
  const a = Math.abs(Math.round(mins));
  const h = Math.floor(a / 60);
  const m = a % 60;
  return h > 0 ? `${h}h${String(m).padStart(2, '0')}m` : `${m}m`;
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
  if (!res.ok) throw new Error(`HTTP ${res.status} — check Gist ID or connection.`);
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
      dayTitle: 'TODAY — DEMO',
      dayType: 'Open Day',
      bluntAlert: null,
      p0Items: [
        { id: 'd1', title: 'Pair Pixel 11 Pro via QR', shortTitle: 'SCAN QR FROM MACBOOK HOSTHUD', detail: 'Decrypts live state strictly on-device.', checked: false },
        { id: 'd2', title: 'Install to Home Screen', shortTitle: 'INSTALL WEBAPP IN CHROME', detail: 'Menu → Add to Home screen → Install.', checked: false },
      ],
      scheduleBlocks: [
        { startMin: 6 * 60, endMin: 7 * 60, timeRange: '06:00 – 07:00', title: 'Wake', command: 'GO HYDRATE', subcue: 'Drink 500mL water now' },
        { startMin: 7 * 60, endMin: 12 * 60, timeRange: '07:00 – 12:00', title: 'Study', command: 'GO STUDY', subcue: '90m single-task · Phone DND' },
        { startMin: 19 * 60 + 50, endMin: 20 * 60 + 30, timeRange: '19:50 – 20:30', title: 'Dinner', command: 'GO EAT', subcue: 'Kitchen shuts 20:30 · Wash up' },
        { startMin: 20 * 60 + 30, endMin: 21 * 60, timeRange: '20:30 – 21:00', title: 'Shower + Mg', command: 'GO WASH · TAKE MAGNESIUM', subcue: 'Warm shower · 200mg Mg' },
        { startMin: 21 * 60, endMin: 22 * 60, timeRange: '21:00 – 22:00', title: 'Curfew', command: 'SCREENS OFF', subcue: 'Phone out · Read 45m' },
        { startMin: 22 * 60, endMin: 22 * 60 + 15, timeRange: '22:00 – 22:15', title: 'Sleep', command: 'GO SLEEP', subcue: 'Lights out 22:15' },
      ],
      deadlines: [
        { doBy: 'Wed', realDeadline: 'Thu', item: 'Example Coursework', nextStep: 'Pulled forward ahead of shift' },
      ],
    },
    registry: { workspaces: [{ tier: 'P0', name: 'Demo Workspace', status: 'Active', nextAction: 'Pair device to see real data' }] },
    gmail: { runTime: 'Demo', newDraftsCount: 0, newActionCount: 0 },
    stagedQueue: [],
    nightwatch: { runTime: 'Demo', testSummary: '5/5 PASS' },
    automations: [{ id: 'demo', label: 'Sync Relay', freshness: 'fresh' }],
    links: { todayDocUrl: '', drivePackUrl: '' },
  };
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function applySurfaceMode() {
  if (surfaceMode === 'obsidian') {
    document.documentElement.dataset.surface = 'obsidian';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#0B0D10');
  } else {
    delete document.documentElement.dataset.surface;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#FBF6EB');
  }
  const sel = $('surfaceSelect');
  if (sel) sel.value = surfaceMode;
}

function applyCompactUI() {
  const btn = $('compactBtn');
  const details = $('expandedDetails');
  if (btn) btn.setAttribute('aria-pressed', String(compactMode));
  if (details) details.hidden = compactMode;
}

function showStateView(mode) {
  $('loadingSkeleton').hidden = mode !== 'loading';
  $('errorCard').hidden = mode !== 'error';
  $('onboardingCard').hidden = mode !== 'onboarding';
  if (mode !== 'ready') {
    $('panel-now').hidden = true;
    $('panel-schedule').hidden = true;
    $('panel-queue').hidden = true;
  }
}

function shortShiftLabel(today) {
  if (today.bluntAlert) {
    const m = today.bluntAlert.match(/(\d{2}:\d{2}[–-]\d{2}:\d{2})/);
    if (m) return `SHIFT ${m[1]}`;
  }
  if ((today.dayType || '').toLowerCase().includes('shift')) return 'SHIFT DAY';
  if ((today.dayType || '').toLowerCase().includes('break')) return 'OPEN DAY';
  return 'ACTIVE DAY';
}

function render(state) {
  const uk = getUkParts();
  const nowMin = uk.minutesOfDay;
  const isCurfew = nowMin >= 21 * 60 || nowMin < 5 * 60 + 30;

  showStateView('ready');
  setActiveTab(document.querySelector('[role="tab"][aria-selected="true"]')?.dataset.tab || 'now');

  const dot = $('freshDot');
  dot.className = `status-dot ${state.freshness === 'fresh' ? 'fresh' : ''}`;
  $('headerMeta').textContent = `${uk.shortDate} · ${shortShiftLabel(state.today)}`;
  $('subMeta').textContent = `${uk.clock} UK${demoMode ? ' · DEMO' : ''}${state.freshness !== 'fresh' ? ` · ${(state.freshness || 'STALE').toUpperCase()}` : ''}`;
  $('scheduleClockBadge').textContent = `${uk.clock} UK`;

  const blocks = [...(state.today.scheduleBlocks || [])].sort((a, b) => a.startMin - b.startMin);
  let cur = null;
  let nxt = null;
  for (const b of blocks) {
    if (!cur && nowMin >= b.startMin && nowMin < b.endMin) cur = b;
    else if (!nxt && b.startMin > nowMin) nxt = b;
  }

  let heroCmd = 'GO HYDRATE';
  let heroSub = 'Open window · Drink water or pick next P0';
  let pct = 0;

  if (cur) {
    heroCmd = (cur.command || cur.title).toUpperCase();
    heroSub = cur.subcue || cur.detail || '';
    const span = Math.max(1, cur.endMin - cur.startMin);
    pct = Math.min(100, Math.max(0, Math.round(((nowMin - cur.startMin) / span) * 100)));
    $('nowLabel').textContent = `NOW · ${cur.timeRange}`;
    $('nowRemaining').textContent = `${formatDelta(cur.endMin - nowMin)} LEFT`;
  } else if (nowMin >= 22 * 60 || nowMin < 5 * 60 + 30) {
    heroCmd = 'GO SLEEP';
    heroSub = 'Lights out 22:15';
    pct = 100;
    $('nowLabel').textContent = `NOW · ${uk.clock} UK`;
    $('nowRemaining').textContent = 'CURFEW';
  } else if (isCurfew) {
    heroCmd = 'SCREENS OFF';
    heroSub = 'Phone outside bedroom · Read 45m';
    pct = 100;
    $('nowLabel').textContent = `NOW · ${uk.clock} UK`;
    $('nowRemaining').textContent = 'CURFEW';
  } else {
    $('nowLabel').textContent = `NOW · ${uk.clock} UK`;
    $('nowRemaining').textContent = 'OPEN';
  }

  document.title = `${heroCmd} | Host HUD`;
  $('nowCommand').textContent = heroCmd;
  $('nowSubcue').textContent = heroSub;
  $('nowProgressFill').style.width = `${pct}%`;
  $('nowProgressBar').setAttribute('aria-valuenow', String(pct));

  if (nxt) {
    $('nextRow').hidden = false;
    $('nextCommand').textContent = (nxt.command || nxt.title).toUpperCase();
    $('nextTime').textContent = (nxt.timeRange || '').split('–')[0].trim();
  } else {
    $('nextRow').hidden = true;
  }

  // Anchors (3 clean tabular blocks, zero emojis)
  const anchorsGrid = $('anchorsGrid');
  anchorsGrid.replaceChildren();
  const defs = [
    { label: 'NO CAFFEINE', target: 13 * 60 },
    { label: 'KITCHEN SHUT', target: 20 * 60 + 30 },
    { label: 'SCREENS OFF', target: 21 * 60 },
  ];
  for (const d of defs) {
    const passed = nowMin >= d.target;
    const delta = d.target - nowMin;
    const soon = !passed && delta <= 60;
    const tile = el('div', `anchor-tile${passed ? ' passed' : ''}${soon ? ' soon' : ''}`);
    const hh = String(Math.floor(d.target / 60)).padStart(2, '0');
    const mm = String(d.target % 60).padStart(2, '0');
    tile.append(
      el('span', 'a-label', d.label),
      el('span', 'a-val tabular', passed ? `${hh}:${mm} DONE` : formatDelta(delta)),
    );
    anchorsGrid.append(tile);
  }

  // Links
  const docUrl = state.links?.todayDocUrl;
  $('todayDocLinkTop').hidden = !docUrl;
  if (docUrl) $('todayDocLinkTop').href = docUrl;
  const driveUrl = state.links?.drivePackUrl;
  $('drivePackLink').hidden = !driveUrl;
  if (driveUrl) $('drivePackLink').href = driveUrl;

  // P0s
  const checkedSet = getCheckedSet(uk.dateKey);
  const p0List = $('p0List');
  p0List.replaceChildren();
  const p0s = state.today.p0Items || [];
  if (!p0s.length) {
    p0List.append(el('p', 'empty-state', 'ALL CLEAR — NO P0s'));
  } else {
    for (const item of p0s) {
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
      const label = el('label', 'p0-title', item.shortTitle || item.title);
      label.htmlFor = cb.id;
      body.append(label);
      if (item.detail) body.append(el('p', 'p0-detail', item.detail.slice(0, 140)));
      row.append(cb, body);
      p0List.append(row);
    }
  }

  // Deadlines
  const dlBody = $('deadlinesBody');
  dlBody.replaceChildren();
  const dls = state.today.deadlines || [];
  if (!dls.length) {
    const tr = document.createElement('tr');
    const td = el('td', '', 'NO UPCOMING DEADLINES');
    td.colSpan = 3;
    tr.append(td);
    dlBody.append(tr);
  } else {
    for (const d of dls) {
      const tr = document.createElement('tr');
      tr.append(el('td', 'tabular', d.doBy), el('td', 'tabular', d.realDeadline), el('td', '', d.item));
      dlBody.append(tr);
    }
  }

  // Footer
  $('footLeft').textContent = `DRAFTS ${state.gmail?.newDraftsCount ?? 0} · QUEUE ${(state.stagedQueue || []).length}`;
  $('footRight').textContent = `TESTS ${(state.nightwatch?.testSummary || '—').replace(' test scripts passed.', ' OK')}`;

  // Schedule
  const schedList = $('scheduleList');
  schedList.replaceChildren();
  if (!blocks.length) {
    schedList.append(el('p', 'empty-state', 'NO SCHEDULE BLOCKS LOADED'));
  } else {
    for (const b of blocks) {
      const isNow = cur && cur.startMin === b.startMin && cur.title === b.title;
      const isDone = nowMin >= b.endMin;
      const card = el('article', `sched-item${isNow ? ' now' : ''}${isDone ? ' done' : ''}`);
      const top = el('div', 'sched-top');
      top.append(el('span', 'sched-time tabular', b.timeRange));
      if (isNow) top.append(el('span', 'eyebrow', 'NOW'));
      card.append(
        top,
        el('h3', 'sched-cmd', (b.command || b.title).toUpperCase()),
        el('p', 'sched-sub', b.subcue || b.detail || ''),
      );
      schedList.append(card);
    }
  }

  // Queue & Pulse
  $('pulseGmail').textContent = `GMAIL · ${state.gmail?.newDraftsCount ?? 0} DRAFT · ${state.gmail?.newActionCount ?? 0} ACTION`;
  $('pulseNightwatch').textContent = `NIGHTWATCH · ${state.nightwatch?.testSummary || '—'}`;
  const autoList = $('automationList');
  autoList.replaceChildren();
  for (const a of state.automations || []) {
    autoList.append(el('span', `auto-pill ${a.freshness}`, a.label.toUpperCase()));
  }

  const queueList = $('queueList');
  queueList.replaceChildren();
  const queue = state.stagedQueue || [];
  if (!queue.length) {
    queueList.append(el('p', 'empty-state', 'QUEUE EMPTY'));
  } else {
    for (const q of queue) {
      const card = el('article', 'surface-block queue-card');
      card.append(el('h3', '', q.title));
      const actions = el('div', 'queue-actions');
      if (q.portalUrl) {
        const a = el('a', 'ghost-link', 'PORTAL ↗');
        a.href = q.portalUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        actions.append(a);
      }
      if (q.drivePdfUrl) {
        const a = el('a', 'ghost-link', 'COVER PDF ↗');
        a.href = q.drivePdfUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        actions.append(a);
      }
      if (actions.childNodes.length) card.append(actions);
      queueList.append(card);
    }
  }

  const wsList = $('workspacesList');
  wsList.replaceChildren();
  for (const w of state.registry?.workspaces || []) {
    const card = el('article', 'surface-block queue-card');
    card.append(el('h3', '', `${w.tier} · ${w.name}`), el('p', 'hero-sub', w.nextAction));
    wsList.append(card);
  }

  applyCompactUI();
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
    tab.addEventListener('click', () => {
      if (!currentState && !demoMode) return;
      setActiveTab(tab.dataset.tab);
    });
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
    if (currentState || demoMode) setActiveTab(tabs[next].dataset.tab);
  });
}

async function syncLive() {
  const cfg = loadPairConfig();
  if (!cfg) {
    if (!demoMode) showStateView('onboarding');
    return;
  }
  demoMode = false;
  if (!currentState) showStateView('loading');
  try {
    const state = await fetchAndDecrypt(cfg);
    currentState = state;
    localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(state));
    render(state);
    announce('Briefing synced.');
  } catch (err) {
    if (!currentState) {
      $('freshDot').className = 'status-dot error';
      $('errorText').textContent = err.message || 'Unable to decrypt remote state.';
      showStateView('error');
    }
    announce('Sync failed.');
  }
}

function setupDialog() {
  const dialog = $('settingsDialog');
  const openDialog = () => {
    const cfg = loadPairConfig();
    $('gistIdInput').value = cfg?.gistId || '';
    $('keyInput').value = cfg?.key || '';
    if ($('surfaceSelect')) $('surfaceSelect').value = surfaceMode;
    $('dialogMsg').textContent = '';
    if (!dialog.open) dialog.showModal();
  };

  $('surfaceSelect')?.addEventListener('change', (e) => {
    surfaceMode = e.target.value;
    localStorage.setItem(STORAGE_SURFACE_KEY, surfaceMode);
    applySurfaceMode();
  });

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
  $('errorSettingsBtn').addEventListener('click', openDialog);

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
      $('dialogMsg').textContent = 'Enter both Gist ID and key.';
      return;
    }
    $('dialogMsg').textContent = 'Decrypting...';
    try {
      const state = await fetchAndDecrypt({ gistId, key });
      savePairConfig({ gistId, key });
      currentState = state;
      demoMode = false;
      localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(state));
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
    $('headerMeta').textContent = 'HOST HUD';
    $('subMeta').textContent = 'UNPAIRED';
    $('freshDot').className = 'status-dot';
    showStateView('onboarding');
    announce('Device unpaired.');
  });
}

function init() {
  applySurfaceMode();
  setupTabs();
  setupDialog();

  $('compactBtn').addEventListener('click', () => {
    compactMode = !compactMode;
    localStorage.setItem(STORAGE_COMPACT_KEY, compactMode ? '1' : '0');
    applyCompactUI();
  });
  $('refreshBtn').addEventListener('click', () => syncLive());
  $('retryErrorBtn').addEventListener('click', () => syncLive());
  $('previewDemoBtn').addEventListener('click', () => {
    demoMode = true;
    currentState = buildDemoState();
    render(currentState);
  });

  const justPaired = captureHashPairing();
  if (!justPaired) {
    try {
      const cached = localStorage.getItem(STORAGE_CACHE_KEY);
      if (cached && loadPairConfig()) {
        currentState = JSON.parse(cached);
        render(currentState);
      }
    } catch {
      // ignore corrupted cache
    }
  }

  if (loadPairConfig()) {
    syncLive();
  } else {
    showStateView('onboarding');
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && loadPairConfig()) syncLive();
  });

  setInterval(() => {
    if (currentState) render(currentState);
  }, 30_000);

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init();
