# ТЗ: раздел готовых анимаций (Animation Presets)

Статус: к реализации. Основано на запросе пользователя и issue #8 «Feature: section for animation presets».

## 1. Цель и границы

Нужен полноценный раздел, в котором пользователь может:

1. открыть его из навбара;
2. листать каталог готовых анимаций сообщества с живым предпросмотром;
3. искать и фильтровать анимации по категориям;
4. посмотреть выбранную анимацию крупно, с автором, описанием и характеристиками;
5. применить анимацию в текущую выбранную ячейку LCD в своём рабочем пространстве.

Каталог хранится в репозитории в корневой папке `animations/`. Пользователи присылают новые анимации pull request'ами: один JSON-файл = одна анимация, плюс запись в `animations/index.json`. Для PR добавлена автоматическая проверка.

Вне рамок задачи: многоячеечные сцены, серверная часть, загрузка пресетов из интернета, экспорт пресета из UI, избранное, рейтинги, изменение версии проекта, переработка генератора Arduino-кода.

## 2. Пользовательский сценарий

### 2.1. Навигация

В навбаре появляется третья вкладка **Presets / Пресеты** с `id="presetsLink"`, `role="tab"`, `aria-controls="tab-presets"`. Порядок вкладок: `Custom Character` → `Presets` → `Arduino Code`.

Вкладка работает по той же логике, что и существующие: `activateTab()` в `assets/js/main.js` управляет `aria-selected`, `tabindex`, классами и `hidden` у панели `#tab-presets`. Клавиатурная навигация стрелками/Home/End работает автоматически, т.к. кнопки входят в общий `[role="tablist"]`.

### 2.2. Макет раздела (desktop ≥ 992px)

Раздел занимает всю ширину контейнера и состоит из:

- **Шапка**: только кнопка-ссылка на GitHub «Предложить пресет / Contribute a preset» справа (`https://github.com/zoom1fy/LCD-Character-Generator/tree/main/animations`, новая вкладка, `rel="noopener noreferrer"`, иконка GitHub). Eyebrow, заголовок, подзаголовок и бейдж количества в разделах не выводятся; для доступности у `section.presets-section` есть `aria-label` из перевода `presets_title`.
- **Панель поиска и фильтров**:
  - строка поиска с иконкой лупы, placeholder «Поиск пресетов... / Search presets...», кнопкой очистки (крестик) внутри поля, которая видна только при непустом запросе;
  - группа pill-кнопок категорий: `Все / All` + категории, которые есть в каталоге (`symbols`, `faces`, `tech`, `motion`, `weather`, `nature`, `food`, `holiday`), в фиксированном порядке. У выбранной кнопки `aria-pressed="true"`.
- **Основная область**: две колонки `minmax(0, 1fr) 330px` с промежутком 20px.
  - **Слева — галерея**:
    - строка «Показано X из Y / Showing X of Y» (`role="status"`, `aria-live="polite"`);
    - сетка карточек `repeat(auto-fill, minmax(172px, 1fr))`, gap 14–16px;
    - card: сверху сцена предпросмотра (тёмно-зелёный LCD-фон, в центре анимированный canvas 50×80, CSS-размер ~60×96px, `image-rendering: pixelated`), снизу название, строка «Кадров: N / Frames: N», автор «от / by ...». FPS и память в карточке не выводятся. В правом верхнем углу карточки — круглая кнопка быстрого применения с иконкой `+` и доступным именем «Использовать {название} в ячейке {N}». Вся остальная карточка — отдельная кнопка выбора с `aria-pressed`; выбранная карточка выделяется синей рамкой/обводкой без сдвига макета.
    - У карточки не должно быть вложенных интерактивных элементов: `div.preset-card[role="listitem"]` содержит две соседние кнопки `button.preset-card-main` и `button.preset-card-quick-apply`.
  - **Справа — детальная панель** (`aside#preset-detail`, sticky `top: 16px`):
    - крупная сцена предпросмотра (canvas 50×80, CSS ~100×160px), без бейджа «Живой предпросмотр»;
    - категории выбранного пресета (статичные badge);
    - название, автор, описание;
    - характеристики: только число кадров (плитка «Кадры / Frames: N»); FPS и память кадров не выводятся;
    - блок действия: строка «Цель: ячейка {N} · {config}» (например `ячейка 3 · 16×2`) и основная кнопка `#preset-apply-btn` «Использовать в ячейке {N} / Use in cell {N}». Поясняющего текста под кнопкой нет.
- **Состояния**:
  - загрузка: 6 skeleton-карточек ( shimmer, при `prefers-reduced-motion` без анимации), счётчик результатов показывает «Загрузка пресетов...», `aria-busy="true"`, в детальной панели skeleton-заглушка;
  - ошибка загрузки (`fetch()` `animations/index.json` или файлов пресетов не удался, либо каталог некорректен): в области галереи сообщение с иконкой, заголовком, текстом и кнопкой «Повторить / Try again»; детальная панель — заглушка;
  - пустой результат фильтра/поиска: иконка, «Ничего не найдено / Nothing found», пояснение и кнопка «Сбросить фильтры / Reset filters»;
  - пустая библиотека (валидный `index.json` без пресетов): «Пресетов пока нет / No presets yet» без кнопки сброса;
  - нет выбранного пресета: placeholder в детальной панели «Выберите пресет, чтобы увидеть подробности / Select a preset to see its details».
- **Адаптивность**:
  - ≤ 991px: одна колонка; детальная панель идёт визуально **над** галереей (`order: -1`, `position: static`), чтобы выбранный пресет и кнопка применения были видны сразу; сетка карточек `repeat(auto-fill, minmax(150px, 1fr))`;
  - ≤ 576px: шапка и действия в столбик, поиск на всю ширину, сетка `repeat(2, minmax(0, 1fr))` (при совсем узком экране допустимо 1 колонка), сцена детальной панели компактнее (canvas ~80×128px), карточки не ломают длинные русские названия (`overflow-wrap: anywhere`).
- **Визуальный стиль**: продолжает текущую светлую/тёмную тему через CSS-переменные, карточки-поверхности, скругления 10–14px, синий акцент `--color-btn-primary`. LCD-сцена всегда остаётся зелёной (как экран в существующем предпросмотре): off-пиксели `#5efb6e`, on-пиксели `#000`, фон сцены тёмно-зелёный градиент. Все новые цвета — в `assets/css/presets.css` через локальные переменные и `[data-theme="dark"]`, не ломая существующие стили.
- **Доступность**:
  - все интерактивные элементы — нативные `button`/`input`/`a`, доступны с клавиатуры, видимый фокус из глобального стиля;
  - у canvas `aria-hidden="true"`; смысл передаётся текстом;
  - выбранная карточка: `aria-pressed="true"` и класс `selected`;
  - при выборе карточки сетка **не пересоздаётся**, чтобы фокус не терялся; обновляются только классы/`aria-pressed` и детальная панель;
  - при смене фильтра/языка фокус не должен «проваливаться» в `body` (поиск и чипы не пересоздаются при вводе; при переключении языка фокус находится в меню языка);
  - `prefers-reduced-motion: reduce`: кадры не перелистываются, показывается первый кадр; hover-сдвиги и shimmer отключаются; смена слайдов не анимируется.

### 2.3. Поведение предпросмотра

- Один общий `requestAnimationFrame`-цикл в `presets.js` обновляет все видимые canvas с классом `preset-preview-canvas` (карточки + детальная панель). Каждый canvas хранит `data-preset-id` и `data-frame-index`; перерисовка происходит только при смене индекса кадра.
- Частота кадров у всех пресетов одна — общий базовый FPS рабочего пространства (`fps` из `getActiveCellPresetContext()`, по умолчанию 2, диапазон 1..24). Своего `fps` у пресета нет. Кадр на момент времени `t`: `Math.floor(t / (1000 / fps)) % frames.length`.
- Цикл запущен только когда: вкладка «Пресеты» активна, документ видим (`document.hidden === false`) и `prefers-reduced-motion` не включён. При уходе с вкладки, сворачивании страницы или включении reduced-motion цикл отменяется; при возврате — перезапускается.
- После любого рендера сетки/детали сразу рисуется первый кадр, чтобы не было пустых canvas до первого тика.
- При включённом reduced-motion все canvas показывают первый кадр.

### 2.4. Поиск, фильтры, выбор

- Поиск: регистронезависимый, по подстроке; запрос разбивается на слова, каждое слово должно встречаться в «стоге» пресета. Стог: все локализованные названия и описания, автор, `tags`, а также локализованные названия категорий для текущего языка (чтобы «погода» находила `weather`).
- Активная категория: `all` или один из `tags` пресета.
- Результаты сортируются по локализованному названию через `Intl.Collator(lang, { sensitivity: 'base', numeric: true })`.
- Если выбранный пресет пропал из результатов — выбирается первый результат; если результатов нет — выбор `null`.
- При пустом запросе кнопка очистки скрыта. `Escape` в поле поиска очищает запрос (если он не пуст), не закрывая вкладку.
- Начальный выбор после загрузки — первый пресет в отсортированном списке.
- Клик по `preset-card-main` выбирает пресет; клик по `preset-card-quick-apply` сразу запускает применение этого пресета.

### 2.5. Применение пресета

1. Перед применением читается контекст текущей ячейки через `getActiveCellPresetContext()` (см. §4).
2. Если в ячейке уже есть кадры (`hasFrames === true`), показывается подтверждение через существующий `showAlert()`:
   - `icon: 'warning'`, заголовок `preset_replace_title`, текст `preset_replace_text` с подстановками: `{0}` — номер ячейки (1-based), `{1}` — текущее число кадров, `{2}` — локализованное название пресета; кнопки `preset_replace_confirm` / `cancel`.
   - При отмене ничего не меняется, фокус возвращается на инициатор.
3. Вызывается `applyAnimationPreset(preset)` из `main.js`. Он:
   - валидирует, что `frames` — массив непустых кадров в пределах `MAX_FRAMES`;
   - останавливает воспроизведение и выходит из режима редактирования кадра;
   - заменяет `savedFrames` копией кадров пресета, ставит `currentFrameIndex = 0`;
   - не меняет `fps`, слайдер и подпись FPS: у всех пресетов общий базовый FPS рабочего пространства;
   - вызывает `syncCurrentCellFrames()` (обновляет `cellAnimations[currentCellIndex]` и планирует сохранение workspace в localStorage);
   - перерисовывает кадры, память, загружает первый кадр в редактор (`loadFrame` — обновляет пиксели, проекцию, `generateOutput`), запускает анимацию ячейки (`startCellAnimation`);
   - возвращает `true` при успехе, `false` при ошибке.
4. При успехе: `showToast(translations[userLang].success, preset_applied_toast, 'success')`, где `{0}` — название, `{1}` — номер ячейки (1-based); затем `activateTab(document.getElementById('customCharacterLink'), { focus: true })` — пользователь сразу видит результат в редакторе и на LCD. При ошибке — `showErrorAlert('preset_apply_error')`.
5. Применение сохраняется в автосохранении workspace и восстанавливается после перезагрузки, как обычные кадры. `displayAnimations` для других конфигураций не затрагивается.
6. После применения пресет становится «текущей анимацией» выбранной ячейки; при повторном открытии вкладки пресетов цель и доступные имена кнопок обновляются.

## 3. Каталог `animations/` (контракт данных)

### 3.1. Структура

```
animations/
  README.md              # инструкция для контрибьюторов
  schema.json            # JSON Schema (draft 2020-12) для файла пресета
  index.json             # манифест: список id в алфавитном порядке
  <id>.json              # по одному пресету на файл
```

`animations/index.json`:

```json
{
  "schemaVersion": 1,
  "presets": ["battery-charging", "coffee-steam", "..."]
}
```

- `presets` — массив уникальных id, отсортированный по алфавиту; id должен соответствовать файлу `<id>.json`.
- Браузер не умеет листить каталог на статическом хостинге, поэтому манифест обязателен.
- Клиент загружает `animations/index.json`, а затем параллельно `animations/<id>.json` через `fetch()`. Это работает на GitHub Pages и на любом локальном статическом сервере (`npx serve .`, `python -m http.server`). При открытии `index.html` напрямую как файл (`file://`) браузер блокирует `fetch()`, поэтому показывается состояние ошибки с подсказкой запустить локальный сервер.
- `schema.json` и `index.json` не считаются пресетами.

### 3.2. Формат файла пресета

```json
{
  "schemaVersion": 1,
  "id": "heartbeat",
  "title": { "en": "Heartbeat", "ru": "Сердцебиение" },
  "description": {
    "en": "A heart that beats twice and rests.",
    "ru": "Сердце, которое бьётся дважды и замирает."
  },
  "author": "zoom1fy",
  "tags": ["symbols"],
  "frames": [
    [
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0]
    ]
  ]
}
```

Правила (должны проверяться и `tools/validate-animations.mjs`, и `schema.json`):

| Поле | Тип | Правила |
| --- | --- | --- |
| `schemaVersion` | number | ровно `1` |
| `id` | string | `^[a-z0-9]+(?:-[a-z0-9]+)*$`, 2–48 символов, совпадает с именем файла |
| `title` | object | локализованная строка: ключи `^[a-z]{2}(?:-[A-Za-z]{2})?$`, обязателен `en`, значения непустые после trim и ≤ 60 символов (длина считается по исходной строке в Unicode-символах, пробелы по краям входят в лимит; одинаково в JSON Schema, валидаторе и клиенте) |
| `description` | object | то же, значения ≤ 280 символов (по исходной строке) |
| `author` | string | непустая после trim строка ≤ 60 символов (по исходной строке) |
| `tags` | string[] | 1–3 уникальных значения из `symbols`, `faces`, `tech`, `motion`, `weather`, `nature`, `food`, `holiday` |
| `frames` | array | 2–128 кадров; кадр — ровно 8 строк по ровно 5 значений; значения — целые числа `0` или `1` (не boolean) |

- `fps` в пресете не хранится: все пресеты воспроизводятся с одним общим базовым FPS рабочего пространства (по умолчанию 2); поле `fps` запрещено как лишнее.
- Лишние поля запрещены (`additionalProperties: false`).
- Безопасность метаданных: `title`, `description`, `author` не должны содержать угловые скобки `<`/`>` (HTML/script-инъекции), управляющие символы (`U+0000–U+001F`, `U+007F–U+009F`), zero-width/bidi-символы (`U+200B–U+200F`, `U+2028–U+202E`, `U+2060–U+206F`, `U+FEFF`). Это проверяют и JSON Schema (`not.pattern`), и валидатор; дополнительно клиент рендерит текст только через `textContent`. Обычные `&`, кавычки, `{}`, `$`, эмодзи и кириллица разрешены.
- В анимации должно быть минимум **два различных кадра**; если все кадры одинаковые — ошибка. Одинаковые соседние кадры при наличии других различных кадров — предупреждение (не ошибка).
- В корне `animations/` разрешены только `<id>.json` пресетов, `schema.json`, `index.json` и `README.md`; посторонние файлы и подпапки — ошибка.
- В `index.json` запрещены лишние поля кроме `schemaVersion` и `presets`.
- Размер файла не ограничивается отдельно (128 кадров × 40 значений — заведомо немного).

### 3.3. Стартовые пресеты (12 штук)

Все с `author: "zoom1fy"`, `schemaVersion: 1`, `title`/`description` на `en` и `ru`, аккуратный пиксель-арт 5×8, бесшовный цикл, без поля `fps` (общий базовый FPS). ID, категории и число кадров:

| id | title en / ru | tags | Кадров | Сюжет |
| --- | --- | --- | --- | --- |
| `battery-charging` | Charging Battery / Зарядка батареи | `tech`, `symbols` | 6 | батарея заполняется и мигает |
| `coffee-steam` | Coffee Break / Кофе | `food` | 6 | чашка с поднимающимся паром |
| `ghost` | Friendly Ghost / Привидение | `holiday`, `faces` | 4 | привидение парит вверх-вниз |
| `heartbeat` | Heartbeat / Сердцебиение | `symbols` | 4 | сердце бьётся (маленькое/большое) |
| `hourglass` | Hourglass / Песочные часы | `symbols`, `motion` | 8 | песок пересыпается |
| `ocean-wave` | Ocean Wave / Морская волна | `nature`, `motion` | 6 | бегущая волна |
| `rain-cloud` | Rain Cloud / Дождевая туча | `weather`, `nature` | 6 | туча и падающие капли |
| `rocket-launch` | Rocket Launch / Запуск ракеты | `tech`, `motion` | 4 | ракета с мерцающим пламенем |
| `smiley-wink` | Smiley Wink / Подмигивающий смайлик | `faces` | 4 | улыбка → подмигивание |
| `space-invader` | Space Invader / Космический захватчик | `tech` | 4 | классический захватчик шагает вбок |
| `spinner` | Loading Spinner / Загрузка | `tech`, `motion` | 8 | вращающийся индикатор |
| `twinkling-star` | Twinkling Star / Мерцающая звезда | `nature`, `symbols` | 4 | звезда мерцает |

Требования к качеству пиксель-арта: изображение читаемо в масштабе карточки, использует всю высоту/ширину по необходимости, не выглядит случайным набором пикселей; цикл зацикливается без резкого скачка. Агент-исполнитель обязан проверить каждый кадр в ASCII-виде или скриншотом и при необходимости поправить.

### 3.4. Валидатор и CI

`tools/validate-animations.mjs` — Node.js ESM (Node ≥ 18, без внешних зависимостей), запуск из корня репозитория:

- `node tools/validate-animations.mjs` — проверить все пресеты, `schema.json` (парсится как JSON), `index.json` и его соответствие фактическим пресетам; при ошибках вывести понятные сообщения с путём и путём к полю, код выхода 1; при успехе — краткая сводка (кол-во пресетов, кадров, байт) и код 0;
- `node tools/validate-animations.mjs --update-index` — сначала провалидировать пресеты; если ошибок нет, перезаписать `animations/index.json` отсортированным списком id и вывести сообщение; при ошибках индекс не трогать и выйти с кодом 1;
- неизвестные `.json`-файлы в корне `animations/` (кроме `index.json` и `schema.json`) считаются пресетами и валидируются как пресеты; любые другие файлы/папки в `animations/` (скрипты, HTML, вложенные каталоги и т.п.) отклоняются;
- проверка `index.json`: `schemaVersion === 1`, только поля `schemaVersion`/`presets`, `presets` — массив уникальных валидных id, точно совпадает с множеством файлов; при обычном запуске порядок тоже должен быть алфавитным (сообщение подсказывает запустить `--update-index`);
- проверка метаданных на инъекции: угловые скобки, управляющие, невидимые/bidi-символы (см. §3.2);
- проверка кадров: структура 8×5, значения 0/1, 2–128 кадров, минимум два различных кадра;
- дублирующиеся соседние кадры — предупреждение в stderr, не влияет на код выхода;
- для тестируемости скрипт экспортирует функции валидации (например, `validatePreset`, `validateCatalog`) и запускает CLI только при непосредственном вызове.

`tools/validate-animations.test.mjs` — тесты на встроенном `node:test` + `node:assert/strict`, без зависимостей. Покрыть минимум: валидный пресет; отклонение поля `fps` как лишнего; неверное число строк/столбцов; boolean/не 0-1; несовпадение id и имени файла; отсутствие `en`; неизвестный тег; лишнее поле; инъекции в метаданных (HTML-скобки, управляющие, невидимые/bidi-символы) и допустимость обычных спецсимволов; все кадры одинаковые (ошибка) и соседние дубли (предупреждение); лишние поля `index.json`; посторонние файлы/папки в каталоге; рассинхрон `index.json`; генерацию `index.json` командой `--update-index` в temp-каталоге. Запуск: `node --test tools/validate-animations.test.mjs`.

`.github/workflows/validate-animations.yml`:

- триггеры: `pull_request` и `push` в `main` по путям `animations/**`, `tools/validate-animations.mjs`, `tools/validate-animations.test.mjs`, `.github/workflows/validate-animations.yml`, а также `workflow_dispatch` для ручного запуска;
- `permissions: contents: read`, `timeout-minutes: 10`, checkout с `persist-credentials: false`;
- шаги: `actions/checkout@v4`, `actions/setup-node@v4` (Node 20), `node tools/validate-animations.mjs` (сначала быстрая и понятная ошибка по каталогу), затем `node --test tools/validate-animations.test.mjs` с `if: always()` (чтобы тесты запускались и при ошибке валидатора).

### 3.5. Документация

- `animations/README.md` (на английском, можно с кратким RU-блоком): как устроен каталог, правила, список категорий, как добавить пресет пошагово (создать `<id>.json`, `node tools/validate-animations.mjs --update-index` — обновляет `index.json`, `node tools/validate-animations.mjs`, закоммитить два файла, открыть PR), пример файла, требования к оригинальности/лицензии (GPL-3.0), локальный просмотр через статический сервер (`npx serve .` / `python -m http.server`).
- В `README.md` и `README_ru.md` в список возможностей добавить пункт про пресеты и ссылку на `animations/README.md`.

## 4. Контракт интеграции

### 4.1. Новые и изменяемые файлы

Новые:

- `animations/**` — каталог JSON-пресетов, `schema.json` и `index.json`, см. §3;
- `tools/validate-animations.mjs`, `tools/validate-animations.test.mjs`;
- `.github/workflows/validate-animations.yml`;
- `assets/js/presets.js` — весь клиентский контроллер каталога;
- `assets/css/presets.css` — стили раздела;
- `docs/animation-presets-spec.md` — этот документ.

Изменяемые:

- `index.html` — вкладка навбара, панель `#tab-presets`, подключение `presets.css` и `presets.js`;
- `assets/js/translations.js` — новые ключи (en + ru);
- `assets/js/main.js` — функции `applyAnimationPreset`, `getActiveCellPresetContext`, вызовы хуков;
- `README.md`, `README_ru.md`.

`assets/js/lcd-display-controller.js` менять не требуется (хуки живут в `main.js`).

### 4.2. Разметка

- Навбар: `<button ... id="presetsLink" role="tab" aria-selected="false" aria-controls="tab-presets" tabindex="-1"><span data-i18n="presets_tab">Presets</span></button>`.
- Панель: `<div class="tab-pane fade" id="tab-presets" role="tabpanel" aria-labelledby="presetsLink" hidden>`.
- Статические узлы внутри (контракт для JS/CSS/QA):
  - `#presets-search`, `#presets-search-clear`, `#presets-filters`, `#presets-result-count`, `#presets-grid`, `#presets-state`, `#preset-detail`;
  - ссылка `.presets-contribute-link`.
- Динамические узлы:
  - карточка: `.preset-card[data-preset-id][role="listitem"]`, внутри `.preset-card-main` и `.preset-card-quick-apply`, у выбранной `.selected`; canvas `.preset-preview-canvas` (для карточек `.preset-card-canvas`);
  - в детальной панели: `#preset-detail-canvas` (класс `preset-preview-canvas`), `#preset-apply-btn`, `.preset-detail-placeholder`;
  - состояния: `#presets-state.presets-state` + модификатор `is-error` / `is-empty` / `is-loading`, кнопки с `data-action="retry"` / `data-action="reset-filters"`.
- Подключение скриптов: `presets.js` после `character-table.js` (перед highlight.js); стили: `presets.css` после `main.css`/`arduino-code-gen.css`.

### 4.3. Функции

`assets/js/main.js` (глобальные, классические скрипты):

```js
// Контекст активной ячейки для панели пресетов
function getActiveCellPresetContext() {
  return {
    config: currentConfig,        // "16x2" | "20x4"
    cellIndex: currentCellIndex,  // 0-based
    cellCount: cellAnimations.length,
    frameCount: savedFrames.length,
    hasFrames: savedFrames.length > 0,
    fps,
  };
}

// Применяет нормализованный пресет к текущей активной ячейке.
// Возвращает true при успехе, false при некорректных данных.
function applyAnimationPreset(preset) { /* ... */ }
```

Требования к `applyAnimationPreset`: не трогать другие ячейки/конфигурации; корректно работать при остановленной и запущенной анимации, в режиме редактирования кадра и без него; заменить кадры активной ячейки и обновить память, проекцию, Arduino-код; запланировать сохранение workspace. `fps` не менять: у всех пресетов общий базовый FPS рабочего пространства. Если `savedFrames` уже был непустым — просто заменить (подтверждение — ответственность `presets.js`).

Хуки в `main.js`:

- в конце `applyTranslations()`:
  ```js
  if (typeof refreshPresetLibrary === 'function') refreshPresetLibrary();
  ```
- в `applyTranslations()` также поддержать `[data-i18n-placeholder]` (ставить `placeholder` из перевода) — по аналогии с `data-i18n-title`;
- в конце `activateTab(tab, ...)`:
  ```js
  if (typeof setPresetsTabActive === 'function') setPresetsTabActive(tab.id === 'presetsLink');
  ```
- в `$(document).ready(...)` после `initCharacterTable()`:
  ```js
  if (typeof initPresetsSection === 'function') initPresetsSection();
  ```

`assets/js/presets.js` (глобальные функции, доступные из `main.js`):

```js
function initPresetsSection() {}        // идемпотентная инициализация: кэш DOM, слушатели, первая загрузка каталога
function refreshPresetLibrary() {}      // перерисовать локализованные тексты/фильтры/карточки/деталь при смене языка (если инициализировано)
function setPresetsTabActive(active) {} // вкладка активна/неактивна: запуск/остановка rAF, обновление цели
```

Внутренние требования:

- загрузка каталога: `fetch(new URL('animations/index.json', document.baseURI), { cache: 'no-cache' })`, затем параллельно `fetch` каждого `animations/<id>.json`; ошибки `fetch`/`!res.ok`/JSON/валидация обрабатываются, необработанных reject нет; при ошибке показывается состояние с кнопкой Retry, повторный запуск повторяет загрузку;
- превью: один общий базовый FPS для всех пресетов — значение `fps` из `getActiveCellPresetContext()` (по умолчанию 2, диапазон 1..24), одинаковое для карточек и детальной панели;
- клиентская валидация/нормализация пресета перед использованием: проверить поля и кадры (8×5, 0/1, 2..128, tags из списка, id, title/description/author, отсутствие лишних полей включая `fps`), сформировать `frames` как числа; невалидные записи пропускать с `console.warn`, если валидных нет — состояние ошибки;
- весь текст из каталога вставлять только через `textContent`/`createElement` (никакого `innerHTML` с данными каталога);
- локализация: `localized(value)` → `value[userLang] || value.en || первое непустое значение`; категории — через `translations[userLang]['preset_category_' + tag]`;
- не использовать jQuery (остальные новые модули — на vanilla JS), не вводить глобальные имена, кроме трёх функций выше и, при необходимости, одного пространства `window.LCDPresets` (не обязательно);
- при уничтожении/скрытии вкладки rAF отменяется; утечек слушателей при повторном `initPresetsSection()` нет.

### 4.4. Ключи переводов

Добавить в `assets/js/translations.js` в оба языка (`en`, `ru`); тексты русские — естественные, без кальки. Обязательный набор ключей (формулировки можно слегка улучшить, но смысл и плейсхолдеры сохранить):

| Ключ | en | ru |
| --- | --- | --- |
| `presets_tab` | Presets | Пресеты |
| `presets_title` | Animation presets | Пресеты анимаций (только `aria-label` раздела/сетки, визуально не выводится) |
| `presets_contribute` | Contribute a preset | Предложить пресет |
| `presets_search_label` | Search animation presets | Поиск пресетов анимаций |
| `presets_search_placeholder` | Search presets... | Поиск пресетов... |
| `presets_search_clear` | Clear search | Очистить поиск |
| `presets_filter_group` | Preset categories | Категории пресетов |
| `preset_category_all` | All | Все |
| `preset_category_symbols` | Symbols | Символы |
| `preset_category_faces` | Faces | Смайлики |
| `preset_category_tech` | Tech | Технологии |
| `preset_category_motion` | Motion | Движение |
| `preset_category_weather` | Weather | Погода |
| `preset_category_nature` | Nature | Природа |
| `preset_category_food` | Food | Еда |
| `preset_category_holiday` | Holiday | Праздники |
| `presets_loading` | Loading presets... | Загрузка пресетов... |
| `presets_showing` | Showing {0} of {1} | Показано {0} из {1} |
| `presets_error_title` | Could not load presets | Не удалось загрузить пресеты |
| `presets_error_text` | Check your connection and try again. If the page is opened directly as a file, run it through a local web server (for example, npx serve) and reload. | Проверьте подключение и попробуйте снова. Если страница открыта как файл, запустите её через локальный веб-сервер (например, npx serve) и перезагрузите. |
| `presets_retry` | Try again | Повторить |
| `presets_empty_title` | Nothing found | Ничего не найдено |
| `presets_empty_text` | Try another search or category. | Попробуйте изменить запрос или выбрать другую категорию. |
| `presets_reset_filters` | Reset filters | Сбросить фильтры |
| `presets_library_empty_title` | No presets yet | Пресетов пока нет |
| `presets_library_empty_text` | New community animations will appear here. | Здесь появятся новые анимации от сообщества. |
| `preset_by` | by {0} | автор: {0} |
| `preset_card_meta` | Frames: {0} | Кадров: {0} |
| `preset_frames` | Frames | Кадры |
| `preset_target` | Target: cell {0} · {1} | Цель: ячейка {0} · {1} |
| `preset_apply` | Use in cell {0} | Использовать в ячейке {0} |
| `preset_quick_apply` | Use {0} in cell {1} | Использовать «{0}» в ячейке {1} |
| `preset_replace_title` | Replace animation? | Заменить анимацию? |
| `preset_replace_text` | Cell {0} already has an animation ({1} frames). Replace it with "{2}"? | В ячейке {0} уже есть анимация (кадров: {1}). Заменить её на «{2}»? |
| `preset_replace_confirm` | Replace | Заменить |
| `preset_applied_toast` | "{0}" applied to cell {1}. | Анимация «{0}» применена к ячейке {1}. |
| `preset_apply_error` | Could not apply the preset. | Не удалось применить пресет. |
| `preset_detail_label` | Selected preset | Выбранный пресет |
| `preset_select_hint` | Select a preset to see its details. | Выберите пресет, чтобы увидеть подробности. |
| `cancel` | Cancel | Отмена |

Примечания:

- `symbols_table`, `close`, `success`, `error` уже есть — использовать их.
- В детальной панели выводится только число кадров; FPS и память кадров не выводятся.
- Заголовок `title` страницы не меняется (`document.title` остаётся как есть).

## 5. Критерии приёмки

1. `node tools/validate-animations.mjs` проходит на репозитории; `node --test tools/validate-animations.test.mjs` — все тесты зелёные. В каталоге 12 валидных пресетов, `index.json` синхронизирован с JSON-файлами, `schema.json` соответствует правилам.
2. В навбаре есть вкладка Presets; переключение мышью и клавиатурой (стрелки/Home/End) работает, активная панель видна, остальные скрыты; состояние `aria-selected`/`tabindex` корректно.
3. При открытии вкладки пресеты загружаются, skeleton сменяется карточками; все превью анимируются с одним общим базовым FPS рабочего пространства (по умолчанию 2); при уходе с вкладки rAF останавливается; при reduced-motion показывается статичный первый кадр.
4. Поиск (включая русские запросы по названию/описанию/категории), фильтр категорий, сброс фильтров, пустой результат и переключение выбранного пресета работают; счётчик «Показано X из Y» обновляется; выбранная карточка имеет `aria-pressed="true"` и синюю обводку.
5. Клик по карточке обновляет детальную панель (название, автор, описание, категории, число кадров, цель); фокус остаётся на карточке. В карточках и детальной панели нет FPS, памяти, бейджа «живой предпросмотр» и пояснений под кнопкой; в шапке нет заголовка, подзаголовка, eyebrow и счётчика библиотеки.
6. Применение в пустую ячейку: без подтверждения, переключает на вкладку Custom Character, в выбранной ячейке появляются кадры пресета, FPS рабочего пространства не меняется, редактор показывает первый кадр, Arduino-код и память обновлены, тост показан, состояние сохранено в localStorage и восстанавливается после reload.
7. Применение в занятую ячейку: показывается подтверждение; отмена ничего не меняет; подтверждение заменяет кадры (FPS не меняется). Работает и для быстрой кнопки на карточке, и для кнопки в детальной панели.
8. Смена языка на лету обновляет все статические и динамические тексты раздела, названия/описания пресетов, категории, плейсхолдер поиска, детальную панель; выбранный пресет и фильтры сохраняются (если пресет всё ещё виден).
9. Светлая и тёмная темы выглядят цельно; на ширине 360–390px нет горизонтального скролла, карточки и детальная панель читаемы; консоль браузера без ошибок.
10. Ошибка загрузки каталога (например, `animations/index.json` или файлы пресетов недоступны) показывает состояние ошибки с кнопкой «Повторить»; после восстановления доступа повторная загрузка работает.
11. В `README.md`, `README_ru.md` и `animations/README.md` есть понятная информация о разделе и добавлении пресетов; workflow лежит в `.github/workflows/validate-animations.yml`.
12. Раздел работает на GitHub Pages и на локальном статическом сервере (`npx serve .`, `python -m http.server`): загружает JSON-пресеты через `fetch`, показывает превью и применяет анимации. При открытии `index.html` напрямую как файла (`file://`) браузер блокирует `fetch`, и раздел показывает понятную ошибку с подсказкой запустить локальный сервер.
13. PR, меняющий `animations/**`, автоматически запускает GitHub Actions job «Validate animation presets»: валидный пресет с обновлённым `index.json` проходит; инъекция в метаданных, `fps`/лишнее поле, одинаковые кадры, рассинхрон `index.json`, посторонний файл в `animations/` — падают с понятной ошибкой. Workflow имеет только `contents: read`, не использует секреты и checkout без сохранения credentials.

## 6. Разделение работы между агентами

- **Агент A (каталог и валидация)**: `animations/**`, `tools/validate-animations.mjs`, `tools/validate-animations.test.mjs`, `.github/workflows/validate-animations.yml`. Не трогает UI-файлы.
- **Агент B (интерфейс и интеграция)**: `index.html`, `assets/js/presets.js`, `assets/css/presets.css`, `assets/js/translations.js`, `assets/js/main.js`, `README.md`, `README_ru.md`. Не создаёт пресеты и не меняет валидатор.
- **Агент C (ревью и проверка)**: запускается после A и B, проверяет соответствие ТЗ, ищет баги, запускает валидатор/тесты и статический анализ; исправления вносит точечно или возвращает список замечаний ведущему агенту.
- **Ведущий агент**: пишет ТЗ, координирует агентов, проводит финальную проверку в браузере (включая применение, замену, язык, темы, мобильную ширину, консоль), устраняет найденные дефекты и сообщает итог пользователю.
