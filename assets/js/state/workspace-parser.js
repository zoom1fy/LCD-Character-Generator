(function (global) {
  'use strict';

  const ns = global.LcdState || (global.LcdState = {});
  const registry = [];

  function isStateFormatError(error) {
    if (error === null || typeof error !== 'object') {
      return false;
    }
    const ErrorCtor = ns.StateFormatError;
    if (typeof ErrorCtor === 'function' && error instanceof ErrorCtor) {
      return true;
    }
    return error.name === 'StateFormatError' && typeof error.code === 'string';
  }

  function registerParser(parser) {
    if (parser === null || typeof parser !== 'object' || Array.isArray(parser)) {
      throw new TypeError('Parser must be an object with id, canParse, and parse');
    }
    if (typeof parser.id !== 'string' || parser.id.trim() === '') {
      throw new TypeError('Parser id must be a non-empty string');
    }
    if (typeof parser.canParse !== 'function') {
      throw new TypeError('Parser "' + parser.id + '" must provide canParse(raw)');
    }
    if (typeof parser.parse !== 'function') {
      throw new TypeError('Parser "' + parser.id + '" must provide parse(raw)');
    }
    for (let i = 0; i < registry.length; i += 1) {
      if (registry[i].id === parser.id) {
        throw new Error('Parser "' + parser.id + '" is already registered');
      }
    }

    const entry = {
      id: parser.id,
      canParse: parser.canParse,
      parse: parser.parse
    };
    registry.push(entry);
    return entry;
  }

  function getRegisteredParsers() {
    return registry.slice();
  }

  function describeValue(value) {
    if (typeof value === 'string') {
      return JSON.stringify(value);
    }
    try {
      return String(value);
    } catch (error) {
      return '<unprintable>';
    }
  }

  function parseWorkspaceState(input) {
    const Schema = ns.Schema;
    const ErrorCtor = ns.StateFormatError;
    let raw;

    if (typeof input === 'string') {
      try {
        raw = JSON.parse(input);
      } catch (error) {
        const detail = error && error.message ? error.message : 'parse error';
        throw new ErrorCtor('INVALID_JSON', 'Invalid workspace state JSON: ' + detail);
      }
    } else {
      raw = input;
    }

    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new ErrorCtor('INVALID_STATE', 'Workspace state must be a JSON object');
    }

    if (
      raw.schemaVersion !== undefined &&
      raw.schemaVersion !== Schema.SCHEMA_VERSION
    ) {
      throw new ErrorCtor(
        'UNSUPPORTED_VERSION',
        'Unsupported workspace state schemaVersion ' +
          describeValue(raw.schemaVersion) +
          '; expected ' +
          Schema.SCHEMA_VERSION
      );
    }

    let selected = null;
    for (let i = 0; i < registry.length; i += 1) {
      const parser = registry[i];
      let matches;
      try {
        matches = parser.canParse(raw);
      } catch (error) {
        if (isStateFormatError(error)) {
          throw error;
        }
        const detail = error && error.message ? error.message : String(error);
        throw new ErrorCtor(
          'PARSE_FAILED',
          'Parser "' + parser.id + '" failed during format detection: ' + detail
        );
      }
      if (matches) {
        selected = parser;
        break;
      }
    }

    if (!selected) {
      throw new ErrorCtor(
        'UNSUPPORTED_FORMAT',
        'Unsupported workspace state format: no registered parser accepted the state'
      );
    }

    let parsed;
    try {
      parsed = selected.parse(raw);
    } catch (error) {
      if (isStateFormatError(error)) {
        throw error;
      }
      const detail = error && error.message ? error.message : String(error);
      throw new ErrorCtor(
        'PARSE_FAILED',
        'Parser "' + selected.id + '" failed: ' + detail
      );
    }

    return Schema.normalizeWorkspaceState(parsed);
  }

  ns.registerParser = registerParser;
  ns.getRegisteredParsers = getRegisteredParsers;
  ns.parseWorkspaceState = parseWorkspaceState;

  if (Array.isArray(ns.__pendingStateParsers)) {
    const pending = ns.__pendingStateParsers.splice(0);
    for (let i = 0; i < pending.length; i += 1) {
      registerParser(pending[i]);
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
