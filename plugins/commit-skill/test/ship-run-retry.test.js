'use strict';

// Drives bin/ship-run when a push does not land at once: the rebase and
// transport retries, and the project's own check:push and push:checked.
//
// Run: node --test plugins/commit-skill/test/ship-run-retry.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { setup } = require('./ship-run-sandbox');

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
