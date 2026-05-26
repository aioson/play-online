import { Terminal, KeyRound, Server, Clock, GitBranch } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { prisma } from '../../../lib/db.js';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '../../../components/ui/card.js';

// Phase 3 (panel-ui-core, slice 35) — Settings.
// Architect Phase 3 round 2: Settings is **read-only in v1** (operator
// edits happen via CLI / install.sh / direct VPS). The page exists so the
// sidebar link goes somewhere meaningful and the owner has a single place
// to see installation identity + counts.
//
// Out-of-scope v1: edit Installation row, CAPTCHA / 2FA, password recovery
// UI, DB backup automation. Each surface has a CLI hint instead.

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const [installation, appCount, domainCount, auditCount, sshKey, t] = await Promise.all([
    prisma.installation.findFirst(),
    prisma.app.count(),
    prisma.appDomain.count({ where: { removedAt: null } }),
    prisma.installAuditLog.count(),
    prisma.sshKeyPair.findFirst(),
    getTranslations('settings'),
  ]);

  const installRoot = process.env.AIOSON_PLAY_ONLINE_ROOT ?? '/opt/aioson/play-online';
  const caddyAdminUrl = process.env.CADDY_ADMIN_URL ?? '';
  const caddyStateDir = process.env.CADDY_STATE_DIR ?? '';

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <p className="text-sm text-muted">{t('subtitle')}</p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Server className="h-4 w-4" aria-hidden="true" />
            {t('installation.title')}
          </CardTitle>
          <CardDescription>{t('installation.description')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {installation ? (
            <>
              <Row label={t('installation.aiosonPlayId')} value={installation.aiosonPlayId} mono />
              <Row label={t('installation.ownerEmail')} value={installation.ownerEmail} />
              <Row label={t('installation.ownerUserId')} value={installation.ownerUserId} mono />
              <Row label={t('installation.vpsHostname')} value={installation.vpsHostname} mono />
              <Row label={t('installation.version')} value={installation.version} mono />
              <Row
                label={t('installation.installedAt')}
                value={installation.installedAt.toISOString().slice(0, 19).replace('T', ' ')}
              />
            </>
          ) : (
            <p className="text-muted">{t('installation.empty')}</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="h-4 w-4" aria-hidden="true" />
            {t('counts.title')}
          </CardTitle>
          <CardDescription>{t('counts.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label={t('counts.appsInstalled')} value={appCount} />
            <Stat label={t('counts.activeDomains')} value={domainCount} />
            <Stat label={t('counts.auditEntries')} value={auditCount} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Terminal className="h-4 w-4" aria-hidden="true" />
            {t('runtime.title')}
          </CardTitle>
          <CardDescription>{t('runtime.description')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <Row label={t('runtime.installRoot')} value={installRoot} mono />
          <Row
            label={t('runtime.caddyAdmin')}
            value={caddyAdminUrl || t('runtime.caddyAdminMissing')}
            mono
          />
          <Row
            label={t('runtime.caddyStateDir')}
            value={caddyStateDir || t('runtime.caddyStateDirMissing')}
            mono
          />
          <Row label={t('runtime.auditRetention')} value={t('runtime.auditRetentionValue')} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <GitBranch className="h-4 w-4" aria-hidden="true" />
            SSH Deploy Key
          </CardTitle>
          <CardDescription>
            Adicione esta chave pública como Deploy Key no seu repositório GitHub para habilitar o deploy via git.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {sshKey ? (
            <>
              <div className="overflow-x-auto rounded-sm border border-border bg-subtle p-3 font-mono text-xs leading-relaxed break-all">
                {sshKey.publicKey}
              </div>
              <Row label="Fingerprint" value={sshKey.fingerprint} mono />
              <Row label="Criado em" value={sshKey.createdAt.toISOString().slice(0, 19).replace('T', ' ')} />
            </>
          ) : (
            <p className="text-muted">
              Nenhuma chave SSH gerada ainda. A chave será criada automaticamente no primeiro deploy via GitHub,
              ou via CLI: <code className="rounded-sm bg-subtle px-1.5 py-0.5 font-mono text-xs">play-online ssh-key show</code>
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            {t('sensitive.title')}
          </CardTitle>
          <CardDescription>{t('sensitive.description')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <CliHint
            label={t('sensitive.rotateSecret')}
            command="play-online rotate-secret --yes"
            note={t('sensitive.rotateSecretNote')}
          />
          <CliHint
            label={t('sensitive.certRefresh')}
            command="play-online cert-refresh"
            note={t('sensitive.certRefreshNote')}
          />
          <CliHint
            label={t('sensitive.resurrect')}
            command="play-online resurrect"
            note={t('sensitive.resurrectNote')}
          />
          <CliHint
            label={t('sensitive.uninstall')}
            command="sudo /opt/aioson/play-online-src/scripts/uninstall.sh --yes"
            note={t('sensitive.uninstallNote')}
          />
        </CardContent>
      </Card>
    </div>
  );
}

function Row({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-muted">{label}</span>
      <span className={mono ? 'truncate font-mono text-xs' : 'truncate'}>{value}</span>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded border border-border bg-muted/5 p-3">
      <div className="text-2xl font-semibold">{value.toLocaleString()}</div>
      <div className="mt-1 text-xs text-muted">{label}</div>
    </div>
  );
}

function CliHint({
  label,
  command,
  note,
}: {
  label: string;
  command: string;
  note: string;
}) {
  return (
    <div className="space-y-1 rounded border border-border bg-muted/5 p-3">
      <div className="text-sm font-medium">{label}</div>
      <code className="block overflow-x-auto rounded bg-muted/10 px-2 py-1 font-mono text-xs">
        {command}
      </code>
      <p className="text-xs text-muted">{note}</p>
    </div>
  );
}
