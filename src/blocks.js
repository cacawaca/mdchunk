// Splits Markdown into blocks with exact offsets in the original string. Only what matters for chunking is recognised.

const FENCE = /^((?: {0,3}>)*\s*(?:(?:[-*+]|\d+[.)])\s+)*)(`{3,}|~{3,})([^`]*)$/;
const LIST_ITEM = /^\s*(?:[-*+]|\d{1,9}[.)])(?:\s|$)/;
const DELIMITER = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
const RAW_HTML = [[/^ {0,3}<(?:pre|script|style|textarea)\b/i, /<\/(?:pre|script|style|textarea)>/i], [/^ {0,3}<!--/, /-->/]];

export function splitLines(source) {
  const lines = [];
  const pattern = /\r\n|\n|\r/g;
  let start = 0;
  for (let m; (m = pattern.exec(source)); start = pattern.lastIndex) lines.push({ start, end: m.index, text: source.slice(start, m.index) });
  if (start < source.length) lines.push({ start, end: source.length, text: source.slice(start) });
  if (lines[0]?.text.startsWith('\uFEFF')) lines[0] = { ...lines[0], start: 1, text: lines[0].text.slice(1) };
  return lines;
}

const columns = (row) => row.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).length;

// Block: { type, start, end, first, last } with line numbers from 0; headings also have level and title.
export function parseBlocks(source) {
  const lines = splitLines(source);
  const blocks = [];
  let open = null; // the paragraph, list or quote that the next line may continue
  let inList = false;
  let previousBlank = true;
  let frontMatter = null;
  let i = 0;

  const add = (type, first, last, extra) => {
    const block = { type, start: lines[first].start, end: lines[last].end, first, last, ...extra };
    blocks.push(block);
    return block;
  };
  const until = (from, test) => { let n = from; while (n < lines.length && !test(lines[n].text)) n++; return Math.min(n, lines.length - 1); };

  if (/^---\s*$/.test(lines[0]?.text ?? '')) {
    const end = lines.findIndex(({ text }, n) => n > 0 && /^(?:---|\.\.\.)\s*$/.test(text));
    // "---" at the top can also be a horizontal rule.
    if (end > 1 && /^[\w-]+\s*:/m.test(lines.slice(1, end).map(({ text }) => text).join('\n')) && !/^\s*$/.test(lines[1].text)) {
      frontMatter = { start: lines[0].start, end: lines[end].end, text: lines.slice(1, end).map(({ text }) => text).join('\n') };
      i = end + 1;
    }
  }

  for (; i < lines.length; i++) {
    const { text } = lines[i];
    if (!text.trim()) { open = null; previousBlank = true; continue; }
    const indentedCode = previousBlank && !inList && /^(?: {4}|\t)/.test(text);
    const fence = indentedCode ? null : FENCE.exec(text);
    if (fence) {
      const [, prefix, marker] = fence;
      const quoted = prefix.includes('>');
      const close = new RegExp(`^(?: {0,3}>)*\\s{0,${prefix.length + 3}}\\${marker[0]}{${marker.length},}\\s*$`);
      let last = i + 1;
      while (last < lines.length && !close.test(lines[last].text) && !(quoted && !/^ {0,3}>/.test(lines[last].text))) last++;
      const closed = last < lines.length && close.test(lines[last].text);
      if (!closed) last--;
      add('code', i, last, { opening: i, closing: closed ? last : -1, tail: prefix.replace(/[-*+]|\d+[.)]/g, (m) => ' '.repeat(m.length)) + marker });
      i = last;
      open = null;
      previousBlank = false;
      continue;
    }
    if (indentedCode) {
      let last = i;
      while (last + 1 < lines.length && (/^(?: {4}|\t)/.test(lines[last + 1].text) || (!lines[last + 1].text.trim() && /^(?: {4}|\t)/.test(lines[last + 2]?.text ?? '')))) last++;
      add('code', i, last, { opening: -1, closing: -1 });
      i = last;
      open = null;
      previousBlank = false;
      continue;
    }
    if (/^\s*\$\$/.test(text)) {
      const last = /\$\$.*\$\$/.test(text) ? i : until(i + 1, (line) => /\$\$\s*$/.test(line));
      add('math', i, last);
      i = last;
      open = null;
      previousBlank = false;
      continue;
    }
    const raw = RAW_HTML.find(([start]) => start.test(text));
    if (raw) {
      const last = until(i, (line) => raw[1].test(line));
      add('html', i, last);
      i = last;
      open = null;
      previousBlank = false;
      continue;
    }
    const heading = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/.exec(text);
    if (heading) {
      add('heading', i, i, { level: heading[1].length, title: plainTitle(heading[2] ?? '') });
      open = null;
      inList = false;
      previousBlank = false;
      continue;
    }
    if (open?.type === 'paragraph' && /^ {0,3}(?:=+|-+)\s*$/.test(text)) {
      Object.assign(open, { type: 'heading', level: text.includes('=') ? 1 : 2, title: plainTitle(lines.slice(open.first, i).map((line) => line.text.trim()).join(' ')), end: lines[i].end, last: i });
      open = null;
      previousBlank = false;
      continue;
    }
    const next = lines[i + 1]?.text ?? '';
    if (text.includes('|') && DELIMITER.test(next) && (next.includes('|') || columns(text) === 1) && columns(text) === columns(next)) {
      let last = i + 1;
      while (last + 1 < lines.length && lines[last + 1].text.trim() && !/^ {0,3}(?:#{1,6}\s|`{3,}|~{3,}|>)/.test(lines[last + 1].text)) last++;
      add('table', i, last);
      i = last;
      open = null;
      previousBlank = false;
      continue;
    }
    const rule = /^ {0,3}(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})$/.test(text);
    const type = rule ? 'rule' : LIST_ITEM.test(text) ? 'list' : /^ {0,3}>/.test(text) ? 'quote' : 'paragraph';
    if (type === 'list') inList = true;
    else if (previousBlank && !/^\s{2,}/.test(text)) inList = false;
    const continues = open && type !== 'rule' && (type === open.type || type === 'paragraph');
    if (continues) { open.end = lines[i].end; open.last = i; } else open = add(type, i, i);
    if (type === 'rule') open = null;
    previousBlank = false;
  }
  return { lines, blocks, frontMatter };
}

function plainTitle(markdown) {
  return markdown
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\](?:\([^)]*\)|\[[^\]]*\])/g, '$1')
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    .replace(/(\*\*|__|~~|`+)(?=\S)(.+?)(?<=\S)\1/g, '$2')
    .replace(/(?<![\p{L}\p{N}*])\*(?=\S)(.+?)(?<=\S)\*/gu, '$1')
    .replace(/\\([!-/:-@[-`{-~])/g, '$1')
    .replace(/\s+/g, ' ').trim();
}
