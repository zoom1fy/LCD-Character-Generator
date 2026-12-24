import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../assets/js/state/frame-codec.js');
require('../assets/js/state/workspace-storage.js');

const { FrameCodec, Storage } = globalThis.LcdState;

function makeFrame(fill) {
  return Array.from({ length: 8 }, () => Array.from({ length: 5 }, () => fill));
}

function withGlobalLocalStorage(descriptor, fn) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    if (descriptor === null) {
      delete globalThis.localStorage;
    } else {
      Object.defineProperty(globalThis, 'localStorage', descriptor);
    }
    return fn();
  } finally {
    if (original) {
      Object.defineProperty(globalThis, 'localStorage', original);
    } else {
      delete globalThis.localStorage;
    }
  }
}

test('codec: all-zero frame encodes and decodes', () => {
  const frame = makeFrame(0);
  assert.equal(FrameCodec.isValidFrame(frame), true);
  const encoded = FrameCodec.encodeFrame(frame);
  assert.equal(encoded, '0000000000');
  assert.equal(FrameCodec.isEncodedFrame(encoded), true);
  assert.deepEqual(FrameCodec.decodeFrame(encoded), frame);
});

test('codec: all-one frame encodes to ffffffffff', () => {
  const frame = makeFrame(1);
  assert.equal(FrameCodec.encodeFrame(frame), 'ffffffffff');
  assert.deepEqual(FrameCodec.decodeFrame('ffffffffff'), frame);
});

test('codec: hand-computed pattern matches LSB-first row-major bit layout', () => {
  const frame = makeFrame(0);
  // Row-major indices: 0 (0x01), 2 (0x04), 6 (0x40) -> byte 0 = 0x45
  // Index 8 (row 1, col 3) -> byte 1 = 0x01
  frame[0][0] = 1;
  frame[0][2] = 1;
  frame[1][1] = 1;
  frame[1][3] = 1;

  assert.equal(FrameCodec.encodeFrame(frame), '4501000000');

  const decoded = FrameCodec.decodeFrame('4501000000');
  assert.deepEqual(decoded, frame);
  assert.equal(decoded[0][0], 1);
  assert.equal(decoded[0][2], 1);
  assert.equal(decoded[1][1], 1);
  assert.equal(decoded[1][3], 1);
  assert.equal(decoded[0][1], 0);
});

test('codec: asymmetrical pattern roundtrips', () => {
  const frame = makeFrame(0);
  const ones = [[0, 4], [2, 0], [3, 3], [5, 2], [7, 1], [7, 4]];
  for (const [row, col] of ones) {
    frame[row][col] = 1;
  }
  const encoded = FrameCodec.encodeFrame(frame);
  assert.equal(FrameCodec.isEncodedFrame(encoded), true);
  assert.deepEqual(FrameCodec.decodeFrame(encoded), frame);
});

test('codec: decodeFrame returns fresh arrays every time', () => {
  const first = FrameCodec.decodeFrame('4501000000');
  const second = FrameCodec.decodeFrame('4501000000');
  assert.notEqual(first, second);
  for (let row = 0; row < 8; row += 1) {
    assert.notEqual(first[row], second[row]);
  }
  first[0][0] = 0;
  assert.equal(second[0][0], 1);
});

test('codec: invalid frames rejected', () => {
  const badFrames = [
    null,
    undefined,
    'frame',
    [],
    Array.from({ length: 8 }, () => [0, 0, 0, 0]),
    Array.from({ length: 8 }, () => [0, 0, 0, 0, 0, 0]),
    Array.from({ length: 7 }, () => [0, 0, 0, 0, 0]),
    Array.from({ length: 9 }, () => [0, 0, 0, 0, 0]),
    makeFrame(2),
    makeFrame(-1),
    makeFrame('0'),
    makeFrame(true)
  ];
  const wrongType = makeFrame(0);
  wrongType[3][2] = '1';
  badFrames.push(wrongType);
  const sparse = makeFrame(0);
  delete sparse[1];
  badFrames.push(sparse);

  for (const frame of badFrames) {
    assert.equal(FrameCodec.isValidFrame(frame), false);
    assert.throws(() => FrameCodec.encodeFrame(frame), TypeError);
  }
});

test('codec: invalid encoded strings are rejected', () => {
  const invalid = [
    null,
    undefined,
    '',
    '000000000',
    '00000000000',
    '0000000000ff',
    'FFFFFFFFF0',
    '450100000g',
    '4501000000 ',
    ' 4501000000',
    123,
    {}
  ];
  for (const value of invalid) {
    assert.equal(FrameCodec.isEncodedFrame(value), false);
    assert.equal(FrameCodec.decodeFrame(value), null);
  }
  assert.equal(FrameCodec.isEncodedFrame('0123456789abcdef'.slice(0, 10)), true);
});

test('storage: load, save, remove, and backup success using mock', () => {
  const map = new Map();
  const storage = {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, value);
    },
    removeItem(key) {
      map.delete(key);
    }
  };
  const adapter = Storage.createLocalStorageAdapter({ storage });

  assert.deepEqual(adapter.load(), { ok: true, data: null });
  assert.deepEqual(adapter.save('{"v":1}'), { ok: true });
  assert.equal(map.get('workspaceState'), '{"v":1}');
  assert.deepEqual(adapter.load(), { ok: true, data: '{"v":1}' });
  assert.deepEqual(adapter.backup('raw-legacy'), { ok: true });
  assert.equal(map.get('workspaceState.backup'), 'raw-legacy');
  assert.deepEqual(adapter.remove(), { ok: true });
  assert.equal(map.has('workspaceState'), false);
  assert.deepEqual(adapter.load(), { ok: true, data: null });
});

test('storage: custom key is used for load, save, remove, and backup', () => {
  const map = new Map([['custom', 'saved']]);
  const storage = {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, value),
    removeItem: (key) => map.delete(key)
  };
  const adapter = Storage.createLocalStorageAdapter({ storage, key: 'custom' });

  assert.deepEqual(adapter.load(), { ok: true, data: 'saved' });
  assert.deepEqual(adapter.save('next'), { ok: true });
  assert.equal(map.get('custom'), 'next');
  assert.deepEqual(adapter.backup('backup-data'), { ok: true });
  assert.equal(map.get('custom.backup'), 'backup-data');
  assert.deepEqual(adapter.remove(), { ok: true });
  assert.equal(map.has('custom'), false);
});

test('storage: defaults to globalThis.localStorage resolved lazily', () => {
  const map = new Map();
  const mock = {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, value),
    removeItem: (key) => map.delete(key)
  };
  withGlobalLocalStorage({ value: mock, configurable: true, writable: true }, () => {
    const adapter = Storage.createLocalStorageAdapter();
    assert.deepEqual(adapter.save('abc'), { ok: true });
    assert.deepEqual(adapter.load(), { ok: true, data: 'abc' });
    assert.equal(map.get('workspaceState'), 'abc');
  });
});

test('storage: missing storage or unavailable global returns unavailable', () => {
  withGlobalLocalStorage(null, () => {
    const adapter = Storage.createLocalStorageAdapter();
    assert.deepEqual(adapter.load(), { ok: false, error: 'unavailable' });
    assert.deepEqual(adapter.save('x'), { ok: false, error: 'unavailable' });
    assert.deepEqual(adapter.remove(), { ok: false, error: 'unavailable' });
    assert.deepEqual(adapter.backup('x'), { ok: false, error: 'unavailable' });
  });

  const nullAdapter = Storage.createLocalStorageAdapter({ storage: null });
  assert.deepEqual(nullAdapter.load(), { ok: false, error: 'unavailable' });

  const incomplete = Storage.createLocalStorageAdapter({ storage: {} });
  assert.deepEqual(incomplete.load(), { ok: false, error: 'unavailable' });
  assert.deepEqual(incomplete.save('x'), { ok: false, error: 'unavailable' });
});

test('storage: global localStorage getter throwing or SecurityError returns unavailable', () => {
  withGlobalLocalStorage({
    configurable: true,
    get() {
      throw new Error('blocked');
    }
  }, () => {
    const adapter = Storage.createLocalStorageAdapter();
    assert.deepEqual(adapter.load(), { ok: false, error: 'unavailable' });
    assert.deepEqual(adapter.save('x'), { ok: false, error: 'unavailable' });
  });

  withGlobalLocalStorage({
    configurable: true,
    get() {
      throw new DOMException('denied', 'SecurityError');
    }
  }, () => {
    const adapter = Storage.createLocalStorageAdapter();
    assert.deepEqual(adapter.load(), { ok: false, error: 'unavailable' });
    assert.deepEqual(adapter.save('x'), { ok: false, error: 'unavailable' });
    assert.deepEqual(adapter.remove(), { ok: false, error: 'unavailable' });
    assert.deepEqual(adapter.backup('x'), { ok: false, error: 'unavailable' });
  });
});

test('storage: getter throwing on provided storage options is reported as unavailable', () => {
  const options = {
    get storage() {
      throw new Error('no access');
    }
  };
  const adapter = Storage.createLocalStorageAdapter(options);
  assert.deepEqual(adapter.load(), { ok: false, error: 'unavailable' });
  assert.deepEqual(adapter.save('x'), { ok: false, error: 'unavailable' });
});

test('storage: quota errors are classified as quota', () => {
  const errors = [
    new DOMException('full', 'QuotaExceededError'),
    { name: 'NS_ERROR_DOM_QUOTA_REACHED', message: 'full' },
    { code: 22 },
    { code: 1014 }
  ];
  for (const error of errors) {
    const storage = {
      setItem() {
        throw error;
      },
      getItem() {
        return null;
      },
      removeItem() {}
    };
    const adapter = Storage.createLocalStorageAdapter({ storage });
    assert.deepEqual(adapter.save('x'), { ok: false, error: 'quota' });
    assert.deepEqual(adapter.backup('x'), { ok: false, error: 'quota' });
  }
});

test('storage: general read/write/remove failures are classified', () => {
  const readFailing = Storage.createLocalStorageAdapter({
    storage: {
      getItem() {
        throw new Error('read boom');
      }
    }
  });
  assert.deepEqual(readFailing.load(), { ok: false, error: 'read_failed' });

  const writeFailing = Storage.createLocalStorageAdapter({
    storage: {
      setItem() {
        throw new Error('write boom');
      }
    }
  });
  assert.deepEqual(writeFailing.save('x'), { ok: false, error: 'write_failed' });
  assert.deepEqual(writeFailing.backup('x'), { ok: false, error: 'write_failed' });

  const removeFailing = Storage.createLocalStorageAdapter({
    storage: {
      removeItem() {
        throw new Error('remove boom');
      }
    }
  });
  assert.deepEqual(removeFailing.remove(), { ok: false, error: 'write_failed' });
});

test('storage: SecurityError during operations returns unavailable', () => {
  const security = new DOMException('denied', 'SecurityError');
  const adapter = Storage.createLocalStorageAdapter({
    storage: {
      getItem() {
        throw security;
      },
      setItem() {
        throw security;
      },
      removeItem() {
        throw security;
      }
    }
  });
  assert.deepEqual(adapter.load(), { ok: false, error: 'unavailable' });
  assert.deepEqual(adapter.save('x'), { ok: false, error: 'unavailable' });
  assert.deepEqual(adapter.remove(), { ok: false, error: 'unavailable' });
});
