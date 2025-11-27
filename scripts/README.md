# ContextVM Analytics Tracker

A lightweight, privacy-friendly website analytics tracker powered by ContextVM.

## Quick Start

### 1. Get Your Site UUID

First, register your site using the analytics dashboard:

```bash
# Start the dashboard
bun --hot index.ts

# Visit http://localhost:3000
# Register your site and copy the UUID
```

### 2. Add to Your Website

Add this single line to your HTML (replace `YOUR-SITE-UUID` and the tracker URL):

```html
<script src="https://your-analytics-domain.com/scripts/registervisit.js"
        data-site-uuid="YOUR-SITE-UUID"
        data-tracker-url="https://your-analytics-domain.com">
</script>
```

That's it! Page visits will be automatically tracked.

**Note:** This is 100% standalone - no dependencies, no imports, just pure JavaScript!

## Features

✅ **Privacy-First**
- No cookies or persistent storage
- No personal data collection
- Anonymous visitor keys generated per visit

✅ **Automatic Detection**
- Page path and query parameters
- Device type (desktop/mobile/tablet)
- User agent information

✅ **Decentralized**
- Uses Nostr protocol via ContextVM
- Data transmitted over encrypted relays
- No single point of failure

## Usage Methods

### Method 1: Auto-Track (Recommended)

```html
<script src="https://analytics.example.com/scripts/registervisit.js"
        data-site-uuid="cb1c539b-eaea-4c6b-926a-c78020cfb188"
        data-tracker-url="https://analytics.example.com"
        data-debug="true">
</script>
```

### Method 2: Manual Tracking

```html
<script src="https://analytics.example.com/scripts/registervisit.js"></script>
<script>
  // Track manually
  ContextVMAnalytics.track({
    siteUuid: 'cb1c539b-eaea-4c6b-926a-c78020cfb188',
    trackerUrl: 'https://analytics.example.com',
    debug: true
  });
</script>
```

### Method 3: Same-Origin (if script is on same domain)

```html
<script src="/scripts/registervisit.js"
        data-site-uuid="cb1c539b-eaea-4c6b-926a-c78020cfb188"
        data-debug="true">
</script>
```

## Configuration Options

| Option | Type | Required | Default | Description |
|--------|------|----------|---------|-------------|
| `siteUuid` | string | ✅ Yes | - | Your site's UUID from registration |
| `trackerUrl` | string | ❌ No | Same origin | Analytics server URL (e.g., `https://analytics.example.com`) |
| `debug` | boolean | ❌ No | `false` | Enable debug console logging |

## What Gets Tracked?

Each page visit records:

- **Page Path**: URL path + query string (e.g., `/blog/post?id=123`)
- **Device Type**: `desktop`, `mobile`, or `tablet`
- **User Agent**: Browser and OS information

**Not tracked:**
- Personal information
- IP addresses
- Cookie data
- Cross-site tracking

## Testing

1. Open `scripts/example.html` in your browser
2. Open the browser console (F12)
3. Replace `YOUR-SITE-UUID` with your actual UUID
4. Reload the page
5. Check console for tracking confirmation

## Example Sites

See `example.html` for complete usage examples and integration patterns.

## How It Works

```
1. Script loads on webpage (pure JavaScript, no dependencies!)
2. Detects device type and page info
3. Sends tracking data to your analytics server via HTTP POST
4. Server records visit via ContextVM
5. Done - no cleanup needed!
```

## Technical Details

- **Zero dependencies** - pure vanilla JavaScript
- **Tiny footprint** - less than 2KB minified
- **Non-blocking** - uses async fetch API
- **Fail-safe** - errors don't break your website
- **CORS-friendly** - works across domains

## License

MIT
