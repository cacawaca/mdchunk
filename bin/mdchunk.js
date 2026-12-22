#!/usr/bin/env node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { chunkMarkdown, renderChunk } from '../src/index.js';

const USAGE = `mdchunk - split Markdown for search and RAG without breaking code, tables or offsets

Usage:
  mdchunk <file, folder or -> ...      prints one JSON object per line

Options:
  --target <n>     preferred chunk size in ~tokens (default 400)
  --max <n>        hard limit in ~tokens (default 800, or target if larger)
  --min <n>        join smaller sections with the next one (default target / 4)
  --overlap <n>    repeat up to n ~tokens of whole sentences from the previous chunk
                   of the same section (default 0)
  --offsets <unit> utf16 (JavaScript, default), codepoints (Python str) or bytes (UTF-8)
  --embed          add "embed": heading path + text, with table header or fence restored
  --list           show a readable table instead of JSON
  --version, --help

Token counts are estimates (~): 4 ASCII characters, 2.5 characters of other alphabets
or 1 CJK character per token.
Exit codes: 0 ok, 2 bad usage or unreadable input.
`;
const SKIPPED = new Set(['node_modules', '.git', 'dist', 'build', 'coverage', 'vendor']);

class UsageError extends Error {}

function options() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        target: { type: 'string' }, max: { type: 'string' }, min: { type: 'string' }, overlap: { type: 'string' }, offsets: { type: 'string', default: 'utf16' },
        embed: { type: 'boolean' }, list: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' },
      },
    });
  } catch (error) { throw new UsageError(`${error.message}\n\n${USAGE}`); }
}

function sizes(values) {
  const result = {};
  for (const name of ['target', 'max', 'min', 'overlap']) {
    if (values[name] === undefined) continue;
    result[name] = Number(values[name]);
    if (!Number.isInteger(result[name]) || result[name] < 0) throw new UsageError(`--${name} must be a whole number, not "${values[name]}"`);
  }
  return result;
}

function* markdownFiles(path) {
  if (path === '-') { yield path; return; }
  let stat;
  try { stat = statSync(path); } catch { throw new UsageError(`Cannot read ${path}: no such file or folder`); }
  if (!stat.isDirectory()) { yield path; return; }
  for (const entry of readdirSync(path, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (entry.isDirectory() ? !SKIPPED.has(entry.name) : /\.(?:md|markdown|mdx)$/i.test(entry.name)) yield* markdownFiles(join(path, entry.name));
  }
}

const UNITS = {
  utf16: () => (offset) => offset,
  codepoints: (source) => converter(source, (code) => (code > 0xFFFF ? [1, 2] : [1, 1])),
  bytes: (source) => converter(source, (code) => [code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4, code > 0xFFFF ? 2 : 1]),
};

function converter(source, measure) {
  const table = new Uint32Array(source.length + 1);
  for (let i = 0, total = 0; i < source.length;) {
    const [size, width] = measure(source.codePointAt(i));
    total += size;
    for (let k = 1; k <= width; k++) table[i + k] = total;
    i += width;
  }
  return (offset) => table[offset];
}

function list(file, chunks) {
  const sizes = chunks.map(({ tokens }) => tokens).sort((a, b) => a - b);
  console.log(`${file === '-' ? 'stdin' : file}: ${chunks.length} chunks${sizes.length ? `, ~${sizes[0]} to ~${sizes.at(-1)} tokens, median ~${sizes[sizes.length >> 1]}` : ''}`);
  for (const { lines, tokens, headings, split, part, overlap, oversized, text } of chunks) {
    const flags = [split && `${split} ${part.join('/')}`, overlap && `+${overlap} overlap`, oversized && 'OVERSIZED'].filter(Boolean).join(', ');
    const where = headings.join(' > ') || text.trim().split('\n')[0];
    console.log(`  ${`L${lines.join('-')}`.padEnd(12)}${`~${tokens}`.padStart(6)}  ${where.length > 70 ? `${where.slice(0, 69)}…` : where}${flags ? `  [${flags}]` : ''}`);
  }
}

function main() {
  const { values, positionals } = options();
  if (values.help) { process.stdout.write(USAGE); return 0; }
  if (values.version) { console.log(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version); return 0; }
  if (!positionals.length) { process.stderr.write(USAGE); return 2; }
  if (!(values.offsets in UNITS)) throw new UsageError(`--offsets must be one of ${Object.keys(UNITS).join(', ')}`);
  const settings = sizes(values);
  for (const file of positionals.flatMap((path) => [...markdownFiles(path)])) {
    const source = readFileSync(file === '-' ? 0 : file, 'utf8');
    let chunks;
    try { chunks = chunkMarkdown(source, settings); } catch (error) { throw error instanceof RangeError ? new UsageError(error.message) : error; }
    if (values.list) { list(file, chunks); continue; }
    const convert = UNITS[values.offsets](source);
    let out = '';
    for (const chunk of chunks) out += `${JSON.stringify({ source: file, ...chunk, start: convert(chunk.start), end: convert(chunk.end), ...(values.embed && { embed: renderChunk(chunk) }) })}\n`;
    process.stdout.write(out);
  }
  return 0;
}

process.stdout.on('error', (error) => { if (error.code !== 'EPIPE') throw error; }); // e.g. "| head"
try {
  process.exitCode = main();
} catch (error) {
  console.error(error instanceof UsageError ? error.message : `mdchunk: ${error.message}`);
  process.exitCode = 2;
}
