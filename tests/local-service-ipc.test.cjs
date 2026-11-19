'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')

test('preload preserves structured local-service error text as a renderer error', async () => {
  const messages = []
  let exposed
  const contextBridge = { exposeInMainWorld: (name, value) => {
    assert.equal(name, 'overlayAPI')
    exposed = value
  } }
  const ipcRenderer = { invoke: async (channel, ...args) => {
    messages.push({ channel, args })
    return { localServiceError: 'Jellyfin rejected the credential or its permissions.' }
  } }
  vm.runInNewContext(fs.readFileSync(require.resolve('../preload.cjs'), 'utf8'), {
    require: name => {
      assert.equal(name, 'electron')
      return { contextBridge, ipcRenderer }
    },
  }, { filename: 'preload.cjs' })

  await assert.rejects(exposed.fetchWidget('jellyfin', { refresh: true }), error => {
    assert.equal(error.message, 'Jellyfin rejected the credential or its permissions.')
    return true
  })
  assert.deepEqual(messages, [{ channel: 'overlay:widget-data', args: ['jellyfin', { refresh: true }] }])
})
