// The one reader of files that only grow: a running run's log, and the token ledger.

/** What a growing file is read through. Both reject when the file cannot be read. */
export type FilePort = {
  size: (path: string) => Promise<number>
  /** At most `length` bytes from `offset`: fewer when the file ends first, none past its end. */
  bytes: (path: string, offset: number, length: number) => Promise<Uint8Array>
}

// How much one read takes: `$.fs.read` answers at most 4 MiB.
export const CHUNK_BYTES = 3 * 1024 * 1024

const NEWLINE = 10

/** A file as read so far: the bytes taken, the line the last chunk cut, and what the lines before it fold to. */
type Place<S> = { offset: number; cut: Uint8Array; state: S }

function joined(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length)
  out.set(a)
  out.set(b, a.length)
  return out
}

export type GrowingFile<S> = {
  /**
   * What the file's complete lines fold to, reading only the bytes it gained
   * since the last read under `key`. Null when a read fails or the file ends
   * before its size said; the next read goes on from the bytes that arrived. A
   * call while a read under `key` is in flight awaits that read.
   */
  read: (port: FilePort, path: string, key: string) => Promise<S | null>
  /** Forgets each file whose key is not in `keys`. */
  keep: (keys: ReadonlySet<string>) => void
}

/**
 * Reads growing files, folding their lines into a state that starts at
 * `empty`. `fold` gets one or more complete lines, joined by newlines with
 * none at the end. The line a chunk cuts waits as bytes, so neither a half
 * line nor a half character reaches `fold`. A file shorter than what was read
 * was replaced, and is read again from the start; one replaced by a file as
 * long or longer is not noticed.
 */
export function growingFile<S>(empty: S, fold: (state: S, lines: string) => S): GrowingFile<S> {
  const places = new Map<string, Place<S>>()
  const reads = new Map<string, Promise<S | null>>()

  async function advance(port: FilePort, path: string, key: string): Promise<S | null> {
    const size = await port.size(path)
    let place = places.get(key)
    if (place === undefined || size < place.offset) place = { offset: 0, cut: new Uint8Array(0), state: empty }
    places.set(key, place)
    while (place.offset < size) {
      const chunk = await port.bytes(path, place.offset, Math.min(CHUNK_BYTES, size - place.offset))
      if (chunk.length === 0) return null
      const bytes = joined(place.cut, chunk)
      const end = bytes.lastIndexOf(NEWLINE)
      place = {
        offset: place.offset + chunk.length,
        cut: bytes.slice(end + 1),
        state: end === -1 ? place.state : fold(place.state, new TextDecoder().decode(bytes.subarray(0, end))),
      }
      places.set(key, place)
    }
    return place.state
  }

  return {
    read(port, path, key) {
      const running = reads.get(key)
      if (running !== undefined) return running
      const read = advance(port, path, key)
        .catch(() => null)
        .finally(() => reads.delete(key))
      reads.set(key, read)
      return read
    },
    keep(keys) {
      for (const key of [...places.keys()]) if (!keys.has(key)) places.delete(key)
    },
  }
}
