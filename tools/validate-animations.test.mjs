import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

import {
  validatePreset,
  validateCatalog,
  formatDiagnostic,
  TAGS,
  LIMITS,
} from './validate-animations.mjs';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(testDir, '..');
const animationsDir = path.join(repoRoot, 'animations');
const validatorScript = path.join(testDir, 'validate-animations.mjs');

/* ------------------------------------------------------------------ */
/* Fixtures and helpers                                                */
/* ------------------------------------------------------------------ */

const emptyFrame = () => Array.from({ length: LIMITS.frameRows }, () => Array(LIMITS.frameCols).fill(0));

/** Two visually different minimal 8x5 frames (never equal to each other). */
const frameA = () => {
  const frame = emptyFrame();
  frame[0] = [1, 1, 1, 1, 1];
  return frame;
};
const frameB = () => {
  const frame = emptyFrame();
  frame[7] = [1, 1, 1, 1, 1];
  return frame;
};

const validPreset = (overrides = {}) => ({
  schemaVersion: 1,
  id: 'test-preset',
  title: { en: 'Test Preset', ru: 'Тестовый пресет' },
  description: { en: 'A tiny preset used only in tests.', ru: 'Маленький пресет только для тестов.' },
  author: 'tester',
  tags: ['symbols'],
  frames: [frameA(), frameB()],
  ...overrides,
});

/** Validate a preset that is expected to be named after its id by default. */
const check = (preset, fileName = 'test-preset.json') => validatePreset(preset, { fileName });

const fields = (result) => result.errors.map((error) => error.field);
const hasErrorAt = (result, field) => result.errors.some((error) => error.field === field);
const hasMessage = (result, pattern) =>
  result.errors.some((error) => pattern.test(error.message) || pattern.test(formatDiagnostic(error)));

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'lcd-animations-test-'));
}

function writeJson(filePath, data) {
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

/**
 * Build a temporary catalog directory with a copy of the real schema.json,
 * the given preset files ({ "id.json": presetObjectOrRawString }) and an
 * optional index.json value or raw string.
 */
function makeCatalog({ presets = {}, index, schema } = {}) {
  const dir = makeTempDir();
  if (schema === undefined) {
    fs.copyFileSync(path.join(animationsDir, 'schema.json'), path.join(dir, 'schema.json'));
  } else if (typeof schema === 'string') {
    fs.writeFileSync(path.join(dir, 'schema.json'), schema, 'utf8');
  } else {
    writeJson(path.join(dir, 'schema.json'), schema);
  }
  for (const [fileName, value] of Object.entries(presets)) {
    if (typeof value === 'string') {
      fs.writeFileSync(path.join(dir, fileName), value, 'utf8');
    } else {
      writeJson(path.join(dir, fileName), value);
    }
  }
  if (index !== undefined) {
    if (typeof index === 'string') {
      fs.writeFileSync(path.join(dir, 'index.json'), index, 'utf8');
    } else {
      writeJson(path.join(dir, 'index.json'), index);
    }
  }
  return dir;
}

const presetNamed = (id, overrides = {}) => validPreset({ id, ...overrides });

/* ------------------------------------------------------------------ */
/* validatePreset                                                      */
/* ------------------------------------------------------------------ */

test('valid preset passes validation without errors or warnings', () => {
  const result = check(validPreset());
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);

  // Boundary values that must be accepted.
  const boundaries = check(validPreset({ tags: ['symbols', 'faces', 'tech'] }));
  assert.deepEqual(boundaries.errors, []);
  const fullEnglishTitle = check(validPreset({ title: { en: 'a'.repeat(60) } }));
  assert.deepEqual(fullEnglishTitle.errors, []);
});

test('presets do not define per-preset fps (shared LCD FPS is not part of the format)', () => {
  // Valid presets omit fps entirely.
  assert.deepEqual(check(validPreset()).errors, []);

  // Any explicit fps field is rejected as an unknown field.
  for (const fps of [0, 1, 4, 24, 25, 3.5, '4', null, true]) {
    const result = check(validPreset({ fps }));
    assert.ok(hasErrorAt(result, 'fps'), `expected unknown fps error for ${JSON.stringify(fps)}`);
    assert.match(result.errors[0].message, /unknown field/);
  }
});

test('frames must have exactly 8 rows of 5 values', () => {
  const tooFewRows = validPreset();
  tooFewRows.frames[0] = tooFewRows.frames[0].slice(0, 7);
  const shortResult = check(tooFewRows);
  assert.ok(hasErrorAt(shortResult, 'frames[0]'));
  assert.match(shortResult.errors[0].message, /exactly 8 rows/);

  const tooManyRows = validPreset();
  tooManyRows.frames[1].push([0, 0, 0, 0, 0]);
  const longResult = check(tooManyRows);
  assert.ok(hasErrorAt(longResult, 'frames[1]'));
  assert.match(longResult.errors[0].message, /exactly 8 rows/);

  const shortRow = validPreset();
  shortRow.frames[0][2] = [0, 0, 0, 0];
  const shortRowResult = check(shortRow);
  assert.ok(hasErrorAt(shortRowResult, 'frames[0][2]'));
  assert.match(shortRowResult.errors[0].message, /exactly 5 values/);

  const longRow = validPreset();
  longRow.frames[1][7] = [0, 0, 0, 0, 0, 0];
  const longRowResult = check(longRow);
  assert.ok(hasErrorAt(longRowResult, 'frames[1][7]'));
  assert.match(longRowResult.errors[0].message, /exactly 5 values/);

  const notAFrame = validPreset();
  notAFrame.frames[0] = 'not a frame';
  assert.ok(hasErrorAt(check(notAFrame), 'frames[0]'));

  const notARow = validPreset();
  notARow.frames[0][4] = 1;
  assert.ok(hasErrorAt(check(notARow), 'frames[0][4]'));
});

test('frame values must be the numbers 0 or 1, never booleans or other values', () => {
  const cases = [
    [true, 'frames[0][2][3]'],
    [false, 'frames[0][2][3]'],
    [2, 'frames[0][2][3]'],
    [-1, 'frames[0][2][3]'],
    [0.5, 'frames[0][2][3]'],
    ['1', 'frames[0][2][3]'],
    [null, 'frames[0][2][3]'],
  ];
  for (const [badValue, expectedField] of cases) {
    const preset = validPreset();
    preset.frames[0][2][3] = badValue;
    const result = check(preset);
    assert.ok(
      result.errors.some((error) => error.field === expectedField),
      `expected error at ${expectedField} for value ${JSON.stringify(badValue)}`,
    );
    assert.ok(hasMessage(result, /number 0 or 1/));
  }
});

test('frame count must be between 2 and 128 and duplicate adjacent frames only warn', () => {
  const oneFrame = check(validPreset({ frames: [frameA()] }));
  assert.ok(hasErrorAt(oneFrame, 'frames'));
  assert.match(oneFrame.errors[0].message, /between 2 and 128/);

  const manyFrames = check(
    validPreset({
      frames: Array.from({ length: 129 }, (_, i) => {
        const frame = emptyFrame();
        frame[0][i % 5] = 1;
        frame[1][(i + 1) % 5] = 1;
        return frame;
      }),
    }),
  );
  assert.ok(hasErrorAt(manyFrames, 'frames'));

  const duplicate = check(validPreset({ frames: [frameA(), frameA(), frameB()] }));
  assert.deepEqual(duplicate.errors, []);
  assert.equal(duplicate.warnings.length, 1);
  assert.equal(duplicate.warnings[0].field, 'frames[1]');
  assert.match(duplicate.warnings[0].message, /duplicate of previous frame/);

  // All frames identical: not an animation, even if frame values are valid.
  const identical = check(validPreset({ frames: [frameA(), frameA(), frameA()] }));
  assert.ok(hasErrorAt(identical, 'frames'));
  assert.ok(identical.errors.some((error) => /at least two distinct frames/.test(error.message)));
  assert.equal(identical.warnings.length, 2);

  // At least two distinct frames are enough; duplicate adjacent frames still only warn.
  const withPauses = check(validPreset({ frames: [frameA(), frameA(), frameB(), frameB()] }));
  assert.deepEqual(withPauses.errors, []);
  assert.equal(withPauses.warnings.length, 2);

  // Non-adjacent repeats are a normal loop and must not warn.
  const looping = check(validPreset({ frames: [frameA(), frameB(), frameA(), frameB()] }));
  assert.deepEqual(looping.errors, []);
  assert.deepEqual(looping.warnings, []);
});

test('id must match the file name and follow the id pattern', () => {
  const mismatch = validatePreset(validPreset(), { fileName: 'other-preset.json' });
  assert.ok(hasErrorAt(mismatch, 'id'));
  assert.ok(hasMessage(mismatch, /match the file name/));
  assert.ok(hasMessage(mismatch, /other-preset\.json/));

  for (const badId of ['BadId', 'with_underscore', 'a', 'a'.repeat(49), '-leading', 'trailing-', 'double--dash', '']) {
    const result = validatePreset(validPreset({ id: badId }), { fileName: `${badId}.json` });
    assert.ok(hasErrorAt(result, 'id'), `expected id error for ${JSON.stringify(badId)}`);
  }

  assert.ok(hasErrorAt(check(validPreset({ id: 42 })), 'id'));

  // Two-character id is the minimum and must be accepted.
  const twoChar = validatePreset(validPreset({ id: 'ab' }), { fileName: 'ab.json' });
  assert.deepEqual(twoChar.errors, []);
});

test('title and description require en and valid locale keys and lengths', () => {
  const titleNoEn = check(validPreset({ title: { ru: 'Только русский' } }));
  assert.ok(hasErrorAt(titleNoEn, 'title.en'));
  assert.match(titleNoEn.errors[0].message, /required/);

  const descNoEn = check(validPreset({ description: { ru: 'Только русский' } }));
  assert.ok(hasErrorAt(descNoEn, 'description.en'));

  const badKey = check(validPreset({ title: { en: 'Ok', EN: 'Bad key' } }));
  assert.ok(hasErrorAt(badKey, 'title.EN'));
  assert.match(badKey.errors[0].message, /invalid locale key/);

  // Extended locale keys are allowed when formatted as xx-YY.
  const regionLocale = check(validPreset({ title: { en: 'Test', 'pt-BR': 'Teste' } }));
  assert.deepEqual(regionLocale.errors, []);

  assert.ok(hasErrorAt(check(validPreset({ title: { en: 123 } })), 'title.en'));
  assert.ok(hasErrorAt(check(validPreset({ title: { en: '   ' } })), 'title.en'));
  assert.ok(hasErrorAt(check(validPreset({ description: { en: '' } })), 'description.en'));

  const longTitle = check(validPreset({ title: { en: 'a'.repeat(61) } }));
  assert.ok(hasErrorAt(longTitle, 'title.en'));
  assert.match(longTitle.errors[0].message, /at most 60/);

  const longDescription = check(validPreset({ description: { en: 'a'.repeat(281) } }));
  assert.ok(hasErrorAt(longDescription, 'description.en'));
  assert.match(longDescription.errors[0].message, /at most 280/);

  // Exactly at the limit is accepted.
  const atLimit = check(
    validPreset({
      title: { en: 'a'.repeat(60) },
      description: { en: 'b'.repeat(280) },
    }),
  );
  assert.deepEqual(atLimit.errors, []);

  // Like JSON Schema maxLength, the raw string counts (including padding),
  // and length is measured in Unicode code points, not UTF-16 units.
  const paddedTitle = check(validPreset({ title: { en: ` ${'a'.repeat(60)} ` } }));
  assert.ok(hasErrorAt(paddedTitle, 'title.en'));
  assert.match(paddedTitle.errors[0].message, /at most 60/);

  const emojiTitle = check(validPreset({ title: { en: '😀'.repeat(60) } }));
  assert.deepEqual(emojiTitle.errors, []);

  assert.ok(hasErrorAt(check(validPreset({ title: 'Test' })), 'title'));
  assert.ok(hasErrorAt(check(validPreset({ description: [] })), 'description'));
});

test('author must be a non-empty string of at most 60 characters', () => {
  assert.ok(hasErrorAt(check(validPreset({ author: '' })), 'author'));
  assert.ok(hasErrorAt(check(validPreset({ author: '   ' })), 'author'));
  assert.ok(hasErrorAt(check(validPreset({ author: 123 })), 'author'));
  assert.ok(hasErrorAt(check(validPreset({ author: 'a'.repeat(61) })), 'author'));

  const longest = check(validPreset({ author: 'a'.repeat(60) }));
  assert.deepEqual(longest.errors, []);

  // Padding counts toward the raw length, Unicode code points are counted as 1.
  const paddedAuthor = check(validPreset({ author: `${'a'.repeat(60)} ` }));
  assert.ok(hasErrorAt(paddedAuthor, 'author'));
  assert.match(paddedAuthor.errors[0].message, /at most 60/);

  const emojiAuthor = check(validPreset({ author: '😀'.repeat(60) }));
  assert.deepEqual(emojiAuthor.errors, []);
});

test('metadata rejects HTML injection, control characters and invisible/bidi text', () => {
  // HTML / script injection attempts are rejected in every metadata field.
  const htmlCases = [
    ['title', { title: { en: '<script>alert(1)</script>' } }, 'title.en'],
    ['description', { description: { en: 'Hello <img src=x onerror=alert(1)>' } }, 'description.en'],
    ['author', { author: 'zoom1fy<script>' }, 'author'],
  ];
  for (const [name, overrides, field] of htmlCases) {
    const result = check(validPreset(overrides));
    assert.ok(hasErrorAt(result, field), `${name}: expected an error at ${field}`);
    assert.ok(
      result.errors.some((error) => error.field === field && /angle brackets/.test(error.message)),
      `${name}: expected angle-bracket message`,
    );
  }

  // Control characters (including NUL and newlines) are rejected.
  for (const bad of ['bad\u0000name', 'line\nbreak', 'tab\there', 'del\u007Fchar']) {
    const result = check(validPreset({ author: bad }));
    assert.ok(hasErrorAt(result, 'author'), `expected control-character error for ${JSON.stringify(bad)}`);
    assert.ok(result.errors.some((error) => /control characters/.test(error.message)));
  }

  // Zero-width, bidi override and line/paragraph separator characters are rejected.
  for (const bad of ['zero\u200Bwidth', 'bidi\u202Eoverride', 'sep\u2028arator', 'bom\uFEFF']) {
    const result = check(validPreset({ title: { en: `Safe ${bad}` } }));
    assert.ok(hasErrorAt(result, 'title.en'), `expected invisible-character error for ${JSON.stringify(bad)}`);
    assert.ok(result.errors.some((error) => /invisible or bidirectional/.test(error.message)));
  }

  // Ordinary punctuation, ampersands, braces, emoji and Cyrillic are still allowed;
  // the UI renders metadata via textContent, so these characters are harmless.
  const safe = check(
    validPreset({
      title: { en: 'Tom & Jerry: "Hi" {0} $& 😀' },
      description: { en: '100% safe: a < b is not allowed, but quotes \' and & are fine.' },
      author: 'Иван 😀',
    }),
  );
  // The description intentionally contains "<" as a negative control.
  assert.ok(hasErrorAt(safe, 'description.en'));

  const safeText = check(
    validPreset({
      title: { en: 'Tom & Jerry: "Hi" {0} $& 😀' },
      description: { en: '100% safe quotes \' and ampersand & braces {1} emoji 😀.' },
      author: 'Иван 😀',
    }),
  );
  assert.deepEqual(safeText.errors, []);
});

test('tags must be 1-3 unique values from the fixed list', () => {
  const unknown = check(validPreset({ tags: ['unknown'] }));
  assert.ok(hasErrorAt(unknown, 'tags[0]'));
  assert.match(unknown.errors[0].message, /unknown tag "unknown"/);

  const mixed = check(validPreset({ tags: ['tech', 'space'] }));
  assert.ok(hasErrorAt(mixed, 'tags[1]'));

  const duplicate = check(validPreset({ tags: ['tech', 'tech'] }));
  assert.ok(hasErrorAt(duplicate, 'tags[1]'));
  assert.match(duplicate.errors[0].message, /duplicate tag/);

  assert.ok(hasErrorAt(check(validPreset({ tags: [] })), 'tags'));
  assert.ok(hasErrorAt(check(validPreset({ tags: ['tech', 'motion', 'nature', 'food'] })), 'tags'));
  assert.ok(hasErrorAt(check(validPreset({ tags: 'tech' })), 'tags'));
  assert.ok(hasErrorAt(check(validPreset({ tags: [42] })), 'tags[0]'));

  // Every tag from the documented list is accepted.
  for (const tag of TAGS) {
    const result = check(validPreset({ tags: [tag] }));
    assert.deepEqual(result.errors, [], `tag ${tag} should be valid`);
  }
});

test('extra fields and wrong schemaVersion are rejected', () => {
  const extra = check(validPreset({ extra: true }));
  assert.ok(hasErrorAt(extra, 'extra'));
  assert.match(extra.errors[0].message, /unknown field/);

  const extraNested = validPreset();
  extraNested.title.extra = 'not allowed';
  const extraNestedResult = check(extraNested);
  assert.ok(hasErrorAt(extraNestedResult, 'title.extra'));

  for (const schemaVersion of [2, 0, '1', null, undefined]) {
    const result = check(validPreset({ schemaVersion }));
    assert.ok(hasErrorAt(result, 'schemaVersion'), `expected schemaVersion error for ${JSON.stringify(schemaVersion)}`);
  }
});

test('non-object preset values fail with a clear message and file label', () => {
  for (const value of [null, [], 'preset', 42]) {
    const result = validatePreset(value, { file: 'animations/bad.json' });
    assert.equal(result.errors.length, 1);
    assert.equal(result.errors[0].file, 'animations/bad.json');
    assert.equal(result.errors[0].field, '');
    assert.match(result.errors[0].message, /JSON object/);
  }
});

test('diagnostics carry the file and field path and format clearly', () => {
  const result = validatePreset(validPreset({ fps: 99 }), {
    fileName: 'test-preset.json',
    file: 'animations/test-preset.json',
  });
  assert.equal(result.errors.length, 1);
  assert.equal(result.errors[0].file, 'animations/test-preset.json');
  assert.equal(result.errors[0].field, 'fps');
  assert.equal(
    formatDiagnostic(result.errors[0]),
    `animations/test-preset.json: fps: ${result.errors[0].message}`,
  );
  assert.equal(formatDiagnostic({ file: 'animations/index.json', field: '', message: 'boom' }), 'animations/index.json: boom');
  assert.deepEqual(fields(result), ['fps']);
});

/* ------------------------------------------------------------------ */
/* validateCatalog and the index manifest                              */
/* ------------------------------------------------------------------ */

test('repository catalog is valid and every preset file is indexed', () => {
  const result = validateCatalog(animationsDir);
  assert.deepEqual(result.errors, []);

  const presetFileIds = fs
    .readdirSync(animationsDir)
    .filter((name) => name.endsWith('.json') && name !== 'schema.json' && name !== 'index.json')
    .map((name) => name.replace(/\.json$/, ''))
    .sort();

  assert.equal(result.stats.presets, presetFileIds.length);
  assert.deepEqual(result.presets.map((preset) => preset.id).sort(), presetFileIds);
  assert.equal(result.updated, false);
  assert.equal(result.index, null);

  // The 12 documented seed presets must exist.
  const seeds = [
    'battery-charging',
    'coffee-steam',
    'ghost',
    'heartbeat',
    'hourglass',
    'ocean-wave',
    'rain-cloud',
    'rocket-launch',
    'smiley-wink',
    'space-invader',
    'spinner',
    'twinkling-star',
  ];
  for (const seed of seeds) {
    assert.ok(presetFileIds.includes(seed), `missing seed preset ${seed}`);
  }

  // Stats must add up.
  assert.equal(
    result.stats.frames,
    result.presets.reduce((sum, preset) => sum + preset.frames, 0),
  );
  assert.equal(
    result.stats.bytes,
    result.presets.reduce((sum, preset) => sum + preset.bytes, 0),
  );
});

test('catalog reports missing preset ids and unknown manifest entries', () => {
  const dir = makeCatalog({
    presets: {
      'alpha.json': presetNamed('alpha'),
      'beta.json': presetNamed('beta'),
    },
    index: { schemaVersion: 1, presets: ['alpha', 'beta', 'ghost'] },
  });
  try {
    const result = validateCatalog(dir, { displayDir: 'animations' });
    assert.ok(hasErrorAt(result, 'presets[2]'));
    assert.ok(hasMessage(result, /unknown preset id "ghost"/));
    assert.ok(result.errors.every((error) => error.file.startsWith('animations/')));

    const missingDir = makeCatalog({
      presets: {
        'alpha.json': presetNamed('alpha'),
        'beta.json': presetNamed('beta'),
      },
      index: { schemaVersion: 1, presets: ['alpha'] },
    });
    try {
      const missing = validateCatalog(missingDir, { displayDir: 'animations' });
      assert.ok(hasErrorAt(missing, 'presets'));
      assert.ok(hasMessage(missing, /missing preset id "beta"/));
      assert.ok(hasMessage(missing, /--update-index/));
    } finally {
      fs.rmSync(missingDir, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('catalog reports unsorted, duplicated and malformed manifests', () => {
  const unsortedDir = makeCatalog({
    presets: {
      'alpha.json': presetNamed('alpha'),
      'beta.json': presetNamed('beta'),
    },
    index: { schemaVersion: 1, presets: ['beta', 'alpha'] },
  });
  try {
    const result = validateCatalog(unsortedDir, { displayDir: 'animations' });
    assert.ok(hasErrorAt(result, 'presets[1]'));
    assert.ok(hasMessage(result, /sorted alphabetically/));
    assert.ok(hasMessage(result, /--update-index/));
  } finally {
    fs.rmSync(unsortedDir, { recursive: true, force: true });
  }

  const duplicateDir = makeCatalog({
    presets: {
      'alpha.json': presetNamed('alpha'),
      'beta.json': presetNamed('beta'),
    },
    index: { schemaVersion: 1, presets: ['alpha', 'alpha', 'beta'] },
  });
  try {
    const result = validateCatalog(duplicateDir);
    assert.ok(hasErrorAt(result, 'presets[1]'));
    assert.ok(hasMessage(result, /duplicate preset id "alpha"/));
  } finally {
    fs.rmSync(duplicateDir, { recursive: true, force: true });
  }

  const badVersionDir = makeCatalog({
    presets: { 'alpha.json': presetNamed('alpha') },
    index: { schemaVersion: 2, presets: ['alpha'] },
  });
  try {
    const result = validateCatalog(badVersionDir);
    assert.ok(hasErrorAt(result, 'schemaVersion'));
  } finally {
    fs.rmSync(badVersionDir, { recursive: true, force: true });
  }

  const badIndexJsonDir = makeCatalog({
    presets: { 'alpha.json': presetNamed('alpha') },
    index: '{ not valid json',
  });
  try {
    const result = validateCatalog(badIndexJsonDir, { displayDir: 'animations' });
    assert.ok(result.errors.some((error) => error.file === 'animations/index.json'));
    assert.ok(hasMessage(result, /invalid JSON/));
  } finally {
    fs.rmSync(badIndexJsonDir, { recursive: true, force: true });
  }

  const noIndexDir = makeCatalog({ presets: { 'alpha.json': presetNamed('alpha') } });
  try {
    const result = validateCatalog(noIndexDir, { displayDir: 'animations' });
    assert.ok(result.errors.some((error) => error.file === 'animations/index.json'));
  } finally {
    fs.rmSync(noIndexDir, { recursive: true, force: true });
  }
});

test('catalog rejects unknown manifest fields and unexpected files or folders', () => {
  const manifestDir = makeCatalog({
    presets: { 'alpha.json': presetNamed('alpha') },
    index: { schemaVersion: 1, presets: ['alpha'], extra: true },
  });
  try {
    const result = validateCatalog(manifestDir, { displayDir: 'animations' });
    assert.ok(hasErrorAt(result, 'extra'));
    assert.ok(result.errors.some((error) => error.field === 'extra' && /unknown field/.test(error.message)));
  } finally {
    fs.rmSync(manifestDir, { recursive: true, force: true });
  }

  const dir = makeCatalog({
    presets: { 'alpha.json': presetNamed('alpha') },
    index: { schemaVersion: 1, presets: ['alpha'] },
  });
  try {
    // README.md is allowed in the catalog root.
    fs.writeFileSync(path.join(dir, 'README.md'), '# Catalog\n', 'utf8');
    assert.deepEqual(validateCatalog(dir).errors, []);

    // Arbitrary files (for example scripts or HTML) must not sneak in via a PR.
    fs.writeFileSync(path.join(dir, 'evil.js'), 'alert(1);\n', 'utf8');
    const badFile = validateCatalog(dir, { displayDir: 'animations' });
    assert.ok(
      badFile.errors.some(
        (error) => error.file === 'animations/evil.js' && /unexpected file/.test(error.message),
      ),
    );
    fs.rmSync(path.join(dir, 'evil.js'));

    // Subdirectories are not part of the flat catalog format either.
    fs.mkdirSync(path.join(dir, 'assets'));
    fs.writeFileSync(path.join(dir, 'assets', 'x.txt'), 'x', 'utf8');
    const badDir = validateCatalog(dir, { displayDir: 'animations' });
    assert.ok(
      badDir.errors.some(
        (error) => error.file === 'animations/assets' && /unexpected directory/.test(error.message),
      ),
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('catalog reports invalid preset files, broken JSON and schema problems', () => {
  const dir = makeCatalog({
    presets: {
      'good.json': presetNamed('good'),
      'broken.json': '{ "schemaVersion": 1,',
      'wrong.json': presetNamed('wrong', { tags: [] }),
      'array.json': '[]',
    },
    index: { schemaVersion: 1, presets: ['good', 'broken', 'wrong', 'array'] },
  });
  try {
    const result = validateCatalog(dir, { displayDir: 'animations' });
    assert.ok(result.errors.some((error) => error.file === 'animations/broken.json' && /invalid JSON/.test(error.message)));
    assert.ok(result.errors.some((error) => error.file === 'animations/wrong.json' && error.field === 'tags'));
    assert.ok(result.errors.some((error) => error.file === 'animations/array.json' && /JSON object/.test(error.message)));
    // Only the valid preset counts toward stats.
    assert.equal(result.stats.presets, 1);
    assert.deepEqual(result.presets.map((preset) => preset.id), ['good']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  const badSchemaDir = makeCatalog({
    schema: '{ nope',
    presets: { 'alpha.json': presetNamed('alpha') },
    index: { schemaVersion: 1, presets: ['alpha'] },
  });
  try {
    const result = validateCatalog(badSchemaDir, { displayDir: 'animations' });
    assert.ok(result.errors.some((error) => error.file === 'animations/schema.json' && /invalid JSON/.test(error.message)));
  } finally {
    fs.rmSync(badSchemaDir, { recursive: true, force: true });
  }

  const missingDir = path.join(makeTempDir(), 'does-not-exist');
  const missingResult = validateCatalog(missingDir);
  assert.ok(missingResult.errors.length > 0);
  assert.match(missingResult.errors[0].message, /cannot read animations directory/);
});

test('--update-index option writes a sorted manifest in a temporary catalog', () => {
  const dir = makeCatalog({
    presets: {
      // Insertion order is deliberately unsorted; the ids are chosen so that
      // sorting file names with ".json" differs from sorting bare ids
      // ("ab-cd.json" < "ab.json" because "-" < ".", but "ab" < "ab-cd").
      'ab-cd.json': presetNamed('ab-cd'),
      'ab.json': presetNamed('ab'),
      'zeta.json': presetNamed('zeta'),
    },
    index: { schemaVersion: 1, presets: [] },
  });
  try {
    const result = validateCatalog(dir, { updateIndex: true, displayDir: 'animations' });
    assert.deepEqual(result.errors, []);
    assert.equal(result.updated, true);
    assert.deepEqual(result.index, { schemaVersion: 1, presets: ['ab', 'ab-cd', 'zeta'] });

    const raw = fs.readFileSync(path.join(dir, 'index.json'), 'utf8');
    assert.ok(raw.endsWith('\n'));
    assert.deepEqual(JSON.parse(raw), { schemaVersion: 1, presets: ['ab', 'ab-cd', 'zeta'] });

    // The updated catalog now validates in normal mode as well.
    const recheck = validateCatalog(dir, { displayDir: 'animations' });
    assert.deepEqual(recheck.errors, []);
    assert.equal(recheck.updated, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('updateIndex creates index.json when it is missing', () => {
  const dir = makeCatalog({
    presets: {
      'beta.json': presetNamed('beta'),
      'alpha.json': presetNamed('alpha'),
    },
  });
  try {
    const result = validateCatalog(dir, { updateIndex: true });
    assert.deepEqual(result.errors, []);
    assert.equal(result.updated, true);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')), {
      schemaVersion: 1,
      presets: ['alpha', 'beta'],
    });
    const recheck = validateCatalog(dir);
    assert.deepEqual(recheck.errors, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('updateIndex leaves index.json untouched when any preset is invalid', () => {
  const staleIndex = '{"schemaVersion":1,"presets":["beta","alpha"]}\n';
  const dir = makeCatalog({
    presets: {
      'alpha.json': presetNamed('alpha'),
      'beta.json': presetNamed('beta', { tags: [] }),
    },
    index: staleIndex,
  });
  try {
    const before = fs.readFileSync(path.join(dir, 'index.json'), 'utf8');
    const result = validateCatalog(dir, { updateIndex: true, displayDir: 'animations' });
    assert.equal(result.updated, false);
    assert.equal(result.index, null);
    assert.ok(hasErrorAt(result, 'tags'));
    assert.ok(result.errors.some((error) => error.file === 'animations/beta.json' && error.field === 'tags'));
    assert.equal(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'), before);
    assert.equal(before, staleIndex);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('updateIndex refuses to write when a preset id does not match its file name', () => {
  const dir = makeCatalog({
    presets: {
      'alpha.json': presetNamed('alpha'),
      'mismatch.json': presetNamed('different-id'),
    },
  });
  try {
    const result = validateCatalog(dir, { updateIndex: true, displayDir: 'animations' });
    assert.equal(result.updated, false);
    assert.ok(result.errors.some((error) => error.file === 'animations/mismatch.json' && error.field === 'id'));
    assert.equal(fs.existsSync(path.join(dir, 'index.json')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/* ------------------------------------------------------------------ */
/* CLI                                                                 */
/* ------------------------------------------------------------------ */

test('CLI runs directly, validates the repository and exits with code 0', () => {
  const run = spawnSync(process.execPath, [validatorScript], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  assert.equal(run.status, 0, `stderr: ${run.stderr}`);
  assert.match(run.stdout, /Validated \d+ presets? \(\d+ frames?, \d+ bytes\)\./);
  assert.match(run.stdout, /schema\.json and index\.json are valid and in sync/);
});

test('CLI rejects unknown arguments with exit code 1', () => {
  const run = spawnSync(process.execPath, [validatorScript, '--bogus'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /Unknown argument: --bogus/);
});
