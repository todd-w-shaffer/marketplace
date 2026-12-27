'use strict';

// What the token-ledger suites share: throwaway repos with a bare remote. HOME
// points into the sandbox, so transcripts, the ledger and the ship markers
// never touch the real ~/.claude.

const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { openMarker, writeUnrecorded } = require('./cases');
const { baseSandbox, run } = require('./gate-sandbox');

const BIN = path.join(__dirname, '..', 'bin', 'token-ledger');

// ---------- sandbox ----------

function sandbox(t) {
  // No GIT_CONFIG_GLOBAL: the color.ui test writes $HOME/.gitconfig. The
  // runner's PATH, since the ledger has no installed copy to shadow.
  const base = baseSandbox(t, {
    prefix: 'token-ledger-',
    env: (root) => ({
      PATH: process.env.PATH,
      TOKEN_LEDGER_FILE: path.join(root, 'ledger.jsonl'),
      TOKEN_LEDGER_MARKERS: path.join(root, 'markers.json'),
    }),
  });
  const { root, home, env, envWith } = base;
  const projects = path.join(home, '.claude', 'projects', '-sandbox');
  fs.mkdirSync(projects, { recursive: true });

  let nextId = 0;
  const sb = {
    ...base,
    projects,
    lockFile: env.TOKEN_LEDGER_FILE + '.lock',
    errorsFile: env.TOKEN_LEDGER_FILE + '.errors',

    gitStatus(cwd, ...args) {
      return run('git', args, { cwd, env }).status;
    },

    // A run with its status and stderr kept, which `ledger` drops.
    ledgerRun(cwd, session, args, { env: extra = {}, input } = {}) {
      return run(process.execPath, [BIN, ...args], {
        cwd, env: envWith({ CLAUDE_CODE_SESSION_ID: session, ...extra }), input,
      });
    },

    ledger(cwd, session, ...args) {
      const r = sb.ledgerRun(cwd, session, args);
      if (r.status !== 0) throw new Error(`token-ledger ${args.join(' ')} failed:\n${r.stderr}`);
      return r.stdout;
    },

    // The hook's run, which waits for the detached recorder it starts.
    sessionEnd(session, input) {
      return sb.ledgerRun(sb.root, session, ['session-end'], { input, env: { TOKEN_LEDGER_SESSION_END_WAIT: '1' } });
    },

    // Writes one API call to a session's transcript, timestamped now, with the
    // `cwd` and `gitBranch` every real line carries, and returns the timestamp.
    // `dup` writes it twice, as Claude Code does for a call with several blocks.
    // `again` writes the previous call once more under a later timestamp, as
    // Claude Code does when a call's blocks land seconds apart.
    spend(session, {
      model = 'claude-haiku-4-5', sub = false, dup = false, again = false, cwd = root, gitBranch = 'main',
      project = projects, ...usage
    } = {}) {
      if (!again) ++nextId;
      tick();
      const file = sub
        ? path.join(project, session, 'subagents', 'agent-1.jsonl')
        : path.join(project, session + '.jsonl');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const timestamp = new Date().toISOString();
      const line = JSON.stringify({
        type: 'assistant', timestamp, cwd, gitBranch,
        message: { id: `msg_${nextId}`, model, usage },
      }) + '\n';
      fs.appendFileSync(file, dup ? line + line : line);
      tick();
      return timestamp;
    },

    rows() {
      try {
        return fs.readFileSync(env.TOKEN_LEDGER_FILE, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
      } catch { return []; }
    },

    writeRows(rows) {
      fs.writeFileSync(env.TOKEN_LEDGER_FILE, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
    },

    // The repo's open ship, read from this sandbox's markers.
    marker(repo) {
      process.env.TOKEN_LEDGER_MARKERS = env.TOKEN_LEDGER_MARKERS;
      return openMarker(repo);
    },

    // Opens an unrecorded ship of `repo`, as an older ship-run left one, in this sandbox's marker file.
    unrecorded(repo, session) {
      process.env.TOKEN_LEDGER_MARKERS = env.TOKEN_LEDGER_MARKERS;
      return writeUnrecorded(repo, session);
    },

    // A bare remote with one commit on main, and a clone tracking it.
    repo(name = 'work') {
      return base.clone(name);
    },

    // Writes a file and commits it by hand, as /commit does before it tallies.
    commit(cwd, file, body = file + '\n', subject = 'add ' + file) {
      fs.writeFileSync(path.join(cwd, file), body);
      sb.git(cwd, 'add', file);
      sb.git(cwd, 'commit', '-q', '-m', subject);
      return sb.git(cwd, 'rev-parse', 'HEAD');
    },

    // /commit end to end: spend, commit, tally.
    tracked(cwd, session, file, spend = { input_tokens: 1e6 }) {
      sb.spend(session, spend);
      const sha = sb.commit(cwd, file);
      sb.ledger(cwd, session, 'commit', '--sha', sha);
      return sha;
    },
  };
  return sb;
}

// Transcript windows are split on millisecond timestamps, so keep each
// write and each run in a millisecond of its own.
function tick() {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3);
}

const last = (rows, kind) => rows.filter((r) => r.kind === kind).at(-1);

function worktree(sb, branch = 'feature') {
  const main = sb.repo();
  sb.git(main, 'remote', 'set-head', 'origin', 'main');
  const wt = path.join(sb.root, 'work-feature');
  sb.git(main, 'worktree', 'add', '-q', '-b', branch, wt);
  assert.equal(sb.gitStatus(wt, 'rev-parse', '@{u}'), 128, `${branch} has no upstream`);
  return { main, wt };
}

function writeRules(dir, body) {
  fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.claude', 'token-ledger.json'),
    typeof body === 'string' ? body : JSON.stringify(body));
}

module.exports = { BIN, sandbox, tick, last, worktree, writeRules };
