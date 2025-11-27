/**
 * ContextVM Analytics Tracker - Standalone Edition
 *
 * Completely standalone script to track page visits using ContextVM.
 * No dependencies - just pure JavaScript!
 *
 * Usage:
 * <script src="https://your-analytics-domain.com/scripts/registervisit.js"
 *         data-site-uuid="your-site-uuid-here"
 *         data-tracker-url="https://your-analytics-domain.com"
 *         data-debug="true">
 * </script>
 */

(function() {
  'use strict';

  // Device type detection
  function detectDeviceType() {
    const ua = navigator.userAgent;

    if (/(tablet|ipad|playbook|silk)|(android(?!.*mobi))/i.test(ua)) {
      return 'tablet';
    }
    if (/Mobile|Android|iP(hone|od)|IEMobile|BlackBerry|Kindle|Silk-Accelerated|(hpw|web)OS|Opera M(obi|ini)/.test(ua)) {
      return 'mobile';
    }
    return 'desktop';
  }

  // Get current page path
  function getPagePath() {
    return window.location.pathname + window.location.search;
  }

  /**
   * Track a page visit
   * @param {Object} config - Configuration object
   * @param {string} config.siteUuid - Your site's UUID from registration
   * @param {string} [config.trackerUrl] - Analytics server URL (default: same origin)
   * @param {boolean} [config.debug] - Enable debug logging (optional)
   */
  async function trackPageVisit(config) {
    const {
      siteUuid,
      trackerUrl = '',
      debug = false
    } = config;

    if (!siteUuid) {
      console.error('[ContextVM Analytics] siteUuid is required');
      return;
    }

    try {
      // Collect page data
      const pagePath = getPagePath();
      const deviceType = detectDeviceType();
      const userAgent = navigator.userAgent;

      if (debug) {
        console.log('[ContextVM Analytics] Recording visit:', {
          siteUuid,
          pagePath,
          deviceType,
          trackerUrl,
        });
      }

      // Send tracking data to server
      const response = await fetch(`${trackerUrl}/track`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          siteUuid,
          pagePath,
          deviceType,
          userAgent,
        }),
      });

      if (!response.ok) {
        throw new Error(`Tracking failed: ${response.status}`);
      }

      const result = await response.json();

      if (debug) {
        console.log('[ContextVM Analytics] Visit recorded:', result);
      }

    } catch (error) {
      if (debug) {
        console.error('[ContextVM Analytics] Error recording visit:', error);
      }
      // Silently fail in production - don't break the website
    }
  }

  // Make trackPageVisit available globally
  window.ContextVMAnalytics = {
    track: trackPageVisit
  };

  // Auto-track if config is provided via data attributes
  if (typeof document !== 'undefined') {
    // Look for script tag with data attributes
    const scriptTag = document.currentScript;
    if (scriptTag) {
      const siteUuid = scriptTag.getAttribute('data-site-uuid');
      const trackerUrl = scriptTag.getAttribute('data-tracker-url') || '';
      const debug = scriptTag.getAttribute('data-debug') === 'true';

      if (siteUuid) {
        // Auto-track on page load
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', () => {
            trackPageVisit({ siteUuid, trackerUrl, debug });
          });
        } else {
          trackPageVisit({ siteUuid, trackerUrl, debug });
        }
      }
    }
  }
})();
