import { expect, test } from 'claude-code/testing'
import { buildLoopDir, buildLoopOf, buildLoopRows, isDryRun, lengthOf, wrapWords } from '../hooks/build-loop'
import type { LoopRow } from '../hooks/build-loop'
import { FAULTS, piece, pieceRun } from './pieces-fixture'

// A run that launched at 10:00 UTC.
const NAME = '2026-03-02-1000'
const START = Date.parse('2026-03-02T10:00:00Z')
const MIN = 60_000
// A pane of 50 columns leaves these cells in the card.
const WIDTH = 46

const textOf = (r: LoopRow, width = WIDTH): string => {
  const left = r.left.map(s => s.text).join('')
  return r.right === undefined ? left.trimEnd() : `${left}${' '.repeat(width - left.length - lengthOf(r.right))}${r.right.map(s => s.text).join('')}`
}
type More = { minutes?: number; cost?: string; isLive?: boolean; width?: number }
const loopOf = (text: string, { minutes = 600, cost = '1.00', isLive = true }: More = {}) =>
  buildLoopOf({ name: NAME, pieces: text, costs: `${cost}\n`, isLive, now: START + minutes * MIN })
const rowsOf = (text: string, more: More = {}): LoopRow[] => buildLoopRows(loopOf(text, more), START + (more.minutes ?? 600) * MIN, more.width ?? WIDTH)
const draw = (text: string, more: More = {}): string[] => rowsOf(text, more).map(r => textOf(r, more.width))
/** The tone of the span that holds `word`. */
const toneOf = (rows: readonly LoopRow[], word: string): string | undefined => rows.flatMap(r => [...r.left, ...(r.right ?? [])]).find(s => s.text.includes(word))?.tone

test('the build loop folder is beside the architecture loop folder', () => {
  expect(buildLoopDir('/logs/shootsfilm-archloop')).toBe('/logs/shootsfilm-pageloop')
  expect(buildLoopDir('/logs/shootsfilm-archloop/')).toBe('/logs/shootsfilm-pageloop')
})

test('a slice with one piece in its check and one in its build', () => {
  const now = START + 597 * MIN
  const landed = (n: number, name: string, all: number, span: number[], cost: number) => piece(now, n, name, 'landed', span, all, all, { cost })
  const pieces = [
    landed(1, 'Oak planks', 12, [597, 498], 15.62),
    landed(2, 'Turn a bracket', 16, [498, 436], 9.26),
    landed(3, 'Drawer opens', 10, [436, 349], 11.11),
    landed(4, 'What a drawer holds', 5, [349, 183], 26.64),
    landed(5, 'Lift a plank', 8, [182, 95], 12.54),
    piece(now, 6, 'Between two planks', 'checking', [95], 6, 6),
    piece(now, 7, 'Hook rows', 'building', [26], 2, 5),
  ]
  expect(draw(pieceRun(now, { args: ['shelf'], pieces }), { minutes: 597, cost: '83.10' })).toEqual([
    '◐ page loop Shelf               9h57m · $83.10',
    '',
    'clicks  ⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣀⣀⣀⣀⣀  51 of 62',
    '',
    '   piece                 clicks  time     cost',
    '1  Oak planks                12 1h39m   $15.62',
    '2  Turn a bracket            16 1h02m    $9.26',
    '3  Drawer opens              10 1h27m   $11.11',
    '4  What a drawer holds        5 2h46m   $26.64',
    '5  Lift a plank               8 1h27m   $12.54',
    '▸6 Between two planks       6/6 1h35m checking',
    '▸7 Hook rows                2/5   26m building',
    '○  the last review',
    '',
    'nothing waits on you',
  ])
})

const HARD_NOW = START + 270 * MIN
const HARD = pieceRun(HARD_NOW, {
  args: ['--faults', FAULTS],
  state: 'closing',
  pieces: [
    piece(HARD_NOW, 1, 'Drawer after a reload', 'landed', [270, 180], 5, 5, { of: FAULTS, cost: 14.1 }),
    piece(HARD_NOW, 2, 'A refused key', 'landed', [200, 135], 2, 2, { of: FAULTS, cost: 7.8 }),
    piece(HARD_NOW, 3, 'Two quick pulls', 'aside', [150, 80], 0, 2, { of: FAULTS, rest: 'aside', cost: 4 }),
    piece(HARD_NOW, 4, 'Light after closing', 'landed', [95, 35], 4, 4, { of: FAULTS, cost: 6.9 }),
  ],
  closes: [piece(HARD_NOW, 'close-1', 'Close', 'building', [35], 0, 3, { of: 'close', final: true })],
})

test('a list of faults with one piece aside, at its last review', () => {
  expect(draw(HARD, { minutes: 270, cost: '41.20' })).toEqual([
    '◐ page loop 13 faults           4h30m · $41.20',
    '',
    'faults  ⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣀⣀⣀⣀  11 of 13',
    '',
    '   piece                 faults  time     cost',
    '1  Drawer after a reload      5 1h30m   $14.10',
    '2  A refused key              2 1h05m    $7.80',
    '3  Two quick pulls          0/2 1h10m    aside',
    '4  Light after closing        4 1h00m    $6.90',
    '▸  the last review                35m',
    '',
    'nothing waits on you',
  ])
  expect(toneOf(rowsOf(HARD, { minutes: 270 }), 'aside')).toBe('warn')
})

test('a fault that was not seen, and one the map put aside, keep the bar short of full', () => {
  const now = START + 600 * MIN
  const seen = pieceRun(now, { args: ['--faults', FAULTS], pieces: [piece(now, 1, 'A refused key', 'landed', [90, 30], 39, 40, { of: FAULTS, rest: 'not seen', cost: 3 })] })
  expect(draw(seen)).toContain('faults  ⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣀  39 of 40')
  expect(draw(seen)).toContain('1  A refused key          39/40 1h00m    $3.00')
  expect(toneOf(rowsOf(seen), '39/40')).toBe('warn')
  const aside = pieceRun(now, { aside: [{ item: 'x', why: 'Todd: which lamp?', of: 'shelf' }], waits: 1, pieces: [piece(now, 1, 'Oak planks', 'landed', [90, 30], 3, 3, { cost: 3 })] })
  expect(loopOf(aside)).toMatchObject({ done: 3, all: 4 })
  expect(draw(aside).at(-1)).toBe('1 waits on you')
})

test('a stopped run says why under its pieces, and marks the piece it broke off at', () => {
  const now = START + 600 * MIN
  const text = pieceRun(now, { state: 'stopped', ended: 120, reason: 'the model answered no session, and the piece stays in its worktree', pieces: [piece(now, 1, 'Oak planks', 'mending', [180], 1, 3)] })
  expect(draw(text, { isLive: false })).toEqual([
    '✗ page loop Shelf                8h00m · $1.00',
    '',
    'clicks  ⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀  0 of 3',
    '',
    '   piece                 clicks  time     cost',
    '✗1 Oak planks               1/3 1h00m  mending',
    '',
    'stopped 2h00m ago: the model answered no',
    'session, and the piece stays in its worktree',
    'nothing waits on you',
  ])
  // A live lock beats the end that an earlier launch wrote.
  expect(loopOf(text)).toMatchObject({ state: 'running', endedMs: null })
})

test('a run whose process is gone, and one that ended, say so', () => {
  const now = START + 600 * MIN
  const pieces = [piece(now, 1, 'Oak planks', 'landed', [180, 60], 3, 3, { cost: 2 })]
  expect(draw(pieceRun(now, { pieces }), { isLive: false }).slice(-3)).toEqual(['the loop is gone, and wrote no end. Its last', 'step was 1h00m ago', 'nothing waits on you'])
  const closes = [piece(now, 'close-1', 'Close', 'landed', [55, 35], 3, 3, { of: 'close', final: true, cost: 4.5 })]
  const ended = draw(pieceRun(now, { state: 'ended', ended: 30, waits: 2, pieces, closes }), { isLive: false })
  expect(ended[0]).toBe('● page loop Shelf                9h30m · $1.00')
  expect(ended.slice(-3)).toEqual(['   the last review                20m    $4.50', '', 'finished 30m ago · 2 wait on you'])
})

test('a run that maps, its first slice or a later one, says it cuts the pieces', () => {
  const now = START + 5 * MIN
  expect(draw(pieceRun(now, { state: 'mapping', args: ['--faults', FAULTS] }), { minutes: 5 })).toEqual(['◐ page loop faults                  5m · $1.00', '', 'cutting the pieces', '', 'nothing waits on you'])
  const two = pieceRun(now, { args: ['shelf', 'edit-drawer'], pieces: [piece(now, 1, 'Oak planks', 'landed', [4, 1], 3, 3, { cost: 2 })] })
  expect(draw(two, { minutes: 5 }).slice(0, 3)).toEqual(['◐ page loop Edit drawer             5m · $1.00', '', 'cutting the pieces'])
})

test('a run that still checks the page says so, with how far it is', () => {
  const at = (start: string[]) => buildLoopRows(buildLoopOf({ name: NAME, pieces: pieceRun(START, { state: 'mapping' }), costs: '', isLive: true, now: START, start }), START, WIDTH).map(r => textOf(r))[2]
  expect(at(['shelf.log', 'shelf.log.exit', 'till.log', 'edit-drawer.log', 'shelf.json'])).toBe('checking the page before it starts, 1 of 3')
  // A slice on its second try is one slice, and is not done.
  expect(at(['shelf.log', 'shelf.log.exit', 'till-1.log', 'till.log'])).toBe('checking the page before it starts, 1 of 2')
  expect(at([])).toBe('checking the page before it starts')
})

test('a run of several slices draws the pieces of the slice in work alone', () => {
  const now = START + 600 * MIN
  const pieces = [piece(now, 1, 'Oak planks', 'landed', [300, 200], 3, 3, { cost: 2 }), piece(now, 2, 'Pull a drawer', 'building', [20], 0, 4, { of: 'edit-drawer' })]
  const rows = draw(pieceRun(now, { args: ['shelf', 'edit-drawer'], pieces }))
  expect(rows[0]?.startsWith('◐ page loop Edit drawer')).toBe(true)
  expect(rows.some(r => r.includes('0 of 4'))).toBe(true)
  expect(rows.some(r => r.includes('Oak planks'))).toBe(false)
})

test('the eleventh piece folds the oldest that landed into one row with their sums', () => {
  const now = START + 600 * MIN
  const landed = Array.from({ length: 10 }, (_, i) => piece(now, i + 1, `Plank ${i + 1}`, 'landed', [300, 270], i === 0 ? 1 : 2, 2, { cost: 1.5, rest: 'aside' }))
  const ten = draw(pieceRun(now, { pieces: landed }))
  expect(ten.some(r => r.includes('earlier'))).toBe(false)
  const eleven = draw(pieceRun(now, { pieces: [...landed, piece(now, 11, 'Hook rows', 'building', [20], 0, 2)] }))
  expect(eleven[5]).toBe('    2 earlier pieces        3/4 1h00m    $3.00')
  expect(eleven[6]).toBe('3   Plank 3                   2   30m    $1.50')
  // Two digits push the names a cell to the right, and the row keeps its width.
  expect(eleven[14]).toBe('▸11 Hook rows               0/2   20m building')
  expect(eleven.filter(r => /Plank|earlier|Hook/.test(r)).length).toBe(10)
})

test('a piece state the board does not know draws its own word', () => {
  const now = START + 600 * MIN
  const rows = draw(pieceRun(now, { pieces: [piece(now, 1, 'Oak planks', 'sanding', [20], 1, 2), piece(now, 2, 'Hook rows', 'waiting', [], 0, 4)] }))
  expect(rows[5]).toBe('1  Oak planks               1/2   20m  sanding')
  expect(rows[6]).toBe('2  Hook rows                  4        waiting')
})

test('a cost that is not whole says so', () => {
  const now = START + 600 * MIN
  const rows = draw(pieceRun(now, { pieces: [piece(now, 1, 'Oak planks', 'landed', [90, 30], 2, 2, { cost: 3, costUnknown: true }), piece(now, 2, 'Hook rows', 'landed', [30, 10], 2, 2, { costUnknown: true })] }))
  expect(rows[5]?.endsWith('$3.00+')).toBe(true)
  expect(rows[6]?.endsWith('—')).toBe(true)
})

for (const text of ['', '{"run":', '[]', '{"state":"building","args":[],"aside":[],"closes":[],"pieces":[{"number":1}]}']) {
  test(`a pieces.json the board cannot read keeps the header: ${text.slice(0, 20)}`, () => {
    expect(draw(text)).toEqual(['◐ page loop                     10h00m · $1.00', '', 'pieces.json could not be read'])
    // With no process and no file, nothing says when the run ended.
    expect(draw(text, { isLive: false })[0]).toBe('◐ page loop                              $1.00')
    expect(isDryRun(text)).toBe(false)
  })
}

test('no row passes the card, at a narrow width or a wide one', () => {
  for (const width of [30, 46, 72, 100]) {
    for (const r of rowsOf(HARD, { minutes: 270, width })) expect(lengthOf(r.left) + lengthOf(r.right ?? [])).toBeLessThanOrEqual(width)
  }
})

test('a loop that stopped says so while a close still writes its record', () => {
  const now = START + 600 * MIN
  const closes = [piece(now, 'close-1', 'Close', 'building', [5], 0, 1, { of: 'close', final: false })]
  const text = pieceRun(now, { state: 'stopped', ended: 6, reason: 'a row did not run twice', pieces: [piece(now, 1, 'Oak planks', 'checking', [60], 3, 3)], closes })
  expect(draw(text)[0]?.startsWith('✗')).toBe(true)
  expect(draw(text)).toContain('stopped 6m ago: a row did not run twice')
})

test('a run that is gone ends at the last state any piece reached', () => {
  const now = START + 600 * MIN
  const one = piece(now, 1, 'Oak planks', 'checking', [240], 3, 3)
  const text = pieceRun(now, { pieces: [{ ...one, at: { ...one.at, checking: new Date(now - 60 * MIN).toISOString() } }] })
  expect(draw(text, { isLive: false }).join(' ')).toContain('Its last step was 1h00m ago')
  expect(draw(text, { isLive: false })).toContain('✗1 Oak planks               3/3 3h00m checking')
})

test('a time of ten hours keeps a space before it', () => {
  const now = START + 900 * MIN
  const rows = draw(pieceRun(now, { pieces: [piece(now, 1, 'Oak planks', 'landed', [700, 95], 5, 5, { cost: 3 })] }), { minutes: 900 })
  expect(rows[5]).toBe('1  Oak planks                5 10h05m    $3.00')
})

test('an item aside in an earlier slice does not bring that slice back', () => {
  const now = START + 600 * MIN
  const run = (state: string) => pieceRun(now, { state, args: ['shelf', 'till', 'basket'], aside: [{ item: 'x', why: 'y', of: 'shelf' }], pieces: [piece(now, 1, 'Oak planks', 'landed', [90, 80], 2, 2), piece(now, 2, 'Coin tray', 'landed', [70, 60], 2, 2, { of: 'till' })] })
  expect(loopOf(run('building')).work).toBe('basket')
  expect(loopOf(run('closing')).work).toBe('till')
})

test('a run whose map put everything aside draws its close', () => {
  const now = START + 600 * MIN
  const text = pieceRun(now, { state: 'closing', aside: [{ item: 'x', why: 'y', of: 'shelf' }], closes: [piece(now, 'close-1', 'Close', 'building', [5], 0, 1, { of: 'close', final: true })] })
  expect(draw(text).slice(4)).toEqual(['▸  the record                      5m', '', 'nothing waits on you'])
})

test('the header adds up every session, and says when one has no known cost', () => {
  expect(draw(pieceRun(START, {}), { minutes: 5, cost: '2.5\nunknown\n4' })[0]?.endsWith('$6.50+')).toBe(true)
})

test('wrapWords cuts a word longer than a line', () => {
  expect(wrapWords('a bracketed shelf', 6)).toEqual(['a', 'bracke', 'ted', 'shelf'])
})
