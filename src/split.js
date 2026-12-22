import { unitStarts } from './sentences.js';

// Cuts one block that is larger than the limit. Pieces: { start, end, prefix, suffix }.
export function splitBlock(block, { limit, first, context }) {
  if (block.type === 'table') return splitTable(block, { limit, first, context });
  if (block.type === 'code' && block.opening >= 0) return splitFence(block, { limit, first, context });
  if (['code', 'html', 'math'].includes(block.type)) return group(lineUnits(block.first, block.last, Math.min(limit, first), context), { limit, first, context, breakAt: blankLine(context) });
  const { source } = context;
  const text = source.slice(block.start, block.end);
  const starts = unitStarts(text, block.type).map((offset) => block.start + offset);
  const units = starts.map((start, n) => ({ start, end: starts[n + 1] ?? block.end })).flatMap((unit) => cutWords(unit, Math.min(limit, first), context));
  return group(units, { limit, first, context });
}

function splitTable(block, { limit, first, context }) {
  const { source, lines, countTokens } = context;
  const header = source.slice(lines[block.first].start, lines[block.first + 2]?.start ?? block.end);
  const room = Math.max(1, limit - countTokens(header));
  if (block.last < block.first + 2) return [{ start: block.start, end: block.end }];
  const rows = [];
  for (let n = block.first + 2; n <= block.last; n++) rows.push({ start: lines[n].start, end: lines[n].end });
  const pieces = group(rows, { limit: room, first: Math.max(1, first - countTokens(header)), context });
  return pieces.map((piece, n) => (n === 0 ? { ...piece, start: block.start } : { ...piece, prefix: header }));
}

function splitFence(block, { limit, first, context }) {
  const { source, lines, countTokens } = context;
  const { opening, closing, tail } = block;
  const lastCode = closing >= 0 ? closing - 1 : block.last;
  if (lastCode <= opening) return [{ start: block.start, end: block.end }];
  const prefix = source.slice(lines[opening].start, lines[opening + 1].start);
  const suffix = `${prefix.slice(lines[opening].text.length)}${tail}`;
  const frame = countTokens(prefix + suffix) + 1;
  const units = lineUnits(opening + 1, lastCode, Math.max(1, Math.min(limit, first) - frame), context);
  const pieces = group(units, { limit: Math.max(1, limit - frame), first: Math.max(1, first - frame), context, breakAt: blankLine(context) });
  return pieces.map((piece, n) => ({
    start: n === 0 ? block.start : piece.start,
    end: n === pieces.length - 1 ? block.end : piece.end,
    // The list marker before a fence opens the item only once.
    ...(n > 0 && { prefix: tail.replace(/[`~]+$/, '') + prefix.slice(tail.length - /[`~]+$/.exec(tail)[0].length) }),
    ...((n < pieces.length - 1 || closing < 0) && { suffix }),
  }));
}

function lineUnits(from, to, limit, context) {
  const units = [];
  for (let n = from; n <= to; n++) units.push(...cutHard({ start: context.lines[n].start, end: context.lines[n + 1]?.start ?? context.lines[n].end }, limit, context));
  if (units.length) units.at(-1).end = Math.min(units.at(-1).end, context.lines[to].end);
  return units;
}

const blankLine = ({ source }) => ({ start, end }) => !source.slice(start, end).trim();

function cutWords(unit, limit, context) {
  const { source, count } = context;
  if (count(unit.start, unit.end) <= limit) return [unit];
  const words = [...source.slice(unit.start, unit.end).matchAll(/\S+\s*|^\s+/g)].map((m) => ({ start: unit.start + m.index, end: unit.start + m.index + m[0].length }));
  return words.flatMap((word) => cutHard(word, limit, context));
}

function cutHard(unit, limit, { source, count }) {
  const pieces = [];
  let { start } = unit;
  while (count(start, unit.end) > limit) {
    let low = 1;
    let high = unit.end - start;
    while (low < high) { const middle = (low + high + 1) >> 1; if (count(start, start + middle) <= limit) low = middle; else high = middle - 1; }
    // Never between the halves of a surrogate pair.
    if (/[\uD800-\uDBFF]/.test(source[start + low - 1]) && start + low < unit.end) low += low > 1 ? -1 : 1;
    pieces.push({ start, end: start + low });
    start += low;
  }
  if (start < unit.end) pieces.push({ start, end: unit.end });
  return pieces;
}

// Joins neighbouring units up to the limit; with breakAt, prefers to stop after such a unit when the piece is at least half full.
function group(units, { limit, first, context, breakAt }) {
  const { source, count } = context;
  const pieces = [];
  let from = 0;
  while (from < units.length) {
    const room = pieces.length ? limit : first;
    let to = from + 1;
    let size = count(units[from].start, units[from].end);
    let stop = 0;
    while (to < units.length) {
      const more = count(units[to].start, units[to].end);
      if (size + more > room) break;
      size += more;
      if (breakAt?.(units[to]) && size > room / 2) stop = to + 1;
      to++;
    }
    if (to < units.length && stop) to = stop;
    const start = units[from].start;
    const end = units[to - 1].end;
    const text = source.slice(start, end);
    // Only blank lines are trimmed: spaces at the start of a line are indentation.
    if (text.trim()) pieces.push({ start: start + /^(?:[ \t]*(?:\r\n|\n|\r))*/.exec(text)[0].length, end: end - /\s*$/.exec(text)[0].length });
    from = to;
  }
  return pieces;
}
