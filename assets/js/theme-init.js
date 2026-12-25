/*============ ИНИЦИАЛИЗАЦИЯ ТЕМЫ ДО ОТРИСОВКИ СТРАНИЦЫ ============*/
// Вынесено из index.html в отдельный синхронный скрипт для строгого CSP.
// Применяет тему до загрузки CSS и отрисовки body, чтобы не было FOUC.
(function () {
  var stored = null;
  try {
    stored = localStorage.getItem('theme');
  } catch (e) {}
  var hasOverride = stored === 'light' || stored === 'dark';
  var system =
    window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  var theme = hasOverride ? stored : system;
  // meta[name="color-scheme"] — источник истины для нативных контролов и CSS color-scheme
  var meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.content = hasOverride ? stored : 'light dark';
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.setAttribute('data-bs-theme', theme);
})();
