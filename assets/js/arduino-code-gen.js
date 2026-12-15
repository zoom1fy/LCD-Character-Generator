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
function frameArrayHeader(name) {
  return `byte ${name}[8] = {`;
}

// Массив кадра в том же виде, в каком он попадает в скетч
function formatFrameArray(name, frame) {
  const bytes = frame.map((row) => `0b${row.join('')}`);
  return `${frameArrayHeader(name)}\n  ${bytes.join(',\n  ')}\n};`;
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

  // Генерация определений пользовательских символов и констант (до 8 кадров)
  let customCharsDefs = '';
  let constDefs = '';
  frames.slice(0, 8).forEach((frame, i) => {
    customCharsDefs += `${formatFrameArray(`customChar${i}`, frame)}\n\n`;
    constDefs += `const char FRAME${i} = ${i};\n`;
  });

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

  // Формирование полного скетча Arduino
  const sketch = `#include <LiquidCrystal.h>

LiquidCrystal lcd(${rs}, ${en}, ${d4}, ${d5}, ${d6}, ${d7});

${constDefs}
${customCharsDefs}
void setup() {
  lcd.begin(${cols}, ${rows});
  ${frames
    .slice(0, 8)
    .map((_, i) => `lcd.createChar(FRAME${i}, customChar${i});`)
    .join('\n  ')}
}

int frameIndex = 0;
const int numFrames = ${Math.min(frames.length, 8)};
const int delayMs = 1000 / ${fps};

void loop() {
  lcd.setCursor(${colPos}, ${rowPos});
  lcd.write(${frames.length > 1 ? 'frameIndex' : 'FRAME0'});
  frameIndex = (frameIndex + 1) % numFrames;
  delay(delayMs);
}`;

  // Обновление элементов интерфейса
  const block = document.getElementById('codeArduino');
  block.textContent = sketch;
  hljs.highlightElement(block);
  document.getElementById('codeChar').value = customCharsDefs;
}

// Привязка обработчиков событий к полям ввода пинов
PIN_IDS.forEach((id) => {
  document.getElementById(id).addEventListener('input', (event) => {
    checkSpecialPins(event.target.value);
    generateOutput();
  });
});
