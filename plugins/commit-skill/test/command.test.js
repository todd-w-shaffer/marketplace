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
