// AIOSON Play Online — processos da imagem de release (CAP-cloud-release-artifact).
//
// Os quatro processos que um VPS instalado tem como units do systemd
// (`aioson-play-online.service`, `aioson-panel.service`, `aioson-portal.service`
// e `caddy.service`) use the private platform supervisor. Installed apps use
// the root broker's separate supervisor and always cross the setpriv boundary.

const SRC = '/opt/aioson/play-online-src';
const ROOT = process.env.AIOSON_PLAY_ONLINE_ROOT || '/opt/aioson/play-online';

// `pm2-runtime` herda o ambiente do entrypoint, que já carregou o `.env` da
// instalação. O que cada processo declara abaixo é só o que é dele: a porta em
// que escuta e, no caso do Caddy, o `HOME` de onde ele deriva os próprios
// diretórios de estado.
const PANEL_PORT = process.env.PANEL_PORT || '3003';
const PORTAL_PORT = process.env.PORTAL_PORT || '3100';

// Os limites que o produto já usa para os apps instalados (AC-RC-06). Painel e
// portal são Next em produção e cabem com folga; o core é uma API Fastify.
const DEFAULT_MAX_MEMORY = '512M';
const RESTART_POLICY = { restart_delay: 2000, min_uptime: 5000, max_restarts: 15 };

/**
 * O servidor standalone do Next lê `HOSTNAME` para decidir onde ligar.
 *
 * O valor é fixo e ignora o ambiente de propósito: o Docker exporta `HOSTNAME`
 * com o id do container em todo container, e o Next o obedeceria — ligaria só
 * no IP do container e deixaria de atender em `127.0.0.1`. O entrypoint fala
 * com o painel por loopback (a sonda, o token de provisionamento) e o Caddy
 * disca `127.0.0.1:<porta>`; nas duas pontas o painel sumiria.
 *
 * `0.0.0.0` é o mesmo endereço em que o painel fica num VPS: quem decide o que
 * é público é o Caddy na frente e, aqui, também a fronteira de rede do
 * container.
 */
const NEXT_BIND_ADDRESS = '0.0.0.0';

module.exports = {
  apps: [
    {
      name: 'app-runtime',
      ...RESTART_POLICY,
      exec_mode: 'fork',
      script: '/usr/local/lib/aioson/app-runtime/broker.cjs',
      args: ['--root', ROOT],
      cwd: '/',
      instances: 1,
      autorestart: true,
      env: { NODE_OPTIONS: '', LD_PRELOAD: '' },
    },
    {
      // A API interna em 127.0.0.1:5181 — o mesmo `dist/api/server-boot.js` que
      // o unit do systemd executa num VPS.
      name: 'core-api',
      ...RESTART_POLICY,
      exec_mode: 'fork',
      out_file: `${ROOT}/logs/platform/core-api-out.log`,
      error_file: `${ROOT}/logs/platform/core-api-error.log`,
      uid: 'aioson',
      gid: 'aioson',
      env: { HOME: `${ROOT}/.platform-home` },
      script: `${SRC}/apps/core/dist/api/server-boot.js`,
      cwd: ROOT,
      instances: 1,
      autorestart: true,
      max_memory_restart: DEFAULT_MAX_MEMORY,
      merge_logs: true,
      time: false,
    },
    {
      name: 'panel',
      ...RESTART_POLICY,
      exec_mode: 'fork',
      out_file: `${ROOT}/logs/platform/panel-out.log`,
      error_file: `${ROOT}/logs/platform/panel-error.log`,
      uid: 'aioson',
      gid: 'aioson',
      script: `${SRC}/apps/panel/.next/standalone/apps/panel/server.js`,
      // O `cwd` é o diretório do bundle standalone, não o do código-fonte: é ao
      // lado do `server.js` que o Next procura `.next/static` e `public/`, que a
      // imagem copia para lá em tempo de build.
      cwd: `${SRC}/apps/panel/.next/standalone/apps/panel`,
      env: { PORT: PANEL_PORT, HOSTNAME: NEXT_BIND_ADDRESS, HOME: `${ROOT}/.platform-home` },
      instances: 1,
      autorestart: true,
      max_memory_restart: DEFAULT_MAX_MEMORY,
      merge_logs: true,
      time: false,
    },
    {
      name: 'portal',
      ...RESTART_POLICY,
      exec_mode: 'fork',
      out_file: `${ROOT}/logs/platform/portal-out.log`,
      error_file: `${ROOT}/logs/platform/portal-error.log`,
      uid: 'aioson',
      gid: 'aioson',
      script: `${SRC}/apps/portal/.next/standalone/apps/portal/server.js`,
      cwd: `${SRC}/apps/portal/.next/standalone/apps/portal`,
      env: { PORT: PORTAL_PORT, HOSTNAME: NEXT_BIND_ADDRESS, HOME: `${ROOT}/.platform-home` },
      instances: 1,
      autorestart: true,
      max_memory_restart: DEFAULT_MAX_MEMORY,
      merge_logs: true,
      time: false,
    },
    {
      name: 'caddy',
      ...RESTART_POLICY,
      uid: 'caddy',
      gid: 'aioson',
      script: '/usr/local/bin/caddy',
      // Binário nativo: sem isto o PM2 tentaria executá-lo com o Node.
      interpreter: 'none',
      args: ['run', '--config', '/etc/caddy/caddy.json', '--resume'],
      cwd: '/var/lib/caddy',
      // O Caddy deriva o autosave de `$HOME/.config/caddy` e os certificados de
      // `$HOME/.local/share/caddy`. Apontar o `HOME` para o volume é o que faz
      // certificado e rotas dos apps sobreviverem ao reinício do container — e
      // é o mesmo caminho que o `caddy.service` do VPS usa, para o
      // `CADDY_STATE_DIR` que o core lê valer nos dois lugares.
      env: { HOME: '/var/lib/caddy' },
      // `--resume` retoma o autosave: as rotas que o core publicou para os apps
      // instalados voltam sozinhas. Reiniciar não pode ser uma forma de perder
      // roteamento — o entrypoint reafirma listeners, política de TLS e as três
      // rotas de base logo depois.
      instances: 1,
      autorestart: true,
      max_memory_restart: DEFAULT_MAX_MEMORY,
      merge_logs: true,
      time: false,
    },
  ],
};
