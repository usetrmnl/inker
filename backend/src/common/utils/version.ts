import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * The Inker version, from the VERSION file at the top of the repository:
 * /app/VERSION in the image, ../VERSION when run from backend/.
 */
function readVersion(): string {
  for (const path of [join(process.cwd(), 'VERSION'), join(process.cwd(), '..', 'VERSION')]) {
    try {
      const version = readFileSync(path, 'utf8').trim();
      if (version) return version;
    } catch {
      // try the next place
    }
  }
  return 'unknown';
}

export const APP_VERSION = readVersion();
