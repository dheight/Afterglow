# Implementation roadmap and acceptance gates

## 0 — Repository discovery
Inspect widget registry, lifecycle, preload/IPC, persistence, theme, input, build and tests. Record actual paths and baseline results. Agree on shared contracts and agent ownership. Gate: architecture fits existing host without regressions; dependency/license review complete.

## 1 — Playable vertical slice
Seeded dungeon, player movement, FOV, one enemy, melee, HP, loot, stairs, win/death/restart, keyboard/mouse, Canvas renderer, widget registration. Gate: playable end-to-end inside actual overlay; deterministic replay, reachable exit across at least 100 seeds, no illegal movement, no double turns, existing shortcuts work.

## 2 — Persistence and lifecycle
Atomic saves, backup/migrations, multiple saves, hide/resume, resize, close/reopen and pop-out. Gate: reload exact state/RNG, corrupted save recovery, no duplicate writer or input, no background rendering, layout settings preserved.

## 3 — Combat and content
Implement initial content target in DESCEND.md, inventory/equipment, spells/statuses, boss, merchant, progression, quest and death modes. Gate: complete three-floor run, deterministic combat, no negative resources or duplicate items, reachable quest objectives, meaningful build choices. Test economy and balance with seeded simulations; record outcomes and adjust.

## 4 — Presentation and synchronized views
Lighting, particles, animation, audio, theme integration, reduced motion, controller support, optional separate views. Gate: effects match simulation events; multiple views consistent; no input conflicts; measured performance and lifecycle targets or documented deviations.

## 5 — Persistent adventure
Overworld, towns, additional biomes, crafting, factions, quests, persistent map changes and optional roguelite unlocks. Gate: travel/save/reload across maps, quests resolve, death rules correct, content generation bounded.

## 6 — Release and reusable engine
Extract only proven reusable interfaces; document adding a second game, run full regression/build and manual smoke checks. Update README/state/log, license notices and release notes. No automatic publication. Gate: existing widgets and LIFX unaffected, package builds, evidence recorded, known limitations explicit.

## Test matrix
Unit: RNG, generation, FOV, movement, combat, status timing, inventory, economy, quests, migrations. Integration: command/event order, saves, multi-view ownership, widget lifecycle, input focus, theme changes, IPC validation. Property tests: map connectivity, resource bounds, item conservation, replay equivalence. UI/manual: resize/zoom, pop-out, hidden overlay, controller, reduced motion, glyph fallback, performance. Regression: run existing project suite unchanged; document pre-existing failures separately. Each phase requires tests and a state/log update; do not mark a phase complete based solely on mockups.
