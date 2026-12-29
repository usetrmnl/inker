import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { inkerVersion } from './inker-version';

export default defineConfig({
  plugins: [react()],
  define: { __INKER_VERSION__: JSON.stringify(inkerVersion()) },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
