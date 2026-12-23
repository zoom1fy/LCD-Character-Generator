/*============ ПРЕСЕТЫ АНИМАЦИЙ ============*/
// Клиентский контроллер каталога animations/: загрузка, фильтрация,
// предпросмотр на canvas и применение пресета к активной ячейке LCD.
(function () {
  'use strict';

  const PRESET_CATEGORIES = [
    'symbols',
    'characters',
    'tech',
    'weather',
    'nature',
    'other',
  ];
  const PRESET_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const LOCALE_KEY_PATTERN = /^[a-z]{2}(?:-[A-Za-z]{2})?$/;
  const FRAME_ROWS = 8;
  const FRAME_COLS = 5;
  const MIN_PRESET_FRAMES = 2;
  const MAX_PRESET_FRAMES = 128;
  const PRESET_LCD_OFF = '#5efb6e';
  const PRESET_LCD_ON = '#000000';
  const SKELETON_CARDS = 6;
  // Общий базовый FPS для всех пресетов, если рабочее пространство ещё не дало свой
  const DEFAULT_PREVIEW_FPS = 2;
  const ALLOWED_PRESET_FIELDS = new Set([
    'schemaVersion',
    'id',
    'title',
    'author',
    'tags',
    'frames',
  ]);
  const ALLOWED_MANIFEST_FIELDS = new Set(['schemaVersion', 'presets']);

  const reducedMotionQuery =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;

  const state = {
    initialized: false,
    loading: false,
    loadError: false,
    loadToken: 0,
    presets: [],
    byId: new Map(),
    categories: [],
    visible: [],
    query: '',
    activeCategory: 'all',
    selectedId: null,
    targetCellIndex: null,
    tabActive: false,
    reduceMotion: Boolean(reducedMotionQuery && reducedMotionQuery.matches),
    rafId: null,
    dom: null,
  };

  /*============ ЛОКАЛИЗАЦИЯ И ВАЛИДАЦИЯ ============*/
  function translate() {
    return translations[userLang] || translations.en;
  }

  // Однопроходная подстановка {0}, {1}, ...: вставляемые значения не
  // интерпретируются как шаблон и не ломают текст при символах $ или {1}.
  function formatTemplate(template, ...values) {
    return String(template).replace(/\{(\d+)\}/g, (match, index) => {
      const value = values[Number(index)];
      return value === undefined ? match : String(value);
    });
  }

  function codePointLength(text) {
    return Array.from(text).length;
  }

  // Значение локализованного поля: текущий язык → en → первое непустое
  function localized(value) {
    if (typeof value === 'string') return value;
    if (!value || typeof value !== 'object') return '';
    const preferred = value[userLang];
    if (typeof preferred === 'string' && preferred.trim()) return preferred.trim();
    if (typeof value.en === 'string' && value.en.trim()) return value.en.trim();
    const fallback = Object.values(value).find(
      (item) => typeof item === 'string' && item.trim()
    );
    return fallback ? fallback.trim() : '';
  }

  function categoryLabel(tag) {
    const dictionary = translate();
    return dictionary[`preset_category_${tag}`] || tag;
  }

  // FPS у всех пресетов общий: берём базовый FPS из рабочего пространства
  // (по умолчанию 2), чтобы превью совпадало с воспроизведением на LCD.
  function previewFps() {
    const context = getContext();
    const value = context && Number.isFinite(context.fps) ? context.fps : DEFAULT_PREVIEW_FPS;
    return Math.min(24, Math.max(1, Math.round(value)));
  }

  // Конфигурация в UI отображается с типографским знаком умножения: 16×2
  function formatConfig(config) {
    return typeof config === 'string' ? config.replace(/x/gi, '×') : '';
  }

  function parseLocalized(value, maxLength, fieldName) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error(`${fieldName} must be an object`);
    }
    const normalized = {};
    Object.keys(value).forEach((key) => {
      if (!LOCALE_KEY_PATTERN.test(key)) {
        throw new Error(`${fieldName} has invalid locale key "${key}"`);
      }
      const raw = value[key];
      if (typeof raw !== 'string') {
        throw new Error(`${fieldName}.${key} must be a string`);
      }
      const trimmed = raw.trim();
      if (!trimmed) {
        throw new Error(`${fieldName}.${key} must not be empty`);
      }
      // Как и JSON Schema, считаем длину исходной строки в Unicode-символах:
      // окружающие пробелы тоже входят в лимит.
      if (codePointLength(raw) > maxLength) {
        throw new Error(`${fieldName}.${key} is longer than ${maxLength} characters`);
      }
      normalized[key] = trimmed;
    });
    if (!Object.prototype.hasOwnProperty.call(normalized, 'en')) {
      throw new Error(`${fieldName} must include "en"`);
    }
    return normalized;
  }

  // Проверяет файл пресета и возвращает нормализованную копию
  function parsePreset(raw, expectedId) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('preset must be an object');
    }
    Object.keys(raw).forEach((key) => {
      if (!ALLOWED_PRESET_FIELDS.has(key)) {
        throw new Error(`unknown field "${key}"`);
      }
    });
    if (raw.schemaVersion !== 1) {
      throw new Error('unsupported schemaVersion');
    }
    if (
      typeof raw.id !== 'string' ||
      raw.id.length < 2 ||
      raw.id.length > 48 ||
      !PRESET_ID_PATTERN.test(raw.id)
    ) {
      throw new Error('invalid id');
    }
    if (raw.id !== expectedId) {
      throw new Error(`id "${raw.id}" does not match file name "${expectedId}"`);
    }

    const title = parseLocalized(raw.title, 60, 'title');

    if (typeof raw.author !== 'string') {
      throw new Error('author must be a string');
    }
    const author = raw.author.trim();
    if (!author || codePointLength(raw.author) > 60) {
      throw new Error('invalid author');
    }

    if (!Array.isArray(raw.tags) || raw.tags.length < 1 || raw.tags.length > 3) {
      throw new Error('tags must contain 1 to 3 items');
    }
    const tags = [];
    raw.tags.forEach((tag) => {
      if (typeof tag !== 'string' || !PRESET_CATEGORIES.includes(tag)) {
        throw new Error(`unknown tag "${String(tag)}"`);
      }
      if (tags.includes(tag)) {
        throw new Error(`duplicate tag "${tag}"`);
      }
      tags.push(tag);
    });

    if (
      !Array.isArray(raw.frames) ||
      raw.frames.length < MIN_PRESET_FRAMES ||
      raw.frames.length > MAX_PRESET_FRAMES
    ) {
      throw new Error(`frames must contain ${MIN_PRESET_FRAMES} to ${MAX_PRESET_FRAMES} items`);
    }
    const frames = raw.frames.map((frame, frameIndex) => {
      if (!Array.isArray(frame) || frame.length !== FRAME_ROWS) {
        throw new Error(`frames[${frameIndex}] must have ${FRAME_ROWS} rows`);
      }
      return frame.map((row, rowIndex) => {
        if (!Array.isArray(row) || row.length !== FRAME_COLS) {
          throw new Error(`frames[${frameIndex}][${rowIndex}] must have ${FRAME_COLS} columns`);
        }
        return row.map((value, colIndex) => {
          if (typeof value !== 'number' || (value !== 0 && value !== 1)) {
            throw new Error(
              `frames[${frameIndex}][${rowIndex}][${colIndex}] must be 0 or 1`
            );
          }
          return Number(value);
        });
      });
    });

    return {
      id: raw.id,
      title,
      author,
      tags,
      frames,
    };
  }

  function parseManifest(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('index.json must be an object');
    }
    Object.keys(raw).forEach((key) => {
      if (!ALLOWED_MANIFEST_FIELDS.has(key)) {
        throw new Error(`unknown field "${key}" in index.json`);
      }
    });
    if (raw.schemaVersion !== 1) {
      throw new Error('unsupported index.json schemaVersion');
    }
    if (!Array.isArray(raw.presets)) {
      throw new Error('index.json presets must be an array');
    }
    const ids = [];
    raw.presets.forEach((id) => {
      if (
        typeof id !== 'string' ||
        id.length < 2 ||
        id.length > 48 ||
        !PRESET_ID_PATTERN.test(id)
      ) {
        throw new Error(`invalid preset id "${String(id)}"`);
      }
      if (ids.includes(id)) {
        throw new Error(`duplicate preset id "${id}"`);
      }
      ids.push(id);
    });
    return ids;
  }

  /*============ КОНТЕКСТ АКТИВНОЙ ЯЧЕЙКИ И ЦЕЛИ ============*/
  function getContext(targetCellIndex) {
    if (typeof getActiveCellPresetContext !== 'function') return null;
    try {
      return targetCellIndex === undefined
        ? getActiveCellPresetContext()
        : getActiveCellPresetContext(targetCellIndex);
    } catch {
      return null;
    }
  }

  // Индекс ячейки, выбранной пользователем в детальной панели
  function selectedTargetIndex(activeContext) {
    const context = activeContext || getContext();
    if (!context) return 0;
    const index = state.targetCellIndex;
    if (Number.isInteger(index) && index >= 0 && index < context.cellCount) {
      return index;
    }
    return Number.isInteger(context.cellIndex) ? context.cellIndex : 0;
  }

  // Контекст именно целевой ячейки (сколько в ней кадров и т.п.)
  function getTargetContext(activeContext) {
    const active = activeContext || getContext();
    if (!active) return null;
    const targetIndex = selectedTargetIndex(active);
    return getContext(targetIndex) || active;
  }

  function targetCellNumber() {
    const context = getTargetContext();
    return context && Number.isInteger(context.cellIndex) ? context.cellIndex + 1 : 1;
  }

  function quickApplyLabel(preset, cellNumber, dictionary) {
    return formatTemplate(dictionary.preset_quick_apply, localized(preset.title), cellNumber);
  }

  /*============ ЗАГРУЗКА КАТАЛОГА ============*/
  // Каталог — это обычные JSON-файлы в animations/: index.json со списком id
  // и <id>.json с самими пресетами. Их отдаёт любой статический сервер
  // (GitHub Pages или локальный npx serve / python -m http.server).
  async function fetchJson(url) {
    const response = await fetch(url, { cache: 'no-cache' });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return response.json();
  }

  async function loadCatalog() {
    if (!state.initialized || state.loading) return;

    const token = ++state.loadToken;
    state.loading = true;
    state.loadError = false;
    state.presets = [];
    state.byId = new Map();
    state.categories = [];
    state.visible = [];
    state.selectedId = null;
    state.activeCategory = 'all';
    stopPreviewLoop();
    renderLoading();

    try {
      const indexUrl = new URL('animations/index.json', document.baseURI);
      const indexData = await fetchJson(indexUrl);
      const ids = parseManifest(indexData);

      // Загружаем JSON-пресеты параллельно; невалидный файл пропускаем с предупреждением
      const loaded = await Promise.all(
        ids.map(async (id) => {
          try {
            const url = new URL(`animations/${id}.json`, document.baseURI);
            const data = await fetchJson(url);
            return parsePreset(data, id);
          } catch (error) {
            console.warn(`[presets] Skipping preset "${id}": ${error.message || error}`);
            return null;
          }
        })
      );
      if (token !== state.loadToken) return;

      const presets = loaded.filter(Boolean);
      if (ids.length > 0 && presets.length === 0) {
        throw new Error('none of the presets could be loaded');
      }

      state.presets = presets;
      state.byId = new Map(presets.map((preset) => [preset.id, preset]));
      state.categories = PRESET_CATEGORIES.filter((tag) =>
        presets.some((preset) => preset.tags.includes(tag))
      );
      const activeContext = getContext();
      state.targetCellIndex = activeContext ? activeContext.cellIndex : null;
      state.loading = false;
      state.loadError = false;

      renderFilters();
      applyFilters();
      startPreviewLoop();
    } catch (error) {
      if (token !== state.loadToken) return;
      console.warn(`[presets] Failed to load the preset library: ${error.message || error}`);
      state.loading = false;
      state.loadError = true;
      state.presets = [];
      state.byId = new Map();
      state.categories = [];
      state.visible = [];
      state.selectedId = null;
      stopPreviewLoop();
      renderErrorState();
    }
  }

  /*============ ОТРИСОВКА: ФИЛЬТРЫ И СЧЁТЧИКИ ============*/
  function renderFilters() {
    const dom = state.dom;
    if (!dom) return;
    const dictionary = translate();
    const categories = ['all', ...state.categories];
    if (!categories.includes(state.activeCategory)) {
      state.activeCategory = 'all';
    }

    const fragment = document.createDocumentFragment();
    categories.forEach((category) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'preset-filter-chip';
      button.dataset.category = category;
      const isActive = category === state.activeCategory;
      button.setAttribute('aria-pressed', String(isActive));
      button.classList.toggle('active', isActive);
      button.textContent =
        category === 'all' ? dictionary.preset_category_all : categoryLabel(category);
      fragment.appendChild(button);
    });
    dom.filters.replaceChildren(fragment);
  }

  function updateFilterButtons() {
    const dom = state.dom;
    if (!dom) return;
    dom.filters.querySelectorAll('[data-category]').forEach((button) => {
      const isActive = button.dataset.category === state.activeCategory;
      button.setAttribute('aria-pressed', String(isActive));
      button.classList.toggle('active', isActive);
    });
  }

  function updateResultCount() {
    const dom = state.dom;
    if (!dom) return;
    const dictionary = translate();
    if (state.loading) {
      dom.resultCount.textContent = dictionary.presets_loading;
      return;
    }
    if (state.loadError) {
      dom.resultCount.textContent = '';
      return;
    }
    dom.resultCount.textContent = formatTemplate(
      dictionary.presets_showing,
      state.visible.length,
      state.presets.length
    );
  }

  /*============ ОТРИСОВКА: СОСТОЯНИЯ И ДЕТАЛЬ ============*/
  function buildStateMessage(iconClass, title, text, action) {
    const nodes = [];

    const icon = document.createElement('i');
    icon.className = `bi ${iconClass} presets-state-icon`;
    icon.setAttribute('aria-hidden', 'true');

    const heading = document.createElement('h3');
    heading.className = 'presets-state-title';
    heading.textContent = title;

    const description = document.createElement('p');
    description.className = 'presets-state-text';
    description.textContent = text;

    nodes.push(icon, heading, description);

    if (action) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'presets-state-btn';
      button.dataset.action = action.action;
      button.textContent = action.label;
      nodes.push(button);
    }
    return nodes;
  }

  function buildSkeletonCard() {
    const card = document.createElement('div');
    card.className = 'preset-skeleton-card';
    card.setAttribute('aria-hidden', 'true');

    const scene = document.createElement('div');
    scene.className = 'preset-skeleton-scene';

    const body = document.createElement('div');
    body.className = 'preset-skeleton-body';
    ['title', 'meta', 'author'].forEach((modifier) => {
      const line = document.createElement('div');
      line.className = `preset-skeleton-line preset-skeleton-line-${modifier}`;
      body.appendChild(line);
    });

    card.append(scene, body);
    return card;
  }

  function renderLoading() {
    const dom = state.dom;
    if (!dom) return;

    renderFilters();

    dom.grid.setAttribute('aria-busy', 'true');
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < SKELETON_CARDS; i++) {
      fragment.appendChild(buildSkeletonCard());
    }
    dom.grid.replaceChildren(fragment);

    dom.state.className = 'presets-state is-loading';
    dom.state.replaceChildren();

    renderDetailSkeleton();
    updateResultCount();
  }

  function renderErrorState() {
    const dom = state.dom;
    if (!dom) return;
    const dictionary = translate();

    renderFilters();
    dom.grid.setAttribute('aria-busy', 'false');
    dom.grid.replaceChildren();
    dom.state.className = 'presets-state is-error';
    dom.state.replaceChildren(
      ...buildStateMessage(
        'bi-cloud-slash',
        dictionary.presets_error_title,
        dictionary.presets_error_text,
        { action: 'retry', label: dictionary.presets_retry }
      )
    );

    renderDetailPlaceholder();
    updateResultCount();
    updateTargetContext();
  }

  function renderLoadedState() {
    const dom = state.dom;
    if (!dom) return;
    const dictionary = translate();

    if (state.presets.length === 0) {
      dom.state.className = 'presets-state is-empty';
      dom.state.replaceChildren(
        ...buildStateMessage(
          'bi-collection',
          dictionary.presets_library_empty_title,
          dictionary.presets_library_empty_text,
          null
        )
      );
      return;
    }

    if (state.visible.length === 0) {
      dom.state.className = 'presets-state is-empty';
      dom.state.replaceChildren(
        ...buildStateMessage(
          'bi-search',
          dictionary.presets_empty_title,
          dictionary.presets_empty_text,
          { action: 'reset-filters', label: dictionary.presets_reset_filters }
        )
      );
      return;
    }

    dom.state.className = 'presets-state';
    dom.state.replaceChildren();
  }

  function renderDetailPlaceholder() {
    const dom = state.dom;
    if (!dom) return;
    const dictionary = translate();

    dom.detail.setAttribute('aria-label', dictionary.preset_detail_label);
    dom.detail.removeAttribute('aria-busy');

    const placeholder = document.createElement('div');
    placeholder.className = 'preset-detail-placeholder';

    const icon = document.createElement('i');
    icon.className = 'bi bi-collection';
    icon.setAttribute('aria-hidden', 'true');

    const text = document.createElement('p');
    text.textContent = dictionary.preset_select_hint;

    placeholder.append(icon, text);
    dom.detail.replaceChildren(placeholder);
  }

  function renderDetailSkeleton() {
    const dom = state.dom;
    if (!dom) return;
    const dictionary = translate();

    dom.detail.setAttribute('aria-label', dictionary.preset_detail_label);
    dom.detail.setAttribute('aria-busy', 'true');

    const card = document.createElement('div');
    card.className = 'preset-detail-skeleton';
    card.setAttribute('aria-hidden', 'true');

    const scene = document.createElement('div');
    scene.className = 'preset-detail-skeleton-scene';

    const body = document.createElement('div');
    body.className = 'preset-detail-skeleton-body';
    ['34%', '66%', '100%', '88%', '58%'].forEach((width) => {
      const line = document.createElement('div');
      line.className = 'preset-detail-skeleton-line';
      line.style.width = width;
      body.appendChild(line);
    });

    const action = document.createElement('div');
    action.className = 'preset-detail-skeleton-action';

    body.append(action);
    card.append(scene, body);
    dom.detail.replaceChildren(card);
  }

  /*============ ОТРИСОВКА: КАРТОЧКИ ============*/
  function buildPresetCard(preset) {
    const dictionary = translate();
    const isSelected = preset.id === state.selectedId;

    const card = document.createElement('div');
    card.className = 'preset-card';
    if (isSelected) card.classList.add('selected');
    card.setAttribute('role', 'listitem');
    card.dataset.presetId = preset.id;

    const main = document.createElement('button');
    main.type = 'button';
    main.className = 'preset-card-main';
    main.setAttribute('aria-pressed', String(isSelected));

    const scene = document.createElement('span');
    scene.className = 'preset-card-scene';

    const canvas = document.createElement('canvas');
    canvas.className = 'preset-preview-canvas preset-card-canvas';
    canvas.width = 50;
    canvas.height = 80;
    canvas.dataset.presetId = preset.id;
    canvas.dataset.frameIndex = '-1';
    canvas.setAttribute('aria-hidden', 'true');
    scene.appendChild(canvas);

    const body = document.createElement('span');
    body.className = 'preset-card-body';

    const title = document.createElement('span');
    title.className = 'preset-card-title';
    title.textContent = localized(preset.title);

    const meta = document.createElement('span');
    meta.className = 'preset-card-meta';
    meta.textContent = formatTemplate(dictionary.preset_card_meta, preset.frames.length);

    const author = document.createElement('span');
    author.className = 'preset-card-author';
    author.textContent = formatTemplate(dictionary.preset_by, preset.author);

    body.append(title, meta, author);
    main.append(scene, body);

    const quickApply = document.createElement('button');
    quickApply.type = 'button';
    quickApply.className = 'preset-card-quick-apply';
    quickApply.setAttribute(
      'aria-label',
      quickApplyLabel(preset, targetCellNumber(), dictionary)
    );
    const icon = document.createElement('i');
    icon.className = 'bi bi-plus-lg';
    icon.setAttribute('aria-hidden', 'true');
    quickApply.appendChild(icon);

    card.append(main, quickApply);
    return card;
  }

  function renderGrid() {
    const dom = state.dom;
    if (!dom) return;
    dom.grid.setAttribute('aria-busy', 'false');
    const fragment = document.createDocumentFragment();
    state.visible.forEach((preset) => fragment.appendChild(buildPresetCard(preset)));
    dom.grid.replaceChildren(fragment);
    drawFirstFramesIn(dom.grid);
  }

  function renderDetail() {
    const dom = state.dom;
    if (!dom) return;

    if (state.loading) {
      renderDetailSkeleton();
      return;
    }
    if (state.loadError) {
      renderDetailPlaceholder();
      return;
    }

    const preset = state.selectedId ? state.byId.get(state.selectedId) : null;
    if (!preset) {
      renderDetailPlaceholder();
      return;
    }

    const dictionary = translate();
    const card = document.createElement('div');
    card.className = 'preset-detail-card';

    const scene = document.createElement('div');
    scene.className = 'preset-detail-scene';

    const canvas = document.createElement('canvas');
    canvas.id = 'preset-detail-canvas';
    canvas.className = 'preset-preview-canvas preset-detail-canvas';
    canvas.width = 50;
    canvas.height = 80;
    canvas.dataset.presetId = preset.id;
    canvas.dataset.frameIndex = '-1';
    canvas.setAttribute('aria-hidden', 'true');

    scene.append(canvas);

    const tags = document.createElement('div');
    tags.className = 'preset-detail-tags';
    preset.tags.forEach((tag) => {
      const badge = document.createElement('span');
      badge.className = 'preset-tag';
      badge.textContent = categoryLabel(tag);
      tags.appendChild(badge);
    });

    const title = document.createElement('h3');
    title.className = 'preset-detail-title';
    title.textContent = localized(preset.title);

    const meta = document.createElement('p');
    meta.className = 'preset-detail-meta';

    const author = document.createElement('span');
    author.className = 'preset-detail-author';
    author.textContent = formatTemplate(dictionary.preset_by, preset.author);

    const metaSep = document.createElement('span');
    metaSep.className = 'preset-detail-meta-sep';
    metaSep.setAttribute('aria-hidden', 'true');
    metaSep.textContent = '·';

    const framesMeta = document.createElement('span');
    framesMeta.className = 'preset-detail-frames';
    framesMeta.textContent = formatTemplate(dictionary.preset_card_meta, preset.frames.length);

    meta.append(author, metaSep, framesMeta);

    const action = document.createElement('div');
    action.className = 'preset-detail-action';

    const targetContext = getTargetContext();
    const targetField = document.createElement('div');
    targetField.className = 'preset-target-field';

    const targetLabel = document.createElement('label');
    targetLabel.className = 'preset-target-label';
    targetLabel.htmlFor = 'preset-target-picker-btn';
    targetLabel.textContent = formatTemplate(
      dictionary.preset_target_label,
      formatConfig(targetContext ? targetContext.config : '')
    );

    const targetPicker = document.createElement('button');
    targetPicker.type = 'button';
    targetPicker.id = 'preset-target-picker-btn';
    targetPicker.className = 'preset-target-picker';
    targetPicker.setAttribute('aria-haspopup', 'dialog');
    targetPicker.setAttribute('aria-controls', 'preset-cell-picker-modal');

    const pickerValue = document.createElement('span');
    pickerValue.className = 'preset-target-picker-value';

    const pickerIcon = document.createElement('i');
    pickerIcon.className = 'bi bi-grid-3x3-gap';
    pickerIcon.setAttribute('aria-hidden', 'true');

    const pickerText = document.createElement('span');
    pickerText.className = 'preset-target-value';
    pickerText.textContent = formatTemplate(dictionary.preset_target_option, targetCellNumber());

    pickerValue.append(pickerIcon, pickerText);

    const pickerChevron = document.createElement('i');
    pickerChevron.className = 'bi bi-chevron-down preset-target-picker-chevron';
    pickerChevron.setAttribute('aria-hidden', 'true');

    targetPicker.append(pickerValue, pickerChevron);
    targetField.append(targetLabel, targetPicker);

    const applyButton = document.createElement('button');
    applyButton.type = 'button';
    applyButton.id = 'preset-apply-btn';
    applyButton.className = 'preset-apply-btn';
    applyButton.textContent = formatTemplate(dictionary.preset_apply, targetCellNumber());

    action.append(targetField, applyButton);
    card.append(scene, tags, title, meta, action);

    dom.detail.setAttribute('aria-label', dictionary.preset_detail_label);
    dom.detail.removeAttribute('aria-busy');
    dom.detail.replaceChildren(card);
    drawFirstFramesIn(dom.detail);
    updateTargetContext();
  }

  function updateSelectedCardUi() {
    const dom = state.dom;
    if (!dom) return;
    dom.grid.querySelectorAll('.preset-card').forEach((card) => {
      const isSelected = card.dataset.presetId === state.selectedId;
      card.classList.toggle('selected', isSelected);
      const main = card.querySelector('.preset-card-main');
      if (main) main.setAttribute('aria-pressed', String(isSelected));
    });
  }

  // Обновляет выбранную ячейку назначения, кнопку применения и доступные имена быстрых кнопок
  function updateTargetContext() {
    const dom = state.dom;
    if (!dom) return;
    const dictionary = translate();
    const activeContext = getContext();
    if (!activeContext) return;

    const targetIndex = selectedTargetIndex(activeContext);
    state.targetCellIndex = targetIndex;
    const context = getContext(targetIndex) || activeContext;
    const cellNumber = Number.isInteger(context.cellIndex)
      ? context.cellIndex + 1
      : targetIndex + 1;

    dom.grid.querySelectorAll('.preset-card').forEach((card) => {
      const preset = state.byId.get(card.dataset.presetId);
      if (!preset) return;
      const quickApply = card.querySelector('.preset-card-quick-apply');
      if (quickApply) {
        quickApply.setAttribute('aria-label', quickApplyLabel(preset, cellNumber, dictionary));
      }
    });

    const preset = state.selectedId ? state.byId.get(state.selectedId) : null;
    if (!preset) return;

    const label = dom.detail.querySelector('.preset-target-label');
    if (label) {
      label.textContent = formatTemplate(
        dictionary.preset_target_label,
        formatConfig(activeContext.config)
      );
    }

    const targetValue = dom.detail.querySelector('.preset-target-value');
    if (targetValue) {
      targetValue.textContent = formatTemplate(dictionary.preset_target_option, cellNumber);
    }

    const applyButton = dom.detail.querySelector('#preset-apply-btn');
    if (applyButton) {
      applyButton.textContent = formatTemplate(dictionary.preset_apply, cellNumber);
    }
  }

  /*============ ПОИСК, ФИЛЬТРЫ, ВЫБОР ============*/
  function presetHaystack(preset) {
    const parts = [];
    Object.values(preset.title).forEach((value) => parts.push(value));
    parts.push(preset.author);
    preset.tags.forEach((tag) => {
      parts.push(tag);
      parts.push(categoryLabel(tag));
    });
    return parts.join(' ').toLowerCase();
  }

  function applyFilters() {
    if (!state.dom || state.loading || state.loadError) return;

    const tokens = state.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const collator = new Intl.Collator(userLang, { sensitivity: 'base', numeric: true });
    const filtered = state.presets
      .filter((preset) => {
        if (state.activeCategory !== 'all' && !preset.tags.includes(state.activeCategory)) {
          return false;
        }
        if (tokens.length === 0) return true;
        const haystack = presetHaystack(preset);
        return tokens.every((token) => haystack.includes(token));
      })
      .sort(
        (a, b) =>
          collator.compare(localized(a.title), localized(b.title)) ||
          a.id.localeCompare(b.id)
      );

    state.visible = filtered;
    const visibleIds = new Set(filtered.map((preset) => preset.id));
    if (!state.selectedId || !visibleIds.has(state.selectedId)) {
      state.selectedId = filtered.length > 0 ? filtered[0].id : null;
    }

    renderGrid();
    renderDetail();
    updateResultCount();
    renderLoadedState();
    updateTargetContext();
  }

  // Выбор без пересоздания сетки — фокус остаётся на карточке
  function selectPreset(id) {
    if (!state.byId.has(id) || id === state.selectedId) return;
    state.selectedId = id;
    updateSelectedCardUi();
    renderDetail();
  }

  function updateSearchClear() {
    if (!state.dom) return;
    state.dom.searchClear.hidden = state.query.length === 0;
  }

  function onSearchInput() {
    state.query = state.dom.search.value;
    updateSearchClear();
    applyFilters();
  }

  function onSearchKeydown(event) {
    if (event.key !== 'Escape') return;
    // Escape внутри поиска не должен доходить до глобального обработчика,
    // который выходит из режима редактирования кадра.
    event.stopPropagation();
    if (state.query.length === 0) return;
    event.preventDefault();
    clearSearch();
    applyFilters();
  }

  function clearSearch({ focus = true } = {}) {
    state.query = '';
    if (!state.dom) return;
    state.dom.search.value = '';
    updateSearchClear();
    if (focus) state.dom.search.focus({ preventScroll: true });
  }

  function onClearSearch() {
    if (state.query.length === 0) return;
    clearSearch();
    applyFilters();
  }

  function resetFilters() {
    state.query = '';
    state.activeCategory = 'all';
    if (!state.dom) return;
    state.dom.search.value = '';
    updateSearchClear();
    updateFilterButtons();
    applyFilters();
    state.dom.search.focus({ preventScroll: true });
  }

  function onFiltersClick(event) {
    const chip = event.target.closest('[data-category]');
    if (!chip || !state.dom.filters.contains(chip)) return;
    const category = chip.dataset.category;
    if (category === state.activeCategory) return;
    state.activeCategory = category;
    updateFilterButtons();
    applyFilters();
  }

  function onGridClick(event) {
    const quickApply = event.target.closest('.preset-card-quick-apply');
    if (quickApply) {
      const card = quickApply.closest('.preset-card');
      const preset = card ? state.byId.get(card.dataset.presetId) : null;
      if (preset) applyPreset(preset, quickApply);
      return;
    }

    const main = event.target.closest('.preset-card-main');
    if (main) {
      const card = main.closest('.preset-card');
      if (card) selectPreset(card.dataset.presetId);
    }
  }

  function onDetailClick(event) {
    const pickerButton = event.target.closest('#preset-target-picker-btn');
    if (pickerButton) {
      openCellPicker();
      return;
    }

    const button = event.target.closest('#preset-apply-btn');
    if (!button) return;
    const preset = state.selectedId ? state.byId.get(state.selectedId) : null;
    if (preset) applyPreset(preset, button);
  }

  /*============ ВЫБОР ЯЧЕЙКИ НАЗНАЧЕНИЯ (МОДАЛКА С LCD-ПАНЕЛЬЮ) ============*/
  function pickerModalElements() {
    return {
      modal: document.getElementById('preset-cell-picker-modal'),
      config: document.getElementById('preset-cell-modal-config'),
      panel: document.getElementById('preset-cell-panel'),
    };
  }

  function openCellPicker() {
    const { modal, config, panel } = pickerModalElements();
    if (!modal || !config || !panel) return;

    const activeContext = getContext();
    if (!activeContext) return;

    const dictionary = translate();
    const targetIndex = selectedTargetIndex(activeContext);
    const [cols, rows] = String(activeContext.config || '')
      .split('x')
      .map(Number);
    if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols <= 0 || rows <= 0) return;

    config.textContent = formatTemplate(
      dictionary.preset_cell_modal_config,
      formatConfig(activeContext.config)
    );
    panel.dataset.cols = String(cols);
    panel.dataset.rows = String(rows);
    panel.setAttribute(
      'aria-label',
      formatTemplate(dictionary.preset_cell_modal_panel_label, formatConfig(activeContext.config))
    );

    const fragment = document.createDocumentFragment();
    let initialFocus = null;

    for (let row = 0; row < rows; row++) {
      const rowEl = document.createElement('div');
      rowEl.className = 'preset-cell-picker-row';
      rowEl.setAttribute('role', 'presentation');

      for (let col = 0; col < cols; col++) {
        const index = row * cols + col;
        if (index >= activeContext.cellCount) break;

        const cellContext = getContext(index) || activeContext;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'preset-cell-pick';
        button.dataset.index = String(index);

        const isTarget = index === targetIndex;
        if (cellContext.hasFrames) button.classList.add('has-animation');
        if (isTarget) button.classList.add('selected');
        button.setAttribute('aria-pressed', String(isTarget));
        button.tabIndex = isTarget ? 0 : -1;

        const label = formatTemplate(
          cellContext.hasFrames
            ? dictionary.preset_cell_option_busy
            : dictionary.preset_cell_option_free,
          index + 1
        );
        button.setAttribute('aria-label', label);
        button.title = label;

        const canvas = document.createElement('canvas');
        canvas.width = 50;
        canvas.height = 80;
        canvas.setAttribute('aria-hidden', 'true');
        if (cellContext.hasFrames && typeof getCellAnimationFrames === 'function') {
          const frames = getCellAnimationFrames(index);
          if (Array.isArray(frames) && frames[0]) {
            drawPresetFrame(canvas, frames[0], 0);
          }
        }
        button.appendChild(canvas);
        rowEl.appendChild(button);
        if (isTarget) initialFocus = button;
      }
      fragment.appendChild(rowEl);
    }

    panel.replaceChildren(fragment);
    if (!initialFocus) initialFocus = panel.querySelector('.preset-cell-pick');

    modal.addEventListener(
      'shown.bs.modal',
      () => {
        initialFocus?.focus({ preventScroll: true });
      },
      { once: true }
    );
    bootstrap.Modal.getOrCreateInstance(modal).show();
  }

  function hideCellPicker() {
    const modal = document.getElementById('preset-cell-picker-modal');
    if (!modal) return;
    bootstrap.Modal.getOrCreateInstance(modal).hide();
  }

  function chooseTargetCell(index) {
    const context = getContext(index);
    if (!context) return;
    state.targetCellIndex = context.cellIndex;
    updateTargetContext();
    hideCellPicker();
  }

  function onPickerPanelClick(event) {
    const button = event.target.closest('.preset-cell-pick');
    if (!button || !event.currentTarget.contains(button)) return;
    const index = Number(button.dataset.index);
    if (Number.isInteger(index)) chooseTargetCell(index);
  }

  function onPickerPanelKeydown(event) {
    const button = event.target.closest('.preset-cell-pick');
    if (!button || !event.currentTarget.contains(button)) return;
    const handledKeys = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'];
    if (!handledKeys.includes(event.key)) return;

    const panel = event.currentTarget;
    const buttons = Array.from(panel.querySelectorAll('.preset-cell-pick'));
    const cols = Number(panel.dataset.cols) || 16;
    const index = buttons.indexOf(button);
    if (index < 0) return;

    let next = index;
    if (event.key === 'ArrowRight') next = Math.min(buttons.length - 1, index + 1);
    else if (event.key === 'ArrowLeft') next = Math.max(0, index - 1);
    else if (event.key === 'ArrowDown' && index + cols < buttons.length) next = index + cols;
    else if (event.key === 'ArrowUp' && index - cols >= 0) next = index - cols;
    else if (event.key === 'Home') next = index - (index % cols);
    else if (event.key === 'End') next = Math.min(buttons.length - 1, index - (index % cols) + cols - 1);

    event.preventDefault();
    if (next === index) return;
    buttons.forEach((item, buttonIndex) => {
      item.tabIndex = buttonIndex === next ? 0 : -1;
    });
    buttons[next].focus({ preventScroll: true });
  }

  function onStateClick(event) {
    const button = event.target.closest('[data-action]');
    if (!button || !state.dom.state.contains(button)) return;
    if (button.dataset.action === 'retry') {
      loadCatalog();
      // Кнопка Retry исчезает вместе с состоянием ошибки — переводим фокус
      // на стабильное поле поиска, чтобы он не проваливался в body.
      state.dom.search.focus({ preventScroll: true });
    } else if (button.dataset.action === 'reset-filters') {
      resetFilters();
    }
  }

  /*============ ПРИМЕНЕНИЕ ПРЕСЕТА ============*/
  async function applyPreset(preset, trigger) {
    if (!preset) return;
    const activeContext = getContext();
    if (!activeContext) return;
    const targetIndex = selectedTargetIndex(activeContext);
    const context = getContext(targetIndex) || activeContext;
    const cellNumber = Number.isInteger(context.cellIndex) ? context.cellIndex + 1 : targetIndex + 1;

    if (context.hasFrames) {
      const dictionary = translate();
      const confirmed = await showAlert({
        icon: 'warning',
        title: dictionary.preset_replace_title,
        text: formatTemplate(
          dictionary.preset_replace_text,
          cellNumber,
          context.frameCount,
          localized(preset.title)
        ),
        confirmText: dictionary.preset_replace_confirm,
        cancelText: dictionary.cancel,
      });
      if (!confirmed) {
        if (trigger && trigger.isConnected) trigger.focus({ preventScroll: true });
        return;
      }
    }

    if (typeof applyAnimationPreset !== 'function') {
      showErrorAlert('preset_apply_error');
      return;
    }

    const applied = applyAnimationPreset(preset, targetIndex);
    if (!applied) {
      showErrorAlert('preset_apply_error');
      return;
    }

    const dictionary = translate();
    showToast(
      dictionary.success,
      formatTemplate(dictionary.preset_applied_toast, localized(preset.title), cellNumber),
      'success'
    );
    updateTargetContext();

    const customCharacterTab = document.getElementById('customCharacterLink');
    if (customCharacterTab) activateTab(customCharacterTab, { focus: true });
  }

  /*============ ПРЕДПРОСМОТР НА CANVAS ============*/
  function drawPresetFrame(canvas, frame, frameIndex) {
    const context = canvas.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingEnabled = false;
    for (let row = 0; row < frame.length; row++) {
      const frameRow = frame[row];
      for (let col = 0; col < frameRow.length; col++) {
        context.fillStyle = frameRow[col] ? PRESET_LCD_ON : PRESET_LCD_OFF;
        context.fillRect(col * 10, row * 10, 10, 10);
      }
    }
    canvas.dataset.frameIndex = String(frameIndex);
  }

  function drawFirstFramesIn(container) {
    if (!container) return;
    container.querySelectorAll('.preset-preview-canvas').forEach((canvas) => {
      const preset = state.byId.get(canvas.dataset.presetId);
      if (!preset || preset.frames.length === 0) return;
      drawPresetFrame(canvas, preset.frames[0], 0);
    });
  }

  function showFirstFrameOnly() {
    if (!state.dom) return;
    drawFirstFramesIn(state.dom.root);
  }

  function shouldAnimate() {
    return (
      state.initialized &&
      state.tabActive &&
      !document.hidden &&
      !state.reduceMotion &&
      state.presets.length > 0
    );
  }

  function previewTick(timestamp) {
    state.rafId = null;
    if (!shouldAnimate()) return;
    const dom = state.dom;
    if (!dom) return;

    // Один базовый FPS для всех пресетов — как у текущего рабочего пространства
    const frameDuration = 1000 / previewFps();

    dom.root.querySelectorAll('.preset-preview-canvas').forEach((canvas) => {
      if (!canvas.isConnected) return;
      const preset = state.byId.get(canvas.dataset.presetId);
      if (!preset || preset.frames.length === 0) return;
      const frameIndex = Math.floor(timestamp / frameDuration) % preset.frames.length;
      if (canvas.dataset.frameIndex === String(frameIndex)) return;
      drawPresetFrame(canvas, preset.frames[frameIndex], frameIndex);
    });

    state.rafId = requestAnimationFrame(previewTick);
  }

  function startPreviewLoop() {
    if (state.rafId !== null || !shouldAnimate()) return;
    state.rafId = requestAnimationFrame(previewTick);
  }

  function stopPreviewLoop() {
    if (state.rafId === null) return;
    cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }

  function onVisibilityChange() {
    if (document.hidden) {
      stopPreviewLoop();
    } else {
      startPreviewLoop();
    }
  }

  function onReducedMotionChange(event) {
    state.reduceMotion = event.matches;
    if (state.reduceMotion) {
      stopPreviewLoop();
      showFirstFrameOnly();
    } else {
      startPreviewLoop();
    }
  }

  /*============ ПУБЛИЧНЫЕ ФУНКЦИИ ДЛЯ MAIN.JS ============*/
  // Идемпотентная инициализация: кэш DOM, слушатели, первая загрузка каталога
  function initPresetsSection() {
    if (state.initialized) return;
    const root = document.getElementById('tab-presets');
    if (!root) return;

    const dom = {
      root,
      search: document.getElementById('presets-search'),
      searchClear: document.getElementById('presets-search-clear'),
      filters: document.getElementById('presets-filters'),
      resultCount: document.getElementById('presets-result-count'),
      grid: document.getElementById('presets-grid'),
      state: document.getElementById('presets-state'),
      detail: document.getElementById('preset-detail'),
    };
    if (
      !dom.search ||
      !dom.searchClear ||
      !dom.filters ||
      !dom.resultCount ||
      !dom.grid ||
      !dom.state ||
      !dom.detail
    ) {
      return;
    }

    state.dom = dom;
    state.initialized = true;
    state.reduceMotion = Boolean(reducedMotionQuery && reducedMotionQuery.matches);
    state.tabActive = !root.hidden;

    dom.search.addEventListener('input', onSearchInput);
    dom.search.addEventListener('keydown', onSearchKeydown);
    dom.searchClear.addEventListener('click', onClearSearch);
    dom.filters.addEventListener('click', onFiltersClick);
    dom.grid.addEventListener('click', onGridClick);
    dom.state.addEventListener('click', onStateClick);
    dom.detail.addEventListener('click', onDetailClick);
    const pickerPanel = document.getElementById('preset-cell-panel');
    if (pickerPanel) {
      pickerPanel.addEventListener('click', onPickerPanelClick);
      pickerPanel.addEventListener('keydown', onPickerPanelKeydown);
    }
    const pickerModal = document.getElementById('preset-cell-picker-modal');
    if (pickerModal) {
      // После закрытия модалки (выбор, Esc, крестик) возвращаем фокус на кнопку выбора ячейки
      pickerModal.addEventListener('hidden.bs.modal', () => {
        const trigger = document.getElementById('preset-target-picker-btn');
        if (trigger && state.tabActive) trigger.focus({ preventScroll: true });
      });
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === 'function') {
      reducedMotionQuery.addEventListener('change', onReducedMotionChange);
    }

    updateSearchClear();
    loadCatalog();
  }

  // Перерисовывает локализованные тексты, фильтры, карточки и деталь
  function refreshPresetLibrary() {
    if (!state.initialized) return;

    if (state.loading) {
      renderFilters();
      updateResultCount();
      return;
    }

    if (state.loadError) {
      renderFilters();
      renderErrorState();
      return;
    }

    renderFilters();
    applyFilters();
  }

  // Вкладка активна/неактивна: запуск/остановка rAF, обновление цели
  function setPresetsTabActive(active) {
    if (!state.initialized) return;
    const isActive = Boolean(active);
    state.tabActive = isActive;

    if (isActive) {
      // При входе на вкладку цель по умолчанию — текущая выбранная ячейка LCD;
      // дальше пользователь может выбрать другую ячейку в детальной панели.
      const activeContext = getContext();
      state.targetCellIndex =
        activeContext && Number.isInteger(activeContext.cellIndex) ? activeContext.cellIndex : null;
      if (state.reduceMotion) showFirstFrameOnly();
      updateTargetContext();
      startPreviewLoop();
    } else {
      stopPreviewLoop();
    }
  }

  window.initPresetsSection = initPresetsSection;
  window.refreshPresetLibrary = refreshPresetLibrary;
  window.setPresetsTabActive = setPresetsTabActive;
})();
