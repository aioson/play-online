import { defineConfig } from 'vitest/config';

// Panel tests run pure Node.js — no Next.js runtime, no PostCSS, no CSS
// imports. Lib modules (crypto, session, session-store) are stack-agnostic
// by design. Component rendering tests (slice 30+) will add @testing-library/
// react + jsdom env and a dedicated CSS handler.
export default defineConfig({
  // `tsconfig.json` mantém `jsx: "preserve"` porque quem compila o painel é o
  // Next, que usa o runtime automático. O esbuild do Vitest, sem essa
  // instrução, cai no runtime clássico e um componente que não importa `React`
  // — o padrão do repositório — explode com `React is not defined` ao ser
  // renderizado por `renderToStaticMarkup`. Nenhuma dependência é adicionada:
  // é a mesma escolha de compilação que a produção já faz.
  esbuild: { jsx: 'automatic' },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
  // Disable Vite's auto-discovery of postcss.config.js — @tailwindcss/postcss
  // is Next.js-only context and isn't installed at this layer.
  css: { postcss: { plugins: [] } },
});
