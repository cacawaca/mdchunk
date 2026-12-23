# mdchunk

![mdchunk: Splits Markdown for RAG without breaking it](docs/cover.svg)

**Text splitters cut a table in half, tear a code block apart and forget which section the text came from. mdchunk splits Markdown for RAG and search without doing that.**

[Русская версия](README.ru.md)

```console
$ npx github:cacawaca/mdchunk deploy.md --target 60 --max 100 --list
deploy.md: 7 chunks, ~15 to ~60 tokens, median ~25
  L5-7           ~21  Deploying
  L9-11          ~15  Deploying > Requirements
  L13-23         ~60  Deploying > Start
  L25-25         ~22  Deploying > Start
  L27-33         ~54  Deploying > Settings  [table 1/3]
  L34-36         ~55  Deploying > Settings  [table 2/3]
  L37-37         ~25  Deploying > Settings  [table 3/3]
```

The settings table was larger than the limit, so it was split between rows. With `--embed`, part 2 still makes sense on its own:

```markdown
Deploying > Settings

| Variable | Default | Meaning |
| :- | :- | :- |
| `LOG_LEVEL` | info | debug, info, warn or error |
| `CACHE_TTL` | 60 | seconds to keep a product page |
| `UPLOAD_DIR` | /data | must be a volume, or files are lost |
```

No dependencies, no network, no model calls.

## Usage

```bash
npx github:cacawaca/mdchunk docs/ > chunks.jsonl        # one JSON object per line
npx github:cacawaca/mdchunk guide.md --list             # look at the result first
cat guide.md | npx github:cacawaca/mdchunk - --overlap 50
```

Needs Node.js 20 or newer. A line of the output (shortened):

```json
{"source":"deploy.md","id":"dbb64846b2537da7","index":4,"headings":["Deploying","Settings"],"text":"## Settings...","start":521,"end":735,"lines":[27,33],"tokens":54,"split":"table","part":[1,3],"meta":{"title":"Deploying","tags":["ops","docker"]}}
```

## What it guarantees

- `source.slice(start, end) === text`, always, with LF, CRLF or a BOM. You can link an answer to the exact place in the file.
- Nothing is lost: between chunks there is only white space. Front matter goes to `meta`.
- Code blocks, tables, `$$` formulas and HTML comments stay whole up to `max`. Larger ones are split between lines or rows and get `split` and `part`; the repeated table header or code fence is in `prefix` and `suffix`, so `text` stays an exact quote.
- `headings` is the path to the section. A heading is never left alone at the end of a chunk. A small section joins the next one only under the same parent.
- `id` is a hash of the content and its headings. After an edit, only the changed chunks need new embeddings. CRLF and LF give the same ids.

Prose is cut between sentences. English and Russian abbreviations and initials ("e.g.", "т. д.", "А. С. Пушкин") do not end one.

## Options

| Option | Meaning | Default |
| :- | :- | :- |
| `--target <n>` | preferred size, ~tokens | 400 |
| `--max <n>` | hard limit | 800 |
| `--min <n>` | join smaller sections with the next one | target / 4 |
| `--overlap <n>` | repeat whole sentences from the previous chunk of the same section | 0 |
| `--offsets <unit>` | `utf16` for JavaScript, `codepoints` for Python, `bytes` for UTF-8 | utf16 |
| `--embed` | add the text to embed: heading path, table header, code fence | off |
| `--list` | readable table instead of JSON | off |

In Python, open the file with `newline=''`; otherwise it changes CRLF and the offsets move.

```js
import { chunkMarkdown, renderChunk } from 'mdchunk';
const chunks = chunkMarkdown(source, { target: 300, countTokens: (text) => myTokenizer(text).length });
const texts = chunks.map(renderChunk);
```

## Limits

- Token counts are estimates (~): 4 ASCII characters, 2.5 characters of other alphabets or 1 CJK character per token. For exact sizes, pass `countTokens`.
- A single table row longer than `max` is not cut; the chunk gets `oversized: true`.
- Front matter: scalars and lists are parsed, deeper YAML is kept as text.
- It follows the structure of the document and does not look for topic changes inside long prose.

The guarantees are checked in the tests on 1,500 random documents, each with LF and CRLF.

**Related:** [text-splitter](https://github.com/benbrandt/text-splitter) (Rust, Python) and [chonkie](https://github.com/feyninc/chonkie) (Python) handle many formats and semantic splitting. Choose mdchunk for Markdown in Node or on the command line, when you need exact offsets and whole tables.

<!-- family -->
## More tools

Small, no dependencies, one job each.

| | |
| :- | :- |
| **Saving tokens** | [bigreads](https://github.com/cacawaca/bigreads) · [cachebreak](https://github.com/cacawaca/cachebreak) · [codeskim](https://github.com/cacawaca/codeskim) · [ctxbill](https://github.com/cacawaca/ctxbill) · [jsonslim](https://github.com/cacawaca/jsonslim) · [schemabrief](https://github.com/cacawaca/schemabrief) · [abbench](https://github.com/cacawaca/abbench) |
| **Design** | [a11ypeek](https://github.com/cacawaca/a11ypeek) · [contrastfix](https://github.com/cacawaca/contrastfix) · [darkgap](https://github.com/cacawaca/darkgap) · [design-direction](https://github.com/cacawaca/design-direction) · [huekit](https://github.com/cacawaca/huekit) · [offgrid](https://github.com/cacawaca/offgrid) · [sloplook](https://github.com/cacawaca/sloplook) · [spriteproof](https://github.com/cacawaca/spriteproof) |
| **Safety** | [hiddenink](https://github.com/cacawaca/hiddenink) · [redactpipe](https://github.com/cacawaca/redactpipe) · [skillguard](https://github.com/cacawaca/skillguard) · [staylane](https://github.com/cacawaca/staylane) |
| **Code and agents** | [shiftbook](https://github.com/cacawaca/shiftbook) · [agentsync](https://github.com/cacawaca/agentsync) · [diffdesk](https://github.com/cacawaca/diffdesk) · [envgap](https://github.com/cacawaca/envgap) · [ghostimport](https://github.com/cacawaca/ghostimport) · [handoff](https://github.com/cacawaca/handoff) · [lazyscan](https://github.com/cacawaca/lazyscan) · [realapi](https://github.com/cacawaca/realapi) · [truexit](https://github.com/cacawaca/truexit) · [winwise](https://github.com/cacawaca/winwise) |
| **Building AI apps** | [anytoken](https://github.com/cacawaca/anytoken) · [fakellm](https://github.com/cacawaca/fakellm) · [jsonmend](https://github.com/cacawaca/jsonmend) · [mcpcheck](https://github.com/cacawaca/mcpcheck) · [minieval](https://github.com/cacawaca/minieval) · [sturdyfetch](https://github.com/cacawaca/sturdyfetch) |
| **Text and data** | [csvpeek](https://github.com/cacawaca/csvpeek) · [deslop](https://github.com/cacawaca/deslop) · [i18ngap](https://github.com/cacawaca/i18ngap) · [keepaccents](https://github.com/cacawaca/keepaccents) · [readmeproof](https://github.com/cacawaca/readmeproof) · [texttraps](https://github.com/cacawaca/texttraps) · [srtcheck](https://github.com/cacawaca/srtcheck) |
<!-- /family -->

## License

MIT
