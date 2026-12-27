import { expect, test } from 'claude-code/testing'
import {
  handoffQuestion,
  handoffStops,
  buildBoard,
  parseStatus,
  KIND_TAG,
  deployStageOf,
  deployStateOf,
  DEPLOY_LIVE,
  foldSummary,
  isFolded,
  historyTag,
} from '../hooks/board'
import { sittingsOf } from '../hooks/queue-model'
import { recentOf } from '../hooks/recent'
import type { Deck, SittingState } from '../types'
import type { RawStatus } from '../hooks/board'
import { NOW, endOf, ending, drawn, BRIEFS, mountBoard, has, firstAt, s684Board } from './board-fixtures'

// S625's real stop: its progress file as the launcher wrote it, and the status
// file of the dispatcher that ran it, which writes no `kind` and no `cause`.
const S625_PROGRESS = [
  'skill: sittings:savor launch /Users/toddwshaffer/Desktop/apps/shootsfilm/.claude/worktrees/s625-galler',
  'skill: commit-skill:commit Stop 6 handoff for S625 (autopilot session 0). Commit both changed paths: docs/b',
  "commit: docs(handoff): hand off S625 at step 0's failed premise on the empty panel",
  'turn ended: success, 23 turns, $9.56 so far: Four reviewers running: systems, integration, testing strategy, and history.',
  "woke for a background task: success, 17 turns, $9.56 so far: **Subject:** docs(handoff): hand off S625 at step 0's failed premise on the empty panel",
  'pushes:',
  'kind: decision',
  'finished: stopped: the brief is still in docs/briefs. Read the handoff. ($9.56, 12 min, peak 159k context)',
].join('\n')
const S625_HANDOFF = [
  '# S625 handoff: stop 6, step 0 finds that an added empty panel does not survive the sort',
  '',
  '**Stop:** 6. The step 0 savor at launch (`/savor launch`) classified one finding as `premise fails`.',
  '',
  '**Question: how long does an empty panel the photographer added last, and what may the sort do to it?**',
].join('\n')
const S625_AFTERS = {
  [`${BRIEFS}s625-gallery-arrange-doors.md`]: ['S624'],
  [`${BRIEFS}s626-gallery-arrange-page.md`]: ['S625'],
  [`${BRIEFS}s627-gallery-arrange-options.md`]: ['S626'],
}
const S625_STATUS = {
  dispatcher: 927,
  running: [],
  queued: [],
  finished: [
    { entry: 281, brief: `${BRIEFS}s624-gallery-sort.md`, lane: '', status: 0, outcome: 'autopilot: kickoff-sitting-s624-gallery-sort shipped; production is live (run 44101392229). ($70.28, 114 min)', kind: null },
    { entry: 282, brief: `${BRIEFS}s625-gallery-arrange-doors.md`, lane: '', status: 1, outcome: 'autopilot: kickoff-sitting-s625-gallery-arrange-doors stopped: the brief is still in docs/briefs. Read the handoff. ($9.56, 12 min, peak 159k context)', kind: null },
    { entry: 283, brief: `${BRIEFS}s626-gallery-arrange-page.md`, lane: '', status: 1, outcome: 'autopilot: kickoff-sitting-s626-gallery-arrange-page refused: S625 stopped before it shipped.', kind: null },
  ],
}
const S625_END = endOf('stopped: the brief is still in docs/briefs. Read the handoff. ($9.56, 12 min, peak 159k context)', 'decision')
const S625_ENDINGS = [
  ending('kickoff-sitting-s624-gallery-sort', 10, endOf('shipped; production is live (run 44101392229). ($70.28, 114 min)')),
  ending('kickoff-sitting-s625-gallery-arrange-doors', 20, S625_END, {}, S625_PROGRESS),
  ending('kickoff-sitting-s626-gallery-arrange-page', 21, endOf('refused: S625 stopped before it shipped (stopped: the brief is still in docs/briefs. Read the handoff.).', 'run-broke')),
]
/** A red deploy's end, naming deploy run `run`. */
const redEnd = (text: string, run: number) => endOf(text, 'deploy-red', { deploy_run: run })
const heldDeck = (sitting: string, slug: string): Deck => ({ sitting, slug, lane: 'epic', after: '', mode: 'ready' })

test('each live sitting has one state, the root it traces back to, and its waits', async () => {
  const q = (entry: number, slug: string, more: object = {}) => ({ entry, brief: `${BRIEFS}${slug}.md`, lane: '', reason: '', ...more })
  const raw: RawStatus = {
    dispatcher: 1,
    running: [{ entry: 1, brief: `${BRIEFS}s700-run.md`, lane: '', pid: 1, started: '', cost: 0 }],
    queued: [
      q(2, 's701-free', { cause: null }),
      q(3, 's702-paths', { cause: { kind: 'paths', peer: 'kickoff-sitting-s700-run' } }),
      q(4, 's703-decision', { cause: { kind: 'decision', sitting: 'S625' } }),
      q(5, 's704-deploy', { cause: { kind: 'deploy-red', run: 77 } }),
      q(6, 's705-stopped', { cause: null, stop: 'decision' }),
      q(7, 's706-after', { cause: { kind: 'after', waitsOn: 'kickoff-sitting-s707-other' } }),
      // A dispatcher older than the cause field: held through its After: line.
      q(8, 's708-old'),
    ],
    finished: [],
  }
  const afters = { ...S625_AFTERS, [`${BRIEFS}s708-old.md`]: ['S625'], [`${BRIEFS}s709-unqueued.md`]: [], 'docs/briefs/kickoff-528-issue.md': ['S625'] }
  const line = ([s, { state, root, waits }]: [string, SittingState]) => `${s} ${state} ${root ?? '-'} [${waits.join(',')}]`
  expect(Object.entries(sittingsOf({ raw, endings: S625_ENDINGS, afters })).map(line).sort()).toEqual([
    // An issue brief goes by its number, as the deck names it.
    '#528 held S625 [S625]',
    'S625 stuck S625 [S624]',
    // S626's run broke too, but S625 holds it: held outranks stuck.
    'S626 held S625 [S625]',
    'S627 held S625 [S626]',
    'S700 running - []',
    'S701 waiting - []',
    // A paths hold is a wait on the run that holds it, never a hold.
    'S702 waiting - [S700]',
    'S703 held S625 []',
    // A red deploy no stuck sitting names is its own root.
    'S704 held run 77 []',
    'S705 stuck S705 []',
    'S706 waiting - [S707]',
    'S708 held S625 [S625]',
    'S709 unqueued - []',
  ])
})

test("S625's decision stop is one block that holds S626 and S627, which draw only under it", async () => {
  const b = buildBoard(S625_STATUS, new Set([927]), NOW, {
    endings: S625_ENDINGS,
    afters: S625_AFTERS,
    handoffs: { 'kickoff-sitting-s625-gallery-arrange-doors': S625_HANDOFF },
    onDeck: [heldDeck('S625', 'gallery-arrange-doors'), heldDeck('S626', 'gallery-arrange-page'), heldDeck('S627', 'gallery-arrange-options'), heldDeck('S640', 'other')],
  })
  expect(b.blocked.length).toBe(1)
  const k = b.blocked[0]
  if (k === undefined) throw new Error('no block')
  // The kind comes from the record's end: status.json has none.
  expect(`${KIND_TAG[k.kind]} ${k.headline}`).toBe(
    '? you S625 asks: how long does an empty panel the photographer added last, and what may the sort do to it?',
  )
  expect(k.why).toBe('savor found a failed premise · nothing pushed · 12m · $9.56')
  expect(k.strip.map(c => `${c.stage}:${c.state}`)).toEqual(['savor:broke', 'cycles:todo', 'push:todo', 'staging:todo', 'prod:todo'])
  // The refused S626 is a hold, never a root of its own.
  expect(k.holds).toEqual([
    { sitting: 'S626', slug: 'gallery-arrange-page', parent: 'S625', after: ['S625'], next: 'machine', isUnqueued: false },
    { sitting: 'S627', slug: 'gallery-arrange-options', parent: 'S626', after: ['S626'], next: 'machine', isUnqueued: true, mode: 'ready' },
  ])
  expect(k.next).toBe('answer in the handoff, then relaunch S625')
  expect(b.onDeck.map(d => d.sitting)).toEqual(['S640'])
  // The refused S626 is stuck with no node, so it stays the machine's. S627 is a held brief that nothing
  // queues, Todd's to queue. Each draws once, under the block.
  expect(drawn(b.tree)).toEqual(['S640 not queued', 'S625 blocked ↑ · holds 2', '└─S626', '  └─S627 not queued'])
  expect(foldSummary('blocked', b)).toBe('1 cause · holds 2 · ? you S625')
  expect(b.recent).toEqual([])
})

test('a relaunched sitting is no longer stuck, and its chain waits in the queue', async () => {
  const raw = {
    ...S625_STATUS,
    queued: [
      { entry: 289, brief: `${BRIEFS}s625-gallery-arrange-doors.md`, lane: '', reason: 'a free slot' },
      { entry: 290, brief: `${BRIEFS}s626-gallery-arrange-page.md`, lane: '', reason: 'S625' },
    ],
  }
  const b = buildBoard(raw, new Set(), NOW, { endings: S625_ENDINGS, afters: S625_AFTERS })
  expect(b.blocked).toEqual([])
})

test("the dispatcher's cause holds a queued entry, and a null cause holds none", async () => {
  const raw = parseStatus(
    JSON.stringify({
      dispatcher: 1,
      running: [],
      queued: [
        { entry: 1, brief: `${BRIEFS}s626-gallery-arrange-page.md`, lane: '', reason: 'S625', cause: { kind: 'decision', sitting: 'S625' } },
        { entry: 2, brief: `${BRIEFS}s640-other.md`, lane: '', reason: 'a free slot', cause: null },
        { entry: 3, brief: `${BRIEFS}s641-migrate.md`, lane: '', reason: 'a deploy newer than run 77', cause: { kind: 'deploy-red', run: 77 } },
      ],
      finished: [],
    }),
  )
  if (raw === null) throw new Error('no status')
  const endings = [
    ending('kickoff-sitting-s625-gallery-arrange-doors', 20, S625_END, {}, S625_PROGRESS),
    ending(
      'kickoff-sitting-s623-gallery-pins',
      30,
      redEnd('shipped; deploy failed (run 77). ($80.79, 140 min)', 77),
      {},
      'bash: npm run push:checked\nkind: deploy-red\nfinished: shipped; deploy failed (run 77). ($80.79, 140 min)',
    ),
  ]
  const b = buildBoard(raw, new Set(), NOW, { endings, afters: S625_AFTERS, deployStages: { '77': 'staging' } })
  expect(b.blocked.map(k => `${k.kind} ${k.sitting} holds ${k.holds.map(h => `${h.sitting}<${h.parent}`).join(',')}`)).toEqual([
    'decision S625 holds S626<S625,S627<S626',
    'deploy-red S623 holds S641<S623',
  ])
  const red = b.blocked[1]
  expect(red?.headline).toBe('Deploy red: S623 never went live')
  expect(red?.strip.map(c => `${c.stage}:${c.state}`)).toEqual(['savor:skip', 'cycles:done', 'push:done', 'staging:broke', 'prod:todo'])
  expect(red?.next).toBe('re-run it if it is a flake, else fix main; the next green deploy clears it and releases the one it holds')
})

test('a red deploy stops being stuck once a later run goes live', async () => {
  const endings = [
    ending('kickoff-sitting-s623-gallery-pins', 30, redEnd('shipped; deploy failed (run 77). ($8.00, 14 min)', 77)),
    ending('kickoff-sitting-s624-gallery-sort', 40, endOf('shipped; production is live (run 78). ($8.00, 14 min)')),
  ]
  const b = buildBoard({ dispatcher: null, running: [], queued: [], finished: [] }, new Set(), NOW, { endings })
  expect(b.blocked).toEqual([])
})

test('a red deploy stops being stuck once a re-run of its own run passes', async () => {
  const endings = [ending('kickoff-sitting-s658-dispatch-holds-on-held-gate', 30, redEnd('shipped; deploy failed (run 77). ($8.00, 14 min)', 77))]
  const raw = { dispatcher: null, running: [], queued: [], finished: [] }
  expect(buildBoard(raw, new Set(), NOW, { endings, deployStages: { '77': 'staging' } }).blocked.map(b => b.sitting)).toEqual(['S658'])
  expect(buildBoard(raw, new Set(), NOW, { endings, deployStages: { '77': DEPLOY_LIVE } }).blocked).toEqual([])
  expect(deployStateOf('success', [])).toBe(DEPLOY_LIVE)
  expect(deployStateOf('failure', ['Deploy to Staging & E2E'])).toBe('staging')
})

// S689's run 44933073127 failed in production, and run 44934802905, shipped by
// hand from an interactive session, went live on main with no autopilot end after it.
test('a red deploy stops being stuck once a newer deploy run on main goes live', async () => {
  const endings = [ending('kickoff-sitting-s689-nav-residues', 30, redEnd('shipped; deploy failed (run 44933073127). ($8.00, 14 min)', 44933073127))]
  const raw = { dispatcher: null, running: [], queued: [], finished: [] }
  const deployStages = { '44933073127': 'prod' }
  const blocked = (liveDeploy: string) => buildBoard(raw, new Set(), NOW, { endings, deployStages, liveDeploy }).blocked.map(b => b.sitting)
  expect(blocked('')).toEqual(['S689'])
  expect(blocked('44933073127')).toEqual(['S689'])
  expect(blocked('44930000000')).toEqual(['S689'])
  expect(blocked('44934802905')).toEqual([])
})

test('recent folds itself while BLOCKED shows, unless set by hand', async () => {
  expect(isFolded('recent', {}, true)).toBe(true)
  expect(isFolded('queued', {}, true)).toBe(false)
  expect(isFolded('recent', { recent: false }, true)).toBe(false)
  expect(isFolded('recent', {}, false)).toBe(false)
  expect(isFolded('blocked', { blocked: true }, true)).toBe(true)
  expect(deployStageOf(['Deploy to Staging & E2E'])).toBe('staging')
  expect(deployStageOf(['Deploy to Cloudflare Workers'])).toBe('prod')
})

test("the pane draws S625's block above a folded recent, and a header press keeps the fold", async ($, on) => {
  const endings = [...S625_ENDINGS, ending('kickoff-sitting-s629-board-blocked-hold', 5, endOf('shipped; production is live (run 9). ($27.48, 72 min)'))]
  const b = buildBoard(S625_STATUS, new Set([927]), NOW, {
    endings,
    afters: S625_AFTERS,
    handoffs: { 'kickoff-sitting-s625-gallery-arrange-doors': S625_HANDOFF },
    recent: recentOf(endings, []),
  })
  const { ui, sets } = await mountBoard($, on, b)
  expect((await ui.find({ type: 'Text', text: /^ \? you $/ })) === undefined).toBe(false)
  // The blocked card names the chain once, and the queue card draws it.
  expect(await has(ui, 'holds 2 ‖ S626 → S627, drawn in the queue ↓')).toBe(true)
  expect(await has(ui, '└─‖ S626 gallery-arrange-page')).toBe(true)
  expect(await has(ui, '  └─◇ S627 gallery-arrange-options')).toBe(true)
  expect(await has(ui, '⏸')).toBe(false)
  // Recent folds itself while BLOCKED shows, and keeps its one line.
  expect((await ui.find({ type: 'Text', text: /2 live · last S624/ })) === undefined).toBe(false)
  expect((await ui.findAll({ type: 'Button' })).length).toBe(4)
  await ui.press({ key: 'fold-recent' })
  expect(sets).toEqual([{ recent: false }, { recent: false }])
  await ui.unmount()
})

test('a handoff question reads both the bare and the addressed label', () => {
  expect(handoffQuestion('**Question: how long does an empty panel last?**')).toBe('how long does an empty panel last?')
  expect(
    handoffQuestion("**Question for Todd:** How should the home page's viewer behave when more than one gallery shows all photos?\n\nRule on it."),
  ).toBe("How should the home page's viewer behave when more than one gallery shows all photos?")
  expect(handoffQuestion('**Stop:** 6. No question here.')).toBe('')
})

test("S684's held chain draws once, in the queue, under its block and after the free roots", async () => {
  const b = s684Board({ onDeck: [] })
  const rows = b.tree
  expect(drawn(rows)).toEqual([
    'S692',
    '└─S693',
    '  └─S694',
    'S650 a free slot',
    'S684 blocked ↑ · holds 8',
    '└─S685 not queued',
    '  └─S686 not queued',
    '    └─S698 not queued',
    '      ├─S687 not queued',
    '      ├─S688 not queued',
    '      │ └─S691 after S686 · not queued',
    '      ├─S689 not queued',
    '      └─S690 not queued',
  ])
  expect(rows.slice(4).every(r => r.kind !== 'after')).toBe(true)
  // The blocked card's holds are the queue's order, each under the same parent.
  expect(b.blocked[0]?.holds.map(h => `${h.sitting}<${h.parent}`)).toEqual([
    'S685<S684', 'S686<S685', 'S698<S686', 'S687<S698', 'S688<S698', 'S691<S688', 'S689<S698', 'S690<S698',
  ])
  expect(b.blocked[0]?.why).toBe('savor found a failed premise · nothing pushed · 19m · $13.12')
})

test('the pane draws the blocked card first, its chain on one line, and no hold list', async ($, on) => {
  const { ui } = await mountBoard($, on, s684Board())
  expect(await has(ui, 'holds 8 ‖ S685 → S686 → S698 +5, drawn in the queue ↓')).toBe(true)
  expect(await has(ui, '⏸')).toBe(false)
  const you = await firstAt(ui, ' ? you ')
  expect(you >= 0 && you < (await firstAt(ui, 'S692'))).toBe(true)
  await ui.unmount()
})

test('a stop reads in words from the table, a number off it reads stop N, and two numbers join', async () => {
  const whyWith = (stop: string): string =>
    buildBoard(S625_STATUS, new Set(), NOW, {
      endings: S625_ENDINGS,
      afters: S625_AFTERS,
      handoffs: { 'kickoff-sitting-s625-gallery-arrange-doors': `# x\n\n${stop}\n` },
    }).blocked[0]?.why ?? ''
  expect(whyWith('No stop line here.')).toBe('step 0 savor · nothing pushed · 12m · $9.56')
  expect(whyWith('**Stop:** 9. Not a stop the rules list.')).toBe('step 0 savor · stop 9 · nothing pushed · 12m · $9.56')
  expect(whyWith('**Stop:** 5 and 6.')).toBe('a come-up-for-air finding and savor found a failed premise · nothing pushed · 12m · $9.56')
})

test('only a line that starts with the marker is a stop line', () => {
  expect(handoffStops('**Stop:** 6.\n\nThe relaunch reads the `**Stop:** <n>.` line again.')).toEqual(['6'])
  expect(handoffStops('**Stop:** 6.\n\nA quoted **Stop:** 7. is prose.')).toEqual(['6'])
})

test('a broken run reads its stop in words, and a split leaves out the stop its headline says', () => {
  const blockOf = (kind: string, stop: string) =>
    buildBoard(S625_STATUS, new Set(), NOW, {
      endings: S625_ENDINGS.map(e =>
        e.text === S625_PROGRESS ? ending(e.base, e.mtimeMs, { ...S625_END, kind }, {}, S625_PROGRESS.replace('kind: decision', `kind: ${kind}`)) : e,
      ),
      afters: S625_AFTERS,
      handoffs: { 'kickoff-sitting-s625-gallery-arrange-doors': `# x\n\n${stop}\n` },
    }).blocked[0]
  expect(blockOf('run-broke', '**Stop:** 1. The hook stayed red.')?.why).toBe('the pre-push hook stayed red · nothing pushed · 12m · $9.56')
  expect(blockOf('run-broke', 'No stop line here.')?.why).toBe('stopped: the brief is still in docs/briefs. Read the handoff.')
  const split = blockOf('split', '**Stop:** 7.')
  expect(split?.headline).toBe('S625 is over its size ceiling')
  expect(split?.why).toBe('step 0 savor · nothing pushed · 12m · $9.56')
})

test('a folded queue card with nothing queued names only the holds', () => {
  const b = buildBoard(S625_STATUS, new Set([927]), NOW, {
    endings: S625_ENDINGS,
    afters: S625_AFTERS,
    handoffs: { 'kickoff-sitting-s625-gallery-arrange-doors': S625_HANDOFF },
  })
  expect(b.queued).toEqual([])
  expect(foldSummary('queued', b)).toBe('holds 2')
})

test('a ring of After lines inside a block draws each hold once', async () => {
  const raw = {
    dispatcher: 1,
    running: [],
    queued: [
      { entry: 1, brief: `${BRIEFS}s626-gallery-arrange-page.md`, lane: '', reason: 'S625', cause: { kind: 'decision', sitting: 'S625' } },
      { entry: 2, brief: `${BRIEFS}s627-gallery-arrange-options.md`, lane: '', reason: 'S625', cause: { kind: 'decision', sitting: 'S625' } },
    ],
    finished: [],
  }
  const afters = { ...S625_AFTERS, [`${BRIEFS}s626-gallery-arrange-page.md`]: ['S627'], [`${BRIEFS}s627-gallery-arrange-options.md`]: ['S626'] }
  const b = buildBoard(raw, new Set(), NOW, { endings: S625_ENDINGS, afters })
  expect(b.blocked[0]?.holds.map(h => h.sitting).sort()).toEqual(['S626', 'S627'])
  const rows = b.tree.map(r => r.sitting)
  expect(rows.filter(s => s === 'S626').length).toBe(1)
  expect(rows.filter(s => s === 'S627').length).toBe(1)
})

test('a red deploy that holds nothing draws no queue root and no chain line', async ($, on) => {
  const endings = [ending('kickoff-sitting-s658-dispatch-holds-on-held-gate', 30, redEnd('shipped; deploy failed (run 77). ($8.00, 14 min)', 77))]
  const b = buildBoard({ dispatcher: null, running: [], queued: [], finished: [] }, new Set(), NOW, { endings, deployStages: { '77': 'staging' } })
  expect(b.blocked.map(k => k.sitting)).toEqual(['S658'])
  expect(b.tree).toEqual([])
  const { ui } = await mountBoard($, on, b)
  expect(await has(ui, 'blocked ↑')).toBe(false)
  expect(await has(ui, 'drawn in the queue')).toBe(false)
  await ui.unmount()
})

test('the blocked why-line gives the plan cost and which launch stopped', async ($, on) => {
  const plans = { S684: 11.36 }
  const once = s684Board({ plans }, 1)
  expect(historyTag(once.blocked[0] ?? { plan: 'unread', launches: null })).toBe('+$11.36 plan · 1st launch')
  const { ui } = await mountBoard($, on, once)
  expect(await has(ui, '$13.12 +$11.36 plan · 1st launch')).toBe(true)
  await ui.unmount()
  // The second launch emptied the progress file; the record counts both launches.
  const twice = s684Board({ plans }, 2)
  expect(historyTag(twice.blocked[0] ?? { plan: 'unread', launches: null })).toBe('+$11.36 plan · 2nd launch')
  // A record of no launch gives no launch tag; no plan commit gives no plan tag.
  expect(historyTag(s684Board({ plans: {} }).blocked[0] ?? { plan: 'unread', launches: null })).toBe('')
})
