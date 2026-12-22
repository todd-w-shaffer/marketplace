# run-board

A Claude Code mod that shows the shoots.film autopilot runs beside the chat. It reads the files the
dispatcher writes and never starts a model turn, so it costs no tokens.

- **Hint line.** The end of the dim line under the prompt shows each running sitting with its stage
  as a one-cell-per-phase bar, the phase in flight and how long it has run, then
  how many briefs wait (a stopped node is a block, not a wait), `◇ N` for those whose status.json `next` is `you` while there is one, and the cost so
  far: `● S393 ⣿⣤⣀⣀⣀⣀⡇ c2 1h12m │ ○ 3 │ ◇ 1 │ $12.22`. The `◇ N` is plain, in the line's dim grey.
  While something is wrong with the machine, the line starts with the worst problem (see **Health**). It is empty when
  nothing is wrong, runs or waits.
- **Health.** The pane opens on a HEALTH card while something is wrong with the machine the builds run on, one line per
  problem, worst first, and has no card while nothing is:

  ```
  ⚠ file events not arriving · run: sudo kill 341
  ⏸ S9001 build waiting 4m for file events
  ⚠ S9001 build 34m · past this week's bar, 16m
  ⚠ dispatch.sh run · 7h11m · 54673
  ⚠ serve.mjs dev · 5m · 23003
  3 test leftovers · 57288 57564 57566
  ```

  The board draws what `node <main>/scripts/run-health.mjs` prints and measures nothing itself: that script's header
  states each part. A leftover, a process that outlived its test run, a minute old or more lingers: it gets its own yellow
  `⚠` row, oldest first, with its script's base name and first argument, its age in whole minutes, which counts up as
  the board redraws, and its pid. A narrow pane drops the pid first, then cuts the name, and always keeps the age.
  Leftovers under a minute old are settling, likely ending on their own: they share one dim line with no `⚠`.
  Leftovers show in the pane alone, and settling ones alone leave the card's border grey. A part the script could not read, a run that fails, and a version
  the board does not know draw one dim `health unknown`, in the pane alone, so a failed read never looks like health. The
  board asks while a run is live, while `~/.coolant/queue/` holds a ticket (`<number>.json`), and while the log directory
  holds a `run-health.wait.<pid>` file: at once, then every 30 seconds, one read at a time, and no poll waits for it. Once it stops asking it drops the
  last answer. A main checkout with no script draws nothing. The board ends no process.
- **Progress bar.** Each run's card has a braille block per phase of its run record's `phases`, in the record's order: step 0's `savor` when the run has one,
  each cycle, then `⋮` where session 2 takes over, simplify, the xhigh review, the ship and the archive. The record is
  `<sources.log_dir>/<name>.run.json`, found by name as a finished run's is, and `scripts/run-status.mjs` in the
  shoots.film repo owns it: its header states each field and when each phase closes, and the board shows the record's
  `stage`, `phases` and `phase_since` as written. A block is a full `⣿` run in green when done, a
  peach block in flight filled to how far the phase has come (see **Phase fill**), and a grey `⣀` baseline to come, and the bar ends in a `⡇` cap. The lane's name is a
  pill on the raised surface, in the lane's colour (pink epic, teal fix). A record of a version the board does not
  know draws no bar, and the card reads `the record is newer than the board`. A run with no record the board can read
  draws what `node <main>/scripts/run-status.mjs --print <progress> <brief>` prints for it, once per key (the progress
  file's mtime, the brief's path and mtime, and `run-status.mjs`'s mtime), and with neither it draws from status.json
  alone, its stage `starting`. A record older than its progress file missed its last write, so a running run draws
  through `--print` too, as a finished one does. Under the bar, the phase line reads `committing · Bash: Run the focused check`: the
  stage when it adds to the phase (the bar's lit label names the phase), and the newest tool call (for a command with no description, the sentence the session said with it or since, else the command without its leading `cd`), with a timer such as `1:35` once it has run 30 seconds. Both come from the run's stream-json `.log`, in the same read
  as the phase fill below, so the newest call is found however much of the log came after it. A poll that cannot read
  the log draws neither the call nor the fill.
- **Phase fill.** The block in flight fills left to right, each cell climbing `⣀⣤⣶⣿`, from the run's stream-json `.log`:
  `LOG_MARKS` pulls a few short marks from a line (tool calls and their first input field, Skill args, `task_started`,
  `task_progress` and `task_notification`, tool results, the parent id that nests an agent's calls), and the board keeps the
  events they make, the newest `LOG_EVENTS_KEPT` of them.
  The board reads each log once, in 3 MiB chunks, then only the bytes past where it stopped, and matches in JS, so a
  poll over a log that has not grown reads nothing. A line still being written waits for the next poll. A log that shrank, or a
  run with a new pid, is read again from the start. A poll that cannot read the log draws no fill, and the next one that can misses nothing.
  Each phase opens at its skill call and passes checkpoints: a cycle its first edit, a build and its commit; the savor and
  simplify first fill by how many of their agents are back; the xhigh review at its forked task's end, then a fix and its commit;
  the ship at its `/ship`'s end; the archive at its commit and its push. Between checkpoints the fill creeps toward the next one
  with each tool call, agents' calls included, and never reaches it, so a long step still moves but claims nothing it has not
  passed. A live block never fills and never steps backwards. When the log cannot be read the block shows one step.
- **Time in phase.** Each clock sits beside what it times. A live card's header carries its run's clock alone, then
  its cost: `15m · $10.63`. The time in the phase in flight rides on the bar's lit label, `cycle 2 9m` or `savor 3m`,
  drawn whole from its block's left edge over the labels of the phases after it, which drop while covered; a label that
  would pass the bar's `⡇` cap ends at the cap and covers the labels before it instead. The label row never wraps. The
  clock starts at the record's `phase_since`. It is peach, the lit label's colour, and red once it passes that phase's median
  over RECENT. Every cycle is one sample of the cycle median; a phase no recent run timed has no median and stays peach.
- **The architecture loop.** While `scripts/archloop.sh` holds its lock, a card and the hint line show the loop's stage,
  `◐ loop review p1 14m`, and a fix run that is one of the loop's landings is tagged
  `(loop)`. The loop's spend counts toward the cost in flight.
- **The build loop.** One card for the newest run of `scripts/pageloop.sh`, which builds a page slice by slice, a
  sitting per round. It stays after the loop ends, and puts nothing on the hint line. Its header reads the loop's
  clock and its cost, `1h32m · $34.64`. A live loop is in one of two phases:
  - **Building**: the sitting's bar and its newest action draw at the top of the loop's card, under the header, through
    the one function that draws a run's rows; its own card keeps its header line alone, tagged `(build loop)`. A
    sitting whose record is newer than the board, or whose launcher is gone, draws that line there instead. A sitting
    with no record has no phases, so the loop's card draws nothing for it and its own card stays whole.
  - **Between sittings**: big numerals. A check shows its tests done, how many fail, the minutes left at its own pace, a
    tall bar and the last test to end; a plan or review shows its minutes and its newest tool call.
    Each of these lines has a timer once it has stood 30 seconds. The loop counts as one in the header's running.

  Loud colour marks only what needs you: a loop that stopped or is gone draws a red border. Building, between sittings
  and a hung check draw the quiet grey border. A hung check is routine and asks nothing of you: it draws as
  between sittings, its line in plain words, `waiting for #step-code to be visible · 4 timers hold the page`.

  Then stand the whole page and the slice's rounds:

  ```
  slice 1 of 5                                     30 of 200 checks · 15%
  ⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⡇⣀⣀⣀ ⣀⣀⣀⣀⣀ ⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀ ⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀⣀ ⣀
  ahead  labels 12 · search 60 · basket 88 · till

  shelf                                             nothing waits on you
  checks    ⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣀⣀⣀⣀⣀⣀⣀⣀⣀  30 of 40 closed  10 left
  findings  ⣿⣿⣀                                   2 of 3 fixed      1 left

       round                             closed  found  fixed   time  cost
    1  oak planks                             1     +2      ·  1h20m   $25
    2  brass hooks                           29     +1      2  1h54m   $36
  ▸ 3  planning                               ·      ·      ·     6m    $1
     └─● plan 6m   ○ build ~1h10m   ○ check ~4m   ○ review ~15m
  ```

  Each block of the page's bar is a slice, as wide as its checks. A slice that only runs the others' checks again has no
  number. Slices the loop was not launched with read `after this launch`. A list that wraps splits into even lines.

  The slice's two lines say where it stands, one cell a check or a finding on both, shrunk together when the longer
  would not fit. The checks' total is the first failing count the slice ever had, so the line keeps its length and
  fills. Findings, the faults a review names that the check does not test, have no total: each review adds to them, so
  that line grows, and `↑` marks it when the newest review found more than it fixed. Each round's row says what that
  round did, under its brief's name: the checks it closed, and the findings its review found and fixed, blank when
  the review could not be read. A relaunch opens on a `before round 1` row: what earlier launches closed, and the
  review it ran before its first plan. The counts move only when a round ends.
  The joint row holds the round in flight: stages done with their time, the live one with its own clock,
  `build S9102 1h15m`, red past its guess, and those to come with a guess after a `~`: the median of earlier rounds,
  the last round's time for a check, since a check slows as rows pass, or nothing with no earlier round. Where the row
  has no room it drops the guesses but the next one, then the done stages' times, then the last guess, then the done
  stages, never the live clock. Two or more stages done before the round's plan, re-checks and the opening review,
  fold into one, `● prep 25m`. A check, plan or review whose
  log has been silent for 5 minutes reads `quiet 6m`. Only a check log whose last line says a wait `stays open` is
  hung: the live step reads `check hung 12m`, the one place the card says it, its clock red past the last check's time
  as any stage's past its guess. The numerals' line says what it waits on in plain words, and the probe's own line
  follows the stages, dim. A line the board cannot read in plain words shows once, as written. A question the loop parked that blocks shows whole in red and counts in the header's
  yours; one whose `item` is empty blocks nothing, and those draw nothing until there are more than three, then one
  yellow line, `◇ 4 more block nothing  dispatch.sh mine lists them`. An answered question leaves both counts and
  draws one dim line, `✓ answered: <its first words>`, under those that wait; a folded card draws none. While the round's build step is open, the
  loop's cost and the round's add the running sitting's spend, the figure its own card shows; once the loop logs the
  build's end (`autopilot: … exited`, or `waited:` for a build it waited on), its own line counts the build and the
  run's spend is no longer added. The exit line's figure counts this launch's sessions, so the total can move a little
  when the build exits. A loop that ended shows `finished` or `stopped` with its reason, and one whose
  process died shows `gone` with the last line it logged. Past five rounds the oldest fold into one row, and under 60
  cells one bar takes the place of the steps.
- **Header.** The pane opens on a card in the design language of coolant's thermo dashboard: `autopilot`,
  the dispatcher's state and the local time (`date +%z` gives the offset, since the engine gives a mod no
  time zone), then three figures drawn as 3-by-7 dot numerals in braille, running, queued (less the stopped nodes) and yours (the queued
  records whose `next` is `you`, and the build loop's parked questions that block, in red), each in its section's colour and grey at zero. Each figure sits right-aligned over a thin dim rule as wide
  as the tile, with its label under the rule in plain lowercase grey (other surfaces than the terminal draw the label at
  caption size). The cost in flight stays on the hint line. One line under the figures is a spend sparkline: a bar
  per local day for the last 14 days, `▁` to `█`, today's peach, a day with spend grey and an empty day faint, then
  `$568 today · $7.1k 14d`, today's spend and the 14 days', a figure of $1,000 or more after rounding to a tenth of
  a thousand reading `$N.Nk`. Each spend falls in the local day of its time, in the `date +%z` offset (UTC when it
  does not parse), and a spend after now in none. The bars scale to the second-highest day, the 90th percentile by
  nearest rank, so one runaway day tops out and the rest keep their shape; with under two days of spend they scale
  to the highest. The figures keep their width and the bars give way first. The line is absent when the ledger
  cannot be read. It reads
  from `~/.claude/token-ledger.jsonl` (each commit's `cost.usd` and each ship's `overhead.usd`,
  across every project). The ledger outgrows one 4 MiB read, so the board reads it once in 3 MiB chunks,
  then only the bytes past where it stopped; a file that shrank is read again from the start, and a read that
  fails costs no spend, since the next one goes on from what arrived.
- **`/board`** opens a pane with a rounded card per slot that holds a run: its progress bar, phase line,
  time and cost. A free slot has no card. Then EPICS, drawn when a live brief has an `Epic:` line: one row per
  epic, `design system  ■■□□□□  1/6  ● S693 running`. The label is the plan epic's title, from the `### E2: design
  system` heading of `docs/plans/<plan>.md` on `origin/main`, the plan being the part of `dashboard/E2` before the
  last `/` and the heading's id the part after it, matched exactly; a plan file or heading that is missing leaves
  the raw `Epic:` value. Each sitting is a cell: a green `■` shipped (each claim in `docs/briefs/sittings.json`
  whose record's `epic` names the epic), a peach `■` running and a faint `□` to come (each brief on `origin/main`
  whose `Epic:` line names it, a running one kept after its archive), a sitting in both counting once, as shipped.
  Labels pad to the widest label up to a cap, and give way first on a narrow pane so the cells and the state keep
  their room; a cut label ends in `…`, and a cut row of cells starts with one, its shipped cells giving way
  first so every running and to-come cell shows. Then `shipped/total`,
  and where the next sitting stands: `● S693 running` in peach, `blocked at S684` in red, `‖ held` in yellow,
  `queued` or `on deck` (a brief nothing queues). Epics go by their lowest sitting still to come. Below them comes the queue as a tree of who waits on whom: each
  running run that something waits on is a root, and each node hangs under the running sitting or node
  it waits on that sits deepest in the tree, on a solid blue joint (`└─`). An entry waits on the sittings on its
  brief's `After:` line and, when the dispatcher queued it with `--after`, the run its `after` cause names as
  `waits_on`, each once. A node is a queued entry,
  or a brief on `origin/main` in `docs/briefs/` that no run holds and the queue does not list; roots
  and siblings go in the order the dispatcher starts them, each entry queued `first` and then the rest, both by
  entry number, and a `first` one reads `first` after its name; the unqueued briefs follow the entries, by
  sitting. A row's note names only
  the waits the tree does not draw: each running, queued, unqueued or held sitting it waits on other than its
  parent (`after S396`), so a row with no other wait has no note. An entry that needs nothing in the tree is a root of
  its own under the dispatcher's reason (`a free slot`). An unqueued brief draws a text `◇` on a grey joint, and
  its note ends in `not queued`, or `needs a decision pass` for a brief with no Mode line or whose facts
  have never been read: `└─◇ S396 board-yours  after S394 · not queued`. One that needs nothing in the tree is a root after the
  free roots, by sitting. Nodes in a ring of `After:` lines draw under the ring's first in that
  order, which stands where it would with no wait, in the queue and in a block alike. One held only because a running run touches the same
  paths hangs under that run on a dashed yellow joint (`└┄`): the hold lifts when that run lands, and orders
  nothing after. When the board does not show that run running, the entry is a root that reads `held · S518`
  in yellow. After the free and
  unqueued roots comes each block that holds a chain, in BLOCKED's order: the stuck sitting in yellow, `‖ S684
  home-gallery-sections  blocked ↑ · holds 8`, and under it every brief it holds on a yellow `‖`, queued or not,
  each under the sitting on its `After:` line that sits deepest in the block. A held brief draws only there; one
  that nothing queues is Todd's to queue, a text `◇` noted `not queued`.
  A row is Todd's when status.json's `next` for it is not `machine`: it draws `◇` in place of `○` or `‖`, and
  the `◇` and the id share one colour, text for `waiting`, yellow for `soon`, red for `you`. A `next` the board
  does not know draws a text `◇` whose note leads with the value as written; a record with no `next` is the
  machine's. Rails and joints keep their colours, so a held chain stays yellow under a `◇`. A stopped node (a
  queued record with a `stop`) is a block whose kind is its `stop`, and its row is a red `◇` that reads
  `blocked ↑`, with ` · holds N` when it holds something; it draws once, as that block, and is Todd's whatever its
  `next` says. With no ending, its BLOCKED face has no strip and its why is the node's `reason`, as it is for a `stop`
  the board does not know. It counts in no waiting figure, and the timeline projects neither it nor what waits on it.
  A `needs` cause holds nothing; an `after` cause is read through its waits, the `After:` lines and its `waits_on`, so an entry behind a stopped
  node is a hold under it. The card draws while it has a row. The `After:` lines come from `origin/main`, read with the briefs.
  A queue row whose brief was split reads `split ×2`: the briefs on `origin/main` whose `Split from:` line names it,
  and the archived claims in `docs/briefs/sittings.json` whose `split_from` list does, each child once.
  Each queue row ends in a box pinned to its right edge: a square per cycle the brief plans, or a dim
  `·` with no cycle headings, in a slot as wide as the most cycles, then the projected build cost, `~$23`,
  right-aligned. The squares are blue queued, yellow held, peach for a running brief's cycles done or under way and
  grey for the rest and for an unqueued brief. The cost is the median cost per cycle of
  RECENT's runs times the brief's cycles: each run's cost over the highest `cycle k` its `/commit` lines name, among
  runs with both. It reads `~$?` when the cycles or the median are unknown, and dim yellow on a held row. The box is
  one width across the queue, so the costs end in one column; the row's note sits between the name
  and the box and gives way first.
  The TIMELINE sits under BLOCKED and above the running cards: a lane per dispatcher slot (`slot 1` to the highest slot the board sees), then `you` and
  `held`, over a window from 8h before now to 6h after, under even-hour labels (`2p`, `12a`) and with a peach
  now-line. It draws in braille, 2 dots a cell. A bar is `⣿` cells in its colour with its last dot column blank:
  green for a run that went live, red for one that stopped, and the run in flight green to now and peach to its
  start plus RECENT's median. Queued entries (blue) and unqueued `**Mode: autopilot.**` briefs (mauve) follow as projected bars, the
  entries in the queue's order: each takes the slot where it can start soonest, no earlier than the projected end of each sitting it waits on.
  Idle slot time is a faint `⣀` track. A sitting's last two digits sit inside its bar, mantle on the bar's colour, where
  it fits, else beside it, else on a row under the lane, and an ended run's digits stay left of the now-line; a bar clipped at the window start reads `◂ 77`. A run's slot comes from status.json's
  `slot`, `slot_taken` and `slot_released`, else from each of its record's `launch_spans`, so a run the finished
  list dropped keeps its slot; a span the record leaves open on a run that is not running ends at the progress
  file's mtime; a run that names no slot goes
  on the lowest slot free over its span. `you` is a red bar from the oldest decision stop's finish to now,
  `S684 ? 19m`, with `+N` for each other one. `held` is a dashed yellow strip from now, `3 held · ~3h12m`: every
  sitting a stuck root holds, through a `cause` or an `After:` line, at the median each (see GLOSSARY.md). With no median there are no
  projected bars and `held` reads its count alone.
  Under the queue, RECENT: the last 10 sittings live in production, newest first, one ledger row each: a green `●`,
  the sitting and its whole name where the pane is wide enough, then its time, a six-cell phase split (savor
  lavender, cycles green with simplify and the xhigh review, ship blue, with a legend in the card head), the cost in
  whole dollars, the plan cost, and how long ago it ended (`14m`, `5h`, `3d`). The split is the record's
  `phase_split` rounded to six cells by largest remainder, so a relaunch's wait counts nowhere; a record with no
  split draws the grey `⣀` baseline, and the phase medians read its `phase_ms`. The plan cost is dim, `+$6`, what
  `scripts/plan-costs.mjs` prints for the sitting, `+—` when it prints none, bright when it passes the build's cost,
  and absent when the script cannot be read. A run over twice the median draws its time in peach. Under a rule, a totals row reads `10 live in 12h ·
  median 1h04m`: the count of every listed run and the oldest one's age, then the median time, the total time under
  the time column, the total cost, bold, under the cost column, and `+ $81 plan`. The median and the time read only
  runs with minutes; the cost sums the unrounded costs, then rounds,
  so it can differ from the rows' sum. A stop and a `shipped; deploy failed` run are left
  out: they belong to BLOCKED, unless the sitting's claim in `docs/briefs/sittings.json` records an `archived` time: a run
  finished by hand after it stopped reads `rescued`, with the stopped run's time and cost. A claim archived at a full
  `YYYY-MM-DDTHH:MM:SSZ` time with no progress file for its sitting is a sitting run by hand: it reads `hand` in the
  time column, draws no phase split, costs its `build` dollars, ages from its archive time, and counts in the totals
  row's run count. Once the newest progress files fill the window RECENT reads, a hand run older than the window's
  oldest is left out. RECENT comes from each sitting's record,
  `<sources.log_dir>/<name>.run.json`, whose `end` is its latest outcome, so it survives a dispatcher restart, which
  empties status.json's finished list. A run with no record the board can read draws what `--print` prints for it,
  and a record with no `end` draws in neither RECENT nor BLOCKED. A record older than its progress file
  missed its last write, so the run draws through `--print`. A run whose record is a version the board does not
  know draws no row, and one line under the header names it: `S761: the record is newer than the board`.
  `/board` again closes it.
- **BLOCKED.** A red-bordered card above the timeline and the running cards, drawn only when something is stuck: one block per root cause,
  the one that holds the most first. A sitting is stuck when its last `finished:` line is not live, nothing runs or
  queues it, and its brief is still on `origin/main`, or it is a red deploy (`shipped; deploy failed`) with no live
  run after it, whose run's latest attempt did not pass. Each block shows a kind tag by who acts (`? you` a decision, `÷ plan` a split, `✗ code` a red
  deploy, `! run` anything else), a headline (a decision quotes the handoff's `**Question:**` or `**Question for Todd:**` line, read from
  the handoff the run record names, else the newest `handoff/<name>.md` in any worktree of the main checkout), one line of why, a pipeline strip (savor, cycles, push, staging,
  prod) marking where it broke, one line naming the chain it holds (`holds 8 ‖ S685 → S686 → S698 +5, drawn in
  the queue ↓`: the first three in the queue's order), and one `next` line. The why-line states the handoff's
  `**Stop:**` number in words from the stop table in `hooks/board.ts`, which copies `docs/briefs/rules/autopilot.md`
  § "Stop only for these" (`savor found a failed premise · nothing pushed · 19m · $13.12`); two numbers join with
  `and`, a number off the table reads `stop N` after the stop words, or after the stage where it broke when the line
  names no known number, and a handoff with no stop line keeps that stage. After the cost come the plan cost and
  which launch stopped, where each exists: `$13.12 +$11.36 plan · 1st launch`, the launch count the
  record's `launches`. A split leaves out stop 7, which its
  headline says; a broken run with no stop line reads the launcher's outcome sentence. The kind is
  status.json's `finished[].kind` when it is not null, else the record's `end.kind`, and a red deploy's run is the
  record's `end.deploy_run`. A queued
  entry is held by status.json's `queued[].cause`; a dispatcher that writes no `cause` key is read through the
  `After:` lines instead. A brief held upstream is a line under its cause, never a block of its own, and never
  appears in the tree as unqueued. A red deploy's strip reads its latest attempt with `gh run view`: once for a run older than the
  newest live run, and again each minute for one that still blocks, so a re-run that passes clears its block.
- **Failing.** After the running cards, a card shows what fails the checks, how long they take, and which test files are
  flaky, got slower and cost the most push time. At 50 columns:

  ```
  f: ▾ failing
                              5 days     30 days
  attic-ceiling           1h32m x 27  4h52m x 90
  lamp-read-only  S9001     48m x 03        ·
  + no file                    3h10m      11h13m

  how long · median
                        24 hours  5 days 30 days
  cycle, focused            1:26    1:50    1:38
  push, no tool tests     0 runs    3:39    2:54

  flaky runs · last 5 days
  x 05 page-lantern

  slower tests · last 5 days
  harbour-rounds-contract       7:46    was 5:18
  lantern-unstick-contract      5:25         new

  most push time               each run    total
  harbour-tide-contract            3:38    3h50m
  red-lantern                         ·       2m
  ```

  The board draws what `node <main>/scripts/check-report.mjs` prints and works nothing out itself: that script's header
  states each part. A row is a test file by its bare name, or a command that went red before the tests ran, with the
  minutes its red runs took and how many there were. It draws the report's first five rows of the last 5 days, most
  fails first, then those of the first three of the last 30 days not drawn yet. A `·` says that window's rows do not
  hold it. A row whose windows name one branch between them names its sitting, or the branch when it holds none. On a
  narrow pane the sitting gives way first, then a file's start or a command's end, and no figure is cut.

  Under the flaky runs come the report's first four tests that got slower, each with its time now in yellow and its old
  time, or `new` for one that was slow from its first push, then the five that cost the most push time, each with its time
  now and its total over the last 5 days. A `·` there is a file that no push that passed has timed. One `unknown` stands for
  both sections when the report's part on slow tests could not be read.

  The board runs the script in the background when a ledger (`push-timings.jsonl` or `cycle-timings.jsonl` in the main
  checkout's common git directory) changes size, when the script's mtime moves and when the local day changes, one read
  at a time, and no poll waits for it. The last answer stays until the next one. When the git directory, a listing or `date`
  cannot be read, nothing runs. A report from an earlier local day names it: `failing · from Oct 30`. A run that fails
  and text that is not a report draw one dim `unknown`, and a version the board does not know `unknown · newer report`;
  the board asks again when one of those changes. A part the script could not read draws its own `unknown`. A main
  checkout with no script has no card. The card shows in the pane alone and raises no toast.
- **Folding.** The headers of blocked, epics, queued, timeline, recent, failing and the build loop are Buttons on `b`, `e`, `q`, `t`,
  `r`, `f` and `l` (with the pane focused). The epics, the timeline, failing and the build loop start open and never fold themselves; folded, epics
  keeps `design system 1/3 · nav 0/7`, failing its first row's name and count, `attic-ceiling x 27`, and the queue `3 waiting · 2 not queued · holds 8`. The folded build loop keeps
  its header, its summary after the slice (`16 left · round 3 · build S9102`, cut from its tail before the clock and
  the cost), the sitting's rows, and what waits on you: its questions. A hung check's summary ends `check hung`. A folded card keeps a one-line summary. The loop's `left` adds the slice's checks and open findings while either is left; once both are done, or while the
  findings cannot be read, it says the checks closed instead, `40 of 40 checks`. A fold set by hand is kept in `$.store` across sessions;
  otherwise recent folds itself while BLOCKED shows.
- **Colours.** The pane paints in Catppuccin Macchiato, from the `F` table in `hooks/register.tsx`: the pane
  on base, each section in a card on mantle (the timeline, the lanes, failing, the epics, the queue, recent), green done, peach in flight, surface grey to come and unqueued, lavender headings,
  blue queued, mauve for an unqueued brief's projected bar, yellow for a block's chain in the queue, a Todd node's `◇` and id in text, yellow or red by its `next`, and peach
  for a recent run over twice the median. The colours are fixed hex values and do not follow the terminal theme; the
  pane's ground is set when it opens, so a change shows after `/board` closes and opens again. The hint
  line is plain text and takes none.
- **Toast.** A run that finishes while the session is open raises a toast with its outcome. File events that stop arriving
  raise one toast, and one more when they arrive again.

Every 5 seconds it reads `~/Library/Logs/shootsfilm-autopilot/status.json` (written by
`scripts/dispatch.sh` in the shoots.film repo), each running sitting's record, and runs `ps`
to check that the dispatcher and each run are alive. A run whose process is gone without a finished
line shows as `launcher gone`. A run whose `<name>.limit` marker is in status.json's `log_dir` waits on the usage limit:
its phase line reads `waiting on limit` in yellow, and the hint line `‖ S393 waiting on limit 1h12m`. Every other path comes from status.json's `sources`: `main`, the shoots.film
checkout, and `archloop_log_dir`, the loop's log directory. A status.json that is missing, or whose `sources` is
missing or malformed, draws only `status.json names no sources`, and one of a version the board does not know draws
only `status.json is newer than the board`.

For the unqueued briefs, the cycle squares and EPICS it runs `git ls-tree -r origin/main docs/briefs/ docs/plans/` in
the main checkout and reads `sittings.json` and each plan with `git cat-file`, once per blob. A brief's mode,
`Epic:`, `After:`, `Split from:` and cycle count are what the main checkout's `scripts/run-status.mjs` prints for
it: its blobs, `README.md`'s first, piped into `node scripts/run-status.mjs --print /dev/null /dev/stdin` under
`set -o pipefail`, once per blob shas and owner mtime. A read that fails draws what it last gave, and is asked
again on the next poll: a brief its last facts, a plan or the registry its last text, and a listing that fails or
takes over five seconds the last listing, against what runs and queues now. A brief never read draws as one with no
mode yet, noted `needs a decision pass`, with no count.
Each sitting's plan and build cost is what `node scripts/plan-costs.mjs ~/.claude/token-ledger.jsonl` prints, a
`plan` and a `build` object of `S<n>` keys, run in the main checkout once per ledger size and `origin/main` sha;
when it fails or prints another shape, RECENT draws no plan cell, no plan total and no hand-run cost, and the spend
line still draws. It never fetches: a push from any worktree of the checkout
moves `origin/main`, and a brief pushed from another machine shows after the next fetch.

For the loop it reads `<archloop_log_dir>/.lock/pid`, and lists the newest run directory
(`<UTC date>-<HHMM>`) and its `p<n>/` pass directories. The loop's `progress` file logs a stage only when it
exits, so the stage in flight is the newest session log or landing output: `p1/review.log` reads as
`review p1`, `p1/verify-01.log` as `verify 01`, `p1/plan-01.log` as `plan 01`, `p1/plan-01.autopilot` as
`landing 01`. It never reads a session log, which can pass the 4 MiB read cap.

For the build loop it reads the folder `shootsfilm-pageloop` beside `archloop_log_dir`: `.lock/pid`, `answered.json`
(the answers no landed sitting has settled, matched on slice and question, since one can be newer than the parked file), each run
directory's `progress`, and the newest real run's `findings-<slice>.json`, each `review-<n>.json` with the
`findings-<n>.json` it was given, highest `parked-<n>.json`, file times, the
live check's test lines and last line, and the live plan's or review's log, read as a running run's is, through a reader
of its own: the whole log once, then only what it gained. The slices a launch was given come from its process's command line. A run that closed no round and is not live, such as a dry run, is skipped. The page's
slices are `BUILD_SLICES` in `<main>/scripts/lib/your-page-clicks.mjs`, and their checks the titles
`your-page-titles.mjs` gives the rows of `<main>/docs/your-page-clicks.md`, read with `node` once per mtimes. A file that is
missing costs its own part of the card, and a line still being written waits for the next poll. The header of
`scripts/pageloop.sh` states each file and line.

## Install

```bash
claude plugin install run-board@todd-w-shaffer
```

## Develop

```bash
claude plugin validate plugins/run-board
claude plugin test plugins/run-board
```
