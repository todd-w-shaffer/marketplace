# Run board

The board that shows what the sitting dispatcher is running, what waits, and what is stuck.

## Sitting state

hooks/queue-model.ts decides these once a poll, and every card reads its answer.

**Sitting state**:
The one state a live sitting is in at a poll: running, held, stuck, waiting or unqueued. A sitting with none of these has shipped or is not on the board.
_Avoid_: status (status.json's word for the dispatcher's record)

**Running**:
A run of the sitting is live now.

**Stuck**:
The sitting's last ending did not go live and nothing runs or queues it again, or its queued node carries a stop. A stuck sitting that nothing holds is a root.

**Held**:
A stuck root keeps the sitting from launching, directly or through a chain of waits. Being held outranks being stuck.
_Avoid_: blocked (used for the root, not what it holds)

**Waiting**:
Queued and free to launch once its waits clear, including when the dispatcher holds it off a running run that touches the same paths.
_Avoid_: held (for a paths hold)

**Start order**:
The order the dispatcher starts queued entries in: each one queued `first`, then the rest, both by entry number.
_Avoid_: queue order

**Unqueued**:
The sitting's brief is on main and nothing queues it; it is Todd's to queue.

**Root**:
The stuck sitting, or the red deploy run, that a held sitting traces back to. A block on the board is one root and what it holds.

**Waits**:
Every sitting a sitting launches after: those on its brief's `After:` line, the `--after` run the dispatcher names, and the run holding it off shared paths.

**Parent**:
The one sitting a sitting hangs under: of those it waits on in its own tree, the one that sits deepest, which is the one to ship last. Each block is a tree of its own, under its root; everything else is in the queue's tree. A sitting at the top of a tree has none.

**Ring**:
Sittings that wait on each other in a circle, so none can launch. The first of them in start order draws on top and the rest hang under it.

## Names

hooks/run-name.ts holds these. The rules are the launcher's, and tests/run-name.test.ts lists a real name of each form.

**Run name**:
What the launcher calls a brief's run, and what each of the run's files starts with: the brief's file name without `.md`, or a directory brief's directory. `<name>` in these entries, `base` in the code.
_Avoid_: stem (the launcher's word, which carries the log directory and an early savor's `.early`)

**Sitting label**:
What the board calls a sitting: `S1092`, or `#155` for an issue brief. A name that holds no sitting number, a lettered `s50a` included, is its own label.
_Avoid_: sitting id (the launcher's word, which issue briefs have none of)

**Brief key**:
A brief's path as the board looks it up, from `docs/briefs/` on. A directory brief's key is its directory, with no `/README.md`.

## Run records

**Run record**:
What scripts/run-status.mjs derives for one run: its stage, phases, end and launch spans, in `<name>.run.json`. The launcher rewrites it after every progress line it writes.
_Avoid_: status (status.json's word), summary

**Progress file**:
The launcher's own log of a run, `<name>.progress`, a line per step. The run record is derived from it.
_Avoid_: log (the stream-json `<name>.log`)

**Freshness**:
Whether a run record can be drawn: a record older than its progress file missed its last write, and the board does not draw it.

**Print fallback**:
What `run-status.mjs --print <progress> <brief>` prints for a run whose record is missing, stale or of an old shape. It runs once per progress, brief and owner mtime.

**Newer record**:
A record whose version the board does not know. It draws no run, and the board says the record is newer than the board.

**Ending**:
A run that is not running, as the board read it: its progress file's text and mtime, and its record.

**Handoff**:
The file a run's stop writes for the person or split that answers it, `handoff/<name>.md` in the worktree its session entered. The session picks that worktree's name, so the board reads the path the run record names, else the newest file of that name in any worktree. An early savor's handoff carries its run's name, with no `.early`.

**Run store**:
The one reader of run records, for running and ended runs alike. It owns freshness, the print fallback, newer records, and what it keeps between polls, and reads through a port of three operations: list a directory, read a file, run `--print`.

## Timeline

hooks/timeline.ts holds these.

**Launch**:
One time a run took a slot. A run launched again has several, each its own bar on its own slot. status.json's slot fields and the record's launch spans each miss some, so the timeline reads both and matches them by start.
_Avoid_: run (which can hold several launches)

**Launch span**:
A launch as the run record holds it: its slot, start, end and whether it went live. It opens at the `slot:` line, a few seconds after the slot is taken, or as long as a wait on an earlier deploy.

**Fresh relaunch**:
A launch that empties the progress file rather than resuming a handover. The record then holds no span of the brief's earlier launches, and only status.json's finished list does, until a new dispatcher empties it.

## What main holds

hooks/brief-store.ts reads these from `origin/main` as the main checkout last fetched it.

**Listing**:
What `git ls-tree` names under docs/briefs/ and docs/plans/ on `origin/main`, each file with its blob. Everything else here is read from the blobs it names.

**Brief facts**:
What `--print` prints for a brief's text: its mode, epic, waits, what it was split from and its cycle count. The board never parses a brief itself.
_Avoid_: header (the facts without the cycle count)

**Claims registry**:
docs/briefs/sittings.json. An archived claim's record gives the epic its sitting shipped on, what it was split from and when it was archived.

**Last good read**:
What a read of main last gave, which the board draws while that read fails: the listing, a brief's facts, or the text of a plan or the registry. It lasts until a read succeeds or the listing drops the file; a running brief's facts last until it stops running.

**Unread**:
A brief whose facts have never been read. It draws as one with no mode, epic, waits or cycle count.

**Brief store**:
The one reader of what main holds. It owns which blobs are read, how often, what a failed read draws, and what it keeps between polls, and reads through a port of three operations: list main, read a blob, print a brief's facts from its blobs.

## Build loop

hooks/build-loop.ts holds these. The loop is scripts/pageloop.sh in the shootsfilm repo.

**Build loop**:
The loop that builds a page slice by slice, with a sitting per round. The board draws its newest run on one card, live or ended.
_Avoid_: loop alone (the architecture loop, on the hint line and the fix lane)

**Slice**:
One part of the page, with its own design check. The loop works on the newest slice its progress names.

**Round**:
One plan, build, check and review of a slice. It is done once the loop writes its `round:` line.

**Phase**:
What a live build loop is in: building, while a sitting runs and its bar draws at the top of the loop's card, or between sittings, while the loop itself tests, reviews, plans or waits under big numerals. A hung check is between sittings too.
_Avoid_: stage (one step of a round)

**Checks**:
The slice's rows in its design check. The total is the first failing count the slice ever had, across launches; a count that holds `differences` is no count of rows.
_Avoid_: check report (what the main checkout's check runs cost and what fails them)

**Finding**:
A fault a review of the built slice names that the check does not test, with the frame, click row or sentence behind it. Findings have no total: each review can add to them, and the loop works them as it works checks, until none is open.
_Avoid_: check (a row of the design check)

**Opening review**:
The review a relaunch runs before its first plan, of what earlier launches built. The card draws it on the row before round 1.

**Quiet**:
A live check, plan or review whose log was last written QUIET_MS ago or more. It says nothing of why.
_Avoid_: hung

**Hung**:
A live check whose log's last line says a wait `stays open`. Routine, and nothing for Todd to do: the card says it once, on the live step, in its quiet colours.

**Prep**:
Two or more stages a round finished before its plan, re-checks and the opening review, drawn as one step on the joint row.
_Avoid_: opening (the review alone)

**Gone**:
A build loop whose process died with no `finished:` line.

## RECENT

**RECENT**:
The pane's list of the newest finished sittings, at most RECENT_LIMIT (10): each row a sitting live in production, rescued, or a hand run, with its plan cost. hooks/recent.ts makes the rows from what one poll read.
_Avoid_: finished (status.json's list, which empties when the dispatcher restarts)

**Sitting progress file**:
A progress file named `<brief name>.progress` whose name holds `s<number>-`. An early savor's `<brief name>.early.progress` belongs to no run, and `README.progress` and other strays are not sittings'.

**Old progress form**:
The launcher's first name, `kickoff-sitting-636-<slug>.progress`, with no `s` before the number. It counts as a launch of its sitting, so that sitting is no hand run, but it is never a candidate, so RECENT never lists it.

**Candidate**:
A sitting progress file whose sitting is not running. The run store reads the newest RECENT_LIMIT × 2 of them, which leaves room for runs that did not go live.

**RECENT window**:
The candidates the run store reads. It is full when it holds RECENT_LIMIT × 2.
_Avoid_: recent (the pane)

**Window floor**:
The oldest mtime in a full RECENT window. Older progress files go unread, so a hand run archived before the floor is left out too, or it would take the place of a newer launcher run. A window that is not full has no floor.

**Hand run**:
A sitting archived in `sittings.json` with no sitting progress file and no old-form file of its own in the listing: run by hand, never by the launcher. It is placed at its `archived` time, which must be a full UTC second (`2026-12-13T22:38:06Z`), and costs its build's usd from plan-costs.mjs. With no candidate there is no window, and no hand run.

**Rescued**:
A run that stopped, or whose deploy went red, and whose sitting was then archived by hand. RECENT lists it at its stop time with the stopped run's time and cost. Any `archived` string counts, a bare day included.

## Run log

hooks/run-log.ts holds these.

**Run log**:
A run's stream-json `<name>.log`, which the board reads once a poll for the run's newest action and its phase fill.
_Avoid_: progress file (the launcher's own log)

**Action**:
The newest tool call a run made, with when it started.

## Health

hooks/board.ts draws the HEALTH card from what scripts/run-health.mjs prints.

**Leftover**:
A process that outlived its test run, which the health report names by pid, age and command line. The board ends none.

**Lingering**:
A leftover a minute old or more. It gets its own ⚠ row: its short name, its age and its pid, oldest first.
_Avoid_: stuck (a sitting state)

**Settling**:
A leftover under a minute old, likely ending on its own. Every settling leftover shares one dim line with no ⚠.

## Failing

hooks/checks.ts reads what scripts/check-report.mjs prints and words the `failing` card from it.

**Check report**:
What the main checkout's check runs cost and what fails them, as the `failing` card draws it.
_Avoid_: checks (a slice's design-check rows)

**Slow test**:
A test file the check report names because it got slower or was slow from its first push. The report decides which; the card draws its time now beside its old time, or `new`.

## Growing files

hooks/growing-file.ts reads these: each running run's log, and the token ledger.

**Growing file**:
A file that only gains lines while the board reads it. Each poll reads the bytes it gained. One that got shorter was replaced, and is read again from the start.

**Cut line**:
The line a read stopped inside, or one still being written. It waits as bytes until the rest arrives, so only complete lines are folded.

**Fold**:
What a file's complete lines come to, added to poll by poll: a run log's events, or the ledger's spends.
