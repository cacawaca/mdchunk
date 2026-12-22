import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BIN = fileURLToPath(new URL('../bin/mdchunk.js', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'mdchunk-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const run = (args, input) => spawnSync(process.execPath, [BIN, ...args], { cwd: dir, input, encoding: 'utf8' });
const rows = ({ stdout }) => stdout.trim().split('\n').map((line) => JSON.parse(line));

const source = `\uFEFF# Привет 🚀\r\n\r\n${'Это предложение с 🚀. '.repeat(30)}\r\n`;

test('offsets in every unit point at the same text', () => {
  writeFileSync(join(dir, 'a.md'), source);
  const sizes = ['a.md', '--target', '40', '--max', '60'];
  const utf16 = rows(run(sizes));
  const points = rows(run([...sizes, '--offsets', 'codepoints']));
  const bytes = rows(run([...sizes, '--offsets', 'bytes']));
  assert.ok(utf16.length > 2);
  utf16.forEach(({ start, end, text }, n) => {
    assert.equal(source.slice(start, end), text);
    assert.equal([...source].slice(points[n].start, points[n].end).join(''), text);
    assert.equal(Buffer.from(source).subarray(bytes[n].start, bytes[n].end).toString(), text);
  });
});

test('folders, stdin, --embed, --list, errors', () => {
  mkdirSync(join(dir, 'docs/node_modules'), { recursive: true });
  writeFileSync(join(dir, 'docs/b.md'), '# B\n\n## C\n\ntext\n');
  writeFileSync(join(dir, 'docs/node_modules/x.md'), '# no\n');
  assert.deepEqual(rows(run(['docs'])).map((row) => row.text), ['# B\n\n## C\n\ntext']);
  assert.equal(rows(run(['-', '--embed'], '# B\n\ntext'))[0].embed, 'B\n\n# B\n\ntext');
  assert.match(run(['docs', '--list']).stdout, /1 chunks?, .*\n {2}L1-5 .* B > C\n/);
  assert.equal(run([]).status, 2);
  for (const args of [['gone.md'], ['a.md', '--nope'], ['a.md', '--target', 'x'], ['a.md', '--target', '10', '--max', '5'], ['a.md', '--offsets', 'miles']]) {
    const { status, stderr } = run(args);
    assert.equal(status, 2, args.join(' '));
    assert.doesNotMatch(stderr, /\n\s+at /);
  }
});
