/*============ ИНТЕРАКТИВНАЯ ТАБЛИЦА СИМВОЛОВ ============*/
const CHARACTER_TABLE_FAMILIES = {
  mt20s4a: {
    pdf: './assets/pdf/MT–20S4A_symbols_table.pdf',
    tables: ['mt20s4a-p0', 'mt20s4a-p1'],
  },
  hd44780u: {
    pdf: './assets/pdf/HD44780U_symbols_table.pdf',
    tables: ['hd44780u-a00', 'hd44780u-a02'],
  },
};

const CHARACTER_TABLE_PAGE_KEYS = {
  mt20s4a: ['page_0', 'page_1'],
  hd44780u: ['rom_a00', 'rom_a02'],
};

let characterTableInitialized = false;
let currentModelId = 'mt20s4a';
let currentPageIndex = 0;
let currentDisplayMode = 'table';
let currentCharacterTableId = 'mt20s4a-p0';
let selectedCharacterCode = 0x41;
let tabbableCharacterCode = 0x41;
let previewedCharacterCode = 0x41;
const characterCellButtons = new Map();

function characterCodeHex(code) {
  return code.toString(16).toUpperCase().padStart(2, '0');
}

function characterCodeBinary(code) {
  return `0b${code.toString(2).padStart(8, '0')}`;
}

function parseCharacterRows(bitmap, rowsCount) {
  const rows = [];
  for (let row = 0; row < rowsCount; row++) {
    rows.push(parseInt(bitmap.slice(row * 2, row * 2 + 2), 16));
  }
  return rows;
}

function currentCharacterTable() {
  return CHARACTER_TABLES[currentCharacterTableId];
}

// Convert a source-table bitmap to the 8x5 pixel editor grid.
function characterBitmapToEditorGrid(bitmap, sourceRows) {
  const source = parseCharacterRows(bitmap, sourceRows);
  const grid = Array.from({ length: 8 }, () => Array(5).fill(0));
  const occupiedRows = [];
  source.forEach((value, index) => {
    if (value) occupiedRows.push(index);
  });
  if (occupiedRows.length === 0) return grid;

  const minRow = occupiedRows[0];
  const maxRow = occupiedRows[occupiedRows.length - 1];
  const span = maxRow - minRow + 1;

  const copyRow = (sourceRow, targetRow) => {
    if (targetRow < 0 || targetRow > 7) return;
    const value = source[sourceRow];
    for (let col = 0; col < 5; col++) {
      grid[targetRow][col] = (value >> (4 - col)) & 1;
    }
  };

  if (sourceRows > 8 && maxRow > 7 && span > 8) {
    // 10-row patterns (for example the full block) are resampled into 8 rows.
    for (let targetRow = 0; targetRow < 8; targetRow++) {
      const sourceRow = minRow + Math.round((targetRow * (span - 1)) / 7);
      copyRow(sourceRow, targetRow);
    }
  } else {
    // Keep the source alignment. A glyph pushed below the 8-row cell is moved
    // up so its bottom row ends at row 7.
    const shift = sourceRows > 8 && maxRow > 7 ? maxRow - 7 : 0;
    for (let sourceRow = minRow; sourceRow <= maxRow; sourceRow++) {
      copyRow(sourceRow, sourceRow - shift);
    }
  }

  return grid;
}

function drawCharacterGlyph(canvas, bitmap, rowsCount, scale, showGrid = false) {
  const ctx = canvas.getContext('2d');
  canvas.width = 5 * scale;
  canvas.height = rowsCount * scale;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const dark = getTheme() === 'dark';
  const onColor = dark ? '#e6edf3' : '#1f2937';
  const offColor = dark ? '#3a3a3a' : '#e8ecf0';
  const pad = showGrid && scale >= 8 ? 1 : 0;
  const size = scale - pad * 2;
  const values = bitmap ? parseCharacterRows(bitmap, rowsCount) : null;

  if (showGrid) {
    ctx.fillStyle = offColor;
    for (let row = 0; row < rowsCount; row++) {
      for (let col = 0; col < 5; col++) {
        ctx.fillRect(col * scale + pad, row * scale + pad, size, size);
      }
    }
  }

  if (!values) return;

  ctx.fillStyle = onColor;
  for (let row = 0; row < rowsCount; row++) {
    const value = values[row];
    for (let col = 0; col < 5; col++) {
      if ((value >> (4 - col)) & 1) {
        ctx.fillRect(col * scale + pad, row * scale + pad, size, size);
      }
    }
  }
}

function formatCharacterCellLabel(code, available) {
  const hex = characterCodeHex(code);
  const label = translations[userLang].character_cell_label
    .replace('{0}', hex)
    .replace('{1}', code)
    .replace('{2}', characterCodeBinary(code));
  if (available) return label;
  return `${label} — ${translations[userLang].character_unavailable}`;
}

function updateCharacterPreview(code) {
  const preview = document.getElementById('character-preview');
  const canvas = document.getElementById('character-preview-canvas');
  const title = document.getElementById('character-preview-title');
  const hexEl = document.getElementById('character-code-hex');
  const decEl = document.getElementById('character-code-dec');
  const binEl = document.getElementById('character-code-bin');
  const table = currentCharacterTable();
  if (!preview || !canvas || !title || !table) return;

  previewedCharacterCode = code;
  const hex = characterCodeHex(code);
  const bitmap = table.glyphs[hex];
  const available = bitmap !== undefined;

  preview.classList.toggle('unavailable', !available);
  drawCharacterGlyph(canvas, bitmap ?? null, table.rows, 10, true);
  title.textContent = `0x${hex}`;
  hexEl.textContent = `0x${hex}`;
  decEl.textContent = String(code);
  binEl.textContent = characterCodeBinary(code);
}

function ensureSelectedCharacterAvailable() {
  const table = currentCharacterTable();
  if (!table) return;
  if (table.glyphs[characterCodeHex(selectedCharacterCode)] !== undefined) return;

  const preferred = [0x41, 0x30, 0x20].find(
    (code) => table.glyphs[characterCodeHex(code)] !== undefined
  );
  selectedCharacterCode =
    preferred ??
    Object.keys(table.glyphs)
      .map((key) => parseInt(key, 16))
      .sort((a, b) => a - b)[0] ??
    0;
  tabbableCharacterCode = selectedCharacterCode;
}

function updateCharacterCellTabStops() {
  characterCellButtons.forEach((button, code) => {
    button.tabIndex = code === tabbableCharacterCode ? 0 : -1;
  });
}

function markSelectedCharacter() {
  characterCellButtons.forEach((button, code) => {
    button.classList.toggle('selected', code === selectedCharacterCode);
  });
}

function updateCharacterPdfViewer() {
  const family = CHARACTER_TABLE_FAMILIES[currentModelId];
  const viewer = document.getElementById('character-pdf-viewer');
  if (!family || !viewer) return;
  const url = `${family.pdf}#page=${currentPageIndex + 1}`;
  if (viewer.dataset.pdfUrl === url) return;
  viewer.dataset.pdfUrl = url;
  if (viewer.getAttribute('src')) {
    // Changing only the #page hash does not reliably reload the PDF viewer.
    viewer.src = 'about:blank';
    requestAnimationFrame(() => {
      if (viewer.dataset.pdfUrl === url) viewer.src = url;
    });
  } else {
    viewer.src = url;
  }
}

function updateCharacterTableControls() {
  const pageKeys = CHARACTER_TABLE_PAGE_KEYS[currentModelId] ?? [];

  document.querySelectorAll('.model-tab').forEach((button) => {
    const active = button.dataset.model === currentModelId;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });

  document.querySelectorAll('.page-tab').forEach((button, index) => {
    const active = index === currentPageIndex;
    const key = pageKeys[index];
    if (key) {
      button.dataset.i18n = key;
      button.textContent = translations[userLang][key];
    }
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });

  const tableMode = currentDisplayMode === 'table';
  const tableModeButton = document.getElementById('character-table-mode-table');
  const pdfModeButton = document.getElementById('character-table-mode-pdf');
  const tableView = document.getElementById('character-table-view');
  const pdfViewer = document.getElementById('character-pdf-viewer');
  const pagesGroup = document.querySelector('.character-table-pages');

  if (tableModeButton) {
    tableModeButton.classList.toggle('active', tableMode);
    tableModeButton.setAttribute('aria-pressed', String(tableMode));
  }
  if (pdfModeButton) {
    pdfModeButton.classList.toggle('active', !tableMode);
    pdfModeButton.setAttribute('aria-pressed', String(!tableMode));
  }
  if (pagesGroup) pagesGroup.hidden = !tableMode;
  if (tableView) tableView.hidden = !tableMode;
  if (pdfViewer) pdfViewer.hidden = tableMode;
  if (!tableMode) updateCharacterPdfViewer();
}

function animateCharacterContentView(direction = 'next') {
  const target =
    currentDisplayMode === 'pdf'
      ? document.getElementById('character-pdf-viewer')
      : document.getElementById('character-table-view');
  if (!target) return;
  target.classList.remove('slide-next', 'slide-prev');
  void target.offsetWidth;
  target.classList.add(direction === 'prev' ? 'slide-prev' : 'slide-next');
  target.addEventListener(
    'animationend',
    () => {
      target.classList.remove('slide-next', 'slide-prev');
    },
    { once: true }
  );
}

function applyCharacterTableSelection(direction = 'next') {
  const family = CHARACTER_TABLE_FAMILIES[currentModelId];
  if (!family) return;
  currentCharacterTableId = family.tables[currentPageIndex];
  updateCharacterTableControls();
  if (currentDisplayMode === 'table') renderCharacterTable();
  animateCharacterContentView(direction);
}

function setCharacterTableDisplayMode(mode) {
  if (mode === currentDisplayMode || (mode !== 'table' && mode !== 'pdf')) return;
  currentDisplayMode = mode;
  updateCharacterTableControls();
  if (mode === 'table') renderCharacterTable();
  animateCharacterContentView('next');
}

function renderCharacterTable() {
  const container = document.getElementById('character-table');
  const table = currentCharacterTable();
  if (!container || !table) return;

  ensureSelectedCharacterAvailable();
  characterCellButtons.clear();

  const tableEl = document.createElement('table');
  tableEl.className = 'character-table';
  tableEl.setAttribute('aria-label', translations[userLang].symbols_table);

  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  const corner = document.createElement('th');
  corner.scope = 'col';
  corner.className = 'character-table-corner';
  corner.setAttribute('aria-hidden', 'true');
  headRow.appendChild(corner);
  for (let col = 0; col < 16; col++) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = col.toString(16).toUpperCase();
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);
  tableEl.appendChild(thead);

  const tbody = document.createElement('tbody');
  for (let row = 0; row < 16; row++) {
    const tr = document.createElement('tr');
    const rowHeader = document.createElement('th');
    rowHeader.scope = 'row';
    rowHeader.textContent = row.toString(16).toUpperCase();
    tr.appendChild(rowHeader);

    for (let col = 0; col < 16; col++) {
      const code = (col << 4) | row;
      const hex = characterCodeHex(code);
      const bitmap = table.glyphs[hex];
      const available = bitmap !== undefined;

      const td = document.createElement('td');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'character-cell';
      if (!available) button.classList.add('unavailable');
      if (code === selectedCharacterCode) button.classList.add('selected');
      button.dataset.code = String(code);
      button.tabIndex = code === tabbableCharacterCode ? 0 : -1;
      const label = formatCharacterCellLabel(code, available);
      button.setAttribute('aria-label', label);
      button.title = label;
      if (!available) button.setAttribute('aria-disabled', 'true');

      const canvas = document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      if (available) drawCharacterGlyph(canvas, bitmap, table.rows, 4);
      else drawCharacterGlyph(canvas, null, table.rows, 4);
      button.appendChild(canvas);

      characterCellButtons.set(code, button);
      td.appendChild(button);
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  tableEl.appendChild(tbody);
  container.replaceChildren(tableEl);

  updateCharacterPreview(selectedCharacterCode);
}

function loadCharacterFromTable(bitmap, sourceRows) {
  if (animationInterval) stopAnimation();
  customchar = characterBitmapToEditorGrid(bitmap, sourceRows);
  updateAllPixels();
  onEditorContentChanged();
}

function setCharacterTablePanelOpen(open) {
  const panel = document.getElementById('character-table-panel');
  const button = document.getElementById('toggle-character-table-button');
  if (!panel || !button) return;
  panel.classList.toggle('open', open);
  panel.inert = !open;
  button.classList.toggle('open', open);
  button.setAttribute('aria-expanded', String(open));
  if (open) {
    button.setAttribute('data-status', 'active');
    button.textContent = translations[userLang].close;
  } else {
    button.removeAttribute('data-status');
    button.textContent = translations[userLang].symbols_table;
  }
}

// Redraw labels and canvases after a language or theme change.
function refreshCharacterTable() {
  if (!characterTableInitialized) return;
  const button = document.getElementById('toggle-character-table-button');
  if (button) {
    button.textContent = button.hasAttribute('data-status')
      ? translations[userLang].close
      : translations[userLang].symbols_table;
  }
  updateCharacterTableControls();
  if (currentDisplayMode === 'table') renderCharacterTable();
}

function initCharacterTable() {
  if (characterTableInitialized) return;
  const panel = document.getElementById('character-table-panel');
  const toggleButton = document.getElementById('toggle-character-table-button');
  const container = document.getElementById('character-table');
  if (!panel || !toggleButton || !container || typeof CHARACTER_TABLES === 'undefined') {
    return;
  }

  characterTableInitialized = true;

  toggleButton.addEventListener('click', () => {
    setCharacterTablePanelOpen(!panel.classList.contains('open'));
  });

  document.querySelectorAll('.model-tab').forEach((button) => {
    button.addEventListener('click', () => {
      const nextModel = button.dataset.model;
      if (!nextModel || nextModel === currentModelId) return;
      const modelIds = Object.keys(CHARACTER_TABLE_FAMILIES);
      const direction =
        modelIds.indexOf(nextModel) > modelIds.indexOf(currentModelId) ? 'next' : 'prev';
      currentModelId = nextModel;
      applyCharacterTableSelection(direction);
    });
  });

  document.querySelectorAll('.page-tab').forEach((button) => {
    button.addEventListener('click', () => {
      const nextPage = Number(button.dataset.page);
      if (!Number.isInteger(nextPage) || nextPage === currentPageIndex) return;
      const direction = nextPage > currentPageIndex ? 'next' : 'prev';
      currentPageIndex = nextPage;
      applyCharacterTableSelection(direction);
    });
  });

  document
    .getElementById('character-table-mode-table')
    ?.addEventListener('click', () => setCharacterTableDisplayMode('table'));
  document
    .getElementById('character-table-mode-pdf')
    ?.addEventListener('click', () => setCharacterTableDisplayMode('pdf'));

  container.addEventListener('pointerover', (event) => {
    const cell = event.target.closest?.('.character-cell');
    if (!cell || !container.contains(cell)) return;
    const code = Number(cell.dataset.code);
    if (code !== previewedCharacterCode) updateCharacterPreview(code);
  });

  container.addEventListener('pointerleave', () => {
    updateCharacterPreview(selectedCharacterCode);
  });

  container.addEventListener('focusin', (event) => {
    const cell = event.target.closest?.('.character-cell');
    if (!cell) return;
    const code = Number(cell.dataset.code);
    tabbableCharacterCode = code;
    updateCharacterCellTabStops();
    updateCharacterPreview(code);
  });

  container.addEventListener('click', (event) => {
    const cell = event.target.closest?.('.character-cell');
    if (!cell) return;
    const code = Number(cell.dataset.code);
    const table = currentCharacterTable();
    const hex = characterCodeHex(code);
    const bitmap = table.glyphs[hex];
    if (!bitmap) {
      updateCharacterPreview(code);
      return;
    }
    selectedCharacterCode = code;
    tabbableCharacterCode = code;
    markSelectedCharacter();
    updateCharacterCellTabStops();
    loadCharacterFromTable(bitmap, table.rows);
    updateCharacterPreview(code);
  });

  container.addEventListener('keydown', (event) => {
    const cell = event.target.closest?.('.character-cell');
    if (!cell) return;
    const code = Number(cell.dataset.code);
    const col = code >> 4;
    const row = code & 0x0f;
    let nextCol = col;
    let nextRow = row;

    switch (event.key) {
      case 'ArrowRight':
        nextCol = Math.min(15, col + 1);
        break;
      case 'ArrowLeft':
        nextCol = Math.max(0, col - 1);
        break;
      case 'ArrowDown':
        nextRow = Math.min(15, row + 1);
        break;
      case 'ArrowUp':
        nextRow = Math.max(0, row - 1);
        break;
      case 'Home':
        nextCol = 0;
        break;
      case 'End':
        nextCol = 15;
        break;
      default:
        return;
    }

    event.preventDefault();
    const nextButton = characterCellButtons.get((nextCol << 4) | nextRow);
    if (nextButton) nextButton.focus();
  });

  updateCharacterTableControls();
  renderCharacterTable();
}
