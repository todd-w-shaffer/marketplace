'use strict';

// What a ship is, in one place: its target, and the marker that records an open
// ship. ship-run and token-ledger both ask this module; neither reads the
// marker file itself. GLOSSARY.md defines the terms.
//
// Every git call runs in `cwd`, the caller's working tree, and returns null on
// failure: a ship's bookkeeping never throws over a missing ref.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

/** The marker file, read from the environment on each call so a test can point it elsewhere. */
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

function readMarkers() {
  try { return JSON.parse(fs.readFileSync(markersFile(), 'utf8')); } catch { return {}; }
}

/** Writes the whole file through a rename, so a reader never sees half of it. */
function writeMarkers(m) {
  const file = markersFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(m, null, 2));
  fs.renameSync(tmp, file);
}

/** The marker of `repo`'s open ship, whoever opened it; null when none. */
function markerOf(repo) {
  return readMarkers()[repo] || null;
}

/** `repo`'s open ship when `session` opened it on `branch`; null otherwise. */
function openShip(repo, session, branch) {
  const m = markerOf(repo);
  return m && m.session === session && m.branch === branch ? m : null;
}

/**
 * Opens `repo`'s ship to `target` (findTarget's), recorded: its base is the target's sha for now, and its pushed
 * range starts empty. Each landing then records itself (recordLanding).
 */
function begin(repo, session, branch, target, cwd = repo) {
  const markers = readMarkers();
  markers[repo] = {
    ref: target.ref,
    base: gitOut(['rev-parse', '--verify', '--quiet', `refs/remotes/${target.ref}`], cwd),
    branch,
    session,
    ts: new Date().toISOString(),
    pushed: [],
  };
  writeMarkers(markers);
  return markers[repo];
}

/** Whether `marker` holds a pushed range; one without is an unrecorded ship. */
function isRecorded(marker) {
  return Boolean(marker) && Array.isArray(marker.pushed);
}

/**
 * Records a landing on `repo`'s recorded open ship: the first landing's `before`, git's own pre-push sha (null for a
 * published branch), becomes the base, and `shas`, oldest first, join the pushed range. An unrecorded ship stays so.
 */
function recordLanding(repo, before, shas) {
  const markers = readMarkers();
  const m = markers[repo];
  if (!isRecorded(m)) return null;
  if (!m.pushed.length) m.base = before;
  for (const sha of shas) if (!m.pushed.includes(sha)) m.pushed.push(sha);
  writeMarkers(markers);
  return m;
}

/**
 * `repo`'s pushed range, `{before, commits}` with commits oldest first, or null when there is no base to measure
 * from. A recorded ship with a landing answers from its marker. Otherwise the unrecorded rule: the marker's base,
 * else, when a push moved the target to HEAD, the target's previous sha from its reflog; then every commit from there
 * to HEAD, which can reach back over commits a pull --rebase brought in.
 */
function pushedRange(repo, cwd = repo) {
  const m = markerOf(repo);
  if (isRecorded(m) && m.pushed.length) return { before: m.base, commits: [...m.pushed] };
  const head = gitOut(['rev-parse', 'HEAD'], cwd);
  const ref = (m && m.ref) || unrecordedTargetRef(cwd);
  const moved = ref && gitOut(['rev-parse', ref], cwd) === head ? gitOut(['rev-parse', `${ref}@{1}`], cwd) : null;
  const before = (m && m.base) || moved;
  if (!before || !head) return null;
  const out = gitOut(['rev-list', '--reverse', `${before}..${head}`], cwd);
  return { before, commits: out ? out.split('\n') : [] };
}

/** Opens an unrecorded ship of `repo`: its target by the unrecorded rule, and that target's sha now as its base. */
function beginUnrecorded(repo, session, cwd = repo) {
  const ref = unrecordedTargetRef(cwd);
  const markers = readMarkers();
  markers[repo] = {
    ref,
    base: ref ? gitOut(['rev-parse', ref], cwd) : null,
    branch: gitOut(['rev-parse', '--abbrev-ref', 'HEAD'], cwd),
    session,
    ts: new Date().toISOString(),
  };
  writeMarkers(markers);
  return markers[repo];
}

/** Closes `repo`'s open ship, if any. */
function close(repo) {
  const markers = readMarkers();
  if (!(repo in markers)) return;
  delete markers[repo];
  writeMarkers(markers);
}

module.exports = {
  markersFile, upstreamRemote, findTarget, unrecordedTargetRef,
  markerOf, openShip, begin, beginUnrecorded, isRecorded, recordLanding, pushedRange, close,
};
