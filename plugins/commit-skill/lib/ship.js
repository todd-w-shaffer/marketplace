'use strict';

// What a ship is, in one place: its target, and the marker that records an open
// ship. ship-run and token-ledger both ask this module; neither reads a marker
// itself. GLOSSARY.md defines the terms.
//
// Every git call runs in `cwd`, the caller's working tree, and returns null on
// failure, and a marker that cannot be written is said on stderr: a ship's
// bookkeeping never throws, so it never stops a push or loses its report.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { createHash } = require('crypto');

/** The markers file of older code, read from the environment on each call so a test can point it elsewhere. */
function markersFile() {
  return process.env.TOKEN_LEDGER_MARKERS || path.join(os.homedir(), '.claude', 'token-ledger-ship-markers.json');
}

/** git's trimmed stdout, or null when it fails. */
function gitOut(args, cwd) {
  const r = spawnSync('git', ['-c', 'color.ui=never', ...args],
    { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  return r.status === 0 ? r.stdout.trim() : null;
}

// ---------- target ----------

/** The remote the branch's upstream lives on, else origin. */
function upstreamRemote(branch, cwd) {
  return gitOut(['config', `branch.${branch}.remote`], cwd) || 'origin';
}

/**
 * The target and how to push to it, `{kind, remote, ref, branch}`, or `{error}`: the branch's upstream; with none,
 * the remote's default branch under `toDefault` (origin/HEAD, else origin/main, else origin/master); otherwise
 * origin/<branch>, which the push publishes.
 */
function findTarget(branch, toDefault, cwd) {
  const upstream = gitOut(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], cwd);
  if (upstream) {
    const remote = upstreamRemote(branch, cwd);
    const merge = (gitOut(['config', `branch.${branch}.merge`], cwd) || `refs/heads/${branch}`).replace(/^refs\/heads\//, '');
    return { kind: 'upstream', remote, ref: upstream, branch: merge };
  }
  const remote = 'origin';
  if (toDefault) {
    const head = gitOut(['symbolic-ref', '-q', `refs/remotes/${remote}/HEAD`], cwd);
    let name = head ? head.replace(`refs/remotes/${remote}/`, '') : null;
    if (!name) name = ['main', 'master'].find((b) => gitOut(['rev-parse', '--verify', '--quiet', `refs/remotes/${remote}/${b}`], cwd));
    if (!name) return { error: `${remote} has no default branch; run git remote set-head ${remote} -a` };
    return { kind: 'default', remote, ref: `${remote}/${name}`, branch: name };
  }
  return { kind: 'new', remote, ref: `${remote}/${branch}`, branch };
}

/**
 * An unrecorded ship's target ref, for a caller that does not know whether the ship goes to the default branch:
 * the branch's upstream, else origin/HEAD, else origin/main or origin/master.
 */
function unrecordedTargetRef(cwd) {
  return gitOut(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], cwd)
    || gitOut(['rev-parse', '--abbrev-ref', 'origin/HEAD'], cwd)
    || ['origin/main', 'origin/master'].find((r) => gitOut(['rev-parse', '--verify', '--quiet', r], cwd)) || null;
}

// ---------- marker ----------
//
// Each open ship is a file of its own, named by its owner, in a directory
// beside the markers file. Two ships never write one file, so neither can lose
// the other's. The markers file is where older code kept one ship per repo:
// its ships are still found and closed, and none is added.

/** The directory of open ships: the markers file's path with `.d` for `.json`. */
function shipsDir() {
  return `${markersFile().replace(/\.json$/, '')}.d`;
}

/** The JSON object `file` holds, or null. */
function readObject(file) {
  let m = null;
  try { m = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* none */ }
  return m && typeof m === 'object' && !Array.isArray(m) ? m : null;
}

/**
 * Writes `file` through a rename, so a reader never sees half of it. Answers whether it was written; a failure leaves
 * the file as it was and is said on stderr.
 */
function writeObject(file, value) {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
    fs.renameSync(tmp, file);
    return true;
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* never made */ }
    process.stderr.write(`ship marker not written: ${e.message}\n`);
    return false;
  }
}

/** Every open ship in `repo`, whoever's: its file's marker, and the older one the markers file holds. */
function markersIn(repo) {
  let names = [];
  try { names = fs.readdirSync(shipsDir()).filter((f) => f.endsWith('.json')); } catch { /* none yet */ }
  const own = names.map((f) => readObject(path.join(shipsDir(), f))).filter((m) => m && m.repo === repo);
  const old = (readObject(markersFile()) || {})[repo];
  return old && !own.some((m) => m.session === old.session && m.branch === old.branch) ? [...own, old] : own;
}

/** The marker of the ship last opened in `repo`, whoever opened it; null when none is open. */
function markerOf(repo) {
  return markersIn(repo).sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts)).at(-1) || null;
}

/** Whether `marker` holds a pushed range; one without is an unrecorded ship. */
function isRecorded(marker) {
  return Boolean(marker) && Array.isArray(marker.pushed);
}

/**
 * The ship of one owner, `session` on `branch` in `repo`, open or not. Nothing it does reads or changes another
 * owner's. With no session there is no owner: it is never open, and nothing is recorded. git runs in `cwd`.
 */
function shipOf(repo, session, branch, cwd = repo) {
  const name = createHash('sha256').update([repo, branch, session].join('\0')).digest('hex').slice(0, 32);
  const file = path.join(shipsDir(), `${name}.json`);
  const mine = (m) => Boolean(m && session && m.session === session && m.branch === branch);

  /** The open ship's marker, or null. */
  function marker() {
    const m = readObject(file);
    if (mine(m)) return m;
    const old = (readObject(markersFile()) || {})[repo];
    return mine(old) ? old : null;
  }

  /**
   * Opens the ship to `target` (findTarget's), recorded: its base is the target's sha for now, and its pushed range
   * starts empty. Each landing then records itself (land). Answers the marker, or null when it was not written.
   */
  function begin(target) {
    if (!session) return null;
    const m = {
      repo,
      ref: target.ref,
      base: gitOut(['rev-parse', '--verify', '--quiet', `refs/remotes/${target.ref}`], cwd),
      branch,
      session,
      ts: new Date().toISOString(),
      pushed: [],
    };
    return writeObject(file, m) ? m : null;
  }

  /**
   * Records a landing on the open ship: the first landing's `before`, git's own pre-push sha (null for a published
   * branch), becomes the base, and `shas`, oldest first, join the pushed range. An unrecorded ship stays so. Null when
   * nothing was recorded.
   */
  function land(before, shas) {
    const m = marker();
    if (!isRecorded(m)) return null;
    if (!m.pushed.length) m.base = before;
    for (const sha of shas) if (!m.pushed.includes(sha)) m.pushed.push(sha);
    return writeObject(file, { repo, ...m }) ? m : null;
  }

  /**
   * The pushed range, `{before, commits}` with commits oldest first, or null when there is no base to measure from. A
   * ship with a landing answers from its marker. Otherwise, the rule of an unrecorded ship and of one whose ship-run
   * was stopped before it could record: the marker's base, else, when a push moved the target to HEAD, the target's
   * previous sha from its reflog; then every commit from there to HEAD that no other open ship in the repo recorded.
   * That can reach back over commits a pull --rebase brought in.
   */
  function range() {
    const m = marker();
    if (isRecorded(m) && m.pushed.length) return { before: m.base, commits: [...m.pushed] };
    const head = gitOut(['rev-parse', 'HEAD'], cwd);
    const ref = (m && m.ref) || unrecordedTargetRef(cwd);
    const moved = ref && gitOut(['rev-parse', ref], cwd) === head ? gitOut(['rev-parse', `${ref}@{1}`], cwd) : null;
    const before = (m && m.base) || moved;
    if (!before || !head) return null;
    const out = gitOut(['rev-list', '--reverse', `${before}..${head}`], cwd);
    const theirs = new Set(markersIn(repo).flatMap((o) => o.pushed || []));
    return { before, commits: (out ? out.split('\n') : []).filter((sha) => !theirs.has(sha)) };
  }

  /** Closes the ship, if it is open. */
  function close() {
    if (!marker()) return;
    try { fs.unlinkSync(file); } catch (e) {
      if (e.code !== 'ENOENT') process.stderr.write(`ship marker not removed: ${e.message}\n`);
    }
    const old = readObject(markersFile());
    if (!old || !mine(old[repo])) return;
    delete old[repo];
    writeObject(markersFile(), old);
  }

  return { marker, begin, land, range, close };
}

module.exports = {
  markersFile, upstreamRemote, findTarget, unrecordedTargetRef, markerOf, isRecorded, shipOf,
};
