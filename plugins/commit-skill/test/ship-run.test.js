'use strict';

// Drives bin/ship-run against a bare origin made in the sandbox: the target,
// the push, the outcome decided by fetch, the rebase and transport retries,
// the open ship's marker and --finish.
//
// Run: node --test plugins/commit-skill/test/ship-run.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { PATH_ENV, SESSION, run, sandbox, which } = require('./gate-sandbox');
const ship = require('../lib/ship');
const { openMarker } = require('./cases');

const BIN = path.join(__dirname, '..', 'bin', 'ship-run');
const REAL_GIT = which('git');

function setup(t, opts) {
  const sb = sandbox(t);
  const repo = sb.clone('work', opts);
  const env = {
    TOKEN_LEDGER_FILE: path.join(sb.root, 'ledger.jsonl'),
    TOKEN_LEDGER_MARKERS: path.join(sb.root, 'markers.json'),
    CLAUDE_CODE_SESSION_ID: SESSION,
    GIT_TERMINAL_PROMPT: '0',
    SHIP_RUN_BACKOFF_MS: '0',
    // npm in a fresh HOME checks for its own update and builds a cache: skip both, so a loaded run stays in time.
    npm_config_update_notifier: 'false',
    npm_config_cache: path.join(sb.root, 'npm-cache'),
  };
  const shipRun = (args = [], { bin = BIN, cwd = repo, session, env: extra = {} } = {}) => {
    if (session) extra = { ...extra, CLAUDE_CODE_SESSION_ID: session };
    const r = run(bin, args, { cwd, timeout: 30000, env: sb.envWith({ ...env, ...extra }) });
    let json = null;
    try { json = JSON.parse(r.stdout); } catch { /* usage errors print no JSON */ }
    return { ...r, json };
  };
  const write = (name, text = `${name}\n`, cwd = repo) => {
    fs.mkdirSync(path.dirname(path.join(cwd, name)), { recursive: true });
    fs.writeFileSync(path.join(cwd, name), text);
  };
  const commit = (name, text, cwd = repo) => {
    write(name, text, cwd);
    sb.git(cwd, 'add', name);
    sb.git(cwd, 'commit', '-q', '-m', `add ${name}`);
    return sb.git(cwd, 'rev-parse', 'HEAD');
  };
  const remoteSha = (branch = 'main') => sb.git(path.join(sb.root, 'origin.git'), 'rev-parse', branch);
  /** The repo's open ship, read from this sandbox's markers. */
  const marker = () => {
    process.env.TOKEN_LEDGER_MARKERS = env.TOKEN_LEDGER_MARKERS;
    return openMarker(repo);
  };
  /** A teammate's push: another clone commits `name` and pushes it to main. */
  const teammate = (name, text) => {
    const other = path.join(sb.root, 'teammate');
    if (!fs.existsSync(other)) sb.clone('teammate');
    else sb.git(other, 'pull', '-q', '--rebase');
    commit(name, text, other);
    sb.git(other, 'push', '-q', 'origin', 'HEAD:main');
  };
  /** A package.json committed with `scripts`. */
  const pkg = (scripts) => commit('package.json', JSON.stringify({ name: 'x', scripts }));
  const hook = (body) => {
    const file = path.join(repo, '.git', 'hooks', 'pre-push');
    fs.writeFileSync(file, `#!/bin/sh\n${body}\n`);
    fs.chmodSync(file, 0o755);
  };
  /**
   * A `git` first on PATH, so npm's children inherit it too, that runs real git by absolute path. `onPush` is
   * shell run for the `push` subcommand, read after any `-c` pairs, with `$n` its 1-based count.
   */
  const gitShim = (onPush) => {
    const dir = path.join(sb.root, 'shim');
    fs.mkdirSync(dir, { recursive: true });
    const count = path.join(sb.root, 'push-count');
    fs.writeFileSync(path.join(dir, 'git'), `#!/bin/sh
sub=""; skip=0
for a in "$@"; do
  if [ $skip = 1 ]; then skip=0; continue; fi
  case "$a" in -c) skip=1 ;; -*) ;; *) sub="$a"; break ;; esac
done
if [ "$sub" = push ]; then
  n=$(( $(cat '${count}' 2>/dev/null || echo 0) + 1 )); echo $n > '${count}'
  ${onPush}
fi
exec '${REAL_GIT}' "$@"
`);
    fs.chmodSync(path.join(dir, 'git'), 0o755);
    return { PATH: `${dir}:${PATH_ENV}` };
  };
  return { sb, repo, shipRun, write, commit, remoteSha, marker, teammate, pkg, hook, gitShim, env };
}

test('lands a clean branch and reports its commits, push lines and untracked files', (t) => {
  const { repo, sb, shipRun, write, commit, remoteSha } = setup(t);
  const before = sb.git(repo, 'rev-parse', 'origin/main');
  const a = commit('a.txt');
  const b = commit('b.txt');
  write('scratch.txt');
  const r = shipRun();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.json.outcome, 'landed');
  assert.equal(r.json.target, 'origin/main');
  assert.equal(r.json.before, before);
  assert.deepEqual(r.json.commits, [{ sha: a, subject: 'add a.txt' }, { sha: b, subject: 'add b.txt' }]);
  assert.deepEqual(r.json.untracked, ['scratch.txt']);
  assert.deepEqual(r.json.changed, [{ status: 'A', path: 'a.txt' }, { status: 'A', path: 'b.txt' }]);
  assert.deepEqual(r.json.retries, { rebase: 0, transport: 0 });
  assert.match(r.json.push_lines[0], /^ {3}[0-9a-f]+\.\.[0-9a-f]+ {2}HEAD -> main$/);
  assert.equal(r.json.output_tail, undefined);
  assert.equal(remoteSha(), b);
});

test('an empty range is nothing to push', (t) => {
  const { shipRun } = setup(t);
  const r = shipRun();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.json.outcome, 'nothing-to-push');
});

test('a tracked change refuses before any fetch', (t) => {
  const { repo, sb, shipRun, write, commit, teammate } = setup(t);
  commit('a.txt');
  teammate('t.txt');
  const seen = sb.git(repo, 'rev-parse', 'origin/main');
  write('README', 'changed\n');
  const r = shipRun();
  assert.equal(r.status, 2);
  assert.deepEqual(r.json, { outcome: 'dirty', files: ['README'], next: 'run /commit first' });
  assert.equal(sb.git(repo, 'rev-parse', 'origin/main'), seen, 'ship-run fetched');
});

test('a rebase left in progress refuses', (t) => {
  const { repo, shipRun, commit } = setup(t);
  commit('a.txt');
  fs.mkdirSync(path.join(repo, '.git', 'rebase-merge'));
  const r = shipRun();
  assert.equal(r.status, 2);
  assert.equal(r.json.outcome, 'dirty');
});

test('a rebase stopped on a conflict names the rebase, not /commit', (t) => {
  const { repo, sb, shipRun, commit, teammate } = setup(t);
  commit('f.txt', 'mine\n');
  teammate('f.txt', 'theirs\n');
  sb.git(repo, 'fetch', '-q');
  assert.notEqual(run('git', ['rebase', 'origin/main'], { cwd: repo, env: sb.env }).status, 0);
  const r = shipRun();
  assert.equal(r.status, 2);
  assert.equal(r.json.outcome, 'dirty');
  assert.match(r.json.next, /rebase is in progress/);
});

test('a pre-push hook refusal is refused, with its words', (t) => {
  const { shipRun, commit, hook, remoteSha } = setup(t);
  const seed = remoteSha();
  commit('a.txt');
  hook('echo "suite: 3 tests failed" >&2; exit 1');
  const r = shipRun();
  assert.equal(r.status, 1);
  assert.equal(r.json.outcome, 'refused');
  assert.match(r.json.output_tail, /suite: 3 tests failed/);
  assert.equal(remoteSha(), seed);
});

test('a hook that prints a transport word in its own output is refused, not retried', (t) => {
  const { shipRun, commit, hook } = setup(t);
  commit('a.txt');
  hook('echo "test said: RPC failed in fixture" >&2; exit 1');
  const r = shipRun();
  assert.equal(r.status, 1);
  assert.equal(r.json.outcome, 'refused');
  assert.equal(r.json.retries.transport, 0);
});

test('a push that exits 0 but moves nothing is refused: the fetch decides', (t) => {
  const { shipRun, commit, gitShim } = setup(t);
  commit('a.txt');
  const r = shipRun([], { env: gitShim('exit 0') });
  assert.equal(r.status, 1, r.stdout);
  assert.equal(r.json.outcome, 'refused');
});

test('with check:push, a moved remote rebases once, reruns the check and lands', (t) => {
  const { repo, shipRun, commit, pkg, teammate, remoteSha } = setup(t);
  pkg({ 'check:push': 'echo x >> .git/checks' });
  const mine = commit('a.txt');
  teammate('t.txt');
  const r = shipRun();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.json.outcome, 'landed');
  assert.equal(r.json.retries.rebase, 1);
  assert.equal(fs.readFileSync(path.join(repo, '.git', 'checks'), 'utf8'), 'x\nx\n');
  assert.notEqual(remoteSha(), mine, 'the rebase rewrote the sha');
  assert.deepEqual(r.json.commits.map((c) => c.subject), ['add package.json', 'add a.txt']);
});

test('with check:push, a conflicting remote answers conflict and aborts the rebase', (t) => {
  const { repo, sb, shipRun, commit, pkg, teammate } = setup(t);
  pkg({ 'check:push': 'true' });
  const head = commit('a.txt', 'mine\n');
  teammate('a.txt', 'theirs\n');
  const r = shipRun();
  assert.equal(r.status, 1, r.stdout);
  assert.equal(r.json.outcome, 'conflict');
  assert.match(r.json.output_tail, /a\.txt/);
  assert.equal(fs.existsSync(path.join(repo, '.git', 'rebase-merge')), false);
  assert.equal(sb.git(repo, 'rev-parse', 'HEAD'), head);
});

test('with no check to rerun, a moved remote is refused without a rebase', (t) => {
  const { repo, sb, shipRun, commit, teammate } = setup(t);
  const head = commit('a.txt');
  teammate('t.txt');
  const r = shipRun();
  assert.equal(r.status, 1, r.stdout);
  assert.equal(r.json.outcome, 'refused');
  assert.equal(r.json.retries.rebase, 0);
  assert.match(r.json.output_tail, /rebase and re-check/);
  assert.equal(sb.git(repo, 'rev-parse', 'HEAD'), head);
});

test('a failing check:push is refused and pushes nothing', (t) => {
  const { shipRun, commit, pkg, remoteSha } = setup(t);
  const seed = remoteSha();
  pkg({ 'check:push': 'echo "lint: 2 errors" >&2; exit 1' });
  commit('a.txt');
  const r = shipRun();
  assert.equal(r.status, 1);
  assert.equal(r.json.outcome, 'refused');
  assert.match(r.json.output_tail, /lint: 2 errors/);
  assert.equal(remoteSha(), seed);
});

test("push:checked's stopped rebase answers conflict", (t) => {
  const { shipRun, pkg } = setup(t);
  pkg({ 'push:checked': "echo \"pre-push: rebasing main onto the remote's main (abc1234) stopped; conflicts in: a.txt. main is back.\" >&2; exit 1" });
  const r = shipRun();
  assert.equal(r.status, 1, r.stdout);
  assert.equal(r.json.outcome, 'conflict');
});

test('push:checked runs in place of the push', (t) => {
  const { repo, shipRun, pkg, remoteSha } = setup(t);
  const head = pkg({ 'push:checked': 'touch .git/checked-ran && git push' });
  const r = shipRun();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.json.outcome, 'landed');
  assert.ok(fs.existsSync(path.join(repo, '.git', 'checked-ran')));
  assert.equal(remoteSha(), head);
});

test('transport failures retry with a larger post buffer, and land', (t) => {
  const { sb, shipRun, commit, gitShim, remoteSha } = setup(t);
  const head = commit('a.txt');
  const seen = path.join(sb.root, 'post-buffer');
  const r = shipRun([], { env: gitShim(`echo "$n $GIT_CONFIG_KEY_0=$GIT_CONFIG_VALUE_0" >> '${seen}'
  if [ $n -le 2 ]; then echo "error: RPC failed; curl 56 Recv failure: Connection reset by peer" >&2; exit 1; fi`) });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.json.outcome, 'landed');
  assert.equal(r.json.retries.transport, 2);
  assert.equal(fs.readFileSync(seen, 'utf8'), '1 =\n2 http.postBuffer=157286400\n3 http.postBuffer=157286400\n');
  assert.equal(remoteSha(), head);
});

test('a transport failure on every attempt answers transport after 3 retries', (t) => {
  const { shipRun, commit, gitShim } = setup(t);
  commit('a.txt');
  const r = shipRun([], { env: gitShim('echo "fatal: the remote end hung up unexpectedly" >&2; exit 128') });
  assert.equal(r.status, 1);
  assert.equal(r.json.outcome, 'transport');
  assert.equal(r.json.retries.transport, 3);
});

test('--to-default targets the remote default branch from a branch with no upstream', (t) => {
  const { repo, sb, shipRun, commit, remoteSha } = setup(t);
  sb.git(repo, 'checkout', '-q', '-b', 'work');
  const head = commit('a.txt');
  const r = shipRun(['--to-default']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.json.target, 'origin/main');
  assert.equal(remoteSha(), head);
});

test('a branch with no upstream and no --to-default publishes itself', (t) => {
  const { repo, sb, shipRun, commit, remoteSha } = setup(t);
  sb.git(repo, 'checkout', '-q', '-b', 'feature');
  const head = commit('a.txt');
  const r = shipRun();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.json.target, 'origin/feature');
  assert.equal(r.json.before, null);
  assert.deepEqual(r.json.commits.map((c) => c.sha), [head]);
  assert.equal(remoteSha('feature'), head);
  assert.equal(sb.git(repo, 'rev-parse', '--abbrev-ref', '@{u}'), 'origin/feature');
});

test('--to-default with no default branch to find exits 2 naming set-head', (t) => {
  const { repo, sb, shipRun, commit } = setup(t, { branch: 'trunk' });
  // git 2.48 and later recreate origin/HEAD on fetch unless told not to.
  sb.git(repo, 'config', 'remote.origin.followRemoteHEAD', 'never');
  sb.git(repo, 'remote', 'set-head', 'origin', '-d');
  sb.git(repo, 'checkout', '-q', '-b', 'work');
  commit('a.txt');
  const r = shipRun(['--to-default']);
  assert.equal(r.status, 2, r.stdout);
  assert.match(r.stderr, /git remote set-head origin -a/);
});

test('a refused run then a landed one keeps the ship the first run opened', (t) => {
  const { shipRun, commit, hook, marker } = setup(t);
  commit('a.txt');
  hook('exit 1');
  assert.equal(shipRun().json.outcome, 'refused');
  const first = marker();
  assert.ok(first, 'the refused run opened no ship');
  hook('exit 0');
  const r = shipRun();
  assert.equal(r.json.outcome, 'landed', r.stdout);
  // The same ship, now with its landing recorded.
  assert.deepEqual(marker(), { ...first, pushed: r.json.commits.map((c) => c.sha) });
});

test('a rerun after a landed push, the ship still open, answers landed', (t) => {
  const { repo, sb, shipRun, commit } = setup(t);
  const before = sb.git(repo, 'rev-parse', 'origin/main');
  const head = commit('a.txt');
  assert.equal(shipRun().json.outcome, 'landed');
  const r = shipRun();
  assert.equal(r.status, 0, r.stdout);
  assert.equal(r.json.outcome, 'landed');
  assert.equal(r.json.before, before);
  assert.deepEqual(r.json.commits.map((c) => c.sha), [head]);
});

test('a landing records its base and commits, oldest first, in the open ship', (t) => {
  const { repo, sb, shipRun, commit, marker } = setup(t);
  const before = sb.git(repo, 'rev-parse', 'origin/main');
  const a = commit('a.txt');
  const b = commit('b.txt');
  assert.equal(shipRun().json.outcome, 'landed');
  assert.equal(marker().base, before);
  assert.deepEqual(marker().pushed, [a, b]);
  assert.equal(marker().ref, 'origin/main');
  const r = shipRun();
  assert.equal(r.json.outcome, 'landed', 'a rerun reports the recorded landing');
  assert.deepEqual(r.json.commits, [{ sha: a, subject: 'add a.txt' }, { sha: b, subject: 'add b.txt' }]);
  assert.equal(r.json.before, before);
});

test('a rebased landing records git\'s pre-push sha as the base, and none of the commits the rebase pulled in', (t) => {
  const { sb, shipRun, commit, pkg, teammate, marker, remoteSha } = setup(t);
  pkg({ 'check:push': 'true' });
  commit('a.txt');
  teammate('t.txt');
  const theirs = remoteSha();
  const r = shipRun();
  assert.equal(r.json.outcome, 'landed', r.stdout);
  assert.equal(marker().base, theirs);
  assert.deepEqual(marker().pushed, r.json.commits.map((c) => c.sha));
  assert.equal(marker().pushed.length, 2, 'package.json and a.txt, rebased');
  assert.equal(sb.git(path.join(sb.root, 'teammate'), 'rev-parse', 'HEAD'), theirs);
});

/**
 * A `git` first on PATH, as gitShim's, that commits `name` in the checkout, as another session would, at the first
 * `when`: 'after-push', once the first push has finished and before the fetch that follows it, or 'in-push', once the
 * push has landed and before it exits.
 */
function otherSession(sb, repo, gitShim, when, name = 'theirs.txt') {
  const git = `'${REAL_GIT}' -C '${repo}'`;
  const theirs = `echo x > '${repo}/${name}'; ${git} add ${name}; ${git} commit -q -m 'add ${name}'`;
  const env = gitShim(when === 'in-push'
    ? `if [ $n = 1 ]; then '${REAL_GIT}' "$@"; rc=$?; ${theirs}; exit $rc; fi`
    : `if [ $n = 1 ]; then '${REAL_GIT}' "$@"; rc=$?; touch '${sb.root}/pushed'; exit $rc; fi`);
  if (when === 'after-push') {
    const shim = path.join(sb.root, 'shim', 'git');
    const body = fs.readFileSync(shim, 'utf8');
    fs.writeFileSync(shim, body.replace(/^exec /m,
      () => `if [ "$sub" = fetch ] && [ -f '${sb.root}/pushed' ]; then rm '${sb.root}/pushed'; ${theirs}; fi\nexec `));
  }
  return env;
}

test('a commit another session makes after the push is not reported, recorded or diffed as landed', (t) => {
  const { repo, sb, shipRun, commit, marker, remoteSha, gitShim } = setup(t);
  const mine = commit('a.txt');
  const r = shipRun([], { env: otherSession(sb, repo, gitShim, 'after-push') });
  assert.notEqual(sb.git(repo, 'rev-parse', 'HEAD'), mine, 'the other session never committed');
  assert.equal(remoteSha(), mine);
  assert.equal(r.json.outcome, 'landed', r.stdout);
  assert.deepEqual(r.json.commits.map((c) => c.sha), [mine]);
  assert.deepEqual(r.json.changed, [{ status: 'A', path: 'a.txt' }]);
  assert.deepEqual(marker().pushed, [mine]);
});

test('a push that lands while another session commits is landed, not refused', (t) => {
  const { repo, sb, shipRun, commit, marker, remoteSha, gitShim } = setup(t);
  const before = remoteSha();
  const mine = commit('a.txt');
  const r = shipRun([], { env: otherSession(sb, repo, gitShim, 'in-push') });
  assert.notEqual(sb.git(repo, 'rev-parse', 'HEAD'), mine, 'the other session never committed');
  assert.equal(remoteSha(), mine);
  assert.equal(r.json.outcome, 'landed', r.stdout);
  assert.equal(r.json.before, before);
  assert.deepEqual(r.json.commits.map((c) => c.sha), [mine]);
  assert.deepEqual(marker().pushed, [mine]);
});

test('a branch published as another session commits is landed: its push line names no sha', (t) => {
  const { repo, sb, shipRun, commit, marker, gitShim } = setup(t);
  sb.git(repo, 'checkout', '-q', '-b', 'feature');
  const mine = commit('a.txt');
  const r = shipRun([], { env: otherSession(sb, repo, gitShim, 'in-push') });
  assert.equal(r.json.outcome, 'landed', r.stdout);
  assert.deepEqual(marker().pushed, [mine]);
});

test('a push:checked that rebases, with another session committing behind it, lands the rebased commit', (t) => {
  const { repo, sb, shipRun, pkg, teammate, marker, remoteSha, gitShim } = setup(t);
  pkg({ 'push:checked': 'git pull -q --rebase && git push' });
  teammate('t.txt');
  const theirs = remoteSha();
  const r = shipRun([], { env: otherSession(sb, repo, gitShim, 'in-push') });
  assert.equal(r.json.outcome, 'landed', r.stdout);
  assert.equal(r.json.before, theirs);
  assert.deepEqual(r.json.commits.map((c) => [c.sha, c.subject]), [[remoteSha(), 'add package.json']]);
  assert.deepEqual(marker().pushed, [remoteSha()]);
});

test('a teammate\'s push that lands during push:checked is the base, and is not reported as this ship\'s', (t) => {
  const { sb, shipRun, commit, pkg, marker, remoteSha } = setup(t);
  const other = sb.clone('teammate');
  const theirs = commit('t.txt', 't\n', other);
  pkg({ 'push:checked': `git -C '${other}' push -q origin HEAD:main && git pull -q --rebase && git push` });
  const r = shipRun();
  assert.equal(r.json.outcome, 'landed', r.stdout);
  assert.equal(r.json.before, theirs);
  assert.deepEqual(r.json.commits.map((c) => c.sha), [remoteSha()]);
  assert.equal(marker().base, theirs);
});

test('a push:checked that rebases and prints no push line lands by the HEAD it leaves', (t) => {
  const { repo, sb, shipRun, pkg, teammate, remoteSha } = setup(t);
  pkg({ 'push:checked': 'git pull -q --rebase && git push -q' });
  teammate('t.txt');
  const r = shipRun();
  assert.equal(r.json.outcome, 'landed', r.stdout);
  assert.equal(remoteSha(), sb.git(repo, 'rev-parse', 'HEAD'));
});

test('a push refused while another session commits stays refused', (t) => {
  const { repo, sb, shipRun, commit, marker, remoteSha, hook, gitShim } = setup(t);
  const seed = remoteSha();
  commit('a.txt');
  hook('exit 1');
  const r = shipRun([], { env: otherSession(sb, repo, gitShim, 'in-push') });
  assert.equal(r.json.outcome, 'refused', r.stdout);
  assert.equal(remoteSha(), seed);
  assert.deepEqual(marker().pushed, []);
});

test('a branch published while another session commits reports only what was published', (t) => {
  const { repo, sb, shipRun, commit, marker, gitShim } = setup(t);
  sb.git(repo, 'checkout', '-q', '-b', 'feature');
  const mine = commit('a.txt');
  const r = shipRun([], { env: otherSession(sb, repo, gitShim, 'after-push') });
  assert.notEqual(sb.git(repo, 'rev-parse', 'HEAD'), mine, 'the other session never committed');
  assert.equal(r.json.outcome, 'landed', r.stdout);
  assert.deepEqual(r.json.commits.map((c) => c.sha), [mine]);
  assert.deepEqual(r.json.changed, [{ status: 'A', path: 'a.txt' }]);
  assert.deepEqual(marker().pushed, [mine]);
});

test('a rerun diffs to the ship\'s last landed commit, not to one another session pushed since', (t) => {
  const { repo, sb, shipRun, commit } = setup(t);
  const mine = commit('a.txt');
  assert.equal(shipRun().json.outcome, 'landed');
  commit('theirs.txt');
  sb.git(repo, 'push', '-q');
  const r = shipRun();
  assert.equal(r.json.outcome, 'landed', r.stdout);
  assert.deepEqual(r.json.commits.map((c) => c.sha), [mine]);
  assert.deepEqual(r.json.changed, [{ status: 'A', path: 'a.txt' }]);
});

test('with no ship open, a commit already on the target is nothing to push, not a landing', (t) => {
  const { repo, sb, shipRun, commit } = setup(t);
  commit('a.txt');
  sb.git(repo, 'push', '-q'); // by hand
  const r = shipRun();
  assert.equal(r.json.outcome, 'nothing-to-push', r.stdout);
  assert.deepEqual(r.json.commits, []);
});

test('--finish with nothing new reports nothing to push, not the first call\'s landing again', (t) => {
  const { shipRun, commit } = setup(t);
  commit('a.txt');
  assert.equal(shipRun().json.outcome, 'landed');
  const r = shipRun(['--finish']);
  assert.equal(r.json.outcome, 'nothing-to-push', r.stdout);
  assert.deepEqual(r.json.commits, []);
});

test('a rerun of a published branch answers landed, with no base', (t) => {
  const { repo, sb, shipRun, commit } = setup(t);
  sb.git(repo, 'checkout', '-q', '-b', 'feature');
  const head = commit('a.txt');
  assert.equal(shipRun().json.outcome, 'landed');
  const r = shipRun();
  assert.equal(r.json.outcome, 'landed', r.stdout);
  assert.equal(r.json.before, null);
  assert.deepEqual(r.json.commits.map((c) => c.sha), [head]);
});

test('a rerun after ship-run was stopped between its push and its record answers landed', (t) => {
  const { repo, sb, shipRun, commit, hook, marker } = setup(t);
  const before = sb.git(repo, 'rev-parse', 'origin/main');
  const head = commit('a.txt');
  hook('exit 1');
  assert.equal(shipRun().json.outcome, 'refused');
  sb.git(repo, 'push', '-q', '--no-verify'); // the push that landed; the ship holds no record of it
  assert.deepEqual(marker().pushed, []);
  const r = shipRun();
  assert.equal(r.json.outcome, 'landed', r.stdout);
  assert.equal(r.json.before, before);
  assert.deepEqual(r.json.commits.map((c) => c.sha), [head]);
});

test('a rerun after another session pushed this one\'s refused commit claims none of that push', (t) => {
  const { shipRun, commit, hook } = setup(t);
  commit('a.txt');
  hook('exit 1');
  assert.equal(shipRun([], { session: 'sess-a' }).json.outcome, 'refused');
  commit('b.txt');
  hook('exit 0');
  assert.equal(shipRun([], { session: 'sess-b' }).json.commits.length, 2);
  const r = shipRun([], { session: 'sess-a' });
  assert.equal(r.json.outcome, 'nothing-to-push', r.stdout);
});

test('a marker file that cannot be written stops no push and loses no report', (t) => {
  const { sb, shipRun, commit, remoteSha } = setup(t);
  const dir = path.join(sb.root, 'locked');
  fs.mkdirSync(dir);
  const env = { TOKEN_LEDGER_MARKERS: path.join(dir, 'markers.json') };
  const head = commit('a.txt');
  fs.chmodSync(dir, 0o555);
  const r = shipRun([], { env });
  fs.chmodSync(dir, 0o755); // before any assertion, so the sandbox can delete it
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.json.outcome, 'landed');
  assert.match(r.stderr, /ship marker not written/);
  assert.equal(remoteSha(), head);
});

test('a marker file that turns unwritable during the push still reports the landing', (t) => {
  const { sb, shipRun, commit, remoteSha, gitShim } = setup(t);
  const dir = path.join(sb.root, 'locked');
  fs.mkdirSync(dir);
  const head = commit('a.txt');
  const env = { ...gitShim(`chmod -R a-w '${dir}'`), TOKEN_LEDGER_MARKERS: path.join(dir, 'markers.json') };
  const r = shipRun([], { env });
  for (const d of [dir, path.join(dir, 'markers.d')]) fs.chmodSync(d, 0o755);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /ship marker not written/);
  assert.deepEqual(r.json.commits.map((c) => c.sha), [head]);
  assert.equal(remoteSha(), head);
});

test('a published branch records no base, and its own commits', (t) => {
  const { repo, sb, shipRun, commit, marker } = setup(t);
  sb.git(repo, 'checkout', '-q', '-b', 'feature');
  const head = commit('a.txt');
  assert.equal(shipRun().json.outcome, 'landed');
  assert.equal(marker().base, null);
  assert.deepEqual(marker().pushed, [head]);
  assert.equal(marker().ref, 'origin/feature');
});

test('--finish adds its landing to the pushed range, which stays open while the ledger cannot price it', (t) => {
  const { repo, sb, shipRun, commit, marker } = setup(t);
  const before = sb.git(repo, 'rev-parse', 'origin/main');
  const a = commit('a.txt');
  assert.equal(shipRun().json.outcome, 'landed');
  const docs = commit('README', 'docs\n');
  // No transcript in the sandbox: token-ledger ship fails, so the ship stays open.
  const r = shipRun(['--finish']);
  assert.equal(r.json.outcome, 'landed', r.stdout);
  assert.equal(r.json.ship_cost, null);
  assert.deepEqual(r.json.commits.map((c) => c.sha), [docs]);
  assert.equal(marker().base, before);
  assert.deepEqual(marker().pushed, [a, docs]);
});

/** A transcript line for the session, so `token-ledger ship` has spend to bill. */
function spend(sb, session = SESSION) {
  const dir = path.join(sb.home, '.claude', 'projects', '-sandbox');
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, `${session}.jsonl`), JSON.stringify({
    type: 'assistant', timestamp: new Date().toISOString(), cwd: sb.root, gitBranch: 'main',
    message: { id: `msg_${session}_${Date.now()}`, model: 'claude-haiku-4-5', usage: { input_tokens: 1e6 } },
  }) + '\n');
}

test('--finish pushes the docs commit and adds staleness and the ship cost', (t) => {
  const { sb, shipRun, commit, remoteSha, marker } = setup(t);
  commit('scripts/staleness.mjs', "console.log('2 docs stale')\n");
  spend(sb);
  assert.equal(shipRun().json.outcome, 'landed');
  const docs = commit('README', 'docs\n');
  spend(sb);
  const r = shipRun(['--finish']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.json.outcome, 'landed');
  assert.equal(remoteSha(), docs);
  assert.equal(r.json.staleness, '2 docs stale');
  assert.match(r.json.ship_cost, /^\*\*Ship cost:\*\*/);
  assert.equal(marker(), null, 'ship closes the marker');
});

/** The ledger's last ship entry. */
function lastShip(sb) {
  const rows = fs.readFileSync(path.join(sb.root, 'ledger.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return rows.filter((r) => r.kind === 'ship').at(-1);
}

test('the ship bills only its own pushes: not a teammate\'s commit a rebase pulled in', (t) => {
  const { sb, shipRun, commit, pkg, marker, gitShim } = setup(t);
  pkg({ 'check:push': 'true' });
  commit('a.txt');
  // The teammate's commit lands after the ship opens, during its first push: the case an opening base misses.
  const other = sb.clone('teammate');
  const theirs = commit('t.txt', 't\n', other);
  const env = gitShim(`if [ $n = 1 ]; then '${REAL_GIT}' -C '${other}' push -q origin HEAD:main; fi`);
  spend(sb);
  const first = shipRun([], { env });
  assert.equal(first.json.retries.rebase, 1, first.stdout);
  assert.equal(marker().base, theirs);
  const r = shipRun(['--finish']);
  assert.match(r.json.ship_cost, /across 2 commits/, r.stdout);
  const entry = lastShip(sb);
  assert.deepEqual(entry.commits.map((c) => c.sha), first.json.commits.map((c) => c.sha));
  assert.ok(!entry.commits.some((c) => c.sha === theirs));
  assert.equal(entry.untracked, 2);
  assert.equal(entry.skipped, 0);
  assert.equal(entry.range, `${theirs}..${first.json.commits.at(-1).sha}`);
  assert.equal(marker(), null);
});

/** The ledger's ship entries, each `[session, its commits' shas]`. */
function shipsOf(sb) {
  let text = '';
  try { text = fs.readFileSync(path.join(sb.root, 'ledger.jsonl'), 'utf8'); } catch { /* none */ }
  return text.split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.kind === 'ship')
    .map((r) => [r.session, r.commits.map((c) => c.sha)]);
}

test('two sessions shipping from one checkout each price their own commits', (t) => {
  const { sb, shipRun, commit } = setup(t);
  for (const s of ['sess-a', 'sess-b']) spend(sb, s);
  const a = commit('a.txt');
  assert.equal(shipRun([], { session: 'sess-a' }).json.outcome, 'landed');
  const b = commit('b.txt');
  assert.equal(shipRun([], { session: 'sess-b' }).json.outcome, 'landed');
  assert.match(shipRun(['--finish'], { session: 'sess-a' }).json.ship_cost, /across 1 commit /);
  assert.match(shipRun(['--finish'], { session: 'sess-b' }).json.ship_cost, /across 1 commit /);
  assert.deepEqual(shipsOf(sb), [['sess-a', [a]], ['sess-b', [b]]]);
});

test('one session shipping two branches of one checkout prices each branch\'s own commits', (t) => {
  const { repo, sb, shipRun, commit } = setup(t);
  spend(sb);
  const a = commit('a.txt');
  assert.equal(shipRun().json.outcome, 'landed');
  sb.git(repo, 'checkout', '-q', '-b', 'two');
  const b = commit('b.txt');
  assert.equal(shipRun().json.outcome, 'landed');
  sb.git(repo, 'checkout', '-q', 'main');
  assert.match(shipRun(['--finish']).json.ship_cost, /across 1 commit /);
  sb.git(repo, 'checkout', '-q', 'two');
  assert.match(shipRun(['--finish']).json.ship_cost, /across 1 commit /);
  assert.deepEqual(shipsOf(sb).map(([, shas]) => shas), [[a], [b]]);
});

test('--finish with no ship open ships and prices its own push', (t) => {
  const { sb, shipRun, commit, marker } = setup(t);
  spend(sb);
  const a = commit('a.txt');
  assert.equal(shipRun().json.outcome, 'landed');
  assert.match(shipRun(['--finish']).json.ship_cost, /across 1 commit /);
  const b = commit('b.txt');
  const r = shipRun(['--finish']);
  assert.equal(r.json.outcome, 'landed', r.stdout);
  assert.match(r.json.ship_cost, /across 1 commit /);
  assert.deepEqual(shipsOf(sb).map(([, shas]) => shas), [[a], [b]]);
  assert.equal(marker(), null);
});

test('--finish with no ship open and nothing to push has no cost and records nothing', (t) => {
  const { repo, sb, shipRun, commit, teammate, marker } = setup(t);
  spend(sb);
  teammate('t.txt');
  sb.git(repo, 'pull', '-q'); // moves the target to HEAD, as a push of this session's would
  const pulled = shipRun(['--finish']);
  assert.equal(pulled.json.outcome, 'nothing-to-push');
  assert.equal(pulled.json.ship_cost, null);
  assert.deepEqual(shipsOf(sb), []);

  const a = commit('a.txt');
  shipRun();
  assert.ok(shipRun(['--finish']).json.ship_cost);
  assert.equal(shipRun(['--finish']).json.ship_cost, null, 'a second --finish');
  assert.deepEqual(shipsOf(sb).map(([, shas]) => shas), [[a]]);
  assert.equal(marker(), null);
});

test('--finish leaves another session\'s open ship alone, whether or not it pushes', (t) => {
  const { sb, shipRun, commit, marker } = setup(t);
  for (const s of ['sess-a', 'sess-b']) spend(sb, s);
  const a = commit('a.txt');
  assert.equal(shipRun([], { session: 'sess-a' }).json.outcome, 'landed');
  assert.equal(shipRun(['--finish'], { session: 'sess-b' }).json.ship_cost, null);
  assert.equal(marker().session, 'sess-a');
  const b = commit('b.txt');
  assert.match(shipRun(['--finish'], { session: 'sess-b' }).json.ship_cost, /across 1 commit /);
  assert.match(shipRun(['--finish'], { session: 'sess-a' }).json.ship_cost, /across 1 commit /);
  assert.deepEqual(shipsOf(sb), [['sess-b', [b]], ['sess-a', [a]]]);
});

test('a ship whose every commit an earlier ship paid for closes with no cost and no entry', (t) => {
  const { sb, shipRun, commit, hook, marker } = setup(t);
  for (const s of ['sess-a', 'sess-b']) spend(sb, s);
  commit('a.txt');
  hook('exit 1');
  assert.equal(shipRun([], { session: 'sess-a' }).json.outcome, 'refused');
  hook('exit 0');
  assert.equal(shipRun([], { session: 'sess-b' }).json.outcome, 'landed');
  assert.ok(shipRun(['--finish'], { session: 'sess-b' }).json.ship_cost);
  assert.equal(marker().session, 'sess-a');
  assert.equal(shipRun(['--finish'], { session: 'sess-a' }).json.ship_cost, null);
  assert.equal(shipsOf(sb).length, 1);
  assert.equal(marker(), null);
});

test('a ship another session opens while this one is priced stays open', (t) => {
  const { repo, sb, shipRun, commit, marker } = setup(t);
  spend(sb);
  commit('a.txt');
  assert.equal(shipRun().json.outcome, 'landed');
  assert.equal(marker().session, SESSION);
  // ship-run and lib/ as installed, beside a token-ledger that opens the other session's ship, then prices.
  const lone = path.join(sb.root, 'lone');
  for (const d of ['bin', 'lib']) fs.cpSync(path.join(__dirname, '..', d), path.join(lone, d), { recursive: true });
  fs.renameSync(path.join(lone, 'bin', 'token-ledger'), path.join(lone, 'bin', 'real'));
  fs.writeFileSync(path.join(lone, 'bin', 'token-ledger'), `require('../lib/ship').shipOf(${JSON.stringify(repo)}, 'sess-b', 'main').begin({ ref: 'origin/main' });
process.exitCode = require('child_process').spawnSync(process.execPath, [__dirname + '/real', ...process.argv.slice(2)], { stdio: 'inherit' }).status;
`);
  const r = shipRun(['--finish'], { bin: path.join(lone, 'bin', 'ship-run') });
  assert.match(r.json.ship_cost, /across 1 commit /, r.stdout);
  assert.equal(ship.shipOf(repo, SESSION, 'main').marker(), null);
  assert.ok(ship.shipOf(repo, 'sess-b', 'main').marker());
});

test('a published branch cut from another pushed branch bills only its own commits', (t) => {
  const { repo, sb, shipRun, commit } = setup(t);
  sb.git(repo, 'checkout', '-q', '-b', 'other');
  commit('o.txt');
  sb.git(repo, 'push', '-q', '-u', 'origin', 'other');
  sb.git(repo, 'checkout', '-q', '-b', 'feature');
  const mine = commit('f.txt');
  spend(sb);
  assert.equal(shipRun().json.outcome, 'landed');
  const r = shipRun(['--finish']);
  assert.match(r.json.ship_cost, /across 1 commit /, r.stdout);
  assert.deepEqual(lastShip(sb).commits.map((c) => c.sha), [mine]);
  assert.equal(lastShip(sb).range, null);
});

test('--finish whose push is refused skips the ledger and staleness and keeps the marker', (t) => {
  const { sb, shipRun, commit, hook, marker } = setup(t);
  commit('scripts/staleness.mjs', "console.log('2 docs stale')\n");
  spend(sb);
  assert.equal(shipRun().json.outcome, 'landed');
  commit('README', 'docs\n');
  hook('exit 1');
  const r = shipRun(['--finish']);
  assert.equal(r.status, 1, r.stdout);
  assert.equal(r.json.outcome, 'refused');
  assert.equal(r.json.staleness, null);
  assert.equal(r.json.ship_cost, null);
  assert.ok(marker(), 'the marker was closed');
});

test('--finish with no ledger beside it or on PATH answers ship_cost null', (t) => {
  const { sb, shipRun, commit } = setup(t);
  commit('a.txt');
  // ship-run and the lib/ it requires, with no token-ledger beside them.
  const lone = path.join(sb.root, 'lone');
  fs.mkdirSync(path.join(lone, 'bin'), { recursive: true });
  fs.cpSync(path.join(__dirname, '..', 'lib'), path.join(lone, 'lib'), { recursive: true });
  fs.copyFileSync(BIN, path.join(lone, 'bin', 'ship-run'));
  fs.chmodSync(path.join(lone, 'bin', 'ship-run'), 0o755);
  const PATH = PATH_ENV.split(':').filter((d) => d !== path.dirname(BIN)).join(':');
  const r = shipRun(['--finish'], { bin: path.join(lone, 'bin', 'ship-run'), env: { PATH } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(r.json.outcome, 'landed');
  assert.equal(r.json.ship_cost, null);
});
