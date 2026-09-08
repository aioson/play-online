import { describe, expect, it } from 'vitest';

import { resolveChannelConfig } from '../../lib/channel-config.js';

// AC-cloud-06 (CAP-cloud-channel-config) — `PLAY_CHANNELS` decide quais canais
// de publicação a instalação expõe (IF-cloud-07). O default liga os dois
// (AC-refound-01 intacto); `catalog` desliga o Repositório; qualquer valor que
// não inclua `catalog` é inválido e resolve fail-closed em catálogo-só, porque
// religar o canal de deploy Git por typo seria a direção perigosa
// (RULE-cloud-04). O instalador já valida a flag na entrada; este parser cobre
// o `.env` editado à mão e a imagem de release.

describe('resolveChannelConfig (AC-cloud-06)', () => {
  it('defaults to both channels when PLAY_CHANNELS is absent (AC-refound-01 intact)', () => {
    expect(resolveChannelConfig({})).toEqual({
      channels: ['catalog', 'repository'],
      repositoryEnabled: true,
    });
    expect(resolveChannelConfig({ PLAY_CHANNELS: undefined })).toEqual({
      channels: ['catalog', 'repository'],
      repositoryEnabled: true,
    });
  });

  it('treats an empty or blank value as absent', () => {
    for (const raw of ['', '   ']) {
      expect(resolveChannelConfig({ PLAY_CHANNELS: raw }).repositoryEnabled).toBe(true);
    }
  });

  it('keeps both channels with the explicit default value', () => {
    expect(resolveChannelConfig({ PLAY_CHANNELS: 'catalog,repository' })).toEqual({
      channels: ['catalog', 'repository'],
      repositoryEnabled: true,
    });
  });

  it('turns the Repository channel off with PLAY_CHANNELS=catalog', () => {
    expect(resolveChannelConfig({ PLAY_CHANNELS: 'catalog' })).toEqual({
      channels: ['catalog'],
      repositoryEnabled: false,
    });
  });

  it('tolerates surrounding whitespace in the list', () => {
    expect(resolveChannelConfig({ PLAY_CHANNELS: ' catalog , repository ' })).toEqual({
      channels: ['catalog', 'repository'],
      repositoryEnabled: true,
    });
    expect(resolveChannelConfig({ PLAY_CHANNELS: '  catalog  ' })).toEqual({
      channels: ['catalog'],
      repositoryEnabled: false,
    });
  });

  it('normalizes duplicates and order to the canonical list', () => {
    expect(resolveChannelConfig({ PLAY_CHANNELS: 'catalog,catalog' }).channels).toEqual([
      'catalog',
    ]);
    expect(resolveChannelConfig({ PLAY_CHANNELS: 'repository,catalog' }).channels).toEqual([
      'catalog',
      'repository',
    ]);
  });

  it('fails closed to catalog-only on a list without catalog', () => {
    // `repository` sozinho é inválido: o Catálogo é o canal obrigatório.
    expect(resolveChannelConfig({ PLAY_CHANNELS: 'repository' })).toEqual({
      channels: ['catalog'],
      repositoryEnabled: false,
    });
  });

  it('fails closed to catalog-only on unknown tokens', () => {
    for (const raw of ['nonsense', 'catalog,ftp', 'catalogg,repository', 'catalog;repository']) {
      expect(resolveChannelConfig({ PLAY_CHANNELS: raw })).toEqual({
        channels: ['catalog'],
        repositoryEnabled: false,
      });
    }
  });
});
