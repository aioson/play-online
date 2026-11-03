'use client';

import { useState, useEffect, useTransition } from 'react';
import { Building2, Users, Loader2, Plus } from 'lucide-react';
import { Button } from '../ui/button.js';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card.js';
import type { AuthActionState } from '../../lib/auth-actions.js';

interface Workspace {
  id: string;
  name: string;
  slug: string;
}

interface WorkspaceSelectorProps {
  linkAction: (prev: AuthActionState, formData: FormData) => Promise<AuthActionState>;
}

/**
 * licenca-por-workspace (AC-lpw-09) — o que a tela mostra depois da tentativa
 * de vínculo.
 *
 * Sucesso não passa por aqui: a action redireciona, e o `await` nem retorna.
 * Tudo o que chega é recusa, e recusa fica na tela com a causa — nunca vira
 * navegação. Antes desta feature a action redirecionava sempre, então este
 * ramo era inalcançável e um vínculo que nunca aconteceu parecia ter dado
 * certo.
 */
export function linkFeedback(
  result: AuthActionState,
): { reason: string; message: string } | null {
  if (!result || result.ok) return null;
  return { reason: result.reason, message: result.errorMessage };
}

export function WorkspaceSelector({ linkAction }: WorkspaceSelectorProps) {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<{ reason: string; message: string } | null>(null);

  useEffect(() => {
    fetch('/api/workspaces')
      .then((r) => r.json())
      .then((data: Workspace[]) => {
        setWorkspaces(data);
        if (data.length === 1) setSelected(data[0]!.id);
      })
      .catch(() => setWorkspaces([]))
      .finally(() => setLoading(false));
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) {
      setError({ reason: 'invalid_input', message: 'Selecione um workspace' });
      return;
    }
    setError(null);
    const formData = new FormData();
    formData.set('projectId', selected);
    startTransition(async () => {
      setError(linkFeedback(await linkAction(null, formData)));
    });
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin text-muted" />
          <span className="ml-2 text-sm text-muted">Carregando workspaces...</span>
        </CardContent>
      </Card>
    );
  }

  return (
    <form onSubmit={handleSubmit}>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Building2 className="h-4 w-4" />
            Seus workspaces
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {workspaces.length === 0 ? (
            <div className="space-y-3 text-center">
              <p className="text-sm text-muted">Você ainda não tem workspaces no aioson.com.</p>
              <a
                href="https://aioson.com/dashboard/workspaces"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm text-primary-ink hover:underline"
              >
                <Plus className="h-3.5 w-3.5" />
                Criar workspace no aioson.com
              </a>
            </div>
          ) : (
            <>
              <div className="space-y-2">
                {workspaces.map((ws) => (
                  <label
                    key={ws.id}
                    className={`flex cursor-pointer items-center gap-3 rounded-md border p-3 transition-colors ${
                      selected === ws.id
                        ? 'border-primary-ink bg-primary/5'
                        : 'border-border hover:bg-card-hover'
                    }`}
                  >
                    <input
                      type="radio"
                      name="workspace"
                      value={ws.id}
                      checked={selected === ws.id}
                      onChange={() => setSelected(ws.id)}
                      className="sr-only"
                    />
                    <div className="flex h-10 w-10 items-center justify-center rounded-md bg-subtle text-sm font-bold text-secondary">
                      {ws.name.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <div className="text-sm font-medium">{ws.name}</div>
                      <div className="flex items-center gap-1 text-xs text-muted">
                        <Users className="h-3 w-3" />
                        {ws.slug}
                      </div>
                    </div>
                    {selected === ws.id && (
                      <span className="ml-auto text-xs font-medium text-primary-ink">Selecionado</span>
                    )}
                  </label>
                ))}
              </div>

              {error && (
                <div
                  role="alert"
                  data-reason={error.reason}
                  className="rounded-sm border border-danger/30 bg-danger/5 p-2 text-sm text-danger"
                >
                  {error.message}
                </div>
              )}

              <Button type="submit" disabled={isPending || !selected} className="w-full">
                {isPending ? (
                  <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> Vinculando...</>
                ) : (
                  'Vincular e continuar'
                )}
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </form>
  );
}
