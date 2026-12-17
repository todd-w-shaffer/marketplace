import { expect, test } from 'claude-code/testing'

import { ledgerSpends } from '../hooks/board'
import { growingFile } from '../hooks/growing-file'
import type { FilePort } from '../hooks/growing-file'
import { emptyLogMarks, logMarksAfter, logMarksText } from '../hooks/run-log'
import type { Spend } from '../hooks/board'

// The growing file reader through a port held in memory: one file the test
// grows, replaces or fails.

const PATH = '/log'
// The most one read takes.
const CHUNK_BYTES = 3 * 1024 * 1024
// How many marks a log keeps.
const LOG_MARK_LINES = 8000

/** A port over one file's `text`, counting the reads of its bytes; a test replaces an operation to fail it. */
function memoryFile(text = '') {
  const file = { data: new TextEncoder().encode(text), reads: [] as number[] }
  const port: FilePort = {
    size: async () => file.data.length,
    bytes: async (_, offset, length) => {
      file.reads.push(length)
      return file.data.slice(offset, offset + length)
    },
  }
  const write = (next: string): void => void (file.data = new TextEncoder().encode(next))
  return { file, port, write }
}

/** A reader that keeps every line it was given. */
const lineReader = () => growingFile<string[]>([], (lines, text) => [...lines, ...text.split('\n')])

const refuse = () => Promise.reject(new Error('EACCES'))

test('a file that grows is read from where the last read stopped, and one that did not grow is not read', async () => {
  const { file, port, write } = memoryFile('a\nb\n')
  const lines = lineReader()
  expect(await lines.read(port, PATH, PATH)).toEqual(['a', 'b'])
  write('a\nb\nc\n')
  expect(await lines.read(port, PATH, PATH)).toEqual(['a', 'b', 'c'])
  expect(await lines.read(port, PATH, PATH)).toEqual(['a', 'b', 'c'])
  expect(file.reads).toEqual([4, 2])
})

test('a file past one chunk is read in chunks', async () => {
  const long = 'x'.repeat(CHUNK_BYTES - 1)
  const { file, port } = memoryFile(`${long}\n${long}…\nend\n`)
  const read = await lineReader().read(port, PATH, PATH)
  expect(read?.map(l => l.length)).toEqual([CHUNK_BYTES - 1, CHUNK_BYTES, 3])
  expect(file.reads[0]).toBe(CHUNK_BYTES)
  expect(file.reads.length).toBe(3)
})

test('a line reaches the fold whole, wherever a read stops, inside a character too', async () => {
  const text = 'one …\ntwo 🎞\n'
  const bytes = new TextEncoder().encode(text)
  for (let cut = 0; cut <= bytes.length; cut++) {
    const { file, port } = memoryFile()
    const lines = lineReader()
    file.data = bytes.slice(0, cut)
    const first = await lines.read(port, PATH, PATH)
    expect(['one …', 'two 🎞'].slice(0, first?.length)).toEqual(first)
    file.data = bytes
    expect(await lines.read(port, PATH, PATH)).toEqual(['one …', 'two 🎞'])
  }
})

test('a file shorter than what was read is read again from the start', async () => {
  const { port, write } = memoryFile('a\nb\ncut')
  const lines = lineReader()
  await lines.read(port, PATH, PATH)
  write('z\n')
  expect(await lines.read(port, PATH, PATH)).toEqual(['z'])
})

for (const op of ['size', 'bytes'] as const) {
  test(`a read whose ${op} rejects answers null, and the next one misses nothing`, async () => {
    const { port, write } = memoryFile('a\n')
    const lines = lineReader()
    await lines.read(port, PATH, PATH)
    write('a\nb\n')
    expect(await lines.read({ ...port, [op]: refuse }, PATH, PATH)).toBeNull()
    expect(await lines.read(port, PATH, PATH)).toEqual(['a', 'b'])
  })
}

test('a chunk that fails keeps the chunks before it', async () => {
  const { file, port } = memoryFile(`${'x'.repeat(CHUNK_BYTES)}\nend\n`)
  const lines = lineReader()
  const second: FilePort = { ...port, bytes: (path, offset, length) => (offset > 0 ? refuse() : port.bytes(path, offset, length)) }
  expect(await lines.read(second, PATH, PATH)).toBeNull()
  expect((await lines.read(port, PATH, PATH))?.map(l => l.length)).toEqual([CHUNK_BYTES, 3])
  expect(file.reads).toEqual([CHUNK_BYTES, 5])
})

test('a file that ends before its size said answers null, and skips nothing once it grows', async () => {
  const { port, write } = memoryFile('a\n')
  const lines = lineReader()
  expect(await lines.read({ ...port, size: async () => 4 }, PATH, PATH)).toBeNull()
  write('a\nb\nc\n')
  expect(await lines.read(port, PATH, PATH)).toEqual(['a', 'b', 'c'])
})

test('reads that overlap under one key share one read, and the next one reads again', async () => {
  const { file, port, write } = memoryFile('a\n')
  const lines = lineReader()
  const [one, two] = await Promise.all([lines.read(port, PATH, PATH), lines.read(port, PATH, PATH)])
  expect([one, two]).toEqual([['a'], ['a']])
  expect(file.reads).toEqual([2])
  write('a\nb\n')
  expect(await lines.read(port, PATH, PATH)).toEqual(['a', 'b'])
})

test('each key has its own place, and a key that is not kept is read again from the start', async () => {
  const { file, port } = memoryFile('a\n')
  const lines = lineReader()
  await lines.read(port, PATH, 'run 1')
  await lines.read(port, PATH, 'run 2')
  expect(file.reads.length).toBe(2)
  lines.keep(new Set(['run 2']))
  await lines.read(port, PATH, 'run 2')
  expect(file.reads.length).toBe(2)
  expect(await lines.read(port, PATH, 'run 1')).toEqual(['a'])
  expect(file.reads.length).toBe(3)
})

// ---------- a run's log ----------

const marksReader = () => growingFile(emptyLogMarks(), logMarksAfter)

test('a log read in parts yields the marks grep -noE prints over the whole log, wherever a read stops', async () => {
  const lines = [
    '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"T1","name":"Bash","input":{"command":"npm run check"}}]}}',
    '{"type":"user","message":{"content":[{"tool_use_id":"T1","type":"tool_result","content":"ok"}]}}',
    '{"type":"system","subtype":"task_started","task_id":"K1","tool_use_id":"A1","task_type":"local_agent"}',
    'no mark on this line',
    '{"type":"tool_use","id":"R1","name":"Skill","input":{"skill":"code-review","args":"low abc..def"}}',
  ]
  const text = lines.join('\n') + '\n'
  // What `grep -noE` prints: each match on its own line, after its 1-based line number.
  const grep = [
    '1:"type":"tool_use","id":"T1","name":"Bash"',
    '1:"input":{"command":"npm run check',
    '2:"tool_use_id":"T1","type":"tool_result"',
    '3:"subtype":"task_started","task_id":"K1","tool_use_id":"A1"',
    '3:"task_type":"local_agent"',
    '5:"type":"tool_use","id":"R1","name":"Skill"',
    '5:"skill":"code-review","args":"low abc..def',
  ].join('\n')
  for (let cut = 0; cut <= text.length; cut++) {
    const { file, port, write } = memoryFile(text.slice(0, cut))
    const log = marksReader()
    await log.read(port, PATH, PATH)
    write(text)
    const both = await log.read(port, PATH, PATH)
    expect(both === null ? null : logMarksText(both)).toBe(grep)
    // Every byte is read once.
    expect(file.reads.reduce((a, b) => a + b, 0)).toBe(text.length)
  }
})

test('a log keeps the newest LOG_MARK_LINES marks, and holds back a line still being written', async () => {
  const many = '{"type":"tool_use","id":"T1","name":"Bash"}\n'.repeat(LOG_MARK_LINES + 5)
  const { port, write } = memoryFile(many)
  const log = marksReader()
  const read = await log.read(port, PATH, PATH)
  expect(read?.marks.length).toBe(LOG_MARK_LINES)
  expect(read?.marks[0]).toBe(`6:"type":"tool_use","id":"T1","name":"Bash"`)
  write(`${many}{"type":"tool_use","id":"T2"`)
  expect(await log.read(port, PATH, PATH)).toEqual(read)
  write(`${many}{"type":"tool_use","id":"T2","name":"Edit"}\n`)
  expect((await log.read(port, PATH, PATH))?.marks.at(-1)).toBe(`${LOG_MARK_LINES + 6}:"type":"tool_use","id":"T2","name":"Edit"`)
})

// ---------- the ledger ----------

test('the ledger yields the same spends wherever a read stops', async () => {
  const text = [
    { kind: 'commit', ts: '2026-11-06T12:00:00Z', window: { start: '2026-11-06T11:00:00Z' }, cost: { usd: 6 } },
    { kind: 'ship', ts: '2026-11-06T12:30:00Z', window: { start: '2026-11-06T12:20:00Z' }, overhead: { usd: 1.5 } },
    { kind: 'commit', ts: '2026-11-06T12:40:00Z', cost: { usd: null } },
    { kind: 'commit', ts: '2026-11-06T12:50:00Z', phase: 'plan', sitting: 682, cost: { usd: 2 } },
  ].map(r => `${JSON.stringify(r)}\n`).join('')
  expect(ledgerSpends(text).length).toBe(3)
  for (let cut = 0; cut <= text.length; cut++) {
    const { port, write } = memoryFile(text.slice(0, cut))
    const ledger = growingFile<Spend[]>([], (spends, lines) => [...spends, ...ledgerSpends(lines)])
    await ledger.read(port, PATH, PATH)
    write(text)
    expect(await ledger.read(port, PATH, PATH)).toEqual(ledgerSpends(text))
  }
})
