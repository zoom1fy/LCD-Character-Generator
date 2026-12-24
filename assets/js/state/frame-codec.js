(function (global) {
  'use strict';

  const ns = global.LcdState || (global.LcdState = {});

  const ROWS = 8;
  const COLS = 5;
  const HEX_PATTERN = /^[0-9a-f]{10}$/;

  function isValidFrame(frame) {
    if (!Array.isArray(frame) || frame.length !== ROWS) {
      return false;
    }
    for (let row = 0; row < ROWS; row += 1) {
      const cells = frame[row];
      if (!Array.isArray(cells) || cells.length !== COLS) {
        return false;
      }
      for (let col = 0; col < COLS; col += 1) {
        const value = cells[col];
        if (typeof value !== 'number' || (value !== 0 && value !== 1)) {
          return false;
        }
      }
    }
    return true;
  }

  function isEncodedFrame(value) {
    return typeof value === 'string' && HEX_PATTERN.test(value);
  }

  function encodeFrame(frame) {
    if (!isValidFrame(frame)) {
      throw new TypeError('Frame must be an 8x5 array of numbers containing only 0 or 1');
    }

    const bytes = new Array(5).fill(0);
    for (let row = 0; row < ROWS; row += 1) {
      for (let col = 0; col < COLS; col += 1) {
        if (frame[row][col] === 1) {
          const bitIndex = row * COLS + col;
          const byteIndex = Math.floor(bitIndex / 8);
          const bitOffset = bitIndex % 8;
          bytes[byteIndex] |= (1 << bitOffset);
        }
      }
    }

    let encoded = '';
    for (let i = 0; i < bytes.length; i += 1) {
      encoded += bytes[i].toString(16).padStart(2, '0');
    }
    return encoded;
  }

  function decodeFrame(encoded) {
    if (!isEncodedFrame(encoded)) {
      return null;
    }

    const bytes = [];
    for (let i = 0; i < 5; i += 1) {
      bytes.push(parseInt(encoded.slice(i * 2, i * 2 + 2), 16));
    }

    const frame = [];
    for (let row = 0; row < ROWS; row += 1) {
      const cells = [];
      for (let col = 0; col < COLS; col += 1) {
        const bitIndex = row * COLS + col;
        const byteIndex = Math.floor(bitIndex / 8);
        const bitOffset = bitIndex % 8;
        cells.push((bytes[byteIndex] >> bitOffset) & 1);
      }
      frame.push(cells);
    }
    return frame;
  }

  ns.FrameCodec = {
    isValidFrame: isValidFrame,
    isEncodedFrame: isEncodedFrame,
    encodeFrame: encodeFrame,
    decodeFrame: decodeFrame
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
