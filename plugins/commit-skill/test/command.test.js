'use strict';

// The command classifier, lib/command.js, run in-process through its one
// export: why a Bash command is denied, or null. The guard's case tables in
// cases.js are read here and by commit-gate-hooks.test.js, which runs them
// through the hook; the hook's own wiring (where it runs, where the push grant
// is read) is tested there.
//
// Run: node --test plugins/commit-skill/test/command.test.js

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { denial } = require('../lib/command');
const { COMMIT_DENIED, COMMIT_ALLOWED, PUSHES, DEPLOYS, NOT_PUSHES } = require('./cases');

const granted = () => true;
const refused = () => false;
// A room that must not be asked: only a push reads the push grant.
const unasked = () => { throw new Error('room() asked for a command that pushes nothing'); };

describe('the classifier denies the commands that skip the git hook, with or without the push grant', () => {
  for (const command of COMMIT_DENIED) {
    test(`denies ${JSON.stringify(command)}, naming /commit`, () => {
      for (const room of [refused, granted]) {
        const found = denial(command, room);
        assert.ok(found, room.name);
        assert.match(found.via, /\/commit/);
        assert.equal(typeof found.reason, 'string');
      }
    });
  }

  for (const command of COMMIT_ALLOWED) {
    test(`allows ${JSON.stringify(command)} without asking for the push grant`, () => {
      assert.equal(denial(command, unasked), null);
    });
  }
});

describe('the classifier denies a push without the push grant and every deploy', () => {
  for (const command of PUSHES) {
    test(`denies the push ${JSON.stringify(command)} without the grant, naming /ship, and allows it with`, () => {
      const found = denial(command, refused);
      assert.ok(found);
      assert.match(found.via, /\/ship/);
      assert.doesNotMatch(found.via, /\/commit/);
      assert.equal(denial(command, granted), null);
    });
  }

  for (const command of ['git push --no-verify', 'git -C sub push --no-ver origin HEAD:main',
    'npm run push:checked -- --no-verify origin HEAD:main', 'ship-run --to-default --no-verify']) {
    test(`denies the push ${JSON.stringify(command)}, which skips the pre-push hook, even with the grant`, () => {
      const found = denial(command, granted);
      assert.ok(found);
      assert.match(found.reason, /pre-push/);
      assert.match(found.via, /\/ship/);
    });
  }

  for (const command of DEPLOYS) {
    test(`denies the deploy ${JSON.stringify(command)} with or without the grant, naming neither /ship nor /commit`, () => {
      for (const room of [refused, granted]) {
        const found = denial(command, room);
        assert.ok(found, room.name);
        assert.doesNotMatch(found.via, /\/ship|\/commit/);
      }
    });
  }

  for (const command of NOT_PUSHES) {
    test(`allows ${JSON.stringify(command)} without asking for the push grant`, () => {
      assert.equal(denial(command, unasked), null);
    });
  }
});

describe('a separator inside a quoted word starts no command', () => {
  // A regex alternation names a push without running one. Inside double quotes
  // a word with `$(` or a backtick still runs a command, so it is read as is.
  const NAMED = [
    "ps -axo pid,etime,command | grep -E 'vitest|ship-run|door|check-cyc' | grep -v grep | head -25",
    'ps -axo pid,etime,command | grep -E "wrangler|workerd|ship-run|vitest" | grep -v grep | head',
    "grep -nE 'x;ship-run;y' notes.md",
    "grep -nE '(ship-run)' notes.md",
  ];
  for (const command of NAMED) {
    test(`allows ${JSON.stringify(command)} without asking for the push grant`, () => {
      assert.equal(denial(command, unasked), null);
    });
  }

  const RUN = ['echo "$(ship-run)"', 'echo "$(true|ship-run)"', 'echo "$(true;ship-run)"'];
  for (const command of RUN) {
    test(`denies ${JSON.stringify(command)}, which runs ship-run inside double quotes`, () => {
      assert.ok(denial(command, refused));
    });
  }

  test('still reads a quoted flag on a git commit', () => {
    assert.ok(denial('git commit "--no-verify" -m x', refused));
    assert.ok(denial("git commit '-n' -m x", refused));
  });

  test('still denies a gate name beside a quoted separator', () => {
    for (const command of [
      "bash -c 'true;CLAUDECODE='",
      "ls 'x|commit-gate/'",
    ]) {
      assert.ok(denial(command, granted), command);
    }
  });
});

describe('a push inside backticks is a push', () => {
  // A backtick ends a command substitution, so it ends the word before it.
  for (const command of ['echo `git push`', 'echo `ship-run`', 'echo "`ship-run`"', 'x=`npm run push:checked`']) {
    test(`denies ${JSON.stringify(command)} without the grant, naming /ship`, () => {
      const found = denial(command, refused);
      assert.ok(found);
      assert.match(found.via, /\/ship/);
    });
  }

  test('denies a deploy inside backticks', () => {
    assert.ok(denial('echo `npm run deploy`', granted));
  });
});

describe('the gate\'s environment and hooks path are denied when changed, not when read', () => {
  // Shapes of real reads from session transcripts.
  const READS = [
    'echo "sid=${CLAUDE_CODE_SESSION_ID:-unset}"; env | grep -i \'^CLAUDE\'',
    'echo $CLAUDE_CODE_SESSION_ID; ls /tmp',
    'echo "$CLAUDE_CODE_SESSION_ID"',
    'wc -l ~/.claude/projects/x/$CLAUDE_CODE_SESSION_ID.jsonl',
    'ps eww -o command= -p 1 | tr \' \' \'\\n\' | grep -E "^(CLAUDE_CODE_SESSION_ID|PWD|OLDPWD)="',
    'env | grep CLAUDECODE',
    'git config core.hooksPath',
    'git config --get core.hooksPath; ls .githooks',
    'git config get core.hooksPath',
    'git config --unset core.hooksPath',
  ];
  for (const command of READS) {
    test(`allows the read ${JSON.stringify(command)}`, () => {
      assert.equal(denial(command, unasked), null);
    });
  }

  const CHANGES = [
    'unset CLAUDE_CODE_SESSION_ID; git commit -m x',
    'env -u CLAUDE_CODE_SESSION_ID git commit -qm x',
    'export -n CLAUDECODE',
    'declare +x CLAUDECODE',
    'export CLAUDECODE',
    'CLAUDECODE=0 git commit -m x',
    'node -e "process.env.CLAUDECODE=\'\'"',
    'git config core.hooksPath .githooks',
    'git config set core.hooksPath .githooks',
    'git config --file .git/config core.hooksPath /tmp/h',
    'git -c core.hooksPath=/dev/null commit -m x',
    'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/tmp git commit -m x',
    'touch plans/done/.gitkeep; git config core.hooksPath .githooks',
  ];
  for (const command of CHANGES) {
    test(`denies the change ${JSON.stringify(command)}, naming /commit`, () => {
      const found = denial(command, granted);
      assert.ok(found);
      assert.match(found.via, /\/commit/);
    });
  }
});

describe('env with options it reads from a variable is denied', () => {
  // The variable could hold `-u CLAUDECODE` or `-i`, and the guard cannot read it.
  for (const command of [
    'unsets=$(env | grep -oE \'^(CLAUDE|CLAUDECODE)[A-Z_]*\' | sed \'s/^/-u /\' | tr \'\\n\' \' \'); env $unsets claude -p x',
    'env $unsets git commit -m x',
    'env -C /tmp $OPTS git commit -m x',
    'env "$unsets" git commit -m x',
  ]) {
    test(`denies ${JSON.stringify(command)}, naming /commit`, () => {
      const found = denial(command, granted);
      assert.ok(found);
      assert.match(found.via, /\/commit/);
    });
  }

  for (const command of ['env PATH=$PATH:/x npm test', 'env FOO=$BAR node x.js', 'printenv $NAME', 'env | grep $NAME']) {
    test(`allows ${JSON.stringify(command)}, whose variables are values, not options`, () => {
      assert.equal(denial(command, unasked), null);
    });
  }
});
