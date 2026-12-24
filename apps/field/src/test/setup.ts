// Function types the mocks below use, named here: jest's hoisting refuses a parameter name inside an
// inline function type in a mock's factory.
type MockProgress = (progress: { bytesSent: number; totalBytes: number }) => void;
interface MockPushToken {
  type: string;
  data: string;
}
type MockListener<T> = (value: T) => void;
interface MockManipulation {
  resize: (size: unknown) => MockManipulation;
  renderAsync: () => Promise<{
    saveAsync: () => Promise<{ uri: string; width: number; height: number }>;
  }>;
}

// The native modules the screens and stores use, mocked for jest-expo: the secure store as an
// in-memory map per test, the fingerprint check as never available unless a test says otherwise.
// Jest 30.5 leaves Expo's lazy globals alone at teardown, so no workaround is needed for them.
jest.mock('expo-secure-store', () => {
  const values = new Map<string, string>();
  return {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY',
    getItemAsync: jest.fn((key: string) => Promise.resolve(values.get(key) ?? null)),
    setItemAsync: jest.fn((key: string, value: string) => {
      values.set(key, value);
      return Promise.resolve();
    }),
    deleteItemAsync: jest.fn((key: string) => {
      values.delete(key);
      return Promise.resolve();
    }),
    __values: values,
  };
});

/** The part of Node's crypto the expo-crypto mock uses. */
interface MockNodeCrypto {
  randomUUID(): string;
  randomBytes(count: number): Uint8Array;
  createHash(algorithm: string): { update(data: string): { digest(encoding: 'hex'): string } };
}

// expo-crypto's native module, with Node's own random source and SHA-256 in its place.
jest.mock('expo-crypto', () => {
  const node = jest.requireActual('node:crypto') as MockNodeCrypto;
  return {
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    CryptoEncoding: { HEX: 'hex' },
    randomUUID: jest.fn(() => node.randomUUID()),
    getRandomBytes: jest.fn((count: number) => new Uint8Array(node.randomBytes(count))),
    digestStringAsync: jest.fn((_algorithm: string, data: string) =>
      Promise.resolve(node.createHash('sha256').update(data).digest('hex')),
    ),
    // F3: the SHA-256 of a drawn signature's bytes, as an ArrayBuffer.
    digest: jest.fn((_algorithm: string, data: Uint8Array) => {
      const hex = node
        .createHash('sha256')
        .update(data as unknown as string)
        .digest('hex');
      const bytes = new Uint8Array(hex.length / 2).map((_, i) =>
        parseInt(hex.slice(i * 2, i * 2 + 2), 16),
      );
      return Promise.resolve(bytes.buffer);
    }),
  };
});

// F3: the app's documents folder, which the screens' default photo keeper loads; the tests hand
// the engine and the signature screen a stand-in, so these are never called. F5: a file's size,
// SHA-256 and binary upload task, from `__files` (a test puts a file there by its address) and
// `__uploads` (each upload's address and options; a test sets `__upload.answer` or `.fail`). A
// folder is there while a file is in it; `__stuck` holds the addresses the phone will not delete.
jest.mock('expo-file-system', () => {
  const files = new Map<string, { size: number; sha256: string }>();
  const uploads: { url: string; options: Record<string, unknown> }[] = [];
  const upload: { answer: number; fail: boolean } = { answer: 200, fail: false };
  const stuck = new Set<string>();
  const addressOf = (parts: unknown[]) =>
    parts.map((p) => (typeof p === 'string' ? p : String((p as { uri?: string }).uri))).join('/');
  const remove = (uri: string) => {
    if (stuck.has(uri)) throw new Error('failed to delete');
    files.delete(uri);
  };
  class Directory {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = addressOf(parts);
    }
    get inside() {
      return [...files.keys()].filter((uri) => uri.startsWith(`${this.uri}/`));
    }
    get exists() {
      return this.inside.length > 0;
    }
    create() {
      // There once a file is written in it.
    }
    list(): (Directory | File)[] {
      const names = this.inside.map((uri) => uri.slice(this.uri.length + 1).split('/'));
      const folders = new Set(names.filter((n) => n.length > 1).map(([first]) => first));
      return [
        ...[...folders].map((name) => new Directory(this.uri, name)),
        ...names.filter((n) => n.length === 1).map(([name]) => new File(this.uri, name)),
      ];
    }
    delete() {
      this.inside.forEach(remove);
    }
  }
  class File {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = addressOf(parts);
    }
    get exists() {
      return files.has(this.uri);
    }
    get size() {
      return files.get(this.uri)?.size ?? 0;
    }
    digest() {
      return Promise.resolve(files.get(this.uri)?.sha256 ?? '');
    }
    delete() {
      remove(this.uri);
    }
    create() {
      files.set(this.uri, { size: 0, sha256: '' });
    }
    write(bytes: Uint8Array) {
      files.set(this.uri, { size: bytes.length, sha256: '' });
      return Promise.resolve();
    }
    copy(to: { uri: string }) {
      const from = files.get(this.uri);
      if (from !== undefined) files.set(to.uri, from);
      return Promise.resolve();
    }
    createUploadTask(url: string, options: Record<string, unknown>) {
      return {
        uploadAsync: () => {
          uploads.push({ url, options });
          if (upload.fail) return Promise.reject(new Error('Network request failed'));
          const onProgress = options.onProgress as MockProgress | undefined;
          const size = files.get(this.uri)?.size ?? 0;
          onProgress?.({ bytesSent: size, totalBytes: size });
          return Promise.resolve({ status: upload.answer, body: '', headers: {} });
        },
      };
    }
  }
  return {
    Paths: { document: 'file:///documents', cache: 'file:///cache' },
    Directory,
    File,
    UploadType: { BINARY_CONTENT: 0, MULTIPART: 1 },
    __files: files,
    __uploads: uploads,
    __upload: upload,
    __stuck: stuck,
  };
});

// F5: the photo's compression on the phone; `__resized` records each resize asked for.
jest.mock('expo-image-manipulator', () => {
  const resized: unknown[] = [];
  return {
    SaveFormat: { JPEG: 'jpeg', PNG: 'png' },
    ImageManipulator: {
      manipulate: jest.fn((uri: string) => {
        const context: MockManipulation = {
          resize: (size: unknown) => {
            resized.push(size);
            return context;
          },
          renderAsync: () =>
            Promise.resolve({
              saveAsync: () => Promise.resolve({ uri: `${uri}.small.jpg`, width: 1, height: 1 }),
            }),
        };
        return context;
      }),
    },
    __resized: resized,
  };
});

// F5: alerts. A test sets `__alerts.permission`, `__alerts.token` (undefined: a build with no
// Firebase project) and reads `__alerts.channels`; listeners are kept so a test can call them.
jest.mock('expo-notifications', () => {
  const alerts = {
    permission: { granted: false, canAskAgain: true, status: 'undetermined' },
    afterAsk: { granted: true, canAskAgain: true, status: 'granted' },
    token: undefined as string | undefined,
    asked: 0,
    channels: new Map<string, unknown>(),
    tokenListeners: new Set<MockListener<MockPushToken>>(),
    responseListeners: new Set<MockListener<unknown>>(),
    receivedListeners: new Set<MockListener<unknown>>(),
    lastResponse: null as unknown,
    /** Tokens dropped at Firebase; `dropFails` (an error's code) refuses the next ones. */
    dropped: 0,
    /** How many alerts the phone's tray shows. */
    shown: 0,
    dropFails: undefined as string | undefined,
    /** Set by a test: Firebase answers once this has. */
    dropAfter: undefined as Promise<void> | undefined,
  };
  const subscription = <T>(set: Set<T>, listener: T) => {
    set.add(listener);
    return { remove: () => set.delete(listener) };
  };
  return {
    AndroidImportance: { HIGH: 4, DEFAULT: 3 },
    DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
    setNotificationHandler: jest.fn(),
    setNotificationChannelAsync: jest.fn((id: string, channel: unknown) => {
      alerts.channels.set(id, channel);
      return Promise.resolve(channel);
    }),
    getPermissionsAsync: jest.fn(() => Promise.resolve(alerts.permission)),
    requestPermissionsAsync: jest.fn(() => {
      alerts.asked += 1;
      alerts.permission = alerts.afterAsk;
      return Promise.resolve(alerts.permission);
    }),
    getDevicePushTokenAsync: jest.fn(() =>
      alerts.token === undefined
        ? Promise.reject(new Error('Default FirebaseApp is not initialized'))
        : Promise.resolve({ type: 'android', data: alerts.token }),
    ),
    dismissAllNotificationsAsync: jest.fn(() => {
      alerts.shown = 0;
      return Promise.resolve();
    }),
    unregisterForNotificationsAsync: jest.fn(async () => {
      await alerts.dropAfter;
      if (alerts.dropFails !== undefined) {
        throw Object.assign(new Error('not dropped'), { code: alerts.dropFails });
      }
      alerts.dropped += 1;
    }),
    addPushTokenListener: jest.fn((listener: MockListener<MockPushToken>) =>
      subscription(alerts.tokenListeners, listener),
    ),
    addNotificationResponseReceivedListener: jest.fn((listener: MockListener<unknown>) =>
      subscription(alerts.responseListeners, listener),
    ),
    addNotificationReceivedListener: jest.fn((listener: MockListener<unknown>) =>
      subscription(alerts.receivedListeners, listener),
    ),
    getLastNotificationResponse: jest.fn(() => alerts.lastResponse),
    clearLastNotificationResponse: jest.fn(() => {
      alerts.lastResponse = null;
    }),
    __alerts: alerts,
  };
});

jest.mock('expo-local-authentication', () => ({
  hasHardwareAsync: jest.fn(() => Promise.resolve(false)),
  isEnrolledAsync: jest.fn(() => Promise.resolve(false)),
  authenticateAsync: jest.fn(() => Promise.resolve({ success: false })),
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.0.0', extra: { apiBaseUrl: 'https://bos.test/api/v1' } } },
}));

jest.mock(
  'react-native-safe-area-context',
  () =>
    (jest.requireActual('react-native-safe-area-context/jest/mock') as { default: unknown })
      .default,
);

// F4: the camera and the position, whose native modules the capture screens' default `Capture`
// loads; the screens' tests hand them a stand-in, so these are never called.
jest.mock('expo-camera', () => ({
  CameraView: () => null,
  useCameraPermissions: () => [{ granted: false }, jest.fn(), jest.fn()],
}));
jest.mock('expo-location', () => ({
  Accuracy: { High: 4 },
  requestForegroundPermissionsAsync: jest.fn(() => Promise.resolve({ granted: false })),
  getCurrentPositionAsync: jest.fn(),
}));

// vs-field: the phone's own small store, where the app's look is kept, as a map a test reads.
jest.mock('expo-sqlite/kv-store', () => {
  const values = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItemSync: jest.fn((key: string) => values.get(key) ?? null),
      setItemSync: jest.fn((key: string, value: string) => {
        values.set(key, value);
      }),
      clearSync: jest.fn(() => {
        values.clear();
        return true;
      }),
      getAllKeysSync: jest.fn(() => [...values.keys()]),
    },
    __values: values,
  };
});
jest.mock('expo-system-ui', () => ({
  setBackgroundColorAsync: jest.fn(() => Promise.resolve()),
}));
