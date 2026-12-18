# Commit skill

/commit, /ship, the commit gate and the token ledger: how a session's work is committed, pushed and priced.

## Ship

**Ship**:
One /ship run's pushes of a branch: the code push, then `--finish`'s push of the docs commit. A `--finish` that pushes with no ship open is a ship of its own. It is priced once, as one ledger entry, and has none when an earlier ship paid for every commit.

**Target**:
The remote-tracking ref a ship pushes to: the branch's upstream; with none, the remote's default branch when the ship goes straight to it (`--to-default`), else `origin/<branch>`, which the push publishes.
_Avoid_: ship ref, upstream (only one of the three cases)

**Landing**:
A push whose commit the fetch after it finds on the target: the commit the push sent, not the `HEAD` of a checkout another session may have committed in since. Only a landing counts; a push's exit code decides nothing.

**Base**:
The target's sha just before the ship's first landing, as git's own ref-update line for that push reports it. A ship that publishes its branch has none.
_Avoid_: before (ship-run's per-push field), the target's sha at any other moment

**Pushed range**:
The commits a ship's landings carried, oldest first, across the code push and `--finish`'s push. It is what the ledger prices.
_Avoid_: base..HEAD (which also spans commits a rebase pulled in)

**Docs commit**:
The one commit a ship makes itself: step 6's sync of the docs its push made stale, under the subject `docs(<scope>): sync with …` (`lib/commit-format.js`). It goes through `commit-run --ship-docs` alone, which records no cost of its own: the ship's entry prices it, its spend in the ship's overhead. The gate admits it under the ship-docs token.
_Avoid_: docs sync (the step, not the commit)

**Open ship**:
A ship of this session and branch whose first push has run and whose cost is not yet recorded. It stays open across a refused push and a rerun, and closes when the ledger records its cost. One checkout can hold several, each its owner's alone. One whose session never finishes it is dropped 60 days after it opened, when any ship next opens.

**Owner**:
The session and branch, in one worktree, that a ship belongs to. Only its owner lands on it, prices it or closes it (`lib/ship.js`'s `shipOf`).

**Marker**:
The record of an open ship: its target, base and pushed range, one file per ship in `~/.claude/token-ledger-ship-markers.d/`. Ships older code opened are in `~/.claude/token-ledger-ship-markers.json`, one per worktree; they are still read and closed there, and none is added. Only `lib/ship.js` reads or writes it.

**Unrecorded ship**:
An open ship whose marker holds no pushed range: one an older ship-run or token-ledger opened. Its range is reconstructed: the marker's base to HEAD, less any commit another open ship recorded or an earlier ship already paid for. A ship whose ship-run was stopped between its push and its record is ranged the same way.

## Gate

**Push grant**:
The commit gate's `<session>.ship` token: permission for the session's pushes, from a /ship call until a prompt arrives with none of the session's ships open in the repository, so a message typed mid-ship does not end it. The docs commit's ship-docs token lasts as long. It is a permission, not a ship's state: a grant outlives a ship that closed, until the next prompt.
_Avoid_: open ship, ship token (as a name for the state)

**Command classifier**:
lib/command.js's `denial(command, room)`: why a Bash command is denied, read from the command's text alone, or null. It is all of the guard's policy; the guard adds only where it runs (a gated repository) and where the push grant is read (`room`, asked for a push alone). It is pure and takes microseconds, so the guard runs it first and starts git only for a command it would deny.
Every denial needs one of its **words** (`WORDS`), so a command that names none is allowed before any check runs. `git` is not a word: each git check needs its verb or key (`commit`, `push`, `hooksPath`), so `git status` passes. scripts/gated keeps the same words as shell patterns and starts Node only for a command that names one, since Node's start costs more than the classifier; a test holds the two lists equal.

**Readable command**:
The command as the classifier reads it: each backslash-newline deleted, as the shell deletes it, each heredoc body dropped, and each quoted string that holds whitespace emptied, so a commit message may name what the guard denies. A quoted word with no whitespace stays, so a quoted flag is still read, but a separator inside it starts no command: `grep -E 'a|ship-run'` runs no push. A double-quoted word with `$(` or a backtick keeps its separators, since the shell runs a command there.

**Push**:
To the guard, a Bash call that pushes: `git push` behind any path and git's own options, `npm run push:checked`, or `ship-run` where a command starts. run-board's push line is a different question, whether a run reached its push stage, read from the launcher's progress lines: it counts `push:checked` and `ship-run` only. The difference is a rule, not drift.
