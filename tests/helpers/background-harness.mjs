import { readFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(testDirectory, '../..');
const backgroundPath = path.join(projectRoot, 'public/extension/js/background.js');

function createEvent() {
  const listeners = [];
  return {
    listeners,
    addListener(listener) { listeners.push(listener); },
  };
}

/** Load the real service worker with a deterministic Chrome API mock. */
export async function createBackgroundHarness(startTime = Date.UTC(2026, 7, 21, 12, 0, 0)) {
  const storage = {};
  const runtimeOnMessage = createEvent();
  const clock = { now: startTime };

  class FakeDate extends Date {
    constructor(...args) {
      super(...(args.length ? args : [clock.now]));
    }

    static now() { return clock.now; }
  }

  const clone = (value) => value === undefined ? undefined : structuredClone(value);
  const chrome = {
    runtime: {
      id: 'musicviz-unit-test',
      lastError: null,
      onMessage: runtimeOnMessage,
      onInstalled: createEvent(),
      onStartup: createEvent(),
    },
    storage: {
      local: {
        async get(key) {
          if (typeof key === 'string') return { [key]: clone(storage[key]) };
          return clone(storage);
        },
        async set(values) {
          for (const [key, value] of Object.entries(values)) storage[key] = clone(value);
        },
      },
    },
    action: {
      setBadgeBackgroundColor() {},
      setBadgeText() {},
      setBadgeTextColor() {},
    },
    alarms: {
      create() {},
      onAlarm: createEvent(),
    },
    tabs: {
      async query() { return []; },
      async sendMessage() { return { ok: true }; },
    },
  };

  const context = vm.createContext({
    AbortSignal,
    Date: FakeDate,
    Intl,
    Map,
    Math,
    Promise,
    Set,
    TextEncoder,
    URL,
    chrome,
    clearTimeout,
    console,
    fetch: async () => { throw new Error('Unexpected network request in unit test'); },
    setTimeout,
    structuredClone,
  });

  const source = await readFile(backgroundPath, 'utf8');
  const exposeHooks = `\n;globalThis.__MUSICVIZ_TEST_HOOKS__ = {
    STORAGE_KEY,
    MAX_IMPORT_BYTES,
    commitSession,
    createEmptyState,
    createTrack,
    dayKey,
    handleImportData,
    handleSessionEnded,
    handleSkip,
    normalizeState,
    registerSession,
    syncSessionCompletion,
    trackIdFor,
  };`;
  vm.runInContext(source + exposeHooks, context, { filename: backgroundPath });

  async function sendMessage(message) {
    const listener = runtimeOnMessage.listeners[0];
    if (!listener) throw new Error('Background message listener was not registered');
    return new Promise((resolve, reject) => {
      const keepAlive = listener(message, {}, resolve);
      if (keepAlive !== true) reject(new Error('Message channel was not kept alive'));
    });
  }

  return {
    chrome,
    clock,
    context,
    hooks: context.__MUSICVIZ_TEST_HOOKS__,
    sendMessage,
    storage,
  };
}
