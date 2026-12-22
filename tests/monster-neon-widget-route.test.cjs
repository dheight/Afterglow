'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const test = require('node:test')
const vm = require('node:vm')

function loadWidgets() {
  const window = {}
  vm.runInNewContext(fs.readFileSync(require.resolve('../local-widgets.js'), 'utf8'), { window })
  return window.AfterglowLocalWidgets
}

test('LIFX Lights sends Neon controls to Monster only and keeps LIFX on its own control paths', async () => {
  const { sendLightCommand, neonReadbackNote } = loadWidgets()
  assert.match(neonReadbackNote, /No live power readback/)
  assert.match(neonReadbackNote, /last accepted ChromaLink command/)
  const calls = []
  const api = {
    setMonsterNeon: async payload => calls.push(['monster', payload]),
    setLifxLight: async payload => calls.push(['lifx-set', payload]),
    previewLifxColor: async payload => calls.push(['lifx-preview', payload]),
  }

  await sendLightCommand(api, { id: 'monster-neon' }, { power: true })
  await sendLightCommand(api, { id: 'monster-neon' }, { color: { hue: 28, saturation: 90 } }, true)
  await sendLightCommand(api, { id: '000000000001' }, { brightness: 45 })
  await sendLightCommand(api, { id: '000000000001' }, { color: { hue: 180, saturation: 80 } }, true)

  assert.deepEqual(calls.map(([kind]) => kind), ['monster', 'monster', 'lifx-set', 'lifx-preview'])
  assert.deepEqual(calls[0][1], { power: true })
  assert.equal(JSON.stringify(calls[2][1]), JSON.stringify({ id: '000000000001', brightness: 45 }))
  assert.equal(JSON.stringify(calls[3][1]), JSON.stringify({ id: '000000000001', color: { hue: 180, saturation: 80 } }))
})

test('preload exposes a dedicated Neon IPC route', async () => {
  let api
  const calls = []
  vm.runInNewContext(fs.readFileSync(require.resolve('../preload.cjs'), 'utf8'), {
    require: name => name === 'electron' ? {
      contextBridge: { exposeInMainWorld: (_name, value) => { api = value } },
      ipcRenderer: { invoke: async (...args) => { calls.push(args); return true }, on() {} },
    } : require(name),
    contextBridge: { exposeInMainWorld: (_name, value) => { api = value } },
    ipcRenderer: { invoke: async (...args) => { calls.push(args); return true }, on() {} },
  })
  await api.setMonsterNeon({ power: false })
  assert.deepEqual(calls, [['overlay:monster-neon-set', { power: false }]])
})

test('preload turns structured Chroma failures into a widget-side error without rejecting IPC', async () => {
  let api
  let rejectedIpc = false
  vm.runInNewContext(fs.readFileSync(require.resolve('../preload.cjs'), 'utf8'), {
    require: name => name === 'electron' ? {
      contextBridge: { exposeInMainWorld: (_name, value) => { api = value } },
      ipcRenderer: { invoke: async () => ({ error: 'Could not reach Razer Chroma.' }), on() {} },
    } : require(name),
    contextBridge: { exposeInMainWorld: (_name, value) => { api = value } },
    ipcRenderer: { invoke: async () => { rejectedIpc = true; throw new Error('IPC unexpectedly rejected') }, on() {} },
  })
  await assert.rejects(api.setMonsterNeon({ power: true }), /Could not reach Razer Chroma/)
  assert.equal(rejectedIpc, false)
})
