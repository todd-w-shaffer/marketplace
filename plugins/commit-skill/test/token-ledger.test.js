'use strict';

// Drives bin/token-ledger commit as /commit does: the windows, the prices, and
// the phase and sitting.
//
// Run: node --test plugins/commit-skill/test/token-ledger.test.js

const test = require('node:test');
const assert = require('node:assert/strict');
const { sandbox, last, worktree, writeRules } = require('./token-ledger-sandbox');

// ---------- commit ----------

test('commit tallies lead and subagent calls once each, priced by cost share', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();

  // $1 lead (1M input on haiku, written twice for one call) + $1 subagent (200K output).
  sb.spend('s1', { input_tokens: 1e6, dup: true });
  sb.spend('s1', { sub: true, output_tokens: 2e5 });
  const sha = sb.commit(dir, 'a.txt', 'one\ntwo\n');
  const out = sb.ledger(dir, 's1', 'commit', '--sha', sha);

  assert.equal(out.split('\n')[0],
    '**Cost:** $2.00 · 2 calls (1 subagent) · 50% lead · 50% subagent · 0 cache read · 0 cache write · 200K out');
  const row = last(sb.rows(), 'commit');
  assert.equal(row.sha, sha);
  assert.ok(row.patch_id);
  assert.equal(row.repo, dir);
  assert.equal(row.project, dir);
  assert.equal(row.branch, 'main');
  assert.equal(row.subject, 'add a.txt');
  assert.deepEqual(row.cost, {
    usd: 2, lead_usd: 1, sub_usd: 1, prices_version: row.cost.prices_version, partial: false, unpriced_models: [],
  });
  assert.equal(row.lead.calls, 1);
  assert.equal(row.sub.calls, 1);
  assert.deepEqual([row.files, row.insertions, row.deletions], [1, 2, 0]);
});

test('lead context peak and end come from lead steps only, not a larger subagent step', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();

  // Contexts 30K, 500K, 200K on the lead; 900K on the subagent, written last.
  sb.spend('s1', { input_tokens: 1e4, cache_creation_input_tokens: 2e4 });
  sb.spend('s1', { input_tokens: 1e3, cache_read_input_tokens: 4.89e5, cache_creation_input_tokens: 1e4 });
  sb.spend('s1', { input_tokens: 2e3, cache_read_input_tokens: 1.98e5 });
  sb.spend('s1', { sub: true, input_tokens: 1e5, cache_read_input_tokens: 8e5 });
  sb.ledger(dir, 's1', 'commit', '--sha', sb.commit(dir, 'a.txt'));

  const row = last(sb.rows(), 'commit');
  assert.equal(row.lead.calls, 3);
  assert.equal(row.lead.context_peak, 5e5);
  assert.equal(row.lead.context_end, 2e5);
  assert.ok(!('context_peak' in row.sub) && !('context_end' in row.sub));
});

test('consecutive commits get contiguous windows and count each call once', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();

  sb.tracked(dir, 's1', 'a.txt');
  sb.spend('s1', { input_tokens: 5e5 });
  const sha = sb.commit(dir, 'b.txt');
  const out = sb.ledger(dir, 's1', 'commit', '--sha', sha);

  assert.match(out, /^\*\*Cost:\*\* \$0\.50 · 1 calls \(0 subagent\)/);
  const [first, second] = sb.rows();
  assert.equal(second.window.start, first.window.end);
  assert.equal(first.cost.usd + second.cost.usd, 1.5);
});

test('a dated model id prices as its alias; an unknown id makes the cost a floor', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();

  sb.spend('s1', { model: 'claude-haiku-4-5-20251001', input_tokens: 1e6 });
  let out = sb.ledger(dir, 's1', 'commit', '--sha', sb.commit(dir, 'a.txt'));
  assert.match(out, /^\*\*Cost:\*\* \$1\.00 · /);
  assert.deepEqual(last(sb.rows(), 'commit').cost.unpriced_models, []);
  assert.equal(last(sb.rows(), 'commit').cost.partial, false);

  sb.spend('s1', { model: 'claude-imaginary-9', input_tokens: 1e6 });
  out = sb.ledger(dir, 's1', 'commit', '--sha', sb.commit(dir, 'b.txt'));
  assert.match(out, /^\*\*Cost:\*\* \$0\.00\+ · /);
  assert.match(out, /unpriced model, cost is a floor: claude-imaginary-9/);
  assert.equal(last(sb.rows(), 'commit').cost.partial, true);
});

test('the models the harness runs on price at their published rates', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();

  sb.spend('s1', { model: 'claude-fable-5-2', input_tokens: 1e6, cache_read_input_tokens: 1e6 });
  sb.ledger(dir, 's1', 'commit', '--sha', sb.commit(dir, 'a.txt'));
  let cost = last(sb.rows(), 'commit').cost;
  assert.deepEqual(cost.unpriced_models, []);
  assert.equal(cost.usd, 8.2);

  sb.spend('s1', { model: 'claude-sonnet-5-5', cache_read_input_tokens: 1e6 });
  sb.ledger(dir, 's1', 'commit', '--sha', sb.commit(dir, 'b.txt'));
  cost = last(sb.rows(), 'commit').cost;
  assert.deepEqual(cost.unpriced_models, []);
  assert.equal(cost.usd, 0.1);
});

// ---------- phase and sitting ----------

const RULES = {
  phase: [{ field: 'branch', pattern: '^worktree-plan-', phase: 'plan' }],
  sitting: [{ field: 'subject', pattern: '\\bS(\\d+)\\b' }],
};

test('commit and ship take their phase and sitting from the main checkout\'s rules file', (t) => {
  const sb = sandbox(t);
  const { main, wt } = worktree(sb, 'worktree-plan-x');
  // The rules sit in the main checkout only: a worktree's own root has none.
  writeRules(main, RULES);

  sb.spend('s1', { input_tokens: 1e6 });
  const sha = sb.commit(wt, 'a.txt', 'a\n', 'docs(briefs): savor S581');
  sb.ledger(wt, 's1', 'commit', '--sha', sha);
  const row = last(sb.rows(), 'commit');
  assert.equal(row.phase, 'plan');
  assert.equal(row.sitting, 581);

  sb.unrecorded(wt, 's1');
  sb.git(wt, 'push', '-q', 'origin', 'HEAD:main');
  sb.ledger(wt, 's1', 'ship');
  const ship = last(sb.rows(), 'ship');
  // A ship entry has no subject, so the subject rule cannot name its sitting.
  assert.equal(ship.phase, 'plan');
  assert.ok(!('sitting' in ship));
});

test('with no rules file an entry carries neither field', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();
  sb.spend('s1', { input_tokens: 1e6 });
  const r = sb.ledgerRun(dir, 's1', ['commit', '--sha', sb.commit(dir, 'a.txt', 'a\n', 'docs(briefs): savor S581')]);
  assert.equal(r.status, 0);
  assert.equal(r.stderr, '');
  const row = last(sb.rows(), 'commit');
  assert.ok(!('phase' in row));
  assert.ok(!('sitting' in row));
});

for (const [name, body] of [
  ['not JSON', '{phase:'],
  ['not an object', '[]'],
  ['a phase list that is not a list', { phase: 'plan' }],
  ['a rule with no pattern', { sitting: [{ field: 'subject' }] }],
  ['a pattern that is not a regex', { sitting: [{ field: 'subject', pattern: '(' }] }],
]) {
  test(`a rules file that is ${name} writes neither field, says so once, and still costs the commit`, (t) => {
    const sb = sandbox(t);
    const dir = sb.repo();
    writeRules(dir, body);
    sb.spend('s1', { input_tokens: 1e6 });
    const r = sb.ledgerRun(dir, 's1', ['commit', '--sha', sb.commit(dir, 'a.txt', 'a\n', 'docs(briefs): savor S581')]);
    assert.equal(r.status, 0);
    assert.match(r.stdout, /^\*\*Cost:\*\* \$1\.00 · /);
    assert.equal(r.stderr.split('\n').filter(Boolean).length, 1, r.stderr);
    assert.match(r.stderr, /token-ledger\.json/);
    const row = last(sb.rows(), 'commit');
    assert.ok(!('phase' in row));
    assert.ok(!('sitting' in row));
  });
}

test('a sitting rule whose match has no all-digit group falls through to the next rule', (t) => {
  const sb = sandbox(t);
  const dir = sb.repo();
  writeRules(dir, { sitting: [
    { field: 'subject', pattern: 'savor' },
    { field: 'repo', pattern: 'nothing-matches-(\\d+)' },
    { field: 'subject', pattern: 'S(\\d+)' },
  ] });
  sb.spend('s1', { input_tokens: 1e6 });
  sb.ledger(dir, 's1', 'commit', '--sha', sb.commit(dir, 'a.txt', 'a\n', 'docs(briefs): savor S581'));
  assert.equal(last(sb.rows(), 'commit').sitting, 581);
});
