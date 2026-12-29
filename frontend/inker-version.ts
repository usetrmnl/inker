import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** The Inker version, from the VERSION file at the top of the repository (the only place it is written). */
export function inkerVersion(): string {
  return readFileSync(fileURLToPath(new URL('../VERSION', import.meta.url)), 'utf8').trim()
}
