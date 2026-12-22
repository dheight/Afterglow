'use strict'

const MAX_SAVES = 12
const MAX_SAVE_BYTES = 256 * 1024
const MAX_TOTAL_SAVE_BYTES = 1024 * 1024
const SAVE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const ENEMY_TYPES = new Set(['rat', 'skeleton', 'slime', 'archer', 'mage', 'guardian', 'wolf', 'boss'])
const ITEM_IDS = new Set(['rusty-sword', 'iron-sword', 'emberblade', 'oak-buckler', 'iron-shield', 'leather-cap', 'scout-hood', 'bronze-helm',
  'dawnrender', 'moonstring', 'cinderbrand', 'aeon-edge', 'red-moon', 'dawn-vow', 'concordance', 'travel-coat', 'chain-shirt', 'mystic-robe', 'patched-trousers', 'iron-greaves', 'trail-boots', 'swift-boots', 'windrunner-boots', 'copper-ring', 'frost-ring',
  'sunstone-amulet', 'band-of-mending', 'king-signet', 'small-potion', 'mana-potion', 'greater-potion'])
const SKILL_IDS = new Set(['whirlwind', 'frostNova', 'venomDart', 'ironWill', 'fieldcraft', 'spellcraft', 'piercingShot', 'secondWind', 'starfall', 'shieldBash', 'earthshatter', 'cripplingShot', 'barrage', 'emberLance', 'rimeBurst'])
const COMPANION_IDS = new Set(['keyleth', 'vexahlia', 'percival', 'caleb', 'beau', 'fearne', 'orym', 'caduceus', 'pike', 'laudna'])
const CAMPAIGN_REGIONS = new Set(['whispering-wilds', 'taldorei', 'wildemount', 'marquet', 'issyldra', 'shattered-teeth'])
const DISCOVERY_IDS = new Set([...CAMPAIGN_REGIONS].flatMap((id) => [`${id}:whispering-grove`, ...(id === 'whispering-wilds' ? [] : [`${id}:regional-landmark`])]))

function plainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype
}

function validateSession(session) {
  // Content version 1 sessions predate the talent tree. Preserve their progress
  // and initialize the new skill ledger without changing the schema version.
  if (plainObject(session) && session.schemaVersion === 1 && session.contentVersion === 1 && plainObject(session.player)) {
    session.contentVersion = 3
    session.player.skills ??= []
  }
  if (plainObject(session) && session.schemaVersion === 1 && session.contentVersion === 2) session.contentVersion = 3
  if (plainObject(session) && session.schemaVersion === 1 && session.contentVersion === 3 && plainObject(session.player)) {
    session.player.speed ??= 1
    session.contentVersion = 4
  }
  if (plainObject(session) && session.schemaVersion === 1 && session.contentVersion === 4 && plainObject(session.player)) {
    session.player.speed = 1
    session.sideQuests ??= []
    if (!session.sideQuests.some((quest) => quest.id === 'storm-song')) session.sideQuests.push({ id: 'storm-song', active: false, completed: false, progress: 0 })
    session.quest ??= { id: 'hollow-king', active: false, completed: false }
    if (session.quest.completed && !session.quest.weaponRewardClaimed) {
      const ownsDawnrender = [...(session.player.inventory ?? []), ...(session.player.recoverable ?? [])].some((item) => item.definitionId === 'dawnrender') || Object.values(session.player.equipment ?? {}).includes('dawnrender')
      if (!ownsDawnrender) {
        if (session.player.inventory.length < 24) session.player.inventory.push({ id: `${session.seed}-legacy-dawnrender`, definitionId: 'dawnrender', quantity: 1 })
        else {
          const floor = session.floors?.[session.activeFloor ?? 0]
          if (floor) floor.items.push({ id: `quest-legacy-dawnrender-${session.seed}`, x: floor.map.start.x, y: floor.map.start.y, definitionId: 'dawnrender', quantity: 1 })
        }
      }
      session.quest.weaponRewardClaimed = true
    }
    session.contentVersion = 5
  }
  if (plainObject(session) && session.schemaVersion === 1 && session.contentVersion === 5 && plainObject(session.player)) {
    session.campaign ??= { chapterId: null, stage: 0, completed: [], regionId: 'whispering-wilds', recruited: [], party: [], bonds: {}, bondCompleted: [], ending: null }
    session.campaign.stage ??= 0
    session.campaign.completed ??= []
    session.campaign.regionId ??= 'whispering-wilds'
    session.campaign.recruited ??= []
    session.campaign.party ??= []
    session.campaign.bonds ??= {}
    session.campaign.bondCompleted ??= []
    session.campaign.ending ??= null
    session.campaign.discoveries ??= []
    if (session.world) { session.world.regionId ??= 'whispering-wilds'; session.world.regionName ??= 'Whispering Wilds' }
    session.contentVersion = 6
  }
  if (plainObject(session) && session.schemaVersion === 1 && session.contentVersion === 6) {
    session.campaign ??= { chapterId: null, stage: 0, completed: [], regionId: 'whispering-wilds', recruited: [], party: [], bonds: {}, bondCompleted: [], ending: null }
    session.campaign.discoveries ??= []
    session.contentVersion = 7
  }
  if (plainObject(session) && session.schemaVersion === 1 && session.contentVersion === 7 && plainObject(session.player)) {
    session.player.specialization ??= null
    session.player.masteryPoints ??= 0
    session.player.masteries ??= {}
    session.contentVersion = 8
  }
  if (plainObject(session) && session.schemaVersion === 1 && session.contentVersion === 8 && plainObject(session.player)) {
    // The campaign now ends at level 30. Preserve existing attributes, equipment,
    // health, mana and talents when bringing an older high-level save into range.
    if (session.player.level > 30) { session.player.level = 30; session.player.xp = 0 }
    session.contentVersion = 9
  }
  if (plainObject(session) && session.schemaVersion === 1 && session.contentVersion === 9 && plainObject(session.campaign)) {
    session.campaign.metCompanions ??= session.campaign.recruited ?? []
    session.campaign.followerPositions ??= {}
    session.contentVersion = 10
  }
  if (plainObject(session) && session.schemaVersion === 1 && session.contentVersion === 10 && plainObject(session.campaign)) {
    session.campaign.companionConversations ??= session.campaign.recruited ?? []
    session.contentVersion = 11
  }
  if (plainObject(session) && session.schemaVersion === 1 && session.contentVersion === 11 && plainObject(session.campaign)) {
    session.campaign.worldDiscoveries ??= {}
    if (session.world) session.campaign.worldDiscoveries[session.world.regionId ?? 'whispering-wilds'] ??= [...(session.world.discovered ?? [])]
  }
  const validMap = (map) => plainObject(map) && Number.isSafeInteger(map.width) && map.width >= 8 && map.width <= 80 &&
    Number.isSafeInteger(map.height) && map.height >= 8 && map.height <= 60 && Array.isArray(map.cells) && map.cells.length === map.height &&
    map.cells.every((row) => Array.isArray(row) && row.length === map.width && row.every((tile) => ['#', '.', '>'].includes(tile))) &&
    plainObject(map.start) && Number.isSafeInteger(map.start.x) && Number.isSafeInteger(map.start.y) && map.start.x >= 0 && map.start.x < map.width && map.start.y >= 0 && map.start.y < map.height &&
    plainObject(map.exit) && Number.isSafeInteger(map.exit.x) && Number.isSafeInteger(map.exit.y) && map.exit.x >= 0 && map.exit.x < map.width && map.exit.y >= 0 && map.exit.y < map.height;
  if (!plainObject(session) || session.schemaVersion !== 1 || !Number.isSafeInteger(session.seed) || session.seed < 0 ||
    !Number.isSafeInteger(session.itemCounter) || session.itemCounter < 0 || session.itemCounter > 1000000 ||
    !Number.isSafeInteger(session.contentVersion) || session.contentVersion !== 11 || !Number.isSafeInteger(session.rngState) || session.rngState < 0 || session.rngState > 0xffffffff || !Number.isSafeInteger(session.turn) || session.turn < 0 ||
    !Array.isArray(session.floors) || session.floors.length !== 3 || !Number.isSafeInteger(session.activeFloor) || session.activeFloor < 0 || session.activeFloor > 2 ||
    !['town', 'world', 'dungeon'].includes(session.location) || !plainObject(session.town) || !validMap(session.town.map) || !Array.isArray(session.town.actors) || session.town.actors.length > 16 ||
    !session.floors.every((floor) => plainObject(floor) && validMap(floor.map) && Array.isArray(floor.enemies) && floor.enemies.length <= 32 &&
      (floor.features === undefined || Array.isArray(floor.features) && floor.features.length <= 32 && floor.features.every((feature) => plainObject(feature) && Number.isSafeInteger(feature.x) && Number.isSafeInteger(feature.y) && feature.x >= 0 && feature.x < floor.map.width && feature.y >= 0 && feature.y < floor.map.height && typeof feature.glyph === 'string' && feature.glyph.length <= 4 &&
        (feature.lore === undefined || typeof feature.lore === 'string' && feature.lore.length <= 400 && typeof feature.read === 'boolean') &&
        (feature.secretDoor === undefined || feature.secretDoor === true && feature.shortcutGate !== true && typeof feature.opened === 'boolean' && Array.isArray(feature.secretRoom) && feature.secretRoom.length === 4 && feature.secretRoom.every((point) => plainObject(point) && Number.isSafeInteger(point.x) && Number.isSafeInteger(point.y) && point.x >= 0 && point.x < floor.map.width && point.y >= 0 && point.y < floor.map.height) && ITEM_IDS.has(feature.cacheItemId)) &&
        (feature.shortcutGate === undefined || feature.shortcutGate === true && feature.secretDoor !== true && typeof feature.opened === 'boolean'))) &&
      Array.isArray(floor.items) && floor.items.length <= 64 && Array.isArray(floor.discovered) && floor.discovered.length <= floor.map.width * floor.map.height) ||
    !plainObject(session.player) || !Number.isSafeInteger(session.player.x) || !Number.isSafeInteger(session.player.y) ||
    typeof session.player.skills !== 'undefined' && (!Array.isArray(session.player.skills) || session.player.skills.length > SKILL_IDS.size ||
      !session.player.skills.every((skill) => SKILL_IDS.has(skill)) || new Set(session.player.skills).size !== session.player.skills.length) ||
    session.player.x < 0 || session.player.x >= (session.location === 'town' ? session.town?.map?.width : session.location === 'world' ? session.world?.map?.width : session.floors?.[session.activeFloor]?.map?.width) ||
    session.player.y < 0 || session.player.y >= (session.location === 'town' ? session.town?.map?.height : session.location === 'world' ? session.world?.map?.height : session.floors?.[session.activeFloor]?.map?.height) ||
    !Number.isFinite(session.player.hp) || !Number.isFinite(session.player.maxHp) || session.player.hp < 0 || session.player.hp > session.player.maxHp ||
    !Number.isFinite(session.player.mana) || !Number.isFinite(session.player.maxMana) || session.player.mana < 0 || session.player.mana > session.player.maxMana ||
    !Number.isSafeInteger(session.player.level) || session.player.level < 1 || session.player.level > 30 || !Number.isSafeInteger(session.player.xp) || session.player.xp < 0 ||
    ![null, 'vanguard', 'warden', 'arcanist'].includes(session.player.specialization ?? null) || !Number.isSafeInteger(session.player.masteryPoints ?? 0) || (session.player.masteryPoints ?? 0) < 0 || (session.player.masteryPoints ?? 0) > 20 ||
    !plainObject(session.player.masteries ?? {}) || Object.keys(session.player.masteries ?? {}).length > 3 || !Object.entries(session.player.masteries ?? {}).every(([id, rank]) => ['ironhide', 'heavyhand', 'hardy', 'deadeye', 'pathfinder', 'fieldMedic', 'elementalist', 'channeler', 'spellweaver'].includes(id) && Number.isSafeInteger(rank) && rank >= 1 && rank <= 3 && ({ vanguard: ['ironhide', 'heavyhand', 'hardy'], warden: ['deadeye', 'pathfinder', 'fieldMedic'], arcanist: ['elementalist', 'channeler', 'spellweaver'] }[session.player.specialization] ?? []).includes(id)) ||
    !Number.isSafeInteger(session.player.gold) || session.player.gold < 0 || session.player.gold > 1000000 ||
    !plainObject(session.player.attributes) || !['str', 'dex', 'int', 'vit'].every((key) => Number.isSafeInteger(session.player.attributes[key]) && session.player.attributes[key] >= 1 && session.player.attributes[key] <= 100) ||
    !Array.isArray(session.player.inventory) || session.player.inventory.length > 24 || !session.player.inventory.every((item) => plainObject(item) && typeof item.id === 'string' && ITEM_IDS.has(item.definitionId) && Number.isSafeInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 99) ||
    new Set(session.player.inventory.map((item) => item.id)).size !== session.player.inventory.length || !Array.isArray(session.player.recoverable) || session.player.recoverable.length > 24 ||
    !session.player.recoverable.every((item) => plainObject(item) && typeof item.id === 'string' && ITEM_IDS.has(item.definitionId) && Number.isSafeInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 99) ||
    !plainObject(session.player.equipment) || !plainObject(session.player.cooldowns) || Object.keys(session.player.cooldowns).length > 16 ||
    !['playing', 'town'].includes(session.status) || (session.location === 'town') !== (session.status === 'town') || !Array.isArray(session.log) || session.log.length > 80 || !session.log.every((line) => typeof line === 'string' && line.length <= 400) ||
    !Array.isArray(session.commandLog) || session.commandLog.length > 2000 || typeof session.commandLogTruncated !== 'undefined' && typeof session.commandLogTruncated !== 'boolean') {
    throw new Error('Invalid RPG save data.')
  }
  if (!plainObject(session.campaign) || session.campaign.chapterId !== null && !['cinder-archive', 'echoes-of-dunamancy', 'shattered-moon', 'last-beacon', 'cinder-concord'].includes(session.campaign.chapterId) ||
    !Number.isSafeInteger(session.campaign.stage) || session.campaign.stage < 0 || session.campaign.stage > 3 ||
    !Array.isArray(session.campaign.completed) || session.campaign.completed.length > 5 || !session.campaign.completed.every((id) => ['cinder-archive', 'echoes-of-dunamancy', 'shattered-moon', 'last-beacon', 'cinder-concord'].includes(id)) || new Set(session.campaign.completed).size !== session.campaign.completed.length ||
    !CAMPAIGN_REGIONS.has(session.campaign.regionId) || !Array.isArray(session.campaign.recruited) || session.campaign.recruited.length > COMPANION_IDS.size ||
    !session.campaign.recruited.every((id) => COMPANION_IDS.has(id)) || new Set(session.campaign.recruited).size !== session.campaign.recruited.length ||
    !Array.isArray(session.campaign.party) || session.campaign.party.length > 3 || !session.campaign.party.every((id) => COMPANION_IDS.has(id) && session.campaign.recruited.includes(id)) ||
    new Set(session.campaign.party).size !== session.campaign.party.length || !plainObject(session.campaign.bonds) || Object.keys(session.campaign.bonds).length > COMPANION_IDS.size ||
    Object.entries(session.campaign.bonds).some(([id, progress]) => !COMPANION_IDS.has(id) || !session.campaign.recruited.includes(id) || !Number.isSafeInteger(progress) || progress < 0 || progress > 12) ||
    !Array.isArray(session.campaign.metCompanions) || session.campaign.metCompanions.length > COMPANION_IDS.size || !session.campaign.metCompanions.every((id) => COMPANION_IDS.has(id)) || new Set(session.campaign.metCompanions).size !== session.campaign.metCompanions.length ||
    !Array.isArray(session.campaign.companionConversations) || session.campaign.companionConversations.length > COMPANION_IDS.size || !session.campaign.companionConversations.every((id) => COMPANION_IDS.has(id) && session.campaign.metCompanions.includes(id)) || new Set(session.campaign.companionConversations).size !== session.campaign.companionConversations.length ||
    !plainObject(session.campaign.followerPositions) || Object.keys(session.campaign.followerPositions).length > 3 || Object.entries(session.campaign.followerPositions).some(([id, position]) => !COMPANION_IDS.has(id) || !session.campaign.party.includes(id) || !plainObject(position) || typeof position.map !== 'string' || position.map.length > 80 || !Number.isSafeInteger(position.x) || position.x < 0 || position.x >= 80 || !Number.isSafeInteger(position.y) || position.y < 0 || position.y >= 60) ||
    !Array.isArray(session.campaign.bondCompleted) || session.campaign.bondCompleted.length > COMPANION_IDS.size || !session.campaign.bondCompleted.every((id) => COMPANION_IDS.has(id) && session.campaign.recruited.includes(id)) ||
    new Set(session.campaign.bondCompleted).size !== session.campaign.bondCompleted.length || session.campaign.ending !== null && !['seal', 'shatter', 'share'].includes(session.campaign.ending) ||
    !Array.isArray(session.campaign.discoveries) || session.campaign.discoveries.length > DISCOVERY_IDS.size || !session.campaign.discoveries.every((id) => DISCOVERY_IDS.has(id)) || new Set(session.campaign.discoveries).size !== session.campaign.discoveries.length) throw new Error('Invalid RPG campaign data.')
  if (!plainObject(session.campaign.worldDiscoveries) || Object.keys(session.campaign.worldDiscoveries).length > CAMPAIGN_REGIONS.size || Object.entries(session.campaign.worldDiscoveries).some(([region, tiles]) =>
    !CAMPAIGN_REGIONS.has(region) || !Array.isArray(tiles) || tiles.length > 36 * 22 || tiles.some((key) => typeof key !== 'string' || !/^\d+,\d+$/.test(key) || Number(key.split(',')[0]) >= 36 || Number(key.split(',')[1]) >= 22) || new Set(tiles).size !== tiles.length)) throw new Error('Invalid RPG world exploration data.')
  if (session.town.features !== undefined && (!Array.isArray(session.town.features) || session.town.features.length > 16 ||
    !session.town.features.every((feature) => plainObject(feature) && Number.isSafeInteger(feature.x) && Number.isSafeInteger(feature.y) &&
      feature.x >= 0 && feature.x < session.town.map.width && feature.y >= 0 && feature.y < session.town.map.height &&
      typeof feature.glyph === 'string' && feature.glyph.length > 0 && feature.glyph.length <= 4 && typeof feature.color === 'string' && /^#[0-9a-f]{6}$/i.test(feature.color)))) {
    throw new Error('Invalid RPG town features.')
  }
  const activeMap = session.location === 'town' ? session.town.map : session.location === 'world' ? session.world?.map : session.floors[session.activeFloor]?.map
  if (session.world && (!plainObject(session.world) || !CAMPAIGN_REGIONS.has(session.world.regionId ?? 'whispering-wilds') || !validMap(session.world.map) || !Array.isArray(session.world.terrain) || session.world.terrain.length !== session.world.map.height || !session.world.terrain.every((row) => Array.isArray(row) && row.length === session.world.map.width && row.every((tile) => ['f', 'm', 'w', 'g', 'r'].includes(tile))) || !Array.isArray(session.world.actors) || session.world.actors.length > 32 || !Array.isArray(session.world.enemies) || session.world.enemies.length > 32 || !Array.isArray(session.world.items) || session.world.items.length > 64 || !Array.isArray(session.world.discovered) || session.world.discovered.length > session.world.map.width * session.world.map.height || !Array.isArray(session.world.visitedSites) || session.world.visitedSites.length > 32)) throw new Error('Invalid RPG world data.')
  if (!activeMap || activeMap.cells[session.player.y][session.player.x] === '#') throw new Error('Invalid RPG player position.')
  const character = session.player.character
  const fieldFinds = session.campaign?.fieldFinds
  if (fieldFinds !== undefined && (!Array.isArray(fieldFinds) || fieldFinds.length > CAMPAIGN_REGIONS.size ||
    !fieldFinds.every(region => CAMPAIGN_REGIONS.has(region)) || new Set(fieldFinds).size !== fieldFinds.length)) throw new Error('Invalid RPG field finds.')
  if (character !== undefined && (!plainObject(character) || typeof character.name !== 'string' || !character.name.trim() || character.name.length > 24 ||
    !['fighter', 'scout', 'mage'].includes(character.classId) || !['teal', 'rust', 'violet', 'moss'].includes(character.color) ||
    !['helmet', 'hood', 'bare'].includes(character.head))) throw new Error('Invalid RPG character customization.')
  if (!session.town.actors.every((actor) => plainObject(actor) && typeof actor.id === 'string' && Number.isSafeInteger(actor.x) && Number.isSafeInteger(actor.y) &&
    actor.x >= 0 && actor.x < session.town.map.width && actor.y >= 0 && actor.y < session.town.map.height && session.town.map.cells[actor.y][actor.x] === '.')) throw new Error('Invalid RPG town data.')
  for (const floor of session.floors) {
    if (!floor.enemies.every((enemy) => plainObject(enemy) && typeof enemy.id === 'string' && Number.isSafeInteger(enemy.x) && Number.isSafeInteger(enemy.y) &&
      ENEMY_TYPES.has(enemy.type) && enemy.x >= 0 && enemy.x < floor.map.width && enemy.y >= 0 && enemy.y < floor.map.height && floor.map.cells[enemy.y][enemy.x] === '.' && Number.isFinite(enemy.hp) && enemy.hp > 0) ||
      !floor.items.every((item) => plainObject(item) && typeof item.id === 'string' && Number.isSafeInteger(item.x) && Number.isSafeInteger(item.y) && ITEM_IDS.has(item.definitionId) && Number.isSafeInteger(item.quantity) && item.quantity > 0 && (item.hidden === undefined || typeof item.hidden === 'boolean'))) {
      throw new Error('Invalid RPG floor data.')
    }
  }
  return session
}

function validateSave(input) {
  if (!plainObject(input) || !SAVE_ID.test(input.id) || !plainObject(input.session)) throw new Error('Invalid RPG save.')
  const encoded = JSON.stringify(input.session)
  if (Buffer.byteLength(encoded, 'utf8') > MAX_SAVE_BYTES) throw new Error('RPG save is too large.')
  const session = JSON.parse(encoded)
  validateSession(session)
  const label = typeof input.label === 'string' ? input.label.trim().slice(0, 48) : 'Dungeon run'
  return { id: input.id.toLowerCase(), label: label || 'Dungeon run', session }
}

function createRpgSaveStore({ read, write }) {
  function readStore() {
    const stored = read()
    const saves = new Map()
    if (!plainObject(stored) || stored.version !== 1 || !Array.isArray(stored.saves)) return { revision: 0, saves }
    for (const entry of stored.saves.slice(-MAX_SAVES)) {
      try {
        const valid = validateSave(entry)
        let backup = null
        try { if (entry.backup) backup = validateSave(entry.backup) } catch { /* The current save remains usable if only its backup is corrupt. */ }
        saves.set(valid.id, { ...valid, saveRevision: Number.isSafeInteger(entry.saveRevision) && entry.saveRevision >= 0 ? entry.saveRevision : 1, backup })
      } catch {
        try {
          const recovered = validateSave(entry.backup)
          saves.set(recovered.id, { ...recovered, saveRevision: Number.isSafeInteger(entry.backup.saveRevision) ? entry.backup.saveRevision : 1, backup: null })
        } catch { /* Keep other saves even when this save and its backup are corrupt. */ }
      }
    }
    return { revision: Number.isSafeInteger(stored.revision) && stored.revision >= 0 ? stored.revision : 0, saves }
  }

  return Object.freeze({
    list() {
      const { saves } = readStore()
      return { saves: [...saves.values()].map(({ id, label, session, saveRevision }) => ({ id, label, turn: session.turn, floor: session.activeFloor + 1, status: session.status, seed: session.seed, revision: saveRevision })) }
    },
    get(id) {
      if (typeof id !== 'string' || !SAVE_ID.test(id)) throw new Error('Invalid RPG save ID.')
      const { saves } = readStore()
      const value = saves.get(id.toLowerCase())
      return value ? { revision: value.saveRevision, save: { id: value.id, label: value.label, session: value.session } } : { revision: 0, save: null }
    },
    put(input, expectedRevision) {
      const valid = validateSave(input)
      if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw new Error('Invalid RPG save revision.')
      const current = readStore()
      const existing = current.saves.get(valid.id)
      const currentSaveRevision = existing?.saveRevision ?? 0
      if (currentSaveRevision !== expectedRevision) return { ok: false, conflict: true, revision: currentSaveRevision }
      const saveRevision = currentSaveRevision + 1
      const backup = existing ? { id: existing.id, label: existing.label, session: existing.session, saveRevision: existing.saveRevision } : null
      current.saves.delete(valid.id)
      current.saves.set(valid.id, { ...valid, saveRevision, backup })
      while (current.saves.size > MAX_SAVES || Buffer.byteLength(JSON.stringify([...current.saves.values()]), 'utf8') > MAX_TOTAL_SAVE_BYTES) {
        current.saves.delete(current.saves.keys().next().value)
      }
      write({ version: 1, revision: current.revision + 1, saves: [...current.saves.values()] })
      return { ok: true, revision: saveRevision }
    },
    remove(id, expectedRevision) {
      if (typeof id !== 'string' || !SAVE_ID.test(id) || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0) throw new Error('Invalid RPG save removal.')
      const current = readStore()
      const existing = current.saves.get(id.toLowerCase())
      if (!existing || existing.saveRevision !== expectedRevision) return { ok: false, conflict: Boolean(existing), revision: existing?.saveRevision ?? 0 }
      current.saves.delete(id.toLowerCase())
      write({ version: 1, revision: current.revision + 1, saves: [...current.saves.values()] })
      return { ok: true, revision: expectedRevision + 1 }
    },
  })
}

module.exports = { MAX_SAVES, MAX_SAVE_BYTES, MAX_TOTAL_SAVE_BYTES, createRpgSaveStore, validateSave, validateSession }
