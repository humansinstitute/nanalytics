const form = document.getElementById('registerForm') as HTMLFormElement;
const responseDiv = document.getElementById('response') as HTMLDivElement;
const submitBtn = document.getElementById('submitBtn') as HTMLButtonElement;
const siteInput = document.getElementById('site') as HTMLInputElement;
const refreshBtn = document.getElementById('refreshBtn') as HTMLButtonElement;
const sitesListDiv = document.getElementById('sitesList') as HTMLDivElement;

// Register form handler
form.addEventListener('submit', async (e) => {
  e.preventDefault();

  const siteName = siteInput.value.trim();
  if (!siteName) {
    showResponse({ error: 'Site name is required' }, true);
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Registering...';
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
      showResponse(data, false);
      siteInput.value = ''; // Clear input on success
      loadSites(); // Refresh sites list
    }
  } catch (error) {
    showResponse({ error: error instanceof Error ? error.message : 'Unknown error' }, true);
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Register';
  }
});

// Refresh sites button handler
refreshBtn.addEventListener('click', loadSites);

// Load sites function
async function loadSites() {
  refreshBtn.disabled = true;
  refreshBtn.textContent = 'Loading...';
  sitesListDiv.innerHTML = '<p>Loading sites...</p>';

  try {
    const response = await fetch('/api/sites');
    const data = await response.json();

    if (!response.ok) {
      sitesListDiv.innerHTML = `<div class="response error">${JSON.stringify(data, null, 2)}</div>`;
    } else {
      displaySites(data);
    }
  } catch (error) {
    sitesListDiv.innerHTML = `<div class="response error">${error instanceof Error ? error.message : 'Unknown error'}</div>`;
  } finally {
    refreshBtn.disabled = false;
    refreshBtn.textContent = 'Refresh Sites';
  }
}

// Display sites
function displaySites(data: any) {
  const sites = data.sites || [];

  if (!Array.isArray(sites) || sites.length === 0) {
    sitesListDiv.innerHTML = '<p>No sites registered yet.</p>';
    return;
  }

  const sitesHtml = sites.map((site: any) => `
    <div class="site-item" id="site-${site.site_uuid}">
      <h3>${site.name || 'Unnamed Site'}</h3>
      <p><strong>UUID:</strong> ${site.site_uuid || 'N/A'}</p>
      <p><strong>Owner:</strong> ${site.owner_npub || 'N/A'}</p>
      <p><strong>Created:</strong> ${site.created_at || 'N/A'}</p>
      ${site.secret_token ? `<p><strong>Secret Token:</strong> <code>${site.secret_token}</code></p>` : ''}
      <div class="button-group">
        <button class="test-visit-btn" data-site-uuid="${site.site_uuid}">Test Visit</button>
        <button class="get-stats-btn" data-site-uuid="${site.site_uuid}">Get Stats</button>
      </div>
      <div class="stats-container" id="stats-${site.site_uuid}"></div>
    </div>
  `).join('');

  sitesListDiv.innerHTML = `
    <div class="sites-list">
      <h3>${sites.length} site(s) found</h3>
      ${sitesHtml}
    </div>
  `;

  // Add click handlers to test visit buttons
  const testVisitButtons = sitesListDiv.querySelectorAll('.test-visit-btn');
  testVisitButtons.forEach(button => {
    button.addEventListener('click', handleTestVisit);
  });

  // Add click handlers to get stats buttons
  const getStatsButtons = sitesListDiv.querySelectorAll('.get-stats-btn');
  getStatsButtons.forEach(button => {
    button.addEventListener('click', handleGetStats);
  });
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

    button.textContent = '✓ Recorded';
    setTimeout(() => {
      button.textContent = 'Test Visit';
      button.disabled = false;
    }, 2000);
  } catch (error) {
    console.error('Test visit error:', error);
    button.textContent = '✗ Error';
    setTimeout(() => {
      button.textContent = 'Test Visit';
      button.disabled = false;
    }, 2000);
  }
}

// Handle get stats button click
async function handleGetStats(event: Event) {
  const button = event.target as HTMLButtonElement;
  const siteUuid = button.getAttribute('data-site-uuid');

  if (!siteUuid) {
    console.error('No site UUID found');
    return;
  }

  button.disabled = true;
  const originalText = button.textContent;
  button.textContent = 'Loading...';

  const statsContainer = document.getElementById(`stats-${siteUuid}`);
  if (!statsContainer) {
    console.error('Stats container not found');
    button.textContent = originalText;
    button.disabled = false;
    return;
  }

  try {
    const response = await fetch('/api/stats', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ siteUuid }),
    });

    const data = await response.json();

    console.log('=== Site Stats Response ===');
    console.log('Raw response:', data);
    console.log('Stats:', data.stats);
    console.log('=========================');

    if (!response.ok) {
      throw new Error(data.error || 'Failed to fetch stats');
    }

    displayStats(statsContainer, data.stats);
    button.textContent = 'Refresh Stats';
  } catch (error) {
    console.error('Get stats error:', error);
    statsContainer.innerHTML = `<div class="response error">Error loading stats: ${error instanceof Error ? error.message : 'Unknown error'}</div>`;
    button.textContent = originalText;
  } finally {
    button.disabled = false;
  }
}

// Display stats as tables
function displayStats(container: HTMLElement, stats: any) {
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

  let html = `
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
  responseDiv.textContent = JSON.stringify(data, null, 2);
  responseDiv.className = isError ? 'response error' : 'response';
}

// Load sites on page load
loadSites();
