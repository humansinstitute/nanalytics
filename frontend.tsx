const form = document.getElementById('registerForm') as HTMLFormElement;
const responseDiv = document.getElementById('response') as HTMLDivElement;
const submitBtn = document.getElementById('submitBtn') as HTMLButtonElement;
const siteInput = document.getElementById('site') as HTMLInputElement;
const refreshBtn = document.getElementById('refreshBtn') as HTMLButtonElement;
const siteNav = document.getElementById('siteNav') as HTMLElement;
const mainContent = document.getElementById('mainContent') as HTMLElement;
const cvmPubkeyValue = document.getElementById('cvmPubkeyValue') as HTMLElement;
const favoritesBar = document.getElementById('favoritesBar') as HTMLElement;
const favoritesContainer = document.getElementById('favoritesContainer') as HTMLElement;
const deleteModal = document.getElementById('deleteModal') as HTMLElement;
const deleteModalSiteName = document.getElementById('deleteModalSiteName') as HTMLElement;
const deleteModalCancel = document.getElementById('deleteModalCancel') as HTMLButtonElement;
const deleteModalConfirm = document.getElementById('deleteModalConfirm') as HTMLButtonElement;
const editModal = document.getElementById('editModal') as HTMLElement;
const editSiteNameInput = document.getElementById('editSiteName') as HTMLInputElement;
const editModalCancel = document.getElementById('editModalCancel') as HTMLButtonElement;
const editModalConfirm = document.getElementById('editModalConfirm') as HTMLButtonElement;
const menuToggle = document.getElementById('menuToggle') as HTMLButtonElement;
const sidebar = document.getElementById('sidebar') as HTMLElement;
const sidebarOverlay = document.getElementById('sidebarOverlay') as HTMLElement;

// Mobile sidebar toggle functions
function openSidebar() {
  sidebar.classList.add('open');
  sidebarOverlay.classList.add('active');
  menuToggle.classList.add('active');
  document.body.style.overflow = 'hidden';
}

function closeSidebar() {
  sidebar.classList.remove('open');
  sidebarOverlay.classList.remove('active');
  menuToggle.classList.remove('active');
  document.body.style.overflow = '';
}

function toggleSidebar() {
  if (sidebar.classList.contains('open')) {
    closeSidebar();
  } else {
    openSidebar();
  }
}

// Check if we're on mobile
function isMobile() {
  return window.innerWidth <= 767;
}

// Mobile sidebar event listeners
menuToggle.addEventListener('click', toggleSidebar);
sidebarOverlay.addEventListener('click', closeSidebar);

// Close sidebar on window resize if switching to desktop
window.addEventListener('resize', () => {
  if (!isMobile() && sidebar.classList.contains('open')) {
    closeSidebar();
  }
});

const MAX_FAVORITES = 5;
const STATS_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours
const DB_NAME = 'nanalytics';
const DB_VERSION = 1;
const STATS_STORE = 'siteStats';

let cachedSites: any[] = [];
let cvmPubkey = '';
let selectedSiteUuid: string | null = null;
let favoriteSiteUuids: string[] = loadFavoritesFromStorage();
let favoriteStats: Map<string, { total: number; today: number }> = new Map();
let db: IDBDatabase | null = null;
let pendingDeleteSiteUuid: string | null = null;
let pendingEditSiteUuid: string | null = null;

// Edit modal handlers
editModalCancel.addEventListener('click', hideEditModal);
editModalConfirm.addEventListener('click', confirmEditSite);
editModal.addEventListener('click', (e) => {
  if (e.target === editModal) hideEditModal();
});
editSiteNameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') confirmEditSite();
});

function showEditModal(siteUuid: string, currentName: string) {
  pendingEditSiteUuid = siteUuid;
  editSiteNameInput.value = currentName;
  editModal.classList.remove('hidden');
  editSiteNameInput.focus();
  editSiteNameInput.select();
}

function hideEditModal() {
  pendingEditSiteUuid = null;
  editModal.classList.add('hidden');
}

async function confirmEditSite() {
  if (!pendingEditSiteUuid) return;

  const siteUuid = pendingEditSiteUuid;
  const newName = editSiteNameInput.value.trim();

  if (!newName) {
    editSiteNameInput.focus();
    return;
  }

  editModalConfirm.disabled = true;
  editModalConfirm.textContent = 'Saving...';

  try {
    const response = await fetch(`/api/update-site/${siteUuid}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: newName }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Failed to update site');
    }

    // Refresh the sites list
    await loadSites();

    // Re-select the site to show updated name
    if (selectedSiteUuid === siteUuid) {
      const updatedSite = cachedSites.find(s => s.site_uuid === siteUuid);
      if (updatedSite) {
        renderSiteDetail(updatedSite);
      }
    }

    hideEditModal();
  } catch (error) {
    console.error('Edit site error:', error);
    alert(`Failed to update site: ${error instanceof Error ? error.message : 'Unknown error'}`);
  } finally {
    editModalConfirm.disabled = false;
    editModalConfirm.textContent = 'Save';
  }
}

// Delete modal handlers
deleteModalCancel.addEventListener('click', hideDeleteModal);
deleteModalConfirm.addEventListener('click', confirmDeleteSite);
deleteModal.addEventListener('click', (e) => {
  if (e.target === deleteModal) hideDeleteModal();
});

function showDeleteModal(siteUuid: string, siteName: string) {
  pendingDeleteSiteUuid = siteUuid;
  deleteModalSiteName.textContent = siteName;
  deleteModal.classList.remove('hidden');
}

function hideDeleteModal() {
  pendingDeleteSiteUuid = null;
  deleteModal.classList.add('hidden');
}

async function confirmDeleteSite() {
  if (!pendingDeleteSiteUuid) return;

  const siteUuid = pendingDeleteSiteUuid;
  deleteModalConfirm.disabled = true;
  deleteModalConfirm.textContent = 'Deleting...';

  try {
    const response = await fetch(`/api/delete-site/${siteUuid}`, {
      method: 'DELETE',
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Failed to delete site');
    }

    // Remove from favorites if it was favorited
    if (isFavorite(siteUuid)) {
      removeFavorite(siteUuid);
    }

    // Clear selection if this was the selected site
    if (selectedSiteUuid === siteUuid) {
      selectedSiteUuid = null;
      mainContent.innerHTML = '<div class="main-placeholder">Select a site to view details</div>';
    }

    // Refresh the sites list
    await loadSites();

    hideDeleteModal();
  } catch (error) {
    console.error('Delete site error:', error);
    alert(`Failed to delete site: ${error instanceof Error ? error.message : 'Unknown error'}`);
  } finally {
    deleteModalConfirm.disabled = false;
    deleteModalConfirm.textContent = 'Delete';
  }
}

// Initialize IndexedDB
async function initDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      db = request.result;
      resolve(db);
    };

    request.onupgradeneeded = (event) => {
      const database = (event.target as IDBOpenDBRequest).result;
      if (!database.objectStoreNames.contains(STATS_STORE)) {
        database.createObjectStore(STATS_STORE, { keyPath: 'siteUuid' });
      }
    };
  });
}

interface CachedStats {
  siteUuid: string;
  stats: any;
  fetchedAt: number;
}

async function getStatsFromDB(siteUuid: string): Promise<CachedStats | null> {
  if (!db) return null;

  return new Promise((resolve, reject) => {
    const transaction = db!.transaction(STATS_STORE, 'readonly');
    const store = transaction.objectStore(STATS_STORE);
    const request = store.get(siteUuid);

    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result || null);
  });
}

async function saveStatsToDB(siteUuid: string, stats: any): Promise<void> {
  if (!db) return;

  return new Promise((resolve, reject) => {
    const transaction = db!.transaction(STATS_STORE, 'readwrite');
    const store = transaction.objectStore(STATS_STORE);
    const data: CachedStats = {
      siteUuid,
      stats,
      fetchedAt: Date.now()
    };
    const request = store.put(data);

    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve();
  });
}

function isStatsStale(fetchedAt: number): boolean {
  return Date.now() - fetchedAt > STATS_MAX_AGE_MS;
}

// Initialize DB on load
initDB().catch(err => console.error('Failed to init IndexedDB:', err));

function loadFavoritesFromStorage(): string[] {
  try {
    const stored = localStorage.getItem('favoriteSiteUuids');
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    console.error('Failed to load favorites from storage:', e);
  }
  return [];
}

function saveFavoritesToStorage() {
  localStorage.setItem('favoriteSiteUuids', JSON.stringify(favoriteSiteUuids));
}

// Register form handler
form.addEventListener('submit', async (e) => {
  e.preventDefault();

  const siteName = siteInput.value.trim();
  if (!siteName) {
    showResponse({ error: 'Site name is required' }, true);
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Adding...';
  responseDiv.textContent = '';

  try {
    const response = await fetch('/api/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ siteName }),
    });

    const data = await response.json();

    if (!response.ok) {
      showResponse(data, true);
    } else {
      showResponse({ success: 'Site added!' }, false);
      siteInput.value = '';
      await loadSites();
      // Select the newly created site
      if (data.siteUuid) {
        selectSite(data.siteUuid);
      }
    }
  } catch (error) {
    showResponse({ error: error instanceof Error ? error.message : 'Unknown error' }, true);
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Add';
  }
});

// Refresh sites button handler
refreshBtn.addEventListener('click', loadSites);

loadConfig();

async function loadConfig() {
  try {
    const response = await fetch('/api/config');
    const data = await response.json();

    if (!response.ok || !data.cvmPubkey) {
      throw new Error(data.error || 'Missing CVM pubkey');
    }

    cvmPubkey = data.cvmPubkey;
    // Truncate pubkey for display in header
    cvmPubkeyValue.textContent = cvmPubkey.slice(0, 12) + '...' + cvmPubkey.slice(-8);
    cvmPubkeyValue.title = cvmPubkey;
    renderSiteNav();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to load CVM pubkey';
    cvmPubkeyValue.textContent = 'Error';
    cvmPubkeyValue.title = message;
    console.error(message);
  }
}

// Load sites function
async function loadSites() {
  refreshBtn.disabled = true;
  refreshBtn.textContent = 'Loading...';
  siteNav.innerHTML = '<div class="site-nav-empty">Loading sites...</div>';

  try {
    const response = await fetch('/api/sites');
    const data = await response.json();

    if (!response.ok) {
      siteNav.innerHTML = `<div class="site-nav-empty error">Error loading sites</div>`;
    } else {
      cachedSites = Array.isArray(data.sites) ? data.sites : [];
      renderSiteNav();
      // Initialize favorites bar
      updateFavoritesBar();
      if (favoriteSiteUuids.length > 0) {
        // Force refresh stats for favorites on page load
        loadAllFavoriteStats(true);
      }
      // If we had a selected site, re-render its detail view
      if (selectedSiteUuid) {
        const stillExists = cachedSites.find(s => s.site_uuid === selectedSiteUuid);
        if (stillExists) {
          renderSiteDetail(stillExists);
        } else {
          selectedSiteUuid = null;
          mainContent.innerHTML = '<div class="main-placeholder">Select a site to view details</div>';
        }
      }
    }
  } catch (error) {
    siteNav.innerHTML = `<div class="site-nav-empty error">${error instanceof Error ? error.message : 'Unknown error'}</div>`;
  } finally {
    refreshBtn.disabled = false;
    refreshBtn.textContent = 'Refresh Sites';
  }
}

// Render site navigation in sidebar
function renderSiteNav() {
  if (!Array.isArray(cachedSites) || cachedSites.length === 0) {
    siteNav.innerHTML = '<div class="site-nav-empty">No sites registered yet.</div>';
    return;
  }

  const navHtml = cachedSites.map((site: any) => {
    const isActive = site.site_uuid === selectedSiteUuid;
    return `
      <div class="site-nav-item${isActive ? ' active' : ''}" data-site-uuid="${site.site_uuid}">
        <div class="site-name">${site.name || 'Unnamed Site'}</div>
      </div>
    `;
  }).join('');

  siteNav.innerHTML = navHtml;

  // Add click handlers
  const navItems = siteNav.querySelectorAll('.site-nav-item');
  navItems.forEach(item => {
    item.addEventListener('click', (e) => {
      const uuid = (e.currentTarget as HTMLElement).getAttribute('data-site-uuid');
      if (uuid) selectSite(uuid);
    });
  });
}

// Select a site and show its details
async function selectSite(siteUuid: string) {
  selectedSiteUuid = siteUuid;
  const site = cachedSites.find(s => s.site_uuid === siteUuid);
  if (site) {
    renderSiteNav(); // Update active state
    renderSiteDetail(site);

    // Close sidebar on mobile after selecting a site
    if (isMobile()) {
      closeSidebar();
    }

    // Auto-load stats from cache or fetch if needed
    await autoLoadStats(siteUuid);
  }
}

// Auto-load stats: show cached if available, fetch if stale or missing
async function autoLoadStats(siteUuid: string) {
  const statsContainer = document.getElementById(`stats-${siteUuid}`);
  if (!statsContainer) return;

  try {
    // Check for cached stats
    const cached = await getStatsFromDB(siteUuid);

    if (cached && cached.stats) {
      // Show cached stats immediately
      displayStats(statsContainer, cached.stats, siteUuid);

      // If stale, fetch fresh in background
      if (isStatsStale(cached.fetchedAt)) {
        await fetchAndDisplayStats(siteUuid, statsContainer, false);
      }
    } else {
      // No cache, fetch fresh
      statsContainer.innerHTML = '<p style="color: #6b7280;">Loading stats...</p>';
      await fetchAndDisplayStats(siteUuid, statsContainer, false);
    }
  } catch (error) {
    console.error('Error auto-loading stats:', error);
  }
}

// Fetch stats from server and display
async function fetchAndDisplayStats(siteUuid: string, container: HTMLElement, showLoading: boolean = true): Promise<void> {
  if (showLoading) {
    container.innerHTML = '<p style="color: #6b7280;">Loading stats...</p>';
  }

  try {
    const response = await fetch(`/api/stats/${siteUuid}`);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Failed to fetch stats');
    }

    // Save to IndexedDB
    await saveStatsToDB(siteUuid, data.stats);

    // Display if this is still the selected site
    if (selectedSiteUuid === siteUuid) {
      displayStats(container, data.stats, siteUuid);
    }

    // Update favorite stats if this is a favorite
    if (isFavorite(siteUuid)) {
      updateFavoriteStatsFromData(siteUuid, data.stats);
    }
  } catch (error) {
    console.error('Error fetching stats:', error);
    if (selectedSiteUuid === siteUuid) {
      container.innerHTML = `<div class="response error">Error loading stats: ${error instanceof Error ? error.message : 'Unknown error'}</div>`;
    }
  }
}

// Helper to update favorite stats from fetched data
function updateFavoriteStatsFromData(siteUuid: string, stats: any) {
  let statsData = stats;
  if (Array.isArray(statsData)) {
    statsData = statsData[0] || {};
  }

  const totals = statsData.totals || {};
  const visitsByDay = statsData.visitsByDay || [];
  const totalViews = totals.visits || 0;

  const today = new Date().toISOString().split('T')[0];
  const todayData = visitsByDay.find((d: any) => d.date === today);
  const todayViews = todayData?.visits || 0;

  favoriteStats.set(siteUuid, { total: totalViews, today: todayViews });
  updateFavoriteCardStats(siteUuid, totalViews, todayViews);
}

// Favorite functions
function isFavorite(siteUuid: string): boolean {
  return favoriteSiteUuids.includes(siteUuid);
}

function addFavorite(siteUuid: string) {
  if (isFavorite(siteUuid)) return;
  if (favoriteSiteUuids.length >= MAX_FAVORITES) {
    alert(`Maximum of ${MAX_FAVORITES} favorites allowed. Remove one first.`);
    return;
  }

  favoriteSiteUuids.push(siteUuid);
  saveFavoritesToStorage();
  updateFavoritesBar();
  loadFavoriteStatsFor(siteUuid);
  // Re-render current site detail to update button state
  if (selectedSiteUuid) {
    const site = cachedSites.find(s => s.site_uuid === selectedSiteUuid);
    if (site) renderSiteDetail(site);
  }
}

function removeFavorite(siteUuid: string) {
  const index = favoriteSiteUuids.indexOf(siteUuid);
  if (index === -1) return;

  favoriteSiteUuids.splice(index, 1);
  favoriteStats.delete(siteUuid);
  saveFavoritesToStorage();
  updateFavoritesBar();
  // Re-render current site detail to update button state
  if (selectedSiteUuid) {
    const site = cachedSites.find(s => s.site_uuid === selectedSiteUuid);
    if (site) renderSiteDetail(site);
  }
}

function updateFavoritesBar() {
  if (favoriteSiteUuids.length === 0) {
    favoritesBar.classList.add('hidden');
    return;
  }

  // Filter to only existing sites
  const validFavorites = favoriteSiteUuids.filter(uuid =>
    cachedSites.some(s => s.site_uuid === uuid)
  );

  if (validFavorites.length === 0) {
    favoritesBar.classList.add('hidden');
    return;
  }

  favoritesBar.classList.remove('hidden');

  const cardsHtml = validFavorites.map(uuid => {
    const site = cachedSites.find(s => s.site_uuid === uuid);
    if (!site) return '';

    const stats = favoriteStats.get(uuid) || { total: 0, today: 0 };

    return `
      <div class="favorite-card" data-site-uuid="${uuid}">
        <div class="favorite-site-name">${site.name || 'Unnamed Site'}</div>
        <div class="favorite-stats">
          <div class="favorite-stat">
            <span class="favorite-stat-value" id="fav-total-${uuid}">${stats.total.toLocaleString()}</span>
            <span class="favorite-stat-label">total</span>
          </div>
          <div class="favorite-stat">
            <span class="favorite-stat-value favorite-stat-today" id="fav-today-${uuid}">${stats.today.toLocaleString()}</span>
            <span class="favorite-stat-label">today</span>
          </div>
        </div>
      </div>
    `;
  }).join('');

  favoritesContainer.innerHTML = cardsHtml;

  // Add click handlers for cards to select site
  favoritesContainer.querySelectorAll('.favorite-card').forEach(card => {
    card.addEventListener('click', (e) => {
      const uuid = (e.currentTarget as HTMLElement).getAttribute('data-site-uuid');
      if (uuid) selectSite(uuid);
    });
  });
}

async function loadAllFavoriteStats(forceRefresh: boolean = false) {
  // Load stats in parallel for better performance
  await Promise.all(favoriteSiteUuids.map(uuid => loadFavoriteStatsFor(uuid, forceRefresh)));
}

async function loadFavoriteStatsFor(siteUuid: string, forceRefresh: boolean = false) {
  try {
    // Check cache first (skip if forcing refresh)
    const cached = await getStatsFromDB(siteUuid);

    if (!forceRefresh && cached && cached.stats && !isStatsStale(cached.fetchedAt)) {
      // Use cached stats
      updateFavoriteStatsFromData(siteUuid, cached.stats);
      return;
    }

    // Fetch fresh stats
    const response = await fetch(`/api/stats/${siteUuid}`);
    const data = await response.json();

    if (!response.ok) {
      // If fetch fails but we have stale cache, use it
      if (cached && cached.stats) {
        updateFavoriteStatsFromData(siteUuid, cached.stats);
      } else {
        favoriteStats.set(siteUuid, { total: 0, today: 0 });
        updateFavoriteCardStats(siteUuid, 0, 0);
      }
      return;
    }

    // Save to cache and update display
    await saveStatsToDB(siteUuid, data.stats);
    updateFavoriteStatsFromData(siteUuid, data.stats);
  } catch (error) {
    console.error('Failed to load favorite stats:', error);
    // Try to use stale cache on error
    const cached = await getStatsFromDB(siteUuid).catch(() => null);
    if (cached && cached.stats) {
      updateFavoriteStatsFromData(siteUuid, cached.stats);
    } else {
      favoriteStats.set(siteUuid, { total: 0, today: 0 });
      updateFavoriteCardStats(siteUuid, 0, 0);
    }
  }
}

function updateFavoriteCardStats(siteUuid: string, total: number, today: number) {
  const totalEl = document.getElementById(`fav-total-${siteUuid}`);
  const todayEl = document.getElementById(`fav-today-${siteUuid}`);
  if (totalEl) totalEl.textContent = total.toLocaleString();
  if (todayEl) todayEl.textContent = today.toLocaleString();
}

// Render site detail in main content area
function renderSiteDetail(site: any) {
  const hasPubkey = Boolean(cvmPubkey);
  const snippet = hasPubkey ? buildEmbedSnippet(site.site_uuid, cvmPubkey) : '';
  const siteIsFavorite = isFavorite(site.site_uuid);

  const html = `
    <div class="site-detail">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; padding-bottom: 12px; border-bottom: 1px solid #e5e7eb;">
        <h2 style="margin: 0;">${site.name || 'Unnamed Site'}</h2>
        <div style="display: flex; gap: 8px;">
          <button class="edit-btn" id="editBtn" data-site-uuid="${site.site_uuid}" data-site-name="${site.name || ''}" title="Edit site name">
            ✎
          </button>
          <button class="delete-btn" id="deleteBtn" data-site-uuid="${site.site_uuid}" data-site-name="${site.name || 'Unnamed Site'}">
            Delete
          </button>
          <button class="favorite-btn ${siteIsFavorite ? 'is-favorite' : ''}" id="favoriteToggle" data-site-uuid="${site.site_uuid}">
            <span class="star">${siteIsFavorite ? '★' : '☆'}</span>
            ${siteIsFavorite ? 'Favorited' : 'Favorite'}
          </button>
        </div>
      </div>

      <details class="site-info-details">
        <summary>Site Details</summary>
        <div class="site-info-grid">
          <div class="site-info-item">
            <label>UUID</label>
            <div class="value"><code>${site.site_uuid || 'N/A'}</code></div>
          </div>
          <div class="site-info-item">
            <label>Owner</label>
            <div class="value">${site.owner_npub || 'N/A'}</div>
          </div>
          <div class="site-info-item">
            <label>Created</label>
            <div class="value">${site.created_at || 'N/A'}</div>
          </div>
          ${site.secret_token ? `
          <div class="site-info-item">
            <label>Secret Token</label>
            <div class="value"><code>${site.secret_token}</code></div>
          </div>
          ` : ''}
        </div>
      </details>

      <div class="button-group">
        <button class="test-visit-btn" data-site-uuid="${site.site_uuid}">Test Visit</button>
        <button class="get-stats-btn" data-site-uuid="${site.site_uuid}">Get Stats</button>
      </div>

      <div class="stats-container" id="stats-${site.site_uuid}"></div>

      <div class="embed-card">
        <div class="embed-header">
          <span class="embed-title">Tracker embed</span>
          <span class="embed-version">nanalytics-tracker@0.1.2</span>
        </div>
        <p class="embed-hint">Uses the CVM pubkey the server is connected to.</p>
        ${hasPubkey ? `
          <textarea class="embed-snippet" id="snippet-${site.site_uuid}" readonly>${snippet}</textarea>
          <button class="copy-snippet-btn" data-site-uuid="${site.site_uuid}">Copy snippet</button>
        ` : `
          <div class="embed-warning">Waiting for CVM pubkey from the server to generate the embed script.</div>
        `}
      </div>
    </div>
  `;

  mainContent.innerHTML = html;

  // Add event handlers
  const testVisitBtn = mainContent.querySelector('.test-visit-btn');
  if (testVisitBtn) {
    testVisitBtn.addEventListener('click', handleTestVisit);
  }

  const getStatsBtn = mainContent.querySelector('.get-stats-btn');
  if (getStatsBtn) {
    getStatsBtn.addEventListener('click', handleGetStats);
  }

  const copyBtn = mainContent.querySelector('.copy-snippet-btn');
  if (copyBtn) {
    copyBtn.addEventListener('click', handleCopySnippet);
  }

  const favoriteToggle = mainContent.querySelector('#favoriteToggle');
  if (favoriteToggle) {
    favoriteToggle.addEventListener('click', () => {
      const siteUuid = favoriteToggle.getAttribute('data-site-uuid');
      if (!siteUuid) return;

      if (isFavorite(siteUuid)) {
        removeFavorite(siteUuid);
      } else {
        addFavorite(siteUuid);
      }
    });
  }

  const deleteBtn = mainContent.querySelector('#deleteBtn');
  if (deleteBtn) {
    deleteBtn.addEventListener('click', () => {
      const siteUuid = deleteBtn.getAttribute('data-site-uuid');
      const siteName = deleteBtn.getAttribute('data-site-name');
      if (siteUuid && siteName) {
        showDeleteModal(siteUuid, siteName);
      }
    });
  }

  const editBtn = mainContent.querySelector('#editBtn');
  if (editBtn) {
    editBtn.addEventListener('click', () => {
      const siteUuid = editBtn.getAttribute('data-site-uuid');
      const siteName = editBtn.getAttribute('data-site-name') || '';
      if (siteUuid) {
        showEditModal(siteUuid, siteName);
      }
    });
  }
}

// Handle test visit button click
async function handleTestVisit(event: Event) {
  const button = event.target as HTMLButtonElement;
  const siteUuid = button.getAttribute('data-site-uuid');

  if (!siteUuid) {
    console.error('No site UUID found');
    return;
  }

  button.disabled = true;
  button.textContent = 'Recording...';

  try {
    console.log(`Testing visit for site: ${siteUuid}`);

    const response = await fetch('/api/record-visit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        siteUuid,
        pagePath: 'test.html',
        deviceType: 'mobile',
      }),
    });

    const data = await response.json();

    console.log('=== Test Visit Response ===');
    console.log('Raw response:', data);
    console.log('Result:', data.result);
    console.log('=========================');

    button.textContent = 'Recorded!';
    // Refresh favorite stats if this is a favorited site
    if (isFavorite(siteUuid)) {
      loadFavoriteStatsFor(siteUuid);
    }
    setTimeout(() => {
      button.textContent = 'Test Visit';
      button.disabled = false;
    }, 2000);
  } catch (error) {
    console.error('Test visit error:', error);
    button.textContent = 'Error';
    setTimeout(() => {
      button.textContent = 'Test Visit';
      button.disabled = false;
    }, 2000);
  }
}

function buildEmbedSnippet(siteUuid: string, cvmPubkey: string): string {
  return `<script
  src="https://unpkg.com/nanalytics-tracker@0.1.2/dist/index.global.js"
  data-site-uuid="${siteUuid}"
  data-cvm-pubkey="${cvmPubkey}"
></script>`;
}

async function handleCopySnippet(event: Event) {
  const button = event.target as HTMLButtonElement;
  const siteUuid = button.getAttribute('data-site-uuid');
  if (!siteUuid) return;

  const textarea = document.getElementById(`snippet-${siteUuid}`) as HTMLTextAreaElement | null;
  if (!textarea) return;

  try {
    await navigator.clipboard.writeText(textarea.value);
    button.textContent = 'Copied!';
    setTimeout(() => button.textContent = 'Copy snippet', 1500);
  } catch (error) {
    console.error('Copy failed:', error);
    button.textContent = 'Copy failed';
    setTimeout(() => button.textContent = 'Copy snippet', 2000);
  }
}

// Handle get stats button click (force refresh)
async function handleGetStats(event: Event) {
  const button = event.target as HTMLButtonElement;
  const siteUuid = button.getAttribute('data-site-uuid');

  if (!siteUuid) {
    console.error('No site UUID found');
    return;
  }

  button.disabled = true;
  button.textContent = 'Refreshing...';

  const statsContainer = document.getElementById(`stats-${siteUuid}`);
  if (!statsContainer) {
    console.error('Stats container not found');
    button.textContent = 'Refresh Stats';
    button.disabled = false;
    return;
  }

  try {
    await fetchAndDisplayStats(siteUuid, statsContainer, false);
    button.textContent = 'Refresh Stats';
  } catch (error) {
    console.error('Get stats error:', error);
    button.textContent = 'Refresh Stats';
  } finally {
    button.disabled = false;
  }
}

// Generate date range for last N days
function generateDateRange(days: number): string[] {
  const dates: string[] = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(today);
    date.setDate(date.getDate() - i);
    dates.push(date.toISOString().split('T')[0]);
  }
  return dates;
}

// Build visits by day map for quick lookup
function buildVisitsByDayMap(visitsByDay: any[]): Map<string, number> {
  const map = new Map<string, number>();
  visitsByDay.forEach((day: any) => {
    if (day.date) {
      map.set(day.date, day.visits || 0);
    }
  });
  return map;
}

// Determine default range based on available data
function getDefaultRange(visitsByDay: any[]): number {
  if (visitsByDay.length === 0) return 7;

  const dates = visitsByDay.map(d => d.date).sort();
  const oldestDate = new Date(dates[0]);
  const today = new Date();
  const daysDiff = Math.ceil((today.getTime() - oldestDate.getTime()) / (1000 * 60 * 60 * 24));

  if (daysDiff >= 30) return 30;
  if (daysDiff >= 14) return 14;
  return 7;
}

// Render visits graph as SVG line chart
function renderVisitsGraph(visitsByDay: any[], selectedRange: number): string {
  const dateRange = generateDateRange(selectedRange);
  const visitsMap = buildVisitsByDayMap(visitsByDay);

  // Get visits for each day in range
  const chartData = dateRange.map(date => ({
    date,
    visits: visitsMap.get(date) || 0
  }));

  const totalInRange = chartData.reduce((sum, d) => sum + d.visits, 0);
  const maxVisits = Math.max(...chartData.map(d => d.visits), 1);

  // SVG dimensions
  const width = 600;
  const height = 140;
  const padding = { top: 20, right: 20, bottom: 30, left: 45 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  // Calculate nice y-axis values
  const yAxisMax = Math.ceil(maxVisits * 1.1) || 1;
  const yAxisSteps = 4;
  const yAxisValues = Array.from({ length: yAxisSteps + 1 }, (_, i) => Math.round((yAxisMax / yAxisSteps) * i));

  // Build points
  const points = chartData.map((day, index) => {
    const x = padding.left + (index / (chartData.length - 1 || 1)) * chartWidth;
    const y = padding.top + chartHeight - (day.visits / yAxisMax) * chartHeight;
    return { x, y, ...day };
  });

  // Create line path
  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');

  // Create area path (line path + close to bottom)
  const areaPath = linePath + ` L ${points[points.length - 1]?.x || padding.left} ${padding.top + chartHeight} L ${padding.left} ${padding.top + chartHeight} Z`;

  // Grid lines
  const gridLines = yAxisValues.map(val => {
    const y = padding.top + chartHeight - (val / yAxisMax) * chartHeight;
    return `<line class="visits-grid-line" x1="${padding.left}" y1="${y}" x2="${width - padding.right}" y2="${y}" />`;
  }).join('');

  // Y-axis labels
  const yLabels = yAxisValues.map(val => {
    const y = padding.top + chartHeight - (val / yAxisMax) * chartHeight;
    return `<text class="visits-y-label" x="${padding.left - 8}" y="${y + 3}">${val}</text>`;
  }).join('');

  // X-axis labels - show a reasonable number based on range
  const labelInterval = selectedRange <= 7 ? 1 : selectedRange <= 14 ? 2 : 5;
  const xLabels = points
    .filter((_, i) => i % labelInterval === 0 || i === points.length - 1)
    .map(p => {
      const dateObj = new Date(p.date);
      const label = dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      return `<text class="visits-axis-label" x="${p.x}" y="${height - 8}" text-anchor="middle">${label}</text>`;
    }).join('');

  // Data points with data attributes for tooltip
  const dataPoints = points.map((p, i) => {
    const dateObj = new Date(p.date);
    const fullDate = dateObj.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    return `<circle class="visits-point" cx="${p.x}" cy="${p.y}" r="4" data-date="${fullDate}" data-visits="${p.visits}" />`;
  }).join('');

  const svgContent = `
    <svg class="visits-chart-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet">
      <defs>
        <linearGradient id="areaGradient" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" style="stop-color:#3b82f6;stop-opacity:0.3" />
          <stop offset="100%" style="stop-color:#3b82f6;stop-opacity:0.05" />
        </linearGradient>
      </defs>
      ${gridLines}
      ${yLabels}
      ${xLabels}
      <path class="visits-area" d="${areaPath}" />
      <path class="visits-line" d="${linePath}" />
      ${dataPoints}
    </svg>
    <div class="visits-tooltip" id="graphTooltip" style="display: none;"></div>
  `;

  return `
    <div class="visits-graph">
      <div class="visits-graph-header">
        <div class="visits-graph-title">Visits (${totalInRange.toLocaleString()} in last ${selectedRange} days)</div>
        <div class="visits-graph-controls">
          <button data-range="7" class="${selectedRange === 7 ? 'active' : ''}">7d</button>
          <button data-range="14" class="${selectedRange === 14 ? 'active' : ''}">14d</button>
          <button data-range="30" class="${selectedRange === 30 ? 'active' : ''}">30d</button>
        </div>
      </div>
      ${chartData.length > 0 ? `<div class="visits-chart-container">${svgContent}</div>` : '<div class="visits-chart-empty">No visit data</div>'}
    </div>
  `;
}

// Current graph range per site (stored in memory)
const siteGraphRanges: Map<string, number> = new Map();

// Display stats as tables
function displayStats(container: HTMLElement, stats: any, siteUuid?: string) {
  if (!stats) {
    container.innerHTML = '<p>No stats available</p>';
    return;
  }

  // Parse stats if it's an array (from MCP response)
  let statsData = stats;
  if (Array.isArray(stats)) {
    statsData = stats[0] || {};
  }

  console.log('Parsing stats data:', statsData);

  // Extract data
  const site = statsData.site || {};
  const totals = statsData.totals || {};
  const pages = statsData.pages || [];
  const visitsByDay = statsData.visitsByDay || [];
  const pageVisitsByDay = statsData.pageVisitsByDay || [];
  const totalVisits = totals.visits || 0;
  const totalPages = totals.pages || 0;

  // Determine graph range
  const currentSiteUuid = siteUuid || selectedSiteUuid || 'default';
  let graphRange = siteGraphRanges.get(currentSiteUuid);
  if (!graphRange) {
    graphRange = getDefaultRange(visitsByDay);
    siteGraphRanges.set(currentSiteUuid, graphRange);
  }

  let html = renderVisitsGraph(visitsByDay, graphRange);

  html += `
    <div class="stats-summary">
      Total Visits: ${totalVisits} | Unique Pages: ${totalPages}
    </div>
  `;

  // Visits by Day - Overall timeline
  if (visitsByDay.length > 0) {
    html += `
      <h4>Visits by Day (All Pages)</h4>
      <table class="stats-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Visits</th>
          </tr>
        </thead>
        <tbody>
          ${visitsByDay.map((day: any) => `
            <tr>
              <td>${formatDate(day.date)}</td>
              <td>${day.visits || 0}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  // Page stats table
  if (pages.length > 0) {
    html += `
      <h4>Visits by Page</h4>
      <table class="stats-table">
        <thead>
          <tr>
            <th>Page Path</th>
            <th>Total Visits</th>
            <th>Last Seen</th>
          </tr>
        </thead>
        <tbody>
          ${pages.map((page: any) => `
            <tr>
              <td>${page.page || '/'}</td>
              <td>${page.totalVisits || 0}</td>
              <td>${page.lastSeen ? formatDateTime(page.lastSeen) : 'N/A'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;

    // Aggregate device stats from all pages
    const deviceMap = new Map<string, number>();
    pages.forEach((page: any) => {
      if (page.devices && Array.isArray(page.devices)) {
        page.devices.forEach((device: any) => {
          const deviceType = device.deviceType || 'Unknown';
          const visits = device.visits || 0;
          deviceMap.set(deviceType, (deviceMap.get(deviceType) || 0) + visits);
        });
      }
    });

    // Display device stats if we have any
    if (deviceMap.size > 0) {
      html += `
        <h4>Visits by Device</h4>
        <table class="stats-table">
          <thead>
            <tr>
              <th>Device Type</th>
              <th>Visits</th>
            </tr>
          </thead>
          <tbody>
            ${Array.from(deviceMap.entries()).map(([deviceType, visits]) => `
              <tr>
                <td>${deviceType}</td>
                <td>${visits}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
    }
  }

  // Per-page daily breakdown (expandable sections)
  if (pageVisitsByDay.length > 0) {
    html += `<h4>Daily Breakdown by Page</h4>`;

    pageVisitsByDay.forEach((pageData: any) => {
      const pageId = encodeURIComponent(pageData.page || 'root');
      const days = pageData.days || [];

      if (days.length > 0) {
        html += `
          <details class="page-breakdown">
            <summary><strong>${pageData.page || '/'}</strong> (${days.length} day${days.length > 1 ? 's' : ''})</summary>
            <table class="stats-table" style="margin-top: 10px;">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Visits</th>
                </tr>
              </thead>
              <tbody>
                ${days.map((day: any) => `
                  <tr>
                    <td>${formatDate(day.date)}</td>
                    <td>${day.visits || 0}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </details>
        `;
      }
    });
  }

  if (pages.length === 0 && visitsByDay.length === 0) {
    html += '<p>No detailed stats available yet. Record some visits to see statistics!</p>';
  }

  container.innerHTML = html;

  // Add click handlers for graph range buttons
  const rangeButtons = container.querySelectorAll('.visits-graph-controls button');
  rangeButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const range = parseInt(btn.getAttribute('data-range') || '30', 10);
      siteGraphRanges.set(currentSiteUuid, range);
      // Re-render with new range
      displayStats(container, stats, currentSiteUuid);
    });
  });

  // Add tooltip handlers for graph points
  const tooltip = container.querySelector('#graphTooltip') as HTMLElement;
  const chartContainer = container.querySelector('.visits-chart-container') as HTMLElement;
  const points = container.querySelectorAll('.visits-point');

  if (tooltip && chartContainer) {
    points.forEach(point => {
      point.addEventListener('mouseenter', (e) => {
        const target = e.target as SVGCircleElement;
        const date = target.getAttribute('data-date');
        const visits = target.getAttribute('data-visits');
        tooltip.textContent = `${date}: ${visits} visit${visits !== '1' ? 's' : ''}`;
        tooltip.style.display = 'block';

        // Position tooltip
        const rect = chartContainer.getBoundingClientRect();
        const cx = parseFloat(target.getAttribute('cx') || '0');
        const cy = parseFloat(target.getAttribute('cy') || '0');
        const svgRect = (target.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
        const scaleX = svgRect.width / 600;
        const scaleY = svgRect.height / 140;

        tooltip.style.left = `${cx * scaleX}px`;
        tooltip.style.top = `${cy * scaleY}px`;

        // Enlarge point on hover
        target.setAttribute('r', '6');
      });

      point.addEventListener('mouseleave', (e) => {
        tooltip.style.display = 'none';
        (e.target as SVGCircleElement).setAttribute('r', '4');
      });
    });
  }
}

// Format date helper (YYYY-MM-DD to readable format)
function formatDate(dateStr: string): string {
  if (!dateStr) return 'N/A';
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

// Format datetime helper
function formatDateTime(dateStr: string): string {
  if (!dateStr) return 'N/A';
  const date = new Date(dateStr);
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function showResponse(data: any, isError: boolean) {
  responseDiv.textContent = isError ? data.error : data.success;
  responseDiv.className = isError ? 'response error' : 'response';
  // Auto-hide success messages
  if (!isError) {
    setTimeout(() => {
      responseDiv.textContent = '';
      responseDiv.className = '';
    }, 3000);
  }
}

// Load sites on page load
loadSites();
