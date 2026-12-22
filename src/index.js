import { createHash } from 'node:crypto';
import { parseBlocks } from './blocks.js';
import { parseFrontMatter } from './frontmatter.js';
import { splitBlock } from './split.js';
import { unitStarts } from './sentences.js';
import { weigh } from './tokens.js';

export { estimateTokens } from './tokens.js';
export { sentenceStarts } from './sentences.js';

/**
 * Split Markdown into chunks. For every chunk source.slice(chunk.start, chunk.end) === chunk.text.
 *
 * target   preferred size in tokens
 * max      hard limit; only a single table row may exceed it (then chunk.oversized is true)
 * min      smaller sections are joined with the next one
 * overlap  repeat up to this many tokens of whole sentences from the previous chunk of the same section
 * countTokens  your tokenizer, (text) => number; the default is an estimate
 */
export function chunkMarkdown(source, options = {}) {
  const { target = 400, max = Math.max(800, target), min = Math.floor(target / 4), overlap = 0, countTokens = weigh } = options;
  if (!(target > 0 && max >= target && min >= 0 && min <= target && overlap >= 0 && overlap < target)) throw new RangeError('Sizes must satisfy 0 <= min <= target <= max and 0 <= overlap < target');
  const { lines, blocks, frontMatter } = parseBlocks(source);
  const count = (start, end) => countTokens(source.slice(start, end));
  const context = { source, lines, count, countTokens };

  const groups = pack(withPaths(blocks), { target, max, min, context });
  const meta = frontMatter ? parseFrontMatter(frontMatter.text) : undefined;
  const seen = new Map();
  return groups.map((group, index) => {
    const start = overlap ? overlapStart(groups[index - 1], group, { overlap, max, context }) : group.start;
    const { end, prefix = '', suffix = '' } = group;
    const text = source.slice(start, end);
    const headings = commonPath(group.blocks);
    const tokens = Math.ceil(countTokens(prefix + text + suffix) - 1e-9);
    return {
      id: contentId(headings, prefix + text, seen),
      index,
      headings,
      text,
      start,
      end,
      lines: [lineAt(lines, start), lineAt(lines, Math.max(start, end - 1))],
      tokens,
      ...(group.part && { split: group.split, part: group.part }),
      ...(prefix && { prefix }),
      ...(suffix && { suffix }),
      ...(start < group.start && { overlap: group.start - start }),
      ...(tokens > max && { oversized: true }),
      ...(meta && { meta }),
    };
  });
}

/** The text to embed: heading path, then the chunk with its table header or code fence restored. */
export function renderChunk({ headings, prefix = '', text, suffix = '' }) {
  return `${headings.length ? `${headings.join(' > ')}\n\n` : ''}${prefix}${text}${suffix}`;
}

function withPaths(blocks) {
  const path = [];
  return blocks.map((block) => {
    if (block.type === 'heading') {
      while (path.length && path.at(-1).level >= block.level) path.pop();
      path.push({ level: block.level, title: block.title, id: block.start });
    }
    return { ...block, path: [...path] };
  });
}

const isHeading = ({ type }) => type === 'heading';
// Headings only introduce text; the place of a chunk is decided by the text itself.
const content = (blocks) => (blocks.every(isHeading) ? blocks : blocks.filter((block) => !isHeading(block)));
const depth = (blocks) => content(blocks)[0].path.length;

function pack(blocks, { target, max, min, context }) {
  const { count } = context;
  const groups = [];
  let current = [];
  const emit = (list, extra) => { if (list.length) groups.push({ start: list[0].start, end: list.at(-1).end, blocks: list, ...extra }); };
  // A heading must not be the last thing in a chunk: it moves on to the text it introduces.
  const flush = () => {
    let cut = current.length;
    while (cut > 0 && isHeading(current[cut - 1])) cut--;
    emit(current.slice(0, cut));
    current = cut ? current.slice(cut) : current;
  };

  for (const block of blocks) {
    const size = current.length ? count(current[0].start, current.at(-1).end) : 0;
    const joined = current.length ? count(current[0].start, block.end) : count(block.start, block.end);
    const onlyHeadings = current.every(isHeading);
    // A small section joins the next one only below the same parent, or it would lose its own heading path.
    const leavesParent = isHeading(block) && !onlyHeadings && block.path.length < depth(current);
    if (isHeading(block) && !onlyHeadings && (size >= min || leavesParent)) { flush(); joinTinyEnd(groups, { target, min, count }); }
    else if (!onlyHeadings && joined > (size < min ? max : target)) flush();
    const pending = current.length ? count(current[0].start, current.at(-1).end) : 0;
    if (current.length && !current.every(isHeading)) { current.push(block); continue; }

    const own = count(block.start, block.end);
    if (pending + own <= max - (current.length ? 1 : 0)) { current.push(block); continue; }
    if (pending > max / 2) { emit(current); current = []; } // a tower of long headings cannot travel together
    const first = current.length ? count(current[0].start, block.start) : 0;
    const pieces = splitBlock(block, { limit: target, first: Math.max(target - first, Math.min(target, max - first) / 2), context });
    pieces.forEach((piece, n) => {
      const list = n === 0 ? [...current, { ...block, ...piece }] : [{ ...block, ...piece }];
      emit(list, { prefix: piece.prefix, suffix: piece.suffix, ...(pieces.length > 1 && { split: block.type, part: [n + 1, pieces.length] }) });
    });
    current = [];
  }
  flush();
  emit(current);
  joinTinyEnd(groups, { target, min, count });
  return groups;
}

// The last small section below a parent (a two-line "License") joins the one before it.
function joinTinyEnd(groups, { target, min, count }) {
  const [before, last] = groups.slice(-2);
  if (!last || last.part || before.part || count(last.start, last.end) >= min || count(before.start, last.end) > target) return;
  const blocks = [...before.blocks, ...last.blocks];
  if (commonPath(blocks).length < Math.max(depth(before.blocks), depth(last.blocks)) - 1) return;
  groups.splice(-2, 2, { start: before.start, end: last.end, blocks });
}

function commonPath(blocks) {
  let shared = content(blocks)[0].path;
  for (const { path } of content(blocks)) {
    let n = 0;
    while (n < shared.length && n < path.length && shared[n].id === path[n].id) n++;
    shared = shared.slice(0, n);
  }
  return shared.map(({ title }) => title).filter(Boolean);
}

const PROSE = new Set(['paragraph', 'list', 'quote']);

function overlapStart(previous, group, { overlap, max, context }) {
  const { source, count, countTokens } = context;
  const last = previous?.blocks.at(-1);
  if (!last || !PROSE.has(last.type) || !PROSE.has(group.blocks[0].type)) return group.start;
  if (last.path.at(-1)?.id !== group.blocks[0].path.at(-1)?.id) return group.start;
  const size = countTokens((group.prefix ?? '') + source.slice(group.start, group.end) + (group.suffix ?? ''));
  const room = Math.min(overlap, max - size - 1);
  let start = group.start;
  for (let n = previous.blocks.length - 1; n >= 0 && PROSE.has(previous.blocks[n].type); n--) {
    const block = previous.blocks[n];
    for (const offset of unitStarts(source.slice(block.start, block.end), block.type).reverse()) {
      if (count(block.start + offset, group.start) > room) return start;
      start = block.start + offset;
    }
  }
  return start;
}

// Depends only on the content and its headings, so unchanged chunks keep their id when the file grows or moves.
function contentId(headings, text, seen) {
  const id = createHash('sha256').update(JSON.stringify([headings, text.replace(/\r\n?/g, '\n')])).digest('hex').slice(0, 16);
  const times = (seen.get(id) ?? 0) + 1;
  seen.set(id, times);
  return times === 1 ? id : `${id}-${times}`;
}

function lineAt(lines, offset) {
  let low = 0;
  let high = lines.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (lines[middle].start <= offset) low = middle; else high = middle - 1;
  }
  return low + 1;
}
