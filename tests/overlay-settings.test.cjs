'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { hydrateSettings, writeSettingsFile, isTrustedOverlayEvent } = require('../overlay-settings.cjs')

test('finance migration retains later settings sections before persistence', () => {
  const stored = { finance: { protectedKeys: { old: 'secret' }, watchlist: ['AAPL'] },
    ggDeals: { enabled: true }, steamPlayerHistory: { version: 1, games: { 570: [1] } },
    rpgSaves: { version: 1, revision: 4, saves: [{ id: 'existing' }] } }
  const { settings, migrated } = hydrateSettings(stored, { shortcut: 'Shift+Tab' })
  assert.equal(migrated, true)
  assert.equal(settings.finance.protectedKeys, undefined)
  for (const key of ['ggDeals', 'steamPlayerHistory', 'rpgSaves']) assert.deepEqual(settings[key], stored[key])
  assert.equal(hydrateSettings(settings, {}).migrated, false)
})

test('invalid settings shapes cannot replace settings records', () => {
  assert.throws(() => hydrateSettings(null, {}), /Invalid overlay settings/)
  assert.throws(() => hydrateSettings([], {}), /Invalid overlay settings/)
  assert.deepEqual(hydrateSettings({ rpgSaves: [], media: null }, { rpgSaves: { saves: [] }, media: {} }).settings,
    { rpgSaves: { saves: [] }, media: {} })
})

test('writes replace atomically and preserve unreadable originals before recovery', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'afterglow-settings-test-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'settings.json')
  fs.writeFileSync(file, '{broken')
  writeSettingsFile(file, { revision: 2 }, true)
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { revision: 2 })
  const backups = fs.readdirSync(dir).filter(name => name.includes('.recovery-'))
  assert.equal(backups.length, 1)
  assert.equal(fs.readFileSync(path.join(dir, backups[0]), 'utf8'), '{broken')
  const cyclic = {}; cyclic.self = cyclic
  assert.throws(() => writeSettingsFile(file, cyclic))
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { revision: 2 })
  assert.equal(fs.readdirSync(dir).some(name => name.endsWith('.tmp')), false)
})

test('IPC accepts only the overlay main frame at its exact entry URL', () => {
  const url = 'file:///app/index.html'
  const frame = { url }
  const contents = { mainFrame: frame }
  assert.equal(isTrustedOverlayEvent({ sender: contents, senderFrame: frame }, contents, url), true)
  assert.equal(isTrustedOverlayEvent({ sender: contents, senderFrame: { url } }, contents, url), false)
  assert.equal(isTrustedOverlayEvent({ sender: {}, senderFrame: frame }, contents, url), false)
  frame.url = 'https://example.com'
  assert.equal(isTrustedOverlayEvent({ sender: contents, senderFrame: frame }, contents, url), false)
  assert.equal(isTrustedOverlayEvent({}, undefined, url), false)
})
