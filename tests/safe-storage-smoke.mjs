import assert from 'node:assert/strict';
import homeAssistantModule from '../home-assistant.cjs';
import localServicesModule from '../local-services.cjs';

function storage(available = true) {
  const calls = { available: 0, encrypt: 0, decrypt: 0 };
  const safeStorage = {
    isAsyncEncryptionAvailable: async () => { calls.available++; return available; },
    getSelectedStorageBackend: () => 'mock-keychain',
    encryptStringAsync: async value => {
      calls.encrypt++;
      return Buffer.from('mock-keychain:' + Buffer.from(value).toString('base64'));
    },
    decryptStringAsync: async value => {
      calls.decrypt++;
      return Buffer.from(value.toString().slice('mock-keychain:'.length), 'base64').toString();
    },
    isEncryptionAvailable: () => { throw new Error('Deprecated synchronous API used.'); },
    encryptString: () => { throw new Error('Deprecated synchronous API used.'); },
    decryptString: () => { throw new Error('Deprecated synchronous API used.'); },
  };
  return { safeStorage, calls };
}

const haConfig = {};
const haStore = storage();
const ha = homeAssistantModule.createHomeAssistant({
  safeStorage: haStore.safeStorage,
  fetch: async (_url, init) => {
    assert.equal(init.headers.Authorization, 'Bearer qa-ha-token');
    return Response.json([]);
  },
  readConfig: () => haConfig.value,
  writeConfig: value => { haConfig.value = value; },
});
assert.deepEqual(await ha.config(), { url: '', configured: false, persistent: false });
await ha.setConfig({ url: 'http://homeassistant.local:8123', token: 'qa-ha-token' });
assert.deepEqual(await ha.config(), {
  url: 'http://homeassistant.local:8123', configured: true, persistent: true,
});
assert.ok(haStore.calls.encrypt > 0);
assert.ok(haStore.calls.decrypt > 0);
assert.deepEqual((await ha.lights()).entities, []);

const localState = { value: {} };
const localStore = storage();
const local = localServicesModule.createLocalServices({
  safeStorage: localStore.safeStorage,
  fetch: async (url, init) => {
    assert.equal(new URL(url).hostname, '10.0.0.231');
    assert.equal(init.headers['X-Api-Key'], 'qa-radarr-key');
    if (new URL(url).pathname.endsWith('/queue')) return Response.json({ records: [], totalRecords: 0 });
    return Response.json([]);
  },
  readConfig: () => localState.value,
  writeConfig: value => { localState.value = value; },
});
await local.setConfig({ id: 'radarr', port: 7878, secret: 'qa-radarr-key' });
assert.equal((await local.config()).radarr.persistent, true);
assert.equal((await local.load('radarr')).queued, 0);
assert.ok(localStore.calls.encrypt > 0);

const restarted = localServicesModule.createLocalServices({
  safeStorage: localStore.safeStorage,
  fetch: async () => Response.json({ records: [], totalRecords: 0 }),
  readConfig: () => localState.value,
  writeConfig: value => { localState.value = value; },
});
assert.equal((await restarted.config()).radarr.configured, true);
assert.equal((await restarted.config()).radarr.persistent, true);
assert.ok(localStore.calls.decrypt > 0);

const noStore = storage(false);
const sessionHaConfig = {};
const sessionHa = homeAssistantModule.createHomeAssistant({
  safeStorage: noStore.safeStorage,
  fetch: async () => Response.json([]),
  readConfig: () => sessionHaConfig.value,
  writeConfig: value => { sessionHaConfig.value = value; },
});
await sessionHa.setConfig({ url: 'http://homeassistant.local:8123', token: 'session-token' });
assert.deepEqual(await sessionHa.config(), {
  url: 'http://homeassistant.local:8123', configured: true, persistent: false,
});

const sessionLocalConfig = { value: {} };
const sessionLocal = localServicesModule.createLocalServices({
  safeStorage: noStore.safeStorage,
  fetch: async () => Response.json({ records: [], totalRecords: 0 }),
  readConfig: () => sessionLocalConfig.value,
  writeConfig: value => { sessionLocalConfig.value = value; },
});
await sessionLocal.setConfig({ id: 'radarr', port: 7878, secret: 'session-key' });
assert.deepEqual((await sessionLocal.config()).radarr, {
  address: '10.0.0.231', port: 7878, configured: true, persistent: false,
});

console.log('Async safeStorage covered Home Assistant and local-service persistence, restart reads, and in-memory fallback.');
