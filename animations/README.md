# Animation Presets Catalog

This folder is the community library of ready-made animations for the LCD Character Generator. Each preset is a tiny 5×8 pixel-art flipbook stored as a plain JSON file, so anyone can contribute a new animation with a pull request — no build step or server is required.

## Catalog structure

```
animations/
├── README.md          # this guide
├── schema.json        # JSON Schema (draft 2020-12) for preset files
├── index.json         # manifest: sorted list of all preset ids
└── <id>.json          # one animation preset per file
```

- **`<id>.json`** — one preset per file. The file name (without `.json`) must be identical to the preset `id`.
- **`index.json`** — the manifest of preset ids:

  ```json
  {
    "schemaVersion": 1,
    "presets": [
      "battery-charging",
      "coffee-steam",
      "ghost"
    ]
  }
  ```

  `presets` must contain every preset id exactly once, in alphabetical order. The easiest way to keep it in sync is to run the validator with `--update-index` (see below). The web app fetches `index.json` first and then each `animations/<id>.json`, so it works on GitHub Pages or any static web server. Browsers block `fetch()` for `file://` pages; for local development run a small static server from the repository root (see [Local preview](#local-preview)).
- **`schema.json`** — JSON Schema describing the preset format. `schema.json` and `index.json` are never treated as presets. Any other top-level `.json` file in this folder is treated as a preset and validated.

## Preset format

A preset file is a JSON object with exactly these fields (extra fields are rejected):

| Field | Type | Rules |
| --- | --- | --- |
| `schemaVersion` | number | Exactly `1`. |
| `id` | string | Lowercase kebab-case: `^[a-z0-9]+(?:-[a-z0-9]+)*$`, 2–48 characters. Must match the file name `<id>.json`. |
| `title` | object | Localized string map. Locale keys must match `^[a-z]{2}(?:-[A-Za-z]{2})?$` (e.g. `en`, `ru`, `pt-BR`). `en` is required. Values must be non-empty after trimming and at most 60 characters on the raw string. Length is counted in Unicode code points, so leading/trailing spaces also count (JSON Schema and the validator use the same rule). |
| `description` | object | Same localized string rules as `title`, but values may be up to 280 characters on the raw string. `en` is required. |
| `author` | string | Your name or nickname: non-empty after trimming, at most 60 characters on the raw string. |
| `tags` | string[] | 1–3 unique categories from the list below. |
| `frames` | array | `2`–`128` frames. Every frame is exactly **8 rows** of exactly **5 values**. Every value is the integer `0` (off pixel) or `1` (on pixel) — booleans, strings and any other numbers are rejected. |

Playback speed is not a preset field: every preset is played at the workspace's shared LCD FPS (the **Animation FPS** setting, default `2`), both in the catalog preview and after applying. Do not add `fps` to a preset file — it is rejected as an unknown field.

Frame layout:

```text
row 0:  [c0, c1, c2, c3, c4]
row 1:  [c0, c1, c2, c3, c4]
row 2:  [c0, c1, c2, c3, c4]
row 3:  [c0, c1, c2, c3, c4]
row 4:  [c0, c1, c2, c3, c4]
row 5:  [c0, c1, c2, c3, c4]
row 6:  [c0, c1, c2, c3, c4]
row 7:  [c0, c1, c2, c3, c4]
```

- `1` turns the pixel on (dark), `0` leaves it off (green LCD background).
- A frame is one complete picture; the player cycles through `frames` from first to last and back to the first again.
- At least **two distinct frames** are required: an animation where every frame is identical is rejected.
- Two identical **adjacent** frames are allowed, but the validator prints a warning for them (usually a sign of an accidental duplicate frame). Warnings do not fail validation.

### Safety rules checked by CI

The pull-request workflow runs `node --test tools/validate-animations.test.mjs` and `node tools/validate-animations.mjs`. Besides the format above, it rejects:

- angle brackets `<` or `>` in `title`, `description` or `author` (blocks HTML/script injection payloads);
- control characters (`U+0000–U+001F`, `U+007F–U+009F`), zero-width characters, bidirectional overrides and line/paragraph separators in metadata;
- preset files with unknown fields (including `fps`) or a malformed `index.json`;
- unexpected files or subdirectories in `animations/`: only preset `<id>.json`, `schema.json`, `index.json` and `README.md` are allowed.

The UI renders all catalog text with `textContent`, so these checks are an additional defense-in-depth layer, not the only protection.

## Categories

`tags` accepts 1–3 unique values from this fixed list:

| Tag | What fits |
| --- | --- |
| `symbols` | Icons and signs: hearts, stars, hourglasses, arrows, punctuation-like glyphs. |
| `faces` | Smileys, eyes, creatures with expressive faces. |
| `tech` | Gadgets and technology: batteries, rockets, spinners, robots, space invaders. |
| `motion` | Animations whose main point is movement: waves, slides, bounces, spinning things. |
| `weather` | Rain, clouds, snow, sun, lightning. |
| `nature` | Plants, animals, water, celestial bodies and other natural motifs. |
| `food` | Drinks, meals, fruit and snacks. |
| `holiday` | Seasonal and celebration themes: holidays, ghosts, gifts, fireworks. |

## Adding a preset

You need [Node.js](https://nodejs.org/) 18 or newer. There are no dependencies to install.

1. **Fork the repository** and create a branch, for example `preset/my-preset`.
2. **Design your animation.** Choose a unique lowercase kebab-case `id` that is not used by another file in `animations/`. Keep it readable at card size (about 60×96 CSS pixels), meaningful from frame to frame, and make it loop smoothly. Give it 1–3 relevant categories.
3. **Create `animations/<id>.json`.** Use the full example below as a template and replace every value. At minimum provide English (`en`) in `title` and `description`; adding `ru` (or other languages) is welcome.
4. **Regenerate the manifest.** From the repository root run:

   ```sh
   node tools/validate-animations.mjs --update-index
   ```

   This validates all presets first. Only if there are no errors does it rewrite `animations/index.json` with the alphabetically sorted list of ids. If validation fails, the index is left untouched and the command exits with code `1`.
5. **Validate and test.** Run both commands and make sure they pass:

   ```sh
   node tools/validate-animations.mjs
   node --test tools/validate-animations.test.mjs
   ```

   Check for warnings about duplicate adjacent frames too — if you did not intend them, fix the animation. Also check `git diff animations/index.json`: it should only add your new id (plus reordering if your file exposed a stale index).
6. **Commit two files**: `animations/<id>.json` and the updated `animations/index.json`. Do not edit other people's presets.
7. **Open a pull request** against `main`. GitHub Actions runs the workflow in `.github/workflows/validate-animations.yml`, which runs the test suite and the validator on every PR that touches `animations/**`, the validator or the workflow. Make sure the checks are green.

### Full valid example

Save this as `animations/my-preset.json` (and then run `--update-index`). It is a complete, schema-valid two-frame animation of a pulsing square:

```json
{
  "schemaVersion": 1,
  "id": "my-preset",
  "title": {
    "en": "Pulsing Square",
    "ru": "Пульсирующий квадрат"
  },
  "description": {
    "en": "A simple outlined square that grows and shrinks.",
    "ru": "Простой квадрат-контур, который растёт и сжимается."
  },
  "author": "your-name",
  "tags": [
    "symbols",
    "motion"
  ],
  "frames": [
    [
      [0, 1, 1, 1, 0],
      [1, 0, 0, 0, 1],
      [1, 0, 0, 0, 1],
      [1, 0, 0, 0, 1],
      [1, 0, 0, 0, 1],
      [1, 0, 0, 0, 1],
      [1, 0, 0, 0, 1],
      [0, 1, 1, 1, 0]
    ],
    [
      [0, 0, 0, 0, 0],
      [0, 1, 1, 1, 0],
      [1, 0, 0, 0, 1],
      [1, 0, 0, 0, 1],
      [1, 0, 0, 0, 1],
      [1, 0, 0, 0, 1],
      [0, 1, 1, 1, 0],
      [0, 0, 0, 0, 0]
    ]
  ]
}
```

## Originality and license

- This project is released under the **GNU General Public License v3.0** (see [`../LICENSE`](../LICENSE)). By opening a pull request with a preset you agree that your contribution is licensed under **GPL-3.0** as well.
- Submit **original pixel art that you created yourself**, or art you otherwise have the legal right to contribute. Do not copy sprites, characters or artwork from commercial games, films or other copyrighted sources. Being inspired by a retro style is fine, as long as the drawing is your own.
- Do not modify or remove existing presets unless you are fixing a reported problem; they belong to their authors.
- Keep the `author` field accurate (your nickname is enough) and be ready to adjust your preset if reviewers ask.

## Local preview

The app loads presets with `fetch()`: first `animations/index.json`, then each `animations/<id>.json`. Modern browsers block `fetch()` for `file://` pages, so for local development serve the repository root with any static server, for example:

```sh
npx serve .
```

or, if you have Python installed:

```sh
python -m http.server 8000
```

Open the URL printed by the server and switch to the **Presets** tab. After editing a preset file, run `node tools/validate-animations.mjs --update-index` and reload the page (hard refresh Ctrl+F5 / Cmd+Shift+R if needed).

## Validation reference

| Command | What it does |
| --- | --- |
| `node tools/validate-animations.mjs` | Checks that `animations/schema.json` parses as JSON, validates every preset file, and checks that `index.json` has `schemaVersion: 1`, lists unique valid ids matching the preset files exactly, and is sorted alphabetically. Prints errors to stderr and exits `1` on failure; prints a short summary (presets, frames, bytes) and exits `0` on success. |
| `node tools/validate-animations.mjs --update-index` | Validates schema and presets first, then (only if there are no errors) rewrites `animations/index.json` with the sorted id list. Exits `1` without touching the index if anything is invalid. |
| `node --test tools/validate-animations.test.mjs` | Runs the validator's automated test suite (Node's built-in test runner, no dependencies). |

Warnings about duplicate adjacent frames are printed to stderr but do not change the exit code.

## Кратко по-русски

`animations/` — каталог готовых анимаций 5×8. Один файл `<id>.json` = одна анимация; `id` совпадает с именем файла. `index.json` — отсортированный по алфавиту список всех id, `schema.json` — JSON-схема. Приложение запрашивает `index.json`, а затем отдельные `<id>.json` через `fetch()`, поэтому каталог работает на GitHub Pages и на любом локальном статическом сервере. При открытии `index.html` как файла (`file://`) браузер блокирует такие запросы — для локальной разработки запустите, например, `npx serve .` в корне репозитория.

Чтобы добавить пресет:

1. Создайте `animations/<id>.json` по правилам: `schemaVersion: 1`, `id`, `title` и `description` с обязательным `en` (название до 60 символов, описание до 280), `author` до 60 символов, 1–3 уникальных тега из списка выше, от 2 до 128 кадров, каждый кадр — 8 строк по 5 значений `0` или `1` (именно числа, не `true`/`false`). Поля `fps` нет: все пресеты воспроизводятся с общим FPS рабочего пространства (по умолчанию 2); лишние поля запрещены.
2. Выполните в корне репозитория `node tools/validate-animations.mjs --update-index` — команда проверит пресеты и обновит `animations/index.json` (если есть ошибки, файл не меняется).
3. Проверьте себя: `node tools/validate-animations.mjs` и `node --test tools/validate-animations.test.mjs`.
4. Закоммитьте два файла (`animations/<id>.json` и `animations/index.json`) и откройте pull request. GitHub Actions (`.github/workflows/validate-animations.yml`) автоматически запустит тесты и валидатор: формат и синхронизация `index.json`, запрет HTML-тегов/управляющих и невидимых символов в метаданных, минимум два различных кадра, отсутствие лишних файлов и папок в `animations/`.

Присылайте только собственную оригинальную графику: проект распространяется под лицензией **GPL-3.0**, и, отправляя пресет, вы соглашаетесь лицензировать его на тех же условиях. Не копируйте спрайты из коммерческих игр и фильмов. Для локального просмотра запустите `npx serve .` (или `python -m http.server 8000`) в корне репозитория и откройте вкладку «Пресеты».
