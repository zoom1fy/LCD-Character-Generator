const PROJECT_VERSION = '0.22.0';

/*============ ТЕМА ОФОРМЛЕНИЯ ============*/
const THEME_STORAGE_KEY = 'theme';
const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
const themeMedia = window.matchMedia('(prefers-color-scheme: dark)');

const LANGUAGE_STORAGE_KEY = 'language';

// null — пользователь не выбирал язык вручную
function storedLanguage() {
  try {
    const value = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return value === 'en' || value === 'ru' ? value : null;
  } catch {
    return null;
  }
}

// Определение языка: сохранённый выбор важнее языка браузера
let userLang =
  storedLanguage() ??
  ((navigator.language || navigator.userLanguage || 'en').startsWith('ru') ? 'ru' : 'en');

function systemTheme() {
  return themeMedia.matches ? 'dark' : 'light';
}

// null — пользователь не переопределял тему, следуем системной
function storedTheme() {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

function getTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

// data-theme управляет CSS-переменными, meta — нативными контролами и color-scheme
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.setAttribute('data-bs-theme', theme);
  if (colorSchemeMeta) colorSchemeMeta.content = storedTheme() ?? 'light dark';
}

function setThemeOverride(theme) {
  try {
    if (theme) localStorage.setItem(THEME_STORAGE_KEY, theme);
    else localStorage.removeItem(THEME_STORAGE_KEY);
  } catch {
    /* localStorage может быть недоступен */
  }
  applyTheme(theme ?? systemTheme());
}

// Два состояния: «системная» (значения нет) и явное переопределение.
// Снятие переопределения возвращает сайт к системной теме, а не фиксирует её.
function toggleTheme() {
  const target = getTheme() === 'dark' ? 'light' : 'dark';
  setThemeOverride(target === systemTheme() ? null : target);
}

function updateThemeToggleLabel() {
  const button = document.getElementById('theme-toggle');
  if (!button) return;
  const key = getTheme() === 'dark' ? 'switch_to_light' : 'switch_to_dark';
  button.setAttribute('aria-label', translations[userLang][key]);
}

// Применяем сохранённую или системную тему при загрузке
applyTheme(storedTheme() ?? systemTheme());

// Функция для применения переводов
function applyTranslations() {
  document.querySelectorAll('[data-i18n]').forEach((element) => {
    const key = element.getAttribute('data-i18n');
    if (key === 'editing_frame') {
      element.textContent = translations[userLang].editing_frame.replace(
        '{0}',
        editingFrameIndex === null ? '' : editingFrameIndex + 1
      );
    } else if (key === 'about_version_web' || key === 'about_version_desktop') {
      element.textContent = translations[userLang][key].replace('{0}', PROJECT_VERSION);
    } else {
      element.textContent = translations[userLang][key];
    }
  });

  // Доступные имена, которые не являются текстом элемента
  document.querySelectorAll('[data-i18n-aria-label]').forEach((element) => {
    const key = element.getAttribute('data-i18n-aria-label');
    element.setAttribute('aria-label', translations[userLang][key]);
  });
  document.querySelectorAll('[data-i18n-title]').forEach((element) => {
    const key = element.getAttribute('data-i18n-title');
    element.setAttribute('title', translations[userLang][key]);
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((element) => {
    const key = element.getAttribute('data-i18n-placeholder');
    element.setAttribute('placeholder', translations[userLang][key]);
  });
  document.querySelectorAll('[data-i18n-tooltip]').forEach((element) => {
    const key = element.getAttribute('data-i18n-tooltip');
    element.setAttribute('data-tooltip', translations[userLang][key]);
  });

  // Динамические подписи пикселей и ячеек LCD
  document.querySelectorAll('.pixel').forEach((pixel) => {
    pixel.setAttribute(
      'aria-label',
      translations[userLang].pixel_label
        .replace('{0}', Number(pixel.dataset.row) + 1)
        .replace('{1}', Number(pixel.dataset.col) + 1)
    );
  });
  document.querySelectorAll('.lcd-cell').forEach((cell) => {
    cell.setAttribute(
      'aria-label',
      translations[userLang].lcd_cell_label.replace('{0}', Number(cell.dataset.index) + 1)
    );
  });

  document.title = translations[userLang].title;
  document.documentElement.lang = userLang;
  updateThemeToggleLabel();
  if (animationInterval) {
    document.getElementById('play-animation').textContent = translations[userLang].stop_animation;
  }
  updateLanguageDropdown();
  if (typeof refreshCharacterTable === 'function') refreshCharacterTable();
  if (typeof refreshPresetLibrary === 'function') refreshPresetLibrary();
}

// Обновление подписи текущего языка в дропдауне
function updateLanguageDropdown() {
  const currentLangSpan = document.getElementById('current-language');
  currentLangSpan.textContent = translations[userLang][`lang_${userLang}`];
}

// Обработчики выбора языка
document.querySelectorAll('.dropdown-item[data-lang]').forEach((item) => {
  item.addEventListener('click', (e) => {
    e.preventDefault();
    userLang = item.getAttribute('data-lang');
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, userLang);
    } catch {
      /* localStorage может быть недоступен */
    }
    applyTranslations();

    // Перегенерируем вывод
    generateOutput();
    // Перерисовываем динамические подписи (список кадров) на новом языке
    renderSavedFrames();
    calculateMemoryUsage();

    // Закрываем дропдаун после выбора
    const toggle = item.closest('.dropdown').querySelector('.dropdown-toggle');
    bootstrap.Dropdown.getInstance(toggle)?.hide();
  });
});

/*============ ИНИЦИАЛИЗАЦИЯ И ПЕРЕМЕННЫЕ ============*/
let customchar = Array.from({ length: 8 }, () => Array(5).fill(0));
let fps = 2;
let lcdCells = document.querySelectorAll('.lcd-cell');
let currentCell = null;
let currentCellIndex = 0;
let cellAnimations = Array.from({ length: 32 }, () => []);
let displayAnimations = {}; // Объект для хранения анимаций по конфигурациям
let currentConfig; // Текущая конфигурация дисплея (например, "16x2")

// Жёсткий лимит кадров и мягкий порог длинной анимации
const MAX_FRAMES = 128;
const FRAME_WARNING_THRESHOLD = 64;
const BYTES_PER_FRAME = 8;

function generatePixelGrid(rows = 8, cols = 5) {
  const gridContainer = document.getElementById('pixel-grid');
  gridContainer.replaceChildren(); // Очищаем контейнер

  for (let row = 0; row < rows; row++) {
    // Ряд пикселей (зазоры задаёт CSS gap)
    const rowEl = document.createElement('div');
    rowEl.className = 'pixel-row';

    for (let col = 0; col < cols; col++) {
      // Кнопка вместо canvas: пиксель доступен с клавиатуры «из коробки»
      const pixel = document.createElement('button');
      pixel.type = 'button';
      pixel.id = `pixel-${row}-${col}`;
      pixel.className = 'pixel off';
      pixel.dataset.row = row;
      pixel.dataset.col = col;
      pixel.setAttribute('aria-pressed', 'false');
      pixel.setAttribute(
        'aria-label',
        translations[userLang].pixel_label.replace('{0}', row + 1).replace('{1}', col + 1)
      );

      // Бит для режима проекции: декоративный, состояние озвучивается через aria-pressed
      const bit = document.createElement('span');
      bit.className = 'pixel-bit';
      bit.setAttribute('aria-hidden', 'true');
      pixel.appendChild(bit);

      rowEl.appendChild(pixel);
    }

    gridContainer.appendChild(rowEl);
  }
}

/*============ ОБЪЁМ ДАННЫХ КАДРОВ ============*/
function formatApproxBytes(bytes) {
  return translations[userLang].approx_bytes.replace('{0}', bytes);
}

// Показывает объём кадров активной анимации: оценка только по массивам кадров
// (8 байт на кадр), без остальной программы и служебных расходов.
function calculateMemoryUsage() {
  const statusEl = document.getElementById('memory-status');
  if (!statusEl) return;
  const frameCount = savedFrames.length;
  statusEl.textContent =
    frameCount === 0
      ? translations[userLang].frames_memory_zero
      : translations[userLang].frames_memory
          .replace('{0}', frameCount)
          .replace('{1}', formatApproxBytes(frameCount * BYTES_PER_FRAME));
}

/*============ ОБРАБОТЧИКИ СОБЫТИЙ И ИЗМЕНЕНИЯ FPS ============*/
document.getElementById('fps').addEventListener('input', (event) => {
  fps = Number(event.target.value);
  document.getElementById('fpsValue').textContent = fps;
  scheduleWorkspaceSave();
  if (animationInterval) {
    stopAnimation();
    playAnimation();
  }
});

/*============ ОЧИСТКА И ОБНОВЛЕНИЕ ПИКСЕЛЕЙ ============*/
function clear() {
  customchar.forEach((row) => row.fill(0));
  updateAllPixels();
  onEditorContentChanged();
  calculateMemoryUsage();
}

function setPixelState(pixel, isOn) {
  pixel.classList.toggle('on', isOn);
  pixel.classList.toggle('off', !isOn);
  pixel.setAttribute('aria-pressed', String(isOn));
  // Бит виден только в режиме проекции, но держим его актуальным всегда
  const bit = pixel.querySelector('.pixel-bit');
  if (bit) bit.textContent = isOn ? '1' : '0';
}

function togglePixel(pixel) {
  const row = Number(pixel.dataset.row);
  const column = Number(pixel.dataset.col);
  const isOn = pixel.classList.contains('on');
  setPixelState(pixel, !isOn);
  customchar[row][column] = isOn ? 0 : 1;
}

function updateAllPixels() {
  customchar.forEach((row, i) => {
    row.forEach((val, j) => {
      const pixel = document.getElementById(`pixel-${i}-${j}`);
      setPixelState(pixel, val === 1);
    });
  });
  updateProjectionHeader();
}

/*============ ПРОЕКЦИЯ МАССИВА КАДРА НА СЕТКУ ============*/
let projectionEnabled = false;
// Хранить массивы кадров в PROGMEM (опция генерации скетча)
let progmemEnabled = false;

// Кадр, который сейчас показан в редакторе: его номер и есть имя массива в скетче
function displayedFrameIndex() {
  const index = editingFrameIndex !== null ? editingFrameIndex : currentFrameIndex;
  if (index < 0) return 0;
  return savedFrames.length > 0 ? Math.min(index, savedFrames.length - 1) : 0;
}

// Заголовок массива в режиме проекции — тот же текст, что и в сгенерированном коде
function updateProjectionHeader() {
  const header = document.getElementById('array-header');
  if (!header) return;
  header.textContent = frameArrayHeader(`frame${displayedFrameIndex()}`, progmemEnabled);
}

// Синхронизирует разметку и переключатель с состоянием режима
function syncProjectionUi() {
  const editor = document.getElementById('pixel-editor');
  if (!editor) return;
  editor.classList.toggle('projection', projectionEnabled);
  const toggle = document.getElementById('projection-toggle');
  if (toggle) toggle.setAttribute('aria-checked', String(projectionEnabled));
  const copyButton = document.getElementById('copy-frame-array-btn');
  if (copyButton) copyButton.hidden = !projectionEnabled;
  updateProjectionHeader();
}

function toggleProjection() {
  projectionEnabled = !projectionEnabled;
  syncProjectionUi();
  scheduleWorkspaceSave();
}

// Копирует массив текущего кадра в том же виде, в каком он показан в проекции
function copyFrameArray() {
  const arrayText = formatFrameArray(`frame${displayedFrameIndex()}`, customchar, progmemEnabled);
  copyTextToClipboard(arrayText);
}

// Синхронизирует чекбокс PROGMEM с состоянием и перегенерирует скетч
function syncProgmemUi() {
  const toggle = document.getElementById('progmem-toggle');
  if (toggle) toggle.checked = progmemEnabled;
  updateProjectionHeader();
}

function setProgmemEnabled(enabled) {
  progmemEnabled = Boolean(enabled);
  syncProgmemUi();
  generateOutput();
  scheduleWorkspaceSave();
}

/*============ ТРАНСФОРМАЦИИ И ИНВЕРСИЯ ============*/
// Трансформации идут через onEditorContentChanged
function invert() {
  customchar = customchar.map((row) => row.map((val) => 1 - val));
  updateAllPixels();
  onEditorContentChanged();
}

function reflectHorizontal() {
  customchar = customchar.map((row) => row.reverse());
  updateAllPixels();
  onEditorContentChanged();
}

function reflectVertical() {
  customchar = customchar.reverse();
  updateAllPixels();
  onEditorContentChanged();
}

/*============ СОХРАНЕНИЕ И РЕНДЕРИНГ КАДРОВ ============*/
let savedFrames = [];
let currentFrameIndex = -1;
// Индекс кадра, который сейчас редактируется в пиксель-редакторе (null — режим выключен)
let editingFrameIndex = null;
// Индекс кадра, который сейчас перетаскивают, и маркер места вставки
let dragFrameIndex = null;
let dropIndicator = null;

const framesContainerEl = document.querySelector('#savedFrames .frames-container');

const clone = (value) => structuredClone(value);

// Синхронизирует кадры текущей ячейки с общим хранилищем анимаций
function syncCurrentCellFrames() {
  cellAnimations[currentCellIndex] = clone(savedFrames);
  scheduleWorkspaceSave();
}

function saveFrame() {
  if (savedFrames.length >= MAX_FRAMES) {
    showErrorAlert('error_max_frames');
    return;
  }
  savedFrames.push(clone(customchar));
  // Новый кадр — это то, что сейчас в редакторе: имя массива в проекции тоже меняется
  currentFrameIndex = savedFrames.length - 1;
  syncCurrentCellFrames();
  renderSavedFrames();
  calculateMemoryUsage();
  updateProjectionHeader();
  startCellAnimation(currentCellIndex);
  generateOutput();
}

/* Рисует кадр на канвасе миниатюры в цветах текущей темы */
function drawFrameToCanvas(canvas, frame) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const onColor = getTheme() === 'dark' ? '#e0e0e0' : '#000';
  const offColor = getTheme() === 'dark' ? '#494949' : '#FFF';
  frame.forEach((row, i) => {
    row.forEach((val, j) => {
      ctx.fillStyle = val ? onColor : offColor;
      ctx.fillRect(j * 10, i * 10, 10, 10);
    });
  });
}

// Неблокирующее предупреждение о длинной анимации
function updateLongAnimationWarning() {
  const warningEl = document.getElementById('frames-warning');
  if (!warningEl) return;
  const isLong = savedFrames.length >= FRAME_WARNING_THRESHOLD;
  warningEl.hidden = !isLong;
  warningEl.textContent = isLong
    ? translations[userLang].long_animation_warning
        .replace('{0}', savedFrames.length)
        .replace('{1}', savedFrames.length * BYTES_PER_FRAME)
    : '';
}

function renderSavedFrames() {
  // Перерисовка не должна выбрасывать фокус из списка кадров
  const focusedFrame = document.activeElement?.closest?.('.frame-wrapper');
  const focusedIndex = focusedFrame ? Number(focusedFrame.dataset.index) : null;

  // Очищаем только контейнер кадров, не трогая заголовок
  removeDropIndicator();
  framesContainerEl.replaceChildren();
  updateLongAnimationWarning();

  if (savedFrames.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'frames-empty';
    empty.textContent = translations[userLang].no_frames;
    framesContainerEl.appendChild(empty);
    return;
  }

  savedFrames.forEach((frame, index) => {
    // Обёртка — перетаскиваемый элемент с ролью кнопки.
    // div, а не <button>: в Safari перетаскивание кнопок через draggable не работает.
    const wrapper = document.createElement('div');
    wrapper.className = 'frame-wrapper';
    wrapper.setAttribute('role', 'button');
    wrapper.tabIndex = 0;
    if (index === editingFrameIndex) {
      wrapper.classList.add('editing');
    }
    wrapper.dataset.index = index;
    wrapper.draggable = true;
    wrapper.setAttribute('aria-pressed', String(index === editingFrameIndex));
    wrapper.setAttribute(
      'aria-label',
      translations[userLang].frame_label.replace('{0}', index + 1)
    );
    wrapper.title = translations[userLang].frame_tooltip.replace('{0}', index + 1);

    // Номер кадра — наглядный порядок в анимации
    const number = document.createElement('span');
    number.className = 'frame-number';
    number.setAttribute('aria-hidden', 'true');
    number.textContent = index + 1;

    const canvas = document.createElement('canvas');
    canvas.width = 50;
    canvas.height = 80;
    canvas.className = 'saved-frame';
    drawFrameToCanvas(canvas, frame);

    wrapper.appendChild(number);
    wrapper.appendChild(canvas);

    // Клик по кадру — вход в режим редактирования (повторный клик — выход)
    wrapper.addEventListener('click', () => toggleEditFrame(index));
    wrapper.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      showContextMenu(event, index, wrapper);
    });
    // Клавиатура для role="button": Enter — keydown, Space — keyup (как у <button>)
    wrapper.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        toggleEditFrame(index);
      } else if (event.key === ' ') {
        event.preventDefault();
      } else if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
        event.preventDefault();
        const rect = wrapper.getBoundingClientRect();
        showContextMenu({ clientX: rect.left + rect.width, clientY: rect.bottom }, index, wrapper);
      }
    });
    wrapper.addEventListener('keyup', (event) => {
      if (event.key !== ' ') return;
      event.preventDefault();
      toggleEditFrame(index);
    });

    wrapper.addEventListener('dragstart', (event) => {
      dragFrameIndex = index;
      wrapper.classList.add('dragging');
      // dataTransfer обязателен для запуска DnD в Firefox
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(index));
    });
    wrapper.addEventListener('dragend', () => {
      wrapper.classList.remove('dragging');
      dragFrameIndex = null;
      removeDropIndicator();
    });

    framesContainerEl.appendChild(wrapper);
  });

  if (focusedIndex !== null) {
    const restored = framesContainerEl.querySelector(
      `.frame-wrapper[data-index="${focusedIndex}"]`
    );
    if (restored) restored.focus({ preventScroll: true });
  }
}

/*============ ПЕРЕТАСКИВАНИЕ КАДРОВ ============*/
// Маркер места вставки показывается, пока курсор над контейнером кадров
function showDropIndicator(referenceWrapper, before) {
  if (!dropIndicator) {
    dropIndicator = document.createElement('div');
    dropIndicator.className = 'drop-indicator';
  }
  // Не трогаем DOM без необходимости — индикатор уже в нужном месте
  if (dropIndicator.parentElement === framesContainerEl) {
    if (before && dropIndicator.nextElementSibling === referenceWrapper) return;
    if (!before && dropIndicator.previousElementSibling === referenceWrapper) return;
  }
  if (before) {
    framesContainerEl.insertBefore(dropIndicator, referenceWrapper);
  } else {
    framesContainerEl.insertBefore(dropIndicator, referenceWrapper.nextSibling);
  }
}

function removeDropIndicator() {
  if (dropIndicator && dropIndicator.parentElement) {
    dropIndicator.remove();
  }
}

// Автопрокрутка, когда кадр тащат у края контейнера
function autoScrollFramesContainer(event) {
  const rect = framesContainerEl.getBoundingClientRect();
  const threshold = 40;
  if (event.clientX < rect.left + threshold) {
    framesContainerEl.scrollLeft -= 24;
  } else if (event.clientX > rect.right - threshold) {
    framesContainerEl.scrollLeft += 24;
  }
}

// Позиция вставки по координате курсора (dragover и drop)
function computeDropPosition(event) {
  const wrappers = Array.from(framesContainerEl.querySelectorAll('.frame-wrapper'));
  for (const wrapper of wrappers) {
    const rect = wrapper.getBoundingClientRect();
    if (event.clientX < rect.right) {
      // Курсор над кадром: левая половина — вставка до, правая — после
      const before = event.clientX < rect.left + rect.width / 2;
      return {
        reference: wrapper,
        before,
        insertAt: before ? Number(wrapper.dataset.index) : Number(wrapper.dataset.index) + 1,
      };
    }
  }
  // Курсор правее всех кадров — вставка в конец
  const last = wrappers.length > 0 ? wrappers[wrappers.length - 1] : null;
  return { reference: last, before: false, insertAt: savedFrames.length };
}

function onFramesDragOver(event) {
  if (dragFrameIndex === null) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  autoScrollFramesContainer(event);

  const { reference, before } = computeDropPosition(event);
  if (reference) {
    showDropIndicator(reference, before);
  }
}

function onFramesDrop(event) {
  if (dragFrameIndex === null) return;
  event.preventDefault();

  const { insertAt } = computeDropPosition(event);
  moveFrame(dragFrameIndex, insertAt);
  dragFrameIndex = null;
  removeDropIndicator();
}

// Переносит кадр с позиции fromIndex на позицию вставки insertAt
function moveFrame(fromIndex, insertAt) {
  if (fromIndex < 0 || fromIndex >= savedFrames.length) return;
  if (insertAt < 0 || insertAt > savedFrames.length) return;
  // «До себя» и «после себя» — ничего не делаем
  if (fromIndex === insertAt || fromIndex === insertAt - 1) return;

  // Запоминаем редактируемый кадр по ссылке, чтобы найти его после переноса
  const editedFrame = editingFrameIndex !== null ? savedFrames[editingFrameIndex] : null;

  const moved = savedFrames.splice(fromIndex, 1)[0];
  const target = insertAt > fromIndex ? insertAt - 1 : insertAt;
  savedFrames.splice(target, 0, moved);

  if (editedFrame) {
    const newIndex = savedFrames.indexOf(editedFrame);
    if (newIndex !== -1) {
      editingFrameIndex = newIndex;
      updateEditingStatus();
    }
  }

  syncCurrentCellFrames();
  renderSavedFrames();
  calculateMemoryUsage();
}

/*============ РЕДАКТИРОВАНИЕ СОХРАНЁННЫХ КАДРОВ ============*/
function updateEditingStatus() {
  const statusEl = document.getElementById('editing-status');
  const labelEl = document.getElementById('editing-frame-label');
  if (editingFrameIndex === null) {
    statusEl.hidden = true;
  } else {
    labelEl.textContent = translations[userLang].editing_frame.replace(
      '{0}',
      editingFrameIndex + 1
    );
    statusEl.hidden = false;
  }
  // Номер показанного кадра меняет имя массива в режиме проекции
  updateProjectionHeader();
}

function startEditingFrame(index) {
  if (animationInterval) {
    stopAnimation();
  }
  editingFrameIndex = index;
  loadFrame(savedFrames[index]);
  updateEditingStatus();
  renderSavedFrames();
}

function stopEditingFrame() {
  if (editingFrameIndex === null) return;
  // Редактор остаётся на этом кадре, поэтому и имя массива в проекции сохраняется
  currentFrameIndex = editingFrameIndex;
  editingFrameIndex = null;
  updateEditingStatus();
  renderSavedFrames();
}

function toggleEditFrame(index) {
  if (editingFrameIndex === index) {
    stopEditingFrame();
  } else {
    startEditingFrame(index);
  }
}

// Применяет текущее содержимое пиксель-редактора к редактируемому кадру
function commitEditorToFrame() {
  if (editingFrameIndex === null || editingFrameIndex >= savedFrames.length) return;
  savedFrames[editingFrameIndex] = clone(customchar);
  syncCurrentCellFrames();
  renderSavedFrames();
}

// Единая точка после любых изменений пикселей: обновляет кадр и вывод кода
function onEditorContentChanged() {
  if (editingFrameIndex !== null) {
    commitEditorToFrame();
  }
  generateOutput();
  scheduleWorkspaceSave();
}

function deleteFrame(index) {
  savedFrames.splice(index, 1);
  // Корректируем режим редактирования под новое расположение кадров
  if (editingFrameIndex !== null) {
    if (editingFrameIndex === index) {
      stopEditingFrame();
    } else if (index < editingFrameIndex) {
      editingFrameIndex--;
      updateEditingStatus();
    }
  }
  syncCurrentCellFrames();
  if (savedFrames.length === 0) {
    stopCellAnimation(currentCellIndex);
  }
  renderSavedFrames();
  calculateMemoryUsage();
}

function duplicateFrame(index) {
  if (savedFrames.length >= MAX_FRAMES) {
    showErrorAlert('error_max_frames');
    return;
  }
  const frame = savedFrames[index];
  savedFrames.splice(index, 0, clone(frame));
  // Дубликат вставляется до редактируемого кадра — сдвигаем его индекс
  if (editingFrameIndex !== null && index <= editingFrameIndex) {
    editingFrameIndex++;
    updateEditingStatus();
  }
  syncCurrentCellFrames();
  renderSavedFrames();
  calculateMemoryUsage();
}

// Иконки контекстного меню с цветом текущей темы
function getContextMenuIcons() {
  const fill = getTheme() === 'dark' ? '%23e0e0e0' : '%23444444';
  return {
    edit: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="${fill}"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>`,
    duplicate: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="${fill}"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>`,
    moveLeft: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="${fill}"><path d="M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z"/></svg>`,
    moveRight: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="${fill}"><path d="M8.59 16.59L10 18l6-6-6-6-1.41 1.41L13.17 12z"/></svg>`,
    delete: `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="${fill}"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>`,
  };
}

let contextMenuEl = null;
let contextMenuTrigger = null;
let contextMenuIndex = -1;
let contextMenuOutsideHandler = null;

function focusFrameOrFallback(index) {
  const target = framesContainerEl.querySelector(
    `.frame-wrapper[data-index="${Math.max(0, Math.min(index, savedFrames.length - 1))}"]`
  );
  if (target) target.focus({ preventScroll: true });
  else document.getElementById('save-frame').focus({ preventScroll: true });
}

function closeContextMenu({ restoreFocus = true } = {}) {
  if (!contextMenuEl) return;
  const menu = contextMenuEl;
  const trigger = contextMenuTrigger;
  const index = contextMenuIndex;

  contextMenuEl = null;
  contextMenuTrigger = null;
  contextMenuIndex = -1;
  if (contextMenuOutsideHandler) {
    document.removeEventListener('pointerdown', contextMenuOutsideHandler, true);
    contextMenuOutsideHandler = null;
  }
  menu.remove();

  if (restoreFocus) {
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    else focusFrameOrFallback(index);
  }
}

function showContextMenu(event, index, trigger = null) {
  // Закрываем предыдущее меню, если оно есть
  closeContextMenu({ restoreFocus: false });

  // Создаем контекстное меню (оформление — в main.css: .context-menu)
  const contextMenu = document.createElement('div');
  contextMenu.className = 'context-menu';
  contextMenu.setAttribute('role', 'menu');
  contextMenu.setAttribute('aria-label', translations[userLang].frame_actions);
  contextMenu.style.left = `${event.clientX}px`;
  contextMenu.style.top = `${event.clientY}px`;

  const menuIcons = getContextMenuIcons();

  // Создаем пункты меню
  const menuItems = [
    {
      text: translations[userLang].edit,
      icon: menuIcons.edit,
      action: () => startEditingFrame(index),
    },
    {
      text: translations[userLang].duplicate,
      icon: menuIcons.duplicate,
      action: () => duplicateFrame(index),
    },
    {
      text: translations[userLang].move_left,
      icon: menuIcons.moveLeft,
      action: () => moveFrame(index, index - 1),
    },
    {
      text: translations[userLang].move_right,
      icon: menuIcons.moveRight,
      action: () => moveFrame(index, index + 2),
    },
    {
      text: translations[userLang].delete,
      icon: menuIcons.delete,
      action: () => deleteFrame(index),
    },
  ];

  menuItems.forEach((item) => {
    const menuItem = document.createElement('button');
    menuItem.type = 'button';
    menuItem.className = 'context-menu-item';
    menuItem.setAttribute('role', 'menuitem');

    const icon = document.createElement('span');
    icon.className = 'context-menu-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.style.backgroundImage = `url('${item.icon}')`;

    const label = document.createElement('span');
    label.textContent = item.text;

    menuItem.append(icon, label);

    menuItem.addEventListener('click', () => {
      closeContextMenu({ restoreFocus: false });
      item.action();
      focusFrameOrFallback(index);
    });

    contextMenu.appendChild(menuItem);
  });

  // Добавляем разделитель (перед последним пунктом — «Удалить»)
  const divider = document.createElement('div');
  divider.className = 'context-menu-divider';
  divider.setAttribute('role', 'separator');
  contextMenu.insertBefore(divider, contextMenu.lastChild);

  // Добавляем меню на страницу
  document.body.appendChild(contextMenu);

  // Клавиатурная навигация внутри меню
  contextMenu.addEventListener('keydown', (e) => {
    const items = Array.from(contextMenu.querySelectorAll('.context-menu-item'));
    const current = items.indexOf(document.activeElement);

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeContextMenu();
      return;
    }
    if (e.key === 'Tab') {
      // Возвращаем фокус на кадр, дальше браузер продолжит обычный порядок Tab
      closeContextMenu();
      return;
    }

    let next = null;
    if (e.key === 'ArrowDown') next = (current + 1) % items.length;
    else if (e.key === 'ArrowUp') next = (current - 1 + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    if (next === null) return;

    e.preventDefault();
    items[next].focus();
  });

  // Закрытие при клике/тапе вне меню (фокус остаётся там, куда кликнули)
  contextMenuOutsideHandler = (e) => {
    if (!contextMenu.contains(e.target)) closeContextMenu({ restoreFocus: false });
  };
  document.addEventListener('pointerdown', contextMenuOutsideHandler, true);

  contextMenuEl = contextMenu;
  contextMenuTrigger = trigger;
  contextMenuIndex = index;

  // Фокус на первый пункт — меню доступно сразу с клавиатуры
  contextMenu.querySelector('.context-menu-item')?.focus({ preventScroll: true });

  // Корректировка позиции, если меню выходит за границы экрана
  const rect = contextMenu.getBoundingClientRect();
  if (rect.right > window.innerWidth) {
    contextMenu.style.left = `${Math.max(5, window.innerWidth - rect.width - 5)}px`;
  }
  if (rect.bottom > window.innerHeight) {
    contextMenu.style.top = `${Math.max(5, window.innerHeight - rect.height - 5)}px`;
  }
}

/*============ ВОСПРОИЗВЕДЕНИЕ АНИМАЦИИ ============*/
function loadFrame(frame) {
  customchar = clone(frame);
  updateAllPixels();
  generateOutput();
}

let animationInterval = null;

function playAnimation() {
  if (savedFrames.length === 0) return;
  // Просмотр анимации и редактирование кадра несовместимы
  stopEditingFrame();
  document.getElementById('play-animation').textContent = translations[userLang].stop_animation;
  currentFrameIndex = 0;
  const interval = 1000 / fps;
  animationInterval = setInterval(() => {
    loadFrame(savedFrames[currentFrameIndex]);
    currentFrameIndex = (currentFrameIndex + 1) % savedFrames.length;
  }, interval);
}

function stopAnimation() {
  clearInterval(animationInterval);
  animationInterval = null;
  document.getElementById('play-animation').textContent = translations[userLang].play_animation;
}

/*============ ПРЕСЕТЫ АНИМАЦИЙ ============*/
// Контекст активной ячейки для панели пресетов
function getActiveCellPresetContext(targetCellIndex = currentCellIndex) {
  const index =
    Number.isInteger(targetCellIndex) &&
    targetCellIndex >= 0 &&
    targetCellIndex < cellAnimations.length
      ? targetCellIndex
      : currentCellIndex;
  const frames = Array.isArray(cellAnimations[index]) ? cellAnimations[index] : [];
  return {
    config: currentConfig,
    cellIndex: index,
    cellCount: cellAnimations.length,
    frameCount: frames.length,
    hasFrames: frames.length > 0,
    fps, // общий базовый FPS рабочего пространства (его же использует превью пресетов)
  };
}

// Кадры конкретной ячейки LCD (для миниатюр в выборе ячейки назначения)
function getCellAnimationFrames(cellIndex) {
  if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex >= cellAnimations.length) {
    return null;
  }
  const frames = cellAnimations[cellIndex];
  return Array.isArray(frames) ? frames : null;
}

// Применяет нормализованный пресет к выбранной ячейке (по умолчанию — к активной).
// Возвращает true при успехе, false при некорректных данных.
function applyAnimationPreset(preset, targetCellIndex = currentCellIndex) {
  if (!preset || typeof preset !== 'object') return false;
  if (
    !Number.isInteger(targetCellIndex) ||
    targetCellIndex < 0 ||
    targetCellIndex >= cellAnimations.length
  ) {
    return false;
  }
  const frames = preset.frames;
  if (!Array.isArray(frames) || frames.length === 0 || frames.length > MAX_FRAMES) return false;
  const framesValid = frames.every(
    (frame) =>
      Array.isArray(frame) &&
      frame.length === 8 &&
      frame.every(
        (row) =>
          Array.isArray(row) &&
          row.length === 5 &&
          row.every((value) => value === 0 || value === 1)
      )
  );
  if (!framesValid) return false;

  // Воспроизведение и редактирование кадра несовместимы с заменой кадров
  if (animationInterval) stopAnimation();
  stopEditingFrame();

  // Если выбрана другая ячейка — переключаемся на неё, чтобы пользователь
  // сразу увидел результат в редакторе и на LCD.
  if (targetCellIndex !== currentCellIndex) {
    switchCell(targetCellIndex);
  }

  savedFrames = clone(frames);
  currentFrameIndex = 0;

  // FPS не трогаем: у всех пресетов общий базовый FPS рабочего пространства
  syncCurrentCellFrames();
  renderSavedFrames();
  calculateMemoryUsage();
  loadFrame(savedFrames[0]);
  startCellAnimation(currentCellIndex);
  return true;
}

/*============ СОХРАНЕНИЕ И ВОССТАНОВЛЕНИЕ РАБОЧЕГО ПРОСТРАНСТВА ============*/
const PIN_INPUT_IDS = Object.freeze({
  rs: 'RSPin',
  enable: 'EnablePin',
  d4: 'D4Pin',
  d5: 'D5Pin',
  d6: 'D6Pin',
  d7: 'D7Pin',
});
const DEFAULT_PINS = Object.freeze({
  rs: 12,
  enable: 11,
  d4: 5,
  d5: 4,
  d6: 3,
  d7: 2,
});

function normalizePinValue(value, fallback) {
  let number;
  if (typeof value === 'number') {
    number = value;
  } else if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return fallback;
    number = Number(trimmed);
  } else {
    return fallback;
  }
  if (!Number.isFinite(number) || !Number.isInteger(number) || number < 0 || number > 255) {
    return fallback;
  }
  return number === 0 ? 0 : number;
}

// Читает значения пинов из полей ввода в каноническом виде
function getPinSettings() {
  const pins = {};
  for (const [key, id] of Object.entries(PIN_INPUT_IDS)) {
    const input = document.getElementById(id);
    pins[key] = input ? input.value : '';
  }
  return pins;
}

// Записывает нормализованные значения пинов в поля ввода
function applyPinSettings(pins) {
  const source = pins && typeof pins === 'object' ? pins : {};
  for (const [key, id] of Object.entries(PIN_INPUT_IDS)) {
    const input = document.getElementById(id);
    if (!input) continue;
    input.value = String(normalizePinValue(source[key], DEFAULT_PINS[key]));
  }
}

// Привязываем автосохранение к полям пинов (generateOutput/checkSpecialPins — в arduino-code-gen.js)
Object.values(PIN_INPUT_IDS).forEach((id) => {
  const input = document.getElementById(id);
  if (input) input.addEventListener('input', scheduleWorkspaceSave);
});

// Полное состояние рабочего пространства — канонический снапшот для сериализации
function buildWorkspaceState() {
  return {
    currentConfig,
    currentCellIndex,
    fps,
    projectionEnabled,
    progmemEnabled,
    pins: getPinSettings(),
    customchar,
    displayAnimations,
  };
}

function serializeWorkspaceState() {
  return LcdState.Schema.serializeWorkspaceState(buildWorkspaceState(), {
    appVersion: PROJECT_VERSION,
  });
}

async function saveStateToFile() {
  const serialized = serializeWorkspaceState();
  const jsonState = JSON.stringify(serialized, null, 2);
  const now = new Date();
  const day = String(now.getDate()).padStart(2, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const year = now.getFullYear();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const seconds = String(now.getSeconds()).padStart(2, '0');
  const formattedDate = `${day}-${month}-${year}_${hours}-${minutes}-${seconds}`;
  const filename = `saved_state_${formattedDate}.json`;

  // В десктопе сохраняем через нативный диалог Tauri
  if (window.LcdDesktop && window.LcdDesktop.isDesktop()) {
    const result = await window.LcdDesktop.saveFile(jsonState, filename);
    if (result && result.ok && !result.canceled) {
      showToast(translations[userLang].success, translations[userLang].save_success, 'success');
    } else if (!result || !result.ok) {
      showErrorAlert('error_save_file');
    }
    return;
  }

  const blob = new Blob([jsonState], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Освобождаем blob: иначе память остаётся занятой до перезагрузки страницы
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

// Применяет нормализованное состояние (JSON-файл или localStorage) к рабочему пространству
function applyWorkspaceState(state) {
  // Загружаемое состояние полностью заменяет кадры — останавливаем воспроизведение
  // и выходим из редактирования до замены данных
  if (animationInterval) stopAnimation();
  stopEditingFrame();
  currentFrameIndex = -1;

  // Применяем все канонические значения до пересборки интерфейса
  currentConfig = state.currentConfig;
  displayAnimations = state.displayAnimations;
  cellAnimations = displayAnimations[currentConfig];
  fps = state.fps;
  projectionEnabled = state.projectionEnabled === true;
  progmemEnabled = state.progmemEnabled === true;
  syncProjectionUi();
  syncProgmemUi();

  // Синхронизируем интерфейс с загруженным состоянием
  document.getElementById('fps').value = fps;
  document.getElementById('fpsValue').textContent = fps;
  lcdSelect.value = currentConfig;
  applyPinSettings(state.pins);

  const [cols, rows] = currentConfig.split('x').map(Number);
  // createLcdCells сбрасывает активную ячейку в 0, поэтому переключаемся
  // на сохранённую ячейку после создания сетки
  createLcdCells(rows, cols);
  if (state.currentCellIndex > 0) {
    switchCell(state.currentCellIndex);
  }

  // После switchCell: он загружает в редактор первый кадр активной ячейки
  customchar = clone(state.customchar);

  updateAllPixels();
  renderSavedFrames();
  calculateMemoryUsage();
  generateOutput();
}

const MAX_STATE_FILE_BYTES = 25 * 1024 * 1024;

// Подбирает ключ сообщения об ошибке по коду ошибки формата состояния
function stateLoadErrorKey(error) {
  const code = error && typeof error === 'object' ? error.code : undefined;
  if (code === 'UNSUPPORTED_VERSION') return 'error_load_unsupported_version';
  if (code === 'INVALID_JSON') return 'error_load_json';
  if (
    code === 'UNSUPPORTED_FORMAT' ||
    code === 'INVALID_STATE' ||
    code === 'INVALID_CUSTOMCHAR' ||
    code === 'INVALID_ANIMATIONS' ||
    code === 'INVALID_FRAME' ||
    code === 'PARSE_FAILED'
  ) {
    return 'error_load_invalid';
  }
  return 'error_load';
}

// Разбирает текст состояния и применяет его к рабочему пространству
function applyStateText(text) {
  try {
    const state = LcdState.parseWorkspaceState(text);
    applyWorkspaceState(state);
    scheduleWorkspaceSave();
  } catch (error) {
    showErrorAlert(stateLoadErrorKey(error));
  }
}

function loadStateFromFile(file) {
  if (!file) return;
  if (file.size > MAX_STATE_FILE_BYTES) {
    showErrorAlert('error_load_file_too_large');
    return;
  }

  const reader = new FileReader();
  reader.onload = function (event) {
    applyStateText(event.target.result);
  };
  reader.onerror = function () {
    showErrorAlert('error_load_file_read');
  };
  reader.onabort = function () {
    showErrorAlert('error_load_file_read');
  };
  try {
    reader.readAsText(file);
  } catch {
    showErrorAlert('error_load');
  }
}

// В десктопе файл выбирается через нативный диалог Tauri
async function loadStateFromDesktop() {
  const result = await window.LcdDesktop.openFile();
  if (!result || !result.ok) {
    if (result && result.tooLarge) {
      showErrorAlert('error_load_file_too_large');
    } else {
      showErrorAlert('error_load_file_read');
    }
    return;
  }
  if (result.canceled || !result.project) return;

  const content = result.project.content;
  const byteLength = new TextEncoder().encode(content).length;
  if (byteLength > MAX_STATE_FILE_BYTES) {
    showErrorAlert('error_load_file_too_large');
    return;
  }
  applyStateText(content);
}

/*============ АВТОСОХРАНЕНИЕ В LOCALSTORAGE ============*/
const WORKSPACE_STORAGE_KEY = 'workspaceState';
const workspaceStorage = LcdState.Storage.createLocalStorageAdapter({
  key: WORKSPACE_STORAGE_KEY,
});
// Пауза перед записью: изменения идут сериями, пишем один раз на серию
const WORKSPACE_SAVE_DELAY = 300;
let workspaceSaveTimer = null;
// Показываем предупреждение об ошибке сохранения не чаще раза подряд
let workspaceSaveErrorNotified = false;

function notifyWorkspaceSaveError(error) {
  if (workspaceSaveErrorNotified) return;
  workspaceSaveErrorNotified = true;
  // На pagehide/visibilitychange не показываем тост, чтобы не было GUI-шума
  if (document.visibilityState === 'hidden') return;
  let key = 'error_autosave_failed';
  if (error === 'quota') key = 'error_autosave_quota';
  else if (error === 'unavailable') key = 'error_autosave_unavailable';
  try {
    showToast(translations[userLang].warning, translations[userLang][key], 'warning');
  } catch {
    /* уведомление не должно ломать работу приложения */
  }
}

function saveWorkspaceState() {
  let serialized;
  try {
    serialized = JSON.stringify(serializeWorkspaceState());
  } catch {
    notifyWorkspaceSaveError('write_failed');
    return;
  }
  const result = workspaceStorage.save(serialized);
  if (result && result.ok) {
    // Успешное сохранение начинает новую серию ошибок
    workspaceSaveErrorNotified = false;
    return;
  }
  notifyWorkspaceSaveError(result ? result.error : 'write_failed');
}

// Откладывает запись состояния, чтобы не писать в localStorage на каждый клик
function scheduleWorkspaceSave() {
  clearTimeout(workspaceSaveTimer);
  workspaceSaveTimer = setTimeout(() => {
    workspaceSaveTimer = null;
    saveWorkspaceState();
  }, WORKSPACE_SAVE_DELAY);
}

// При уходе со страницы дописываем несохранённые изменения.
// pagehide/visibilitychange не блокируют bfcache, в отличие от beforeunload.
function flushWorkspaceSave() {
  if (workspaceSaveTimer === null) return;
  clearTimeout(workspaceSaveTimer);
  workspaceSaveTimer = null;
  saveWorkspaceState();
}

window.addEventListener('pagehide', flushWorkspaceSave);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushWorkspaceSave();
});

// Восстанавливает состояние из localStorage; false — чистый лист
function restoreWorkspaceState() {
  const loaded = workspaceStorage.load();
  if (!loaded || !loaded.ok) {
    const key =
      loaded && loaded.error === 'unavailable'
        ? 'error_autosave_unavailable'
        : 'error_storage_read';
    try {
      showToast(translations[userLang].warning, translations[userLang][key], 'warning');
    } catch {
      /* уведомление не должно ломать загрузку */
    }
    return false;
  }
  const stored = loaded.data;
  if (stored === null || stored === undefined) return false;
  try {
    const state = LcdState.parseWorkspaceState(stored);
    applyWorkspaceState(state);
    // Сохраняем в новом формате, если восстановили legacy-состояние
    scheduleWorkspaceSave();
    return true;
  } catch {
    // Пытаемся сохранить повреждённые данные, чтобы следующий автосейв их не затёр
    workspaceStorage.backup(stored);
    workspaceStorage.remove();
    try {
      showWarningAlert('error_restore_corrupted');
    } catch {
      /* модалка не должна ломать запуск чистого рабочего пространства */
    }
    return false;
  }
}

/*============ ВКЛАДКИ ============*/
const tabButtons = Array.from(document.querySelectorAll('[role="tab"]'));
const tabList = document.querySelector('[role="tablist"]');

// Выбор вкладки: aria-selected, tabindex и видимость панели меняются вместе
function activateTab(tab, { focus = false } = {}) {
  tabButtons.forEach((item) => {
    const selected = item === tab;
    item.setAttribute('aria-selected', String(selected));
    item.tabIndex = selected ? 0 : -1;
    item.classList.toggle('active', selected);

    const panel = document.getElementById(item.getAttribute('aria-controls'));
    if (!panel) return;
    panel.classList.toggle('active', selected);
    panel.classList.toggle('show', selected);
    panel.hidden = !selected;
  });
  if (focus) tab.focus();
  if (typeof setPresetsTabActive === 'function') setPresetsTabActive(tab.id === 'presetsLink');
}

tabButtons.forEach((tab) => {
  tab.addEventListener('click', () => activateTab(tab));
});

// Стрелки/Home/End — стандартное поведение tablist
tabList?.addEventListener('keydown', (event) => {
  const current = event.target.closest('[role="tab"]');
  if (!current) return;

  const index = tabButtons.indexOf(current);
  let next = null;
  if (event.key === 'ArrowRight') next = (index + 1) % tabButtons.length;
  else if (event.key === 'ArrowLeft') next = (index - 1 + tabButtons.length) % tabButtons.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = tabButtons.length - 1;
  if (next === null) return;

  event.preventDefault();
  activateTab(tabButtons[next], { focus: true });
});

/*============ ИНИЦИАЛИЗАЦИЯ СОБЫТИЙ ============*/
$(document).ready(function () {
  applyTranslations();

  // Высота липкой шапки: от неё отсчитывается верх выезжающей панели таблицы символов
  const siteHeader = document.querySelector('.site-header');
  if (siteHeader) {
    const updateSiteHeaderHeight = () => {
      const height = Math.ceil(siteHeader.getBoundingClientRect().height);
      document.documentElement.style.setProperty('--site-header-height', `${height}px`);
    };
    updateSiteHeaderHeight();
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(updateSiteHeaderHeight).observe(siteHeader);
    } else {
      window.addEventListener('resize', updateSiteHeaderHeight);
    }
  }

  // Пиксельная сетка нужна до привязки обработчиков и восстановления состояния
  generatePixelGrid(8, 5);
  syncProjectionUi();

  clear();
  syncProgmemUi();
  $('#projection-toggle').click(toggleProjection);
  $('#progmem-toggle').on('change', function () {
    setProgmemEnabled(this.checked);
  });
  $('#clear').click(function () {
    showConfirmationAlert('confirm_clear', clear);
  });
  $('#invert').click(invert);
  $('#reflectHorizontal').click(reflectHorizontal);
  $('#reflectVertical').click(reflectVertical);
  $('.pixel').click(function () {
    togglePixel(this);
    onEditorContentChanged();
  });
  $('#play-animation').click(function () {
    if (animationInterval) stopAnimation();
    else playAnimation();
  });
  $('#save-frame').click(saveFrame);
  $('#copy-char-btn').click(() => copyToClipboard('codeChar'));
  $('#copy-arduino-btn').click(() => copyToClipboard('codeArduino'));
  $('#copy-frame-array-btn').click(copyFrameArray);

  /* Инициализация дисплея: восстановление или чистый лист (после clear) */
  if (!restoreWorkspaceState()) {
    displayAnimations = {};
    currentConfig = lcdSelect.value; // Например, "16x2"
    const [cols, rows] = currentConfig.split('x').map(Number);

    // Инициализируем анимации для начальной конфигурации
    displayAnimations[currentConfig] = Array.from({ length: rows * cols }, () => []);
    cellAnimations = displayAnimations[currentConfig];

    createLcdCells(rows, cols);
  }

  if (typeof initCharacterTable === 'function') initCharacterTable();
  if (typeof initPresetsSection === 'function') initPresetsSection();
});

document.getElementById('save-state').addEventListener('click', saveStateToFile);
document.getElementById('load-state-btn').addEventListener('click', async function () {
  if (window.LcdDesktop && window.LcdDesktop.isDesktop()) {
    await loadStateFromDesktop();
    return;
  }
  document.getElementById('load-state').click();
});
document.getElementById('load-state').addEventListener('change', function (event) {
  const file = event.target.files[0];
  if (file) {
    try {
      loadStateFromFile(file);
    } catch {
      showErrorAlert('error_load');
    }
  }
  // Сброс для повторного выбора того же файла
  event.target.value = '';
});
document.getElementById('theme-toggle').addEventListener('click', function () {
  toggleTheme();
  updateThemeToggleLabel();
  // Перерисовываем миниатюры кадров и таблицу символов в цветах новой темы
  renderSavedFrames();
  if (typeof refreshCharacterTable === 'function') refreshCharacterTable();
});

// Системная тема сменилась (например, по расписанию ОС) — следуем ей,
// если пользователь не зафиксировал тему вручную
themeMedia.addEventListener('change', () => {
  if (storedTheme()) return;
  applyTheme(systemTheme());
  updateThemeToggleLabel();
  renderSavedFrames();
  if (typeof refreshCharacterTable === 'function') refreshCharacterTable();
});

// Тема изменена в другой вкладке
window.addEventListener('storage', (event) => {
  if (event.key !== THEME_STORAGE_KEY && event.key !== null) return;
  applyTheme(storedTheme() ?? systemTheme());
  updateThemeToggleLabel();
  renderSavedFrames();
  if (typeof refreshCharacterTable === 'function') refreshCharacterTable();
});

/*============ СОБЫТИЯ КАДРОВ И РЕДАКТИРОВАНИЯ ============*/
// Drag&drop живёт на контейнере: кадры пересоздаются при каждом рендере
framesContainerEl.addEventListener('dragover', onFramesDragOver);
framesContainerEl.addEventListener('drop', onFramesDrop);

document.getElementById('stop-editing-btn').addEventListener('click', stopEditingFrame);

// Esc — сначала закрывает контекстное меню, затем выходит из режима редактирования кадра.
// Открытый Bootstrap-модал (например, подтверждение замены пресета) обрабатывает Esc сам:
// не выходим из редактирования кадра под ним и не реагируем, когда вкладка редактора скрыта.
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (document.querySelector('.modal.show')) return;
  if (contextMenuEl) {
    event.preventDefault();
    closeContextMenu();
    return;
  }
  const pixelTab = document.getElementById('tab-pixel');
  if (pixelTab && !pixelTab.classList.contains('active')) return;
  stopEditingFrame();
});

async function copyToClipboard(elementId) {
  const element = document.getElementById(elementId);
  const textToCopy = element.tagName === 'TEXTAREA' ? element.value : element.textContent;
  await copyTextToClipboard(textToCopy);
}

async function copyTextToClipboard(textToCopy) {
  let copied = false;

  // В десктопе сначала пробуем нативный буфер обмена Tauri
  if (window.LcdDesktop && window.LcdDesktop.isDesktop()) {
    try {
      const desktopResult = await window.LcdDesktop.copyText(textToCopy);
      copied = Boolean(desktopResult && desktopResult.ok);
    } catch {
      copied = false;
    }
  }

  // Clipboard API доступен только в защищённом контексте
  if (!copied && navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(textToCopy);
      copied = true;
    } catch {
      /* переходим к резервному способу */
    }
  }

  // Резервное копирование через execCommand
  if (!copied) {
    const tempTextarea = document.createElement('textarea');
    tempTextarea.value = textToCopy;
    tempTextarea.setAttribute('readonly', '');
    tempTextarea.style.position = 'fixed';
    tempTextarea.style.top = '0';
    tempTextarea.style.opacity = '0';
    document.body.appendChild(tempTextarea);
    tempTextarea.focus();
    tempTextarea.select();
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    document.body.removeChild(tempTextarea);
  }

  if (copied) {
    showToast(translations[userLang].success, translations[userLang].copy_success, 'success');
  } else {
    showErrorAlert('copy_error');
  }
}

/*============ ИНИЦИАЛИЗАЦИЯ ИНТЕРФЕЙСА ============*/
window.addEventListener('DOMContentLoaded', () => {
  // Прелоадер. Сетку пикселей и дисплей инициализирует $(document).ready
  const preloader = document.getElementById('preloader');
  preloader.classList.add('hidden');
  setTimeout(() => {
    preloader.style.display = 'none';
  }, 500);
});
