'use strict';

// Drives bin/ship-run --finish: the docs push, the ship's cost and staleness.
//
// Run: node --test plugins/commit-skill/test/ship-run-finish.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { PATH_ENV, SESSION } = require('./gate-sandbox');
const ship = require('../lib/ship');
const { BIN, REAL_GIT, setup } = require('./ship-run-sandbox');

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
