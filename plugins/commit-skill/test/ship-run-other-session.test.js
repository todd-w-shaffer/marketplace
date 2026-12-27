'use strict';

// Drives bin/ship-run while another session or a teammate commits and pushes
// around it.
//
// Run: node --test plugins/commit-skill/test/ship-run-other-session.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { REAL_GIT, setup } = require('./ship-run-sandbox');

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
