// A rough size, not a tokenizer: about 4 characters per token for ASCII, 2.5 for other alphabets
// (Cyrillic, Greek, accents), 1 for Chinese, Japanese and Korean. "\r" is free, so CRLF does not change the chunks.
export function weigh(text) {
  let quarter = 0;
  let other = 0;
  let whole = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 128) { if (code !== 13) quarter++; }
    else if ((code >= 0x3040 && code <= 0x30FF) || (code >= 0x3400 && code <= 0x9FFF) || (code >= 0xAC00 && code <= 0xD7A3) || code >= 0xF900) whole++;
    else other++;
  }
  return quarter / 4 + other / 2.5 + whole;
}

export const estimateTokens = (text) => Math.ceil(weigh(text) - 1e-9);
