#!/usr/bin/env bash
# Dá ao app instalado um operador que consegue entrar nele.
#
#   docker compose exec -e AIOSON_SEED_ALLOWED=1 vps vps-seed-auth [slug] [email] [senha]
#
# Só roda com `AIOSON_SEED_ALLOWED=1`: o passo 1 cria credencial administrativa
# default, e nenhuma instalação que se pareça com produção pode ter uma.
#
# Três coisas, nesta ordem:
#
#   1. roda o seed do próprio aioson-auth (admin da UI de administração + os
#      cinco roles padrão), que o install.sh não roda;
#   2. cria o vínculo app ↔ instalação e um operador com as permissões que o
#      manifest do app declara;
#   3. entrega o `binding_id` ao app pelo `.env` e reinicia o processo.
#
# O passo 2 é atalho de depuração: o caminho normal cria o vínculo na
# instalação, com o Bearer do dono (auth-servico-embarcado, AC-ase-10), e o
# operador nasce no gerenciador. Este script só existe para investigar um
# ambiente já semeado — por isso a trava AIOSON_SEED_ALLOWED abaixo.

set -euo pipefail

log()  { printf '\033[1;36m[auth]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[auth]\033[0m WARN: %s\n' "$*" >&2; }
fail() { printf '\033[1;31m[auth]\033[0m ERRO: %s\n' "$*" >&2; exit 1; }

# Gate de simulação (RULE-ase-01). O passo 1 deste script roda o seed do
# aioson-auth, que cria `admin@admin.com / 12345678` — uma credencial
# administrativa default, exatamente o que uma instalação de produção não pode
# ter. O binário `vps-seed-auth` vive na imagem do dev-vps, mas a imagem também
# é o que a gente usa para ensaiar o caminho real; sem esta trava, um ensaio de
# instalação limpa nasceria com dono e a checagem de "aguardando setup" passaria
# por acidente.
#
# O compose da simulação passa a exportá-la na Fase 5 (CAP-ase-email-transport);
# até lá, e sempre que alguém rodar à mão, ela vai na linha de comando — que é o
# ponto: ninguém liga o seed sem escrever que sabe o que está ligando.
if [[ "${AIOSON_SEED_ALLOWED:-}" != "1" ]]; then
  fail "seed recusado — este script cria credencial administrativa default e só roda na simulação.
       Ligue com AIOSON_SEED_ALLOWED=1 se é isso mesmo que você quer:
         docker compose exec -e AIOSON_SEED_ALLOWED=1 vps vps-seed-auth <slug> <e-mail> <senha>"
fi

AUTH_SRC="${AUTH_SRC:-/opt/aioson/auth-service}"
ROOT="${ROOT:-/opt/aioson/play-online}"
USER_NAME="${USER_NAME:-aioson}"
SLUG="${1:-flow-deck}"
EMAIL="${2:-operador@aioson.test}"
PASSWORD="${3:-simulacao123}"
SEED_SCRIPT="${SEED_SCRIPT:-/usr/local/share/aioson/seed-auth-operator.mjs}"

[[ -f "$AUTH_SRC/.env" ]] || fail "$AUTH_SRC/.env não existe — rode 'vps-provision' primeiro"
[[ -f "$SEED_SCRIPT" ]]   || fail "$SEED_SCRIPT não existe"
[[ -d "$ROOT/apps/$SLUG" ]] || fail "app '$SLUG' não está instalado"

APP_NAME="$(node -e "
  const m = require('$ROOT/apps/$SLUG/manifest.json');
  process.stdout.write(m.name ?? '$SLUG');
" 2>/dev/null || echo "$SLUG")"

# A origem pública do app, lida de onde ela é verdade: o domínio que o Caddy
# publicou para ele. Derivar de PLAY_DOMAIN erraria em domínio próprio.
APP_ORIGIN="$(mysql -N -B -e "
  SELECT CONCAT(d.scheme, '://', d.hostname)
  FROM aioson_play_online.app_domains d
  JOIN aioson_play_online.apps a ON a.id = d.app_id
  WHERE a.slug = '$SLUG'
  ORDER BY d.id DESC LIMIT 1;
" 2>/dev/null || true)"
[[ -n "$APP_ORIGIN" ]] || warn "app '$SLUG' sem domínio vinculado — o login vai bater em CORS"

# ---------- 1. seed do próprio serviço ----------
# Idempotente: o seed do repo checa antes de criar.
log 'rodando o seed do aioson-auth (admin + roles)'
sudo -u "$USER_NAME" bash -lc "
  cd '$AUTH_SRC' && set -a && . ./.env && set +a &&
  npx tsx prisma/seed.ts
" >/dev/null 2>&1 || warn 'seed do aioson-auth não completou — veja o log rodando o comando à mão'

# ---------- 2. vínculo + operador ----------
log "criando vínculo e operador para $SLUG"
BINDING_ID="$(sudo -u "$USER_NAME" bash -lc "
  cd '$AUTH_SRC' && set -a && . ./.env && set +a &&
  AIOSON_PLAY_ONLINE_ROOT='$ROOT' AUTH_SRC='$AUTH_SRC' \
  node '$SEED_SCRIPT' '$SLUG' '$APP_NAME' '$EMAIL' '$PASSWORD' '$APP_ORIGIN'
" | tail -n 1)"

[[ -n "$BINDING_ID" ]] || fail 'o seed não devolveu binding_id'

# ---------- 3. o app recebe o binding ----------
# Mesma chave que o canal Repositório grava (`install-actions.ts`), e o
# processo do app a serve em /config.json para a interface ler em runtime.
APP_ENV="$ROOT/apps/$SLUG/.env"
if grep -q '^VITE_AIOSON_AUTH_BINDING_ID=' "$APP_ENV" 2>/dev/null; then
  sed -i "s|^VITE_AIOSON_AUTH_BINDING_ID=.*|VITE_AIOSON_AUTH_BINDING_ID=${BINDING_ID}|" "$APP_ENV"
else
  printf 'VITE_AIOSON_AUTH_BINDING_ID=%s\n' "$BINDING_ID" >> "$APP_ENV"
fi
chown "$USER_NAME:$USER_NAME" "$APP_ENV"

log "reiniciando $SLUG com o binding"
sudo -u "$USER_NAME" pm2 restart "$SLUG" --update-env >/dev/null 2>&1 \
  || warn "não consegui reiniciar $SLUG pelo PM2 — reinicie pelo painel"

cat <<EOF

  Operador criado.

    app       $SLUG  (binding $BINDING_ID)
    e-mail    $EMAIL
    senha     $PASSWORD

  Administração do aioson-auth: admin@admin.com / 12345678

EOF
