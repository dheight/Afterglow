# Afterglow: Descend 3D for AWS Quick

**Email subject:** Afterglow: Descend 3D | AWS Quick starter prompt and game design

In AWS Quick, open **Apps**, paste the starter prompt below, then choose **Generate**. Keep the reference sections for the editor chat. If the entire brief fits comfortably, include it after the starter prompt as context and ask Quick to implement only the first milestone. [AWS Quick app builder instructions](https://docs.aws.amazon.com/quick/latest/userguide/getting-started-apps.html)

## Paste this into Apps in Quick

> Build a playable, single-player browser RPG prototype called Afterglow: Descend 3D. It should feel like exploring a low-poly fantasy world: a large interactive perspective game viewport, smooth movement, readable enemies and landmarks, and a small HUD. Use this app to play the game. Keep it self-contained with original geometry, embedded fictional game data, and no required connectors, external asset downloads, or AI calls during play.
>
> Start with a playable route from Wayfarer’s Rest, across a small section of the Whispering Wilds, into the Forgotten Temple, and back to town. Start players at a character creator with a live portrait. Let them choose a name, Fighter/Scout/Mage starting bonuses, one of four clothing colors, and Helmet/Hood/Uncovered. In town, let players talk to Mara, buy a healing draught if they can afford it, and accept the Hollow King quest at the notice board. Give them a readable trail past a grove and bridge to a seeded dungeon floor. Include fog of war, a rat, a ranged enemy, a clearly telegraphed guardian encounter, loot, an inspectable inscription, and a return route. Award XP and gold, allow equipment changes and potion use, and support returning to the shrine with a recoverable pack on defeat.
>
> Use smooth camera-relative WASD/arrows, Shift to sprint, left click or J for Strike, Q for the second ability, E for the third, F to interact, and V to toggle between a raised adventure camera and a closer third-person view. Provide visible buttons for gameplay actions as well. Show HP, mana, XP, gold, the active goal, a small hotbar, and access to Character, Inventory, Journal, Map, and Log. Show why a command failed, such as an obstructed target or a locked door. Pause held input when focus leaves the viewport, and offer reduced motion.
>
> Before expanding the game, verify that Canvas 2D, keyboard focus, animation, and saving work in the actual Quick preview. Use a focusable Canvas 2D viewport with perspective-projected low-poly geometry as the baseline. Keep the renderer independent of the rules; browser animation smooths frames while valid commands drive the campaign simulation. If perspective drawing is blocked, provide a clearly labeled playable overhead version using the same rules and report the limitation. Use private per-user Quick storage if available. If storage fails, show the save error and preserve the active run in memory. Provide a clearly labeled temporary mode if persistence is unavailable.
>
> Separate data definitions, deterministic simulation, input, rendering, UI, and persistence. Start with one small seeded map and one complete loop before adding floors, extensive progression, or regional chapters. In preview, play through creation, quest acceptance, temple entry, a telegraphed encounter, loot/equip/use, shrine recovery, and save/reopen. Summarize what actually worked, what remains, and which preview capabilities could be verified.

## Game identity and scope

The framework is the dedicated **Afterglow: Descend 3D** RPG. The desktop game opens on **The Warden’s Landing**, a replayable real-time duel, with a **Play campaign** entry into the larger adventure. Build the persistent 3D campaign loop first for Quick. Add the arena as an optional mode after the campaign slice is playable. Use the mode names in the title or menu to make their controls and pacing discoverable.

The campaign loop is **prepare in town → choose a quest → explore a seeded route → read enemy tells → fight → collect and equip gear → recover or improve in town → unlock a deeper route**. Reward exploration with combat advantages, shortcuts, stories, and items. The original is single-player and offline-oriented. Keep progression earned through play and independent of real-world timers or paid currency.

## Campaign movement, camera, and interactions

- Hold WASD or arrows to move continuously. Shift increases movement speed. Resolve collision against the map and relevant scenery, slide along walls, and prevent tunneling, clipped corners, and diagonal speed boosts. Coalesce held input and dispatch a movement command at the intended gameplay boundary. An animation frame does not advance a turn. Gear and Warden mastery can change movement speed within a cap.
- Raised camera should make rooms and sightlines readable. The close third-person option should keep the character and foreground terrain readable. V switches views, right-drag orbits, and wheel zooms inside the focused viewport. Preserve browser scrolling outside it. Follow the player with easing, recenter immediately when changing maps, and use the camera transform to convert clicks to world aim.
- Strike has a visible wind-up and directional sector. At the impact point, check facing, range, and obstruction once, then dispatch the campaign action. Q and E expose the next two skills, with the remaining known skills reachable through the hotbar. Aimed ranged skills show line of sight, range, and area previews. F interacts with a nearby actor, item, stairs, or feature. If a feature is locked, identify the gate or requirement. For optional click-to-approach, stop at a usable distance and interrupt on danger.
- Use one source of truth for coordinates and collisions. The source has a continuous 3D presentation coupled to discrete campaign rules. Use each domain for its intended job: smooth presentation and directional interactions in the view, reproducible outcomes in the engine. Keep all entity IDs and map IDs stable through save and reload.
- Focus the viewport explicitly. Ignore repeated press events for one-shot attacks and interactions. Clear held movement, queued attacks, and camera drags on blur, hide, or route change. Pause animation and input while the app is hidden. Give keyboard users access to every menu and display focus visibly.

## World design, routes, and quest progression

**Wayfarer’s Rest** is a compact safe hub with a readable market street, blocked building footprints, and recognizable forge, stable, inn, garden, and fountain silhouettes. Mara is the merchant and crafting entry point. The notice board gives the descent writ, side objectives, and later chapter briefings. The shrine restores HP and mana and returns recoverable gear. Use silhouettes and landmarks to guide navigation before relying on UI markers.

**Whispering Wilds** is the first overland map. Lay out trails, a river and bridge, mountain and forest boundaries, the Whispering Grove, a missing merchant encounter, a field find by an abandoned watchfire, and the Forgotten Temple entrance. The 3D variant opens more terrain and uses physical scenery such as trees and rocks to structure traversal. Show familiar paths on return and save discoveries and collected field finds per region. There is a turn-derived day/weather concept in the earlier overworld implementation. If included, keep it cosmetic until there is an explicit ruleset for weather effects.

**The Forgotten Temple** is three seeded floors in the original campaign. Generate connected rooms and corridors with a safe entry and reachable stairs using bounded retries and a fallback layout. Keep the main route navigable before adding gated loops. Place dressing, encounters, entry and exit, and ordinary loot with occupancy checks. Hidden-wall cache content is intentionally placed in a concealed area and stays unavailable until opened. Add cross-links, a shortcut gate, optional concealed equipment, and inscriptions with one-time discovery XP. The 2D rules distinguish unknown, remembered, and currently visible tiles through line of sight. Preserve those semantics in the 3D scene and map. Prevent discovery of hidden loot through UI labels or the minimap.

**Starter quests**

| Quest | Flow and reward |
| --- | --- |
| Discover the temple site | Follow the wilderness route and discover the Forgotten Temple. Use this objective to lead a new player from town. |
| Silence the Hollow King | Accept the writ, enter the descent, reach floors two and three, and defeat the Hollow King. Source reward is 80 gold, 100 XP, and the mythic Dawnrender. |
| The Missing Merchant | Accept the notice, find the merchant along the wilderness route, and resolve the encounter. Source reward is 45 gold and 60 XP. |
| Silence the Storm Song | After accepting the task, defeat three Ash archers or Crypt mages in the descent. Source reward is 100 gold, 180 XP, and Moonstring, which grants Moonshot while equipped. |

## Combat and tuning

For the campaign, process command validation, resolution, enemy and companion reactions when applicable, then update discovery and return presentation events. Keep initiative and RNG order stable. Invalid movement, unavailable skills, and menu browsing should have no combat cost. Item use and equipment changes can spend a turn in combat. Keep a capped command history and store the current RNG state. Cosmetic particles, camera movement, and hover previews must leave simulation unchanged.

- Cave rats teach spacing, skeletons threaten bleed, cinder slimes threaten poison, archers telegraph ranged shots, mages threaten freeze, guardians punish poor positioning with armor and stun, and feral wolves can pressure movement. The Hollow King telegraphs and enters a heavier second phase at half HP. Use clear wind-up, hit, and recovery poses, visible range, and opportunities to break line of sight. Give enemies safe, reachable positions and avoid opening unavoidable damage.
- Start with physical, fire, ice, lightning, and poison damage. Represent burn, bleed, poison, freeze, stun, and slow as typed effects with explicit duration and power; Ward is a defensive effect. Source refreshes matching effects with the stronger/longer value and caps status power at 9, duration at 5, and simultaneous effects at 8. Tick effects once per applicable turn; freeze should consume exactly one player action in the basic case.
- Source base weapon damage is 4 + floor(STR × 0.5) + weapon attack + relevant perks and specialization. Enemy defense reduces damage with a minimum of 1 on a successful hit. Core armor uses armor / (armor + 20), with capped mitigation and defensive modifiers. Use one authoritative function for final mitigation, including Ward and perks. Critical chance begins around 5%, adjusts with Dexterity and perks, and clamps to 2–45%. Model damage, resource costs and cooldowns centrally and tune after playing the loop.

| Starter skill | Mana | Cooldown | Targeting and effect |
| --- | ---: | ---: | --- |
| Strike | 0 | 0 | Reach 1, physical, ×1.5 damage coefficient |
| Ember Bolt | 6 | 1 | Range 5, fire, ×1.4 coefficient, burn chance |
| Fireball | 12 | 3 | Range 4, radius 1, fire, burn chance |
| Ward | 8 | 5 | Self, temporary defense for 2 turns |
| Mend | 10 | 3 | Self, restores 28 HP before bonuses |
| Dash | 4 | 2 | Targeted movement, range 3, check traversability |

**Optional Warden’s Landing** is a separate real-time duel. A stepped stone room and central pillar affect collision and line of strike. Give player and Warden 100 HP and the player 100 stamina. WASD/arrows move, J or left click attacks, and Space dodges. Reference tuning: attack costs 22 stamina, resolves after 190 ms, then recovers for about 320 ms; dodge costs 28 stamina, moves quickly for up to 260 ms with a brief invulnerability window, and finishes around 390 ms. The Warden pursues, routes around the pillar, shows a roughly 720 ms wind-up, strikes in a directional arc, then recovers for roughly 800 ms. Punish a missed wind-up with a stronger hit during recovery. Confirm reach, arc, elevation, obstruction, and dodge timing when a hit resolves. Provide health and stamina meters, a result screen, and immediate replay. Keep arena and campaign state independent.

## Customization and build progression

- **Character creator.** Name up to 24 characters, default Wayfarer. Starting archetypes give a small initial bias: Fighter +2 STR/+2 VIT, Scout +3 DEX/+1 STR, Mage +3 INT/+1 VIT. Base attributes are 10 each before bonuses. Costume palettes are Sea Glass teal, Ember rust, Amethyst violet, and Moss green. Head options are Helmet, Hood, and Uncovered. Render the chosen outfit and head in the character portrait and in the world. Treat starting archetypes as a nudge toward a style and allow all builds to branch across talent trees.
- **Progression.** Level 1 starts with 100 HP, 40 mana, and 10 gold. Next level requires 100 × current level, with carryover. A level grants +8 max HP, +4 max mana, a refill, three attribute points, and one talent point. Cap at level 30. Have STR support weapon damage, DEX support critical hits and ranged builds, INT support spells, and VIT support durability. Display base and equipment-adjusted values and show the effect of spending a point.
- **Early talents.** Vanguard grants Whirlwind (level 2), Iron Will (+20 HP at 2), and Second Wind (+20 HP at 4). Warden grants Venom Dart (2), Fieldcraft (+25% healing at 2), and Piercing Shot (4). Arcanist grants Frost Nova (3), Spellcraft (+25% spell damage at 3), and Starfall (5). Unlock active skills in the hotbar only when learned or granted by equipped gear. Display requirements on locked talents.
- **Specialization.** At level 10 offer a permanent choice with a confirmation and a preview of benefits. Vanguard emphasizes weapon damage and armor, Warden emphasizes mobility and critical hits, and Arcanist emphasizes mana and spells. Award mastery points at levels 10, 15, 20, 25, and 30. Vanguard masteries are Ironhide, Heavy Hand, and Hardy. Warden gets Deadeye, Pathfinder, and Field Medic. Arcanist gets Elementalist, Channeler, and Spellweaver. Specialization skill pairs unlock at levels 12/30: Shield Bash/Earthshatter, Crippling Shot/Barrage, and Ember Lance/Rime Burst, respectively.
- **Gear.** Give equipment readable roles and a preview of stat changes. Slots are weapon, offhand, head, body, legs, boots, two ring slots, and amulet. Example tradeoffs include Iron Sword for damage, Oak Buckler for defense, Mystic Robe for INT, Trail Boots for speed, and Frost Ring for ice/INT. Use original palette and equipment geometry in the portrait and character view wherever implemented. Provide inventory search or filters once the content warrants it.

## Loot, shop, crafting, and recovery

Use seeded drop pools and one-time quest rewards. The source has 24 inventory slots, stacks up to 99, and common through legendary gear plus mythic reward items. Starter draught heals 25, mana tonic restores 20, greater draught heals 60 before bonuses. Show quantity, slot, equipped status, rarity text, and stat changes. A full pack should leave earned rewards on the ground or in a claimable queue. When reloading, neither world loot nor its collected counterpart should be duplicated.

Mara stocks small healing draught, mana tonic, Rusty Sword, Oak Buckler, and Windrunner Boots in source. Example recipes: Rusty Sword + 15 gold → Iron Sword, Iron Sword + 20 gold → Emberblade, and two small draughts + 10 gold → a greater draught. Validate ingredients, capacity, affordability, and outputs together. Equip swaps, sales, purchases, crafting, and quest claims should succeed as a unit or preserve the prior state. Use item instance IDs to avoid selling or equipping the wrong copy.

On defeat, return the player to town at half HP and mana, retain 75% of gold, and transfer roughly half the unequipped pack into bounded shrine recovery. Restore recoverable items up to the available inventory space. The source shrine charges 10 gold when healing or mana is needed and costs zero when both are full. In the Quick build, verify that a player with insufficient gold can still resume a playable route. Hardcore mode, random affixes, salvage, and enchanting are optional design ideas for later.

## Expansion reference for Cinder Concord

The current Afterglow campaign uses unofficial Exandria fan content. For the Quick build, use original region, character, and lore names with the same structural roles. The names below identify the corresponding source content. The first three-floor arc opens this five-chapter campaign, adding fifteen floors in the desktop design.

| Chapter reference | Source landscape and story role | Source boss and mythic reward |
| --- | --- | --- |
| The Cinder Archive | Tal’Dorei, Emon and the Ashen Sierras. Scorched passes and a buried record of the seal-bearers. | Ember Warden / Cinderbrand |
| Echoes of Dunamancy | Wildemount, Menagerie Coast. Coastline and a beacon repeating a future battle. | Chronal Sentinel / Aeon Edge |
| The Shattered Moon | Marquet, Jrusar and the Hellcatch Valley. Red-glass desert and a fragment magnifying buried fears. | Ruidian Herald / Red Moon |
| The Last Beacon | Issylra, Amber Road. A sanctuary with a history of sheltering refugees. | Beacon-Keeper / Dawn Vow |
| The Cinder Concord | Shattered Teeth. Salt-dark islands, a cairn trail, and the ember’s source. | Living Calamity / Concordance |

Each chapter starts at the board, unlocks travel, and sends the player to a regional envoy before a marked dungeon entrance. Give each region its own terrain palette, main road, alternate trail, landmark relic, field find, themed enemies, and a three-floor site. Finish the boss to unlock the next region. Keep chapter completion, discoverable sites, reward claims, and travel progression in structured state. The arc ends with one persisted choice: seal the ember and close crossings, break it and accept the damage, or bind it to a volunteer company that shares responsibility.

Use ten recruitable original companions modeled on the source roles: terrain druid, ranger, precision specialist, wizard, monk, wildfire druid, protective fighter, support cleric, battle cleric, and shadow sorcerer. Chapter progression gates introductions. Meet the companion in the world, speak to them, then invite them. Up to three companions actively travel with the player. Additional recruits wait at camp. Allow swapping the active party in safe conditions. Followers should navigate around scenery and through doors, maintain usable spacing, and contribute in combat only from their actual map position and range. Healers respond to low HP. The source advances personal quests through active participation, with a bond goal of 12 and a one-time reward of 50 gold and 150 XP. Add companion-specific dialogue and personal-quest names as authored data.

## Visual and interface direction

Make the map the main surface. Use dark, varied stone in dungeons, warm pools of lantern light around doors and stairs, natural paths outdoors, and distinct silhouettes from the playable camera. The source renders projected 3D geometry into Canvas 2D: faceted rocks, trees, walls, steps, rugs, small props, rigged humanoids and creatures, portraits, contact shadows, telegraph sectors, projectiles, and damage cues. Use near-plane clipping, depth ordering, visibility culling, and screen-space labels; keep the viewport legible during orbit and close to walls. Reuse shapes, cap effects, and redraw expensive scenery only when necessary. High contrast and a distinct silhouette help actors stand out against the floor. Texture and surface variation can come from seeded color and geometry.

Keep HP, mana, XP, and gold easy to scan. Use clear equipped and selected states, item comparisons, ability tooltips, and a short contextual interaction message. Offer the World, Character, Inventory, Quests, and Log views as panels or tabs on the same save. Keep the log bounded and make combat telegraphs legible through shape and text as well as color. Use reduced-motion settings for flashes, movement effects, and camera easing. Keep gameplay feedback brief. Use semantic HTML for menus and controls, and make text readable in a narrow preview.

## Architecture and persistence

- **Definitions:** IDs and data for maps, terrain, classes, equipment, monsters, skills, recipes, quests, chapters, dialogue, and companions. Supply reference values in data tables. Add regions by adding definitions and supported generation rules.
- **Simulation:** Seeded map and gameplay RNG, typed commands, central combat and economy, pathfinding and fog. Check every command against current state, then return committed state and presentation events. A replay compares state across repeated runs of the same seed and command sequence.
- **Presentation:** Input and camera controllers, Canvas renderer, HUD and panels. Game state determines the visible map, actors, and available controls. Presentation-only settings may be saved separately. Pause when hidden and clean up listeners and frame callbacks on unmount.
- **Save model:** Save schema and content version, slot ID, revision, seed/RNG state, turn, avatar profile, stats, inventory instances, equipped items, cooldowns and effects, active map/floor, entities, opened gates, loot and discoveries, quests, campaign and companion progress, and bounded command history. Validate sizes, IDs, positions, and quantities before accepting saves or imports. Migrate older saves before play. The source content version is 11. A new Quick build can start its own version unless it implements Afterglow save import.
- **Storage adapter:** Try private per-user Quick key-value storage for persistent slots, then verify by reopening the app. Keep a last-good copy and serialize writes. Use revision checks to reject stale writes wherever the storage API supports safe conditional updates. If concurrent safe writes are unavailable, flag the limitation and design the prototype for one active editing tab. Validate before replacing a saved slot. Surface save failures in the HUD and allow recovery. The desktop has a dedicated save bridge, atomic writes, previous-good recovery, and 12 slots with 256 KiB per-save and 1 MiB aggregate caps. Its 3D widget has a localStorage fallback when the desktop bridge is absent. Use Quick’s storage interfaces for the browser port and keep the renderer independent of whichever store works. [AWS Quick app capabilities](https://docs.aws.amazon.com/quick/latest/userguide/what-you-can-build.html)

## Lessons from Afterglow and checks for the port

| Hurdle | What Afterglow did and what Quick should verify |
| --- | --- |
| Procedural maps can yield bad starts or unreachable exits | Connected rooms and corridors, checked stair connectivity, and kept a fallback. Later hidden walls and caches introduce special placement rules. Test at least 100 seeds with explicit exceptions for intentionally concealed content and verify that the mandatory route and reward remain reachable. |
| Fast inputs and animations can advance extra turns | Scoped input to the game, ignored repeat on discrete actions, separated animation from rule commits, and cleared held state on focus loss. Test held keys, switching panels, backgrounding, double clicks, and tab restore in Quick. |
| Flat tile visuals made the town difficult to read | Switched to darker varied stone, clearer roads and high-contrast actors. The later projected scene added physically shaped landmarks, contact shadows, and varied silhouettes. Verify depth ordering, contrast and legibility at both camera elevations and at preview size. |
| A pillar, wall, or distant follower could make a hit appear to come through geometry | The arena checks obstruction, height, and hit arc and routes around the pillar. Campaign companions act from their own positions and use room/range checks. Test corner pursuit, doorway traffic, rear misses, and line-of-sight breaks. |
| Players need usable feedback for locked or distant features | Added locked-door text and click-to-approach in the desktop campaign. In Quick, test adjacency, action routing from the correct focused panel, safe cancellation, and clear failure messages. |
| Layout saves and game saves have different lifecycles | The desktop added a separate game save store with revision tracking, atomic writes, size validation, migrations, and previous-good recovery. Port the behavior through a browser adapter and test corrupt data, reload, two tabs, and a failed write. |
| Shared campaign panels can accidentally show different saves | Afterglow linked World, Character, Inventory, Quests, and Log to the active save. The 3D campaign has its own save selection. Use one active session store per campaign in Quick and change selection for every panel together. |
| Service panels can regress after switching runs | Earlier Edge testing passed a merchant flow, but a later documented overworld smoke timed out reopening Mara’s shop on a second run. Test opening the shop twice across new game and reload. The later fix is unconfirmed. |
| Browser and desktop evidence cover different paths | Historical Edge smoke exercised the older widget with mocked IPC. End-to-end Electron verification for the expanded 3D campaign is open. Quick’s browser preview needs its own checks. |

The current checkout’s focused engine/save test run passed **15 of 19**. Four failed assertions covered ordinary floor-feature occupancy, town features expected to be wall tiles, sprint stopping at Mara’s position, and a v1 migration test expecting content version 4 while the implementation now reports 11. Investigate intended behavior and update the acceptance criteria using current requirements. These tests do not establish that every generated floor or the entire 3D campaign works. Quick’s canvas, pointer behavior, and storage remain to be verified in the work account.

## Follow-up prompts after the first working build

1. **Verify the prototype.** “Exercise create → town → shrine/merchant → quest → temple → combat → loot → return → reopen in the Quick preview. Fix issues in this loop before adding content. Report measured behavior and mention which actions you could verify.”
2. **Complete the first descent.** “Expand the temple to three connected seeded floors. Add the six baseline enemies, Hollow King phase change, gold/XP and mythic rewards, working inventory and shrine recovery. Verify seed connectivity, valid and invalid commands, and replay determinism.”
3. **Deepen character builds.** “Add all starter abilities, equipment comparison, configurable hotbar access, talent gates, level 10 specialization, mastery ranks and level 30 capstones. Check that the same definitions control both hotbar text and actual combat effects.”
4. **Build the regional campaign.** “Add five original regions and companions using the Cinder Concord reference. Implement and verify one chapter end to end first, then extend the same data-driven structure. Verify three-companion pathing and actual-position range, chapter gating, one-time rewards, and all three endings.”
5. **Add the arena and polish.** “Add Warden’s Landing as a replayable optional mode. Verify stamina, dodge, pillar occlusion, step height, telegraphs, reduced motion, and key cleanup when switching modes. Test rendering at a small preview size and on a representative work browser.”

## Afterglow source references

The mechanics and history above are drawn from the current workspace. The brief contains the relevant details for Quick and can travel on its own.

- rpg/descend-3d.js — real-time arena, perspective projection, rigs, collision, scenery, followers, combat effects, and portraits.
- rpg/widget.js — character creation, campaign controls, camera, shared panels, active save wiring, and desktop/browser adapters.
- rpg/engine.js and rpg/content.js — campaign simulation, procedural generation, enemy actions, progression and definitions.
- rpg/saves.cjs — validation, migration, save revisions, recovery, and storage limits.
- docs/games/DESCEND.md, docs/games/IMPLEMENTATION_STATE.md, docs/games/RENDERING.md, and log.md — original goals, milestones, visual direction, and recorded QA.
