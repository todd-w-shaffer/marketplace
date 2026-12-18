## Launch mode

Launch mode is the full savor, run on the tree the spec will change, at the start of the run that implements it.
It runs Phases 1, 2 and 2b as a full savor does, and differs in three ways:

1. **It never asks.** It makes no `AskUserQuestion` call. A question the lead would put to the user goes into
   the `lead` scratch file, and the Phase 3 agent classifies it.
2. **The lead edits nothing in the spec, and judges no finding.** The session that implements the spec does not
   judge its own spec's findings. In Phase 1, each fix the staleness check or the repo checks doc tells the lead to
   make in the spec goes into the `lead` scratch file, one numbered finding per fix, instead of into the spec.
   Each reviewer's prompt names that file as claims the lead already knows are stale, so no reviewer spends
   turns finding them again.
3. **Phase 3 runs in one fresh agent**, with § The `premise fails` class, in `launch-findings.md`.

**The findings file must not exist when the run starts.** If it does, state that the path is taken and stop, so
an old table can never pass for this run's.

### The handoff to the Phase 3 agent

Make a new, empty scratch directory for this run (under the session's scratchpad if it has one, else a new
temporary directory), so no file from an earlier run is read as this run's. Write `lead.md` there before the
reviewers launch. Each Phase 2 and 2b reviewer's prompt ends with: `Write your full answer to
<directory>/<name>.md with the Write tool, never a heredoc or another Bash command, then reply with that
path only.` The names are `systems`, `integration`,
`testing-strategy`, `historical`, and each persona's name in lowercase with every run of other characters as one
hyphen (`reliability-failure-modes-reviewer`). When every reviewer returns, create an empty file for any reviewer
whose file does not exist. Do not summarise, merge or filter an answer.

Then launch one fresh agent, in the same working tree, with no worktree isolation, because it edits the spec in
place, and with no `model`, so it runs on the session's own model. Give it the spec path, the repo's checks doc path (or `none`), the checks report's path, the findings file
path, the path of this skill's directory, the scratch files' paths, the list of reviewers that ran, the reviewers
skipped with the reason (`testing strategy: no test plan`), and this brief:

> Read the files the Phase 3 agent's row of the reader table names: `synthesis.md`, `launch-findings.md` and
> `rules.md` in the skill directory at the path given, and `product-critique.md` there when a finding would add a
> decision. Read the repo's checks doc. Apply § Phase 3 to the spec at the path given, with
> the reviewers' files as the findings; a reviewer's file name is its tag. Do not apply a `premise fails` fix.
> Then run the size check the checks doc names, if it names one. If nothing stops the run, set the status line
> to the wording the checks doc names for launch mode, if it names one. Write the findings table to the findings
> file. Answer with the summary § Launch mode's summary states, and nothing else. Ask the user nothing. Do not commit.

The lead prints the agent's summary as it is. If the agent returns nothing, or the findings file does not exist
after it returns, the lead prints the stop block `Stop: agent failed — the Phase 3 agent wrote no findings file.`
with the paths of the spec and the scratch directory in place of a question and options, then the summary line
`Stop: agent failed`, and stops. The spec may hold part of the agent's edits.

### The delta pass

Launch mode given `<since sha>` and `<spec sha>` reviews only what changed since an earlier savor of this
spec, a full savor at planning or a launch savor. `<since sha>` is the base that savor ran at. `<spec sha>` is the commit that holds the spec as that savor
left it. The caller supplies both; the skill reads neither from the spec.

1. **Run Phase 1 whole**: the staleness check and the repo checks, as launch mode does.
2. **Check the pair and build two deltas in one call:** `bash <this skill's directory>/scripts/delta.sh <since sha>
   <spec sha> <spec> <scratch directory> <path>...`, as its own Bash call, from the repository. The paths are the
   ones the repo checks report names, or every path the spec names in backticks when there is no report. The
   script's header states the checks and the two files. It writes `spec-delta.diff`, the spec's diff since
   `<spec sha>` with each hunk that changes only the status line left out, because the caller rewrites that line
   on every relaunch, and `code-delta.diff`, the paths' diff since `<since sha>` with the spec left out. It prints
   each file's changed-line count. When it prints `full pass: <check>` and exits 3, run the full launch pass
   instead, and the summary's `Delta:` line says which check failed.
3. **Read the deltas** at those two paths.
4. **Both deltas empty: no reviewer runs.** Write the findings file with the header and no rows, set the status
   line as launch mode does, and print the summary. No Phase 3 agent runs.
5. **Otherwise, launch the reviewers the deltas call for, in one message.** Systems and integration always run. Testing strategy
   runs when either delta touches the spec's test plan or a test file. The historical reviewer runs only when the
   code delta is not empty. Pick personas from § Phase 2b's guide by what the deltas touch, not by the whole spec.
   Each prompt carries both delta paths and this line: `Judge what these deltas change, and what they break in the
   rest of the spec. The rest of the spec was savored at <since sha>; do not review it again.`
6. **Phase 3 runs in one fresh agent**, as § The handoff to the Phase 3 agent states, with `premise fails` and the
   stop unchanged. Give it the two delta paths beside the reviewers' files, and both shas, which it copies into
   the summary's `Delta:` line as given.
