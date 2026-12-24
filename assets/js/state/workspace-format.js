(function (global) {
  'use strict';

  const ns = global.LcdState || (global.LcdState = {});

  const SCHEMA_VERSION = 2;
  const FORMAT_ID = 'lcd-character-generator-state';
  const MAX_FRAMES = 128;
  const MIN_FPS = 1;
  const MAX_FPS = 24;
  const DEFAULT_FPS = 2;
  const DEFAULT_CONFIG = '16x2';

  const SUPPORTED_CONFIGS = Object.freeze({
    '16x2': Object.freeze({ cols: 16, rows: 2, cellCount: 32 }),
    '20x4': Object.freeze({ cols: 20, rows: 4, cellCount: 80 })
  });

  const DEFAULT_PINS = Object.freeze({
    rs: 12,
    enable: 11,
    d4: 5,
    d5: 4,
    d6: 3,
    d7: 2
  });

  const PIN_FIELDS = Object.freeze(['rs', 'enable', 'd4', 'd5', 'd6', 'd7']);

  class StateFormatError extends Error {
    constructor(code, message) {
      super(message);
      this.name = 'StateFormatError';
      this.code = code;
    }
  }

  function isPlainObject(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return false;
    }
    const proto = Object.getPrototypeOf(value);
    return proto === null || Object.getPrototypeOf(proto) === null;
  }

  function hasConfigKey(value) {
    return (
      typeof value === 'string' &&
      Object.prototype.hasOwnProperty.call(SUPPORTED_CONFIGS, value)
    );
  }

  function cloneFrame(frame) {
    const copy = [];
    for (let row = 0; row < frame.length; row += 1) {
      copy.push(frame[row].slice());
    }
    return copy;
  }

  function normalizePin(value, fallback) {
    let number;
    if (typeof value === 'number') {
      number = value;
    } else if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed === '') {
        return fallback;
      }
      number = Number(trimmed);
    } else {
      return fallback;
    }

    if (
      !Number.isFinite(number) ||
      !Number.isInteger(number) ||
      number < 0 ||
      number > 255
    ) {
      return fallback;
    }
    return number === 0 ? 0 : number;
  }

  function normalizePins(pins) {
    const source = isPlainObject(pins) ? pins : {};
    const result = {};
    for (let i = 0; i < PIN_FIELDS.length; i += 1) {
      const field = PIN_FIELDS[i];
      result[field] = normalizePin(source[field], DEFAULT_PINS[field]);
    }
    return result;
  }

  function normalizeFps(value) {
    let number;
    if (typeof value === 'number') {
      number = value;
    } else if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed === '') {
        return DEFAULT_FPS;
      }
      number = Number(trimmed);
      if (!Number.isFinite(number)) {
        return DEFAULT_FPS;
      }
    } else {
      return DEFAULT_FPS;
    }

    if (!Number.isFinite(number)) {
      return DEFAULT_FPS;
    }
    if (number < MIN_FPS) {
      return MIN_FPS;
    }
    if (number > MAX_FPS) {
      return MAX_FPS;
    }
    return number === 0 ? 0 : number;
  }

  function normalizeAnimations(displayAnimations) {
    if (!isPlainObject(displayAnimations)) {
      throw new StateFormatError(
        'INVALID_ANIMATIONS',
        'displayAnimations must be a non-null object'
      );
    }

    const result = {};
    const configs = Object.keys(SUPPORTED_CONFIGS);
    for (let c = 0; c < configs.length; c += 1) {
      const config = configs[c];
      const spec = SUPPORTED_CONFIGS[config];
      const rawCells = displayAnimations[config];
      const cells = [];

      if (rawCells === undefined || rawCells === null) {
        for (let i = 0; i < spec.cellCount; i += 1) {
          cells.push([]);
        }
        result[config] = cells;
        continue;
      }

      if (!Array.isArray(rawCells)) {
        throw new StateFormatError(
          'INVALID_ANIMATIONS',
          'displayAnimations["' + config + '"] must be an array of cells'
        );
      }

      for (let i = 0; i < spec.cellCount; i += 1) {
        if (i >= rawCells.length || rawCells[i] === undefined) {
          cells.push([]);
          continue;
        }
        const rawCell = rawCells[i];
        if (!Array.isArray(rawCell)) {
          throw new StateFormatError(
            'INVALID_ANIMATIONS',
            'Cell ' + i + ' for config "' + config + '" must be an array of frames'
          );
        }

        const frames = rawCell.slice(0, MAX_FRAMES);
        const clonedFrames = [];
        for (let j = 0; j < frames.length; j += 1) {
          const frame = frames[j];
          if (!ns.FrameCodec.isValidFrame(frame)) {
            throw new StateFormatError(
              'INVALID_FRAME',
              'Invalid frame at config "' + config + '", cell ' + i + ', frame ' + j
            );
          }
          clonedFrames.push(cloneFrame(frame));
        }
        cells.push(clonedFrames);
      }
      result[config] = cells;
    }
    return result;
  }

  function normalizeWorkspaceState(candidate) {
    if (!isPlainObject(candidate)) {
      throw new StateFormatError('INVALID_STATE', 'Workspace state must be a plain object');
    }

    if (!ns.FrameCodec.isValidFrame(candidate.customchar)) {
      throw new StateFormatError(
        'INVALID_CUSTOMCHAR',
        'customchar must be an 8x5 array of 0/1 values'
      );
    }
    const customchar = cloneFrame(candidate.customchar);

    const displayAnimations = normalizeAnimations(candidate.displayAnimations);

    const currentConfig = hasConfigKey(candidate.currentConfig)
      ? candidate.currentConfig
      : DEFAULT_CONFIG;
    const cellCount = SUPPORTED_CONFIGS[currentConfig].cellCount;
    const currentCellIndex =
      typeof candidate.currentCellIndex === 'number' &&
      Number.isInteger(candidate.currentCellIndex) &&
      candidate.currentCellIndex >= 0 &&
      candidate.currentCellIndex < cellCount
        ? candidate.currentCellIndex
        : 0;

    return {
      customchar: customchar,
      displayAnimations: displayAnimations,
      currentConfig: currentConfig,
      currentCellIndex: currentCellIndex,
      fps: normalizeFps(candidate.fps),
      projectionEnabled: candidate.projectionEnabled === true,
      progmemEnabled: candidate.progmemEnabled === true,
      pins: normalizePins(candidate.pins)
    };
  }

  function serializeWorkspaceState(state, options) {
    const opts = options || {};
    const canonical = normalizeWorkspaceState(state);
    const animations = {};
    const configs = Object.keys(SUPPORTED_CONFIGS);
    for (let c = 0; c < configs.length; c += 1) {
      const config = configs[c];
      const cells = canonical.displayAnimations[config];
      const encodedCells = [];
      for (let i = 0; i < cells.length; i += 1) {
        const frames = cells[i];
        const encodedFrames = [];
        for (let j = 0; j < frames.length; j += 1) {
          encodedFrames.push(ns.FrameCodec.encodeFrame(frames[j]));
        }
        encodedCells.push(encodedFrames);
      }
      animations[config] = encodedCells;
    }

    return {
      format: FORMAT_ID,
      schemaVersion: SCHEMA_VERSION,
      version: opts.appVersion || 'unknown',
      currentConfig: canonical.currentConfig,
      currentCellIndex: canonical.currentCellIndex,
      fps: canonical.fps,
      projectionEnabled: canonical.projectionEnabled,
      progmemEnabled: canonical.progmemEnabled,
      pins: canonical.pins,
      customchar: ns.FrameCodec.encodeFrame(canonical.customchar),
      animations: animations
    };
  }

  function serializeToJson(state, options) {
    return JSON.stringify(serializeWorkspaceState(state, options));
  }

  ns.StateFormatError = StateFormatError;
  ns.Schema = {
    SCHEMA_VERSION: SCHEMA_VERSION,
    FORMAT_ID: FORMAT_ID,
    MAX_FRAMES: MAX_FRAMES,
    MIN_FPS: MIN_FPS,
    MAX_FPS: MAX_FPS,
    DEFAULT_FPS: DEFAULT_FPS,
    SUPPORTED_CONFIGS: SUPPORTED_CONFIGS,
    DEFAULT_PINS: DEFAULT_PINS,
    PIN_FIELDS: PIN_FIELDS,
    normalizePins: normalizePins,
    normalizeWorkspaceState: normalizeWorkspaceState,
    serializeWorkspaceState: serializeWorkspaceState,
    serializeToJson: serializeToJson
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
