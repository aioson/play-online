#!/usr/bin/env bash
# Provisiona o VPS simulado rodando o scripts/install.sh de produção.
#
# Roda DENTRO do container (`docker compose exec vps vps-provision`). Tudo que
# faz antes de chamar o install.sh é preparar o que um VPS de verdade já teria
# e um container não tem: acesso ao socket do Docker e a rede interna.
#
# O install.sh em si roda sem patch nenhum — é o mesmo caminho que um cliente
# executa via `curl … | sudo bash`. É esse o ponto do exercício.

set -euo pipefail

log()  { printf '\033[1;36m[vps]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[vps]\033[0m WARN: %s\n' "$*" >&2; }
fail() { printf '\033[1;31m[vps]\033[0m ERRO: %s\n' "$*" >&2; exit 1; }

REPO_MOUNT="${REPO_MOUNT:-/mnt/repo}"
SRC="${SRC:-/opt/aioson/play-online-src}"
ROOT="${ROOT:-/opt/aioson/play-online}"
AUTH_SRC="${AUTH_SRC:-/opt/aioson/auth-service}"
USER_NAME="${USER_NAME:-aioson}"
DB="${VPS_DB:-mariadb}"
DOMAIN="${PLAY_DOMAIN:-127-0-0-1.sslip.io}"
NETWORK="${DOCKER_NETWORK:-aioson-play-online}"
RELEASE="${RELEASE:-}"

# ---------- 1. systemd pronto ----------
log 'aguardando systemd'
for _ in $(seq 1 30); do
  state="$(systemctl is-system-running 2>/dev/null || true)"
  case "$state" in
    running|degraded) break ;;
  esac
  sleep 1
done
[[ -n "${state:-}" ]] || fail 'systemd não subiu — confira privileged/cgroup no docker-compose.yml'
log "systemd: $state"

# ---------- 2. socket do Docker ----------
# Num VPS real o daemon é local e o instalador põe o usuário no grupo `docker`.
# Aqui o socket vem do host e chega com o GID do host, que raramente coincide
# com um grupo existente na imagem. Criamos um grupo com aquele GID exato.
[[ -S /var/run/docker.sock ]] || fail 'socket do Docker ausente — falta o volume /var/run/docker.sock no compose'

sock_gid="$(stat -c '%g' /var/run/docker.sock)"
if getent group "$sock_gid" >/dev/null; then
  sock_group="$(getent group "$sock_gid" | cut -d: -f1)"
else
  sock_group='dockerhost'
  groupadd -g "$sock_gid" "$sock_group"
fi
log "socket do Docker: grupo $sock_group (gid $sock_gid)"

docker version --format '{{.Server.Version}}' >/dev/null 2>&1 \
  || fail 'o daemon do host não respondeu pelo socket montado'
log "daemon do host: $(docker version --format '{{.Server.Version}}')"

# ---------- 3. stub do aioson-auth ----------
# O install.sh clona o serviço de auth de um repositório separado que este
# ambiente não tem. Sem isto o `git clone` aborta o instalador inteiro
# (set -e). O stub responde /health para que o resto da instalação siga o
# caminho normal em vez de um caminho de erro.
#
# É um STUB: não emite nem valida token nenhum. Autenticação de verdade exige
# o repo aioson-auth.
if [[ ! -d "$AUTH_SRC/.git" ]]; then
  log 'semeando stub do aioson-auth (repo real indisponível neste ambiente)'
  mkdir -p "$AUTH_SRC/dist/server"
  cat > "$AUTH_SRC/dist/server/server.js" <<'STUB'
// STUB de desenvolvimento — não é o aioson-auth de verdade.
// Existe só para o install.sh completar sua fase de auth num ambiente que não
// tem acesso ao repositório aioson-auth. Não emite nem valida tokens.
const http = require('node:http');
const port = Number(process.env.PORT || 3001);
http
  .createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, stub: true }));
      return;
    }
    res.writeHead(501, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'aioson-auth stub — sem implementação real' }));
  })
  .listen(port, '127.0.0.1', () => console.log(`[auth-stub] :${port}`));
STUB
  printf '{"name":"aioson-auth-stub","private":true,"version":"0.0.0"}\n' \
    > "$AUTH_SRC/package.json"
  git -C "$AUTH_SRC" init --quiet
  git -C "$AUTH_SRC" add -A
  git -C "$AUTH_SRC" -c user.email=vps@local -c user.name=vps \
    commit --quiet -m 'auth stub'
fi

# ---------- 4. rede interna do PaaS ----------
# ManagedDatabaseProvisioner roda `docker run --network aioson-play-online`.
# O compose já cria essa rede; garantimos aqui para o caso de `docker compose
# up vps` isolado.
if ! docker network inspect "$NETWORK" >/dev/null 2>&1; then
  log "criando rede $NETWORK"
  docker network create "$NETWORK" >/dev/null
fi
log "rede $NETWORK ok"

# ---------- 5. ref a instalar ----------
if [[ -z "$RELEASE" ]]; then
  RELEASE="$(git -C "$REPO_MOUNT" rev-parse --abbrev-ref HEAD 2>/dev/null || echo main)"
fi
log "instalando ref '$RELEASE' a partir de $REPO_MOUNT"

# ---------- 6. install.sh, sem modificações ----------
bash "$REPO_MOUNT/scripts/install.sh" \
  --repo "$REPO_MOUNT" \
  --release "$RELEASE" \
  --src "$SRC" \
  --root "$ROOT" \
  --db "$DB" \
  --user "$USER_NAME" \
  --domain "$DOMAIN" \
  --caddy-binary /usr/local/share/aioson/caddy

# ---------- 7. pós-install: acesso do serviço ao Docker ----------
# Só agora o usuário existe (o install.sh o cria). A API roda como ele e
# precisa do socket para a camada PaaS funcionar.
usermod -aG "$sock_group" "$USER_NAME"
log "usuário $USER_NAME adicionado ao grupo $sock_group"

# systemd só entrega os grupos suplementares novos num restart do serviço.
systemctl restart aioson-play-online.service
log 'API reiniciada com acesso ao Docker'

cat <<EOF

  VPS provisionado.

    portal   http://${DOMAIN}
    painel   http://play.${DOMAIN}
    apps     http://<slug>.${DOMAIN}

  Auth está em modo stub — ver "Limitações" no README.

  Estado:   docker compose exec vps systemctl status aioson-play-online
  Logs:     docker compose exec vps journalctl -u aioson-play-online -f
  CLI:      docker compose exec vps sudo -u ${USER_NAME} \\
              node ${SRC}/apps/core/dist/cli/index.js list

EOF
