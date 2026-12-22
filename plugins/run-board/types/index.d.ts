export type Run = {
  entry: number
  sitting: string
  slug: string
  lane: string
  startedMs: number
  cost: number
  stage: string
  /** Where the run is drawn from: its record; `newer`, a record of a version this board does not know, which draws no run; or `status`, status.json alone. */
  source: 'record' | 'newer' | 'status'
  /** The newest tool call in the run's log, or empty. */
  tool: string
  /** When that call was made, or null when its log line has no stamp. */
  toolSinceMs: number | null
  /** The chain's phases in order, each done, in flight or still to come. */
  phases: Phase[]
  /** When the live phase started, or null when none is live or its opening line has no stamp. */
  phaseSinceMs: number | null
  /** The live phase's median over RECENT in milliseconds, or null when no recent run timed it. */
  phaseMedianMs: number | null
  /** How far the live phase has come, 0 to 1, from the run's log, or null when no phase is live or the log was not read. */
  fill: number | null
  isAlive: boolean
  /** Whether the run waits on the account's usage limit. */
  isLimited: boolean
}

export type PhaseState = 'done' | 'live' | 'todo'

/** One step of the fixed autopilot chain: a cycle, simplify, the xhigh review, the ship or the archive. */
export type Phase = {
  /** `cycle 2`, `simplify`, `review xhigh`, `shipping`, `archiving`. */
  label: string
  /** The bar's label: `c2`, `simpl`, `xhigh`, `ship`, `arch`. */
  short: string
  state: PhaseState
}

/**
 * The root cause the dispatcher says holds a queued entry back: a red deploy
 * by its run, or a sitting that stopped, with that stop's kind. `sitting` is
 * `S625` for an `After:` sitting and the run name for an `--after` brief. A
 * `needs` cause is a Worker secret Todd sets, named by `missing`; it holds
 * nothing on the board. An `after` cause names the run of the `--after` brief
 * the entry waits on as `waits_on`; `waitsOf` adds that wait to the `After:`
 * lines, and whether either holds it is read through them.
 * A `paths` cause names the run that touches the same paths as `peer`; it
 * holds nothing on the board, and the queue tree draws the entry under it.
 */
export type Cause =
  | { kind: 'deploy-red'; run: number }
  | { kind: 'needs'; missing: string }
  | { kind: 'after'; waitsOn: string }
  | { kind: 'paths'; peer: string }
  | { kind: string; sitting: string }

export type Waiting = {
  entry: number
  sitting: string
  slug: string
  lane: string
  reason: string
  /** The dispatcher's cause: absent when the record has no such key, null when nothing holds the entry. */
  cause?: Cause | null
  /** The sittings on the brief's `After:` line on `origin/main`, shipped or not. */
  after: string[]
  /** Who moves the entry next, as the dispatcher writes it: `machine`, `waiting`, `soon`, `you`, or a value the board does not know. */
  next: string
  /** `autopilot` or `interactive`, as the dispatcher read the brief's header, or empty. */
  mode: string
  /** The kind a stopped node stopped with, or null on any other entry. */
  stop: string | null
  /** Whether the dispatcher starts the entry ahead of each one that is not `first`; false when the record has no such field. */
  first: boolean
}

export type Done = {
  entry: number
  sitting: string
  slug: string
  /** The lane the run held, or empty when the dispatcher wrote none. */
  lane: string
  isShipped: boolean
  /** The outcome, then its time as `2h38m`, cost, peak context and run, as one line. */
  detail: string
}

/** A sitting's last outcome, read from its progress file. */
export type Ended = {
  sitting: string
  slug: string
  /** The lane from the dispatcher's finished list, or empty when it no longer lists the run. */
  lane: string
  detail: string
  /** The run's minutes and cost from its outcome's totals, or null when the outcome has none. */
  minutes: number | null
  usd: number | null
  /** When the progress file was last written, or for a hand run when its archive landed on `origin/main`. */
  endedMs: number
  /** The run's time as savor, cycles and ship cells, or null when its progress file holds no times. */
  split: PhaseSplit | null
  /** The run's milliseconds in each phase, by phase label; empty when its progress file holds no times. */
  phaseMs: Record<string, number>
  plan: PlanCost
  /** The highest `cycle k` a `/commit` line in its progress file names, or 0 when none names one. */
  cycles: number
  /** True for a sitting archived with no launcher run, which RECENT draws as `hand`. */
  hand?: boolean
}

/** A run's time in RECENT_SPLIT_CELLS cells: savor, then the cycles with simplify and the xhigh review, then the ship. */
export type PhaseSplit = { savor: number; cycles: number; ship: number }

/**
 * What a sitting's planning commits cost in dollars: `none` when the ledger holds none for it, `unread` when
 * the ledger could not be read.
 */
export type PlanCost = number | 'none' | 'unread'

/** Who acts on a stuck run: `decision` you, `split` the plan, `deploy-red` the code, `run-broke` the run. */
export type BlockKind = 'decision' | 'split' | 'deploy-red' | 'run-broke'

export type Stage = 'savor' | 'cycles' | 'push' | 'staging' | 'prod'

/**
 * A live sitting's one state at a poll, as GLOSSARY.md names them. `root` is
 * the stuck sitting, or `run N` for a red deploy no stuck sitting names, that
 * a held sitting traces back to; a stuck sitting nothing holds is its own
 * root; any other state has none. `waits` is every sitting it launches after,
 * `pathsPeer` among them: the run that holds it off shared paths, or null.
 * `parent` is the one sitting it hangs under, or null at the top of a tree.
 */
export type SittingState = {
  state: 'running' | 'held' | 'stuck' | 'waiting' | 'unqueued'
  root: string | null
  waits: string[]
  pathsPeer: string | null
  parent: string | null
}

/** A stage on a block's pipeline strip: done, where the run broke, still to come, or skipped (no step 0). */
export type StripCell = { stage: Stage; state: 'done' | 'broke' | 'todo' | 'skip' }

/**
 * A brief a root cause holds. `parent` is the sitting it hangs under: the root, or another hold.
 * `after` is every sitting on its `After:` line.
 */
export type Held = {
  sitting: string
  slug: string
  parent: string
  after: string[]
  /** Its queued record's `next`, or `machine`. */
  next: string
  /** Whether nothing queues it and it is not stuck: a brief on `origin/main` that Todd has yet to queue. */
  isUnqueued: boolean
  /** An unqueued hold's mode, from its brief's header; absent on any other hold. */
  mode?: DeckMode
}

/** One root cause on the BLOCKED card. */
export type Block = {
  kind: BlockKind
  /** The stuck sitting, or `run N` for a red deploy no stuck sitting names. */
  sitting: string
  slug: string
  headline: string
  why: string
  /** Empty when no progress file names the root. */
  strip: StripCell[]
  /** The chain it holds as a tree in preorder, siblings by sitting. */
  holds: Held[]
  next: string
  endedMs: number
  /** When the root's run finished, from its progress file's finish line, else `endedMs`; null for a stopped node with no ending. */
  finishedMs: number | null
  plan: PlanCost
  /** How many times the sitting launched, from its `.launches` file, or null without one. */
  launches: number | null
  /** The stopped node's `next` when the root is one, else null. */
  nodeNext: string | null
}

/** One row of the queue drawn as a tree. */
export type TreeRow = {
  /** A rail for each level above whose branch goes on below this row, two cells per level. */
  rails: string
  /** `├─` or `└─` under the entry it needs, `├┄` or `└┄` under the run that holds it, empty at a root. */
  joint: string
  /**
   * `run`: a running root. `after`: an entry that needs its parent shipped.
   * `free`: a root that waits on neither.
   * `held`: an entry that waits for a run to leave paths both briefs touch.
   * It hangs under that run on a dashed joint, or is a root tagged with the
   * run when the board does not show that run running.
   * `block`: a stuck sitting that holds a chain. `hold`: a brief in that chain.
   * `unqueued`: a brief on `origin/main` that nothing runs or queues, under
   * its deepest `After:` sitting or a root.
   */
  kind: 'run' | 'after' | 'free' | 'held' | 'block' | 'hold' | 'unqueued'
  sitting: string
  slug: string
  lane: string
  /**
   * At an `after` or `hold` row, `after S396`: the waits the tree does not draw. At a free root, the
   * dispatcher's reason; at a held root, the held tag; at a held entry under its run, as at `after`; at a block, `blocked ↑`, then ` · holds N` when it holds something; at a running root, empty.
   * At an unqueued row, and a hold that nothing queues, the waits as at `after`, then `unqueuedNote`: `after S396 · not queued`.
   * A `next` the board does not know leads the note as written: `review · after S396`.
   */
  note: string
  /** Who moves the row next, as the dispatcher writes it: the entry's `next`, a block's node's, or `machine` for a run, a block with no node and a brief nothing queues. */
  next: string
  /** Whether the row is an entry the dispatcher starts ahead of the rest, which draws the `first` mark; false on a block's rows, which cannot start. */
  isFirst: boolean
  /** Whether the row is Todd's: its `next` is not `machine`, or nothing queues its brief. */
  isTodds: boolean
}

/** Each foldable card, by the hotkey its header answers. */
export type FoldCard = 'recent' | 'queued' | 'blocked' | 'timeline' | 'epics' | 'loop' | 'failing'

/** The folds set by hand: true folded, false unfolded. A card absent follows its default. */
export type Folds = Partial<Record<FoldCard, boolean>>

/** The architecture loop while its lock names a live process. */
export type Loop = {
  name: string
  stage: string
  startedMs: number
  cost: number
}

/** A stage of a build loop's round. */
export type BuildStageKind = 'check' | 'plan' | 'build' | 'review'

/** `ms` is a done stage's time, and `guessMs` what the stage should take: its median over earlier rounds, the last one's for a check, a live check's by its own pace, or null with nothing to go by. */
export type BuildStage = { kind: BuildStageKind; state: PhaseState; ms: number | null; guessMs: number | null }

/** What one review did: the findings it found with a frame, row or sentence behind them, and the open ones it fixed. */
export type ReviewCount = { found: number; fixed: number }

/** The findings of a slice: those still open, and those a review fixed. */
export type FindingCounts = { open: number; fixed: number }

/**
 * A finished round, from its `round:` line; `name` is its brief's slug in
 * words. `found` and `fixed` are its review's, 0 when it ran none, and null
 * when its review could not be read.
 */
export type BuildRound = { n: number; name: string; closed: number; left: number; ms: number; cost: number; found: number | null; fixed: number | null }

/** A slice of the page and how many checks it holds, or null when it has none of its own. */
export type BuildSlice = { name: string; count: number | null }

/** A live loop's step: `done` of `of` tests for a check, else null; `text` is the newest thing it did, since `sinceMs`. */
export type BuildNow = { label: string; done: number | null; of: number | null; failing: number; text: string; sinceMs: number | null }

/** A stop in plain words, from the loop's `explain:` line. */
export type BuildExplained = { tldr: string; next: string | null; notes: string[] }

/** The newest run of the build loop, live or ended, as its card draws it. */
export type BuildLoop = {
  /** The slice it builds, or empty before its first check. */
  slice: string
  /** `gone` when its process died with no `finished:` line. */
  state: 'running' | 'finished' | 'stopped' | 'gone'
  /** What the `finished:` line says, or empty without one. */
  reason: string
  /** The `explain:` line of an ended run: the stop in plain words, the step to take and what else to know; null without one. */
  explained: BuildExplained | null
  startedMs: number
  endedMs: number | null
  /** The first failing count the slice ever had, across launches, or null when none is known. */
  total: number | null
  /** The failing rows at the last finished round, or null when unknown. */
  left: number | null
  /** This launch's finished rounds of the slice, oldest first. */
  rounds: BuildRound[]
  /** The round in flight, or the one a stop cut short; `sitting` once its brief is named. */
  live: { n: number; name: string; sitting: string | null; startedMs: number; cost: number } | null
  /** The round's stages, done, live and to come. */
  stages: BuildStage[]
  stageSinceMs: number | null
  /** The loop's spend, its open build's running sitting's included: `buildBoard` adds that until the loop logs the build's end. */
  cost: number
  /** What it does this second; null while a sitting builds, whose card shows it, and once the loop ended. */
  now: BuildNow | null
  /** Every slice of the page in build order, or null when it could not be read or does not hold `slice`. */
  page: BuildSlice[] | null
  /** The slices this launch was given, or null when unknown. */
  launch: string[] | null
  /** The slice's findings, or null when they could not be read. */
  findings: FindingCounts | null
  /** What the review before this launch's first plan did, or null when none ran or it could not be read. */
  opening: ReviewCount | null
  /** The questions parked for Todd that block and wait on an answer, or null when they could not be read. */
  questions: string[] | null
  /** How many parked questions that wait on an answer block nothing, or null when they could not be read. */
  idle: number | null
  /** The parked questions that are answered, or none when they could not be read. The loop's scripts drop one from the parked file once it is settled. */
  answered: string[]
  /** When the live stage's log was last written, once that is QUIET_MS back, else null. */
  quietSinceMs: number | null
  /** Why the live check is hung, as its log says, else null. */
  hung: string | null
  lastLogged: { ms: number; text: string } | null
}

/** A brief on `origin/main` in `docs/briefs/` that no run holds and the queue does not list: an unqueued node in the queue tree. */
export type Deck = {
  sitting: string
  slug: string
  /** `epic` when the brief has an `Epic:` header line, else `fix`. */
  lane: string
  /** The `After:` line's value, such as `S340, S341`, or empty. */
  after: string
  /** `ready`: marked `**Mode: autopilot.**`. `interactive`: marked `**Mode: interactive.**`. `enrich`: neither yet. */
  mode: DeckMode
}

export type DeckMode = 'ready' | 'enrich' | 'interactive'

/**
 * What a timeline bar stands for: a past run that went live or stopped, the
 * run in flight, a queued entry, or an unqueued `ready` brief.
 */
export type BarTone = 'live' | 'stopped' | 'running' | 'queued' | 'deck'

/** One bar on a timeline lane, its times in milliseconds. */
export type TimelineBar = {
  sitting: string
  tone: BarTone
  startMs: number
  endMs: number
  /** Where a running bar turns from green to peach: now, or its slot's release. `endMs` for any other bar. */
  liveEndMs: number
  /** A running run past the median: its projection ends one cell past now. */
  isOverMedian: boolean
}

/** The timeline card: every slot's runs over a window from TIMELINE_BACK_MS before now to TIMELINE_AHEAD_MS after. */
export type Timeline = {
  startMs: number
  endMs: number
  nowMs: number
  /** Each even local hour in the window, labelled `2p`, `12a`. */
  hours: { ms: number; label: string }[]
  /** Slot 1 to the highest slot the board sees, at least one. */
  slots: { slot: number; bars: TimelineBar[] }[]
  /**
   * The oldest decision stop as a `stopped` bar from its finish to now, its `sitting` the lane's label,
   * `S684 ? 19m`; null when none waits.
   */
  you: TimelineBar | null
  /** The held work from now: `count` briefs, `ms` long at the median, or null without one. */
  held: { label: string; count: number; ms: number | null }
}

/** A sitting's cell on an epic's row: shipped, running, or still to come. */
export type EpicCell = 'shipped' | 'running' | 'todo'

/** Where an epic's next sitting stands: running, the root of a block, held by one, queued, or on deck. */
export type EpicState = { kind: 'running' | 'blocked' | 'held' | 'queued' | 'deck'; sitting: string }

/** One row of the epics card: an epic that a live brief's `Epic:` line names. */
export type EpicRow = {
  /** The `Epic:` value, such as `dashboard/E2`. */
  epic: string
  /** The plan epic's title, such as `design system`, or the `Epic:` value when the plan names none. */
  label: string
  /** A cell per sitting: the shipped ones, then the running ones, then the rest, each by sitting. */
  cells: EpicCell[]
  /** The epic's next sitting: a running one, else the lowest sitting still to come; null once every one has shipped. */
  next: EpicState | null
}

/**
 * A brief's planned cycles and projected build cost. `cycles` is null when its brief could not be read;
 * `usd` is null when the cycles are 0 or unknown, or RECENT gives no cost per cycle. `lit` is a running
 * brief's cycles done or under way, and absent for a brief that is not running.
 */
export type BriefCost = { cycles: number | null; usd: number | null; lit?: number }

/**
 * What `scripts/run-health.mjs` found wrong with the machine the builds run on. A part is null when it could not
 * be read, which is never the same as empty.
 */
export type Health = {
  /** Whether macOS delivers file events in time, and the pid of the service that delivers them, or null. */
  events: { ok: boolean; pid: number | null } | null
  /** The builds that wait for file events, by the path of their worktree. */
  waiting: { worktree: string; sinceMs: number }[] | null
  /** The running builds past this week's bar. */
  overruns: { worktree: string; minutes: number; barMinutes: number }[] | null
  /** The processes that outlived their test run: each one's pid, when its age was 0, and its command line. */
  leftovers: { pid: number; sinceMs: number; command: string }[] | null
}

/** A file, or a stage that went red before the tests ran, over one window: its red runs, their minutes and their branches. */
export type CheckRow = { kind: 'file' | 'stage'; name: string; reds: number; minutes: number; branches: string[] }

/** What failed over one window, in the report's order; `unattributed` is the minutes of the red runs that name neither. */
export type CheckWindow = { rows: CheckRow[]; unattributed: number }

/** A kind of check run, as the report names it. */
export type CheckKind = 'cycle_focus' | 'cycle_full' | 'push_contracts' | 'push_no_contracts'

/**
 * The slow test files, each list in the report's order. `now` is the seconds a run takes today, null when no
 * push that passed timed the file, and `was` its old seconds, or `new` for a file that was slow from its first push.
 */
export type SlowTests = {
  changes: { file: string; now: number; was: number | 'new' }[]
  /** `minutes` is the file's push time over the last 5 days. */
  costs: { file: string; now: number | null; minutes: number }[]
}

/**
 * What `scripts/check-report.mjs` says the check runs cost and what fails them. A part is null when it could not
 * be read, which is never the same as empty.
 */
export type CheckReport = {
  /** When the script ran, or null when it says none. */
  atMs: number | null
  /** What failed in the last 5 and the last 30 days. */
  offenders: { 5: CheckWindow; 30: CheckWindow } | null
  /** The files that failed and then passed a rerun in the last 5 days, the most runs first. */
  flaky: { file: string; runs: number }[] | null
  /** Each kind's median seconds over the last 1, 5 and 30 days. */
  times: Record<CheckKind, (number | 'no runs')[] | null>
  /** The test files that got slower, and those that cost the most push time. */
  slow: SlowTests | null
}

/**
 * The failing card's report: `newer` for a version the board does not know, `unknown` for one that could not be
 * read. `offset` is the machine's last known offset from UTC in minutes.
 */
export type Checks = { report: CheckReport | 'unknown' | 'newer'; offset: number }

export type Board = {
  /** A line the board draws alone in place of every card, or null: status.json is newer than the board, or names no sources. */
  notice: string | null
  /** The runs that are not running whose record has a version this board does not know, by sitting; each draws no row. */
  newer: string[]
  checkedAt: number
  /** `checkedAt` on a 12-hour clock in the machine's offset, `7:41 PM`. */
  clock: string
  /** The last health report, `unknown` when it could not be read, or null while the board does not ask. */
  health: Health | 'unknown' | null
  /** The last check report, or null for no card: none has been read yet, or the main checkout holds no script. */
  checks: Checks | null
  /** `days`, the spend of the last 14 local days, oldest first, today last, from token-ledger; null when it could not be read. */
  spend: { days: number[] } | null
  isDispatcherLive: boolean
  loop: Loop | null
  /** The build loop's newest run, which stays once it ends; null with none. */
  buildLoop: BuildLoop | null
  running: Run[]
  queued: Waiting[]
  finished: Done[]
  recent: Ended[]
  onDeck: Deck[]
  /** Root causes of stuck runs, most held first; empty when nothing is stuck. */
  blocked: Block[]
  /** The queue card's rows, in order, as `queueTree` draws them from the queue model. */
  tree: TreeRow[]
  /** How many briefs were split from each sitting, by sitting; a sitting split from none is absent. */
  splits: Record<string, number>
  timeline: Timeline
  /** One row per epic a live brief names, lowest sitting still to come first. */
  epics: EpicRow[]
  /** Each brief's cycles and projected cost, by sitting: every running, queued and on-main brief. */
  costs: Record<string, BriefCost>
}

declare module 'claude-code' {
  interface PluginState {
    'run-board': { board: Shaped<Board | null>; folds: Shaped<Folds> }
  }
}
