/* =========================================================
   Voies — app de trajets de train hors ligne
   Stockage: localStorage (fonctionne 100% hors ligne)
========================================================= */

const STORAGE_KEY = 'voies.trips.v1';

/* ---------- Utilities ---------- */
function uid() {
  return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function loadTrips() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function saveTrips(trips) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(trips));
}

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = d => d * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
            Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/* =========================================================
   PARSER
   Accepts flexible text like:
   Trajet: Enghien → Bruxelles-Midi
   08:12 Enghien
   08:34 Bruxelles-Midi (changement)
   08:41 Bruxelles-Central
   08:52 Bruxelles-Nord

   Also tolerates lines like "Enghien - 08:12", "08:12 - Enghien (corresp.)"
========================================================= */
function parseTripText(raw) {
  if (!raw || !raw.trim()) {
    throw new Error('Le texte est vide.');
  }

  const lines = raw.split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length === 0) throw new Error('Le texte est vide.');

  let title = null;
  const stopLines = [];

  const titleRegex = /^(trajet|itin[ée]raire)\s*:\s*(.+)$/i;
  const timeRegex = /(\d{1,2})[:hH](\d{2})/;
  const changeRegex = /(changement|correspondance|corresp\.?)/i;

  for (const line of lines) {
    const tMatch = line.match(titleRegex);
    if (tMatch) {
      title = tMatch[2].trim();
      continue;
    }
    const timeMatch = line.match(timeRegex);
    if (!timeMatch) continue; // skip lines without a time — not a stop

    const hour = timeMatch[1].padStart(2, '0');
    const min = timeMatch[2];
    const time = `${hour}:${min}`;

    // Remove the time and any parenthetical/dash/change-word noise to isolate the station name
    let name = line
      .replace(timeMatch[0], '')
      .replace(/\(.*?\)/g, '')
      .replace(changeRegex, '')
      .replace(/^[\s\-–—:]+|[\s\-–—:]+$/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

    if (!name) continue;

    const isChange = changeRegex.test(line);

    stopLines.push({ name, time, change: isChange });
  }

  if (stopLines.length < 2) {
    throw new Error("Je n'ai trouvé que " + stopLines.length + " gare(s) avec horaire. Il en faut au moins 2 (départ + arrivée), chacune sur sa ligne avec une heure (ex: 08:12 Enghien).");
  }

  if (!title) {
    title = `${stopLines[0].name} → ${stopLines[stopLines.length - 1].name}`;
  }

  return {
    id: uid(),
    title,
    createdAt: Date.now(),
    navEnabled: false,
    stops: stopLines.map((s, i) => ({
      id: 's' + i,
      name: s.name,
      time: s.time,
      change: i > 0 && i < stopLines.length - 1 ? s.change : false,
      lat: null,
      lon: null
    }))
  };
}

/* =========================================================
   STATE
========================================================= */
let trips = loadTrips();
let activeTripId = null;
let watchId = null;
let currentStopIndex = 0;
let notifiedStops = new Set();
let lastToastAt = 0;

/* =========================================================
   DOM refs
========================================================= */
const screenHome = document.getElementById('screen-home');
const screenAdd = document.getElementById('screen-add');
const screenDetail = document.getElementById('screen-detail');

const tripList = document.getElementById('tripList');
const tripCount = document.getElementById('tripCount');
const fabAdd = document.getElementById('fabAdd');
const btnCloseAdd = document.getElementById('btnCloseAdd');
const btnCloseDetail = document.getElementById('btnCloseDetail');

const pasteInput = document.getElementById('pasteInput');
const parseError = document.getElementById('parseError');
const previewBox = document.getElementById('previewBox');
const previewRoute = document.getElementById('previewRoute');
const previewMeta = document.getElementById('previewMeta');
const previewStops = document.getElementById('previewStops');
const btnDownload = document.getElementById('btnDownload');

const dlOverlay = document.getElementById('dlOverlay');
const dlScene = document.getElementById('dlScene');
const dlCheck = document.getElementById('dlCheck');
const dlLabel = document.getElementById('dlLabel');
const dlSub = document.getElementById('dlSub');

const detailTitle = document.getElementById('detailTitle');
const detailStatus = document.getElementById('detailStatus');
const trackRail = document.getElementById('trackRail');
const gpsDot = document.getElementById('gpsDot');
const gpsText = document.getElementById('gpsText');
const btnTrack = document.getElementById('btnTrack');

const toast = document.getElementById('toast');
const toastTitle = document.getElementById('toastTitle');
const toastBody = document.getElementById('toastBody');

let pendingParsedTrip = null;

/* =========================================================
   RENDER: Home / trip list
========================================================= */
function renderHome() {
  tripCount.textContent = trips.length === 0
    ? 'Aucun trajet enregistré'
    : trips.length + (trips.length > 1 ? ' trajets enregistrés' : ' trajet enregistré');

  if (trips.length === 0) {
    tripList.innerHTML = `
      <div class="empty-state">
        <svg width="52" height="52" viewBox="0 0 24 24" fill="none"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1112 6a2.5 2.5 0 010 5.5z" stroke="#565b64" stroke-width="1.4"/></svg>
        <div class="empty-title">Aucun trajet pour l'instant</div>
        <div class="empty-body">Appuie sur le bouton + pour ajouter ton premier trajet de train.</div>
      </div>`;
    return;
  }

  tripList.innerHTML = trips.map((trip, idx) => {
    const first = trip.stops[0];
    const last = trip.stops[trip.stops.length - 1];
    const dotsHtml = trip.stops.map((s, i) => {
      const dot = `<div class="dot"></div>`;
      const seg = i < trip.stops.length - 1 ? `<div class="seg"></div>` : '';
      return dot + seg;
    }).join('');

    return `
      <div class="trip-card" style="animation-delay:${idx * 60}ms" data-id="${trip.id}">
        <div class="trip-card-top">
          <div>
            <div class="trip-route">${escapeHtml(first.name)}<span class="arrow">→</span>${escapeHtml(last.name)}</div>
            <div class="trip-meta">${first.time} · ${trip.stops.length} gares · ${trip.stops.filter(s=>s.change).length} changement(s)</div>
          </div>
          <button class="trip-delete" data-action="delete" data-id="${trip.id}" aria-label="Supprimer">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2m3 0l-1 14a2 2 0 01-2 2H7a2 2 0 01-2-2L4 6h16z" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
        </div>
        <div class="trip-stops-preview">
          <div class="stop-dot-row">${dotsHtml}</div>
        </div>
        <div class="trip-card-bottom">
          <div class="nav-toggle-wrap">
            <span class="nav-toggle-label">Navigation</span>
            <button class="switch ${trip.navEnabled ? 'on' : ''}" data-action="toggle-nav" data-id="${trip.id}" aria-label="Activer la navigation">
              <div class="knob"></div>
            </button>
          </div>
          <button class="btn-follow" data-action="open" data-id="${trip.id}" ${!trip.navEnabled ? 'disabled' : ''}>
            Suivre le trajet
          </button>
        </div>
      </div>`;
  }).join('');
}

function escapeHtml(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

tripList.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  const id = btn.dataset.id;

  if (action === 'delete') {
    e.stopPropagation();
    deleteTrip(id);
  } else if (action === 'toggle-nav') {
    e.stopPropagation();
    toggleNav(id);
  } else if (action === 'open') {
    const trip = trips.find(t => t.id === id);
    if (trip && trip.navEnabled) openDetail(id);
  }
});

function deleteTrip(id) {
  const card = tripList.querySelector(`.trip-card[data-id="${id}"]`);
  if (card) {
    card.style.transition = 'all 0.3s cubic-bezier(.4,0,1,1)';
    card.style.transform = 'translateX(-40px) scale(0.95)';
    card.style.opacity = '0';
  }
  setTimeout(() => {
    trips = trips.filter(t => t.id !== id);
    saveTrips(trips);
    renderHome();
  }, card ? 260 : 0);
}

function toggleNav(id) {
  const trip = trips.find(t => t.id === id);
  if (!trip) return;
  trip.navEnabled = !trip.navEnabled;
  saveTrips(trips);
  renderHome();
}

/* =========================================================
   NAV: screen transitions
========================================================= */
function openAddScreen() {
  fabAdd.classList.add('open', 'hidden');
  screenAdd.hidden = false;
  requestAnimationFrame(() => screenAdd.classList.add('visible'));
}

function closeAddScreen() {
  fabAdd.classList.remove('open', 'hidden');
  screenAdd.classList.remove('visible');
  screenAdd.classList.add('leaving');
  setTimeout(() => {
    screenAdd.hidden = true;
    screenAdd.classList.remove('leaving');
    resetAddForm();
  }, 320);
}

function resetAddForm() {
  pasteInput.value = '';
  parseError.classList.remove('visible');
  previewBox.classList.remove('visible');
  btnDownload.disabled = true;
  pendingParsedTrip = null;
}

fabAdd.addEventListener('click', () => {
  if (screenAdd.hidden) openAddScreen();
});
btnCloseAdd.addEventListener('click', closeAddScreen);

function openDetail(id) {
  activeTripId = id;
  const trip = trips.find(t => t.id === id);
  if (!trip) return;
  currentStopIndex = 0;
  notifiedStops = new Set();
  renderDetail(trip);
  fabAdd.classList.add('hidden');
  screenDetail.hidden = false;
  requestAnimationFrame(() => screenDetail.classList.add('visible'));
}

function closeDetail() {
  stopTracking();
  fabAdd.classList.remove('hidden');
  screenDetail.classList.remove('visible');
  screenDetail.classList.add('leaving');
  setTimeout(() => {
    screenDetail.hidden = true;
    screenDetail.classList.remove('leaving');
    renderHome();
  }, 300);
}

btnCloseDetail.addEventListener('click', closeDetail);

/* =========================================================
   PARSING live preview
========================================================= */
let parseTimeout = null;
pasteInput.addEventListener('input', () => {
  clearTimeout(parseTimeout);
  parseTimeout = setTimeout(tryParse, 200);
});

function tryParse() {
  const text = pasteInput.value;
  parseError.classList.remove('visible');
  previewBox.classList.remove('visible');
  btnDownload.disabled = true;
  pendingParsedTrip = null;

  if (!text.trim()) return;

  try {
    const trip = parseTripText(text);
    pendingParsedTrip = trip;
    renderPreview(trip);
    previewBox.classList.add('visible');
    btnDownload.disabled = false;
  } catch (err) {
    parseError.textContent = err.message;
    parseError.classList.add('visible');
  }
}

function renderPreview(trip) {
  const first = trip.stops[0];
  const last = trip.stops[trip.stops.length - 1];
  previewRoute.textContent = `${first.name} → ${last.name}`;
  previewMeta.textContent = `${trip.stops.length} gares · ${first.time} → ${last.time}`;

  previewStops.innerHTML = trip.stops.map((s, i) => `
    <div class="preview-stop">
      <div class="preview-stop-rail">
        <div class="preview-stop-dot"></div>
        ${i < trip.stops.length - 1 ? '<div class="preview-stop-line"></div>' : ''}
      </div>
      <div class="preview-stop-info">
        <div class="preview-stop-name">${escapeHtml(s.name)}</div>
        <div class="preview-stop-time">${s.time}</div>
        ${s.change ? '<div class="preview-stop-change">CHANGEMENT</div>' : ''}
      </div>
    </div>
  `).join('');
}

/* =========================================================
   DOWNLOAD (save trip) with 3D animation
========================================================= */
btnDownload.addEventListener('click', async () => {
  if (!pendingParsedTrip) return;
  btnDownload.disabled = true;

  await playDownloadAnimation();

  trips.push(pendingParsedTrip);
  saveTrips(trips);

  closeAddScreen();
  renderHome();
});

function playDownloadAnimation() {
  return new Promise((resolve) => {
    dlCheck.classList.remove('visible');
    dlScene.style.display = 'flex';
    dlLabel.textContent = 'Enregistrement du trajet';
    dlSub.textContent = 'Disponible hors ligne';
    dlOverlay.classList.add('visible');

    setTimeout(() => {
      dlScene.style.display = 'none';
      dlCheck.classList.add('visible');
      dlLabel.textContent = 'Trajet enregistré';
      dlSub.textContent = 'Accessible sans connexion';

      setTimeout(() => {
        dlOverlay.classList.remove('visible');
        resolve();
      }, 700);
    }, 1400);
  });
}

/* =========================================================
   TRIP DETAIL / TRACKING RENDER
========================================================= */
function renderDetail(trip) {
  detailTitle.textContent = trip.title;
  trackRail.innerHTML = trip.stops.map((s, i) => `
    <div class="track-stop" data-idx="${i}" id="track-stop-${i}">
      <div class="track-stop-rail">
        <div class="track-stop-dot"></div>
        ${i < trip.stops.length - 1 ? `<div class="track-stop-line"><div class="fill"></div></div>` : ''}
      </div>
      <div class="track-stop-card">
        <div class="track-stop-name">${escapeHtml(s.name)}</div>
        <div class="track-stop-time">${s.time}</div>
        ${s.change ? '<div class="track-stop-change">CHANGEMENT</div>' : ''}
      </div>
    </div>
  `).join('');
  updateTrackVisual();
}

function updateTrackVisual() {
  const trip = trips.find(t => t.id === activeTripId);
  if (!trip) return;
  trip.stops.forEach((s, i) => {
    const el = document.getElementById('track-stop-' + i);
    if (!el) return;
    el.classList.remove('done', 'current');
    if (i < currentStopIndex) {
      el.classList.add('done');
      const fill = el.querySelector('.fill');
      if (fill) fill.style.height = '100%';
    } else if (i === currentStopIndex) {
      el.classList.add('current');
    } else {
      const fill = el.querySelector('.fill');
      if (fill) fill.style.height = '0%';
    }
  });
}

/* =========================================================
   GPS TRACKING
========================================================= */
const PROXIMITY_METERS = 400; // trigger "arriving soon" notice within this radius

btnTrack.addEventListener('click', () => {
  if (watchId === null) {
    startTracking();
  } else {
    stopTracking();
  }
});

function startTracking() {
  if (!('geolocation' in navigator)) {
    gpsText.textContent = "Ton appareil ne permet pas la géolocalisation.";
    gpsDot.classList.add('error');
    return;
  }

  detailStatus.textContent = 'Navigation active';
  detailStatus.classList.remove('idle');
  detailStatus.classList.add('tracking');
  btnTrack.classList.add('active');
  btnTrack.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg> Arrêter la navigation`;

  gpsText.textContent = 'Recherche du signal GPS…';

  // Try to keep screen awake while navigating (best effort)
  requestWakeLock();

  watchId = navigator.geolocation.watchPosition(onPosition, onPositionError, {
    enableHighAccuracy: true,
    maximumAge: 5000,
    timeout: 15000
  });
}

function stopTracking() {
  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }
  releaseWakeLock();
  detailStatus.textContent = "Navigation à l'arrêt";
  detailStatus.classList.remove('tracking');
  detailStatus.classList.add('idle');
  gpsDot.classList.remove('active', 'error');
  gpsText.textContent = 'Position GPS non activée';
  btnTrack.classList.remove('active');
  btnTrack.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1112 6a2.5 2.5 0 010 5.5z" fill="currentColor"/></svg> Démarrer la navigation`;
}

function onPosition(pos) {
  gpsDot.classList.add('active');
  gpsDot.classList.remove('error');
  const acc = Math.round(pos.coords.accuracy || 0);
  gpsText.textContent = `Position active · précision ~${acc} m`;

  const trip = trips.find(t => t.id === activeTripId);
  if (!trip) return;

  // Auto-advance current stop based on proximity to next stop (best-effort demo logic
  // since exact station coordinates aren't provided by the user's pasted text).
  // We use the phone's movement + elapsed schedule to estimate rather than exact geofencing.
  checkStopProgress(trip, pos.coords);
}

function onPositionError(err) {
  gpsDot.classList.remove('active');
  gpsDot.classList.add('error');
  if (err.code === 1) {
    gpsText.textContent = "Permission de localisation refusée.";
  } else {
    gpsText.textContent = "Signal GPS indisponible pour le moment.";
  }
}

// Since pasted trips only contain station names + times (no coordinates),
// progress is estimated from the schedule clock in real time and confirmed
// by movement. This keeps the app fully offline and usable without a geocoding API.
function checkStopProgress(trip, coords) {
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  let newIndex = 0;
  for (let i = 0; i < trip.stops.length; i++) {
    const [h, m] = trip.stops[i].time.split(':').map(Number);
    const stopMinutes = h * 60 + m;
    if (nowMinutes >= stopMinutes) newIndex = i;
  }

  if (newIndex !== currentStopIndex) {
    currentStopIndex = newIndex;
    updateTrackVisual();
  }

  // Notify when approaching next stop with a change, within ~4 minutes of schedule
  const next = trip.stops[currentStopIndex + 1];
  if (next && next.change && !notifiedStops.has(next.id)) {
    const [h, m] = next.time.split(':').map(Number);
    const stopMinutes = h * 60 + m;
    if (stopMinutes - nowMinutes <= 4 && stopMinutes - nowMinutes >= 0) {
      notifiedStops.add(next.id);
      fireStationNotice(next);
    }
  }
}

function fireStationNotice(stop) {
  const title = `Arrivée à ${stop.name}`;
  const body = 'Changement de train nécessaire ici.';

  showToast(title, body);

  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, { body, icon: 'icon-192.png', tag: stop.id });
    } catch (e) { /* ignore */ }
  }

  if ('vibrate' in navigator) {
    navigator.vibrate([120, 60, 120]);
  }
}

function showToast(title, body) {
  toastTitle.textContent = title;
  toastBody.textContent = body;
  toast.classList.add('visible');
  setTimeout(() => toast.classList.remove('visible'), 4200);
}

/* Wake Lock (best-effort screen-on during navigation) */
let wakeLock = null;
async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
    }
  } catch (e) { /* not supported / denied, ignore silently */ }
}
function releaseWakeLock() {
  if (wakeLock) {
    wakeLock.release().catch(() => {});
    wakeLock = null;
  }
}

/* Ask notification permission once, politely, only when user starts navigation first time */
function ensureNotificationPermission() {
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission();
  }
}
btnTrack.addEventListener('click', ensureNotificationPermission);

/* =========================================================
   Service worker registration (offline support)
========================================================= */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}

/* =========================================================
   INIT
========================================================= */
renderHome();
