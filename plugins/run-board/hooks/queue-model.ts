import type { BlockKind, Cause, SittingState } from '../types'
import { DEPLOY_LIVE, deployRunOf, MACHINE_NEXT, supersededBy } from './board'
import type { Ending, RawStatus, RecordEnd } from './board'
import { baseName, sittingOf } from './run-name'

// The queue model: what state each live sitting is in, what holds it and what
// it waits on, as GLOSSARY.md's "Sitting state" defines them. board.ts draws
// its answer. The two import each other, so nothing here may read board.ts
// while the file loads.

/** Whether a cause by itself holds its entry on the board: a `needs` or `paths` cause holds nothing, and an `after` cause holds through the waits `waitsOf` reads, its `waits_on` and the `After:` lines. */
export const holdsEntry = (c: Cause): boolean => c.kind !== 'needs' && c.kind !== 'after' && c.kind !== 'paths'

/**
 * The sittings a queued entry waits on, each once: those on its brief's
 * `After:` line, then for an `after` cause the sitting of the `--after` run
 * it names as `waits_on`, which the dispatcher sets with no `After:` line.
 */
export function waitsOf(after: readonly string[], cause: Cause | null | undefined): string[] {
  const dispatched = cause != null && cause.kind === 'after' && 'waitsOn' in cause ? [sittingOf(cause.waitsOn).sitting] : []
  return [...new Set([...after, ...dispatched])]
}

/** A sitting's number for ordering, or none for an issue brief. */
export const sittingNumber =(sitting: string): number => {
  const m = /^S(\d+)$/.exec(sitting)
  return m ? Number(m[1]) : Number.POSITIVE_INFINITY
}

/** The sittings an `After:` line names, such as `S390, S393`, in capitals. */
export const afterSittings = (after: string): string[] => [...after.matchAll(/\bs(\d+)\b/gi)].map(m => `S${m[1] ?? ''}`)

/**
 * `S518` for a dispatcher reason that holds an entry off a run touching the
 * same paths, or null for any other reason. `pathsPeer` reads it only for a
 * record with no `cause` key, which a dispatcher older than the field writes.
 */
export function heldPeer(reason: string): string | null {
  const m = /\bs(\d+)-[\w-]*.*?: both touch .+$/i.exec(reason)
  return m === null ? null : `S${m[1] ?? ''}`
}

/**
 * The sitting of the run that holds an entry off the same paths, or null when
 * no run does. It reads the entry's `cause`, and reads `reason` through
 * `heldPeer` only when the record has no `cause` key.
 */
export function pathsPeer(entry: { reason: string; cause?: Cause | null }): string | null {
  if (entry.cause === undefined) return heldPeer(entry.reason)
  return entry.cause?.kind === 'paths' && 'peer' in entry.cause ? sittingOf(entry.cause.peer).sitting : null
}

const blockKind = (k: string): BlockKind => (k === 'decision' || k === 'split' || k === 'deploy-red' ? k : 'run-broke')

/** A stuck sitting as BLOCKED draws it. `end` is absent for a stopped node with no ending, whose face reads `reason`. */
type Stuck = { slug: string; base: string; text: string; mtimeMs: number; end?: RecordEnd; reason?: string; whyFromReason?: boolean; launches: number; kind: BlockKind; nodeNext: string | null }

/** What the queue model reads: the poll's status, endings and briefs on main, and the deploy facts a red deploy is stuck by. */
type QueueInput = {
  raw: RawStatus
  endings: readonly Ending[]
  /** Every brief on `origin/main` by its key, with the sittings on its `After:` line. */
  afters: Readonly<Record<string, string[]>>
  /** Each red deploy's failed strip stage, by run. */
  deployStages?: Readonly<Record<string, string>>
  /** The newest deploy.yml run on main that went live, or empty. */
  liveDeploy?: string
}

/**
 * Each live sitting's state, root and waits, as GLOSSARY.md defines them:
 * every running, queued and on-main sitting, and every stuck one. Running
 * outranks held, held outranks stuck, stuck outranks waiting, and waiting
 * outranks unqueued. A sitting holds through a dispatcher cause that names a
 * root, else through a stuck or held sitting it waits on; a paths hold is a
 * wait on the run that holds it, never a hold.
 */
export const sittingsOf = (input: QueueInput): Record<string, SittingState> => queueModel(input).sittings

/**
 * A sitting is stuck when its last end is not live, nothing runs or queues
 * it, and either its brief is still on `origin/main`, or it is a red deploy
 * with no live run after it, whose run's latest attempt did not pass, and
 * whose run is not older than the newest deploy.yml run on main that went live.
 * A stopped node is stuck whatever main and the deploy say. A queued entry is
 * held by the cause the dispatcher names; a record without the `cause` key,
 * from a dispatcher older than the field, is held when an `After:` sitting is
 * stuck or held. A brief on main that nothing runs or queues is held the same way.
 */
export function queueModel(input: QueueInput): {
  sittings: Record<string, SittingState>
  stuck: ReadonlyMap<string, Stuck>
  queued: ReadonlyMap<string, RawStatus['queued'][number]>
  slugOf: ReadonlyMap<string, string>
  afterOf: (s: string) => string[]
} {
  const { raw, endings, afters, deployStages = {}, liveDeploy = '' } = input
  const running = new Set(raw.running.map(r => sittingOf(r.brief).sitting))
  const queued = new Map(raw.queued.map(q => [sittingOf(q.brief).sitting, q]))
  const onMain = new Map(Object.keys(afters).map(k => [sittingOf(k).sitting, k]))
  const slugOf = new Map<string, string>()
  for (const k of [...onMain.values(), ...raw.queued.map(q => q.brief)]) slugOf.set(sittingOf(k).sitting, sittingOf(k).slug)

  // The kind status.json gives a run, from its newest finished record.
  const statusKind = new Map<string, string | null>()
  for (const f of [...raw.finished].sort((a, b) => a.entry - b.entry)) statusKind.set(baseName(f.brief), f.kind)

  const ends = new Map<string, Stuck>()
  let newestLive = Number.NEGATIVE_INFINITY
  for (const e of endings) {
    const { end } = e.record
    if (end === null) continue
    if (end.live) {
      newestLive = Math.max(newestLive, e.mtimeMs)
      continue
    }
    const { sitting, slug } = sittingOf(e.base)
    const known = ends.get(sitting)
    if (known !== undefined && known.mtimeMs >= e.mtimeMs) continue
    // status.json's kind when it is not null, else the record's.
    const kind = blockKind(statusKind.get(e.base) ?? end.kind ?? '')
    ends.set(sitting, { slug, base: e.base, text: e.text, mtimeMs: e.mtimeMs, end, launches: e.record.launches, kind, nodeNext: null })
  }
  const stuck = new Map<string, Stuck>()
  for (const [s, i] of ends) {
    if (running.has(s) || queued.has(s) || i.end === undefined) continue
    const run = deployRunOf(i.end)
    const redDeploy = i.mtimeMs > newestLive && deployStages[run] !== DEPLOY_LIVE && !supersededBy(run, liveDeploy)
    if (i.kind === 'deploy-red' ? redDeploy : onMain.has(s)) stuck.set(s, i)
  }
  // A stopped node is stuck whatever main and the deploy say. Its kind is its
  // `stop`, never an older ending's.
  for (const q of raw.queued) {
    if (q.stop == null) continue
    const { sitting, slug } = sittingOf(q.brief)
    const e = ends.get(sitting)
    const node = { slug, reason: q.reason, kind: blockKind(q.stop), nodeNext: q.next ?? MACHINE_NEXT, whyFromReason: e === undefined || blockKind(q.stop) !== q.stop }
    stuck.set(sitting, e === undefined ? { ...node, base: baseName(q.brief), text: '', mtimeMs: 0, launches: 0 } : { ...e, ...node })
  }

  // A root is a stuck sitting, or `run N` for a red deploy no stuck sitting names.
  const rootOfCause = (c: Cause): string | null => {
    if ('run' in c) {
      for (const [s, i] of stuck) if (i.kind === 'deploy-red' && i.end !== undefined && deployRunOf(i.end) === String(c.run)) return s
      return `run ${c.run}`
    }
    return holdsEntry(c) && 'sitting' in c ? sittingOf(c.sitting).sitting : null
  }
  const afterOf = (s: string): string[] => waitsOf(afters[onMain.get(s) ?? ''] ?? [], queued.get(s)?.cause)
  const held = new Map<string, string | null>()
  const heldBy = (s: string, seen: Set<string>): string | null => {
    const known = held.get(s)
    if (known !== undefined) return known
    if (seen.has(s) || running.has(s)) return null
    seen.add(s)
    const q = queued.get(s)
    let root: string | null = null
    // An `after` cause, like a record with no cause key, is held when a sitting it waits on is stuck or held.
    if (q?.cause !== undefined && q.cause?.kind !== 'after') root = q.cause === null ? null : rootOfCause(q.cause)
    else
      for (const a of afterOf(s)) {
        // A sitting off main that nothing queues has shipped and holds nothing.
        if (a === s || running.has(a) || !(onMain.has(a) || queued.has(a) || stuck.has(a))) continue
        root = heldBy(a, seen) ?? (stuck.has(a) ? a : null)
        if (root !== null) break
      }
    held.set(s, root)
    return root
  }

  const candidates = [...new Set([...queued.keys(), ...onMain.keys(), ...stuck.keys()])].filter(s => !running.has(s))
  for (const s of candidates) heldBy(s, new Set())
  const sittings: Record<string, SittingState> = {}
  const waitsOfSitting = (s: string): string[] => {
    const q = queued.get(s)
    const peer = q === undefined ? null : pathsPeer(q)
    const waits = afterOf(s)
    return peer === null || waits.includes(peer) ? waits : [...waits, peer]
  }
  for (const s of running) sittings[s] = { state: 'running', root: null, waits: waitsOfSitting(s) }
  for (const s of candidates) {
    const root = held.get(s) ?? null
    const q = queued.get(s)
    const waits = waitsOfSitting(s)
    const state: SittingState['state'] = root !== null ? 'held' : stuck.has(s) ? 'stuck' : q !== undefined ? 'waiting' : 'unqueued'
    sittings[s] = { state, root: state === 'stuck' ? s : root, waits }
  }
  return { sittings, stuck, queued, slugOf, afterOf }
}
