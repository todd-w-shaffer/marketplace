'use strict';

// The two Claude Code hooks around the commit gate, run from hooks/hooks.json
// the way Claude Code runs them. The mint writes the token the gate spends, on
// a /commit or /ship call and on nothing else; the guard denies a Bash command
// that would skip the git hook or write the token by hand. Both do nothing in
// a repository the gate is not installed in.
//
// A mint that fires on the wrong call admits a hand-made commit; a mint that
// misses /commit refuses the skill's own commit.
//
// Run: node --test plugins/commit-skill/test/commit-gate-hooks.test.js

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ship = require('../lib/ship');
const { denial, WORDS } = require('../lib/command');
const { SESSION, OTHER, bash, hookCommands, prompt, sandbox, skillCall } = require('./gate-sandbox');

/** Opens `session`'s ship in `repo`, where the sandbox's hooks look for it. */
function openShip(t, sb, repo, session) {
  const saved = process.env.TOKEN_LEDGER_MARKERS;
  process.env.TOKEN_LEDGER_MARKERS = path.join(sb.home, '.claude', 'token-ledger-ship-markers.json');
  t.after(() => {
    if (saved === undefined) delete process.env.TOKEN_LEDGER_MARKERS;
    else process.env.TOKEN_LEDGER_MARKERS = saved;
  });
  const own = ship.shipOf(repo, session, 'main');
  assert.ok(own.begin({ ref: 'origin/main' }));
  return own;
}

/** A gated repository, and the mint run against it as the project. */
function minting(t) {
  const sb = sandbox(t);
  const repo = sb.repo();
  const tokens = path.join(repo, '.git', 'commit-gate');
  const has = (kind, sid = SESSION) => fs.existsSync(sb.token(repo, kind, sid));
  const skill = (name, extra) => sb.hook('PreToolUse', 'Skill', skillCall(repo, name), { CLAUDE_PROJECT_DIR: repo, ...extra });
  const typed = (text) => sb.hook('UserPromptSubmit', '', prompt(repo, text), { CLAUDE_PROJECT_DIR: repo });
  const clear = () => fs.rmSync(tokens, { recursive: true, force: true });
  return { sb, repo, tokens, has, skill, typed, clear };
}

describe('the mint writes a token for /commit and /ship and for nothing else', () => {
  test('writes the commit token on a commit-skill:commit call, and prints nothing', (t) => {
    const { has, skill } = minting(t);

    const r = skill('commit-skill:commit');

    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, '');
    assert.equal(has('commit'), true);
    assert.equal(has('ship-docs'), false);
  });

  for (const name of ['commit-skill:ship']) {
    test(`writes the ship-docs token on a ${name} call`, (t) => {
      const { has, skill } = minting(t);

      const r = skill(name);

      assert.equal(r.status, 0, r.stderr);
      assert.equal(has('ship-docs'), true);
      assert.equal(has('commit'), false);
    });
  }

  test('deletes an unspent commit token on any other skill, and keeps the ship-docs token', (t) => {
    const { sb, repo, has, skill } = minting(t);
    sb.mint(repo, 'commit');
    sb.mint(repo, 'ship-docs');

    const r = skill('simplify');

    assert.equal(r.status, 0, r.stderr);
    assert.equal(has('commit'), false);
    assert.equal(has('ship-docs'), true);
  });

  test("matches exact names only: another plugin's ship or commit skill mints nothing", (t) => {
    const { sb, repo, has, skill } = minting(t);
    sb.mint(repo, 'commit');

    for (const name of ['foo:ship', 'foo:commit', 'commit-skill:commit-all', 'ship-skill:shipit', 'ship-skill:ship']) {
      assert.equal(skill(name).status, 0);
      assert.equal(has('ship-docs'), false, name);
    }
    assert.equal(has('commit'), false);
  });

  test('writes the commit token when Todd types /commit or /commit-skill:commit', (t) => {
    const { has, typed, clear } = minting(t);
    for (const text of ['/commit', '/commit-skill:commit', '/commit only the docs']) {
      clear();

      const r = typed(text);

      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout, '');
      assert.equal(has('commit'), true, text);
    }
  });

  test('writes the ship-docs token when Todd types /ship or /commit-skill:ship', (t) => {
    const { has, typed, clear } = minting(t);
    for (const text of ['/ship', '/commit-skill:ship']) {
      clear();

      const r = typed(text);

      assert.equal(r.status, 0, r.stderr);
      assert.equal(has('ship-docs'), true, text);
    }
  });

  test('writes nothing for a prompt that is not a /commit or /ship command', (t) => {
    const { has, typed } = minting(t);
    for (const text of ['commit this', '/commitment', 'please run /commit', 'please run\n/commit', '/shipit', '/ship-skill:ship']) {
      const r = typed(text);

      assert.equal(r.status, 0, r.stderr);
      assert.equal(has('commit'), false, text);
      assert.equal(has('ship-docs'), false, text);
    }
  });

  test('deletes both unspent tokens on any other prompt', (t) => {
    // A /commit or /ship call that committed nothing would otherwise leave its
    // token for a commit by hand in a later turn.
    const { sb, repo, has, typed } = minting(t);
    sb.mint(repo, 'commit');
    sb.mint(repo, 'ship-docs');

    const r = typed('now fix the docs');

    assert.equal(r.status, 0, r.stderr);
    assert.equal(has('commit'), false);
    assert.equal(has('ship-docs'), false);
  });

  test('keeps both tokens on a task notification, which wakes the session mid-call', (t) => {
    // /commit runs its build in the background, the turn ends, and the build's
    // completion arrives as a prompt. That prompt is no new instruction: the
    // call that minted the token has not committed yet.
    const { sb, repo, has, typed } = minting(t);
    sb.mint(repo, 'commit');
    sb.mint(repo, 'ship-docs');

    const r = typed('<task-notification>\n<task-id>b1</task-id>\n<status>completed</status>\n</task-notification>');

    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, '');
    assert.equal(has('commit'), true);
    assert.equal(has('ship-docs'), true);
  });

  test('deletes both tokens on a typed prompt that only mentions a task notification', (t) => {
    const { sb, repo, has, typed } = minting(t);
    sb.mint(repo, 'commit');
    sb.mint(repo, 'ship-docs');

    const r = typed('why did the <task-notification> say failed?');

    assert.equal(r.status, 0, r.stderr);
    assert.equal(has('commit'), false);
    assert.equal(has('ship-docs'), false);
  });

  test('names the token after the session id in its environment, which the shell shares, not the payload', (t) => {
    // After /clear the payload carries a new session id, while the Bash shell
    // keeps the one its process started with. Both inherit the environment.
    const { sb, repo, has } = minting(t);

    const r = sb.hook('PreToolUse', 'Skill', skillCall(repo, 'commit-skill:commit', OTHER), { CLAUDE_PROJECT_DIR: repo });

    assert.equal(r.status, 0, r.stderr);
    assert.equal(has('commit'), true);
    assert.equal(has('commit', OTHER), false);
  });

  test("ignores a subagent's Skill call: it neither writes nor deletes a token", (t) => {
    // A subagent shares the session id, so its calls would act on the main
    // thread's token.
    const { sb, repo, has } = minting(t);
    const sub = (name) => sb.hook('PreToolUse', 'Skill',
      { ...skillCall(repo, name), agent_id: 'a48967d575704bd01', agent_type: 'general-purpose' },
      { CLAUDE_PROJECT_DIR: repo });

    assert.equal(sub('commit-skill:commit').status, 0);
    assert.equal(has('commit'), false);

    sb.mint(repo, 'commit');
    assert.equal(sub('code-review').status, 0);
    assert.equal(has('commit'), true);
  });

  test('deletes token files older than a day when it writes one', (t) => {
    const { sb, repo, tokens, has, skill } = minting(t);
    sb.mint(repo, 'ship-docs');
    const stale = path.join(tokens, `${OTHER}.commit`);
    fs.writeFileSync(stale, '');
    const old = new Date(Date.now() - 2 * 24 * 3600 * 1000);
    fs.utimesSync(stale, old, old);

    assert.equal(skill('commit-skill:commit').status, 0);

    assert.equal(fs.existsSync(stale), false);
    assert.equal(has('ship-docs'), true);
    assert.equal(has('commit'), true);
  });

  test('writes nothing for a session id that is not a plain id', (t) => {
    const { sb, repo, tokens } = minting(t);

    const r = sb.hook('PreToolUse', 'Skill', skillCall(repo, 'commit-skill:commit', '../../escape'),
      { CLAUDE_PROJECT_DIR: repo, CLAUDE_CODE_SESSION_ID: '../../escape' });

    assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.existsSync(tokens), false);
    assert.equal(fs.existsSync(path.join(repo, 'escape.commit')), false);
  });

  test('resolves the git directory from the project directory, wherever the session has gone', (t) => {
    const { sb, repo, has } = minting(t);
    const outside = path.join(sb.root, 'outside');
    fs.mkdirSync(outside);

    const r = sb.hook('PreToolUse', 'Skill', { ...skillCall(repo, 'commit-skill:commit'), cwd: outside },
      { CLAUDE_PROJECT_DIR: repo });

    assert.equal(r.status, 0, r.stderr);
    assert.equal(has('commit'), true);
  });

  test('falls back to cwd with no project directory, and writes nothing outside a repository', (t) => {
    const { sb, repo, has } = minting(t);
    const outside = path.join(sb.root, 'outside');
    fs.mkdirSync(outside);

    assert.equal(sb.hook('PreToolUse', 'Skill', { ...skillCall(repo, 'commit-skill:commit'), cwd: outside }).status, 0);
    assert.equal(has('commit'), false);

    assert.equal(sb.hook('PreToolUse', 'Skill', skillCall(repo, 'commit-skill:commit')).status, 0);
    assert.equal(has('commit'), true);
  });
});

describe('the guard denies the commands that skip the git hook', () => {
  test('names the reason in the deny', (t) => {
    const sb = sandbox(t);
    const repo = sb.repo();
    const r = sb.hook('PreToolUse', 'Bash', bash(repo, 'git commit -n -m x'), { CLAUDE_PROJECT_DIR: repo });

    assert.match(JSON.parse(r.stdout).hookSpecificOutput.permissionDecisionReason, /\/commit/);
  });

  test('guards a command when the project is gated, wherever the cwd is', (t) => {
    // A session that cd-ed into an ungated directory still runs commands
    // against the project.
    const sb = sandbox(t);
    const repo = sb.repo();
    const open = sb.repo('open', { gated: false });

    const r = sb.hook('PreToolUse', 'Bash', bash(open, `git -C ${repo} commit -n -m x`), { CLAUDE_PROJECT_DIR: repo });

    assert.equal(verdict(r), 'deny');
  });

  test('guards a command when the cwd is gated, whatever the project is', (t) => {
    const sb = sandbox(t);
    const repo = sb.repo();
    const open = sb.repo('open', { gated: false });

    const r = sb.hook('PreToolUse', 'Bash', bash(repo, 'git commit -n -m x'), { CLAUDE_PROJECT_DIR: open });

    assert.equal(verdict(r), 'deny');
  });

  test('guards a command from a subdirectory of a gated repository', (t) => {
    const sb = sandbox(t);
    const repo = sb.repo();
    const sub = path.join(repo, 'src', 'deep');
    fs.mkdirSync(sub, { recursive: true });

    const r = sb.hook('PreToolUse', 'Bash', bash(sub, 'git commit -n -m x'), { CLAUDE_PROJECT_DIR: sub });

    assert.equal(verdict(r), 'deny');
  });

  test('guards a command from a linked worktree of a gated repository', (t) => {
    const sb = sandbox(t);
    const repo = sb.repo();
    const tree = path.join(sb.root, 'tree');
    sb.git(repo, 'worktree', 'add', '-q', '-b', 'side', tree);

    const r = sb.hook('PreToolUse', 'Bash', bash(tree, 'git commit -n -m x'), { CLAUDE_PROJECT_DIR: tree });

    assert.equal(verdict(r), 'deny');
  });
});

describe('the guard denies a push outside /ship and every deploy', () => {
  // Run in a gated repository that is both the project and the cwd.
  const guarded = (t) => {
    const sb = sandbox(t);
    const repo = sb.repo();
    const run = (command, payload = {}, extra = {}) => sb.hook('PreToolUse', 'Bash',
      { ...bash(repo, command), ...payload }, { CLAUDE_PROJECT_DIR: repo, ...extra });
    return { sb, repo, run };
  };

  test('a /ship call makes room for pushes until the next plain prompt, and never for a deploy', (t) => {
    const { sb, repo, run } = guarded(t);
    const skill = (name, payload = {}) => sb.hook('PreToolUse', 'Skill', { ...skillCall(repo, name), ...payload },
      { CLAUDE_PROJECT_DIR: repo });
    const typed = (text) => sb.hook('UserPromptSubmit', '', prompt(repo, text), { CLAUDE_PROJECT_DIR: repo });
    const push = () => verdict(run('git push origin HEAD:main'));

    assert.equal(push(), 'deny');

    assert.equal(skill('commit-skill:ship').status, 0);
    assert.equal(push(), 'allow');
    assert.equal(verdict(run('ship-run --to-default')), 'allow');
    assert.equal(skill('commit-skill:commit').status, 0);
    assert.equal(push(), 'allow');
    assert.equal(skill('code-review').status, 0);
    assert.equal(push(), 'allow');
    assert.equal(typed('<task-notification>\n<task-id>b1</task-id>\n</task-notification>').status, 0);
    assert.equal(push(), 'allow');
    assert.equal(verdict(run('npm run deploy')), 'deny');
    assert.equal(verdict(run('git push --no-verify')), 'deny');

    assert.equal(typed('now fix the docs').status, 0);
    assert.equal(push(), 'deny');

    assert.equal(skill('commit-skill:ship', { agent_id: 'a48967d575704bd01', agent_type: 'general-purpose' }).status, 0);
    assert.equal(push(), 'deny');
  });

  test('a typed /commit ends the /ship window, as any other prompt does', (t) => {
    const { sb, repo, run } = guarded(t);
    const typed = (text) => sb.hook('UserPromptSubmit', '', prompt(repo, text), { CLAUDE_PROJECT_DIR: repo });

    assert.equal(typed('/ship').status, 0);
    assert.equal(verdict(run('git push')), 'allow');

    assert.equal(typed('/commit fix the typo').status, 0);
    assert.equal(verdict(run('git push')), 'deny');
  });

  test('a prompt typed while this session\'s ship is open ends neither its pushes nor its docs commit', (t) => {
    const { sb, repo, run } = guarded(t);
    const typed = (text) => sb.hook('UserPromptSubmit', '', prompt(repo, text), { CLAUDE_PROJECT_DIR: repo });
    const has = (kind) => fs.existsSync(sb.token(repo, kind));
    const own = openShip(t, sb, repo, SESSION);
    for (const kind of ['ship', 'ship-docs', 'commit']) sb.mint(repo, kind);

    assert.equal(typed('qq, what is the average per day?').status, 0);
    assert.equal(verdict(run('ship-run --finish')), 'allow');
    assert.equal(has('ship-docs'), true);
    assert.equal(has('commit'), false, 'a hand-made commit gets no room');

    assert.equal(typed('/commit fix the typo').status, 0);
    assert.equal(verdict(run('ship-run --finish')), 'allow');
    assert.equal(has('ship-docs'), true);

    own.close();
    assert.equal(typed('thanks').status, 0);
    assert.equal(verdict(run('ship-run --finish')), 'deny');
    assert.equal(has('ship-docs'), false);
  });

  test('a ship open in a linked worktree keeps the window, as its tokens are shared', (t) => {
    const { sb, repo, run } = guarded(t);
    const wt = path.join(sb.root, 'wt');
    sb.git(repo, 'worktree', 'add', '-q', '-b', 'side', wt);
    openShip(t, sb, wt, SESSION);
    sb.mint(repo, 'ship');
    sb.hook('UserPromptSubmit', '', prompt(repo, 'a question'), { CLAUDE_PROJECT_DIR: repo });
    assert.equal(verdict(run('ship-run --finish')), 'allow');
  });

  test('another session\'s open ship, or this one\'s in another repository, keeps no window open', (t) => {
    const { sb, repo, run } = guarded(t);
    openShip(t, sb, repo, OTHER);
    openShip(t, sb, sb.repo('elsewhere'), SESSION);
    sb.mint(repo, 'ship');
    sb.hook('UserPromptSubmit', '', prompt(repo, 'a question'), { CLAUDE_PROJECT_DIR: repo });
    assert.equal(verdict(run('ship-run --finish')), 'deny');
  });

  test('a ship open with no ship token opens no window', (t) => {
    const { sb, repo, run } = guarded(t);
    openShip(t, sb, repo, SESSION);
    sb.hook('UserPromptSubmit', '', prompt(repo, 'a question'), { CLAUDE_PROJECT_DIR: repo });
    assert.equal(verdict(run('ship-run --finish')), 'deny');
  });

  test('only this session\'s ship token admits a push', (t) => {
    const { sb, repo, run } = guarded(t);

    sb.mint(repo, 'ship-docs');
    sb.mint(repo, 'commit');
    assert.equal(verdict(run('git push')), 'deny');

    sb.mint(repo, 'ship', OTHER);
    assert.equal(verdict(run('git push')), 'deny');

    sb.mint(repo, 'ship');
    assert.equal(verdict(run('git push')), 'allow');
  });

  test('reads the session id from the environment before the payload, as the mint does', (t) => {
    const { sb, repo, run } = guarded(t);
    sb.mint(repo, 'ship');

    assert.equal(verdict(run('git push', { session_id: OTHER })), 'allow');
  });

  test('reads the token in the project, wherever the cwd is', (t) => {
    const { sb, repo } = guarded(t);
    const open = sb.repo('open', { gated: false });
    sb.mint(repo, 'ship');

    const r = sb.hook('PreToolUse', 'Bash', bash(open, 'git push'), { CLAUDE_PROJECT_DIR: repo });

    assert.equal(verdict(r), 'allow');
  });
});

describe('the mint writes the ship token for /ship alone', () => {
  test('writes it on a commit-skill:ship call and a typed /ship or /commit-skill:ship', (t) => {
    const { has, skill, typed, clear } = minting(t);

    assert.equal(skill('commit-skill:ship').status, 0);
    assert.equal(has('ship'), true);
    for (const text of ['/ship', '/commit-skill:ship']) {
      clear();
      assert.equal(typed(text).status, 0);
      assert.equal(has('ship'), true, text);
    }
  });

  test('writes none on /commit, typed or called', (t) => {
    const { has, skill, typed } = minting(t);

    assert.equal(skill('commit-skill:commit').status, 0);
    assert.equal(typed('/commit').status, 0);
    assert.equal(has('ship'), false);
  });
});

describe('in a repository without the gate the hooks do nothing', () => {
  test('the mint writes no token directory on /commit, typed or called', (t) => {
    const sb = sandbox(t);
    const open = sb.repo('open', { gated: false });

    assert.equal(sb.hook('PreToolUse', 'Skill', skillCall(open, 'commit-skill:commit'), { CLAUDE_PROJECT_DIR: open }).status, 0);
    assert.equal(sb.hook('UserPromptSubmit', '', prompt(open, '/ship'), { CLAUDE_PROJECT_DIR: open }).status, 0);

    assert.equal(fs.existsSync(path.join(open, '.git', 'commit-gate')), false);
  });

  test('the mint writes no token into an ungated project when only the cwd is gated', (t) => {
    // The front starts Node for a gated cwd, but the mint writes into the
    // project, and that one is not gated.
    const sb = sandbox(t);
    const repo = sb.repo();
    const open = sb.repo('open', { gated: false });

    assert.equal(sb.hook('PreToolUse', 'Skill', skillCall(repo, 'commit-skill:commit'), { CLAUDE_PROJECT_DIR: open }).status, 0);

    assert.equal(fs.existsSync(path.join(open, '.git', 'commit-gate')), false);
    assert.equal(fs.existsSync(path.join(repo, '.git', 'commit-gate')), false);
  });

  test('the guard denies nothing', (t) => {
    const sb = sandbox(t);
    const open = sb.repo('open', { gated: false });

    for (const command of ['git commit -n -m x', 'env -i git commit -m x', 'commit-gate install', 'git push origin HEAD:main', 'npm run deploy']) {
      const r = sb.hook('PreToolUse', 'Bash', bash(open, command), { CLAUDE_PROJECT_DIR: open });
      assert.equal(verdict(r), 'allow', command);
    }
  });

  test('outside any repository both exit 0 and print nothing', (t) => {
    const sb = sandbox(t);
    const outside = path.join(sb.root, 'outside');
    fs.mkdirSync(outside);

    for (const r of [
      sb.hook('PreToolUse', 'Skill', skillCall(outside, 'commit-skill:commit'), { CLAUDE_PROJECT_DIR: outside }),
      sb.hook('PreToolUse', 'Bash', bash(outside, 'git commit -n -m x'), { CLAUDE_PROJECT_DIR: outside }),
    ]) {
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout, '');
    }
    assert.equal(fs.existsSync(path.join(outside, '.git')), false);
  });
});

describe('the fast path starts Node only for a gated repository and a command it could deny', () => {
  // The guard runs before every Bash call in every project the plugin is
  // enabled in. A fake node records that it ran; git and grep are real, so a
  // missing git cannot pass this by reading every repository as ungated.
  function fastPath(t) {
    const sb = sandbox(t);
    const bin = sb.bin('fast-bin', ['git', 'grep', 'cat']);
    const sentinel = path.join(sb.root, 'node-ran');
    fs.writeFileSync(path.join(bin, 'node'), `#!/bin/sh\n: > '${sentinel}'\ncat >/dev/null\n`, { mode: 0o755 });
    const guard = (cwd, project, command = 'git commit -n -m x') => sb.hook('PreToolUse', 'Bash', bash(cwd, command),
      { CLAUDE_PROJECT_DIR: project, PATH: bin });
    return { sb, bin, sentinel, guard };
  }

  test('starts Node in a gated repository', (t) => {
    const { sb, sentinel, guard } = fastPath(t);
    const repo = sb.repo();

    assert.equal(guard(repo, repo).status, 0);

    assert.equal(fs.existsSync(sentinel), true);
  });

  // The front starts Node only for a command that names one of the
  // classifier's WORDS, the words every denial needs (lib/command.js).
  test("the front's word patterns are the classifier's WORDS, in order", () => {
    const front = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'gated'), 'utf8');
    const patterns = /^ *(\*.*\*)\) ;;$/m.exec(front)?.[1];
    assert.ok(patterns, 'scripts/gated has no word patterns');
    const words = WORDS.source.split('|');
    assert.deepEqual(patterns.split('|').map((p) => p.slice(1, -1)), words);
    // Equal text matches the same in a glob and a regex only while each word
    // is letters, `-`, `_` and bracket classes of letters.
    for (const word of words) assert.match(word, /^(?:[A-Za-z_-]|\[[A-Za-z]+\])+$/, word);
  });

  test('starts Node in a gated repository for a denied command naming any one word', (t) => {
    const { sb, sentinel, guard } = fastPath(t);
    const repo = sb.repo();

    const missed = ['git commit -n -m x', 'git push', 'GIT_CONFIG_KEY_0=core.hooksPath make',
      'CLAUDECODE= make', 'env -i sh', 'npm run deploy', 'ship-run', 'git com\\\nmit -n -m x'].filter((command) => {
      assert.ok(denial(command, () => false), command);
      fs.rmSync(sentinel, { force: true });
      assert.equal(guard(repo, repo, command).status, 0);
      return !fs.existsSync(sentinel);
    });

    assert.deepEqual(missed, []);
  });

  test('does not start Node in a gated repository for a command that names no word', (t) => {
    const { sb, bin, sentinel, guard } = fastPath(t);
    const repo = sb.repo();

    for (const command of ['ls -la', 'cat README.md | head -20', 'node --test test/x.test.js']) {
      assert.equal(guard(repo, repo, command).status, 0);
    }
    // The words in the Bash call's description are not the command's.
    const described = { ...bash(repo, 'ls -la'), tool_input: { command: 'ls -la', description: 'List git and env files' } };
    assert.equal(sb.hook('PreToolUse', 'Bash', described, { CLAUDE_PROJECT_DIR: repo, PATH: bin }).status, 0);

    assert.equal(fs.existsSync(sentinel), false);
  });

  // `git` is not a word: each git check needs its verb or key.
  test('does not start Node in a gated repository for a read-only git command', (t) => {
    const { sb, sentinel, guard } = fastPath(t);
    const repo = sb.repo();

    for (const command of ['git status', 'git log -5', 'git diff --stat']) {
      assert.equal(denial(command, () => false), null, command);
      assert.equal(guard(repo, repo, command).status, 0);
    }

    assert.equal(fs.existsSync(sentinel), false);
  });

  test('does not start Node in an ungated repository or outside one', (t) => {
    const { sb, sentinel, guard } = fastPath(t);
    const open = sb.repo('open', { gated: false });

    assert.equal(guard(open, open).status, 0);
    assert.equal(guard(os.tmpdir(), os.tmpdir()).status, 0);

    assert.equal(fs.existsSync(sentinel), false);
  });
});

describe('the mint starts Node only when it could write or delete a token', () => {
  // The mint runs on every prompt and Skill call. A fake node records that it
  // ran; git and grep are real.
  function fastMint(t) {
    const sb = sandbox(t);
    const bin = sb.bin('fast-bin', ['git', 'grep', 'cat']);
    const sentinel = path.join(sb.root, 'node-ran');
    fs.writeFileSync(path.join(bin, 'node'), `#!/bin/sh\n: > '${sentinel}'\ncat >/dev/null\n`, { mode: 0o755 });
    const repo = sb.repo();
    const ran = (r) => {
      assert.equal(r.status, 0, r.stderr);
      const did = fs.existsSync(sentinel);
      fs.rmSync(sentinel, { force: true });
      return did;
    };
    const typed = (text, project = repo, extra = {}) => ran(sb.hook('UserPromptSubmit', '', prompt(project, text),
      { CLAUDE_PROJECT_DIR: project, PATH: bin, ...extra }));
    const skill = (name, project = repo, extra = {}) => ran(sb.hook('PreToolUse', 'Skill', skillCall(project, name),
      { CLAUDE_PROJECT_DIR: project, PATH: bin, ...extra }));
    return { sb, repo, typed, skill };
  }

  test('does not start Node for a plain prompt or another Skill call with no token held', (t) => {
    const { typed, skill } = fastMint(t);

    assert.equal(typed('what next?'), false);
    assert.equal(typed('please /commit this'), false);
    assert.equal(skill('simplify'), false);
    assert.equal(skill('other:commit'), false);
  });

  test('starts Node for /commit and /ship, typed or called', (t) => {
    const { typed, skill } = fastMint(t);

    for (const text of ['/commit', '/ship', '/commit-skill:commit', '/commit-skill:ship now', '/commit\nthe docs']) {
      assert.equal(typed(text), true, text);
    }
    for (const name of ['commit', 'commit-skill:commit', 'ship', 'commit-skill:ship']) assert.equal(skill(name), true, name);
  });

  test('starts Node for a plain prompt while a token is held, and not for a task notification', (t) => {
    const { sb, repo, typed } = fastMint(t);

    for (const kind of ['commit', 'ship-docs', 'ship']) {
      sb.mint(repo, kind);
      assert.equal(typed('what next?'), true, kind);
      assert.equal(typed('<task-notification>done</task-notification>'), false, kind);
      fs.rmSync(sb.token(repo, kind));
    }
    sb.mint(repo, 'ship', OTHER);
    assert.equal(typed('what next?'), false, "another session's token");
  });

  test('starts Node for another Skill call only while a commit token is held', (t) => {
    const { sb, repo, skill } = fastMint(t);

    sb.mint(repo, 'ship');
    assert.equal(skill('simplify'), false);
    sb.mint(repo, 'commit');
    assert.equal(skill('simplify'), true);
  });

  test("reads the payload's session id when the environment has none", (t) => {
    const { sb, repo, typed } = fastMint(t);

    sb.mint(repo, 'commit');
    assert.equal(typed('what next?', repo, { CLAUDE_CODE_SESSION_ID: '' }), true);
  });

  test('finds the tokens of a linked worktree in the common git directory', (t) => {
    const { sb, repo, typed, skill } = fastMint(t);
    const tree = path.join(sb.root, 'tree');
    sb.git(repo, 'worktree', 'add', '-q', '-b', 'side', tree);

    assert.equal(typed('what next?', tree), false);
    assert.equal(typed('/commit', tree), true);
    sb.mint(repo, 'commit');
    assert.equal(typed('what next?', tree), true);
    assert.equal(skill('simplify', tree), true);
  });

  // The front starts Node for a name that starts with one of GRANTS' names.
  test("the front's grant names are GRANTS' names, in order", () => {
    const front = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'gated'), 'utf8');
    const gate = fs.readFileSync(path.join(__dirname, '..', 'bin', 'commit-gate'), 'utf8');
    const patterns = /^grant\(\) \{\n {2}case \$1 in\n {4}(\S+)\) return 0 ;;$/m.exec(front)?.[1];
    assert.ok(patterns, 'scripts/gated has no grant patterns');
    const names = [...gate.matchAll(/names: new Set\(\[([^\]]*)\]\)/g)]
      .flatMap((m) => m[1].split(',').map((n) => n.trim().replace(/^'|'$/g, '')));
    assert.ok(names.length >= 4, 'bin/commit-gate has no GRANTS');
    assert.deepEqual(patterns.split('|'), names.map((n) => `${n}*`));
    for (const name of names) assert.match(name, /^[A-Za-z:-]+$/, name);
  });
});

describe('hooks.json wires the three hooks', () => {
  const cfg = () => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'hooks', 'hooks.json'), 'utf8'));

  for (const [event, matcher, sub] of [
    ['PreToolUse', 'Skill', 'mint'],
    ['UserPromptSubmit', '', 'mint'],
    ['PreToolUse', 'Bash', 'guard'],
  ]) {
    test(`runs ${sub} on ${event}${matcher ? ` ${matcher}` : ''}, through the plugin root, with a timeout that never binds`, () => {
      assert.deepEqual(hookCommands(event, matcher), [`"\${CLAUDE_PLUGIN_ROOT}/scripts/gated" ${sub}`]);
      const hooks = (cfg().hooks[event] || []).filter((e) => (e.matcher ?? '') === matcher).flatMap((e) => e.hooks);
      assert.equal(hooks[0].timeout, 86400);
    });
  }
});

function verdict(r) {
  assert.equal(r.status, 0, r.stderr);
  if (r.stdout.trim() === '') return 'allow';
  const out = JSON.parse(r.stdout).hookSpecificOutput;
  assert.equal(out.hookEventName, 'PreToolUse');
  return out.permissionDecision;
}
