(function (global) {
  'use strict';

  const ns = global.LcdState || (global.LcdState = {});

  const parser = {
    id: 'display-animations-v1',
    canParse: function (raw) {
      return (
        Boolean(raw) &&
        raw.schemaVersion === undefined &&
        raw.displayAnimations !== null &&
        typeof raw.displayAnimations === 'object'
      );
    },
    parse: function (raw) {
      // Legacy 0.18-0.21 format stores raw 8x5 frames directly.
      // savedFrames is a duplicate of the active cell and is intentionally ignored.
      return {
        customchar: raw.customchar,
        displayAnimations: raw.displayAnimations,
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
