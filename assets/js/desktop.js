/*============ МОСТ ДЕСКТОПНОГО РЕЖИМА (TAURI) ============*/
// В обычном браузере window.__TAURI__ отсутствует, и методы возвращают
// { ok: false, unsupported: true }, чтобы main.js использовал веб-фолбэк.
(function () {
  'use strict';

  const tauri = window.__TAURI__;
  const invoke =
    tauri && tauri.core && typeof tauri.core.invoke === 'function'
      ? tauri.core.invoke.bind(tauri.core)
      : null;

  function isDesktop() {
    return Boolean(invoke);
  }

  function errorMessage(error) {
    if (typeof error === 'string') return error;
    if (error && typeof error.message === 'string') return error.message;
    return String(error);
  }

  async function saveFile(content, defaultName) {
    if (!invoke) return { ok: false, unsupported: true };
    try {
      const path = await invoke('save_project_file', { content, defaultName });
      return { ok: true, canceled: !path, path: path || null };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  }

  async function openFile() {
    if (!invoke) return { ok: false, unsupported: true };
    try {
      const project = await invoke('open_project_file');
      return { ok: true, canceled: !project, project: project || null };
    } catch (error) {
      const message = errorMessage(error);
      if (message.startsWith('FILE_TOO_LARGE:')) {
        return { ok: false, tooLarge: true, error: message };
      }
      return { ok: false, error: message };
    }
  }

  async function copyText(text) {
    if (!invoke) return { ok: false, unsupported: true };
    try {
      await invoke('copy_text', { text });
      return { ok: true };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  }

  async function openExternal(url) {
    if (!invoke) return { ok: false, unsupported: true };
    let parsed;
    try {
      parsed = new URL(url);
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Only http:// and https:// links are allowed' };
    }
    try {
      await invoke('open_external', { url: parsed.href });
      return { ok: true };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  }

  window.LcdDesktop = {
    isDesktop,
    saveFile,
    openFile,
    copyText,
    openExternal,
  };

  // В десктопе внешние ссылки открываем системным браузером вместо target="_blank".
  // Делегирование на document работает и для ссылок в динамически показанных модалах.
  if (invoke) {
    // В окне «О программе» показываем десктопную версию вместо веб-версии
    const aboutVersion = document.querySelector('.about-version');
    if (aboutVersion) aboutVersion.setAttribute('data-i18n', 'about_version_desktop');

    document.addEventListener('click', function (event) {
      if (event.defaultPrevented) return;
      const target = event.target;
      if (!target || typeof target.closest !== 'function') return;
      const link = target.closest('a[href]');
      if (!link) return;

      let url;
      try {
        url = new URL(link.getAttribute('href'), document.baseURI);
      } catch {
        return;
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
      if (url.origin === window.location.origin) return;

      event.preventDefault();
      try {
        const result = invoke('open_external', { url: url.href });
        if (result && typeof result.catch === 'function') {
          result.catch(function (error) {
            console.warn('Не удалось открыть внешнюю ссылку:', error);
          });
        }
      } catch (error) {
        console.warn('Не удалось открыть внешнюю ссылку:', error);
      }
    });
  }
})();
