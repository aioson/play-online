'use client';

import { useCallback, useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { envFieldsForForm } from './DatabaseStep.js';
import type { WizardStepId } from './WizardStepper.js';
import {
  advanceWizardAuthStep,
  advanceWizardStep,
  cancelWizardSession,
  prepareWizardSession,
  type EntitlementDeniedState,
  type WizardAuthBindingFailure,
  type WizardPrepareResult,
} from '../../../lib/wizard-actions.js';

// O estado da sessão do wizard do Catálogo, fora do arquivo das etapas: o
// fluxo passou do limite de tamanho quando ganhou o step de banco
// (banco-do-app), e o hook é a parte que não depende de nenhuma etapa.

export type PreparedBuild = NonNullable<WizardPrepareResult['data']>;

/**
 * Estado da sessão do wizard: prepara o build ao entrar no step de envs,
 * avança pelo state machine do core e leva ao stream quando o install começa.
 */
export function useWizardSession(sessionId: string, initialStep: WizardStepId, initialHostname: string | null) {
  const t = useTranslations('wizard');
  const router = useRouter();

  const [step, setStep] = useState<WizardStepId>(initialStep);
  const [hostname, setHostname] = useState(initialHostname ?? '');
  const [values, setValues] = useState<Record<string, string>>({});
  const [prepared, setPrepared] = useState<PreparedBuild | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [entitlementDenied, setEntitlementDenied] = useState<EntitlementDeniedState | null>(null);
  const [bindingFailure, setBindingFailure] = useState<WizardAuthBindingFailure | null>(null);
  const [isPending, startTransition] = useTransition();

  const prepare = useCallback(async () => {
    setPreparing(true);
    setError(null);
    setEntitlementDenied(null);
    const result = await prepareWizardSession(sessionId);
    setPreparing(false);
    if (!result.ok || !result.data) {
      // AC-cloud-02 (RULE-cloud-09): a recusa tipada tem tela própria com a
      // saída dela; só o resto cai na mensagem genérica.
      if (!result.ok && result.entitlement) setEntitlementDenied(result.entitlement);
      else setError(result.errorMessage ?? t('prepareFailed'));
      return;
    }
    const build = result.data;
    setPrepared(build);
    setValues((current) => {
      const next = { ...current };
      // AC-bda-01: com banco planejado, DATABASE_URL nunca entra no formulário.
      // bancos-gerenciados (AC-bgr-30): nem as variáveis do Redis do app.
      for (const field of envFieldsForForm(build.envFields, build.database?.plan, build.redis?.plan)) {
        if (!(field.key in next)) next[field.key] = field.defaultValue;
      }
      return next;
    });
  }, [sessionId, t]);

  // `!error && !entitlementDenied` segura o refetch: sem isso a falha do
  // prepare re-dispararia o download sozinha em loop — e um estado de direito
  // recusado só pode tentar de novo pela saída explícita da própria tela.
  // O step de banco também prepara: recarregado ali, o texto do step (motor e
  // motivo) vem de novo do build verificado.
  useEffect(() => {
    if ((step === 'envs' || step === 'database') && !prepared && !preparing && !error && !entitlementDenied) {
      void prepare();
    }
  }, [step, prepared, preparing, error, entitlementDenied, prepare]);

  const advance = (
    action: 'advance' | 'skip_auth' | 'start_install',
    data?: Record<string, unknown>,
  ) => {
    setError(null);
    startTransition(async () => {
      const result = await advanceWizardStep(sessionId, action, data);
      if (!result.ok || !result.step) {
        setError(result.errorMessage ?? t('advanceFailed'));
        return;
      }
      if (result.step === 'installing') {
        router.push(`/install/stream?sessionId=${sessionId}`);
        return;
      }
      setStep(result.step as WizardStepId);
    });
  };

  // AC-ase-10/AC-ase-11: o avanço do step de auth cria o vínculo server-side.
  // `values` só é autoritativo quando o prepare rodou neste mount — depois de
  // um reload os envs coletados vivem cifrados core-side e não são reenviados.
  const advanceAuth = () => {
    setError(null);
    setBindingFailure(null);
    startTransition(async () => {
      const result = await advanceWizardAuthStep(sessionId, prepared ? values : null);
      if (!result.ok) {
        if (result.reason) setBindingFailure(result.reason);
        else setError(result.errorMessage ?? t('advanceFailed'));
        return;
      }
      if (result.step === 'installing') {
        router.push(`/install/stream?sessionId=${sessionId}`);
        return;
      }
      if (result.step) setStep(result.step as WizardStepId);
    });
  };

  const cancel = () => {
    startTransition(async () => {
      await cancelWizardSession(sessionId);
      router.push('/install');
    });
  };

  return {
    step,
    hostname,
    setHostname,
    values,
    setValue: (key: string, value: string) => setValues((v) => ({ ...v, [key]: value })),
    prepared,
    preparing,
    error,
    entitlementDenied,
    retryPrepare: () => void prepare(),
    bindingFailure,
    advance,
    advanceAuth,
    nav: { isPending, onCancel: cancel },
  };
}
