import type { Deck, DeckMode } from '../types'
import { obj, recordRead } from './board'
import type { RunRecord } from './board'
import { cachedRead, prune } from './kept-reads'
import { afterSittings, sittingNumber } from './queue-model'
import { briefKey, sittingOf } from './run-name'

// What the board knows of `origin/main`: its briefs, its plans and the claims
// registry, from one listing's blobs and the facts and texts read for them.

/** A blob in `git ls-tree -r origin/main docs/briefs/ docs/plans/`: its path and id. */
export type TreeBlob = { path: string; sha: string }

/** The blobs an `ls-tree -r` listing names, in listing order. */
export function lsTreeBlobs(lsTree: string): TreeBlob[] {
  const out: TreeBlob[] = []
  for (const line of lsTree.split('\n')) {
    const m = /^\d+ blob ([0-9a-f]+)\t(.+)$/.exec(line)
    if (m) out.push({ path: m[2] ?? '', sha: m[1] ?? '' })
  }
  return out
}

// A brief at the top of docs/briefs/, or a directory brief's entry file. The
// README, `rules/` and `sittings.json` are not briefs.
const FILE_BRIEF = /^docs\/briefs\/(kickoff-[^/]+)\.md$/
const DIR_BRIEF = /^docs\/briefs\/([^/]+)\/README\.md$/

/** The briefs among a listing's blobs: top-level `kickoff-*.md` files and directory briefs' READMEs. */
export function briefFiles(blobs: readonly TreeBlob[]): TreeBlob[] {
  return blobs.filter(({ path }) => {
    const dir = DIR_BRIEF.exec(path)
    return FILE_BRIEF.test(path) || (dir !== null && dir[1] !== 'rules')
  })
}

/**
 * The blobs that hold each brief, by brief key, from an `ls-tree -r`
 * listing's blobs: a file brief's own blob, or every `.md` file directly in a
 * directory brief, the files scripts/autopilot.sh reads, its `README.md`
 * first and the rest in listing order, so the brief's header leads.
 */
export function cycleBlobMap(blobs: readonly TreeBlob[]): Map<string, string[]> {
  const out = new Map<string, string[]>()
  const add = (key: string, sha: string, isReadme: boolean) => {
    const shas = out.get(key)
    if (shas === undefined) out.set(key, [sha])
    else if (isReadme) shas.unshift(sha)
    else shas.push(sha)
  }
  for (const { path, sha } of blobs) {
    add(path, sha, false)
    const dir = /^(.+)\/[^/]+\.md$/.exec(path)?.[1]
    if (dir !== undefined) add(dir, sha, path.endsWith('/README.md'))
  }
  return out
}

/**
 * A brief's header and cycle count, from the record `--print` printed for its
 * text. The mode is `ready` for `autopilot`, `interactive` for
 * `interactive`, and `enrich` for `none`, a brief that carries no mode yet.
 */
export type BriefFacts = { header: BriefHeader; cycles: number }

/** A brief's header as the board draws it: `after` is its `After:` sittings joined by `, `. */
export type BriefHeader = { epic: string; after: string; mode: DeckMode; splitFrom: string[] }

/** The header of a brief whose facts could not be read: no epic, no wait, no mode yet. */
export const UNREAD_HEADER: BriefHeader = { epic: '', after: '', mode: 'enrich', splitFrom: [] }

const DECK_MODE: Readonly<Record<string, DeckMode>> = { autopilot: 'ready', interactive: 'interactive', none: 'enrich' }

/**
 * A brief's facts from the record `--print` printed for its text, or null
 * when the record holds no mode the board knows, as a brief that could not be
 * read prints `mode: null`.
 */
export function briefFacts(record: RunRecord): BriefFacts | null {
  const mode = record.mode === null || !Object.hasOwn(DECK_MODE, record.mode) ? undefined : DECK_MODE[record.mode]
  if (mode === undefined) return null
  return {
    header: { epic: record.epic ?? '', after: (record.after ?? []).join(', '), mode, splitFrom: record.splitFrom ?? [] },
    cycles: record.cycles ?? 0,
  }
}

/** A brief on `origin/main`: its path and its header, read once. */
export type HeadedBrief = { path: string; header: BriefHeader }

/**
 * The claims in a `sittings.json`, by claim id; none when it does not parse
 * or holds no claims.
 */
export function sittingsClaims(sittingsJson: string): Record<string, unknown> {
  let data: unknown = null
  try {
    data = JSON.parse(sittingsJson)
  } catch {
    data = null
  }
  return obj(obj(data)?.claims) ?? {}
}

/**
 * How many briefs were split from each sitting, by sitting: each brief on
 * `origin/main` whose `Split from:` line names it, and each claim in
 * `sittings.json` whose record's `split_from` list does. A child counts once
 * however many places name it. `claims` is `sittingsClaims`' answer.
 */
export function splitCounts(briefs: readonly HeadedBrief[], claims: Readonly<Record<string, unknown>>): Record<string, number> {
  const children = new Map<string, Set<string>>()
  const add = (parent: string, child: string) => children.set(parent, (children.get(parent) ?? new Set()).add(child))
  for (const b of briefs) for (const p of b.header.splitFrom) add(p, sittingOf(briefKey(b.path)).sitting)
  for (const [id, claim] of Object.entries(claims)) {
    const from = obj(obj(claim)?.record)?.split_from
    if (!Array.isArray(from)) continue
    for (const p of from) if (typeof p === 'string') for (const parent of afterSittings(p)) add(parent, afterSittings(id)[0] ?? id)
  }
  return Object.fromEntries([...children].map(([parent, kids]) => [parent, kids.size]))
}

/**
 * The blob of the claims registry, `docs/briefs/sittings.json`, among a
 * listing's blobs, or null when it lists none. Each archived claim's record
 * holds its `split_from` list and its `epic`.
 */
export const sittingsBlob = (blobs: readonly TreeBlob[]): string | null => blobs.find(b => b.path === 'docs/briefs/sittings.json')?.sha ?? null

/**
 * The unqueued briefs, lowest sitting first: every brief on `origin/main` that
 * no run holds and the queue does not list. A brief with an `Epic:` line runs
 * on the epic lane; one without runs on fix.
 */
export function onDeckOf(briefs: readonly HeadedBrief[], held: readonly string[]): Deck[] {
  const taken = new Set(held.map(briefKey))
  return briefs
    .filter(b => !taken.has(briefKey(b.path)))
    .map(b => {
      const { epic, after, mode } = b.header
      return { ...sittingOf(briefKey(b.path)), lane: epic === '' ? 'fix' : 'epic', after, mode }
    })
    .sort((a, b) => sittingNumber(a.sitting) - sittingNumber(b.sitting))
}

/**
 * The epic each archived claim in `sittings.json` shipped on, by sitting: its
 * record's `epic`, trimmed. A claim with no record or no epic is absent.
 * `claims` is `sittingsClaims`' answer.
 */
export function recordedEpics(claims: Readonly<Record<string, unknown>>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [id, claim] of Object.entries(claims)) {
    const epic = obj(obj(claim)?.record)?.epic
    if (typeof epic === 'string' && epic.trim() !== '') out[afterSittings(id)[0] ?? id] = epic.trim()
  }
  return out
}

/**
 * An archived claim in `sittings.json`: its sitting, its slug and its
 * record's `archived` string, which scripts/record-sitting.sh writes once the
 * archive is on `origin/main`. A run that stopped and was finished by hand has
 * one, though its progress file still ends on the stop.
 */
export type ArchivedClaim = { sitting: string; slug: string; archived: string }

/** Each claim whose record holds an `archived` string. `claims` is `sittingsClaims`' answer. */
export function archivedClaims(claims: Readonly<Record<string, unknown>>): ArchivedClaim[] {
  return Object.entries(claims).flatMap(([id, claim]) => {
    const archived = obj(obj(claim)?.record)?.archived
    const slug = obj(claim)?.slug
    return typeof archived === 'string' ? [{ sitting: afterSittings(id)[0] ?? id, slug: typeof slug === 'string' ? slug : '', archived }] : []
  })
}

/** The plan files among a listing's blobs: `docs/plans/dashboard.md` is the plan `dashboard`. */
export function planBlobs(blobs: readonly TreeBlob[]): { plan: string; sha: string }[] {
  return blobs.flatMap(({ path, sha }) => {
    const plan = /^docs\/plans\/(.+)\.md$/.exec(path)?.[1]
    return plan === undefined ? [] : [{ plan, sha }]
  })
}

/** Each epic's title in a plan, by its id, from its `### E2: design system` heading; the first heading of an id wins. */
export function planHeadings(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of text.matchAll(/^### (E\d+[a-z]?): (.+)$/gm)) {
    const id = m[1] ?? ''
    if (!Object.hasOwn(out, id)) out[id] = (m[2] ?? '').trim()
  }
  return out
}

/** What the board reads from the briefs, the plans and the claims registry on `origin/main`. */
export type BriefsRead = {
  onDeck: Deck[]
  /** Each brief's cycle count by its key; a brief whose blobs could not be read is absent. */
  cycles: Record<string, number>
  /** Each brief's `After:` sittings by its key. */
  afters: Record<string, string[]>
  splits: Record<string, number>
  /** Each brief's `Epic:` value by its key; a brief that names none is absent. */
  epics: Record<string, string>
  recordedEpics: Record<string, string>
  /** `archivedClaims`' answer. */
  archivedClaims: ArchivedClaim[]
  planTitles: Record<string, Record<string, string>>
}

/** The keys whose cycles the board counts: every brief's, and each running brief's. */
export const cycleKeys = (briefs: readonly TreeBlob[], running: readonly string[]): Set<string> =>
  new Set([...briefs.map(f => briefKey(f.path)), ...running.map(briefKey)])

/**
 * The blob ids `briefsRead` reads the text of: every plan, and the claims
 * registry, each once. A brief's facts come through `--print`, not its text.
 */
export function briefsBlobs(blobs: readonly TreeBlob[]): string[] {
  const registry = sittingsBlob(blobs)
  return [...new Set([...planBlobs(blobs).map(p => p.sha), ...(registry === null ? [] : [registry])])]
}

/**
 * What a listing's blobs give the board. `facts` answers a brief key's
 * header and cycle count, or undefined when they could not be read; `text`
 * answers a plan's or the registry's blob text, or null when it could not be
 * read; `running` and `queued` are the briefs the dispatcher holds. A brief
 * whose facts could not be read reads as `UNREAD_HEADER` and has no count, a
 * plan whose blob could not be read has no titles, and a registry that could
 * not be read holds no claims.
 */
export function briefsRead(
  blobs: readonly TreeBlob[],
  facts: (key: string) => BriefFacts | undefined,
  text: (sha: string) => string | null,
  running: readonly string[],
  queued: readonly string[],
): BriefsRead {
  const files = briefFiles(blobs)
  const briefs = files.map(f => ({ path: f.path, header: facts(briefKey(f.path))?.header ?? UNREAD_HEADER }))
  const cycles: Record<string, number> = {}
  for (const k of cycleKeys(files, running)) {
    const read = facts(k)
    if (read !== undefined) cycles[k] = read.cycles
  }
  const epics: Record<string, string> = {}
  for (const b of briefs) if (b.header.epic !== '') epics[briefKey(b.path)] = b.header.epic
  const planTitles: Record<string, Record<string, string>> = {}
  for (const p of planBlobs(blobs)) {
    const plan = text(p.sha)
    if (plan !== null) planTitles[p.plan] = planHeadings(plan)
  }
  const registry = sittingsBlob(blobs)
  const claims = sittingsClaims((registry === null ? null : text(registry)) ?? '')
  return {
    onDeck: onDeckOf(briefs, [...running, ...queued]),
    cycles,
    afters: Object.fromEntries(briefs.map(b => [briefKey(b.path), afterSittings(b.header.after)])),
    splits: splitCounts(briefs, claims),
    epics,
    recordedEpics: recordedEpics(claims),
    archivedClaims: archivedClaims(claims),
    planTitles,
  }
}

/**
 * What the brief store reads through: `git` and `--print` in the main
 * checkout. The engine adapter in register.tsx wraps `$.process`; tests use
 * one held in memory.
 */
export type BriefPort = {
  /** What `git ls-tree -r origin/main docs/briefs/ docs/plans/` prints, or undefined when it exits non-zero. */
  list(): Promise<string | undefined>
  /** A blob's text, or undefined when it cannot be read. */
  blob(sha: string): Promise<string | undefined>
  /**
   * What `run-status.mjs --print` prints for a brief made of `shas`' texts,
   * piped in with a newline between them and no progress file, or undefined
   * when it, or the read of any blob, fails.
   */
  print(shas: readonly string[]): Promise<string | undefined>
}

/** What one poll asks the brief store for. */
export type BriefsQuery = {
  /** `run-status.mjs`'s mtime in the main checkout, or null when it has none, and then nothing prints. */
  ownerMs: number | null
  /** The briefs status.json runs, by path. */
  running: readonly string[]
  /** The briefs status.json queues, by path. */
  queued: readonly string[]
}

/**
 * The brief store: what `origin/main` holds of briefs, plans and the claims
 * registry, read through a `BriefPort`. It owns which blobs are read, how
 * often, and what a failed read draws.
 */
export function briefStore(): { read(port: BriefPort, q: BriefsQuery): Promise<BriefsRead> } {
  // Plan and registry texts by blob id; a blob's text never changes. Pruned each poll to
  // the blobs the listing still names.
  let blobCache = new Map<string, string>()

  // Each running brief's cycle count and `Epic:` value by its key, kept after
  // the archive moves the brief off docs/briefs/, so the bar keeps its length
  // and the epics card its sitting to the end.
  const cyclesCache = new Map<string, { cycles?: number; epic?: string }>()

  // The last listing's cycles, epics, recorded epics, archived sittings and plan titles, which a
  // poll whose listing fails draws again.
  let lastRead: Pick<BriefsRead, 'cycles' | 'epics' | 'recordedEpics' | 'archivedClaims' | 'planTitles'> = {
    cycles: {},
    epics: {},
    recordedEpics: {},
    archivedClaims: [],
    planTitles: {},
  }

  // Each brief key's facts, under the blob shas and the owner's mtime they were printed for.
  const factsCache = new Map<string, { key: string; value: BriefFacts }>()
  // The fact reads in flight, by key, so an overlapping poll awaits them.
  const factsInFlight = new Map<string, Promise<BriefFacts | null>>()

  /** The text of `sha`, read once per blob; null when it could not be read, and the next poll asks again. */
  async function blobText(port: BriefPort, sha: string, next: Map<string, string>): Promise<string | null> {
    const text = blobCache.get(sha) ?? next.get(sha) ?? (await port.blob(sha))
    if (text === undefined) return null
    next.set(sha, text)
    return text
  }

  /**
   * A brief's facts from its blobs, its `README.md`'s first, once per blob
   * shas and owner mtime. A print that fails, or prints a record with no
   * mode, is not kept, and the next poll reads it again.
   */
  function printedFacts(port: BriefPort, key: string, shas: readonly string[], ownerMs: number | null): Promise<BriefFacts | null> {
    if (ownerMs === null) return Promise.resolve(null)
    return cachedRead(factsCache, factsInFlight, key, JSON.stringify([...shas, ownerMs]), async () => {
      const out = await port.print(shas)
      const printed = out === undefined ? null : recordRead(out)
      return printed?.kind === 'record' ? briefFacts(printed.record) : null
    })
  }

  return {
    async read(port, q) {
      const keys = q.running.map(briefKey)
      const ls = await port.list()
      if (ls === undefined) return { onDeck: [], afters: {}, splits: {}, ...lastRead }
      const blobs = lsTreeBlobs(ls)
      const next = new Map<string, string>()
      const texts = new Map(await Promise.all(briefsBlobs(blobs).map(async sha => [sha, await blobText(port, sha, next)] as const)))
      blobCache = next
      const listed = cycleBlobMap(blobs)
      const briefKeys = cycleKeys(briefFiles(blobs), q.running)
      const facts = new Map<string, BriefFacts>()
      for (const k of briefKeys) {
        const shas = listed.get(k) ?? []
        if (shas.length === 0) continue
        const read = await printedFacts(port, k, shas, q.ownerMs)
        if (read !== null) facts.set(k, read)
      }
      prune(factsCache, briefKeys)
      const read = briefsRead(blobs, k => facts.get(k), sha => texts.get(sha) ?? null, q.running, q.queued)
      for (const k of [...cyclesCache.keys()]) if (!keys.includes(k)) cyclesCache.delete(k)
      for (const k of keys) {
        const kept = { ...cyclesCache.get(k) }
        if (Object.hasOwn(read.cycles, k)) kept.cycles = read.cycles[k]
        // A listed brief whose facts could not be read keeps no count.
        else if (listed.has(k)) delete kept.cycles
        else if (kept.cycles !== undefined) read.cycles[k] = kept.cycles
        if (Object.hasOwn(read.epics, k)) kept.epic = read.epics[k]
        // A listed brief whose facts read with no `Epic:` line names no epic.
        else if (facts.has(k)) delete kept.epic
        else if (kept.epic !== undefined) read.epics[k] = kept.epic
        cyclesCache.set(k, kept)
      }
      const { cycles, epics, recordedEpics, archivedClaims, planTitles } = read
      lastRead = { cycles, epics, recordedEpics, archivedClaims, planTitles }
      return read
    },
  }
}
