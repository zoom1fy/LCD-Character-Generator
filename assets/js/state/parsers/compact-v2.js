(function (global) {
  'use strict';

  const ns = global.LcdState || (global.LcdState = {});

  function fail(code, message) {
    throw new ns.StateFormatError(code, message);
  }

  function isObjectRecord(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function hasOwn(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function decodeAnimations(rawAnimations) {
    if (!isObjectRecord(rawAnimations)) {
      fail('INVALID_ANIMATIONS', 'v2 state must contain an "animations" object');
    }

    const Schema = ns.Schema;
    const FrameCodec = ns.FrameCodec;
    const configs = Object.keys(Schema.SUPPORTED_CONFIGS);
    const decoded = {};

    for (let c = 0; c < configs.length; c += 1) {
      const config = configs[c];
      if (!hasOwn(rawAnimations, config)) {
        continue;
      }

      const spec = Schema.SUPPORTED_CONFIGS[config];
      const rawCells = rawAnimations[config];
      if (!Array.isArray(rawCells)) {
        fail(
          'INVALID_ANIMATIONS',
          'animations["' + config + '"] must be an array of cells'
        );
      }

      const cells = [];
      for (let i = 0; i < spec.cellCount; i += 1) {
        if (i >= rawCells.length || rawCells[i] === undefined) {
          cells.push([]);
          continue;
        }
        const rawCell = rawCells[i];
        if (!Array.isArray(rawCell)) {
          fail(
            'INVALID_ANIMATIONS',
            'Cell ' + i + ' in animations["' + config + '"] must be an array of frames'
          );
        }

        const limit = Math.min(rawCell.length, Schema.MAX_FRAMES);
        const frames = [];
        for (let j = 0; j < limit; j += 1) {
          const frame = FrameCodec.decodeFrame(rawCell[j]);
          if (!frame) {
            fail(
              'INVALID_FRAME',
              'Invalid encoded frame at animations["' +
                config +
                '"][' +
                i +
                '][' +
                j +
                ']'
            );
          }
          frames.push(frame);
        }
        cells.push(frames);
      }
      decoded[config] = cells;
    }

    return decoded;
  }

  const parser = {
    id: 'compact-v2',
    canParse: function (raw) {
      return Boolean(raw) && raw.schemaVersion === 2;
    },
    parse: function (raw) {
      const FrameCodec = ns.FrameCodec;
      const customchar = FrameCodec.decodeFrame(raw.customchar);
      if (!customchar) {
        fail('INVALID_CUSTOMCHAR', 'v2 state customchar must be a 10-character hex frame');
      }

      const displayAnimations = decodeAnimations(raw.animations);

      return {
        customchar: customchar,
        displayAnimations: displayAnimations,
        currentConfig: raw.currentConfig,
        currentCellIndex: raw.currentCellIndex,
        fps: raw.fps,
        projectionEnabled: raw.projectionEnabled,
        progmemEnabled: raw.progmemEnabled,
        pins: raw.pins
      };
    }
  };

  if (typeof ns.registerParser === 'function') {
    ns.registerParser(parser);
  } else {
    const pending = ns.__pendingStateParsers || (ns.__pendingStateParsers = []);
    pending.push(parser);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
