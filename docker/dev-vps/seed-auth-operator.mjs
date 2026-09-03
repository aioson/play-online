// Cria, no aioson-auth deste VPS, o vínculo de um app instalado e um operador
// capaz de entrar nele.
//
// Por que existe: o caminho de produção desse vínculo é
// `POST /api/auth/admin/bindings`, que o painel chama em
// `install-actions.ts:createAuthBinding` — sem `Authorization`. A rota exige
// `validateOwnerBearer` (Bearer do aioson.com + ownership), então ela responde
// 401, o `catch` engole, e o binding fica `null` em silêncio. Enquanto esse
// achado não fecha, a tela de login de qualquer app instalado aparece mas não
// tem operador que ela aceite.
//
// Este script faz o mesmo que aquela rota faria, pelas ações do próprio
// serviço, sem HTTP: é bootstrap de ambiente local, não um bypass de produção.
// Ele roda com o cwd do aioson-auth e resolve o Prisma client do provider
// ativo pelo mesmo caminho que `services/database-provider-registry.ts` usa.
//
//   node seed-auth-operator.mjs <slug> <app-name> <email> <senha>
//
// Imprime o `binding_id` na última linha — é o que precisa chegar ao app em
// VITE_AIOSON_AUTH_BINDING_ID.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';

const [slug, appName, email, password, appOrigin] = process.argv.slice(2);
if (!slug || !appName || !email || !password) {
  console.error('uso: seed-auth-operator.mjs <slug> <app-name> <email> <senha> [origem]');
  process.exit(2);
}

const AUTH_SRC = process.env.AUTH_SRC ?? '/opt/aioson/auth-service';
const PLAY_ROOT = process.env.AIOSON_PLAY_ONLINE_ROOT ?? '/opt/aioson/play-online';
const PLAY_ID = process.env.AIOSON_PLAY_ID ?? 'local-simulation';
const provider = (process.env.AUTH_DATABASE_PROVIDER ?? 'sqlite').toLowerCase();
const datasourceUrl = process.env.AUTH_DATABASE_URL ?? process.env.DATABASE_URL;

const require = createRequire(join(AUTH_SRC, 'package.json'));
const bcrypt = require('bcrypt');
const { PrismaClient } = await import(
  pathToFileURL(resolve(AUTH_SRC, 'src', 'generated', 'prisma', provider, 'index.js')).href
);

const prisma = new PrismaClient(datasourceUrl ? { datasourceUrl } : undefined);

/**
 * As permissões que o app declara no próprio manifest. Inventar uma lista aqui
 * daria um operador que entra e não pode fazer nada — as políticas de rota do
 * app são checadas contra exatamente esses nomes.
 */
function declaredPermissions() {
  try {
    const manifest = JSON.parse(
      readFileSync(join(PLAY_ROOT, 'apps', slug, 'manifest.json'), 'utf8'),
    );
    const declared = manifest?.auth?.permissions;
    if (!Array.isArray(declared)) return [];
    return declared
      .map((entry) => (typeof entry === 'string' ? entry : entry?.name))
      .filter((name) => typeof name === 'string' && name.includes(':'));
  } catch {
    return [];
  }
}

async function main() {
  // 1. Vínculo app ↔ instalação.
  const existingBinding = await prisma.appBinding.findFirst({
    where: { aioson_play_id: PLAY_ID, app_slug: slug },
    select: { id: true },
  });
  const binding =
    existingBinding ??
    (await prisma.appBinding.create({
      data: {
        aioson_play_id: PLAY_ID,
        app_slug: slug,
        app_name: appName,
        connection_name: '',
        system_permissions: JSON.stringify(['admin', 'operator']),
        enable_2fa: false,
        enable_rbac: true,
      },
      select: { id: true },
    }));
  console.log(`[seed-auth] binding ${slug} → ${binding.id}`);

  // A origem pública do app entra no próprio vínculo. `ALLOWED_ORIGINS` do
  // serviço é comparado por igualdade exata e só conhece painel e portal; é
  // `allowed_origins_json` que autoriza o domínio de cada app instalado. Sem
  // isto, o navegador leva 403 `cors_origin_not_allowed` no login.
  if (appOrigin) {
    await prisma.appBinding.update({
      where: { id: binding.id },
      data: { allowed_origins_json: JSON.stringify([appOrigin]) },
    });
    console.log(`[seed-auth] origem autorizada: ${appOrigin}`);
  }

  // 2. Operador. Senha re-hasheada a cada execução para o script ser
  //    idempotente sem virar uma porta de leitura de credencial antiga.
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.globalUser.upsert({
    where: { email },
    create: { id: randomUUID(), email, password_hash: passwordHash, name: 'Operador local' },
    update: { password_hash: passwordHash, disabled_at: null },
    select: { id: true },
  });
  console.log(`[seed-auth] operador ${email}`);

  // 3. Permissões declaradas pelo app.
  const names = declaredPermissions();
  const permissionIds = [];
  for (const name of names) {
    const [resource, action] = name.split(':', 2);
    const permission = await prisma.bindingPermission.upsert({
      where: { binding_id_name: { binding_id: binding.id, name } },
      create: { binding_id: binding.id, name, resource, action },
      update: { retired_at: null },
      select: { id: true },
    });
    permissionIds.push(permission.id);
  }
  console.log(`[seed-auth] ${permissionIds.length} permissão(ões) do manifest`);

  // 4. Perfil que carrega essas permissões.
  const profileId = `seed:operator:${binding.id}`;
  await prisma.appProfile.upsert({
    where: { binding_id_name: { binding_id: binding.id, name: 'Operador' } },
    create: {
      id: profileId,
      binding_id: binding.id,
      name: 'Operador',
      description: 'Perfil semeado pelo ambiente de simulação.',
    },
    update: { archived_at: null },
  });
  for (const permissionId of permissionIds) {
    await prisma.appProfilePermission.upsert({
      where: { profile_id_permission_id: { profile_id: profileId, permission_id: permissionId } },
      create: { id: randomUUID(), profile_id: profileId, permission_id: permissionId },
      update: {},
    });
  }

  // 5. Acesso ativo do operador ao app.
  await prisma.appAccess.upsert({
    where: { binding_id_user_id: { binding_id: binding.id, user_id: user.id } },
    create: {
      id: randomUUID(),
      binding_id: binding.id,
      user_id: user.id,
      profile_id: profileId,
      status: 'active',
      aioson_play_origin_id: PLAY_ID,
    },
    update: { profile_id: profileId, status: 'active' },
  });
  console.log('[seed-auth] acesso ativo');

  // Última linha: só o id, para o shell capturar.
  console.log(binding.id);
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
