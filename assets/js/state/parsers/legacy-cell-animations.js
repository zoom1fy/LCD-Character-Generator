(function (global) {
  'use strict';

  const ns = global.LcdState || (global.LcdState = {});

  function isObjectLike(value) {
    return value !== null && typeof value === 'object';
  }

  function isSupportedConfig(config) {
    const supported = ns.Schema && ns.Schema.SUPPORTED_CONFIGS;
    return (
      typeof config === 'string' &&
      supported !== undefined &&
      Object.prototype.hasOwnProperty.call(supported, config)
    );
  }

  const parser = {
    id: 'legacy-cell-animations',
    canParse: function (raw) {
      return (
        Boolean(raw) &&
        raw.schemaVersion === undefined &&
        !isObjectLike(raw.displayAnimations) &&
        (Array.isArray(raw.cellAnimations) || Array.isArray(raw.savedFrames))
      );
    },
    parse: function (raw) {
      const currentConfig = isSupportedConfig(raw.currentConfig) ? raw.currentConfig : '16x2';
      const cells = Array.isArray(raw.cellAnimations)
        ? raw.cellAnimations
        : [raw.savedFrames];

      const displayAnimations = {};
      displayAnimations[currentConfig] = cells;

      return {
        customchar: raw.customchar,
        displayAnimations: displayAnimations,
        currentConfig: currentConfig,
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
