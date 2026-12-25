const lcdSelect = document.getElementById('lcd-select');
const lcdDisplay = document.getElementById('lcd-display');
const lcdEditToggle = document.getElementById('toggle-lcd-edit');
const lcdEditHint = document.getElementById('lcd-edit-hint');

let lcdEditMode = false;
let lcdDragIndex = null;
let lcdCellContextMenu = null;
let lcdCellContextTrigger = null;
let lcdCellContextOutsideHandler = null;

// Функция создания ячеек LCD
function createLcdCells(rows, cols) {
  closeLcdCellContextMenu({ restoreFocus: false });
  lcdDragIndex = null;
  // Останавливаем анимации старых ячеек
  lcdCells.forEach((cell) => {
    if (cell.dataset.animationFrame) {
      cancelAnimationFrame(cell.dataset.animationFrame);
      delete cell.dataset.animationFrame;
    }
  });

  lcdDisplay.replaceChildren(); // Очистка экрана перед созданием новых ячеек
  lcdDisplay.setAttribute('data-cols', cols); // Число колонок — для CSS-подстройки размера ячеек
  lcdDisplay.dataset.rows = rows;

  for (let r = 0; r < rows; r++) {
    const row = document.createElement('div');
    row.classList.add('lcd-row');
    row.setAttribute('role', 'presentation');

    for (let c = 0; c < cols; c++) {
      const index = r * cols + c;
      const cell = document.createElement('canvas');
      cell.classList.add('lcd-cell');
      cell.setAttribute('data-index', index);
      cell.width = 50;
      cell.height = 80;
      // Выбор ячейки — это выбор одного из вариантов, поэтому radio
      cell.setAttribute('role', 'radio');
      cell.setAttribute('aria-checked', 'false');
      cell.setAttribute(
        'aria-label',
        translations[userLang].lcd_cell_label.replace('{0}', index + 1)
      );
      cell.tabIndex = -1;
      row.appendChild(cell);
    }

    lcdDisplay.appendChild(row);
  }

  // Обновляем переменную lcdCells после пересоздания ячеек
  lcdCells = lcdDisplay.querySelectorAll('.lcd-cell');

  // Назначаем обработчики кликов и drag&drop на новые ячейки
  lcdCells.forEach((cell) => {
    const index = parseInt(cell.getAttribute('data-index'), 10);
    cell.draggable = lcdEditMode;
    cell.addEventListener('click', () => {
      switchCell(index);
    });
    cell.addEventListener('dragstart', handleLcdCellDragStart);
    cell.addEventListener('dragend', handleLcdCellDragEnd);
    cell.addEventListener('dragover', handleLcdCellDragOver);
    cell.addEventListener('dragleave', handleLcdCellDragLeave);
    cell.addEventListener('drop', handleLcdCellDrop);
    cell.addEventListener('contextmenu', handleLcdCellContextMenu);
  });

  // Сбрасываем текущую ячейку и активируем первую
  currentCell = null;
  currentCellIndex = 0;

  // Активируем первую ячейку и запускаем анимации для всех ячеек
  switchCell(0);
  startAllCellsAnimations();
}

// Обработчик изменения select
lcdSelect.addEventListener('change', (event) => {
  const newConfig = event.target.value; // Новая конфигурация, например "20x4"

  // Сохраняем анимации текущего дисплея
  displayAnimations[currentConfig] = cellAnimations;

  // Обновляем текущую конфигурацию
  currentConfig = newConfig;

  // Загружаем существующие анимации или создаём новые
  if (!displayAnimations[newConfig]) {
    const [cols, rows] = newConfig.split('x').map(Number);
    displayAnimations[newConfig] = Array.from({ length: rows * cols }, () => []);
  }
  cellAnimations = displayAnimations[newConfig];

  // Создаём ячейки для нового дисплея
  const [cols, rows] = newConfig.split('x').map(Number);
  createLcdCells(rows, cols);
  scheduleWorkspaceSave();
});

function switchCell(index) {
  // Останавливаем предпросмотр анимации
  if (animationInterval) {
    stopAnimation();
  }

  // Редактируемый кадр принадлежит старой ячейке — выходим из режима
  stopEditingFrame();

  if (currentCell !== null) {
    currentCell.classList.remove('active');
    syncCurrentCellFrames();
    generateOutput();
  }

  currentCellIndex = index;
  currentCell = lcdCells[index] ?? null;

  // Синхронизируем состояние выбора с ARIA и roving tabindex
  lcdCells.forEach((cell, cellIndex) => {
    const isActive = cellIndex === index;
    cell.classList.toggle('active', isActive);
    cell.setAttribute('aria-checked', String(isActive));
    cell.tabIndex = isActive ? 0 : -1;
  });

  if (currentCell) {
    // Загружаем кадры из хранилища
    savedFrames = clone(cellAnimations[index]);
    renderSavedFrames();
    // Счётчик памяти зависит от числа кадров выбранной ячейки
    calculateMemoryUsage();

    if (savedFrames.length > 0) {
      // В редакторе показан первый кадр — проекция должна показывать именно его
      currentFrameIndex = 0;
      loadFrame(savedFrames[0]);
      startCellAnimation(index); // Запускаем анимацию для новой ячейки
    } else {
      currentFrameIndex = -1;
      clear();
    }
  }
}

// Клавиатурная навигация по сетке: стрелки перемещают выбор, Enter/Space подтверждают
lcdDisplay.addEventListener('keydown', (event) => {
  const cell = event.target.closest?.('.lcd-cell');
  if (!cell) return;

  const index = Number(cell.dataset.index);
  const cols = Number(lcdDisplay.dataset.cols);
  let next = null;

  switch (event.key) {
    case 'ArrowRight':
      next = index + 1;
      break;
    case 'ArrowLeft':
      next = index - 1;
      break;
    case 'ArrowDown':
      next = index + cols;
      break;
    case 'ArrowUp':
      next = index - cols;
      break;
    case 'Home':
      next = index - (index % cols);
      break;
    case 'End':
      next = index - (index % cols) + cols - 1;
      break;
    case 'Enter':
      event.preventDefault();
      switchCell(index);
      return;
    case ' ':
      // Активация по Space — на keyup, как у нативной кнопки
      event.preventDefault();
      return;
    default:
      return;
  }

  if (next === null || next < 0 || next >= lcdCells.length) return;
  // Стрелки влево/вправо не должны перескакивать на соседнюю строку
  if (
    (event.key === 'ArrowRight' || event.key === 'ArrowLeft') &&
    Math.floor(next / cols) !== Math.floor(index / cols)
  ) {
    return;
  }

  event.preventDefault();
  switchCell(next);
  lcdCells[next].focus();
});

lcdDisplay.addEventListener('keyup', (event) => {
  if (event.key !== ' ') return;
  const cell = event.target.closest?.('.lcd-cell');
  if (!cell) return;
  event.preventDefault();
  switchCell(Number(cell.dataset.index));
});

/*============ РЕДАКТИРОВАНИЕ РАСПОЛОЖЕНИЯ ЯЧЕЕК ============*/
function cleanupLcdDragState() {
  lcdDragIndex = null;
  lcdCells.forEach((item) => item.classList.remove('dragging', 'drag-over'));
}

function handleLcdCellDragStart(event) {
  if (!lcdEditMode) {
    event.preventDefault();
    return;
  }
  const cell = event.currentTarget;
  lcdCells.forEach((item) => item.classList.remove('drag-over'));
  lcdDragIndex = Number(cell.dataset.index);
  cell.classList.add('dragging');
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(lcdDragIndex));
  }
}

function handleLcdCellDragEnd() {
  cleanupLcdDragState();
}

function handleLcdCellDragOver(event) {
  if (!lcdEditMode || lcdDragIndex === null) return;
  const cell = event.currentTarget;
  if (Number(cell.dataset.index) === lcdDragIndex) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  lcdCells.forEach((item) => item.classList.toggle('drag-over', item === cell));
}

function handleLcdCellDragLeave(event) {
  if (!lcdEditMode) return;
  event.currentTarget.classList.remove('drag-over');
}

function handleLcdCellDrop(event) {
  if (!lcdEditMode || lcdDragIndex === null) return;
  event.preventDefault();
  const fromIndex = lcdDragIndex;
  const toIndex = Number(event.currentTarget.dataset.index);
  cleanupLcdDragState();
  if (fromIndex !== toIndex) {
    swapLcdCellAnimations(fromIndex, toIndex);
  }
}

function swapLcdCellAnimations(fromIndex, toIndex) {
  if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex) || fromIndex === toIndex) return;
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= cellAnimations.length ||
    toIndex >= cellAnimations.length
  ) {
    return;
  }

  if (animationInterval) stopAnimation();
  stopEditingFrame();
  if (currentCell !== null) syncCurrentCellFrames();

  const moved = cellAnimations[fromIndex];
  cellAnimations[fromIndex] = cellAnimations[toIndex];
  cellAnimations[toIndex] = moved;

  // Активная ячейка следует за своим содержимым после обмена
  let nextActiveIndex = currentCellIndex;
  if (currentCellIndex === fromIndex) nextActiveIndex = toIndex;
  else if (currentCellIndex === toIndex) nextActiveIndex = fromIndex;

  const [cols, rows] = currentConfig.split('x').map(Number);
  createLcdCells(rows, cols);
  if (nextActiveIndex > 0 && nextActiveIndex < cellAnimations.length) {
    switchCell(nextActiveIndex);
  }
  scheduleWorkspaceSave();
  generateOutput();
}

function clearLcdCell(index) {
  if (!Number.isInteger(index) || index < 0 || index >= cellAnimations.length) return;
  if (!Array.isArray(cellAnimations[index]) || cellAnimations[index].length === 0) return;

  if (animationInterval) stopAnimation();
  stopEditingFrame();

  cellAnimations[index] = [];
  stopCellAnimation(index);

  if (index === currentCellIndex) {
    savedFrames = clone(cellAnimations[index]);
    currentFrameIndex = -1;
    renderSavedFrames();
    calculateMemoryUsage();
    clear();
  }

  scheduleWorkspaceSave();
  generateOutput();
}

function closeLcdCellContextMenu({ restoreFocus = false } = {}) {
  if (!lcdCellContextMenu) return;
  const menu = lcdCellContextMenu;
  const trigger = lcdCellContextTrigger;
  lcdCellContextMenu = null;
  lcdCellContextTrigger = null;
  if (lcdCellContextOutsideHandler) {
    document.removeEventListener('pointerdown', lcdCellContextOutsideHandler, true);
    lcdCellContextOutsideHandler = null;
  }
  menu.remove();
  if (restoreFocus && trigger?.isConnected) {
    trigger.focus({ preventScroll: true });
  }
}

function showLcdCellContextMenu(event, index) {
  closeLcdCellContextMenu({ restoreFocus: false });

  const cell = event.currentTarget;
  const hasFrames = Array.isArray(cellAnimations[index]) && cellAnimations[index].length > 0;
  const dictionary = translations[userLang];

  const menu = document.createElement('div');
  menu.className = 'context-menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', dictionary.cell_actions || dictionary.frame_actions);
  menu.tabIndex = -1;

  let x = event.clientX;
  let y = event.clientY;
  if (!x && !y && cell) {
    const rect = cell.getBoundingClientRect();
    x = rect.left + rect.width / 2;
    y = rect.top + rect.height / 2;
  }
  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;

  const clearItem = document.createElement('button');
  clearItem.type = 'button';
  clearItem.className = 'context-menu-item';
  clearItem.setAttribute('role', 'menuitem');
  clearItem.disabled = !hasFrames;

  const icon = document.createElement('i');
  icon.className = 'bi bi-trash3';
  icon.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.textContent = dictionary.clear_cell;
  clearItem.append(icon, label);

  clearItem.addEventListener('click', () => {
    if (clearItem.disabled) return;
    closeLcdCellContextMenu({ restoreFocus: false });
    clearLcdCell(index);
    if (cell.isConnected) cell.focus({ preventScroll: true });
  });

  menu.appendChild(clearItem);
  document.body.appendChild(menu);

  menu.addEventListener('keydown', (keyEvent) => {
    if (keyEvent.key === 'Escape') {
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      closeLcdCellContextMenu({ restoreFocus: true });
      return;
    }
    if (keyEvent.key === 'Tab') {
      closeLcdCellContextMenu({ restoreFocus: false });
    }
  });

  lcdCellContextOutsideHandler = (pointerEvent) => {
    if (!menu.contains(pointerEvent.target)) {
      closeLcdCellContextMenu({ restoreFocus: false });
    }
  };
  document.addEventListener('pointerdown', lcdCellContextOutsideHandler, true);

  lcdCellContextMenu = menu;
  lcdCellContextTrigger = cell;

  const rect = menu.getBoundingClientRect();
  if (rect.right > window.innerWidth) {
    menu.style.left = `${Math.max(5, window.innerWidth - rect.width - 5)}px`;
  }
  if (rect.bottom > window.innerHeight) {
    menu.style.top = `${Math.max(5, window.innerHeight - rect.height - 5)}px`;
  }

  if (!clearItem.disabled) {
    clearItem.focus({ preventScroll: true });
  } else {
    menu.focus({ preventScroll: true });
  }
}

function handleLcdCellContextMenu(event) {
  if (!lcdEditMode) return;
  event.preventDefault();
  showLcdCellContextMenu(event, Number(event.currentTarget.dataset.index));
}

function setLcdEditMode(enabled) {
  lcdEditMode = Boolean(enabled);
  cleanupLcdDragState();
  closeLcdCellContextMenu({ restoreFocus: false });
  lcdDisplay.classList.toggle('lcd-edit-mode', lcdEditMode);
  if (lcdEditToggle) lcdEditToggle.setAttribute('aria-pressed', String(lcdEditMode));
  if (lcdEditHint) {
    lcdEditHint.classList.toggle('is-visible', lcdEditMode);
    lcdEditHint.setAttribute('aria-hidden', String(!lcdEditMode));
  }
  lcdCells.forEach((cell) => {
    cell.draggable = lcdEditMode;
  });
}

lcdEditToggle?.addEventListener('click', () => {
  setLcdEditMode(!lcdEditMode);
});

function startCellAnimation(cellIndex) {
  if (!Array.isArray(cellAnimations[cellIndex]) || cellAnimations[cellIndex].length === 0) {
    return;
  }

  // Проверяем, что все кадры — массивы
  const isValid = cellAnimations[cellIndex].every((frame) => Array.isArray(frame));
  if (!isValid) {
    return;
  }

  const cell = document.querySelector(`.lcd-cell[data-index="${cellIndex}"]`);
  if (!cell) {
    return;
  }

  let frameIndex = 0;
  let lastUpdate = 0;

  function animate(timestamp) {
    // Интервал пересчитывается на каждом тике, чтобы смена FPS применялась сразу
    const interval = 1000 / fps;
    if (timestamp - lastUpdate >= interval) {
      lastUpdate = timestamp;
      const frame = cellAnimations[cellIndex][frameIndex];
      if (frame !== undefined) {
        renderFrameInCell(cell, frame);
        frameIndex = (frameIndex + 1) % cellAnimations[cellIndex].length;
      }
    }
    cell.dataset.animationFrame = requestAnimationFrame(animate);
  }

  if (cell.dataset.animationFrame) {
    cancelAnimationFrame(cell.dataset.animationFrame);
  }

  cell.dataset.animationFrame = requestAnimationFrame(animate);
}

// Останавливает анимацию ячейки и очищает её канвас
function stopCellAnimation(cellIndex) {
  const cell = document.querySelector(`.lcd-cell[data-index="${cellIndex}"]`);
  if (!cell) {
    return;
  }
  if (cell.dataset.animationFrame) {
    cancelAnimationFrame(cell.dataset.animationFrame);
    delete cell.dataset.animationFrame;
  }
  const ctx = cell.getContext('2d');
  ctx.clearRect(0, 0, cell.width, cell.height);
}

function startAllCellsAnimations() {
  lcdCells.forEach((cell, index) => {
    if (cellAnimations[index] && cellAnimations[index].length > 0) {
      startCellAnimation(index);
    }
  });
}

function renderFrameInCell(cell, frame) {
  const ctx = cell.getContext('2d');
  ctx.clearRect(0, 0, cell.width, cell.height);

  if (!Array.isArray(frame)) {
    return;
  }

  for (let i = 0; i < frame.length; i++) {
    if (!Array.isArray(frame[i])) {
      continue; // Пропускаем некорректные строки
    }
    for (let j = 0; j < frame[i].length; j++) {
      ctx.fillStyle = frame[i][j] ? '#000' : '#5efb6e';
      ctx.fillRect(j * 10, i * 10, 10, 10);
    }
  }
}
