import { expect, test } from 'claude-code/testing'

import { recentCandidates } from '../hooks/recent'
import { baseName, briefKey, runName, runOfProgress, sittingOf } from '../hooks/run-name'

// The name forms the launcher writes, each a real name copied from its log
// directory, docs/briefs/ or docs/archive/ in the shootsfilm repo. The rules
// are the launcher's: `brief_name` in scripts/lib/headless.sh makes a run's
// name from its brief, and `stem` in scripts/autopilot.sh its files. When the
// launcher writes a new form, add a real name of it here.
const FORMS = [
  {
    form: 'a file brief',
    brief: 'docs/briefs/kickoff-sitting-s1092-door-answers-land-once.md',
    base: 'kickoff-sitting-s1092-door-answers-land-once',
    key: 'docs/briefs/kickoff-sitting-s1092-door-answers-land-once.md',
    sitting: 'S1092',
    slug: 'door-answers-land-once',
  },
  {
    form: 'a brief whose slug names another sitting',
    brief: 'docs/briefs/kickoff-sitting-s666-ruling-session-heals-stop-6.md',
    base: 'kickoff-sitting-s666-ruling-session-heals-stop-6',
    key: 'docs/briefs/kickoff-sitting-s666-ruling-session-heals-stop-6.md',
    sitting: 'S666',
    slug: 'ruling-session-heals-stop-6',
  },
  {
    form: 'an archived file brief',
    brief: 'docs/archive/s1000-workspace-control-steps/kickoff-sitting-s1000-workspace-control-steps.md',
    base: 'kickoff-sitting-s1000-workspace-control-steps',
    key: 'docs/archive/s1000-workspace-control-steps/kickoff-sitting-s1000-workspace-control-steps.md',
    sitting: 'S1000',
    slug: 'workspace-control-steps',
  },
  {
    form: 'an issue brief',
    brief: 'docs/briefs/kickoff-155-request-correlation-id.md',
    base: 'kickoff-155-request-correlation-id',
    key: 'docs/briefs/kickoff-155-request-correlation-id.md',
    sitting: '#155',
    slug: 'request-correlation-id',
  },
  {
    form: 'a brief with no `sitting-` in its name',
    brief: 'docs/briefs/kickoff-s48-images-migration.md',
    base: 'kickoff-s48-images-migration',
    key: 'docs/briefs/kickoff-s48-images-migration.md',
    sitting: 'S48',
    slug: 'images-migration',
  },
  {
    form: 'a lettered sitting, which has no sitting id in the launcher either',
    brief: 'docs/briefs/kickoff-sitting-s50a-revoke-keeps-images.md',
    base: 'kickoff-sitting-s50a-revoke-keeps-images',
    key: 'docs/briefs/kickoff-sitting-s50a-revoke-keeps-images.md',
    sitting: 'kickoff-sitting-s50a-revoke-keeps-images',
    slug: '',
  },
  {
    form: 'a worktree',
    brief: '/Users/x/shootsfilm/.claude/worktrees/s1079-page-read',
    base: 's1079-page-read',
    key: '/Users/x/shootsfilm/.claude/worktrees/s1079-page-read',
    sitting: 'S1079',
    slug: 'page-read',
  },
]

test('each name form the launcher writes reads as one base, key, sitting and slug', () => {
  for (const { form, brief, base, key, sitting, slug } of FORMS) {
    expect({ form, base: baseName(brief), key: briefKey(brief), ...sittingOf(brief) }).toEqual({ form, base, key, sitting, slug })
    // The base names the same sitting as the path it came from.
    expect({ form, ...sittingOf(base) }).toEqual({ form, sitting, slug })
  }
})

// The launcher's `brief_name` strips `/README.md`, so a directory brief's run is named by its directory.
test('a directory brief is named by its directory, as the launcher names its run', () => {
  for (const dir of ['docs/briefs/s302-gallery-floor', 'docs/archive/s302-gallery-floor']) {
    const brief = `${dir}/README.md`
    expect({ base: baseName(brief), key: briefKey(brief), ...sittingOf(brief) }).toEqual({
      base: 's302-gallery-floor',
      key: dir,
      sitting: 'S302',
      slug: 'gallery-floor',
    })
  }
  // An absolute path to the directory itself has the same key.
  expect(briefKey('/Users/x/repo/docs/briefs/s302-gallery-floor/')).toBe('docs/briefs/s302-gallery-floor')
})

test("the launcher's first form, with no `s` before the number, reads as its sitting", () => {
  expect(sittingOf('docs/briefs/kickoff-sitting-636-sign-in-offer.md')).toEqual({ sitting: 'S636', slug: 'sign-in-offer' })
  expect(sittingOf('kickoff-sitting-636-sign-in-offer')).toEqual({ sitting: 'S636', slug: 'sign-in-offer' })
})

// Real file names of the log directory: which are a sitting's progress file.
const LOG_FILES: [string, boolean][] = [
  ['kickoff-sitting-s1092-door-answers-land-once.progress', true],
  ['kickoff-sitting-s1000-workspace-control-steps.early.progress', false],
  ['kickoff-sitting-636-sign-in-offer.progress', false],
  ['README.progress', false],
  ['kickoff-sitting-s1092-door-answers-land-once.run.json', false],
  ['kickoff-sitting-s1092-door-answers-land-once.log', false],
  ['s1050-session2-build.log', false],
  ['status.json', false],
]

test("of the launcher's files, only a sitting's own progress file is a candidate", () => {
  for (const [name, isCandidate] of LOG_FILES) {
    expect([name, recentCandidates([{ name, mtimeMs: 1 }], []).length === 1]).toEqual([name, isCandidate])
  }
})

test("a run's files are named as the launcher names them", () => {
  const base = 'kickoff-sitting-s1092-door-answers-land-once'
  expect(runName(`docs/briefs/${base}.md`)).toEqual({
    base,
    sitting: 'S1092',
    slug: 'door-answers-land-once',
    progress: 'kickoff-sitting-s1092-door-answers-land-once.progress',
    record: 'kickoff-sitting-s1092-door-answers-land-once.run.json',
    log: 'kickoff-sitting-s1092-door-answers-land-once.log',
    limit: 'kickoff-sitting-s1092-door-answers-land-once.limit',
    handoff: 'kickoff-sitting-s1092-door-answers-land-once.md',
    archive: 's1092-door-answers-land-once',
  })
})

test("a progress file's name reads back as the run that writes it, and an early savor's as no run", () => {
  const read = (file: string) => {
    const of = runOfProgress(file)
    return of === null ? null : [of.run.base, of.run.sitting, of.isOldForm]
  }
  expect(read('kickoff-sitting-s1092-door-answers-land-once.progress')).toEqual(['kickoff-sitting-s1092-door-answers-land-once', 'S1092', false])
  expect(read('kickoff-sitting-636-sign-in-offer.progress')).toEqual(['kickoff-sitting-636-sign-in-offer', 'S636', true])
  expect(read('kickoff-sitting-s1000-workspace-control-steps.early.progress')).toBeNull()
  expect(read('kickoff-sitting-636-sign-in-offer.early.progress')).toBeNull()
  expect(read('README.progress')).toBeNull()
})
