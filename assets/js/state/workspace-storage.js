(function (global) {
  'use strict';

  const ns = global.LcdState || (global.LcdState = {});

  const DEFAULT_KEY = 'workspaceState';

  function isSecurityError(error) {
    return Boolean(error) && error.name === 'SecurityError';
  }

  function isQuotaError(error) {
    if (!error) {
      return false;
    }
    if (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
      return true;
    }
    return error.code === 22 || error.code === 1014;
  }

  function createLocalStorageAdapter(options) {
    const opts = options || {};
    const key = opts.key === undefined ? DEFAULT_KEY : opts.key;
    const hasStorageOption = Object.prototype.hasOwnProperty.call(opts, 'storage');

    function resolveStorage() {
      let storage;
      try {
        const provided = hasStorageOption ? opts.storage : undefined;
        storage = provided !== undefined ? provided : global.localStorage;
      } catch (error) {
        return { ok: false, error: 'unavailable' };
      }
      if (!storage || typeof storage !== 'object') {
        return { ok: false, error: 'unavailable' };
      }
      return { ok: true, storage: storage };
    }

    function getMethod(storage, name) {
      let method;
      try {
        method = storage[name];
      } catch (error) {
        return { ok: false, error: 'unavailable' };
      }
      if (typeof method !== 'function') {
        return { ok: false, error: 'unavailable' };
      }
      return { ok: true, method: method };
    }

    function load() {
      const resolved = resolveStorage();
      if (!resolved.ok) {
        return resolved;
      }
      const storage = resolved.storage;
      const method = getMethod(storage, 'getItem');
      if (!method.ok) {
        return method;
      }
      try {
        const value = method.method.call(storage, key);
        return { ok: true, data: value === undefined ? null : value };
      } catch (error) {
        if (isSecurityError(error)) {
          return { ok: false, error: 'unavailable' };
        }
        return { ok: false, error: 'read_failed' };
      }
    }

    function write(targetKey, data) {
      const resolved = resolveStorage();
      if (!resolved.ok) {
        return resolved;
      }
      const storage = resolved.storage;
      const method = getMethod(storage, 'setItem');
      if (!method.ok) {
        return method;
      }
      try {
        method.method.call(storage, targetKey, data);
        return { ok: true };
      } catch (error) {
        if (isQuotaError(error)) {
          return { ok: false, error: 'quota' };
        }
        if (isSecurityError(error)) {
          return { ok: false, error: 'unavailable' };
        }
        return { ok: false, error: 'write_failed' };
      }
    }

    function save(data) {
      return write(key, data);
    }

    function backup(data) {
      return write(key + '.backup', data);
    }

    function remove() {
      const resolved = resolveStorage();
      if (!resolved.ok) {
        return resolved;
      }
      const storage = resolved.storage;
      const method = getMethod(storage, 'removeItem');
      if (!method.ok) {
        return method;
      }
      try {
        method.method.call(storage, key);
        return { ok: true };
      } catch (error) {
        if (isSecurityError(error)) {
          return { ok: false, error: 'unavailable' };
        }
        return { ok: false, error: 'write_failed' };
      }
    }

    return {
      load: load,
      save: save,
      remove: remove,
      backup: backup
    };
  }

  ns.Storage = {
    createLocalStorageAdapter: createLocalStorageAdapter
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
