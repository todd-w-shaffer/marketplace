// What the run store and the brief store keep between polls.

/**
 * A read kept under `name` with the `key` it was read for: the kept value
 * while the key holds, else `run`'s answer, kept when it is not null. A call
 * whose key a read in flight already has awaits that read. A read that
 * rejects answers null, and null keeps nothing, so the next call reads again.
 */
export function cachedRead<T>(
  cache: Map<string, { key: string; value: T }>,
  inFlight: Map<string, Promise<T | null>>,
  name: string,
  key: string,
  run: () => Promise<T | null>,
): Promise<T | null> {
  const hit = cache.get(name)
  if (hit !== undefined && hit.key === key) return Promise.resolve(hit.value)
  const running = inFlight.get(key)
  if (running !== undefined) return running
  const read = run()
    .then(value => {
      if (value !== null) cache.set(name, { key, value })
      return value
    })
    .catch(() => null)
    .finally(() => inFlight.delete(key))
  inFlight.set(key, read)
  return read
}

/** Deletes each entry of `cache` whose name is not in `keep`, so a cache holds what the last poll read. */
export const prune = (cache: Map<string, unknown>, keep: ReadonlySet<string>): void => {
  for (const name of [...cache.keys()]) if (!keep.has(name)) cache.delete(name)
}
