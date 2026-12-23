# mdchunk

![mdchunk: режет Markdown для RAG и ничего не ломает](docs/cover.svg)

**Обычные разбивщики текста режут таблицу пополам, рвут блок кода и забывают, из какого раздела взят кусок. mdchunk делит Markdown для RAG и поиска без этих потерь.**

[English version](README.md)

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

Таблица с настройками не уместилась в лимит, поэтому её разделили между строками. С `--embed` вторая часть понятна сама по себе:

```markdown
Deploying > Settings

| Variable | Default | Meaning |
| :- | :- | :- |
| `LOG_LEVEL` | info | debug, info, warn or error |
| `CACHE_TTL` | 60 | seconds to keep a product page |
| `UPLOAD_DIR` | /data | must be a volume, or files are lost |
```

Без зависимостей, без сети и без обращений к модели.

## Запуск

```bash
npx github:cacawaca/mdchunk docs/ > chunks.jsonl        # по одному объекту JSON на строку
npx github:cacawaca/mdchunk guide.md --list             # сначала посмотреть на результат
cat guide.md | npx github:cacawaca/mdchunk - --overlap 50
```

Нужен Node.js 20 или новее. Строка вывода (сокращённо):

```json
{"source":"deploy.md","id":"dbb64846b2537da7","index":4,"headings":["Deploying","Settings"],"text":"## Settings...","start":521,"end":735,"lines":[27,33],"tokens":54,"split":"table","part":[1,3],"meta":{"title":"Deploying","tags":["ops","docker"]}}
```

## Что гарантируется

- `source.slice(start, end) === text` всегда: с LF, CRLF и BOM. Ответ можно привязать к точному месту в файле.
- Ничего не теряется: между кусками остаются только пробелы и переводы строк. Front matter попадает в `meta`.
- Блоки кода, таблицы, формулы `$$` и HTML-комментарии остаются целыми, пока помещаются в `max`. Более крупные делятся по строкам и получают `split` и `part`. Повторённая шапка таблицы или ограда кода лежит в `prefix` и `suffix`, поэтому `text` остаётся точной цитатой.
- `headings` хранит путь к разделу. Заголовок не остаётся в конце куска без своего текста. Маленький раздел склеивается со следующим только внутри общего родителя.
- `id` считается от содержимого и заголовков. После правки новые эмбеддинги нужны только изменившимся кускам. Для CRLF и LF идентификаторы одинаковы.

Обычный текст режется между предложениями. Сокращения и инициалы («т. д.», «г. Москва», «А. С. Пушкин», «e.g.») концом предложения не считаются.

## Опции

| Опция | Смысл | По умолчанию |
| :- | :- | :- |
| `--target <n>` | желаемый размер, ~токенов | 400 |
| `--max <n>` | жёсткий предел | 800 |
| `--min <n>` | разделы меньше этого склеивать со следующим | target / 4 |
| `--overlap <n>` | повторять целые предложения из предыдущего куска того же раздела | 0 |
| `--offsets <единица>` | `utf16` для JavaScript, `codepoints` для Python, `bytes` для UTF-8 | utf16 |
| `--embed` | добавить текст для эмбеддинга: путь заголовков, шапка таблицы, ограда кода | нет |
| `--list` | таблица для чтения вместо JSON | нет |

В Python открывайте файл с `newline=''`, иначе он заменит CRLF и смещения съедут.

```js
import { chunkMarkdown, renderChunk } from 'mdchunk';
const chunks = chunkMarkdown(source, { target: 300, countTokens: (text) => myTokenizer(text).length });
const texts = chunks.map(renderChunk);
```

## Ограничения

- Число токенов приблизительное (~): токен считается за 4 символа ASCII, 2,5 символа других алфавитов или 1 иероглиф. Для точных размеров передайте `countTokens`.
- Одна строка таблицы длиннее `max` не режется, такой кусок помечен `oversized: true`.
- Из front matter разбираются простые значения и списки, вложенный YAML остаётся текстом.
- mdchunk идёт по структуре документа и не ищет смену темы внутри длинного текста.

Гарантии проверяются в тестах на 1500 случайных документах, каждый с LF и с CRLF.

**Похожие инструменты:** [text-splitter](https://github.com/benbrandt/text-splitter) (Rust, Python) и [chonkie](https://github.com/feyninc/chonkie) (Python) поддерживают много форматов и деление по смыслу. mdchunk подойдёт для Markdown в Node или в командной строке, когда нужны точные смещения и целые таблицы.

<!-- family -->
## Другие инструменты

Маленькие, без зависимостей, каждый делает одно дело.

| | |
| :- | :- |
| **Экономия токенов** | [bigreads](https://github.com/cacawaca/bigreads) · [cachebreak](https://github.com/cacawaca/cachebreak) · [codeskim](https://github.com/cacawaca/codeskim) · [ctxbill](https://github.com/cacawaca/ctxbill) · [jsonslim](https://github.com/cacawaca/jsonslim) · [schemabrief](https://github.com/cacawaca/schemabrief) · [abbench](https://github.com/cacawaca/abbench) |
| **Дизайн** | [a11ypeek](https://github.com/cacawaca/a11ypeek) · [contrastfix](https://github.com/cacawaca/contrastfix) · [darkgap](https://github.com/cacawaca/darkgap) · [design-direction](https://github.com/cacawaca/design-direction) · [huekit](https://github.com/cacawaca/huekit) · [offgrid](https://github.com/cacawaca/offgrid) · [sloplook](https://github.com/cacawaca/sloplook) · [spriteproof](https://github.com/cacawaca/spriteproof) |
| **Безопасность** | [hiddenink](https://github.com/cacawaca/hiddenink) · [redactpipe](https://github.com/cacawaca/redactpipe) · [skillguard](https://github.com/cacawaca/skillguard) · [staylane](https://github.com/cacawaca/staylane) |
| **Код и агенты** | [shiftbook](https://github.com/cacawaca/shiftbook) · [agentsync](https://github.com/cacawaca/agentsync) · [diffdesk](https://github.com/cacawaca/diffdesk) · [envgap](https://github.com/cacawaca/envgap) · [ghostimport](https://github.com/cacawaca/ghostimport) · [handoff](https://github.com/cacawaca/handoff) · [lazyscan](https://github.com/cacawaca/lazyscan) · [realapi](https://github.com/cacawaca/realapi) · [truexit](https://github.com/cacawaca/truexit) · [winwise](https://github.com/cacawaca/winwise) |
| **Разработка ИИ-приложений** | [anytoken](https://github.com/cacawaca/anytoken) · [fakellm](https://github.com/cacawaca/fakellm) · [jsonmend](https://github.com/cacawaca/jsonmend) · [mcpcheck](https://github.com/cacawaca/mcpcheck) · [minieval](https://github.com/cacawaca/minieval) · [sturdyfetch](https://github.com/cacawaca/sturdyfetch) |
| **Тексты и данные** | [csvpeek](https://github.com/cacawaca/csvpeek) · [deslop](https://github.com/cacawaca/deslop) · [i18ngap](https://github.com/cacawaca/i18ngap) · [keepaccents](https://github.com/cacawaca/keepaccents) · [readmeproof](https://github.com/cacawaca/readmeproof) · [texttraps](https://github.com/cacawaca/texttraps) · [srtcheck](https://github.com/cacawaca/srtcheck) |
<!-- /family -->

Лицензия: MIT
