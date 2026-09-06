import { Args, Flags } from '@oclif/core';
import type { PrismaClient } from '@prisma/client';

import { authOriginDriftNote } from '../auth-origin-note.js';
import { BaseCommand } from '../base.js';

export default class DomainAdd extends BaseCommand {
  static override description =
    'Bind a public hostname to an installed app via Caddy reverse proxy.';

  static override examples = [
    'play-online domain-add demo demo.example.com --actor usr_owner',
    'play-online domain-add demo demo.example.com --actor usr_owner --http',
    'play-online domain-add demo demo.example.com --actor usr_owner --disable-hsts',
  ];

  static override args = {
    slug: Args.string({ description: 'installed app slug', required: true }),
    hostname: Args.string({ description: 'public hostname (FQDN)', required: true }),
  };

  static override flags = {
    ...BaseCommand.baseFlags,
    actor: Flags.string({ description: 'actor user id', required: true }),
    http: Flags.boolean({
      description: 'use HTTP scheme instead of HTTPS (no TLS)',
      default: false,
    }),
    'disable-hsts': Flags.boolean({
      description: 'opt out of the HSTS header for this hostname',
      default: false,
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(DomainAdd);
    const handle = await this.getServices(flags);
    if (!handle.services.caddy) {
      this.output(flags.json, { ok: false, reason: 'caddy_not_configured' }, [
        '✖ Caddy admin is not configured (CADDY_ADMIN_URL empty).',
        '  Set CADDY_ADMIN_URL in .env or run with --env-file pointing to the production config.',
      ]);
      this.exit(1);
    }

    const result = await handle.services.caddy.proxy.bind({
      slug: args.slug,
      hostname: args.hostname,
      port: await resolveAppPort(handle.services.prisma, args.slug),
      scheme: flags.http ? 'http' : 'https',
      disableHsts: flags['disable-hsts'],
      actorUserId: flags.actor,
    });

    if (!result.ok) {
      this.output(flags.json, result, [
        `✖ domain-add failed (${result.reason}): ${result.errorMessage}`,
      ]);
      this.exit(1);
    }

    // AC-ase-14 / QA-ASE-403: binding here reaches Caddy but not the Auth, so
    // login through the new hostname is refused until someone reconciles.
    const driftNote = await authOriginDriftNote(handle.services.prisma, args.slug);

    const humanOutput = [
      `✔ ${args.hostname} bound to ${args.slug}`,
      `  app_domain_id: ${result.appDomainId.toString()}`,
      `  caddy_route_id: ${result.caddyRouteId}`,
      `  cert_status: ${result.certStatus} (CertJobScheduler will reconcile)`,
    ];
    if (driftNote) humanOutput.push(driftNote);

    this.output(
      flags.json,
      {
        ok: true,
        appDomainId: result.appDomainId.toString(),
        caddyRouteId: result.caddyRouteId,
        certStatus: result.certStatus,
        authOriginDrift: driftNote !== null,
      },
      humanOutput,
    );
  }
}

async function resolveAppPort(prisma: PrismaClient, slug: string): Promise<number> {
  const app = await prisma.app.findUnique({
    where: { slug },
    include: { ports: true },
  });
  if (!app) {
    throw new Error(`app '${slug}' not found`);
  }
  const main = app.ports.find((p) => p.processName === 'default') ?? app.ports[0];
  if (!main) {
    throw new Error(`app '${slug}' has no allocated port — is it installed?`);
  }
  return main.port;
}
