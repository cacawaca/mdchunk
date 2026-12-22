import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chunkMarkdown, estimateTokens } from '../src/index.js';

let seed = 1;
const random = (n) => { // mulberry32
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) % n;
};
const pick = (list) => list[random(list.length)];
const WORDS = ['alpha', 'the', 'run', 'Москва', 'файл', 'это', '東京', '🚀', '`a|b`', 'x_y', '**bold**', 'https://a.io/b?c=1', 'т.', 'д.', 'e.g.', 'Ёж', '👩‍💻', 'don\'t'];
const sentence = () => `${pick(['The', 'Наш', 'A', '«Да»'])} ${Array.from({ length: 1 + random(14) }, () => pick(WORDS)).join(' ')}${pick(['.', '!', '?', '…', '.)'])}`;
const times = (n, make, glue) => Array.from({ length: n }, make).join(glue);

// Every generated part says whether it must stay in one chunk.
const PARTS = [
  () => ({ text: `${'#'.repeat(1 + random(4))} ${pick(WORDS)} ${random(100)}` }),
  () => ({ text: times(1 + random(12), sentence, pick([' ', '\n'])) }),
  () => ({ text: times(1 + random(8), () => `${pick(['- ', '* ', '1. ', '  - '])}${sentence()}`, '\n') }),
  () => { const mark = pick(['```', '~~~', '````']); return { text: `${mark}js\n${times(random(25), () => pick(['', '# not a heading', '| not | table |', '  const x = 1; // y', '```x', '- no list', 'строка']), '\n')}\n${mark}`, whole: true }; },
  () => ({ text: `| a | b |\n|---|:-:|\n${times(1 + random(20), () => `| ${pick(WORDS).replace('|', '\\|')} | ${random(1000)} |`, '\n')}`, whole: true }),
  () => ({ text: times(1 + random(4), () => `> ${sentence()}`, '\n') }),
  () => ({ text: `<!-- hidden\n\n${sentence()} -->`, whole: true }),
  () => ({ text: `$$\nx = ${random(99)}\n\ny\n$$`, whole: true }),
  () => ({ text: 'x'.repeat(random(3000)) || 'x' }),
  () => ({ text: '---' }),
];

function document() {
  let text = random(4) ? '' : '---\ntitle: T\ntags: [a, b]\n---\n\n';
  const whole = [];
  for (let n = random(25); n > 0; n--) {
    const part = pick(PARTS)();
    if (part.whole) whole.push([text.length, text.length + part.text.length]);
    text += part.text + pick(['\n\n', '\n\n\n', '\n \n']);
  }
  return { text, whole };
}

const check = (source, options) => {
  const chunks = chunkMarkdown(source, options);
  let covered = 0;
  for (const { text, start, end, oversized, prefix = '', tokens, overlap = 0 } of chunks) {
    assert.equal(source.slice(start, end), text);
    assert.ok(text.trim(), 'no empty chunks');
    assert.ok(start + overlap >= covered, 'only the declared overlap repeats text');
    const gap = source.slice(covered, start + overlap);
    if (covered === 0 && /^---\r?\ntitle/.test(source)) assert.match(gap.replace(/\r/g, ''), /^---\ntitle: T\ntags: \[a, b\]\n---\s*$/);
    else assert.equal(gap.trim(), '', 'nothing but white space is left out');
    assert.equal(tokens > options.max, Boolean(oversized));
    if (oversized) assert.match(prefix + text, /^\|---\|/m, 'only a long table row may exceed the limit');
    covered = end;
  }
  if (chunks.length) assert.equal(source.slice(covered).trim(), '');
  return chunks;
};

test('offsets are exact, nothing is lost, limits hold, code and tables stay whole (LF and CRLF)', () => {
  let cutsAllowed = 0;
  for (let round = 0; round < 1500; round++) {
    const { text, whole } = document();
    const target = 20 + random(200);
    const options = { target, max: target + random(200), min: random(20), overlap: random(2) * random(20) };
    const chunks = check(text, options);
    for (const [from, to] of whole) {
      const inside = chunks.some(({ start, end }) => start <= from && end >= to);
      // Splitting is only allowed when the part (with the headings above it) does not fit.
      if (!inside && estimateTokens(text.slice(from, to)) < options.max / 2) assert.fail(`cut a small block:\n${text.slice(from, to)}\n${JSON.stringify(options)}`);
      if (!inside) cutsAllowed++;
    }
    const windows = check(text.replace(/\n/g, '\r\n'), options);
    assert.deepEqual(windows.map(({ id }) => id), chunks.map(({ id }) => id), 'line endings do not change ids');
    assert.deepEqual(windows.map(({ lines }) => lines), chunks.map(({ lines }) => lines));
  }
  assert.ok(cutsAllowed > 50, 'the test must also reach blocks that are too large');
});

test('no chunk contains half a surrogate pair', () => {
  for (const { text } of chunkMarkdown('🚀'.repeat(500), { target: 7, max: 9 })) assert.ok(text.isWellFormed?.() ?? true);
});
