'use strict'

const fs = require('node:fs')
const { randomUUID } = require('node:crypto')
const { sanitizeFinanceSettings } = require('./finance-widget-data.cjs')

const lightId = /^(?:[a-f0-9]{12}|govee:(?:[a-f0-9]{12}|[a-f0-9]{16}))$/i
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)

function hydrateSettings(stored, defaults) {
  if (!record(stored)) throw new Error('Invalid overlay settings.')
  const result = { ...defaults }
  if (typeof stored.shortcut === 'string') result.shortcut = stored.shortcut
  for (const key of ['media', 'weather', 'localServices', 'reolink', 'homeAssistant', 'zwave',
    'lanControls', 'ggDeals', 'steamPlayerHistory', 'rpgSaves']) {
    if (record(stored[key])) result[key] = stored[key]
  }
  if (record(stored.lightNames)) {
    result.lightNames = Object.fromEntries(Object.entries(stored.lightNames)
      .filter(([id, name]) => lightId.test(id) && typeof name === 'string')
      .map(([id, name]) => [id, name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 48)])
      .filter(([, name]) => name))
  }
  if (record(stored.fileBrowser) && typeof stored.fileBrowser.lastFolderPath === 'string') {
    result.fileBrowser = { lastFolderPath: stored.fileBrowser.lastFolderPath }
  }
  if (record(stored.finance)) result.finance = sanitizeFinanceSettings(stored.finance)
  return { settings: result, migrated: record(stored.finance) &&
    JSON.stringify(result.finance) !== JSON.stringify(stored.finance) }
}

function writeSettingsFile(file, settings, preserveUnreadable = false) {
  // Keep the original file if startup could not read or parse it.
  if (preserveUnreadable && fs.existsSync(file)) {
    fs.copyFileSync(file, file + '.recovery-' + randomUUID(), fs.constants.COPYFILE_EXCL)
  }
  const pending = file + '.' + randomUUID() + '.tmp'
  try {
    fs.writeFileSync(pending, JSON.stringify(settings, null, 2), { mode: 0o600, flag: 'wx' })
    fs.renameSync(pending, file)
  } finally {
    try { fs.unlinkSync(pending) } catch (error) { if (error.code !== 'ENOENT') console.warn('Could not remove settings temporary file:', error.message) }
  }
}

function isTrustedOverlayEvent(event, contents, entryUrl) {
  return Boolean(contents && event.sender === contents && event.senderFrame &&
    event.senderFrame === contents.mainFrame && event.senderFrame.url === entryUrl)
}

module.exports = { hydrateSettings, writeSettingsFile, isTrustedOverlayEvent }
