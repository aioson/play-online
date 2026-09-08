// `play-hosting tenant-create` — "Criar meu Play" from the operator's terminal.
// play-online-cloud Phase 4 (CAP-cloud-hosting-provision, AC-cloud-09, AC-cloud-10).
//
// The command is a thin front for `TenantProvisioner.create`: the pipeline, the
// rollback and the idempotency per account all live there and are not
// re-decided here. What this file owns is the two things a terminal adds — the
// identity of the account when the caller is a human rather than the aioson.com
// dashboard, and an exit code an operator can put in a script.

import { Flags } from '@oclif/core';

import { BaseCommand, ACCOUNT_ID_MAX_LENGTH } from '../base.js';

/** `local@domain.tld`. Deliberately loose — the authority on the account is aioson.com. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default class TenantCreate extends BaseCommand {
  static override description =
    "Create a customer's Play: provisions the instance, registers it at aioson.com and publishes its routes on the edge";

  static override examples = [
    '<%= config.bin %> <%= command.id %> --account-email=cliente@exemplo.com',
    '<%= config.bin %> <%= command.id %> --account-email=cliente@exemplo.com --project-id=wsp_123',
    '<%= config.bin %> <%= command.id %> --account-email=cliente@exemplo.com --account-id=acc_42 --json',
  ];

  static override flags = {
    ...BaseCommand.baseFlags,
    'account-email': Flags.string({
      description: "e-mail of the customer's aioson.com account; the Play address is derived from it",
      required: true,
    }),
    'account-id': Flags.string({
      description:
        'aioson.com account id — the key "Criar meu Play" is idempotent on. Defaults to the e-mail, which is what identifies the account when the operator drives this by hand',
      required: false,
    }),
    'project-id': Flags.string({
      description: 'workspace the customer picked at aioson.com, linked to the new instance',
      required: false,
    }),
  };

  async run(): Promise<void> {
    const { flags } = await this.parse(TenantCreate);

    const accountEmail = flags['account-email'].trim().toLowerCase();
    if (!EMAIL_PATTERN.test(accountEmail)) {
      this.error(`--account-email: '${accountEmail}' is not an e-mail address`, { exit: 2 });
    }

    const accountId = (flags['account-id'] ?? accountEmail).trim();
    // `POST /tenants` enforces `z.string().trim().min(1)` on the same key, and
    // this composition root has to enforce it too: `account_id` is UNIQUE, so an
    // empty one is a key a first customer would silently reserve and every later
    // `--account-id=` would then resolve to — reading back somebody else's Play.
    if (accountId.length === 0) {
      this.error(
        '--account-id: cannot be empty; leave the flag out to use --account-email as the account key',
        { exit: 2 },
      );
    }
    if (accountId.length > ACCOUNT_ID_MAX_LENGTH) {
      this.error(
        `--account-id: the directory stores at most ${ACCOUNT_ID_MAX_LENGTH} characters and this one has ${accountId.length}; pass a shorter --account-id`,
        { exit: 2 },
      );
    }

    const { provisioner } = await this.getServices(flags);
    const result = await provisioner.create({
      accountId,
      accountEmail,
      ...(flags['project-id'] ? { projectId: flags['project-id'] } : {}),
    });

    if (!result.ok) {
      this.output(
        flags.json,
        {
          ok: false,
          reason: result.reason,
          message: result.message,
          slug: result.tenant?.slug ?? null,
          status: result.tenant?.status ?? null,
        },
        [
          `✖ could not create the Play (${result.reason})`,
          `  ${result.message}`,
          ...(result.tenant ? [`  the directory kept ${result.tenant.slug} as '${result.tenant.status}'`] : []),
        ],
      );
      this.exit(1);
    }

    const { tenant, url, created } = result;
    this.output(
      flags.json,
      {
        ok: true,
        created,
        slug: tenant.slug,
        url,
        status: tenant.status,
        accountId: tenant.accountId,
        accountEmail: tenant.accountEmail,
        aiosonPlayId: tenant.aiosonPlayId,
      },
      created
        ? [
            `✔ Play created: ${tenant.slug}`,
            `  address: ${url}`,
            `  status:  ${tenant.status}`,
            `  account: ${tenant.accountEmail}`,
            `  the customer signs in there with the same aioson.com login`,
          ]
        : [
            // RULE-cloud-12: one Play per account, so a second run is not a
            // failure — it is the address of the Play they already have.
            `• this account already has a Play: ${tenant.slug}`,
            `  address: ${url}`,
            `  status:  ${tenant.status}`,
            ...(tenant.lastError ? [`  last error: ${tenant.lastError}`] : []),
          ],
    );
  }
}
