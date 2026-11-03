// gateway-ia-central Phase 3 (IF-gic-08, RULE-gic-21) — how the ownership
// proof reaches the core from the panel.
//
// Two optional fields on the two mutations that ask for an app credential
// (`installWizard.advance` and `apps.reconnectAiPlatform`): the proof envelope
// as JSON text, or the reason the panel could not get one. The owner's account
// token never has a field here — the panel spends it at aioson.com and only the
// proof comes down.

import { z } from 'zod';

import type { AiProofError, AiProofInput } from './status.js';

export const AI_PROOF_MAX_LENGTH = 4_096;

const AI_PROOF_ERRORS = [
  'installation_unavailable',
  'unauthenticated',
  'operator_unknown',
  'rate_limited',
  'unavailable',
] as const satisfies readonly AiProofError[];

export const aiProofFields = {
  aiProof: z.string().min(1).max(AI_PROOF_MAX_LENGTH).optional(),
  aiProofError: z.enum(AI_PROOF_ERRORS).optional(),
};

export function aiProofOf(input: { aiProof?: string | undefined; aiProofError?: AiProofError | undefined }): AiProofInput {
  return {
    ...(input.aiProof ? { aiProof: input.aiProof } : {}),
    ...(input.aiProofError ? { aiProofError: input.aiProofError } : {}),
  };
}
