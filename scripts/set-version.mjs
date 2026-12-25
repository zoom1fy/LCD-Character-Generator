#!/usr/bin/env node
// Синхронизирует версию проекта во всех файлах (package.json, package-lock.json,
// tauri.conf.json, Cargo.toml, Cargo.lock, PROJECT_VERSION в main.js).
// Использование: node scripts/set-version.mjs <version> (например, 1.2.3 или v1.2.3).
// Без внешних зависимостей.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION_RE = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;

const rawVersion = (process.argv[2] ?? '').trim();
const version = rawVersion.startsWith('v') ? rawVersion.slice(1) : rawVersion;

if (!rawVersion) {
  console.error('[set-version] Usage: node scripts/set-version.mjs <version>');
  console.error('[set-version] Example: node scripts/set-version.mjs 0.22.0');
  process.exit(1);
}

if (!VERSION_RE.test(version)) {
  console.error(`[set-version] Invalid version: "${rawVersion}"`);
  console.error('[set-version] Expected semver like 1.2.3, v1.2.3 or 1.2.3-beta.1');
  process.exit(1);
}

function detectEol(text) {
  return text.includes('\r\n') ? '\r\n' : '\n';
}

function readText(relPath, errors) {
  const absPath = join(rootDir, relPath);
  if (!existsSync(absPath)) {
    errors.push(`${relPath}: file not found`);
    return null;
  }
  return readFileSync(absPath, 'utf8');
}

function updateJson(relPath, mutate, errors, plans) {
  const text = readText(relPath, errors);
  if (text === null) return;

  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    errors.push(`${relPath}: invalid JSON (${err.message})`);
    return;
  }

  const error = mutate(data);
  if (error) {
    errors.push(`${relPath}: ${error}`);
    return;
  }

  const eol = detectEol(text);
  const trailingNewline = text.endsWith('\n');
  let next = JSON.stringify(data, null, 2);
  if (eol !== '\n') next = next.replace(/\n/g, eol);
  if (trailingNewline) next += eol;

  plans.push({ relPath, text, next });
}

const errors = [];
const plans = [];

updateJson(
  'package.json',
  (data) => {
    if (typeof data.version !== 'string') return 'top-level "version" field not found';
    data.version = version;
  },
  errors,
  plans,
);

updateJson(
  'package-lock.json',
  (data) => {
    if (typeof data.version !== 'string') return 'top-level "version" field not found';
    data.version = version;
    if (data.packages && data.packages[''] && typeof data.packages[''].version === 'string') {
      data.packages[''].version = version;
    }
  },
  errors,
  plans,
);

updateJson(
  'src-tauri/tauri.conf.json',
  (data) => {
    if (typeof data.version !== 'string') return 'top-level "version" field not found';
    data.version = version;
  },
  errors,
  plans,
);

// Cargo.toml: обновляем version только в секции [package].
{
  const relPath = 'src-tauri/Cargo.toml';
  const text = readText(relPath, errors);
  if (text !== null) {
    const eol = detectEol(text);
    const lines = text.split(/\r?\n/);
    let inPackage = false;
    let foundSection = false;
    let updated = false;

    for (let i = 0; i < lines.length; i += 1) {
      const trimmed = lines[i].trim();
      if (trimmed.startsWith('[')) {
        inPackage = trimmed === '[package]';
        if (inPackage) foundSection = true;
        continue;
      }
      if (inPackage && !updated && /^version\s*=\s*"[^"]*"/.test(trimmed)) {
        const indent = lines[i].match(/^\s*/)[0];
        lines[i] = `${indent}version = "${version}"`;
        updated = true;
      }
    }

    if (!foundSection) {
      errors.push(`${relPath}: [package] section not found`);
    } else if (!updated) {
      errors.push(`${relPath}: version field not found in [package] section`);
    } else {
      plans.push({ relPath, text, next: lines.join(eol) });
    }
  }
}

// Cargo.lock: обновляем version в блоке [[package]] с name = "lcd-character-generator".
{
  const relPath = 'src-tauri/Cargo.lock';
  if (!existsSync(join(rootDir, relPath))) {
    console.log(`[set-version] ${relPath} not found, skipping`);
  } else {
    const text = readText(relPath, errors);
    if (text !== null) {
      const eol = detectEol(text);
      const lines = text.split(/\r?\n/);
      let inBlock = false;
      let isTarget = false;
      let foundBlock = false;
      let updated = false;

      for (let i = 0; i < lines.length; i += 1) {
        const trimmed = lines[i].trim();
        if (trimmed === '[[package]]') {
          inBlock = true;
          isTarget = false;
          continue;
        }
        if (trimmed.startsWith('[')) {
          inBlock = false;
          isTarget = false;
          continue;
        }
        if (!inBlock) continue;

        if (/^name\s*=\s*"lcd-character-generator"\s*$/.test(trimmed)) {
          isTarget = true;
          foundBlock = true;
        } else if (isTarget && !updated && /^version\s*=\s*"[^"]*"\s*$/.test(trimmed)) {
          lines[i] = `version = "${version}"`;
          updated = true;
        }
      }

      if (!foundBlock) {
        errors.push(`${relPath}: package "lcd-character-generator" not found`);
      } else if (!updated) {
        errors.push(`${relPath}: version field not found for package "lcd-character-generator"`);
      } else {
        plans.push({ relPath, text, next: lines.join(eol) });
      }
    }
  }
}

// assets/js/main.js: первая строка const PROJECT_VERSION = '...';
{
  const relPath = 'assets/js/main.js';
  const text = readText(relPath, errors);
  if (text !== null) {
    const re = /^const PROJECT_VERSION = '[^']*';/m;
    if (!re.test(text)) {
      errors.push(`${relPath}: const PROJECT_VERSION = '...'; not found`);
    } else {
      const next = text.replace(re, `const PROJECT_VERSION = '${version}';`);
      plans.push({ relPath, text, next });
    }
  }
}

if (errors.length > 0) {
  console.error('[set-version] Failed to sync version:');
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

const updatedFiles = [];
for (const { relPath, text, next } of plans) {
  if (text !== next) {
    writeFileSync(join(rootDir, relPath), next, 'utf8');
    updatedFiles.push(relPath);
  }
}

console.log(`[set-version] version set to ${version}`);
if (updatedFiles.length === 0) {
  console.log('[set-version] all files already up to date');
} else {
  for (const relPath of updatedFiles) console.log(`[set-version] updated ${relPath}`);
}
