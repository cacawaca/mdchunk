// Abbreviations after which a full stop does not end a sentence, even before a capital letter.
const SHORT = new Set(('mr mrs ms dr prof st vs fig no vol inc ltd co jr sr gen col sen rep approx dept est eq sec ch pp p ed eds e.g i.e cf al u.s u.k '
  + 'г гг в вв ул д кв стр корп им проф акад доц рис табл см ср напр др пр св обл р-н ст гл п пп т тов гр тыс млн млрд руб коп т.е т.к т.д т.п т.н н.э мин сек ч кг км м мм').split(' '));

const END = /([.!?…]+)(["'»”’)\]*_]*)(\s+)|([。！？]+[」』”）]*)\s*/g;

// Start offsets of sentences inside text, the first one is always 0.
export function sentenceStarts(text) {
  const starts = [0];
  for (const m of text.matchAll(END)) {
    const next = m.index + m[0].length;
    if (next >= text.length) break;
    if (m[4]) { starts.push(next); continue; }
    if (!/^["'«“„(\[*_`—–-]*\s*[\p{Lu}\p{N}\p{Lo}]/u.test(text.slice(next, next + 8))) continue;
    if (m[1] === '.') {
      const word = /([\p{L}\p{N}][\p{L}\p{N}.-]*)$/u.exec(text.slice(Math.max(0, m.index - 30), m.index))?.[1] ?? '';
      if (/^\p{Lu}$/u.test(word) || SHORT.has(word.toLowerCase())) continue; // initials: "A. S. Pushkin", "А. С. Пушкин"
      if (/^\d{1,3}$/.test(word) && /(?:^|\n)\s*\d+$/.test(text.slice(0, m.index))) continue; // "1. Item"
    }
    starts.push(next);
  }
  return starts;
}

// Places where prose may be cut: sentences and, in a list, items.
export function unitStarts(text, type) {
  const starts = new Set(sentenceStarts(text));
  if (type === 'list') for (const m of text.matchAll(/(?:\r\n|\n|\r)(?=\s*(?:[-*+]|\d{1,9}[.)])\s)/g)) starts.add(m.index + m[0].length);
  return [...starts].sort((a, b) => a - b);
}
