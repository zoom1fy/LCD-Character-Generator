#!/usr/bin/env node
/**
 * Validator for the animations/ preset catalog.
 *
 * Usage:
 *   node tools/validate-animations.mjs
 *   node tools/validate-animations.mjs --update-index
 *
 * No external dependencies. The module exports the validation functions so
 * tests can run them against temporary directories; the CLI only runs when
 * this file is invoked directly.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCHEMA_VERSION = 1;
export const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const LOCALE_KEY_PATTERN = /^[a-z]{2}(?:-[A-Za-z]{2})?$/;
export const TAGS = Object.freeze([
  'symbols',
  'faces',
  'tech',
  'motion',
  'weather',
  'nature',
  'food',
  'holiday',
]);

export const LIMITS = Object.freeze({
  idMinLength: 2,
  idMaxLength: 48,
  titleMaxLength: 60,
  descriptionMaxLength: 280,
  authorMaxLength: 60,
  tagsMin: 1,
  tagsMax: 3,
  framesMin: 2,
  framesMax: 128,
  frameRows: 8,
  frameCols: 5,
});

const ALLOWED_PRESET_FIELDS = new Set([
  'schemaVersion',
  'id',
  'title',
  'description',
  'author',
  'tags',
  'frames',
]);

const SCHEMA_FILE = 'schema.json';
const INDEX_FILE = 'index.json';

// Защита метаданных от инъекций и невидимых символов. Текст в UI и так
// вставляется только через textContent, но CI дополнительно не пропускает
// HTML-теги, управляющие символы и bidi/zero-width подмены.
const UNSAFE_HTML_PATTERN = /[<>]/;
const UNSAFE_CONTROL_PATTERN = /[\u0000-\u001F\u007F-\u009F]/;
const UNSAFE_INVISIBLE_PATTERN = /[\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/;
const ALLOWED_MANIFEST_FIELDS = new Set(['schemaVersion', 'presets']);
const ALLOWED_CATALOG_FILES = new Set(['README.md', SCHEMA_FILE, INDEX_FILE]);

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function describeValue(value) {
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) return String(value);
  if (Array.isArray(value)) return `array(${value.length})`;
  return 'object';
}

function isValidId(value) {
  return (
    typeof value === 'string' &&
    value.length >= LIMITS.idMinLength &&
    value.length <= LIMITS.idMaxLength &&
    ID_PATTERN.test(value)
  );
}

function makeDiag(file, field, message) {
  return { file, field, message };
}

function describeError(err) {
  return err instanceof SyntaxError ? `invalid JSON: ${err.message}` : `cannot read file: ${err.message}`;
}

function parseJson(text) {
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  return JSON.parse(clean);
}

function framesEqual(a, b) {
  for (let r = 0; r < LIMITS.frameRows; r++) {
    for (let c = 0; c < LIMITS.frameCols; c++) {
      if (a[r][c] !== b[r][c]) return false;
    }
  }
  return true;
}

// JSON Schema maxLength считает Unicode code points, а не UTF-16 единицы.
function codePointLength(text) {
  return Array.from(text).length;
}

// Проверяет пользовательский текст метаданных на HTML-инъекции, управляющие
// и невидимые bidi/zero-width символы.
function validateMetadataText(text, fieldPath, push) {
  if (UNSAFE_HTML_PATTERN.test(text)) {
    push(fieldPath, 'must not contain HTML angle brackets "<" or ">"');
  }
  if (UNSAFE_CONTROL_PATTERN.test(text)) {
    push(fieldPath, 'must not contain control characters');
  }
  if (UNSAFE_INVISIBLE_PATTERN.test(text)) {
    push(fieldPath, 'must not contain invisible or bidirectional formatting characters');
  }
}

/* ------------------------------------------------------------------ */
/* Preset validation                                                   */
/* ------------------------------------------------------------------ */

/**
 * Validate a localized string map (title or description).
 * @param {unknown} value
 * @param {'title'|'description'} field
 */
function validateLocalized(value, field, maxLength, push) {
  if (!isPlainObject(value)) {
    push(field, `must be an object mapping locale keys (for example "en", "ru") to strings (got ${describeValue(value)})`);
    return;
  }

  for (const key of Object.keys(value)) {
    const fieldPath = `${field}.${key}`;
    if (!LOCALE_KEY_PATTERN.test(key)) {
      push(fieldPath, `invalid locale key "${key}" (must match ${LOCALE_KEY_PATTERN})`);
      continue;
    }
    const text = value[key];
    if (typeof text !== 'string') {
      push(fieldPath, `must be a string (got ${describeValue(text)})`);
      continue;
    }
    const trimmed = text.trim();
    if (trimmed.length === 0) {
      push(fieldPath, 'must not be empty');
      continue;
    }
    validateMetadataText(text, fieldPath, push);
    // Как и JSON Schema, проверяем длину исходной строки (с учётом
    // окружающих пробелов), чтобы правила схемы и валидатора совпадали.
    const rawLength = codePointLength(text);
    if (rawLength > maxLength) {
      push(fieldPath, `must be at most ${maxLength} characters long (got ${rawLength})`);
    }
  }

  if (!Object.prototype.hasOwnProperty.call(value, 'en')) {
    push(`${field}.en`, 'is required (English translation is mandatory)');
  }
}

/**
 * Validate a preset object against the catalog rules from docs/animation-presets-spec.md.
 *
 * @param {unknown} preset Parsed JSON value.
 * @param {{ fileName?: string, file?: string }} [options]
 *   fileName - preset file name (e.g. "heartbeat.json"); when given, the id must match it.
 *   file - label used in diagnostics (defaults to fileName or "preset.json").
 * @returns {{ errors: Array<{file: string, field: string, message: string}>, warnings: Array<{file: string, field: string, message: string}> }}
 */
export function validatePreset(preset, options = {}) {
  const file = options.file ?? (options.fileName ? String(options.fileName) : 'preset.json');
  const fileName = options.fileName;
  const errors = [];
  const warnings = [];
  const push = (field, message) => errors.push(makeDiag(file, field, message));

  if (!isPlainObject(preset)) {
    push('', `preset must be a JSON object (got ${describeValue(preset)})`);
    return { errors, warnings };
  }

  // Unknown / extra fields are forbidden.
  for (const key of Object.keys(preset)) {
    if (!ALLOWED_PRESET_FIELDS.has(key)) {
      push(key, 'unknown field is not allowed');
    }
  }

  // schemaVersion
  if (preset.schemaVersion !== SCHEMA_VERSION) {
    push('schemaVersion', `must be exactly ${SCHEMA_VERSION} (got ${describeValue(preset.schemaVersion)})`);
  }

  // id (+ match with file name)
  if (typeof preset.id !== 'string') {
    push('id', `must be a string (got ${describeValue(preset.id)})`);
  } else {
    if (!isValidId(preset.id)) {
      push(
        'id',
        `must match ${ID_PATTERN} and be ${LIMITS.idMinLength}-${LIMITS.idMaxLength} characters long (got ${JSON.stringify(preset.id)})`,
      );
    }
    if (typeof fileName === 'string' && fileName.length > 0) {
      const expectedId = path.basename(fileName).replace(/\.json$/i, '');
      if (preset.id !== expectedId) {
        push('id', `must match the file name "${expectedId}.json" (got "${preset.id}")`);
      }
    }
  }

  // title / description
  validateLocalized(preset.title, 'title', LIMITS.titleMaxLength, push);
  validateLocalized(preset.description, 'description', LIMITS.descriptionMaxLength, push);

  // author
  if (typeof preset.author !== 'string') {
    push('author', `must be a non-empty string (got ${describeValue(preset.author)})`);
  } else {
    const trimmed = preset.author.trim();
    if (trimmed.length === 0) {
      push('author', 'must not be empty');
    } else {
      validateMetadataText(preset.author, 'author', push);
      if (codePointLength(preset.author) > LIMITS.authorMaxLength) {
        push(
          'author',
          `must be at most ${LIMITS.authorMaxLength} characters long (got ${codePointLength(preset.author)})`,
        );
      }
    }
  }

  // tags
  if (!Array.isArray(preset.tags)) {
    push('tags', `must be an array of ${LIMITS.tagsMin}-${LIMITS.tagsMax} tags (got ${describeValue(preset.tags)})`);
  } else {
    if (preset.tags.length < LIMITS.tagsMin || preset.tags.length > LIMITS.tagsMax) {
      push('tags', `must contain between ${LIMITS.tagsMin} and ${LIMITS.tagsMax} tags (got ${preset.tags.length})`);
    }
    const seenTags = new Set();
    preset.tags.forEach((tag, i) => {
      const field = `tags[${i}]`;
      if (typeof tag !== 'string') {
        push(field, `must be a string (got ${describeValue(tag)})`);
        return;
      }
      if (!TAGS.includes(tag)) {
        push(field, `unknown tag "${tag}" (allowed: ${TAGS.join(', ')})`);
        return;
      }
      if (seenTags.has(tag)) {
        push(field, `duplicate tag "${tag}"`);
      } else {
        seenTags.add(tag);
      }
    });
  }

  // fps is intentionally not a preset field: every preset is played at the
  // workspace's shared LCD FPS, so "fps" is rejected as an unknown field above.

  // frames
  const frames = preset.frames;
  if (!Array.isArray(frames)) {
    push('frames', `must be an array of ${LIMITS.framesMin}-${LIMITS.framesMax} frames (got ${describeValue(frames)})`);
  } else {
    if (frames.length < LIMITS.framesMin || frames.length > LIMITS.framesMax) {
      push(
        'frames',
        `must contain between ${LIMITS.framesMin} and ${LIMITS.framesMax} frames (got ${frames.length})`,
      );
    }
    const frameValid = new Array(frames.length).fill(false);

    frames.forEach((frame, fi) => {
      const frameField = `frames[${fi}]`;
      if (!Array.isArray(frame)) {
        push(frameField, `must be an array of ${LIMITS.frameRows} rows (got ${describeValue(frame)})`);
        return;
      }
      if (frame.length !== LIMITS.frameRows) {
        push(frameField, `must have exactly ${LIMITS.frameRows} rows (got ${frame.length})`);
        return;
      }

      let ok = true;
      frame.forEach((row, ri) => {
        const rowField = `${frameField}[${ri}]`;
        if (!Array.isArray(row)) {
          push(rowField, `must be an array of ${LIMITS.frameCols} values (got ${describeValue(row)})`);
          ok = false;
          return;
        }
        if (row.length !== LIMITS.frameCols) {
          push(rowField, `must have exactly ${LIMITS.frameCols} values (got ${row.length})`);
          ok = false;
          return;
        }
        row.forEach((cell, ci) => {
          if (typeof cell !== 'number' || (cell !== 0 && cell !== 1)) {
            push(`${rowField}[${ci}]`, `must be the number 0 or 1 (got ${describeValue(cell)})`);
            ok = false;
          }
        });
      });
      frameValid[fi] = ok;
    });

    // Warning (not an error): identical consecutive frames.
    for (let i = 1; i < frames.length; i++) {
      if (frameValid[i] && frameValid[i - 1] && framesEqual(frames[i], frames[i - 1])) {
        warnings.push(makeDiag(file, `frames[${i}]`, `duplicate of previous frame (frames[${i - 1}])`));
      }
    }

    // Error: an animation where every frame is identical is not an animation.
    if (
      frames.length >= LIMITS.framesMin &&
      frameValid.every(Boolean) &&
      frames.every((frame) => framesEqual(frame, frames[0]))
    ) {
      push('frames', 'must contain at least two distinct frames (all frames are identical)');
    }
  }

  return { errors, warnings };
}

/* ------------------------------------------------------------------ */
/* Manifest validation                                                 */
/* ------------------------------------------------------------------ */

function validateManifest(data, presetFileIds, file, errors) {
  const push = (field, message) => errors.push(makeDiag(file, field, message));

  if (!isPlainObject(data)) {
    push('', `must be a JSON object with "schemaVersion" and "presets" (got ${describeValue(data)})`);
    return;
  }

  for (const key of Object.keys(data)) {
    if (!ALLOWED_MANIFEST_FIELDS.has(key)) {
      push(key, 'unknown field is not allowed');
    }
  }

  if (data.schemaVersion !== SCHEMA_VERSION) {
    push('schemaVersion', `must be exactly ${SCHEMA_VERSION} (got ${describeValue(data.schemaVersion)})`);
  }

  if (!Array.isArray(data.presets)) {
    push('presets', `must be an array of preset ids (got ${describeValue(data.presets)})`);
    return;
  }

  const list = data.presets;
  const seen = new Set();
  const validEntries = [];

  list.forEach((id, i) => {
    const field = `presets[${i}]`;
    if (typeof id !== 'string') {
      push(field, `must be a string (got ${describeValue(id)})`);
      return;
    }
    if (!isValidId(id)) {
      push(field, `invalid preset id "${id}" (must match ${ID_PATTERN} and be 2-48 characters long)`);
      return;
    }
    if (seen.has(id)) {
      push(field, `duplicate preset id "${id}"`);
      return;
    }
    seen.add(id);
    validEntries.push({ id, index: i });
  });

  const fileSet = new Set(presetFileIds);

  for (const { id, index } of validEntries) {
    if (!fileSet.has(id)) {
      push(`presets[${index}]`, `unknown preset id "${id}" (no file ${id}.json in the catalog)`);
    }
  }
  for (const id of [...presetFileIds].sort()) {
    if (!seen.has(id)) {
      push(
        'presets',
        `missing preset id "${id}" (file ${id}.json exists; run "node tools/validate-animations.mjs --update-index")`,
      );
    }
  }

  // Ordering is only meaningful when every entry is a string.
  if (list.every((entry) => typeof entry === 'string')) {
    for (let i = 1; i < list.length; i++) {
      if (list[i - 1] > list[i]) {
        push(
          `presets[${i}]`,
          `"${list[i]}" must come before "${list[i - 1]}": preset ids must be sorted alphabetically (run "node tools/validate-animations.mjs --update-index")`,
        );
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Catalog validation                                                  */
/* ------------------------------------------------------------------ */

/**
 * Validate the full animations catalog directory.
 *
 * @param {string} animationsDir Path to the catalog directory containing schema.json,
 *   index.json and <id>.json preset files.
 * @param {{ updateIndex?: boolean, displayDir?: string }} [options]
 *   updateIndex - validate presets/schema, then (only if there are no errors)
 *     overwrite index.json with the sorted list of preset ids.
 *   displayDir - directory label used in diagnostics (defaults to animationsDir).
 * @returns {{
 *   errors: Array<{file: string, field: string, message: string}>,
 *   warnings: Array<{file: string, field: string, message: string}>,
 *   presets: Array<{id: string, file: string, frames: number, bytes: number}>,
 *   stats: {presets: number, frames: number, bytes: number},
 *   updated: boolean,
 *   index: {schemaVersion: number, presets: string[]} | null
 * }}
 */
export function validateCatalog(animationsDir, options = {}) {
  const updateIndex = options.updateIndex === true;
  const rawLabel = String(options.displayDir ?? animationsDir);
  const label = rawLabel.replace(/\\/g, '/').replace(/\/+$/, '') || '.';
  const labelFor = (name) => `${label}/${name}`;

  const errors = [];
  const warnings = [];
  const presets = [];
  const stats = { presets: 0, frames: 0, bytes: 0 };
  let updated = false;
  let index = null;

  const finish = () => ({ errors, warnings, presets, stats, updated, index });

  let entries;
  try {
    entries = fs.readdirSync(animationsDir, { withFileTypes: true });
  } catch (err) {
    errors.push(makeDiag(label, '', `cannot read animations directory: ${err.message}`));
    return finish();
  }

  // The catalog directory may only contain preset *.json files, the manifest,
  // the schema and README.md. Unexpected files (scripts, HTML, images, etc.)
  // are rejected so a PR cannot smuggle arbitrary assets into the catalog.
  for (const entry of entries) {
    const allowed =
      entry.isFile() && (entry.name.endsWith('.json') || ALLOWED_CATALOG_FILES.has(entry.name));
    if (!allowed) {
      const kind = entry.isDirectory() ? 'directory' : 'file';
      errors.push(
        makeDiag(
          labelFor(entry.name),
          '',
          `unexpected ${kind} in animations/: only preset *.json files, schema.json, index.json and README.md are allowed`,
        ),
      );
    }
  }

  // 1. schema.json must exist and parse as a JSON object.
  {
    const schemaFile = labelFor(SCHEMA_FILE);
    try {
      const raw = fs.readFileSync(path.join(animationsDir, SCHEMA_FILE), 'utf8');
      const schema = parseJson(raw);
      if (!isPlainObject(schema)) {
        errors.push(makeDiag(schemaFile, '', 'must contain a JSON object'));
      }
    } catch (err) {
      errors.push(makeDiag(schemaFile, '', describeError(err)));
    }
  }

  // 2. Every top-level *.json file except schema.json and index.json is a preset.
  const presetFiles = entries
    .filter(
      (entry) =>
        entry.isFile() &&
        entry.name.endsWith('.json') &&
        entry.name !== SCHEMA_FILE &&
        entry.name !== INDEX_FILE,
    )
    .map((entry) => entry.name)
    .sort();
  const presetFileIds = presetFiles.map((name) => name.replace(/\.json$/i, ''));

  for (const name of presetFiles) {
    const absPath = path.join(animationsDir, name);
    const file = labelFor(name);
    let raw;
    try {
      raw = fs.readFileSync(absPath, 'utf8');
    } catch (err) {
      errors.push(makeDiag(file, '', `cannot read file: ${err.message}`));
      continue;
    }
    let data;
    try {
      data = parseJson(raw);
    } catch (err) {
      errors.push(makeDiag(file, '', describeError(err)));
      continue;
    }

    const result = validatePreset(data, { fileName: name, file });
    errors.push(...result.errors);
    warnings.push(...result.warnings);

    if (result.errors.length === 0) {
      const record = {
        id: data.id,
        file,
        frames: data.frames.length,
        bytes: Buffer.byteLength(raw, 'utf8'),
      };
      presets.push(record);
      stats.presets += 1;
      stats.frames += record.frames;
      stats.bytes += record.bytes;
    }
  }

  // 3. index.json must match the preset files (unless we are rewriting it).
  if (!updateIndex) {
    const indexFile = labelFor(INDEX_FILE);
    let data;
    let parsed = false;
    try {
      data = parseJson(fs.readFileSync(path.join(animationsDir, INDEX_FILE), 'utf8'));
      parsed = true;
    } catch (err) {
      errors.push(makeDiag(indexFile, '', describeError(err)));
    }
    if (parsed) {
      validateManifest(data, presetFileIds, indexFile, errors);
    }
  }

  // 4. --update-index writes a sorted manifest, but only when validation passed.
  if (updateIndex && errors.length === 0) {
    const newIndex = { schemaVersion: SCHEMA_VERSION, presets: [...presetFileIds].sort() };
    try {
      fs.writeFileSync(
        path.join(animationsDir, INDEX_FILE),
        `${JSON.stringify(newIndex, null, 2)}\n`,
        'utf8',
      );
      index = newIndex;
      updated = true;
    } catch (err) {
      errors.push(makeDiag(labelFor(INDEX_FILE), '', `cannot write file: ${err.message}`));
    }
  }

  return finish();
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

/**
 * Format a diagnostic as "file: field: message" (field omitted when empty).
 */
export function formatDiagnostic(diag) {
  const location = diag.field ? `${diag.file}: ${diag.field}` : diag.file;
  return `${location}: ${diag.message}`;
}

/* ------------------------------------------------------------------ */
/* CLI                                                                 */
/* ------------------------------------------------------------------ */

const USAGE = [
  'Usage: node tools/validate-animations.mjs [--update-index]',
  '',
  'Validates animations/schema.json, every preset file in animations/ and',
  'animations/index.json (existence, uniqueness, alphabetical order).',
  '',
  'Options:',
  '  --update-index   validate presets, then rewrite animations/index.json with',
  '                   the sorted list of preset ids (only when there are no errors)',
  '  -h, --help       show this help',
].join('\n');

function plural(count, singular, pluralForm = `${singular}s`) {
  return count === 1 ? singular : pluralForm;
}

function main(argv = process.argv) {
  let updateIndex = false;
  for (const arg of argv.slice(2)) {
    if (arg === '--update-index') {
      updateIndex = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(USAGE);
      return 0;
    } else {
      console.error(`Unknown argument: ${arg}`);
      console.error('');
      console.error(USAGE);
      return 1;
    }
  }

  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const animationsDir = path.resolve(scriptDir, '..', 'animations');
  const relativeDir = path.relative(process.cwd(), animationsDir) || '.';
  const displayDir = relativeDir.split(path.sep).join('/');

  const result = validateCatalog(animationsDir, { updateIndex, displayDir });

  for (const warning of result.warnings) {
    console.error(`Warning: ${formatDiagnostic(warning)}`);
  }

  if (result.errors.length > 0) {
    for (const error of result.errors) {
      console.error(formatDiagnostic(error));
    }
    const count = result.errors.length;
    const suffix = updateIndex ? ` ${displayDir}/${INDEX_FILE} was not modified.` : '';
    console.error(`Validation failed with ${count} ${plural(count, 'error')}.${suffix}`);
    return 1;
  }

  const { presets, frames, bytes } = result.stats;
  if (updateIndex) {
    const ids = result.index ? result.index.presets.length : 0;
    console.log(`Validated ${presets} ${plural(presets, 'preset')} (${frames} ${plural(frames, 'frame')}, ${bytes} bytes).`);
    console.log(`Updated ${displayDir}/${INDEX_FILE} with ${ids} sorted preset ${plural(ids, 'id')}.`);
  } else {
    console.log(
      `Validated ${presets} ${plural(presets, 'preset')} (${frames} ${plural(frames, 'frame')}, ${bytes} bytes). schema.json and ${INDEX_FILE} are valid and in sync.`,
    );
  }
  return 0;
}

function isDirectRun() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return fs.realpathSync(entry) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isDirectRun()) {
  process.exitCode = main(process.argv);
}
