'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { MAX_TOTAL_SAVE_BYTES, createRpgSaveStore } = require('../rpg/saves.cjs')

const id = 'cdb4f2de-4838-46cb-9a1a-246734aa2636'
function session(seed = 19) {
  const width = 8, height = 8
  const map = { width, height, cells: Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => x === 0 || y === 0 || x === width - 1 || y === height - 1 ? '#' : '.')),
    start: { x: 1, y: 1 }, exit: { x: 6, y: 6 } }
  map.cells[6][6] = '>'
  const floor = { id: 'floor-1', seed, map, enemies: [], items: [], discovered: [] }
  return { schemaVersion: 1, contentVersion: 1, sessionId: `test-${seed}`, seed, rngState: seed, itemCounter: 0, turn: 0, activeFloor: 0, location: 'dungeon',
    floors: [floor, structuredClone(floor), structuredClone(floor)], town: { map, actors: [] }, player: { x: 1, y: 1, hp: 100, maxHp: 100, mana: 40, maxMana: 40,
      level: 1, xp: 0, attributes: { str: 10, dex: 10, int: 10, vit: 10 }, gold: 0, inventory: [], equipment: {}, cooldowns: {},
      effects: [], recoverable: [], perkPoints: 0, attributePoints: 0 }, quest: { id: 'quest', active: true, completed: false },
    status: 'playing', log: ['start'], commandLog: [] }
}

test('RPG saves are atomic revisions with stale-writer rejection and multiple slots', () => {
  let persisted
  const store = createRpgSaveStore({ read: () => persisted, write: (next) => { persisted = structuredClone(next) } })
  const first = { id, label: 'First run', session: session() }
  assert.deepEqual(store.put(first, 0), { ok: true, revision: 1 })
  assert.deepEqual(store.put({ ...first, session: { ...first.session, turn: 4 } }, 0), { ok: false, conflict: true, revision: 1 })
  assert.equal(store.get(id).save.session.turn, 0)
  assert.deepEqual(store.put({ ...first, session: { ...first.session, turn: 1 } }, 1), { ok: true, revision: 2 })
  const secondId = '7a9f85f0-8014-4cca-9df3-f95b9c2829d2'
  assert.deepEqual(store.put({ ...first, id: secondId, label: 'Second run' }, 0), { ok: true, revision: 1 })
  assert.equal(store.list().saves.length, 2)
})

test('corrupt current sessions recover from their previous-good copy', () => {
  let persisted
  const store = createRpgSaveStore({ read: () => persisted, write: (next) => { persisted = structuredClone(next) } })
  store.put({ id, label: 'Recovery', session: session() }, 0)
  const changed = session(); changed.turn = 2
  store.put({ id, label: 'Recovery', session: changed }, 1)
  persisted.saves[0].session.player.hp = -1
  const loaded = store.get(id)
  assert.equal(loaded.save.session.turn, 0)
  assert.equal(loaded.save.session.player.hp, 100)
})

test('content v1 saves migrate to the talent tree without losing the run', () => {
  let persisted
  const store = createRpgSaveStore({ read: () => persisted, write: (next) => { persisted = structuredClone(next) } })
  const oldSession = session()
  oldSession.player.skills = undefined
  assert.deepEqual(store.put({ id, label: 'Legacy', session: oldSession }, 0), { ok: true, revision: 1 })
  const loaded = store.get(id).save.session
  assert.equal(loaded.contentVersion, 4)
  assert.deepEqual(loaded.player.skills, [])
  assert.equal(loaded.player.speed, 1)
  assert.equal(loaded.seed, oldSession.seed)
  assert.equal(loaded.player.level, oldSession.player.level)
})

test('content v4 saves normalize the temporary percentage-based speed value', () => {
  let persisted
  const store = createRpgSaveStore({ read: () => persisted, write: (next) => { persisted = structuredClone(next) } })
  const oldSession = session(); oldSession.contentVersion = 4; oldSession.player.speed = 100
  assert.deepEqual(store.put({ id, label: 'Speed migration', session: oldSession }, 0), { ok: true, revision: 1 })
  assert.equal(store.get(id).save.session.player.speed, 1)
})

test('save validation rejects oversized, malformed, and out-of-bounds state', () => {
  let persisted
  const store = createRpgSaveStore({ read: () => persisted, write: (next) => { persisted = structuredClone(next) } })
  const outside = session(); outside.player.x = 99
  assert.throws(() => store.put({ id, label: 'Bad', session: outside }, 0), /Invalid RPG save data/)
  const unknownSkill = session(); unknownSkill.player.skills = ['admin-mode']
  assert.throws(() => store.put({ id, label: 'Bad skill', session: unknownSkill }, 0), /Invalid RPG save data/)
  const duplicateSkill = session(); duplicateSkill.player.skills = ['whirlwind', 'whirlwind']
  assert.throws(() => store.put({ id, label: 'Duplicate skill', session: duplicateSkill }, 0), /Invalid RPG save data/)
  const invalidTownFeature = session(); invalidTownFeature.town.features = [{ x: 2, y: 2, glyph: 'x', color: 'red; background: url(x)' }]
  assert.throws(() => store.put({ id, label: 'Bad town feature', session: invalidTownFeature }, 0), /Invalid RPG town features/)
  const huge = session(); huge.note = 'x'.repeat(270 * 1024)
  assert.throws(() => store.put({ id, label: 'Too large', session: huge }, 0), /too large/)
  assert.throws(() => store.get('../settings.json'), /Invalid RPG save ID/)
  assert.equal(store.list().saves.length, 0)
})

test('RPG save storage stays within the aggregate settings-file budget', () => {
  let persisted
  const store = createRpgSaveStore({ read: () => persisted, write: (next) => { persisted = structuredClone(next) } })
  for (let index = 0; index < 6; index += 1) {
    const saveId = `10000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`
    const oversized = session(index + 1); oversized.note = 'x'.repeat(220 * 1024)
    store.put({ id: saveId, label: `Run ${index + 1}`, session: oversized }, 0)
  }
  assert.ok(Buffer.byteLength(JSON.stringify(persisted.saves), 'utf8') <= MAX_TOTAL_SAVE_BYTES)
  assert.ok(store.list().saves.length < 6)
})
