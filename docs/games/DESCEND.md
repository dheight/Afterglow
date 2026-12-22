# Descend — game design

## Core loop
Explore a persistent overworld, accept quests in towns, enter seeded dungeons, fight, collect equipment, return to town, craft and improve character. Turn-based simulation with smooth real-time animation; no idle grinding, timers or monetization. Start with a dungeon vertical slice, expand into overworld. Default death returns to town with a recoverable loot penalty; optional hardcore permadeath, explicit confirmation. Roguelite unlocks optional and separate from normal character progression.

## Controls and turns
WASD/arrows or click reachable tile to move; bump hostile to melee, interact with adjacent objects, hotbar 1–6, inventory and map shortcuts configurable. Path preview and interrupt auto-walk on danger. One valid action advances one turn; enemies act in stable initiative order, statuses tick once, then FOV and events update. Inventory browsing free; equipment changes and item use cost a turn in combat. Diagonal movement optional; no corner cutting. Animation never permits double actions; bounded input queue, cancel on hide.

## World
Seeded connected rooms/corridors, doors, stairs, traps, treasure, water, hazards, fog of war. Ensure entrance-to-exit path, reachable required keys, safe spawn and finite generation retries with fallback. Persist explored maps and changes. Later: forest, ruins, caves, settlements, weather and day/night based on turns. Towns offer merchants, crafting, quests and recovery. Procedural quests use validated templates; no impossible targets. Hand-authored story beats and faction choices supplement generation.

## Character and combat
Classless STR/DEX/INT/VIT; starting 10 each, HP 100, mana 40. Level XP threshold 100 × current level (initial tuning), 3 attribute points and 1 perk per level. Melee, ranged, magic; weapon damage + relevant attribute scaling, armor mitigation capped at 75%, minimum 1 damage on hit; seeded critical chance. All formulas centralized and tested. Damage types physical/fire/ice/lightning/poison; resistances bounded. Statuses burn, freeze, poison, stun, bleed with explicit durations and stacking caps. Example abilities: strike, bolt, fireball (area), ward, heal, dash. Mana costs and cooldowns in turns. Preview targets, range and area. Enemies telegraph dangerous attacks; AI states idle, investigate, pursue, attack, retreat. Bosses have readable phases. No unavoidable spawn damage.

## Loot and economy
Equipment slots weapon, offhand, head, body, legs, boots, two rings, amulet. Inventory initially 24 slots; stack consumables. Rarity common/uncommon/rare/epic/legendary with bounded affix pools, item level and meaningful tradeoffs. Seeded loot tables; no paid currency. Gold, shops, salvage, crafting and enchanting; transactions atomic, no duplication on reload. Compare gear, inspect effects, sort/filter inventory. Later crafting recipes and faction discounts.

## Initial content target
One biome, three dungeon floors, six enemy archetypes (rat, skeleton, slime, archer, mage, guardian), one boss, six abilities, at least 20 item definitions, three consumables, one quest, one merchant/recovery hub. These are minimum content targets for the first complete dungeon release, not prerequisites for the first playable slice. Expand via data definitions and tests rather than hardcoded renderer logic.

## UI
Main map dominates space; compact HP/mana/XP, hotbar, contextual tooltips and collapsible log. Inventory, equipment, skill tree, quest journal and world map can become separate synchronized widgets. Keyboard/controller focus visible, readable text at small sizes, color not sole indicator of rarity or danger. No mandatory external assets or accounts.
