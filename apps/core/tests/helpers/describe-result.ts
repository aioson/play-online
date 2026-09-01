// Diagnostic serializer for `expect(value, message)`.
//
// Vitest evaluates that second argument eagerly — it is an ordinary call, not
// a lazy thunk — so it runs even when the assertion is about to pass. A plain
// `JSON.stringify` therefore throws `TypeError: Do not know how to serialize
// a BigInt` on the *success* path of every Prisma-backed result shape
// (`InstallSuccess.appId`, `BindResult.appDomainId`), turning a green
// assertion into a red test. QA-FINDING-06.
//
// This serializer renders bigints as `123n` and never throws: an
// unserializable payload degrades to a readable marker instead of replacing
// the real failure with a serialization error.
export function describeResult(value: unknown): string {
  try {
    const json = JSON.stringify(value, (_key, val: unknown) =>
      typeof val === 'bigint' ? `${val}n` : val,
    );
    return json ?? String(value);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return `<unserializable result: ${reason}>`;
  }
}
