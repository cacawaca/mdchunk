import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chunkMarkdown, estimateTokens, renderChunk, sentenceStarts } from '../src/index.js';

const small = { target: 40, max: 60, min: 0 };
const prose = (n, word = 'word') => `${Array.from({ length: n }, () => word).join(' ')}.`;
const sentences = (text) => sentenceStarts(text).map((start, n, all) => text.slice(start, all[n + 1]).trim());

test('sentences: abbreviations and initials do not end one (English and Russian)', () => {
  assert.deepEqual(sentences('Dr. Smith met J. R. Tolkien. Then he left! Really? Yes.'), ['Dr. Smith met J. R. Tolkien.', 'Then he left!', 'Really?', 'Yes.']);
  assert.deepEqual(sentences('Use tools, e.g. Git. Version 2.0 is out.'), ['Use tools, e.g. Git.', 'Version 2.0 is out.']);
  assert.deepEqual(sentences('В 1833 г. А. С. Пушкин жил в г. Москве на ул. Арбат. Потом уехал… «Куда?» — спросили его.'), ['В 1833 г. А. С. Пушкин жил в г. Москве на ул. Арбат.', 'Потом уехал…', '«Куда?» — спросили его.']);
  assert.deepEqual(sentences('Выручка 5 млн. руб. (см. рис. 3) и т. д. за год. Рост 3%.'), ['Выручка 5 млн. руб. (см. рис. 3) и т. д. за год.', 'Рост 3%.']);
  assert.deepEqual(sentences('これは文です。次の文です！'), ['これは文です。', '次の文です！']);
});

test('heading path: skipped levels, markup, setext, code that looks like a heading', () => {
  const source = `# Guide\n\n## Install **now**\n\n${prose(30)}\n\n#### Windows \`x64\`\n\n${prose(30)}\n\nUsage\n-----\n\n${prose(20)}\n\n\`\`\`sh\n# comment\n\`\`\`\n`;
  assert.deepEqual(chunkMarkdown(source, small).map(({ headings }) => headings.join('/')), ['Guide/Install now', 'Guide/Install now/Windows x64', 'Guide/Usage']);
});

test('a heading is never left at the end of a chunk', () => {
  const source = `# A\n\n${prose(38)}\n\n## B\n\n### C\n\n${prose(38)}\n`;
  const chunks = chunkMarkdown(source, small);
  assert.equal(chunks.length, 2);
  assert.match(chunks[1].text, /^## B\n\n### C/);
});

test('small neighbours are joined, but not across a parent', () => {
  const source = '# T\n\n## A\n\none\n\n## B\n\ntwo\n\n### B1\n\nthree\n\n# U\n\nfour\n';
  assert.deepEqual(chunkMarkdown(source).map(({ headings }) => headings), [['T'], ['U']]);
  assert.equal(chunkMarkdown(source, { target: 400, min: 0 }).length, 4); // "# T" has no text of its own and stays with A
});

test('a table is whole up to max, then splits by rows and repeats its header', () => {
  const table = (rows) => `| id | name |\r\n| -- | ---- |\r\n${Array.from({ length: rows }, (_, n) => `| ${n} | item ${n} |`).join('\r\n')}`;
  const [whole] = chunkMarkdown(table(6), small);
  assert.equal(whole.text, table(6));
  assert.equal(whole.split, undefined);
  const chunks = chunkMarkdown(`# T\r\n\r\n${table(40)}\r\n\r\nAfter.\r\n`, small);
  const parts = chunks.filter(({ split }) => split === 'table');
  assert.ok(parts.length > 3);
  assert.deepEqual(parts.map(({ part }) => part[0]), parts.map((_, n) => n + 1));
  for (const chunk of parts.slice(1)) assert.match(renderChunk(chunk), /^T\n\n\| id \| name \|\r\n\| -- \| ---- \|\r\n\| \d+ \| item \d+ \|\r\n/);
  assert.equal(parts.flatMap(({ text }) => text.match(/item \d+/g)).length, 40);
  assert.equal(chunks.at(-1).text, 'After.');
});

test('not a table: a pipe in prose, a horizontal rule under text', () => {
  const [chunk] = chunkMarkdown('a | b\nplain\n\ntext | more\n---\n\nend');
  assert.equal(chunk.split, undefined);
  assert.equal(chunkMarkdown('text\n---\n\nend', { min: 0, target: 9 })[0].headings[0], 'text');
});

test('split code keeps a valid fence around every part and prefers blank lines', () => {
  const functions = Array.from({ length: 8 }, (_, n) => `function f${n}() {\n  return ${n};\n}`).join('\n\n');
  const chunks = chunkMarkdown(`1. Step\n\n   \`\`\`js\n${functions.replace(/^/gm, '   ')}\n   \`\`\`\n`, small).filter(({ split }) => split === 'code');
  assert.ok(chunks.length > 1);
  for (const chunk of chunks) {
    const body = renderChunk({ ...chunk, headings: [] });
    assert.match(body, /^(?:1\. Step\n\n)?   ```js\n   function/);
    assert.match(body, /\}\n   ```$/);
  }
});

test('overlap repeats whole sentences, only inside a section', () => {
  const source = `# A\n\n${Array.from({ length: 12 }, (_, n) => `Sentence number ${n} is here.`).join(' ')}\n\n# B\n\n${prose(30)}\n`;
  const chunks = chunkMarkdown(source, { ...small, overlap: 15 });
  const [first, second] = chunks;
  assert.ok(second.overlap > 0);
  const repeated = second.text.slice(0, second.overlap).trim();
  assert.ok(first.text.endsWith(repeated));
  assert.match(repeated, /^Sentence number \d+ is here\.( Sentence number \d+ is here\.)*$/);
  assert.equal(chunks.at(-1).headings[0], 'B');
  assert.equal(chunks.at(-1).overlap, undefined);
});

test('ids depend on content: an edit changes one chunk, equal chunks stay distinct', () => {
  const part = (n, text) => `# H${n}\n\n${text}\n\n`;
  const before = chunkMarkdown(part(1, prose(30)) + part(2, prose(30, 'x')), small);
  const after = chunkMarkdown(part(0, prose(31)) + part(1, prose(30)) + part(2, prose(30, 'y')), small);
  assert.equal(after[1].id, before[0].id);
  assert.notEqual(after[2].id, before[1].id);
  const same = chunkMarkdown(part(1, prose(30)) + part(1, prose(30)), small);
  assert.equal(same[1].id, `${same[0].id}-2`);
});

test('front matter becomes metadata', () => {
  const source = '\uFEFF---\ntitle: "A: b"\ntags: [x, "y, z"]\nauthors:\n  - Ann\n  - Боб\ndraft: false\nweight: 3\nversion: 1.10.0\ndate: 2024-05-01\nsummary: >\n  two\n  lines\ndeep:\n  a: 1\n---\n# Hi\n';
  const [{ meta, text }] = chunkMarkdown(source);
  assert.equal(text, '# Hi');
  assert.deepEqual(meta, { title: 'A: b', tags: ['x', 'y, z'], authors: ['Ann', 'Боб'], draft: false, weight: 3, version: '1.10.0', date: '2024-05-01', summary: 'two lines', deep: '  a: 1' });
  assert.equal(chunkMarkdown('---\n\ntext\n\n---\n')[0].meta, undefined);
});

test('edges: empty input, unclosed fence, own tokenizer, bad sizes', () => {
  assert.deepEqual(chunkMarkdown(''), []);
  assert.deepEqual(chunkMarkdown(' \n\n'), []);
  assert.equal(chunkMarkdown('```js\n# x\n\n| a |\n')[0].text, '```js\n# x\n\n| a |');
  const words = chunkMarkdown(prose(50), { target: 10, max: 10, countTokens: (text) => text.split(/\s+/).filter(Boolean).length });
  assert.deepEqual(words.map(({ tokens }) => tokens), [10, 10, 10, 10, 10]);
  assert.throws(() => chunkMarkdown('x', { target: 100, max: 50 }), RangeError);
  assert.equal(estimateTokens('abcdefgh'), 2);
  assert.equal(estimateTokens('東京'), 2);
});
