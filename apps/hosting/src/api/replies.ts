import type { FastifyReply } from 'fastify';
import type { z } from 'zod';

/**
 * A recusa de corpo inválido, igual em toda rota do hosting: o caminho do
 * campo e a regra que ele quebrou, nunca o valor que veio — um valor ecoado
 * pode ser uma credencial ou um prompt.
 */
export function badRequest(reply: FastifyReply, error: z.ZodError): FastifyReply {
  return reply.code(400).send({
    error: 'invalid_request',
    message: error.issues
      .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`)
      .join('; '),
  });
}
