'use strict'

const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const test = require('node:test')
const vm = require('node:vm')

const game = { AfterglowRpgContent: undefined }
const context = vm.createContext({ window: game, Math, Object, Array, Number, String, Set, Map })
vm.runInContext(readFileSync(join(__dirname, '..', 'rpg', 'content.js'), 'utf8'), context)
vm.runInContext(readFileSync(join(__dirname, '..', 'rpg', 'engine.js'), 'utf8'), context)
const engine = game.AfterglowRpgEngine

function reachable(map) {
  const queue = [map.start], seen = new Set([`${map.start.x},${map.start.y}`])
  for (let i = 0; i < queue.length; i += 1) {
    const { x, y } = queue[i]
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const nx = x + dx, ny = y + dy, key = `${nx},${ny}`
      if (!seen.has(key) && map.cells[ny]?.[nx] !== '#') { seen.add(key); queue.push({ x: nx, y: ny }) }
    }
  }
  return seen
}

test('all three seeded floors have a safe start and reachable stairs across 100 seeds', () => {
  for (let seed = 0; seed < 100; seed += 1) {
    const session = engine.createSession(seed)
    assert.equal(session.floors.length, 3)
    for (const floor of session.floors) {
      assert.equal(floor.map.cells[floor.map.start.y][floor.map.start.x], '.')
      assert.equal(floor.map.cells[floor.map.exit.y][floor.map.exit.x], '>')
      assert.ok(floor.features?.length >= 3, `seed ${seed}, ${floor.id} should have visual landmarks`)
      assert.ok(floor.features.every((feature) => floor.map.cells[feature.y][feature.x] === '.' && !floor.enemies.some((enemy) => enemy.x === feature.x && enemy.y === feature.y) && !floor.items.some((item) => item.x === feature.x && item.y === feature.y)))
      assert.ok(reachable(floor.map).has(`${floor.map.exit.x},${floor.map.exit.y}`), `seed ${seed}, ${floor.id}`)
      assert.ok(!floor.enemies.some((enemy) => Math.abs(enemy.x - floor.map.start.x) + Math.abs(enemy.y - floor.map.start.y) < 6))
      assert.ok(floor.enemies.every((enemy) => floor.map.cells[enemy.y][enemy.x] === '.' && enemy.x !== floor.map.exit.x || enemy.y !== floor.map.exit.y))
    }
  }
})

test('Wayfarer’s Rest has readable landmarks and reachable town services', () => {
  const town = engine.createSession(780).town, seen = reachable(town.map)
  assert.ok(town.features.length >= 5)
  assert.ok(town.features.every((feature) => town.map.cells[feature.y][feature.x] === '#'))
  assert.ok(town.actors.every((actor) => seen.has(`${actor.x},${actor.y}`)))
  assert.ok(seen.has(`${town.map.exit.x},${town.map.exit.y}`))
})

test('the overworld links town, grove, side quest, and temple progression', () => {
  const session = engine.createSession(7301)
  const world = session.world, seen = reachable(world.map)
  assert.ok(world.actors.every((actor) => seen.has(`${actor.x},${actor.y}`)))
  assert.equal(world.terrain[10][18], 'r')
  assert.ok(world.terrain.flat().includes('f') && world.terrain.flat().includes('m') && world.terrain.flat().includes('w'))
  session.player.x = session.town.map.exit.x - 1; session.player.y = session.town.map.exit.y
  assert.equal(engine.act(session, { type: 'interact', target: 'gate' }).valid, true)
  assert.equal(session.location, 'world')
  assert.equal(session.player.x, world.map.start.x)
  session.player.x = 21; session.player.y = 4
  assert.equal(engine.act(session, { type: 'interact', target: 'whispering-grove' }).valid, true)
  assert.ok(world.visitedSites.includes('whispering-grove'))
  session.sideQuests.find((quest) => quest.id === 'missing-merchant').active = true
  session.player.x = 27; session.player.y = 4
  const gold = session.player.gold
  assert.equal(engine.act(session, { type: 'interact', target: 'missing-merchant' }).valid, true)
  assert.equal(session.player.gold, gold + 45)
  assert.ok(session.sideQuests.find((quest) => quest.id === 'missing-merchant').completed)
  session.player.x = 32; session.player.y = 10
  assert.equal(engine.act(session, { type: 'interact', target: 'forgotten-temple' }).valid, true)
  assert.equal(session.location, 'dungeon')
  assert.ok(session.sideQuests.find((quest) => quest.id === 'temple-site').completed)
})

test('invalid movement consumes no turn and deterministic commands replay exactly', () => {
  const first = engine.createSession(123456), second = engine.createSession(123456)
  assert.deepEqual(JSON.parse(JSON.stringify(first)), JSON.parse(JSON.stringify(second)))
  const snapshot = JSON.stringify(first)
  assert.equal(engine.act(first, { type: 'move', dx: 1, dy: 1 }).valid, false)
  assert.equal(engine.act(first, { type: 'move', dx: 0, dy: 0 }).valid, false)
  assert.equal(JSON.stringify(first), snapshot)
  for (let i = 0; i < 18; i += 1) {
    const a = engine.activeFloor(first).map
    const direction = [[0, -1], [1, 0], [0, 1], [-1, 0]].find(([dx, dy]) => ['.', '>'].includes(a.cells[first.player.y + dy]?.[first.player.x + dx]))
    if (!direction) break
    const command = { type: 'move', dx: direction[0], dy: direction[1] }
    assert.deepEqual(JSON.parse(JSON.stringify(engine.act(first, command))), JSON.parse(JSON.stringify(engine.act(second, command))))
    assert.deepEqual(JSON.parse(JSON.stringify(first)), JSON.parse(JSON.stringify(second)))
    if (first.status !== 'playing') break
  }
  assert.deepEqual(JSON.parse(JSON.stringify(engine.replay(123456, first.commandLog))), JSON.parse(JSON.stringify(first)))
})

test('Shift sprint adds one tile and speed gear stacks with the sprint bonus', () => {
  const sprint = engine.createSession(8801)
  sprint.player.speed = 100 // Older saves incorrectly stored speed as a percentage.
  assert.equal(engine.movementSpeed(sprint), 1)
  sprint.player.x = 3; sprint.player.y = 8
  const result = engine.act(sprint, { type: 'move', dx: 1, dy: 0, sprint: true })
  assert.equal(result.valid, true)
  assert.equal(sprint.player.x, 5)
  assert.equal(sprint.turn, 1)
  sprint.player.speed = 1
  assert.deepEqual(JSON.parse(JSON.stringify(engine.replay(8801, sprint.commandLog))), JSON.parse(JSON.stringify(sprint)))

  const geared = engine.createSession(8802)
  geared.player.x = 3; geared.player.y = 8
  geared.player.inventory.push({ id: 'qa-windrunner', definitionId: 'windrunner-boots', quantity: 1 })
  assert.equal(engine.act(geared, { type: 'equip', itemId: 'qa-windrunner' }).valid, true)
  assert.equal(engine.movementSpeed(geared), 3)
  assert.equal(engine.act(geared, { type: 'move', dx: 1, dy: 0, sprint: true }).valid, true)
  assert.equal(geared.player.x, 7, 'base tile + two boot tiles + Shift tile')

  const blocked = engine.createSession(8803)
  blocked.player.x = 6; blocked.player.y = 8
  assert.equal(engine.act(blocked, { type: 'move', dx: 1, dy: 0, sprint: true }).valid, true)
  assert.equal(blocked.player.x, 7, 'sprint stops at Mara instead of crossing her tile')
})

test('combat, spell costs, cooldowns, healing, and inventory stay bounded', () => {
  const session = engine.createSession(77)
  session.location = 'dungeon'; session.status = 'playing'; session.player.x = session.floors[0].map.start.x; session.player.y = session.floors[0].map.start.y
  const floor = engine.activeFloor(session), enemy = floor.enemies[0]
  const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]].find(([x, y]) => floor.map.cells[session.player.y + y]?.[session.player.x + x] === '.' &&
    !floor.enemies.some((other) => other !== enemy && other.x === session.player.x + x && other.y === session.player.y + y))
  enemy.x = session.player.x + dx; enemy.y = session.player.y + dy
  const beforeHp = enemy.hp, turns = session.turn
  const attack = engine.act(session, { type: 'move', dx, dy })
  assert.equal(attack.valid, true); assert.equal(session.turn, turns + 1); assert.ok(enemy.hp < beforeHp || !floor.enemies.includes(enemy))
  const mana = session.player.mana
  floor.enemies.length = 0
  const invalid = engine.act(session, { type: 'cast', abilityId: 'fireball' })
  assert.equal(invalid.valid, false); assert.equal(session.player.mana, mana)
  session.player.hp -= 10
  assert.equal(engine.act(session, { type: 'cast', abilityId: 'heal' }).valid, true)
  assert.ok(session.player.hp <= session.player.maxHp); assert.ok(session.player.mana >= 0)
  assert.equal(engine.content().items.length >= 20, true)
  assert.equal(engine.unlockedAbilities(session).length, 6)
})

test('level-gated talent trees create distinct builds and area skills hit a cluster', () => {
  const session = engine.createSession(6201)
  const tree = engine.content().talentTree
  assert.equal(engine.unlockedAbilities(session).length, 6)
  assert.equal(engine.skillStatus(session, tree.find((skill) => skill.id === 'whirlwind')), 'Need a talent point')
  session.player.level = 2; session.player.perkPoints = 1
  assert.equal(engine.skillStatus(session, tree.find((skill) => skill.id === 'whirlwind')), 'available')
  assert.equal(engine.act(session, { type: 'learn', skillId: 'whirlwind' }).valid, true)
  assert.ok(engine.unlockedAbilities(session).some((ability) => ability.id === 'whirlwind'))
  assert.equal(engine.act(session, { type: 'learn', skillId: 'whirlwind' }).valid, false)
  assert.equal(engine.act(session, { type: 'cast', abilityId: 'frostNova' }).valid, false)

  session.player.level = 3; session.player.perkPoints = 2
  assert.equal(engine.act(session, { type: 'learn', skillId: 'frostNova' }).valid, true)
  assert.equal(engine.act(session, { type: 'learn', skillId: 'spellcraft' }).valid, true)
  session.location = 'dungeon'; session.status = 'playing'; session.player.x = 10; session.player.y = 10
  const floor = engine.activeFloor(session)
  for (const x of [10, 11, 12]) floor.map.cells[10][x] = '.'
  const cluster = [
    { id: 'cluster-a', type: 'rat', x: 11, y: 10, hp: 80, maxHp: 80, effects: [], alerted: false, intent: 'idle' },
    { id: 'cluster-b', type: 'rat', x: 12, y: 10, hp: 80, maxHp: 80, effects: [], alerted: false, intent: 'idle' },
  ]
  floor.enemies = cluster
  const result = engine.act(session, { type: 'cast', abilityId: 'frostNova', targetId: cluster[0].id })
  assert.equal(result.valid, true)
  assert.ok(cluster.every((enemy) => enemy.hp < 80))
  assert.ok(session.player.mana < 40)
})

test('passive talents change health and potion healing', () => {
  const session = engine.createSession(6202)
  session.player.level = 2; session.player.perkPoints = 2
  const maxHp = session.player.maxHp
  assert.equal(engine.act(session, { type: 'learn', skillId: 'ironWill' }).valid, true)
  assert.equal(session.player.maxHp, maxHp + 20)
  assert.equal(engine.act(session, { type: 'learn', skillId: 'fieldcraft' }).valid, true)
  session.player.hp = 10; session.player.inventory.push({ id: 'test-potion', definitionId: 'small-potion', quantity: 1 })
  assert.equal(engine.act(session, { type: 'use', itemId: 'test-potion' }).valid, true)
  assert.equal(session.player.hp, 41)
  assert.equal(session.player.skills.join(','), 'ironWill,fieldcraft')
})

test('reaching the exit of each floor completes the three-floor run', () => {
  const session = engine.createSession(404)
  session.location = 'dungeon'; session.status = 'playing'; session.player.x = session.floors[0].map.start.x; session.player.y = session.floors[0].map.start.y
  while (session.status === 'playing') {
    const floor = engine.activeFloor(session); floor.enemies.length = 0
    const steps = engine.pathTo(session, floor.map.exit.x, floor.map.exit.y)
    assert.ok(steps.length, floor.id)
    for (const [x, y] of steps) {
      const result = engine.act(session, { type: 'move', dx: x - session.player.x, dy: y - session.player.y })
      assert.equal(result.valid, true)
      if (session.status !== 'playing' || session.activeFloor !== Number(floor.id.slice(-1)) - 1) break
    }
  }
  assert.equal(session.status, 'town')
  assert.equal(session.lastRunResult, 'won')
  assert.equal(session.activeFloor, 2)
})

test('town services validate purchases, sales, crafting, recovery, and quest acceptance', () => {
  const session = engine.createSession(910), merchant = session.town.actors.find((actor) => actor.id === 'merchant')
  session.player.x = merchant.x - 1; session.player.y = merchant.y
  const turn = session.turn
  assert.equal(engine.act(session, { type: 'interact', target: 'merchant' }).valid, false)
  assert.equal(session.turn, turn)
  session.player.gold = 0
  assert.equal(engine.act(session, { type: 'buy', itemId: 'rusty-sword' }).valid, false)
  session.player.gold = 100
  assert.equal(engine.act(session, { type: 'buy', itemId: 'rusty-sword' }).valid, true)
  const sword = session.player.inventory[0]
  assert.equal(engine.act(session, { type: 'sell', itemId: sword.id }).valid, true)
  assert.equal(session.player.gold, 96)
  engine.act(session, { type: 'buy', itemId: 'small-potion' })
  engine.act(session, { type: 'buy', itemId: 'small-potion' })
  assert.equal(session.player.inventory[0].quantity, 2)
  assert.equal(engine.act(session, { type: 'craft', itemId: 'greater-potion' }).valid, true)
  assert.equal(session.player.inventory[0].definitionId, 'greater-potion')
  const notice = session.town.actors.find((actor) => actor.id === 'quest')
  session.player.x = notice.x - 1; session.player.y = notice.y
  engine.act(session, { type: 'interact', target: 'quest' })
  assert.equal(session.quest.active, true)
  const shrine = session.town.actors.find((actor) => actor.id === 'healer')
  session.player.x = shrine.x - 1; session.player.y = shrine.y; session.player.hp = 20
  assert.equal(engine.act(session, { type: 'recover' }).valid, true)
  assert.equal(session.player.hp, session.player.maxHp)
  assert.ok(session.player.gold >= 0)
})

test('combat death returns to town and leaves a bounded recoverable pack', () => {
  const session = engine.createSession(992); session.location = 'dungeon'; session.status = 'playing'
  const floor = engine.activeFloor(session), enemy = floor.enemies[0]
  enemy.x = session.player.x + 1; enemy.y = session.player.y; enemy.alerted = true; enemy.intent = 'windup'
  session.player.hp = 1
  session.player.inventory = Array.from({ length: 4 }, (_, index) => ({ id: `kept-${index}`, definitionId: 'small-potion', quantity: 1 }))
  const result = engine.act(session, { type: 'wait' })
  assert.equal(result.valid, true); assert.equal(session.status, 'town'); assert.equal(session.location, 'town')
  assert.equal(session.player.recoverable.length, 2); assert.equal(session.player.inventory.length, 2)
  assert.equal(session.player.hp, Math.floor(session.player.maxHp / 2))
})

test('the final boss telegraphs, changes phase, and awards the active quest before victory', () => {
  const session = engine.createSession(1881); session.location = 'dungeon'; session.status = 'playing'; session.activeFloor = 2
  const floor = engine.activeFloor(session); floor.enemies = []
  session.player.x = floor.map.start.x; session.player.y = floor.map.start.y; session.player.hp = 10000; session.player.maxHp = 10000
  session.player.attributes.str = 30; session.quest.active = true
  const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]].find(([x, y]) => floor.map.cells[session.player.y + y]?.[session.player.x + x] === '.')
  const boss = { id: 'hollow-king', type: 'boss', x: session.player.x + dx, y: session.player.y + dy, hp: 90, maxHp: 90, alerted: true, intent: 'windup', effects: [] }
  floor.enemies.push(boss)
  let sawTelegraph = false, sawPhase = false
  while (floor.enemies.includes(boss) && session.status === 'playing') {
    const result = engine.act(session, { type: 'move', dx, dy })
    assert.equal(result.valid, true)
    sawTelegraph ||= result.events.some((event) => event.type === 'telegraph')
    sawPhase ||= result.events.some((event) => event.type === 'phase' && event.phase === 2)
  }
  assert.equal(floor.enemies.includes(boss), false)
  assert.equal(sawTelegraph, true); assert.equal(sawPhase, true); assert.equal(session.quest.completed, true)
  const steps = engine.pathTo(session, floor.map.exit.x, floor.map.exit.y)
  assert.ok(steps.length)
  for (const [x, y] of steps) engine.act(session, { type: 'move', dx: x - session.player.x, dy: y - session.player.y })
  assert.equal(session.status, 'town'); assert.equal(session.lastRunResult, 'won'); assert.equal(session.quest.completed, true)
})

test('status effects tick once and freeze consumes exactly one player action', () => {
  const session = engine.createSession(2024); session.location = 'dungeon'; session.status = 'playing'
  const enemy = engine.activeFloor(session).enemies[0], hp = enemy.hp
  enemy.effects = [{ type: 'burn', duration: 2, power: 3 }]
  session.player.effects.push({ type: 'freeze', duration: 1, power: 1 })
  const turn = session.turn, position = { x: session.player.x, y: session.player.y }
  const result = engine.act(session, { type: 'move', dx: 1, dy: 0 })
  assert.equal(result.valid, true); assert.equal(session.turn, turn + 1)
  assert.deepEqual([session.player.x, session.player.y], [position.x, position.y])
  assert.ok(enemy.hp <= hp - 3)
  assert.equal(session.player.effects.some((effect) => effect.type === 'freeze'), false)
})
