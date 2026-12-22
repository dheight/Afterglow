import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import calendarModule from '../calendar.cjs';

const directory = await mkdtemp(join(tmpdir(), 'overlay-calendar-qa-'));
const storagePath = join(directory, 'calendar-session.bin');
const credentials = {
  clientId: '123456-test.apps.googleusercontent.com',
  clientSecret: 'fixture_secret',
};
const tokenEndpoint = 'https://oauth2.googleapis.com/token';
const scope = 'https://www.googleapis.com/auth/calendar.events.readonly';
let encryptCount = 0;
let shouldReEncrypt = false;
const safeStorage = {
  isAsyncEncryptionAvailable: async () => true,
  getSelectedStorageBackend: () => 'mock-secret-store',
  encryptStringAsync: async input => Buffer.from('mock-keychain:' + (++encryptCount) + ':' + Buffer.from(input).toString('base64')),
  decryptStringAsync: async data => {
    const match = data.toString().match(/^mock-keychain:\d+:(.*)$/);
    assert.ok(match);
    return { result: Buffer.from(match[1], 'base64').toString(), shouldReEncrypt };
  },
};
let authUrl;
const tokenRequests = [];
const eventRequests = [];
const eventQueries = [];
let rejectGrant = false;
const fetchProvider = async (url, init) => {
  if (url === tokenEndpoint) {
    tokenRequests.push(init.body);
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'error');
    assert.equal(init.body.get('client_id'), credentials.clientId);
    if (init.body.get('grant_type') === 'authorization_code') {
      assert.equal(init.body.get('code'), 'mock-google-code');
      assert.equal(init.body.get('redirect_uri'), authUrl.searchParams.get('redirect_uri'));
      const expectedChallenge = createHash('sha256').update(init.body.get('code_verifier')).digest('base64url');
      assert.equal(authUrl.searchParams.get('code_challenge'), expectedChallenge);
      return Response.json({ access_token: 'mock_access', refresh_token: 'mock_refresh', expires_in: 3600 });
    }
    assert.equal(init.body.get('grant_type'), 'refresh_token');
    assert.equal(init.body.get('refresh_token'), 'mock_refresh');
    if (rejectGrant) return Response.json({ error: 'invalid_grant' }, { status: 400 });
    return Response.json({ access_token: 'mock_refreshed_access', expires_in: 3600 });
  }
  const endpoint = new URL(url);
  assert.equal(endpoint.origin + endpoint.pathname, 'https://www.googleapis.com/calendar/v3/calendars/primary/events');
  assert.equal(endpoint.searchParams.get('singleEvents'), 'true');
  eventQueries.push(endpoint.searchParams);
  eventRequests.push(init.headers.Authorization);
  return Response.json({ items: [
    { id: 'all-day', start: { date: '2026-11-15' }, end: { date: '2026-11-16' } },
    { id: 'timed', summary: 'Timed event',
      start: { dateTime: '2026-11-16T00:00:00-08:00' }, end: { dateTime: '2026-11-16T01:00:00-08:00' } },
    { id: 'invalid' },
  ] });
};
const openBrowser = async url => {
  authUrl = new URL(url);
  assert.equal(authUrl.origin, 'https://accounts.google.com');
  assert.equal(authUrl.searchParams.get('scope'), scope);
  assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(authUrl.searchParams.get('access_type'), 'offline');
  assert.equal(authUrl.searchParams.has('client_secret'), false);
  const callback = new URL(authUrl.searchParams.get('redirect_uri'));
  assert.equal(callback.hostname, '127.0.0.1');
  callback.searchParams.set('code', 'mock-google-code');
  callback.searchParams.set('state', 'wrong-state');
  const denied = await fetch(callback);
  assert.equal(denied.status, 400);
  await denied.text();
  callback.searchParams.set('state', authUrl.searchParams.get('state'));
  const permitted = await fetch(callback);
  assert.equal(permitted.status, 200);
  await permitted.text();
};
const options = { storagePath, safeStorage, fetch: fetchProvider, openBrowser };

try {
  const calendar = calendarModule.createCalendar(options);
  await calendar.load();
  assert.deepEqual(calendar.status(), { connected: false, persistent: false });
  await assert.rejects(calendar.connect({ clientId: 'bad' }), /Google Desktop OAuth client ID/);
  assert.deepEqual(await calendar.connect(credentials), { connected: true, persistent: true });
  const saved = await readFile(storagePath, 'utf8');
  assert.match(saved, /^mock-keychain:/);
  assert.doesNotMatch(saved, /fixture_secret|mock_refresh|mock_access/);
  assert.equal(tokenRequests.length, 1);
  const [first, second] = await Promise.all([calendar.events(), calendar.events()]);
  assert.equal(first, second);
  assert.equal(first.length, 2);
  assert.equal(first[0].title, 'Untitled event');
  assert.equal(first[0].allDay, true);
  assert.equal(first[1].title, 'Timed event');
  assert.equal(first[1].allDay, false);
  assert.deepEqual(eventRequests, ['Bearer mock_access']);
  const monthEvents = await calendar.events({ start: '2026-11-01', end: '2026-12-01' });
  assert.equal(monthEvents.length, 2);
  assert.equal(eventQueries.at(-1).get('timeMin'), new Date(2026, 10, 1).toISOString());
  assert.equal(eventQueries.at(-1).get('timeMax'), new Date(2026, 11, 1).toISOString());

  const restarted = calendarModule.createCalendar(options);
  const oldEncrypted = await readFile(storagePath, 'utf8');
  shouldReEncrypt = true;
  await restarted.load();
  assert.deepEqual(restarted.status(), { connected: true, persistent: true });
  assert.notEqual(await readFile(storagePath, 'utf8'), oldEncrypted);
  await restarted.events();
  assert.equal(tokenRequests.length, 2);
  assert.equal(eventRequests.at(-1), 'Bearer mock_refreshed_access');

  rejectGrant = true;
  const expired = calendarModule.createCalendar(options);
  await expired.load();
  await assert.rejects(expired.events(), /access expired.*Reconnect/);
  assert.deepEqual(expired.status(), { connected: false, persistent: false });
  await assert.rejects(stat(storagePath), { code: 'ENOENT' });

  rejectGrant = false;
  const noKeychain = calendarModule.createCalendar({
    ...options,
    safeStorage: { ...safeStorage, getSelectedStorageBackend: () => 'basic_text' },
  });
  assert.deepEqual(await noKeychain.connect(credentials), { connected: true, persistent: false });
  await assert.rejects(stat(storagePath), { code: 'ENOENT' });
  assert.deepEqual(noKeychain.disconnect(), { connected: false, persistent: false });
  console.log('Google Calendar mock OAuth covered read-only scope, state, PKCE, token refresh, event sync, and storage fallback.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
