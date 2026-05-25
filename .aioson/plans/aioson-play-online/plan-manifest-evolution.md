---
phase: 5
slug: manifest-evolution
status: qa_approved
qa_approved_at: 2026-05-25
requirements_approved_at: 2026-05-25
design_approved_at: 2026-05-25
ready_for_qa_at: 2026-05-25
parallelizable_with: [runtime-core]
slices_completed: [58, 59, 60]
slices_total: 3
---

# Phase 5 — `manifest-evolution`

## Scope

Evolução do contrato `manifest.json` (campos novos pra suportar VPS) + PR em `C:\dev\aioson-com` (DB schema + UI marketplace + filter API). Esta fase entrega **contrato cross-cutting** consumido por todas as outras fases.

**Inclui:**
- Campos novos no manifest: `targets`, `vps_partial`, `supports_subpath`, `requires_auth_embedded`, `manifest_schema_version`
- JSON Schema pra validação
- Parser update no `aioson-play` desktop (retro-compat) e no `aioson-play-online` (full support)
- PR coordenado em `aioson-com` (repo separado): migration DB + UI badges + filter API
- Protocolo de checksum/assinatura do tarball do marketplace (consumido pela Phase 4)

**Não inclui:**
- Implementação do `requires_auth_embedded` em si → Phase 6 (SDK dual-mode)
- Auditoria caso a caso de quais apps existentes viram `vps` → deferred (@analyst pós-fase)

## Entities afetadas

### `manifest.json` (contrato, não DB)

Campos novos:
- `manifest_schema_version: "2.0"` (string; ausente = `"1.0"` retro-compat)
- `targets: ("desktop" | "vps")[]` (array; default `["desktop"]` se ausente)
- `vps_partial: boolean` (default `false`; quando `true`, app declara funcionalidade reduzida online)
- `vps_partial_notes: string` (opcional, free-form, explica o que está reduzido — visível no marketplace pro cliente)
- `supports_subpath: boolean` (default `false`; flag pra wizard sugerir subpath option)
- `requires_auth_embedded: boolean` (default `false`; quando `true`, SDK roda backend embedded e wizard pergunta 1º admin)
- `disable_hsts: boolean` (opcional, default `false`; opt-out de HSTS no Caddy)

### `aioson.com` DB (PR separado em repo `aioson-com`)

Tabela `apps` ganha colunas:
- `targets JSON DEFAULT '["desktop"]'`
- `vps_partial BOOLEAN DEFAULT false`
- `vps_partial_notes TEXT NULL`
- `supports_subpath BOOLEAN DEFAULT false`
- `requires_auth_embedded BOOLEAN DEFAULT false`
- `manifest_schema_version VARCHAR(8) DEFAULT '1.0'`
- `tarball_checksum_sha256 VARCHAR(64) NOT NULL`
- `tarball_signature_hmac VARCHAR(128) NOT NULL`

## User flows cobertos (do PRD)

- Flow 3 step 1 (listar apps com filtro `targets: vps` no marketplace) — API + UI

## Acceptance criteria (binários)

### No Play Online (`aioson-play-online`)

- **AC-ME-01:** Parser de manifest detecta `manifest_schema_version`; ausente trata como `"1.0"` (retro-compat: `targets: ["desktop"]`, `vps_partial: false`, etc.).
- **AC-ME-02:** Manifest com `"1.0"` é aceito mas Play Online recusa instalar (não tem `targets: vps`) com mensagem clara: "Este app foi publicado para desktop apenas. Peça ao dev pra atualizar o manifest pra v2.0 com `targets: ['vps']`."
- **AC-ME-03:** Validation cross-field: manifest com `targets: ["vps"]` E `requires_services: [...]` não-vazio E `requires_auth_embedded: false` é rejeitado com erro: "App `targets: vps` que requer services não suportados no v1; ou habilite `requires_auth_embedded` ou remova `requires_services`".
- **AC-ME-04:** Validation cross-field: `requires_auth_embedded: true` exige `targets ⊇ ["vps"]` (auth embedded é VPS-only no v1; desktop continua usando `aioson-auth` Service).
- **AC-ME-05:** Validation: `vps_partial: true` exige `vps_partial_notes` não-vazio (forçar dev declarar o que está reduzido).
- **AC-ME-06:** JSON Schema publicado em `https://aioson.com/schemas/manifest-v2.json` consumido por Play Online e Play desktop pra validação.
- **AC-ME-07:** Parser do Play desktop atualizado pra reconhecer `v2.0` sem quebrar (ignora campos `vps_*` em desktop).

### No `aioson.com` (PR separado)

- **AC-ME-08:** Migration adiciona as 8 colunas; default seguro `targets: '["desktop"]'` pra todos rows existentes.
- **AC-ME-09:** Form de publicação de app (UI) ganha sessão "Compatibilidade" com 5 toggles + 1 textarea (`vps_partial_notes` se `vps_partial=true`).
- **AC-ME-10:** Validation server-side espelha AC-ME-03/04/05.
- **AC-ME-11:** UI marketplace mostra badges por card: `Desktop`, `VPS`, `VPS partial`, `Subpath`. Tooltip explica.
- **AC-ME-12:** Filter no header `Compatibility: All | Desktop | VPS | VPS only`.
- **AC-ME-13:** API `GET /api/marketplace/apps?targets=vps` retorna apenas apps com `'vps' IN targets`. Resposta inclui `tarball_checksum_sha256` + `tarball_signature_hmac` pra checksum verification do Play Online (Phase 4 AC-IW-17).
- **AC-ME-14:** Re-publish de app (versão nova) pode mudar `targets` (sem locking); audit log dispara webhook pra Play Online de cada instalação ativa daquele app (notificação "compat mudou — verifique se afeta sua instalação").

### Cross-repo

- **AC-ME-15:** Feature flag `targets_v2_enabled` no `aioson.com` permite rollout gradual; Play Online v1 consome só com flag ativa em produção.
- **AC-ME-16:** Documentação `.aioson/docs/integrations/manifest-v2-migration.md` (novo, neste repo) explica migração pra devs de apps existentes.

## Implementation sequence

1. JSON Schema v2.0 (publicar em `aioson.com/schemas/`)
2. Parser update no `aioson-play-online` (start aqui — bloqueia Phases 4 e 6)
3. Parser update no `aioson-play` desktop (retro-compat — não quebra)
4. PR em `aioson-com`:
   a. Migration colunas
   b. Form de publicação atualizado
   c. UI marketplace badges + filter
   d. API filter + checksum/signature exposure
5. Feature flag rollout
6. Doc de migração pra devs

## External dependencies

- Repo `C:\dev\aioson-com` (PR coordenado)
- aioson.com production deploy pipeline
- JSON Schema validator (`ajv` no Node)

## Notes for @analyst

- **Modelar as 5 regras de validation cross-field como business rules formais** no `requirements-aioson-play-online.md`.
- **Compat matrix concreta** (decisão deferida pro @architect): definir o que acontece quando Play Online instalado versão X tenta consumir manifest version Y. Use `software-update-compatibility.md` como base.

## Notes for @architect

- **JSON Schema publishing**: schema deve ser acessível por URL pública estável; versionamento via path (`/schemas/manifest-v2.json`) não query string.
- **Tarball signature**: HMAC com chave conhecida só por `aioson.com` + Play Online (compartilhada via env no install); rotação requer coordenação.

## Notes for @dev

- **Validation reutilizável**: extrair `validateManifestV2(json)` pra pacote npm (`@aioson/manifest-validator`?) consumido por ambos os repos.
- **Retro-compat no desktop**: parser ignora campos `vps_*` mas NÃO falha; testes garantem.
- **PR em `aioson-com`**: coordenar review com dev do marketplace; rollout em staging antes de prod.

## Notes for @qa

- **Manifest v1.0**: app antigo carrega no Play Online → recusa instalar com mensagem clara.
- **Manifest v2.0 válido**: instala OK.
- **Manifest v2.0 inválido** (vps_partial sem notes): rejeitado.
- **`aioson.com` marketplace**: filter `vps` retorna só apps corretos; badges aparecem.
- **Retro-compat desktop**: app v2.0 com campos `vps_*` continua funcionando no desktop.
- **Feature flag**: com flag off, Play Online não enxerga campos `vps_*` mesmo se aioson.com já tem.

## Reference sources (phase-specific)

- `.aioson/docs/integrations/ai-app-integration.md` § 4.1 — manifest mínimo (a estender)
- `.aioson/docs/integrations/software-update-compatibility.md` — compat matrix base
- `.aioson/docs/integrations/aioson-endpoint-protocol.md` — `/api/aioson-play` capabilities (NÃO muda)
