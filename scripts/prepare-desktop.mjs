#!/usr/bin/env node
// Готовит dist/ для десктоп-сборки Tauri: копирует только белый список файлов
// фронтенда (index.html, assets/, animations/). Без внешних зависимостей.
import { cpSync, existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = join(rootDir, 'dist');

const entries = [
  { src: join(rootDir, 'index.html'), dest: join(distDir, 'index.html'), label: 'index.html' },
  { src: join(rootDir, 'assets'), dest: join(distDir, 'assets'), label: 'assets/' },
  { src: join(rootDir, 'animations'), dest: join(distDir, 'animations'), label: 'animations/' },
];

const missing = entries.filter(({ src }) => !existsSync(src));
if (missing.length > 0) {
  console.error(
    `[prepare-desktop] Missing required source(s): ${missing.map((m) => m.label).join(', ')}`,
  );
  process.exit(1);
}

rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });

for (const { src, dest, label } of entries) {
  const isDir = statSync(src).isDirectory();
  cpSync(src, dest, isDir ? { recursive: true } : undefined);
  console.log(`[prepare-desktop] copied ${label}`);
}

console.log(`[prepare-desktop] dist ready: ${distDir}`);
