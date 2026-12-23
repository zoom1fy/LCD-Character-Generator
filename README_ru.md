<p align="center">
  <img src="assets/imgs/logo.png" width="120" alt="Логотип LCD Character Generator">
</p>

<h1 align="center">LCD Character Generator</h1>

<p align="center">
  <a href="https://github.com/zoom1fy/LCD-Character-Generator/releases/latest">
    <img src="https://img.shields.io/github/v/release/zoom1fy/LCD-Character-Generator?style=flat-square&amp;label=%D1%80%D0%B5%D0%BB%D0%B8%D0%B7" alt="Последний релиз">
  </a>
  <a href="https://github.com/zoom1fy/LCD-Character-Generator/stargazers">
    <img src="https://img.shields.io/github/stars/zoom1fy/LCD-Character-Generator?style=flat-square&amp;label=%D0%B7%D0%B2%D1%91%D0%B7%D0%B4%D1%8B" alt="Звёзды GitHub">
  </a>
  <a href="https://github.com/zoom1fy/LCD-Character-Generator/commits/main">
    <img src="https://img.shields.io/github/last-commit/zoom1fy/LCD-Character-Generator/main?style=flat-square&amp;label=%D0%BF%D0%BE%D1%81%D0%BB%D0%B5%D0%B4%D0%BD%D0%B8%D0%B9%20%D0%BA%D0%BE%D0%BC%D0%BC%D0%B8%D1%82" alt="Последний коммит">
  </a>
  <img src="https://img.shields.io/badge/%D0%BB%D0%B8%D1%86%D0%B5%D0%BD%D0%B7%D0%B8%D1%8F-GPL--3.0-blue?style=flat-square" alt="Лицензия GPL-3.0">
</p>

<p align="center">
  <a href="#возможности">Возможности</a> ·
  <a href="#благодарности">Благодарности</a> ·
  <a href="README.md">English</a>
</p>

Лёгкий веб-инструмент для создания собственных символов и покадровых анимаций для LCD-дисплеев HD44780. Рисуйте пиксели, смотрите предпросмотр на экране 16×2 или 20×4 и копируйте готовый код для Arduino.

## Возможности

- **Пиксельный редактор** — рисуйте символы на сетке 8×5, используйте инверсию и отражение.
- **Анимация** — сохраняйте, редактируйте, перетаскивайте, дублируйте и удаляйте кадры; смотрите предпросмотр с регулируемым FPS.
- **Пресеты анимаций** — библиотека готовых анимаций сообщества с живым предпросмотром, поиском и применением в ячейку LCD в один клик. Как устроен каталог и как добавить свой пресет — в [animations/README.md](animations/README.md).
- **Код Arduino** — генерация скетча с одним слотом CGRAM на анимацию и опциональным режимом PROGMEM.
- **Оценка памяти** — показывает примерный объём массивов кадров текущей анимации.
- **Проекция битов** — показывает массив текущего кадра вокруг пиксельной сетки.
- **Рабочее пространство** — автосохранение в localStorage, светлая и тёмная тема, интерфейс на русском и английском.

## Благодарности

Проект основан на LCD character generator от Omer Kilic ([omerk/lcdchargen](https://github.com/omerk/lcdchargen)).

Английская версия: [README.md](README.md)
