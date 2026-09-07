import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

const config: NextConfig = {
  reactStrictMode: true,
  // SF-aioson-play-online-10: o Next anuncia a stack em X-Powered-By por
  // padrão. Nada depende do cabeçalho e ele só adianta trabalho de
  // reconhecimento — desligado aqui, na origem.
  poweredByHeader: false,
  output: 'standalone',
  webpack: (config) => {
    config.resolve.extensionAlias = {
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    };
    return config;
  },
};

export default withNextIntl(config);
