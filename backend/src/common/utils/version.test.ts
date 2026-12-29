import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { APP_VERSION } from './version';

// VERSION is the only place the version is written. If this fails, run:
//   bun scripts/sync-version.ts
const root = join(import.meta.dir, '..', '..', '..', '..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');
const version = read('VERSION').trim();

describe('version', () => {
  it('is read from VERSION', () => {
    expect(APP_VERSION).toBe(version);
  });

  it.each(['backend/package.json', 'frontend/package.json'])('matches VERSION in %s', (file) => {
    expect(JSON.parse(read(file)).version).toBe(version);
  });

  it('matches VERSION in the README title', () => {
    expect(read('README.md')).toContain(`# Inker v${version}\n`);
  });
});
