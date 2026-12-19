---
name: ship
description: Post-commit propagation cascade. Use when the user says "ship", "ship it", "push", "push it", "push and update docs", "propagate", "commit and ship", or any variation of wanting to push code and cascade documentation updates. Handles uncommitted changes automatically by invoking /commit first. Do NOT use for commit-only requests (those go to /commit).
---

# Ship Skill

Push committed code and propagate all downstream documentation changes.

## Execution style

Run silently — do NOT output intermediate progress, tool results, or commentary. The only user-visible output should be the final summary printed at the end (or an error message if something fails). Do not narrate what you are about to do or describe steps as you execute them.

## Workflow

### 0–1. Pre-flight and push: `ship-run`

Push with one Bash call to `ship-run`, which ships in this plugin beside `commit-run`:

```
ship-run [--to-default]
```

Pass `--to-default` when the branch has no upstream and the repo's CLAUDE.md says work goes straight to the default branch; that is the one judgement here. Run it with `run_in_background: true` and the Bash tool's longest timeout (`600000`), then wait for its completion notification. Do not poll or sleep: a pre-push check can take ten minutes or more, and a foreground call meets the 2-minute default and kills the push mid-check. While it runs, if `coolant` is on PATH, run `coolant queue` once and print one status line from it: whether the check is running or waiting, the jobs ahead of it and whose they are, and its elapsed time against the estimate. Do not run `git fetch`, `git status`, `git log` or `git push` yourself around it.

It finds the target, opens the ship (it stays open, recording each push that lands, until its cost is recorded), pushes with the project's command (`push:checked`, else `check:push` then `git push`), decides the outcome by fetching, rebases once where a check reruns on the rebased commit, and retries transport failures. It prints one JSON object:

- `outcome` `landed`: go on to step 2. `before` is the pre-push sha step 2 diffs from (`null` for a branch it just published), `commits` the pushed commits oldest first, and `changed` the files they change.
- `outcome` `nothing-to-push`: say so and stop.
- `outcome` `dirty` (exit 2): there are uncommitted changes, listed in `files`. Invoke the `/commit` skill first and wait for it; if the commit fails, STOP. Then run `ship-run` again. A `dirty` with no `files` names what else to fix in `next`.
- `outcome` `refused`: a hook or check refusal, or a push failure that is not a rebase or transport case; its words are in `output_tail`. Apply the refusal rules below, then run `ship-run` again or STOP.
- `outcome` `conflict` or `transport`: STOP and report `output_tail`. A conflict has already been aborted, so the branch is as it was. Never force-push.

**If the hook refuses the push**, never retry with `--no-verify`. If the refusal names failing
tests, rerun those files alone before deciding. A file that passes alone, in an area the pushed
commits don't touch, is a flake: run `ship-run` again, once. Otherwise, or on a second refusal, STOP and
report the hook's output.

A refusal that ends "rebase and re-check" means the remote moved and no check reruns on a rebased commit here: STOP and report it.

### 2. Determine the blast radius

Run `git diff <before>..HEAD`, with `before` from the first `ship-run` call (the diff of everything that was just pushed). For a branch it just published, whose `before` is `null`, use `git diff origin/<default>...HEAD`.

Read the diff and classify each changed file by what *kind* of change it represents (new route, changed middleware, new template, altered data model, added/removed source files, test count change, feature shipped/removed, etc.).

Then discover which documentation targets could be stale:

1. **CLAUDE.md** — scan the file's actual section headings and content. For each section, ask: "does the diff touch anything this section describes?" Only flag sections with a plausible connection.
2. **README.md** — the user-facing entry point, and the target most likely to be silently stale, because agents naturally reach for CLAUDE.md and stop there. Check it whenever the diff changes anything a *user* would encounter: a new or removed surface, an install or upgrade step, a new runtime dependency, a CLI flag, a hook or event, a directory that appears in a "project structure" listing. Do not skip it because CLAUDE.md already covers the change — they have different audiences, and CLAUDE.md being current is not evidence that README.md is.
3. **User-facing copy outside the docs** — installer prompts, `--help` text, onboarding strings, and anything else that describes the product to a user in prose. This drifts for exactly the same reason README.md does and is even easier to miss, since it lives in source files the diff may not have touched. Grep for the feature's old description, not just its name.
4. **docs/** — check if any docs describe systems touched by the diff (e.g., an auth spec when auth logic changed). Only read docs that are likely affected — do not scan every file.
5. **Memory index** — read `MEMORY.md` and identify any memory files that track state affected by the diff (feature status, test counts, architectural patterns). Memory file names vary by project — use the index to find them, don't assume names.

Reporting "Docs verified" is a claim about what you actually inspected. If a target above was not opened, it was not verified — say so rather than letting a green summary imply coverage the run did not have.

### 3. Read and compare

For each potentially stale target identified in step 2:

1. Read the specific section (not the whole file — use offset/limit for CLAUDE.md sections).
2. Compare against the diff. Ask: **"Is any statement in this section now factually wrong?"**
3. If yes, note the specific line(s) that need to change and what the correct statement is.
4. If no, skip it — do NOT rewrite sections that are still accurate.

**Critical rule: only edit lines that are now factually wrong.** Do not:
- Rewrite surrounding paragraphs for "flow"
- Add new sections unless a wholly new architectural concept was introduced
- Reorganize or reformat existing content
- Update prose style or wording that is technically correct

### 4. Read and compare — Memory

Read the memory index (`MEMORY.md`) and any memory files identified in step 2 as potentially affected by the changes.

Apply the same rule: **only update facts that are now wrong.** Common updates:
- Test count changed
- Feature status changed (shipped, removed, redesigned)
- New architectural pattern introduced that future conversations need to know

Do NOT create new memory files unless the changes introduced something that is:
- Not derivable from the code or CLAUDE.md
- Relevant to future conversations (not just this one)
- A user preference, project decision, or external reference

### 5. Apply updates

Make all edits using the Edit tool. Prefer surgical `old_string → new_string` replacements over rewriting blocks.

### 6. Commit documentation updates

If any files were changed in steps 3-4, commit them with one Bash call to `commit-run --ship-docs`, naming only the documentation and memory files you updated and passing the message on stdin:

```
commit-run --ship-docs <path>... <<'EOF'
docs(<scope>): sync with <description from the code commit>

Changes:
  <file> — <what was updated and why>
EOF
```

   - Take the scope and description from the code commit's subject (`feat(cli): add --dry-run flag` gives `docs(cli): sync with add --dry-run flag`). If the code commit had no scope, write `docs: sync with …`. If several code commits were pushed, describe the one the docs changes follow from.
   - Keep `sync with` word for word. `--ship-docs` refuses any other subject before it stages anything, token-ledger recognises /ship's docs commit by that phrase, and in a repository with the commit gate installed (`commit-gate install`) git admits /ship's docs commit only under that subject (`lib/commit-format.js`).
   - The subject stays under 70 characters. If it runs over, shorten the description, not the scope.
   - Never include `Co-Authored-By` lines, the same rule /commit follows.

`--ship-docs` runs no build and prints no Cost line: step 8's rollup prices the docs commit. It stages and commits; run nothing else around it. If the worktree isolation guard refuses the call as too complex to verify, write the message to a file and run the same `commit-run` with `< <file>` in place of the heredoc. A refused commit leaves the paths staged: fix the message and run it again with the same paths.

If no files needed updating, skip the commit, not the call: run `ship-run --finish` regardless, since it runs steps 7 and 8 too.

**Run `ship-run --finish`**, with the same `--to-default` as the first call, as one Bash call with the Bash tool's longest timeout (`600000`). Where it runs depends on whether this ship made a docs commit:

- **No docs commit:** run it in the foreground, without `run_in_background`. There is normally nothing to push, so it returns in seconds. Its result is the JSON: go straight to the summary in step 8, with no status line and no output file to read.
- **A docs commit:** run it with `run_in_background: true` and wait for its completion notification, as in step 1, since the push can run the full pre-push check again.

It pushes any commit `HEAD` holds past the target, the docs commit included, the same way as the first call, and reports the same fields. Once that push lands, or there was nothing to push, it adds `staleness` (step 7's output, or `null`) and `ship_cost` (step 8's block, or `null`), so do not run `scripts/staleness.mjs` or `token-ledger ship` yourself. When the push does not land, both are `null` and the ship stays open, its landed pushes kept for the next `--finish`: apply step 1's rules to its outcome, then run `ship-run --finish` again or STOP.

### 7. Staleness nudge

`ship-run --finish`'s `staleness` field is the project's `scripts/staleness.mjs` output, or `null` when there is no such script or it failed or printed nothing. When it is not `null`, append it verbatim to the end of the summary in step 8. Do not reformat, expand, or editorialize it — the whole point is a small, glanceable line, and padding it recreates the noise it exists to avoid.

### 8. Print summary

The `**Ship cost:**` block is `ship-run --finish`'s `ship_cost` field: paste it verbatim, and never compute or adjust the numbers yourself. When it is `null`, omit the block and carry on: the rollup never fails a ship.

Print ONLY the following:

```
**Shipped:** <commit subject line(s) that were pushed>

**Ship cost:** <the `ship_cost` block, verbatim>

**Docs updated:**
  <file> — <what changed>
  <file> — <what changed>

**Docs verified (no changes needed):**
  <file — section name>
```

If no docs were updated, replace the "Docs updated" section with:

```
**Docs verified:** All documentation is current — no updates needed.
```

## Important constraints

- Push failures are fatal — do not proceed to doc updates if push fails
- Never force-push
- Never amend previous commits
- Documentation commits are always separate from code commits
- If CLAUDE.md doesn't exist, skip that target — not the whole propagation step. README.md and user-facing copy are independent targets and are checked regardless
- If memory directory doesn't exist, skip memory propagation
- The bar for "needs updating" is **factual incorrectness**, not stylistic preference
- When updating test counts, get the actual count from the most recent test run output or `npm run test` — do not guess
