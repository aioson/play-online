import { defineConfig } from 'vitest/config';

// Panel tests run pure Node.js — no Next.js runtime, no PostCSS, no CSS
// imports. Lib modules (crypto, session, session-store) are stack-agnostic
// by design. Component rendering tests (slice 30+) will add @testing-library/
// react + jsdom env and a dedicated CSS handler.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
  // Disable Vite's auto-discovery of postcss.config.js — @tailwindcss/postcss
  // is Next.js-only context and isn't installed at this layer.
  css: { postcss: { plugins: [] } },
});
