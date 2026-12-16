// The launcher's naming: what a brief, its run and the run's files are called.
// The rules are the launcher's own, in the shootsfilm repo: `brief_name` in
// scripts/lib/headless.sh and `stem` in scripts/autopilot.sh. The real names
// of each form are the table in tests/run-name.test.ts.

/**
 * A run's name from its brief: `docs/briefs/kickoff-sitting-s299-one-full-check.md`
 * → `kickoff-sitting-s299-one-full-check`, and a directory brief's
 * `docs/briefs/s302-gallery-floor/README.md` → `s302-gallery-floor`.
 */
export function baseName(brief: string): string {
  return brief.replace(/\/README\.md$/, '').replace(/^.*\//, '').replace(/\.md$/, '')
}

/**
 * Splits a brief path or run name into the sitting label the whole board
 * names it by, and its slug: `S299`, `one-full-check`, or `#527`,
 * `gallery-race` for an issue brief, `kickoff-527-gallery-race`. The
 * launcher's first form, `kickoff-sitting-636-sign-in-offer`, is `S636`. A
 * name that holds no sitting is its own label, with no slug.
 */
export function sittingOf(brief: string): { sitting: string; slug: string } {
  const base = baseName(brief)
  const issue = /^kickoff-(\d+)-(.+)$/.exec(base)
  if (issue) return { sitting: `#${issue[1] ?? ''}`, slug: issue[2] ?? '' }
  const m = /^kickoff-sitting-(\d+)-(.+)$/.exec(base) ?? /s(\d+)-(.+)$/.exec(base)
  return m ? { sitting: `S${m[1] ?? ''}`, slug: m[2] ?? '' } : { sitting: base, slug: '' }
}

/**
 * A brief path as the queue would name it, from `docs/briefs/` on: a file
 * brief keeps its path, a directory brief is its directory.
 */
export function briefKey(path: string): string {
  const at = path.indexOf('docs/briefs/')
  const rel = at === -1 ? path : path.slice(at)
  return rel.replace(/\/README\.md$/, '').replace(/\/$/, '')
}
