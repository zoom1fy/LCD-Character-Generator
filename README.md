<p align="center">
  <img src="assets/imgs/logo.png" width="120" alt="LCD Character Generator logo">
</p>

<h1 align="center">LCD Character Generator</h1>

<p align="center">
  <a href="https://github.com/zoom1fy/LCD-Character-Generator/releases/latest">
    <img src="https://img.shields.io/github/v/release/zoom1fy/LCD-Character-Generator?style=flat-square&amp;label=release" alt="Latest release">
  </a>
  <a href="https://github.com/zoom1fy/LCD-Character-Generator/stargazers">
    <img src="https://img.shields.io/github/stars/zoom1fy/LCD-Character-Generator?style=flat-square&amp;label=stars" alt="GitHub stars">
  </a>
  <a href="https://github.com/zoom1fy/LCD-Character-Generator/commits/main">
    <img src="https://img.shields.io/github/last-commit/zoom1fy/LCD-Character-Generator/main?style=flat-square&amp;label=last%20commit" alt="Last commit">
  </a>
  <img src="https://img.shields.io/badge/license-GPL--3.0-blue?style=flat-square" alt="License GPL-3.0">
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#acknowledgments">Acknowledgments</a> ·
  <a href="README_ru.md">Русский</a>
</p>

A lightweight web tool for designing custom characters and frame-by-frame animations for HD44780 LCD displays. Draw pixels, preview them on a 16×2 or 20×4 screen, and copy ready-to-use Arduino code.

## Features

- **Pixel editor** — draw characters on an 8×5 grid with invert and flip tools.
- **Animation** — save, edit, reorder, duplicate, and delete frames; preview at adjustable FPS.
- **Animation presets** — browse a community library of ready-made animations with live previews, search, and one-click apply to an LCD cell. See [animations/README.md](animations/README.md) for the catalog and how to contribute a preset.
- **Arduino code** — generates a sketch with a single CGRAM slot per animation and an optional PROGMEM mode.
- **Memory estimate** — shows the approximate size of the current animation's frame arrays.
- **Bit projection** — displays the current frame array around the pixel grid.
- **Workspace** — auto-saves to localStorage and supports light/dark themes and English/Russian UI.

## Acknowledgments

Based on the LCD character generator by Omer Kilic ([omerk/lcdchargen](https://github.com/omerk/lcdchargen)).

Russian version: [README_ru.md](README_ru.md)
