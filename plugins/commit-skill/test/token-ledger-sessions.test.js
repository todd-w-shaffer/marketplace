'use strict';

// Drives bin/token-ledger's session entries, its lock, sweep and report.
//
// Run: node --test plugins/commit-skill/test/token-ledger-sessions.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { sandbox, last, worktree, writeRules } = require('./token-ledger-sandbox');

// ---------- sessions ----------
//
// A session id here is hex and dashes, because session-end refuses any other.

const S1 = 'aaaa-0001';

// A session with one tracked commit and a tail past it: $0.50 lead, then a
// $0.50 subagent call last, on a branch the repo itself is not on.
function withTail(sb) {
  const dir = sb.repo();
  sb.tracked(dir, S1, 'a.txt');
  const at = { cwd: dir, gitBranch: 'topic' };
  sb.spend(S1, { input_tokens: 5e5, ...at });
  const end = sb.spend(S1, { sub: true, output_tokens: 1e5, ...at });
  return { dir, end };
}

const sessions = (sb) => sb.rows().filter((r) => r.kind === 'session');

test('record-session prices the tail past the last window and records it once', (t) => {
  const sb = sandbox(t);
  const { dir, end } = withTail(sb);
  const commitEnd = last(sb.rows(), 'commit').window.end;

  // Run from outside the repo: repo and branch come from the transcript.
  assert.equal(sb.ledgerRun(sb.root, 'other', ['record-session', S1]).status, 0);
  const [row] = sessions(sb);
  assert.ok(row, 'one session entry');
  assert.equal(row.via, 'session-end');
  assert.equal(row.session, S1);
  assert.deepEqual(row.window, { start: commitEnd, end });
  assert.equal(row.ts, end);
  assert.equal(row.repo, dir);
  assert.equal(row.project, dir);
  assert.equal(row.branch, 'topic');
  assert.equal(row.lead.calls, 1);
  assert.equal(row.sub.calls, 1);
  assert.equal(row.cost.usd, 1);
  assert.equal(row.cost.lead_usd, 0.5);
  assert.equal(row.cost.sub_usd, 0.5);
  assert.ok(!('phase' in row));

  assert.equal(sb.ledgerRun(sb.root, 'other', ['record-session', S1]).status, 0);
  assert.equal(sessions(sb).length, 1, 'a second run records nothing');
});

test('a call written again seconds later is counted once across two recordings', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();
  sb.tracked(dir, S1, 'a.txt');
  const end = sb.spend(S1, { input_tokens: 5e5, cwd: dir });
  sb.spend(S1, { input_tokens: 5e5, cwd: dir, again: true });
  sb.ledger(sb.root, 'other', 'record-session', S1);
  sb.ledger(sb.root, 'other', 'record-session', S1);
  const got = sessions(sb);
  assert.equal(got.length, 1, 'the later line of a counted call opens no second entry');
  assert.equal(got[0].window.end, end, 'the window ends at the last counted line');
  assert.equal(got[0].cost.usd, 0.5);
});

test('a call a commit counted is not counted again when its later line lands after the commit', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();
  sb.tracked(dir, S1, 'a.txt');
  sb.spend(S1, { input_tokens: 1e6, cwd: dir, again: true });
  sb.ledger(sb.root, 'other', 'record-session', S1);
  assert.equal(sessions(sb).length, 0, 'the call belongs to the commit that holds its first line');
});

test('a session entry takes its phase and sitting from the transcript\'s project', (t) => {
  const sb = sandbox(t);
  const { dir } = withTail(sb);
  writeRules(dir, { phase: [{ field: 'branch', pattern: '^topic$', phase: 'build' }],
    sitting: [{ field: 'subject', pattern: 'S(\\d+)' }, { field: 'branch', pattern: 'topic' }] });
  sb.ledger(sb.root, 'other', 'record-session', S1);
  const [row] = sessions(sb);
  assert.equal(row.phase, 'build');
  assert.ok(!('sitting' in row));
});

test('a commit after a recorded tail starts where the tail ended', (t) => {
  const sb = sandbox(t);
  const { dir, end } = withTail(sb);
  sb.ledger(sb.root, 'other', 'record-session', S1);
  sb.tracked(dir, S1, 'b.txt');
  const c = last(sb.rows(), 'commit');
  assert.equal(c.window.start, end);
  assert.equal(c.cost.usd, 1);
});

test('session-end records the named session through a detached recorder', (t) => {
  const sb = sandbox(t);
  const { end } = withTail(sb);
  const input = JSON.stringify({ session_id: S1, transcript_path: '/nowhere.jsonl', cwd: '/nowhere', reason: 'clear' });
  const r = sb.sessionEnd('stale-env-id', input);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
  const [row] = sessions(sb);
  assert.ok(row, 'the entry landed');
  assert.equal(row.window.end, end);
  assert.equal(row.via, 'session-end');
});

for (const [name, input] of [
  ['empty', ''],
  ['not JSON', '{session_id'],
  ['not an object', '["aaaa-0001"]'],
  ['missing session_id', '{"reason":"clear"}'],
  ['a session_id that is a path', '{"session_id":"../aaaa-0001"}'],
]) {
  test(`session-end with stdin that is ${name} exits 0 and records nothing`, (t) => {
    const sb = sandbox(t);
    withTail(sb);
    const r = sb.sessionEnd(S1, input);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, '');
    assert.equal(sessions(sb).length, 0);
    assert.ok(!fs.existsSync(sb.errorsFile), 'no recorder was started');
  });
}

test('a recorder that fails leaves its stderr in the errors file', (t) => {
  const sb = sandbox(t);
  sb.repo();
  const input = JSON.stringify({ session_id: 'dead-beef' });
  const r = sb.sessionEnd(S1, input);
  assert.equal(r.status, 0);
  assert.match(fs.readFileSync(sb.errorsFile, 'utf8'), /dead-beef/);
});

// ---------- the lock ----------

// The binary asks `ps` in UTC under the C locale; the writer runs in another zone.
function startOf(pid) {
  return spawnSync('ps', ['-o', 'lstart=', '-p', String(pid)],
    { encoding: 'utf8', env: { ...process.env, TZ: 'UTC', LC_ALL: 'C' } }).stdout.trim();
}

function holdLock(sb, pid, start) {
  fs.writeFileSync(sb.lockFile, JSON.stringify({ pid, start }));
}

async function liveChild(t) {
  const { spawn } = require('child_process');
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)'], { stdio: 'ignore' });
  t.after(() => child.kill());
  await new Promise((r) => child.once('spawn', r));
  return child;
}

// A writer that never took over would wait forever; under no-wait it fails.
function noWaitCommit(sb, dir) {
  sb.spend(S1, { input_tokens: 1e6 });
  const sha = sb.commit(dir, 'a.txt');
  return sb.ledgerRun(dir, S1, ['commit', '--sha', sha], { env: { TOKEN_LEDGER_LOCK_NOWAIT: '1', TZ: 'Pacific/Honolulu' } });
}

test('a lock whose holder has exited does not stop a commit', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();
  const dead = spawnSync(process.execPath, ['-e', '']).pid;
  holdLock(sb, dead, 'Thu Jan  1 00:00:00 1970');
  const r = noWaitCommit(sb, dir);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(sb.rows().length, 1);
  assert.ok(!fs.existsSync(sb.lockFile), 'the writer released the lock');
});

test('a lock whose pid now names another process does not stop a commit', async (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();
  const child = await liveChild(t);
  holdLock(sb, child.pid, 'Thu Jan  1 00:00:00 1970');
  const r = noWaitCommit(sb, dir);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(sb.rows().length, 1);
});

test('a live holder keeps the lock: a no-wait writer refuses and appends nothing', async (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();
  const child = await liveChild(t);
  holdLock(sb, child.pid, startOf(child.pid));
  const r = noWaitCommit(sb, dir);
  assert.notEqual(r.status, 0);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, new RegExp(`\\b${child.pid}\\b`));
  assert.equal(sb.rows().length, 0);
});

test('an append after a torn last line starts a line of its own', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();
  fs.writeFileSync(sb.env.TOKEN_LEDGER_FILE, '{"v":1,"kind":"commit","ts":"2026-01-01T00:00');
  sb.tracked(dir, S1, 'a.txt');
  const lines = fs.readFileSync(sb.env.TOKEN_LEDGER_FILE, 'utf8').split('\n').filter(Boolean);
  assert.equal(lines.length, 2);
  assert.equal(JSON.parse(lines[1]).kind, 'commit');
});

// ---------- sweep ----------

// Four sessions: never recorded (its cwd is a worktree path that is gone),
// a tail past its last commit, fully recorded, and a tail on the session the
// sweep runs inside, which it skips.
function fourSessions(sb) {
  const dir = sb.repo();
  const gone = path.join(sb.root, 'gone', '.claude', 'worktrees', 'old');
  const ids = { never: 'aaaa-0001', tail: 'bbbb-0002', done: 'cccc-0003', self: 'dddd-0004' };

  sb.spend(ids.never, { input_tokens: 1e6, cwd: gone, gitBranch: 'old' });

  sb.tracked(dir, ids.tail, 'a.txt');
  sb.spend(ids.tail, { input_tokens: 5e5, cwd: dir });

  sb.tracked(dir, ids.done, 'b.txt');

  sb.tracked(dir, ids.self, 'c.txt');
  sb.spend(ids.self, { input_tokens: 2e5, cwd: dir });
  return { dir, gone, ids };
}

const sweep = (sb, ...args) => sb.ledgerRun(sb.root, 'dddd-0004', ['sweep', ...args]);

test('sweep records every session past its last window, skipping its own', (t) => {
  const sb = sandbox(t);
  const { dir, ids } = fourSessions(sb);
  const before = sb.rows().length;

  const dry = sweep(sb, '--dry-run');
  assert.equal(dry.status, 0, dry.stderr);
  assert.equal(sb.rows().length, before, 'a dry run appends nothing');

  const r = sweep(sb);
  assert.equal(r.status, 0, r.stderr);
  const got = sessions(sb);
  assert.deepEqual(got.map((e) => e.session).sort(), [ids.never, ids.tail]);
  assert.ok(got.every((e) => e.via === 'sweep'));

  const never = got.find((e) => e.session === ids.never);
  assert.equal(never.project, path.join(sb.root, 'gone'));
  assert.equal(never.repo, path.join(sb.root, 'gone', '.claude', 'worktrees', 'old'));
  assert.equal(never.branch, 'old');
  assert.equal(never.cost.usd, 1);
  const tail = got.find((e) => e.session === ids.tail);
  assert.equal(tail.project, dir);
  assert.equal(tail.cost.usd, 0.5);

  // The dry run's per-project totals sum to what the real sweep wrote.
  const totals = [...dry.stdout.matchAll(/^\$(\d+\.\d\d) · (\d+) sessions? · (.+)$/gm)];
  const byProject = Object.fromEntries(totals.map((m) => [m[3], Number(m[1])]));
  assert.deepEqual(byProject, { [path.join(sb.root, 'gone')]: 1, [dir]: 0.5 });

  assert.equal(sweep(sb).status, 0);
  assert.equal(sessions(sb).length, 2, 'a second sweep records nothing');
});

test('report prints the session spend outside any commit under its table', (t) => {
  const sb = sandbox(t);
  fourSessions(sb);
  sweep(sb);
  const out = sb.ledger(sb.root, 'dddd-0004', 'report', '--by', 'commit', '--all');
  assert.match(out, /\n2 sessions · \$1\.50 outside any commit\n$/);
  const ships = sb.ledger(sb.root, 'dddd-0004', 'report', '--all');
  assert.match(ships, /\(nothing recorded\)\n2 sessions · \$1\.50 outside any commit\n$/);
});

test('a transcript that throws is reported and the sweep goes on', (t) => {
  const sb = sandbox(t);
  const { ids } = fourSessions(sb);
  // A directory where a transcript should be makes its scan throw.
  fs.mkdirSync(path.join(sb.projects, 'eeee-0005.jsonl'));
  const r = sweep(sb);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /eeee-0005/);
  assert.deepEqual(sessions(sb).map((e) => e.session).sort(), [ids.never, ids.tail]);
});

for (const args of [['--dry-run', '1'], ['--dry-run=true'], ['--dryrun']]) {
  test(`sweep ${args.join(' ')} refuses and appends nothing`, (t) => {
    const sb = sandbox(t);
    fourSessions(sb);
    const before = sb.rows().length;
    const r = sweep(sb, ...args);
    assert.notEqual(r.status, 0);
    assert.equal(sb.rows().length, before);
  });
}

test('a sweep reports a broken rules file once', (t) => {
  const sb = sandbox(t);
  const { dir } = fourSessions(sb);
  fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.claude', 'token-ledger.json'), '{not json');
  sb.spend('ffff-0006', { input_tokens: 1e5, cwd: dir });
  const r = sweep(sb);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(sessions(sb).filter((e) => e.project === dir).length, 2, 'two sessions of one project');
  assert.equal(r.stderr.match(/token-ledger\.json/g).length, 1);
});

// ---------- report ----------

test('report groups worktrees and legacy repo-only entries under one project root', (t) => {
  const sb = sandbox(t);
  const { main, wt } = worktree(sb);
  const ts = new Date().toISOString();
  const row = (extra) => ({
    v: 1, kind: 'commit', ts, sha: 'abcdef0123', subject: 's',
    cost: { usd: 1, lead_usd: 1, sub_usd: 0 }, ...extra,
  });
  sb.writeRows([
    row({ repo: main, project: main, subject: 'main checkout' }),
    row({ repo: wt, project: main, subject: 'worktree' }),
    row({ repo: main, subject: 'legacy, the root itself' }),
    row({ repo: path.join(main, '.claude', 'worktrees', 'x'), subject: 'legacy, nested worktree' }),
    row({ repo: main + '-old', subject: 'legacy, sibling worktree' }),
    row({ repo: '/elsewhere', project: '/elsewhere', subject: 'another project' }),
    row({ repo: '/elsewhere', subject: 'another legacy project' }),
    row({ repo: wt, project: main, kind: 'ship', commits: [{}, {}], branch: 'feature' }),
  ]);

  for (const cwd of [main, wt]) {
    const out = sb.ledger(cwd, 's1', 'report', '--by', 'commit');
    assert.match(out, /^Commits — work — since /);
    assert.match(out, /\n5 commits · \$5\.00 total · \$1\.00 per commit/);
    assert.doesNotMatch(out, /another/);
  }

  const ships = sb.ledger(wt, 's1', 'report');
  assert.match(ships, /^Ships — work — since /);
  assert.match(ships, /\n1 ship · 2 commits · \$1\.00 total/);

  const all = sb.ledger(wt, 's1', 'report', '--by', 'commit', '--all');
  assert.match(all, /^Commits — all repos — /);
  assert.match(all, /\n7 commits · /);
});
