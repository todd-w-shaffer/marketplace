// Run log lines as Claude Code writes them, for the run log tests and the board tests that draw a run.

// One event as Claude Code logs it: a message's blocks come a line each, under one id.
export const saidOrDid = (id: string, block: object, parent: string | null = null): string =>
  JSON.stringify({ type: 'assistant', parent_tool_use_id: parent, message: { id, content: [block] } })
export const said = (id: string, text: string, parent: string | null = null): string => saidOrDid(id, { type: 'text', text }, parent)
export const ran = (id: string, command: string, description?: string, parent: string | null = null): string =>
  saidOrDid(id, { type: 'tool_use', name: 'Bash', input: { command, ...(description === undefined ? {} : { description }) } }, parent)

// A run log's marks as logMarksText prints them, one `grep -noE` match a line: `<log line>:<match>`.
export const useMark = (n: number, id: string, name: string, input = '', nestedIn = ''): string[] => [
  `${n}:"type":"tool_use","id":"${id}","name":"${name}"`,
  ...(input === '' ? [] : [`${n}:"input":{${input}`]),
  ...(nestedIn === '' ? [] : [`${n}:"parent_tool_use_id":"${nestedIn}"`]),
]
// As real `grep -noE LOG_MARKS` prints a Skill call: no input mark, the name and args in one.
export const skillMark = (n: number, id: string, skill: string, args: string): string[] => [
  ...useMark(n, id, 'Skill'),
  `${n}:"skill":"${skill}"${args === '' ? '' : `,"args":"${args}`}`,
]
export const taskMark = (n: number, step: 'started' | 'progress' | 'notification', id: string, type = ''): string[] => [
  `${n}:"subtype":"task_${step}","task_id":"a1","run_id":"r1","tool_use_id":"${id}"`,
  ...(type === '' ? [] : [`${n}:"task_type":"${type}"`]),
]
export const resultMark = (n: number, id: string): string => `${n}:"tool_use_id":"${id}","type":"tool_result"`
// A fill to two places, so a checkpoint's fraction compares exactly.
export const near = (x: number | null): number | null => (x === null ? null : Math.round(x * 100) / 100)
export const marks = (...groups: (string | string[])[]): string => groups.flat().join('\n')
