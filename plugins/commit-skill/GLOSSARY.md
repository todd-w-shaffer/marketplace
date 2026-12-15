# Commit skill

/commit, /ship, the commit gate and the token ledger: how a session's work is committed, pushed and priced.

## Ship

**Ship**:
One /ship run's pushes of a branch: the code push, then `--finish`'s push of the docs commit. It is priced once, as one ledger entry.

**Target**:
The remote-tracking ref a ship pushes to: the branch's upstream; with none, the remote's default branch when the ship goes straight to it (`--to-default`), else `origin/<branch>`, which the push publishes.
_Avoid_: ship ref, upstream (only one of the three cases)

**Landing**:
A push whose HEAD the fetch after it finds on the target. Only a landing counts; a push's exit code decides nothing.

**Base**:
The target's sha just before the ship's first landing, as git's own ref-update line for that push reports it. A ship that publishes its branch has none.
_Avoid_: before (ship-run's per-push field), the target's sha at any other moment

**Pushed range**:
The commits a ship's landings carried, oldest first, across the code push and `--finish`'s push. It is what the ledger prices.
_Avoid_: base..HEAD (which also spans commits a rebase pulled in)

**Open ship**:
A ship of this session and branch whose first push has run and whose cost is not yet recorded. It stays open across a refused push and a rerun, and closes when the ledger records its cost.

**Marker**:
The record of an open ship: its target, base and pushed range, one per worktree in `~/.claude/token-ledger-ship-markers.json`. Only `lib/ship.js` reads or writes it.

**Unrecorded ship**:
An open ship whose marker holds no pushed range: one opened by `token-ledger ship-begin` or by a token-ledger older than `lib/ship.js`. Its range is reconstructed: the marker's base to HEAD, else the target's reflog, less any commit an earlier ship already paid for.

## Gate

**Push grant**:
The commit gate's `<session>.ship` token: permission for the session's pushes, from a /ship call until the next prompt. It is a permission, not a ship's state: a ship stays open after its grant ends at the next prompt, and a grant outlives a ship that closed.
_Avoid_: open ship, ship token (as a name for the state)
