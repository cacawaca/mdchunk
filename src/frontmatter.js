// The part of YAML that front matter really uses: scalars, lists and quoted strings.
// Anything deeper is kept as its text, so nothing is lost or guessed.
export function parseFrontMatter(text) {
  const meta = {};
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = /^([^\s#:][^:]*?)\s*:(?:\s+(.*?))?\s*$/.exec(lines[i]);
    if (!m) continue;
    const nested = [];
    while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || /^-\s/.test(lines[i + 1]) || (!lines[i + 1].trim() && /^\s+\S/.test(lines[i + 2] ?? '')))) nested.push(lines[++i]);
    const key = String(scalar(m[1]));
    const value = (m[2] ?? '').replace(/^#.*$/, '');
    if (/^[|>][+-]?$/.test(value)) meta[key] = nested.map((line) => line.trim()).join(value[0] === '|' ? '\n' : ' ');
    else if (value) meta[key] = nested.length ? [value, ...nested.map((line) => line.trim())].join(' ') : inline(value);
    else if (nested.length && nested.every((line) => /^\s*-\s+(?![^"'\s][^"']*:\s)/.test(line))) meta[key] = nested.map((line) => scalar(line.replace(/^\s*-\s+/, '')));
    else meta[key] = nested.length ? nested.join('\n') : null;
  }
  return meta;
}

function inline(value) {
  const list = /^\[(.*)\]$/.exec(value);
  if (!list) return scalar(value);
  return (list[1].match(/"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^,\s][^,]*/g) ?? []).map((item) => item.trim()).filter(Boolean).map(scalar);
}

function scalar(raw) {
  const value = raw.trim();
  if (/^".*"$/.test(value)) { try { return JSON.parse(value); } catch { return value.slice(1, -1); } }
  if (/^'.*'$/.test(value)) return value.slice(1, -1).replace(/''/g, "'");
  const plain = value.replace(/\s+#.*$/, '');
  if (/^(?:true|false)$/i.test(plain)) return plain.toLowerCase() === 'true';
  if (/^(?:null|~|)$/i.test(plain)) return null;
  return /^-?(?:0|[1-9]\d{0,14})(?:\.\d+)?$/.test(plain) ? Number(plain) : plain;
}
