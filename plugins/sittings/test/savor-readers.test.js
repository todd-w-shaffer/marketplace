'use strict';

// The savor skill is one file per reader. § Modes of SKILL.md holds the reader
// table, which names the files each reader loads. These tests hold the table
// to the files on disk, every § reference to a heading, and the Phase 3
// agent's reading list to its byte budget.
//
// Run: node --test plugins/sittings/test/*.test.js

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const SKILL_DIR = path.join(__dirname, '..', 'skills', 'savor');

// The Phase 3 agent reads its files on every turn. Raise this number only in a
// commit of its own, so each rise is a decision someone made.
const PHASE3_BUDGET_BYTES = 9000;

// The leads that may launch the historical reviewer; decision mode launches none.
const REVIEWING_LEADS = ['full-mode lead', 'launch lead'];
const LEAD_ROWS = [...REVIEWING_LEADS, 'decision lead'];
const READERS = [...LEAD_ROWS, 'historical reviewer', 'Phase 3 agent'];

function skillFiles() {
  return fs.readdirSync(SKILL_DIR).filter((name) => name.endsWith('.md')).sort();
}

function read(name) {
  return fs.readFileSync(path.join(SKILL_DIR, name), 'utf8');
}

// The lines of `text` outside fenced code. A fence may sit inside a blockquote.
function unfenced(text) {
  const out = [];
  let fenced = false;
  for (const line of text.split('\n')) {
    if (/^(> ?)*```/.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (!fenced) out.push(line);
  }
  return out;
}

function headings(text) {
  return unfenced(text)
    .map((line) => /^#{1,6} (.+)$/.exec(line)?.[1])
    .filter(Boolean);
}

// A heading as a § reference names it: its parenthetical and the text after its
// first `:` removed.
function cut(heading) {
  return heading.replace(/\s*\([^)]*\)/g, '').split(':')[0].trim();
}

// Each § reference's name: from `§ ` to the first `'s`, `:`, `,`, `)`, `.`,
// the next `§`, or the end of the line.
function references(text) {
  const names = [];
  for (const line of unfenced(text)) {
    for (const match of line.matchAll(/§ ([^§]*)/g)) {
      names.push(match[1].split(/'s|[:,).]/)[0].trim());
    }
  }
  return names;
}

function resolves(name, cuts) {
  return cuts.some((heading) => name === heading || (name.startsWith(heading) && /\W/.test(name[heading.length])));
}

function section(text, heading) {
  const lines = text.split('\n');
  const start = lines.indexOf(`## ${heading}`);
  if (start < 0) return '';
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith('## '));
  return rest.slice(0, end < 0 ? undefined : end).join('\n');
}

const HEADER = '| Reader | Loads whole | Loads when |';

// The reader table in § Modes, as { reader: { whole: [...], when: [...] } }, or null.
function readerTable() {
  const lines = section(read('SKILL.md'), 'Modes').split('\n');
  const start = lines.indexOf(HEADER);
  if (start < 0) return null;
  const table = {};
  for (const line of lines.slice(start + 2)) {
    if (!line.startsWith('|')) break;
    const [reader, whole, when] = line.split('|').slice(1, -1).map((cell) => cell.trim());
    const files = (cell) => [...cell.matchAll(/`([^`]+\.md)`/g)].map((m) => m[1]);
    table[reader] = { whole: files(whole), when: files(when) };
  }
  return table;
}

function tableOrFail() {
  const table = readerTable();
  assert.ok(table, `§ Modes in SKILL.md holds no table with the header ${HEADER}`);
  return table;
}

function rowOf(reader) {
  const table = tableOrFail();
  assert.ok(table[reader], `the reader table has no row for ${reader}`);
  return table[reader];
}

describe('the savor reader table', () => {
  it('has one row for each reader', () => {
    const table = tableOrFail();
    assert.deepEqual(Object.keys(table).sort(), [...READERS].sort());
  });

  it('names only files that exist in the skill directory', () => {
    const table = tableOrFail();
    const present = new Set(skillFiles());
    for (const [reader, { whole, when }] of Object.entries(table)) {
      assert.ok(whole.length > 0, `${reader} loads no file whole`);
      for (const file of [...whole, ...when]) assert.ok(present.has(file), `${reader} names ${file}, which does not exist`);
    }
  });

  it("keeps the Phase 3 agent's files under the byte budget, with the rules and without decision mode", () => {
    const { whole } = rowOf('Phase 3 agent');
    const bytes = whole.reduce((sum, file) => sum + fs.statSync(path.join(SKILL_DIR, file)).size, 0);
    assert.ok(bytes < PHASE3_BUDGET_BYTES, `the Phase 3 agent's files total ${bytes} bytes, over ${PHASE3_BUDGET_BYTES}`);
    const text = whole.map(read).join('\n');
    assert.ok(text.includes('Never grow scope'), "the Phase 3 agent's files hold no § Rules");
    assert.ok(!text.includes('Decision mode needs a user to answer'), "the Phase 3 agent's files hold decision mode");
  });

  it("keeps launch mode out of the decision lead's files", () => {
    const { whole, when } = rowOf('decision lead');
    for (const file of [...whole, ...when]) {
      const found = headings(read(file)).filter((h) => h.includes('Launch mode'));
      assert.deepEqual(found, [], `${file} holds a launch-mode heading`);
    }
  });

  it("loads the historical reviewer's brief only when that reviewer triggers", () => {
    const brief = skillFiles().filter((file) => read(file).includes('You are a regression auditor'));
    assert.equal(brief.length, 1, 'the historical brief is not in exactly one file');
    for (const reader of LEAD_ROWS) {
      const { whole, when } = rowOf(reader);
      assert.ok(!whole.includes(brief[0]), `${reader} loads ${brief[0]} whole`);
      if (REVIEWING_LEADS.includes(reader)) assert.ok(when.includes(brief[0]), `${reader} does not list ${brief[0]} under Loads when`);
    }
  });
});

describe('the savor skill files', () => {
  it('give each heading a name no other heading in the directory has', () => {
    const seen = new Map();
    for (const file of skillFiles()) {
      for (const heading of headings(read(file))) {
        const name = cut(heading);
        assert.ok(!seen.has(name), `"${name}" is a heading in ${seen.get(name)} and ${file}`);
        seen.set(name, file);
      }
    }
  });

  it('resolve every § reference to a heading', () => {
    const cuts = skillFiles().flatMap((file) => headings(read(file)).map(cut));
    for (const file of skillFiles()) {
      for (const name of references(read(file))) {
        assert.ok(resolves(name, cuts), `${file}: § ${name} names no heading`);
      }
    }
  });

  it("name no repo file but the repo's checks doc", () => {
    for (const file of skillFiles()) {
      for (const [found] of read(file).matchAll(/docs\/[\w./-]*\w/g)) {
        assert.equal(found, 'docs/savor-checks.md', `${file} names ${found}`);
      }
    }
  });
});
