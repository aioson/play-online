import { createHmac, timingSafeEqual } from 'node:crypto';

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

import { mutationCall } from '../../../lib/internal-api.js';

// project-deploy-channel (CAP-pdc-push-signal) — IF-002: the public door of the
// Projects channel. It is the third HTTP route of the panel, and the only one
// exposed to the internet without a session.
//
// What it does, and only this: verifies the signature over the raw body, then
// hands the signal to `deploy.recordDelivery` on the internal API. It never
// touches the database, so the accumulation (RULE-pdc-02) and the deduplication
// by `deliveryId` (AC-pdc-04) stay in the store, where the UNIQUE decides.
//
// A repository whose owner never enabled the channel is refused by the store
// with its own cause and no row is born anywhere (AC-pdc-02, RULE-pdc-11).

export const dynamic = 'force-dynamic';

/**
 * HMAC-SHA256 over the raw body, in the `sha256=<hex>` shape that
 * `apps/core/src/deploy-queue/webhook-auth.ts` already verifies for the
 * Repository channel. Same envelope, secret from the environment: this route
 * has no endpoint row to read one from.
 */
const SIGNATURE_HEADER = 'x-aioson-signature-256';

/** A push signal is a few hundred bytes; anything larger is not one. */
const MAX_BODY_BYTES = 32 * 1024;

// Mirrors `deliverySignalInput` in apps/core/src/api/routers/deploy.ts, so the
// route never forwards what the store would reject.
const deliverySignalSchema = z.object({
  deliveryId: z.string().min(1).max(128),
  repoUrl: z.string().min(1).max(512),
  branch: z.string().min(1).max(128),
  commitHash: z.string().min(1).max(40),
  commitMsg: z.string().max(255).nullish(),
  commitAuthor: z.string().min(1).max(190),
  requiresMigrate: z.boolean().optional(),
  artifactUrl: z.string().max(512).nullish(),
  artifactSha256: z.string().max(64).nullish(),
});

type RecordDeliveryResponse =
  | { ok: true; slug: string; deliveryId: string; deduplicated: boolean; pendingCount: number }
  | { ok: false; reason?: 'app_not_found' | 'channel_not_enabled'; errorMessage?: string };

export async function POST(request: NextRequest) {
  const secret = process.env.DELIVERY_WEBHOOK_SECRET ?? '';
  if (!secret) {
    // Without a secret nothing can be verified, and an unverified push must not
    // reach the store. Closed by default, like `/dev-login`.
    return NextResponse.json(
      { ok: false, error: 'delivery_channel_not_configured' },
      { status: 503 },
    );
  }

  const declaredLength = Number.parseInt(request.headers.get('content-length') ?? '', 10);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: 'payload_too_large' }, { status: 413 });
  }

  const body = await request.text();
  if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: 'payload_too_large' }, { status: 413 });
  }

  // The signature is checked over the bytes that arrived, before the payload is
  // parsed and before a single call leaves this handler.
  if (!hasValidSignature(body, request.headers.get(SIGNATURE_HEADER), secret)) {
    return NextResponse.json({ ok: false, error: 'invalid_signature' }, { status: 401 });
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(body);
  } catch {
    return NextResponse.json({ ok: false, error: 'invalid_json' }, { status: 400 });
  }

  const signal = deliverySignalSchema.safeParse(parsedBody);
  if (!signal.success) {
    return NextResponse.json(
      { ok: false, error: 'invalid_payload', issues: signal.error.issues.map((i) => i.path.join('.')) },
      { status: 400 },
    );
  }

  const result = await mutationCall<RecordDeliveryResponse>('deploy.recordDelivery', {
    ...signal.data,
    requiresMigrate: signal.data.requiresMigrate ?? false,
  });
  if (!result.ok) {
    // The signal is good and the panel could not deliver it: say so with a
    // retryable status instead of pretending the delivery was recorded.
    return NextResponse.json(
      { ok: false, error: 'internal_api_unavailable', errorMessage: result.errorMessage },
      { status: 502 },
    );
  }

  if (!result.data.ok) {
    return NextResponse.json(
      {
        ok: false,
        reason: result.data.reason ?? 'refused',
        errorMessage: result.data.errorMessage ?? 'delivery refused',
      },
      { status: result.data.reason === 'channel_not_enabled' ? 409 : 404 },
    );
  }

  // 202: the delivery is waiting for the owner to publish it, which is exactly
  // what the pendency means. `deduplicated` is the store's verdict, reported
  // here rather than decided here.
  return NextResponse.json(
    {
      ok: true,
      slug: result.data.slug,
      deliveryId: result.data.deliveryId,
      deduplicated: result.data.deduplicated,
      pendingCount: result.data.pendingCount,
    },
    { status: 202 },
  );
}

function hasValidSignature(body: string, signature: string | null, secret: string): boolean {
  if (!signature) return false;
  const expected = `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
  const expectedBuffer = Buffer.from(expected);
  const receivedBuffer = Buffer.from(signature.trim());
  if (expectedBuffer.length !== receivedBuffer.length) return false;
  return timingSafeEqual(expectedBuffer, receivedBuffer);
}
