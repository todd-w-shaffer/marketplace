import { expect, test } from 'claude-code/testing'
import { clipLabel, epicCellsShown, epicColumns, shippedCount, buildBoard, foldSummary, isFolded } from '../hooks/board'
import { lsTreeBlobs, planBlobs, planHeadings, recordedEpics, sittingsClaims } from '../hooks/brief-store'
import {
  NOW,
  BRIEFS,
  mountBoard,
  has,
  firstAt,
  coloursOf,
  endedOf,
  MIN,
  iso,
  GREEN,
  statusOf,
  briefText,
  DASHBOARD_PLAN,
  EPIC_SITTINGS,
  EPIC_LS,
  fromTree,
  epicBoard,
  epicCells,
  costBox,
  BLUE,
  PEACH,
  YELLOW,
  SURFACE2,
} from './board-fixtures'
import type { Drawn } from './board-fixtures'

test('the epics card names each epic by its plan title, a cell per sitting, shipped over total, and the next state', async ($, on) => {
  const b = epicBoard()
  expect(b.epics.map(e => `${e.label} ${e.cells.join(',')} ${shippedCount(e)}/${e.cells.length} ${e.next?.kind} ${e.next?.sitting}`)).toEqual([
    'multi-gallery/E4 todo,todo 0/2 blocked S684',
    'nav todo 0/1 queued S686',
    'design system shipped,running,todo 1/3 running S693',
    'dashboard/E3 todo 0/1 deck S699',
  ])
  const { ui } = await mountBoard($, on, b)
  expect(await epicCells(ui, 'design system')).toEqual([`■ ${GREEN}`, `■ ${PEACH}`, `□ ${SURFACE2}`])
  expect(await has(ui, '1/3')).toBe(true)
  expect(await has(ui, '● S693 running')).toBe(true)
  expect(await has(ui, 'blocked at S684')).toBe(true)
  expect(await has(ui, '‖ held')).toBe(false)
  expect(await has(ui, 'queued')).toBe(true)
  // A plan with no `### E3` heading, and a plan file the listing lacks, give the raw value.
  expect(await epicCells(ui, 'dashboard/E3')).toEqual([`□ ${SURFACE2}`])
  expect(await epicCells(ui, 'multi-gallery/E4')).toEqual([`□□ ${SURFACE2}`])
  expect(await has(ui, 'later ')).toBe(false)
  // The card sits between the running cards and the queue.
  const head = await firstAt(ui, '▾ epics')
  expect(head > (await firstAt(ui, 'S693 token-export')) && head < (await firstAt(ui, '▾ queued'))).toBe(true)
  await ui.unmount()
})

test('a sittings.json that does not parse draws the same epics with no shipped cell', async ($, on) => {
  const b = epicBoard({ sittings: '{"claims": ' })
  expect(b.epics.map(e => e.label)).toEqual(['multi-gallery/E4', 'nav', 'design system', 'dashboard/E3'])
  const { ui } = await mountBoard($, on, b)
  expect(await epicCells(ui, 'design system')).toEqual([`■ ${PEACH}`, `□□ ${SURFACE2}`])
  expect(await has(ui, '0/3')).toBe(true)
  await ui.unmount()
})

test('a heading matches its epic id exactly, and a plan path is the part before the last slash', () => {
  expect(planHeadings(DASHBOARD_PLAN)).toEqual({ E10: 'later', E1: 'nav', E2: 'design system', E4: 'x' })
  expect(planBlobs(lsTreeBlobs(EPIC_LS))).toEqual([{ plan: 'dashboard', sha: 'e901' }])
  expect(recordedEpics(sittingsClaims(EPIC_SITTINGS))).toEqual({ S692: 'dashboard/E2' })
  expect(recordedEpics(sittingsClaims('not json'))).toEqual({})
})

test('the epics card starts open while BLOCKED shows, and e folds it to its one line', async ($, on) => {
  const b = epicBoard()
  expect(isFolded('epics', {}, true)).toBe(false)
  expect(foldSummary('epics', b)).toBe('multi-gallery/E4 0/2 · nav 0/1 · design system 1/3 · dashboard/E3 0/1')
  const { ui, sets } = await mountBoard($, on, b)
  const buttons: Drawn[] = await ui.findAll({ type: 'Button' })
  expect(buttons.filter(x => x.text === '▾ epics').map(x => [x.props?.hotkey, x.props?.plain])).toEqual([['e', true]])
  await ui.press({ key: 'fold-epics' })
  expect(sets[0]).toEqual({ epics: true })
  await ui.unmount()
})

test('a folded epics card keeps one line: each epic, shipped over total', async ($, on) => {
  const { ui } = await mountBoard($, on, epicBoard(), { epics: true })
  expect(await has(ui, '▸ epics')).toBe(true)
  expect(await has(ui, 'multi-gallery/E4 0/2 · nav 0/1 · design system 1/3 · dashboard/E3 0/1')).toBe(true)
  expect(await has(ui, 'blocked at S684')).toBe(false)
  await ui.unmount()
})

test('queue rows draw a square per cycle and the projected cost from the median cost per cycle', async ($, on) => {
  const b = epicBoard()
  // $7.70, $15 and $5 a cycle: the median is $7.70, so 3 cycles cost $23.10. The $1 run names no cycle.
  expect(Math.abs((b.costs.S694?.usd ?? 0) - 23.1) < 1e-9).toBe(true)
  expect(b.costs.S650).toEqual({ cycles: 0, usd: null })
  const { ui } = await mountBoard($, on, b)
  const s694 = await costBox(ui, 'S694 system-catalogue')
  expect(s694.squares).toEqual([`■■■ ${BLUE}`])
  expect(s694.text.endsWith('~$23')).toBe(true)
  // A running row lights the cycle under way in peach.
  expect((await costBox(ui, 'S693 token-export')).squares).toEqual([`■ ${PEACH}`, `■ ${SURFACE2}`])
  const s650 = await costBox(ui, 'S650 stray-check')
  expect(s650.squares).toEqual([`· ${SURFACE2}`])
  expect(s650.text.endsWith('~$?')).toBe(true)
  expect((await costBox(ui, 'S685 layout-gallery-rows')).squares).toEqual([`■■■ ${YELLOW}`])
  // An unqueued brief's squares are surface grey.
  expect((await costBox(ui, 'S699 later-arc')).squares).toEqual([`■■ ${SURFACE2}`])
  // Every box is one width across the queue card, a tree child's included, so each cost ends in one column.
  const boxes = await Promise.all(['S693 token-export', 'S694 system-catalogue', 'S686 dashboard-rail', 'S650 stray-check', 'S685 layout-gallery-rows', 'S699 later-arc'].map(n => costBox(ui, n)))
  expect(new Set(boxes.map(x => x.text.length)).size).toBe(1)
  expect(boxes.every(x => /~\$(\d+|\?)$/.test(x.text))).toBe(true)
  // A held row's cost is yellow and dim.
  const held: Drawn[] = (await ui.findAll({ type: 'Text' })).filter((t: Drawn) => t.text === '~$23' && t.props?.color === YELLOW)
  expect(held.length > 0 && held.every(t => t.props?.dimColor === true)).toBe(true)
  expect(await coloursOf(ui, '~$23')).toContain(PEACH)
  await ui.unmount()
})

test('a RECENT with no usable row, and a brief whose blob was not read, project ~$?', async ($, on) => {
  const nulls = endedOf([['S601', 30, null], ['S602', 30, null]]).map(d => ({ ...d, cycles: 2 }))
  const b = epicBoard({ recent: nulls, drop: `${BRIEFS}s686-dashboard-rail.md` })
  expect(b.costs.S694).toEqual({ cycles: 3, usd: null })
  expect(b.costs.S686).toEqual({ cycles: null, usd: null })
  const { ui } = await mountBoard($, on, b)
  expect((await costBox(ui, 'S694 system-catalogue')).text.endsWith('~$?')).toBe(true)
  const s686 = await costBox(ui, 'S686 dashboard-rail')
  expect(s686.squares).toEqual([])
  expect(s686.text.endsWith('~$?')).toBe(true)
  await ui.unmount()
})

// An issue brief on dashboard/E1 beside S700 on deck on the same epic.
const ISSUE_BRIEF = 'docs/briefs/kickoff-527-fix-thing.md'
const ISSUE_LS = [`100644 blob a527\t${ISSUE_BRIEF}`, `100644 blob a700\t${BRIEFS}s700-rail-polish.md`, '100644 blob e901\tdocs/plans/dashboard.md'].join('\n')
const ISSUE_BLOBS: Record<string, string> = { a527: briefText('#527', 'dashboard/E1', '', 1), a700: briefText('S700', 'dashboard/E1', '', 1), e901: DASHBOARD_PLAN }

test('an issue brief keys its epic state by its #number, queued or running', async ($, on) => {
  const queued = statusOf({ dispatcher: 1, queued: [{ entry: 1, brief: ISSUE_BRIEF, lane: '', reason: 'a free slot', cause: null }] })
  // An issue number sorts after every sitting, so the queued state shows on an epic #527 holds alone.
  const alone = ISSUE_LS.split('\n').filter(l => !l.includes('s700')).join('\n')
  const q = buildBoard(queued, new Set([1]), NOW, fromTree(alone, ISSUE_BLOBS, queued))
  expect(q.epics.map(e => `${e.label} ${e.cells.join(',')} ${e.next?.kind} ${e.next?.sitting}`)).toEqual(['nav todo queued #527'])
  const running = statusOf({ dispatcher: 1, running: [{ entry: 1, brief: ISSUE_BRIEF, lane: '1', pid: 11, started: iso(NOW - 30 * MIN), session_cost: 2 }] })
  const r = buildBoard(running, new Set([1, 11]), NOW, fromTree(ISSUE_LS, ISSUE_BLOBS, running))
  expect(r.epics.map(e => `${e.label} ${e.cells.join(',')} ${e.next?.kind} ${e.next?.sitting}`)).toEqual(['nav running,todo running #527'])
  const { ui } = await mountBoard($, on, r)
  expect(await epicCells(ui, 'nav')).toEqual([`■ ${PEACH}`, `□ ${SURFACE2}`])
  expect(await has(ui, '● #527 running')).toBe(true)
  await ui.unmount()
})

test('epicColumns caps a long epic label and cuts it to leave the cells and the state their room', () => {
  const wide = epicColumns({ labels: ['nav', 'design system'], maxCells: 6, fixed: 20 }, 120)
  expect(wide).toEqual({ label: 13, cells: 6 })
  const capped = epicColumns({ labels: ['the strictness flags, then retire the guard layer'], maxCells: 4, fixed: 20 }, 120)
  expect(capped.label).toBe(24)
  const narrow = epicColumns({ labels: ['arranging by panels', 'the launcher and the dispatcher in parts'], maxCells: 44, fixed: 25 }, 48)
  expect(narrow).toEqual({ label: 17, cells: 6 })
  expect(narrow.label + narrow.cells + 25).toBeLessThanOrEqual(48)
  const cramped = epicColumns({ labels: ['the launcher and the dispatcher in parts'], maxCells: 2, fixed: 30 }, 40)
  expect(cramped).toEqual({ label: 10, cells: 2 })
})

test('clipLabel pads a short label and ends a long one in an ellipsis inside the width', () => {
  expect(clipLabel('nav', 6)).toBe('nav   ')
  expect(clipLabel('arranging by panels', 17)).toBe('arranging by pan…')
  expect(clipLabel('the launcher and the dispatcher', 17)).toBe('the launcher and…')
})

test('epicCellsShown cuts shipped cells first and keeps every running and to-come cell', () => {
  const cells = [...Array<'shipped'>(42).fill('shipped'), 'running' as const, 'todo' as const]
  expect(epicCellsShown(cells, 6)).toEqual({ cut: true, shown: ['shipped', 'shipped', 'shipped', 'running', 'todo'] })
  expect(epicCellsShown(['shipped', 'todo'], 6)).toEqual({ cut: false, shown: ['shipped', 'todo'] })
})
