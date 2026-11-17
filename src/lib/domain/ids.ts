/** Small id helpers. Kept dependency-free so the reducer stays pure/testable. */

let counter = 0;

export function createId(prefix = "bc"): string {
  counter += 1;
  const stamp = Date.now().toString(36);
  return `${prefix}_${stamp}_${counter.toString(36)}`;
}

/**
 * Deterministic factory for tests and for reducers:
 * ids are injected, never generated inside pure logic.
 */
export function createIdFactory(prefix = "t"): () => string {
  let n = 0;
  return () => {
    n += 1;
    return `${prefix}_${n}`;
  };
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function isoTimestamp(ms: number): string {
  return new Date(ms).toISOString();
}
