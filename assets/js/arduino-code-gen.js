// Список полей ввода пинов
const PIN_IDS = ['RSPin', 'EnablePin', 'D4Pin', 'D5Pin', 'D6Pin', 'D7Pin'];

// Функция для проверки "особых" пинов
function checkSpecialPins(pinValue) {
  const specialPins = [0, 1]; // Пины, используемые для Serial на Arduino Uno
  const pinNumber = parseInt(pinValue, 10);
  if (specialPins.includes(pinNumber)) {
    showWarningAlert(`pin_warning_${pinNumber}`);
  }
}

// Первая строка объявления массива кадра — общий формат для скетча и проекции
function frameArrayHeader(name, progmem = false) {
  return progmem ? `const byte ${name}[8] PROGMEM = {` : `byte ${name}[8] = {`;
}

// Массив кадра в том же виде, в каком он попадает в скетч
function formatFrameArray(name, frame, progmem = false) {
  const bytes = frame.map((row) => `0b${row.join('')}`);
  return `${frameArrayHeader(name, progmem)}\n  ${bytes.join(',\n  ')}\n};`;
}

// Функция генерации кода Arduino
function generateOutput() {
  const frames = cellAnimations[currentCellIndex] || [];

  // Проверка на наличие кадров
  if (frames.length === 0) {
    document.getElementById('codeChar').value = translations[userLang].noFrameMes;
    document.getElementById('codeArduino').textContent = translations[userLang].no_animation_comment;
    return;
  }

  // Кадры хранятся отдельными массивами, а по ним ходит массив указателей
  const framesDefs = frames
    .map((frame, i) => formatFrameArray(`frame${i}`, frame, progmemEnabled))
    .join('\n\n');
  const framePointers = frames.map((_, i) => `frame${i}`).join(', ');

  // Получение размеров LCD из текущей конфигурации
  const [colsStr, rowsStr] = currentConfig.split('x');
  const cols = parseInt(colsStr);
  const rows = parseInt(rowsStr);

  // Вычисление позиции текущей ячейки
  const rowPos = Math.floor(currentCellIndex / cols);
  const colPos = currentCellIndex % cols;

  // Получение значений пинов из полей ввода
  const rs = document.getElementById('RSPin').value;
  const en = document.getElementById('EnablePin').value;
  const d4 = document.getElementById('D4Pin').value;
  const d5 = document.getElementById('D5Pin').value;
  const d6 = document.getElementById('D6Pin').value;
  const d7 = document.getElementById('D7Pin').value;

  // Вариант с PROGMEM: кадры лежат во flash, а перед createChar() копируются в RAM
  const frameStorage = progmemEnabled
    ? `const byte* const frames[] PROGMEM = { ${framePointers} };
const int frameCount = sizeof(frames) / sizeof(frames[0]);`
    : `byte* frames[] = { ${framePointers} };
const int frameCount = sizeof(frames) / sizeof(frames[0]);`;
  const frameLoop = progmemEnabled
    ? `  memcpy_P(frameBuffer, (PGM_P)pgm_read_word(&frames[frameIndex]), sizeof(frameBuffer));
  lcd.createChar(SLOT, frameBuffer);`
    : `  lcd.createChar(SLOT, frames[frameIndex]);`;
  const frameBufferDecl = progmemEnabled ? 'byte frameBuffer[8];\n' : '';
  const storageHint = progmemEnabled
    ? ''
    : `
// Tip: to save RAM, add PROGMEM to the frame arrays
// and copy each frame with memcpy_P() before lcd.createChar().`;

  // Формирование полного скетча Arduino: один слот CGRAM перезаписывается каждым кадром
  const sketch = `#include <LiquidCrystal.h>

LiquidCrystal lcd(${rs}, ${en}, ${d4}, ${d5}, ${d6}, ${d7});

const byte SLOT = 0;
${storageHint}
${framesDefs}

${frameStorage}

void setup() {
  lcd.begin(${cols}, ${rows});
}

int frameIndex = 0;
const int delayMs = 1000 / ${fps};
${frameBufferDecl}
void loop() {
${frameLoop}
  lcd.setCursor(${colPos}, ${rowPos});
  lcd.write(SLOT);
  frameIndex = (frameIndex + 1) % frameCount;
  delay(delayMs);
}`;

  // Обновление элементов интерфейса
  const block = document.getElementById('codeArduino');
  block.textContent = sketch;
  hljs.highlightElement(block);
  document.getElementById('codeChar').value = framesDefs;
}

// Привязка обработчиков событий к полям ввода пинов
PIN_IDS.forEach((id) => {
  document.getElementById(id).addEventListener('input', (event) => {
    checkSpecialPins(event.target.value);
    generateOutput();
  });
});
