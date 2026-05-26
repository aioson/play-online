# Arquitetura — GitHub Deploy Flow (Phase 8)

> **Gate B:** Arquitetura aprovada — @dev pode prosseguir.

## 1. Overview

Fluxo alternativo de instalação/deploy que substitui o `Downloader` tarball por `git clone`/`git pull` via SSH deploy key. O pipeline pós-clone (npm ci → build → migrate → PM2) é **idêntico** ao existente — só a "source" muda. Coexiste com o fluxo marketplace (tarball) sem conflito.

## 2. Mudanças no Prisma Schema

```prisma
// Novo enum
enum AppInstallSource {
  marketplace  // tarball via aioson.com (existente)
  github       // git clone via SSH deploy key
}

// Campos novos em App
model App {
  // ... campos existentes ...
  installSource   AppInstallSource @default(marketplace) @map("install_source")
  gitRepoUrl      String?          @map("git_repo_url") @db.VarChar(512)
  gitBranch       String?          @default("main") @map("git_branch") @db.VarChar(128)
  gitLastCommit   String?          @map("git_last_commit") @db.VarChar(40)
}

// Novo model — deploy history
model DeployLog {
  id          BigInt   @id @default(autoincrement())
  appId       BigInt   @map("app_id")
  commitHash  String   @map("commit_hash") @db.VarChar(40)
  commitMsg   String?  @map("commit_msg") @db.VarChar(255)
  trigger     String   @db.VarChar(16)   // "manual" | "wizard"
  status      String   @db.VarChar(16)   // "running" | "success" | "failed"
  startedAt   DateTime @default(now()) @map("started_at")
  finishedAt  DateTime? @map("finished_at")
  errorStep   String?  @map("error_step") @db.VarChar(32)
  errorMsg    String?  @map("error_msg") @db.Text
  durationMs  Int?     @map("duration_ms")

  app App @relation(fields: [appId], references: [id], onDelete: Cascade)

  @@index([appId, startedAt(sort: Desc)])
  @@map("deploy_logs")
}

// Novo model — SSH key pair (singleton per instalação)
model SshKeyPair {
  id          BigInt   @id @default(1)
  publicKey   String   @map("public_key") @db.Text
  // private key fica no filesystem ($ROOT/ssh/id_ed25519), NÃO no DB
  fingerprint String   @db.VarChar(64)
  createdAt   DateTime @default(now()) @map("created_at")

  @@map("ssh_key_pair")
}
```

**Migration:** `0005_phase8_github_deploy`

## 3. SSH Key Management

### Geração
Na primeira vez que o owner usa install-via-GitHub, ou via CLI `play-online ssh-keygen`:

```
$ROOT/ssh/id_ed25519       (0600, owner aioson)
$ROOT/ssh/id_ed25519.pub   (0644)
```

Algoritmo: **Ed25519** (mais curto, mais seguro que RSA).

### Exposição
- **Painel** `/settings` → seção "SSH Deploy Key" com a public key copiável + fingerprint
- **CLI** `play-online ssh-key show`

### Uso pelo Git
```bash
GIT_SSH_COMMAND="ssh -i $ROOT/ssh/id_ed25519 -o StrictHostKeyChecking=accept-new"
```

Injetado como env var nos comandos `git clone` / `git pull`.

## 4. Novos serviços no core

### 4.1 `GitSourceProvider` (substitui Downloader+Extractor para source=github)

```
apps/core/src/lifecycle/runners/git-source-provider.ts
```

Interface:

```typescript
interface GitSourceProvider {
  clone(input: {
    repoUrl: string;
    branch: string;
    targetDir: string;
    sshKeyPath: string;
  }): Promise<{ commitHash: string; commitMsg: string }>;

  pull(input: {
    targetDir: string;
    branch: string;
    sshKeyPath: string;
  }): Promise<{ commitHash: string; commitMsg: string; changed: boolean }>;
}
```

Implementação: usa `ScriptRunner.run()` existente para executar `git clone` / `git pull` com `GIT_SSH_COMMAND` no env.

### 4.2 `DeployPipeline` (novo orquestrador de redeploy)

```
apps/core/src/lifecycle/deploy.ts
```

Pipeline de 7 steps (subconjunto do install — sem port allocation, sem app row creation):

| # | Step | Ação |
|---|---|---|
| 1 | `git_pull` | `git pull origin {branch}` |
| 2 | `npm_ci` | `npm ci` (se `node_modules` stale ou lockfile mudou) |
| 3 | `prisma_migrate` | `npx prisma migrate deploy` (se schema existe) |
| 4 | `npm_build` | `npm run build` (se script existe) |
| 5 | `pm2_restart` | `pm2 restart {slug}` |
| 6 | `healthcheck` | probe `/api/health` |
| 7 | `finalize` | atualiza `git_last_commit`, `version`, audit log |

**Rollback:** se falhar após step 1, faz `git checkout {old_commit}` + PM2 restart no commit antigo.

### 4.3 `SshKeyManager`

```
apps/core/src/ssh/key-manager.ts
```

```typescript
interface SshKeyManager {
  ensureKeyPair(rootDir: string): Promise<{ publicKey: string; fingerprint: string }>;
  getPublicKey(rootDir: string): Promise<string | null>;
  getSshKeyPath(rootDir: string): string;
}
```

Gera par Ed25519 via `ssh-keygen -t ed25519 -N "" -f $ROOT/ssh/id_ed25519` na primeira chamada.

## 5. Mudanças no Install Flow (wizard)

### 5.1 Wizard UI — novo step "Source"

O wizard ganha um step 0 antes do URL atual:

```
[Source] → [Config] → [Envs] → [Auth] → [Review] → [Installing]
```

**Step "Source"** oferece duas opções:
- **Marketplace AIOSON** (default) → fluxo existente (URL do tarball)
- **GitHub Repository** → campo para URL do repo (`github.com/user/app`) + branch (default `main`)

### 5.2 Install path diverge no Downloader

Quando `installSource = "github"`:
- Step 5 (download) → `GitSourceProvider.clone()` em vez de `Downloader.download()`
- Step 6 (extract) → **skip** (o clone já colocou os arquivos no `installDir`)
- Resto do pipeline idêntico (npm ci → build → migrate → env → PM2 → Caddy → health)

O `LifecycleInstall.install()` recebe um novo campo opcional no `InstallInput`:

```typescript
interface InstallInput {
  // ... existentes ...
  /** GitHub install: repo URL + branch. When set, uses git clone instead of tarball. */
  git?: {
    repoUrl: string;
    branch: string;
  };
}
```

## 6. Deploy Button no Painel

### 6.1 UI — App Detail Page

Em `/apps/[slug]`, quando `app.installSource === 'github'`:

- Seção **"Deploy"** com:
  - Commit atual (`git_last_commit` truncado 7 chars)
  - Branch
  - Botão **"Deploy"** (verde, primary) → trigger redeploy
  - Histórico dos últimos 5 deploys (tabela: commit, status, duração, timestamp)

- Botão Deploy inicia Server Action → chama tRPC `deploy.trigger` → `DeployPipeline.deploy()`
- UI mostra progresso via SSE (reutiliza padrão do install wizard)

### 6.2 tRPC procedures novas

```
apps.deploy.trigger   — mutation: inicia deploy (git pull + build + restart)
apps.deploy.history   — query: lista DeployLog do app
apps.deploy.status    — query: status do deploy em andamento
ssh.publicKey         — query: retorna a public key para copiar
```

## 7. CLI commands novos

```bash
play-online deploy <slug>              # git pull + build + restart
play-online ssh-key show               # mostra public key
play-online ssh-key regenerate --yes   # regenera par (invalida deploy keys existentes)
```

## 8. Fluxo completo ilustrado

```
Owner                    Painel                  Core API              VPS filesystem
  │                        │                       │                      │
  ├─ Abre /install ───────►│                       │                      │
  │                        ├─ Step "Source" ──────► │                      │
  │  Escolhe "GitHub"      │   repoUrl + branch    │                      │
  │  cola URL do repo      │                       │                      │
  │                        ├─ Step "Envs" ────────►│                      │
  │  preenche .env vars    │                       │                      │
  │                        ├─ Step "Review" ──────►│                      │
  │  confirma              │                       │                      │
  │                        ├─ POST install ───────►│                      │
  │                        │                       ├─ ensureKeyPair() ───►│ $ROOT/ssh/
  │                        │                       ├─ git clone ─────────►│ $ROOT/apps/<slug>/
  │                        │                       ├─ npm ci ────────────►│
  │                        │                       ├─ prisma migrate ────►│
  │                        │                       ├─ npm build ─────────►│
  │                        │                       ├─ write .env ────────►│
  │                        │                       ├─ PM2 start ─────────►│
  │                        │                       ├─ Caddy bind ────────►│
  │                        │  ◄── SSE logs ────────┤                      │
  │  ◄─ Dashboard ─────────┤                       │                      │
  │                        │                       │                      │
  │  Depois: clica Deploy  │                       │                      │
  │                        ├─ deploy.trigger ─────►│                      │
  │                        │                       ├─ git pull ──────────►│
  │                        │                       ├─ npm ci (se mudou) ─►│
  │                        │                       ├─ prisma migrate ────►│
  │                        │                       ├─ npm build ─────────►│
  │                        │                       ├─ PM2 restart ───────►│
  │                        │  ◄── SSE logs ────────┤                      │
  │  ◄─ "Deploy concluído" ┤                       │                      │
```

## 9. Segurança

| Risco | Mitigação |
|---|---|
| Private key no filesystem | `0600` owner `aioson`, nunca exposta via API/painel. Só a public key é visível. |
| Repo malicioso (supply chain) | Owner escolhe o repo manualmente — mesma trust model de qualquer VPS admin que faz `git clone`. Não é marketplace curado. |
| Deploy acidental | Botão "Deploy" requer confirmação. Sem auto-deploy (webhook) no v1 — owner dispara manualmente. |
| Build falha no meio | Rollback via `git checkout {old_commit}` + PM2 restart. O `DeployPipeline` segue o mesmo padrão de rollback do `LifecycleUpdate`. |
| Secrets no repo | Play Online injeta vars via `.env` (não commitado) — mesmo padrão atual. O `.env.example` do repo guia o wizard. |

## 10. Fora de escopo (v1)

| Item | Por quê |
|---|---|
| **Webhook auto-deploy** (push → deploy automático) | Complexidade de auth + exposição de endpoint público. Owner faz manual. v2 candidate. |
| **Branch preview** (deploy de branch non-main) | Requer port allocation extra + subdomínio. V2. |
| **Monorepo support** (subdir dentro do repo) | Adiciona `gitSubdir` no schema. Pode ser v1.1 se demanda for alta. |
| **GitLab/Bitbucket** | Mesmo padrão SSH funciona, mas wizard UI valida só GitHub v1. Easy extend. |
| **Rollback UI** ("desfazer último deploy") | DeployLog tem commit hash — pode implementar `git checkout {hash}` + rebuild. V2. |

## 11. Sequência de implementação para @dev

| Ordem | Módulo | Estimativa |
|---|---|---|
| 1 | Migration `0005_phase8_github_deploy` + Prisma generate | 1 slice |
| 2 | `SshKeyManager` + CLI `ssh-key show/regenerate` | 1 slice |
| 3 | `GitSourceProvider` (clone + pull via ScriptRunner) | 1 slice |
| 4 | `DeployPipeline` (7-step orchestrator + rollback) | 2 slices |
| 5 | tRPC procedures (`deploy.trigger`, `deploy.history`, `ssh.publicKey`) | 1 slice |
| 6 | `LifecycleInstall` — aceitar `git?` no input + branch no fluxo clone | 1 slice |
| 7 | Wizard UI — step "Source" (marketplace vs GitHub) | 1 slice |
| 8 | App detail — seção Deploy (botão + histórico + SSE progress) | 2 slices |
| 9 | Settings — seção SSH Deploy Key (public key copiável) | 1 slice |

**Total: ~11 slices (~3-4 sessões de dev)**
