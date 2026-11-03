import { notFound } from 'next/navigation';
import { Cpu } from 'lucide-react';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../../../components/ui/card.js';
import { AiUsageSection } from '../../../../components/features/AiUsageSection.js';
import {
  deleteLlmConnectionFormAction,
  isLlmAdminEnabled,
  listAiUsage,
  listLlmConnections,
  saveLlmConnectionFormAction,
} from '../../../../lib/llm-actions.js';

/**
 * play-online-service Phase 3 (CAP-04, AC-04, AC-11) — Conexões LLM.
 *
 * Esta página é do operador da plataforma, não do cliente. Ela só é servida
 * quando o deployment é o administrativo; num Play de cliente a rota responde
 * 404, porque uma tela que existisse e recusasse já contaria que existe.
 *
 * A chave do provedor entra por aqui uma vez e não volta: a listagem mostra
 * só os últimos quatro caracteres, o suficiente para o operador reconhecer
 * qual chave está no ar.
 */

export const dynamic = 'force-dynamic';

const INPUT =
  'w-full h-10 px-3 rounded-md border border-border bg-background text-sm text-foreground';

export default async function LlmConnectionsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (!(await isLlmAdminEnabled())) notFound();

  const [connections, usage, params] = await Promise.all([
    listLlmConnections(),
    listAiUsage(),
    searchParams,
  ]);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-center gap-3">
        <Cpu className="h-5 w-5 text-muted-foreground" aria-hidden />
        <div>
          <h1 className="text-lg font-semibold text-foreground">Conexões LLM</h1>
          <p className="text-sm text-muted-foreground">
            O provedor de IA que atende os apps instalados. A chave é sua e nunca chega a um
            cliente.
          </p>
        </div>
      </header>

      {params.error && (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {params.error}
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Conexões configuradas</CardTitle>
          <CardDescription>
            Uma conexão habilitada por vez. Habilitar outra desabilita a anterior.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {connections.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Nenhuma conexão configurada. Enquanto não houver uma, os apps continuam
              respondendo manualmente e a IA fica pausada.
            </p>
          )}

          {connections.map((connection) => (
            <form
              key={connection.id}
              action={saveLlmConnectionFormAction}
              className="flex flex-col gap-3 rounded-md border border-border p-4"
            >
              <input type="hidden" name="id" value={connection.id} />
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-sm">
                  Nome
                  <input className={INPUT} name="label" defaultValue={connection.label} required />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Provedor
                  <input
                    className={INPUT}
                    name="provider"
                    defaultValue={connection.provider}
                    required
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Modelo
                  <input className={INPUT} name="model" defaultValue={connection.model} required />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Base URL (opcional)
                  <input className={INPUT} name="baseUrl" defaultValue={connection.baseUrl ?? ''} />
                </label>
                <label className="flex flex-col gap-1 text-sm sm:col-span-2">
                  Chave da API — atual {connection.apiKeyMask}
                  <input
                    className={INPUT}
                    name="apiKey"
                    type="password"
                    placeholder="deixe em branco para manter a chave atual"
                    autoComplete="off"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="enabled" defaultChecked={connection.enabled} />
                Habilitada
              </label>
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
                >
                  Salvar
                </button>
                <button
                  type="submit"
                  formAction={deleteLlmConnectionFormAction}
                  className="h-9 rounded-md border border-border px-4 text-sm font-medium text-foreground"
                >
                  Remover
                </button>
              </div>
            </form>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Nova conexão</CardTitle>
          <CardDescription>
            A chave é cifrada em repouso com uma chave que vive no ambiente deste serviço, não
            no banco.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form action={saveLlmConnectionFormAction} className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-sm">
                Nome
                <input className={INPUT} name="label" placeholder="Conta do operador" required />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Provedor
                <input className={INPUT} name="provider" placeholder="openai" required />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Modelo
                <input className={INPUT} name="model" placeholder="gpt-4o-mini" required />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Base URL (opcional)
                <input className={INPUT} name="baseUrl" placeholder="https://…" />
              </label>
              <label className="flex flex-col gap-1 text-sm sm:col-span-2">
                Chave da API
                <input className={INPUT} name="apiKey" type="password" autoComplete="off" required />
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="enabled" defaultChecked />
              Habilitar ao salvar
            </label>
            <button
              type="submit"
              className="h-9 w-fit rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
            >
              Adicionar conexão
            </button>
          </form>
        </CardContent>
      </Card>

      {/* gateway-ia-central (CAP-gic-operator-usage): o consumo por cliente e
          app, na mesma tela das conexões — sem item novo de menu (AC-gic-19). */}
      <AiUsageSection
        rows={usage.ok ? usage.rows : null}
        unavailableReason={usage.ok ? null : usage.errorMessage}
      />
    </div>
  );
}
