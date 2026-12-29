// Copies the version from VERSION into the files that cannot read it themselves:
// the README title and both package.json files. The app reads VERSION directly.
//
//   1. write the new version in VERSION
//   2. bun scripts/sync-version.ts
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

const root = join(import.meta.dir, '..');
const version = readFileSync(join(root, 'VERSION'), 'utf8').trim();
if (!/^\d+\.\d+\.\d+([-.][0-9A-Za-z.-]+)?$/.test(version)) {
  console.error(`VERSION holds "${version}", which is not a version like 1.2.3`);
  process.exit(1);
}

const update = (file: string, pattern: RegExp, replacement: string) => {
  const path = join(root, file);
  const before = readFileSync(path, 'utf8');
  if (!pattern.test(before)) {
    console.error(`${file}: did not find where the version goes`);
    process.exit(1);
  }
  const after = before.replace(pattern, replacement);
  if (after !== before) writeFileSync(path, after);
  console.log(`${after === before ? 'already' : 'updated'}  ${file}`);
};

update('README.md', /^# Inker v\S+$/m, `# Inker v${version}`);
for (const file of ['backend/package.json', 'frontend/package.json']) {
  update(file, /^(  "version": )"[^"]*"/m, `$1"${version}"`);
}
console.log(`Inker ${version}`);
