import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../assets/js/state/frame-codec.js');
require('../assets/js/state/workspace-storage.js');
require('../assets/js/state/workspace-format.js');
require('../assets/js/state/workspace-parser.js');
require('../assets/js/state/parsers/compact-v2.js');
require('../assets/js/state/parsers/display-animations-v1.js');
require('../assets/js/state/parsers/legacy-cell-animations.js');

const {
  FrameCodec,
  Schema,
  StateFormatError,
  parseWorkspaceState,
  getRegisteredParsers
} = globalThis.LcdState;

const HEX_10 = /^[0-9a-f]{10}$/;

function makeFrame(fill = 0) {
  return Array.from({ length: 8 }, () => Array.from({ length: 5 }, () => fill));
}

function makePatternFrame(seed = 1) {
  return Array.from({ length: 8 }, (_, row) =>
    Array.from({ length: 5 }, (_, col) => ((row * 5 + col + seed) % 3 === 0 ? 1 : 0))
  );
}

function makePins(overrides = {}) {
  return { ...Schema.DEFAULT_PINS, ...overrides };
}

function makeAnimations(fill = null) {
  const animations = {};
  for (const [config, spec] of Object.entries(Schema.SUPPORTED_CONFIGS)) {
    animations[config] = Array.from({ length: spec.cellCount }, () => []);
  }
  if (fill) {
    for (const [config, cells] of Object.entries(fill)) {
      animations[config] = cells;
    }
  }
  return animations;
}

function makeCanonicalState(overrides = {}) {
  return {
    customchar: makePatternFrame(0),
    displayAnimations: makeAnimations(),
    currentConfig: '16x2',
    currentCellIndex: 0,
    fps: 2,
    projectionEnabled: false,
    progmemEnabled: false,
    pins: makePins(),
    ...overrides
  };
}

function assertStateError(fn, code) {
  assert.throws(fn, (error) => {
    assert.ok(error instanceof StateFormatError, 'expected StateFormatError');
    assert.ok(error instanceof Error);
    assert.equal(error.name, 'StateFormatError');
    assert.equal(error.code, code);
    assert.equal(typeof error.message, 'string');
    assert.ok(error.message.length > 0);
    return true;
  });
}

test('v2 serialize -> parse round-trip preserves canonical state and encoding', () => {
  const displayAnimations = makeAnimations();
  const frameA = makePatternFrame(1);
  const frameB = makePatternFrame(2);
  const frameOnes = makeFrame(1);
  const frameZeros = makeFrame(0);
  const customchar = makePatternFrame(4);

  displayAnimations['16x2'][0] = [frameA, frameB];
  displayAnimations['16x2'][31] = [frameOnes];
  displayAnimations['20x4'][0] = [frameZeros];
  displayAnimations['20x4'][79] = [frameB, frameA];

  const state = makeCanonicalState({
    customchar,
    displayAnimations,
    currentConfig: '20x4',
    currentCellIndex: 79,
    fps: 12,
    projectionEnabled: true,
    progmemEnabled: true,
    pins: makePins({ rs: 1, enable: 2, d4: 3, d5: 4, d6: 5, d7: 6 })
  });
  const snapshot = structuredClone(state);

  const serialized = Schema.serializeWorkspaceState(state, { appVersion: '0.22.0' });

  assert.equal(serialized.format, Schema.FORMAT_ID);
  assert.equal(serialized.format, 'lcd-character-generator-state');
  assert.equal(serialized.schemaVersion, 2);
  assert.equal(serialized.version, '0.22.0');
  assert.equal('savedFrames' in serialized, false);
  assert.equal(JSON.stringify(serialized).includes('savedFrames'), false);
  assert.equal(serialized.customchar, FrameCodec.encodeFrame(customchar));
  assert.match(serialized.customchar, HEX_10);
  assert.equal(serialized.currentConfig, '20x4');
  assert.equal(serialized.currentCellIndex, 79);
  assert.equal(serialized.fps, 12);
  assert.equal(serialized.projectionEnabled, true);
  assert.equal(serialized.progmemEnabled, true);
  assert.deepEqual(serialized.pins, state.pins);

  assert.equal(serialized.animations['16x2'].length, 32);
  assert.equal(serialized.animations['20x4'].length, 80);
  assert.deepEqual(serialized.animations['16x2'][0], [
    FrameCodec.encodeFrame(frameA),
    FrameCodec.encodeFrame(frameB)
  ]);
  assert.deepEqual(serialized.animations['16x2'][31], ['ffffffffff']);
  assert.deepEqual(serialized.animations['20x4'][0], ['0000000000']);
  assert.deepEqual(serialized.animations['20x4'][79], [
    FrameCodec.encodeFrame(frameB),
    FrameCodec.encodeFrame(frameA)
  ]);

  for (const cells of Object.values(serialized.animations)) {
    for (const cell of cells) {
      assert.ok(Array.isArray(cell));
      for (const encoded of cell) {
        assert.equal(FrameCodec.isEncodedFrame(encoded), true);
      }
    }
  }

  const canonical = Schema.normalizeWorkspaceState(state);
  assert.deepEqual(parseWorkspaceState(serialized), canonical);
  assert.deepEqual(parseWorkspaceState(JSON.stringify(serialized)), canonical);
  assert.deepEqual(state, snapshot, 'state must not be mutated');

  const compactJson = Schema.serializeToJson(state, { appVersion: '0.22.0' });
  assert.equal(compactJson, JSON.stringify(serialized));
  assert.equal(compactJson.includes('\n'), false);

  const defaultVersion = Schema.serializeWorkspaceState(state);
  assert.equal(defaultVersion.version, 'unknown');
  assert.deepEqual(parseWorkspaceState(defaultVersion), canonical);
});

test('v2 compacts all cells/configs and pads missing configs and cells', () => {
  const displayAnimations = makeAnimations();
  for (let i = 0; i < 32; i += 1) {
    displayAnimations['16x2'][i] = [makePatternFrame(i)];
  }
  for (let i = 0; i < 80; i += 1) {
    displayAnimations['20x4'][i] = [makePatternFrame(i + 3), makePatternFrame(i + 4)];
  }

  const state = makeCanonicalState({ displayAnimations, currentConfig: '20x4' });
  const serialized = Schema.serializeWorkspaceState(state);
  assert.equal(serialized.animations['16x2'].length, 32);
  assert.equal(serialized.animations['20x4'].length, 80);
  assert.equal(serialized.animations['16x2'][17].length, 1);
  assert.equal(serialized.animations['20x4'][79].length, 2);
  assert.deepEqual(parseWorkspaceState(serialized), Schema.normalizeWorkspaceState(state));

  const paddingRaw = {
    format: Schema.FORMAT_ID,
    schemaVersion: 2,
    version: '0.22.0',
    customchar: FrameCodec.encodeFrame(makePatternFrame(0)),
    animations: {
      '16x2': [['ffffffffff']]
    },
    currentConfig: '20x4',
    currentCellIndex: 79,
    fps: 4,
    projectionEnabled: false,
    progmemEnabled: false,
    pins: { rs: 12, enable: 11, d4: 5, d5: 4, d6: 3, d7: 2 }
  };
  const parsed = parseWorkspaceState(paddingRaw);
  assert.equal(parsed.displayAnimations['16x2'].length, 32);
  assert.equal(parsed.displayAnimations['20x4'].length, 80);
  assert.deepEqual(parsed.displayAnimations['16x2'][0], [makeFrame(1)]);
  assert.deepEqual(parsed.displayAnimations['16x2'][1], []);
  assert.deepEqual(parsed.displayAnimations['16x2'][31], []);
  assert.deepEqual(parsed.displayAnimations['20x4'][0], []);
  assert.deepEqual(parsed.displayAnimations['20x4'][79], []);

  const noConfigsRaw = {
    schemaVersion: 2,
    customchar: FrameCodec.encodeFrame(makeFrame(0)),
    animations: {}
  };
  const emptyParsed = parseWorkspaceState(noConfigsRaw);
  assert.deepEqual(emptyParsed.displayAnimations, makeAnimations());
  assert.equal(emptyParsed.currentConfig, '16x2');
  assert.equal(emptyParsed.currentCellIndex, 0);
  assert.equal(emptyParsed.fps, 2);
  assert.equal(emptyParsed.projectionEnabled, false);
  assert.equal(emptyParsed.progmemEnabled, false);
  assert.deepEqual(emptyParsed.pins, Schema.DEFAULT_PINS);
});

test('legacy 0.18-0.21 state loads raw displayAnimations, ignores savedFrames, fills missing configs', () => {
  const customchar = makePatternFrame(3);
  const frameA = makePatternFrame(5);
  const frameB = makePatternFrame(6);
  const cells = Array.from({ length: 32 }, () => []);
  cells[0] = [frameA, frameB];
  cells[3] = [makeFrame(1)];

  const raw = {
    version: '0.21.0',
    customchar,
    fps: 7,
    savedFrames: [{ not: 'a frame' }],
    currentCellIndex: 3,
    displayAnimations: {
      '16x2': cells
    },
    currentConfig: '16x2',
    projectionEnabled: true,
    progmemEnabled: false
  };

  const parsed = parseWorkspaceState(JSON.stringify(raw));
  assert.deepEqual(parsed.customchar, customchar);
  assert.equal(parsed.currentConfig, '16x2');
  assert.equal(parsed.currentCellIndex, 3);
  assert.equal(parsed.fps, 7);
  assert.equal(parsed.projectionEnabled, true);
  assert.equal(parsed.progmemEnabled, false);
  assert.equal('savedFrames' in parsed, false);
  assert.deepEqual(parsed.displayAnimations['16x2'][0], [frameA, frameB]);
  assert.deepEqual(parsed.displayAnimations['16x2'][1], []);
  assert.deepEqual(parsed.displayAnimations['16x2'][3], [makeFrame(1)]);
  assert.equal(parsed.displayAnimations['16x2'].length, 32);
  assert.equal(parsed.displayAnimations['20x4'].length, 80);
  assert.ok(parsed.displayAnimations['20x4'].every((cell) => cell.length === 0));
  assert.deepEqual(parsed.pins, Schema.DEFAULT_PINS);
  assert.notEqual(parsed.pins, Schema.DEFAULT_PINS);

  const weirdVersion = parseWorkspaceState({
    version: 'some-brand-new-looking-but-legacy-string',
    customchar,
    displayAnimations: { '16x2': cells }
  });
  assert.deepEqual(weirdVersion.customchar, customchar);
  assert.deepEqual(weirdVersion.displayAnimations['16x2'][0], [frameA, frameB]);

  const missingVersion = parseWorkspaceState({
    customchar,
    displayAnimations: { '16x2': cells }
  });
  assert.deepEqual(missingVersion.displayAnimations['16x2'][0], [frameA, frameB]);
});

test('pre-0.18 flat cellAnimations loads for 16x2 and 20x4 with defaulted or explicit config', () => {
  const customchar = makePatternFrame(2);
  const frameA = makePatternFrame(7);
  const frameB = makePatternFrame(8);

  const cells16 = Array.from({ length: 32 }, () => []);
  cells16[2] = [frameA, frameB];
  const state16 = parseWorkspaceState({
    customchar,
    fps: 9,
    cellAnimations: cells16
  });
  assert.equal(state16.currentConfig, '16x2');
  assert.equal(state16.currentCellIndex, 0);
  assert.equal(state16.fps, 9);
  assert.deepEqual(state16.displayAnimations['16x2'][2], [frameA, frameB]);
  assert.equal(state16.displayAnimations['16x2'].length, 32);
  assert.equal(state16.displayAnimations['20x4'].length, 80);
  assert.ok(state16.displayAnimations['20x4'].every((cell) => cell.length === 0));
  assert.deepEqual(state16.pins, Schema.DEFAULT_PINS);

  const cells20 = Array.from({ length: 80 }, () => []);
  cells20[79] = [frameB];
  const state20 = parseWorkspaceState({
    version: '0.17.0',
    customchar,
    fps: '11',
    currentConfig: '20x4',
    currentCellIndex: 79,
    cellAnimations: cells20,
    projectionEnabled: 1,
    progmemEnabled: true
  });
  assert.equal(state20.currentConfig, '20x4');
  assert.equal(state20.currentCellIndex, 79);
  assert.equal(state20.fps, 11);
  assert.equal(state20.projectionEnabled, false);
  assert.equal(state20.progmemEnabled, true);
  assert.deepEqual(state20.displayAnimations['20x4'][79], [frameB]);
  assert.equal(state20.displayAnimations['20x4'].length, 80);
  assert.ok(state20.displayAnimations['16x2'].every((cell) => cell.length === 0));

  const invalidConfig = parseWorkspaceState({
    customchar,
    currentConfig: '40x2',
    cellAnimations: cells16
  });
  assert.equal(invalidConfig.currentConfig, '16x2');
  assert.deepEqual(invalidConfig.displayAnimations['16x2'][2], [frameA, frameB]);
});

test('pre-0.18 savedFrames fallback creates cell 0 and old version strings do not crash', () => {
  const customchar = makePatternFrame(9);
  const frameA = makePatternFrame(10);
  const frameB = makePatternFrame(11);

  for (const version of [undefined, '0.17.0', 'not-a-version']) {
    const raw = {
      customchar,
      fps: 3,
      currentConfig: '16x2',
      currentCellIndex: 0,
      savedFrames: [frameA, frameB]
    };
    if (version !== undefined) {
      raw.version = version;
    }
    const parsed = parseWorkspaceState(raw);
    assert.deepEqual(parsed.displayAnimations['16x2'][0], [frameA, frameB]);
    assert.deepEqual(parsed.displayAnimations['16x2'][1], []);
    assert.equal(parsed.displayAnimations['16x2'].length, 32);
    assert.equal('savedFrames' in parsed, false);
  }
});

test('legacy 0.18-ish savedFrames-only state and oversize arrays truncate to 128 frames', () => {
  const customchar = makePatternFrame(12);
  const frames = Array.from({ length: 133 }, (_, i) => makePatternFrame(i));
  const savedOnly = parseWorkspaceState({
    version: '0.18.0',
    customchar,
    fps: 5,
    savedFrames: frames,
    currentConfig: '16x2'
  });
  assert.equal(savedOnly.displayAnimations['16x2'][0].length, 128);
  assert.deepEqual(savedOnly.displayAnimations['16x2'][0], frames.slice(0, 128));
  assert.equal('savedFrames' in savedOnly, false);

  const legacyDisplay = parseWorkspaceState({
    version: '0.18.0',
    customchar,
    savedFrames: 'junk',
    displayAnimations: {
      '16x2': [[...frames]]
    }
  });
  assert.equal(legacyDisplay.displayAnimations['16x2'][0].length, 128);
  assert.deepEqual(
    legacyDisplay.displayAnimations['16x2'][0],
    frames.slice(0, 128)
  );
});

test('v2 compact raw oversize frames truncate and extra cells are ignored', () => {
  const customchar = FrameCodec.encodeFrame(makePatternFrame(0));
  const frames = Array.from({ length: 132 }, (_, i) =>
    FrameCodec.encodeFrame(makePatternFrame(i))
  );
  const cells = Array.from({ length: 35 }, (_, i) =>
    i === 0 ? frames : i === 34 ? [null] : []
  );
  const raw = {
    schemaVersion: 2,
    customchar,
    animations: {
      '16x2': cells,
      unknownConfig: { bogus: true }
    }
  };
  const parsed = parseWorkspaceState(raw);
  assert.equal(parsed.displayAnimations['16x2'].length, 32);
  assert.equal(parsed.displayAnimations['16x2'][0].length, 128);
  assert.deepEqual(
    parsed.displayAnimations['16x2'][0],
    frames.slice(0, 128).map((encoded) => FrameCodec.decodeFrame(encoded))
  );
  assert.equal('unknownConfig' in parsed.displayAnimations, false);
});

test('validation errors: invalid JSON, null/array/primitive input, unknown format/version', () => {
  assertStateError(() => parseWorkspaceState('{bad json'), 'INVALID_JSON');
  assertStateError(() => parseWorkspaceState(''), 'INVALID_JSON');

  assertStateError(() => parseWorkspaceState('null'), 'INVALID_STATE');
  assertStateError(() => parseWorkspaceState('[]'), 'INVALID_STATE');
  assertStateError(() => parseWorkspaceState(null), 'INVALID_STATE');
  assertStateError(() => parseWorkspaceState([]), 'INVALID_STATE');
  assertStateError(() => parseWorkspaceState(undefined), 'INVALID_STATE');
  assertStateError(() => parseWorkspaceState(42), 'INVALID_STATE');

  assert.throws(
    () => parseWorkspaceState({ schemaVersion: 99 }),
    (error) => {
      assert.ok(error instanceof StateFormatError);
      assert.equal(error.code, 'UNSUPPORTED_VERSION');
      assert.match(error.message, /99/);
      return true;
    }
  );
  assert.throws(
    () => parseWorkspaceState({ schemaVersion: 1 }),
    (error) => error instanceof StateFormatError && error.code === 'UNSUPPORTED_VERSION'
  );
  assert.throws(
    () => parseWorkspaceState({ schemaVersion: '3' }),
    (error) =>
      error instanceof StateFormatError &&
      error.code === 'UNSUPPORTED_VERSION' &&
      error.message.includes('3')
  );

  assertStateError(() => parseWorkspaceState({}), 'UNSUPPORTED_FORMAT');
  assertStateError(() => parseWorkspaceState({ foo: 'bar' }), 'UNSUPPORTED_FORMAT');
});

test('validation errors: customchar, frame dimensions/values, animations shapes', () => {
  assertStateError(
    () => Schema.normalizeWorkspaceState(null),
    'INVALID_STATE'
  );
  assertStateError(
    () => Schema.normalizeWorkspaceState([]),
    'INVALID_STATE'
  );

  const base = makeCanonicalState();
  const badCustom = structuredClone(base);
  badCustom.customchar = makeFrame(0).slice(0, 7);
  assertStateError(
    () => Schema.normalizeWorkspaceState(badCustom),
    'INVALID_CUSTOMCHAR'
  );

  const badCustomValue = structuredClone(base);
  badCustomValue.customchar[0][0] = 2;
  assertStateError(
    () => Schema.normalizeWorkspaceState(badCustomValue),
    'INVALID_CUSTOMCHAR'
  );

  assertStateError(
    () =>
      parseWorkspaceState({
        schemaVersion: 2,
        customchar: 'zzzzzzzzzz',
        animations: {}
      }),
    'INVALID_CUSTOMCHAR'
  );
  assertStateError(
    () =>
      parseWorkspaceState({
        customchar: makeFrame(0).slice(0, 6),
        displayAnimations: { '16x2': [] }
      }),
    'INVALID_CUSTOMCHAR'
  );
  assertStateError(
    () => parseWorkspaceState({ cellAnimations: [] }),
    'INVALID_CUSTOMCHAR'
  );

  for (const mutate of [
    (state) => {
      state.displayAnimations['16x2'][0] = [[...makeFrame(0)].slice(0, 7)];
    },
    (state) => {
      const frame = makeFrame(0);
      frame[0][0] = 2;
      state.displayAnimations['16x2'][0] = [frame];
    },
    (state) => {
      const frame = makeFrame(0);
      frame[0][0] = '1';
      state.displayAnimations['16x2'][0] = [frame];
    },
    (state) => {
      state.displayAnimations['20x4'][10] = [[1, 2, 3]];
    }
  ]) {
    const state = makeCanonicalState();
    mutate(state);
    assertStateError(() => Schema.normalizeWorkspaceState(state), 'INVALID_FRAME');
  }

  assertStateError(
    () =>
      parseWorkspaceState({
        customchar: makeFrame(0),
        displayAnimations: { '16x2': [[{ bad: 'frame' }]] }
      }),
    'INVALID_FRAME'
  );

  for (const displayAnimations of [
    null,
    'bad',
    [],
    { '16x2': {} },
    { '16x2': 'bad' },
    { '16x2': [[]], '20x4': {} }
  ]) {
    const state = makeCanonicalState({ displayAnimations });
    assertStateError(() => Schema.normalizeWorkspaceState(state), 'INVALID_ANIMATIONS');
  }

  const invalidNestedFrame = makeCanonicalState({
    displayAnimations: { '16x2': [[makeFrame(0)]], '20x4': [[[]]] }
  });
  assertStateError(
    () => Schema.normalizeWorkspaceState(invalidNestedFrame),
    'INVALID_FRAME'
  );

  assertStateError(
    () =>
      parseWorkspaceState({
        schemaVersion: 2,
        customchar: FrameCodec.encodeFrame(makeFrame(0))
      }),
    'INVALID_ANIMATIONS'
  );
  assertStateError(
    () =>
      parseWorkspaceState({
        schemaVersion: 2,
        customchar: FrameCodec.encodeFrame(makeFrame(0)),
        animations: []
      }),
    'INVALID_ANIMATIONS'
  );
  assertStateError(
    () =>
      parseWorkspaceState({
        schemaVersion: 2,
        customchar: FrameCodec.encodeFrame(makeFrame(0)),
        animations: { '16x2': {} }
      }),
    'INVALID_ANIMATIONS'
  );
  assertStateError(
    () =>
      parseWorkspaceState({
        schemaVersion: 2,
        customchar: FrameCodec.encodeFrame(makeFrame(0)),
        animations: { '16x2': [[null]] }
      }),
    'INVALID_FRAME'
  );
});

test('fps is coerced and clamped; booleans are strict', () => {
  const cases = [
    [0, 1],
    [-10, 1],
    [1, 1],
    [24, 24],
    [25, 24],
    [1000, 24],
    ['10', 10],
    [' 7 ', 7],
    ['0', 1],
    ['999', 24],
    ['abc', 2],
    ['', 2],
    [NaN, 2],
    [Infinity, 2],
    [-Infinity, 2],
    [undefined, 2],
    [null, 2],
    [true, 2]
  ];
  for (const [input, expected] of cases) {
    const parsed = Schema.normalizeWorkspaceState(makeCanonicalState({ fps: input }));
    assert.equal(parsed.fps, expected, `fps input ${String(input)}`);
  }

  const flags = Schema.normalizeWorkspaceState(
    makeCanonicalState({ projectionEnabled: 1, progmemEnabled: 'true' })
  );
  assert.equal(flags.projectionEnabled, false);
  assert.equal(flags.progmemEnabled, false);
  const truthy = Schema.normalizeWorkspaceState(
    makeCanonicalState({ projectionEnabled: true, progmemEnabled: true })
  );
  assert.equal(truthy.projectionEnabled, true);
  assert.equal(truthy.progmemEnabled, true);
});

test('currentConfig and currentCellIndex fallbacks and bounds', () => {
  const configCases = [
    ['16x2', 31, '16x2', 31],
    ['16x2', 32, '16x2', 0],
    ['20x4', 79, '20x4', 79],
    ['20x4', 80, '20x4', 0],
    ['20x4', -1, '20x4', 0],
    ['20x4', 2.5, '20x4', 0],
    ['20x4', '5', '20x4', 0],
    ['20x4', NaN, '20x4', 0],
    ['40x2', 50, '16x2', 0],
    [null, 5, '16x2', 5],
    [undefined, 1, '16x2', 1],
    [{}, 1, '16x2', 1]
  ];
  for (const [config, index, expectedConfig, expectedIndex] of configCases) {
    const parsed = Schema.normalizeWorkspaceState(
      makeCanonicalState({ currentConfig: config, currentCellIndex: index })
    );
    assert.equal(parsed.currentConfig, expectedConfig, `config ${String(config)}`);
    assert.equal(
      parsed.currentCellIndex,
      expectedIndex,
      `cell index ${String(index)} for ${String(config)}`
    );
  }
});

test('pins sanitization uses per-field defaults and fresh objects', () => {
  assert.deepEqual(Schema.normalizePins(undefined), Schema.DEFAULT_PINS);
  assert.deepEqual(Schema.normalizePins(null), Schema.DEFAULT_PINS);
  assert.deepEqual(Schema.normalizePins('bad'), Schema.DEFAULT_PINS);
  assert.notEqual(Schema.normalizePins(undefined), Schema.DEFAULT_PINS);

  const normalized = Schema.normalizePins({
    rs: 0,
    enable: 255,
    d4: '13',
    d5: 256,
    d6: -1,
    d7: 1.5,
    extra: 9
  });
  assert.deepEqual(normalized, {
    rs: 0,
    enable: 255,
    d4: 13,
    d5: Schema.DEFAULT_PINS.d5,
    d6: Schema.DEFAULT_PINS.d6,
    d7: Schema.DEFAULT_PINS.d7
  });
  assert.equal('extra' in normalized, false);

  const stringsAndInvalid = Schema.normalizePins({
    rs: ' 7 ',
    enable: '',
    d4: 'abc',
    d5: '255',
    d6: '0',
    d7: NaN
  });
  assert.deepEqual(stringsAndInvalid, {
    rs: 7,
    enable: Schema.DEFAULT_PINS.enable,
    d4: Schema.DEFAULT_PINS.d4,
    d5: 255,
    d6: 0,
    d7: Schema.DEFAULT_PINS.d7
  });

  const source = { rs: 1 };
  const first = Schema.normalizePins(source);
  const second = Schema.normalizePins(source);
  assert.notEqual(first, second);
  assert.notEqual(first, source);

  const parsed = parseWorkspaceState({
    customchar: makeFrame(0),
    displayAnimations: { '16x2': [] },
    pins: { rs: ' 9 ', enable: 300, d4: 12 }
  });
  assert.equal(parsed.pins.rs, 9);
  assert.equal(parsed.pins.enable, 11);
  assert.equal(parsed.pins.d4, 12);
  assert.equal(parsed.pins.d5, 4);
});

test('extra and missing cells/config keys are normalized without mutating input', () => {
  const frame = makePatternFrame(4);
  const cells = Array.from({ length: 36 }, () => []);
  cells[0] = [frame];
  cells[5] = [frame, frame];
  cells[34] = null;
  cells[35] = 'garbage';
  const sparse = [ [frame], , [frame] ];

  const raw = {
    customchar: makePatternFrame(1),
    displayAnimations: {
      '16x2': cells,
      '20x4': sparse,
      bogus: { not: 'cells' }
    },
    currentConfig: '16x2',
    currentCellIndex: 5,
    fps: 2
  };
  const snapshot = structuredClone(raw);
  const parsed = Schema.normalizeWorkspaceState(raw);
  assert.equal(parsed.displayAnimations['16x2'].length, 32);
  assert.deepEqual(parsed.displayAnimations['16x2'][0], [frame]);
  assert.deepEqual(parsed.displayAnimations['16x2'][1], []);
  assert.deepEqual(parsed.displayAnimations['16x2'][5], [frame, frame]);
  assert.equal(parsed.displayAnimations['16x2'].length, 32);
  assert.equal('bogus' in parsed.displayAnimations, false);
  assert.equal(parsed.displayAnimations['20x4'].length, 80);
  assert.deepEqual(parsed.displayAnimations['20x4'][0], [frame]);
  assert.deepEqual(parsed.displayAnimations['20x4'][1], []);
  assert.deepEqual(parsed.displayAnimations['20x4'][2], [frame]);
  assert.deepEqual(parsed.displayAnimations['20x4'][80 - 1], []);
  assert.deepEqual(raw, snapshot, 'input must not be mutated');

  parsed.displayAnimations['16x2'][0][0][0][0] =
    parsed.displayAnimations['16x2'][0][0][0][0] === 1 ? 0 : 1;
  assert.deepEqual(raw, snapshot, 'result must be deep-cloned from input');
});

test('normalizeWorkspaceState handles missing/null config keys and missing cells', () => {
  const parsed = Schema.normalizeWorkspaceState(
    makeCanonicalState({
      displayAnimations: {
        '16x2': null,
        '20x4': undefined
      }
    })
  );
  assert.equal(parsed.displayAnimations['16x2'].length, 32);
  assert.equal(parsed.displayAnimations['20x4'].length, 80);
  assert.ok(parsed.displayAnimations['16x2'].every((cell) => Array.isArray(cell) && cell.length === 0));
  assert.ok(parsed.displayAnimations['20x4'].every((cell) => Array.isArray(cell) && cell.length === 0));

  const sparseCells = Array.from({ length: 32 }, () => []);
  delete sparseCells[1];
  const fromSparse = Schema.normalizeWorkspaceState(
    makeCanonicalState({
      displayAnimations: { '16x2': sparseCells, '20x4': [] }
    })
  );
  assert.deepEqual(fromSparse.displayAnimations['16x2'][1], []);
  assert.equal(fromSparse.displayAnimations['16x2'].length, 32);
});

test('frames beyond MAX_FRAMES are truncated during normalization and serialization', () => {
  const frames = Array.from({ length: 140 }, (_, i) => makePatternFrame(i));
  const state = makeCanonicalState({
    displayAnimations: {
      '16x2': [[...frames]],
      '20x4': []
    }
  });
  const parsed = Schema.normalizeWorkspaceState(state);
  assert.equal(parsed.displayAnimations['16x2'][0].length, 128);
  assert.deepEqual(parsed.displayAnimations['16x2'][0], frames.slice(0, 128));

  const serialized = Schema.serializeWorkspaceState(state);
  assert.equal(serialized.animations['16x2'][0].length, 128);
  const roundTripped = parseWorkspaceState(serialized);
  assert.equal(roundTripped.displayAnimations['16x2'][0].length, 128);
  assert.deepEqual(roundTripped.displayAnimations['16x2'][0], frames.slice(0, 128));
});

test('parser registry has parsers in expected order and parse errors are mapped correctly', () => {
  const ids = getRegisteredParsers().map((parser) => parser.id);
  assert.deepEqual(ids.slice(0, 3), [
    'compact-v2',
    'display-animations-v1',
    'legacy-cell-animations'
  ]);

  globalThis.LcdState.registerParser({
    id: 'test-error-parser',
    canParse: (raw) => raw && raw.testParserKind === 'unexpected',
    parse: () => {
      throw new RangeError('boom');
    }
  });

  assert.throws(
    () =>
      parseWorkspaceState({
        testParserKind: 'unexpected'
      }),
    (error) => {
      assert.ok(error instanceof StateFormatError);
      assert.equal(error.code, 'PARSE_FAILED');
      assert.match(error.message, /boom/);
      return true;
    }
  );

  globalThis.LcdState.registerParser({
    id: 'test-canonical-error-parser',
    canParse: (raw) => raw && raw.testParserKind === 'canonical',
    parse: () => {
      throw new StateFormatError('INVALID_ANIMATIONS', 'custom parser error');
    }
  });

  assert.throws(
    () =>
      parseWorkspaceState({
        testParserKind: 'canonical'
      }),
    (error) => {
      assert.ok(error instanceof StateFormatError);
      assert.equal(error.code, 'INVALID_ANIMATIONS');
      assert.equal(error.message, 'custom parser error');
      return true;
    }
  );
});
