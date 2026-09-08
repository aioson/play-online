import { z } from 'zod';

// play-online-cloud Phase 2 (CAP-cloud-channel-config, AC-cloud-06) — quais
// canais de publicação esta instalação expõe. A fonte é `PLAY_CHANNELS` no
// `.env`, fora do alcance do painel (RULE-cloud-04): nenhuma ação do painel
// religa um canal, só quem opera o VPS. O instalador valida a flag na entrada
// (`--channels` aceita só `catalog` ou `catalog,repository`), então este
// parser existe para o `.env` editado à mão e para a imagem de release.

export type Channel = 'catalog' | 'repository';

export interface ChannelConfig {
  /** Canais ativos, sempre em ordem canônica (catálogo primeiro). */
  channels: readonly Channel[];
  repositoryEnabled: boolean;
}

/** Ordem canônica; também é o default quando `PLAY_CHANNELS` está ausente. */
const ALL_CHANNELS: readonly Channel[] = ['catalog', 'repository'];

// O Catálogo é o canal obrigatório: uma lista sem ele não descreve nenhuma
// instalação válida, então a validação exige a presença dele.
const channelListSchema = z
  .string()
  .transform((raw) =>
    raw
      .split(',')
      .map((token) => token.trim())
      .filter((token) => token.length > 0),
  )
  .pipe(z.array(z.enum(['catalog', 'repository'])).min(1))
  .refine((channels) => channels.includes('catalog'), {
    message: 'PLAY_CHANNELS must include the catalog channel',
  });

/**
 * Resolve a configuração de canais a partir do ambiente (IF-cloud-07).
 *
 * - Ausente ou vazio → default `catalog,repository` (AC-refound-01 intacto).
 * - `catalog` → desliga o canal Repositório.
 * - Valor inválido (token desconhecido ou lista sem `catalog`) → fail-closed
 *   em catálogo-só: religar o canal de deploy Git por causa de um typo seria
 *   a direção perigosa, e `catalog` é o piso que todo valor válido contém.
 */
export function resolveChannelConfig(
  env: Record<string, string | undefined> = process.env,
): ChannelConfig {
  const raw = env['PLAY_CHANNELS'];
  if (raw === undefined || raw.trim() === '') return toConfig(ALL_CHANNELS);

  const parsed = channelListSchema.safeParse(raw);
  if (!parsed.success) return toConfig(['catalog']);

  // Deduplica e normaliza para a ordem canônica.
  return toConfig(ALL_CHANNELS.filter((channel) => parsed.data.includes(channel)));
}

function toConfig(channels: readonly Channel[]): ChannelConfig {
  return { channels, repositoryEnabled: channels.includes('repository') };
}
