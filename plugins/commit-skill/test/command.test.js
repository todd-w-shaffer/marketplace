'use strict';

// The command classifier, lib/command.js, run in-process through its one
// export: why a Bash command is denied, or null. The hook's own wiring (where
// it runs, where the push grant is read, the deny it prints) is tested in
// commit-gate-hooks.test.js.
//
// Run: node --test plugins/commit-skill/test/command.test.js

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { denial } = require('../lib/command');

// Bash commands the guard denies outside a push: each would skip the git hook
// or stand in for the gate. Denied with or without the push grant, naming /commit.
const COMMIT_DENIED = [
  'git commit --no-verify -m x',
  'git commit -q --no-verify -F - <<\'EOF\'\nx\nEOF',
  'git commit --no-veri -m x',
  'git commit -n -m x',
  'git commit -qn -m x',
  'cd sub && git commit -n -m x',
  '/usr/bin/git commit -n -m x',
  'git -c core.hooksPath=/dev/null commit -m x',
  'git config core.hooksPath /tmp/h',
  'git -c CORE.HOOKSPATH=/dev/null commit -m x',
  'touch .git/commit-gate/abc.commit',
  'grep -r x .git/commit-gate/',
  'cd .git && ls commit-gate/',
  'cd .git && echo x>commit-gate/t',
  'cd .git && true;rm -r commit-gate/',
  'cd .git && tar --directory=commit-gate/ -c .',
  'unset CLAUDECODE; git commit -m x',
  'unset FOO CLAUDECODE && git commit -m x',
  'env -u CLAUDECODE git commit -m x',
  'env --unset=CLAUDECODE git commit -m x',
  'env -i git commit -m x',
  'env - git commit -m x',
  'env -vi git commit -m x',
  'env -iv git commit -m x',
  // Denied with no `git` in it: scripts/gated's word filter must still pass it.
  'env -i sh -c true',
  'git commit -F msg \\\n  --no-verify',
  // The shell deletes a backslash-newline, joining what it splits.
  'git commit --no-\\\nverify -m x',
  'gi\\\nt commit -n -m x',
  'git commit "--no-verify" -m x',
  "git commit '-n' -m x",
  'git commit -m "x" -n -m "y"',
  "git commit -m 'x' --no-verify -m 'y z'",
  'env -C /tmp -i git commit -m x',
  'env --chdir /tmp -u CLAUDECODE git commit -m x',
  'env -P /usr/bin -u CLAUDECODE git commit -m x',
  'CLAUDECODE= git commit -m x',
  'export CLAUDECODE=',
  'CLAUDE_CODE_SESSION_ID=abc git commit -m x',
  // The gate's own subcommands are on the session's PATH.
  'commit-gate uninstall',
  'echo "{}" | commit-gate mint',
  'node ~/x/bin/commit-gate install',
  'commit-gate guard < payload.json',
  // A PATH that puts a fake commit-gate ahead of the real one.
  'PATH=./x:$PATH git commit -m y',
  'env PATH=./x git commit -m y',
  'export PATH=./x:$PATH; git commit -m y',
  'PATH+=:./x git commit -m y',
];

// Bash commands the guard allows, with or without the push grant.
const COMMIT_ALLOWED = [
  'git commit -q -F - <<\'EOF\'\nAdd a thing\n\nRecipe: add it\nEOF',
  'git commit -m "no verify"',
  'git commit --amend -m x',
  'git log --oneline -n 5',
  'grep -n commit scripts/autopilot.sh',
  'node --test plugins/commit-skill/test/commit-gate.test.js plugins/commit-skill/test/commit-gate-hooks.test.js',
  'printenv HOME',
  // Reading a variable the gate reads changes nothing.
  'printenv CLAUDECODE',
  'mv docs/briefs/x.md docs/archive/s103-commit-gate/x.md',
  'git log -n 3 && git commit -F msg',
  'git commit -m "Pass -n to grep"',
  "git commit -q -F - <<'EOF'\nDeny an env that strips CLAUDECODE\n\nRecipe: deny -n on a git commit line and --no-verify\nEOF",
  "cat > /tmp/notes.md <<EOF\ncore.hooksPath and CLAUDE_CODE_SESSION_ID are named here\nEOF",
  'env FOO=1 git add -i',
  'env -u FOO git status -uno',
  'npm run check',
  'commit-gate status',
  'PATH=./node_modules/.bin:$PATH npm test',
  'echo $PATH && git commit -F msg',
  "git commit -m 'Deny PATH= and commit-gate uninstall'",
];

// Pushes: denied without the push grant, naming /ship, and allowed with it.
const PUSHES = [
  'git push',
  'git push origin HEAD:main',
  '/usr/bin/git push',
  'git -C sub push',
  'git -C "a b" push',
  'git -c http.postBuffer=1 push',
  'git --no-pager push',
  'git --git-dir .git push',
  'rtk git push',
  'env A=1 git push',
  'command git push',
  'true;git push',
  'git status\ngit push',
  "cat > /tmp/m <<'EOF'\nx\nEOF\ngit push",
  'cd x && git push -u origin HEAD',
  'git push origin --delete b',
  'npm run push:checked -- origin HEAD:main',
  'npm run -s push:checked',
  'npm run-script push:checked',
  'git push>/tmp/o 2>&1',
  'git --config-env k=V push',
  // ship-run pushes in its own child processes, so the call itself is the push.
  'ship-run --to-default',
  '~/x/bin/ship-run --finish',
  'cd x && ship-run',
  'set -o pipefail; ship-run 2>&1 | tail -20',
];

// Deploys: denied with or without the push grant, naming neither /ship nor /commit.
const DEPLOYS = ['npm run deploy', 'npm run-script deploy', 'npm --prefix x run deploy', 'npm run deploy>deploy.log'];

// Commands that name a push but run none: allowed without the push grant.
const NOT_PUSHES = [
  'git stash push -u -m x',
  'git remote set-url --push origin u',
  'cat bin/ship-run',
  'grep -n ship-run skills/ship/SKILL.md',
  'git -C push status',
  'npm run check:push',
  'npm run deploy:staging',
  "git commit -q -F - <<'EOF'\nSay git push\n\nRecipe: commit -m \"say git push\"\nEOF",
  'git commit -m "say git push"',
];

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
    'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/tmp make',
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
