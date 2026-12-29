# SiteWatcher availability on e-ink

Use a JSON data source and a JavaScript Custom Widget to show the share of successful checks over the last 24 hours. This example uses 40 synthetic observations.

```text
24h availability 97.50% | 40 samples | Latest 2026-12-08 10:09 UTC | https://monitoring.kurkov.dev/demo
```

## Set up the widget

1. Open **Extensions → Data Sources → New Data Source**. Name it `SiteWatcher demo`, select **JSON API** and **GET**, and enter `https://monitoring.kurkov.dev/demo/data?days=1`. Leave **Custom Headers** empty.
2. Select **Test URL**. Check that `days` is `1` and that the response contains `totals` and `domains`. Keep the 300-second refresh interval and select **Create Data Source**.
3. Open **Extensions → Custom Widgets → New Custom Widget**. Name the widget, select the saved source and choose **JavaScript**. Under **Output Mode**, select **Single Value**. Leave the prefix and suffix empty and paste this into **JavaScript Code**.

```js
const page = 'https://monitoring.kurkov.dev/demo';
const label = '24h availability';
const maxAge = 15 * 60 * 1000;
const count = $?.totals?.sample_count;

if ($?.error || $?.days !== 1 || !Number.isSafeInteger(count) || count < 0) {
  return `${label} unknown | ${page}`;
}
if (count === 0) return `${label} unknown | 0 samples | ${page}`;

let latest = 0;
if (Array.isArray($.domains)) {
  $.domains.forEach(site => {
    const stamp = site?.latest_observed_at;
    if (typeof stamp !== 'string' || !/(Z|[+-]\d\d:\d\d)$/.test(stamp)) return;
    const time = Date.parse(stamp);
    if (time > latest) latest = time;
  });
}

const now = Date.now();
const observed = latest > 0 && latest <= now;
const stale = observed && now - latest > maxAge;
const timestamp = observed
  ? new Date(latest).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
  : 'unknown';
const percent = $.totals.success_percent;
const valid = Number.isFinite(percent) && percent >= 0 && percent <= 100;
const rate = observed && !stale && valid ? percent.toFixed(2) + '%' : 'unknown';
const samples = count === 1 ? '1 sample' : count + ' samples';

return `${label} ${rate} | ${samples} | ${stale ? 'Stale' : 'Latest'} ${timestamp} | ${page}`;
```

4. Check the preview and select **Create Widget**. In **Screen Designer**, add it from **Custom Widgets**. Start with a wide box and a 22 px font on an 800 × 480 display. Check that the full status URL fits when the text wraps.

## Read the display

- `totals.success_percent` is the percentage across the window. A measured zero reads `0.00%`. An empty window reads `unknown | 0 samples`. The [status page](https://monitoring.kurkov.dev/demo) shows each site's current state.
- **Latest** is the newest `domains[].latest_observed_at` across sites. It tells you when the source last saw a check. Individual sites may have older observations. Retained e-ink images keep the printed time until the next render.
- After 15 minutes without an observation, the next render shows `unknown` and **Stale** with the source time. A missing or future timestamp also gives `unknown`. Adjust `maxAge` to suit your check interval.
- A missing payload or a response with an `error` message produces `unknown` if the script runs. On a failed refresh, Inker can supply the previous JSON without an error flag, or show its own error before the script runs. A recent cached reading can therefore remain visible until it expires.

The [SiteWatcher maintainer](https://github.com/usetrmnl/inker/issues/37) provides the public demo without credentials. For your own public dashboard, change both the data source URL and `page`, keep `days=1` and check the fields with **Test URL** after upgrades. The dashboard endpoint is unversioned.
