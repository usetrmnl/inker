import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { ScriptExecutorService } from './script-executor.service';

describe('SiteWatcher Custom Widget recipe', () => {
  const doc = readFileSync(
    new URL('../../../../docs/custom-widgets/sitewatcher.md', import.meta.url),
    'utf8',
  );
  const code = doc.match(/```js\r?\n([\s\S]*?)\r?\n```/)?.[1] ?? '';
  const executor = new ScriptExecutorService();
  const page = 'https://monitoring.kurkov.dev/demo';
  const recent = new Date(Date.now() - 60_000).toISOString();
  const old = '2025-01-01T09:00:00.000000Z';
  const stamp = recent.slice(0, 16).replace('T', ' ') + ' UTC';
  const data = {
    days: 1,
    totals: { sample_count: 40, success_percent: 97.5 },
    domains: [
      { latest_observed_at: old },
      { latest_observed_at: recent, current_state: 'down' },
      { latest_observed_at: null },
    ],
  };

  function render(payload: unknown) {
    const result = executor.execute(code, payload, 'value');
    expect(result.success).toBe(true);
    return result.value;
  }

  it('shows the aggregate for one day and the newest observation', () => {
    expect(render(data)).toBe(
      `24h availability 97.50% | 40 samples | Latest ${stamp} | ${page}`,
    );
  });

  it('distinguishes a measured zero from an empty history', () => {
    expect(render({ ...data, totals: { sample_count: 1, success_percent: 0 } })).toBe(
      `24h availability 0.00% | 1 sample | Latest ${stamp} | ${page}`,
    );
    expect(render({ ...data, totals: { sample_count: 0, success_percent: 100 } })).toBe(
      `24h availability unknown | 0 samples | ${page}`,
    );
  });

  it('keeps the public link for source errors, missing data and unexpected windows', () => {
    const invalid = [null, {}, { ...data, error: 'offline' }, { ...data, days: 7 }, { ...data, totals: {} }];
    for (const payload of invalid) {
      expect(render(payload)).toBe(`24h availability unknown | ${page}`);
    }
  });

  it('does not coerce invalid percentages to measured values', () => {
    for (const percent of [null, '100', -1, 101]) {
      const totals = { sample_count: 40, success_percent: percent };
      expect(render({ ...data, totals })).toBe(
        `24h availability unknown | 40 samples | Latest ${stamp} | ${page}`,
      );
    }
  });

  it('labels an old snapshot and withholds the stale percentage', () => {
    expect(render({ ...data, domains: [{ latest_observed_at: old }] })).toBe(
      `24h availability unknown | 40 samples | Stale 2025-01-01 09:00 UTC | ${page}`,
    );
  });

  it('withholds the percentage if the observation time cannot be trusted', () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    const invalid = [[], null, [{ latest_observed_at: 'invalid' }], [{ latest_observed_at: future }]];
    for (const domains of invalid) {
      expect(render({ ...data, domains })).toBe(
        `24h availability unknown | 40 samples | Latest unknown | ${page}`,
      );
    }
  });
});
