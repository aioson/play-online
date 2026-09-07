import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

// next-intl wraps the config so getRequestConfig is picked up at build time
// (see i18n/request.ts). Cookie-based locale resolution lives in
// middleware.ts (slice 27) per architect Phase 3 D3-2.
const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

const config: NextConfig = {
  reactStrictMode: true,
  // SF-aioson-play-online-10: o Next anuncia a stack em X-Powered-By por
  // padrão. Nada depende do cabeçalho e ele só adianta trabalho de
  // reconhecimento — desligado aqui, na origem.
  poweredByHeader: false,
  output: 'standalone',
  experimental: {
    // Server Actions are stable in Next 15; keeping the flag here explicit
    // for future tuning.
  },
  webpack: (config) => {
    config.resolve.extensionAlias = {
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    };
    return config;
  },
};

export default withNextIntl(config);
