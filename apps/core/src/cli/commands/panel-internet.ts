import { Args } from '@oclif/core';
import { PLAY_CONTRACT_SCHEMA } from '@aioson-play-online/shared';

import { HttpPlayCoreClient } from '../../play-api/core-client.js';
import { redact } from '../../play-api/errors.js';
import { BaseCommand } from '../base.js';

export default class PanelInternetCommand extends BaseCommand {
  static override description = 'Abre ou fecha o painel na internet';
  static override args = {
    action: Args.string({ options: ['open', 'close'], required: true }),
    host: Args.string({ description: 'Domínio HTTPS do painel' }),
  };
  static override flags = { ...BaseCommand.baseFlags };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(PanelInternetCommand);
    const host = args.host ?? null;
    if ((args.action === 'open') !== (host !== null) || (host?.length ?? 0) > 253) {
      this.error('Use panel-internet open <domínio> ou panel-internet close.', { exit: 2 });
    }
    const config = await this.loadCliConfig(flags);
    const core = new HttpPlayCoreClient({
      baseUrl: `http://127.0.0.1:${config.internalApiPort}`,
      sharedSecret: config.internalApiSecret,
    });
    const result = await core.call<{ host: string | null; open: boolean }>('panelInternet', { host }, 'mutation');
    if (!result.ok) {
      this.log(JSON.stringify({
        schema: PLAY_CONTRACT_SCHEMA,
        code: result.code,
        detail: redact(result.detail, [config.internalApiSecret]),
      }));
      this.exit(1);
    }
    this.log(JSON.stringify({ schema: PLAY_CONTRACT_SCHEMA, ...result.data }));
  }
}
