// banco-do-app (CAP-bda-migrate) — versões preparadas de um app simulado.
//
// `apps/<slug>@<versão>/` é uma sobreposição: só os arquivos que mudam naquela
// versão (o manifest com a versão nova, o schema, uma migration). Publicar
// empacota o pacote base `apps/<slug>/` com a sobreposição por cima e passa a
// servir essa versão no Catálogo e no download — o que um publicador faz ao
// lançar uma versão nova no aioson.com. Publicar a versão da própria base volta
// a ela.
//
//   GET /__publish/<slug>/<versão>
//
// As pastas com `@` ficam fora do Catálogo até a publicação: `/__repack` e o
// boot empacotam só as bases, então um restart ou um repack voltam cada app à
// sua versão base.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Uma pasta de sobreposição (`<slug>@<versão>`), não um app. */
export function isStagedVersionDir(name) {
  return name.includes('@');
}

/**
 * As camadas que formam `<slug>@<versão>`, na ordem em que são copiadas: a
 * base e, quando a versão não é a da base, a sobreposição dela.
 */
export function layersFor(appsDir, slug, version) {
  if (!/^[a-z][a-z0-9-]*$/.test(slug) || !/^[0-9A-Za-z.+-]+$/.test(version)) {
    throw new Error(`versão inválida: ${slug}@${version}`);
  }
  const base = join(appsDir, slug);
  if (!existsSync(join(base, 'manifest.json'))) throw new Error(`app desconhecido: ${slug}`);
  const baseVersion = JSON.parse(readFileSync(join(base, 'manifest.json'), 'utf8')).version;
  if (baseVersion === version) return [base];

  const overlay = join(appsDir, `${slug}@${version}`);
  if (!existsSync(join(overlay, 'manifest.json'))) {
    throw new Error(`nenhuma versão preparada ${slug}@${version} (a base é ${baseVersion})`);
  }
  return [base, overlay];
}

/**
 * Trata `/__publish/<slug>/<versão>`. `pack(slug, layers)` é o empacotador do
 * servidor; o pacote devolvido passa a ser o que o Catálogo serve.
 */
export function handlePublishRoute(path, { appsDir, pack, catalog, json, res, log }) {
  const match = path.match(/^\/__publish\/([^/]+)\/([^/]+)$/);
  if (!match) return false;
  const slug = decodeURIComponent(match[1]);
  const version = decodeURIComponent(match[2]);
  try {
    const packed = pack(slug, layersFor(appsDir, slug, version));
    if (packed.manifest.slug !== slug || packed.manifest.version !== version) {
      throw new Error(`o manifest empacotado diz ${packed.manifest.slug}@${packed.manifest.version}`);
    }
    catalog.set(slug, packed);
    log(`${slug}@${version} publicado`);
    json(res, 200, { published: { slug, version, checksum: packed.checksum, bytes: packed.bytes } });
  } catch (err) {
    json(res, 404, { error: err instanceof Error ? err.message : String(err) });
  }
  return true;
}
