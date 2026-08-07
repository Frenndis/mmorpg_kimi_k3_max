# Emberfall — Project Context

This document is the shortest reliable orientation for a new developer or an AI
assistant reading the repository for the first time. Read it together with
`README.md`, `AGENTS.md`, and `docs/GAME_DESIGN.md`.

## What this project is

Emberfall is a browser MMORPG inspired by the feel of WoW Classic. It is a
single-player-first client with an optional Node/WebSocket realm for co-op
play. The client simulates movement, AI, combat presentation, quests, loot, and
most progression locally. The realm is authoritative for the roster, chat,
mob HP/respawn, and basic multiplayer relay. This is an intentional trust model
for a small prototype, not an anti-cheat architecture.

The project uses no external art or audio assets. Characters, mobs, terrain,
effects, icons, and sound are procedural or generated in code.

## Technology and entry points

- React 19 renders the HUD and windows.
- Three.js renders the procedural world and entities.
- Zustand is the read model for React; the simulation writes to it.
- `src/game/Game.js` is the only simulation composition root.
- `server/index.js` is the Node/WebSocket realm.

Run locally in two terminals:

```bash
npm ci
npm run server        # ws://localhost:8791
npm run dev           # http://localhost:5173
```

The client can fall back to solo mode if the realm is unavailable. `PORT` can
override the realm port. The browser dev server accepts Vite's normal CLI
options, for example `npm run dev -- --port 5199`.

## Architecture map

```text
React UI (src/ui)  <-- reads -->  Zustand store (src/state/store.js)
                                       ^
                                       |
Game.js --> Player / Pet / Mob / NPC / Camera / World / effects
   |
   +--> data files: classes, items, mobs, pets, quests

Browser client <---- WebSocket ----> server/index.js
```

### Simulation

- `src/game/Game.js` owns the game singleton, input intents, targeting,
  combat activation, camera orchestration, spawns, store synchronization, and
  the update loop.
- `src/game/entities/Player.js` owns movement, stats, spells, auto-attack,
  equipment, talents, progression, and player-side combat resolution.
- `src/game/entities/Pet.js` owns the local companion lifecycle, follow/attack
  commands, data-driven stats, and pet attacks credited to its owner.
- `src/game/entities/Mob.js` owns local mob movement/AI, aggro, attacks, death,
  and respawn. Mob IDs must remain `${areaIndex}_${i}`.
- `src/game/world/World.js` is the contract for terrain height, walkability,
  obstacles, zones, and the gate. Other systems should use it instead of
  manually raycasting terrain.
- `src/game/engine/CameraRig.js` owns the absolute orbit camera, camera
  collision, voluntary-turn welding, and explicit lock-on.

### Content and UI

- `src/game/data/classes.js`: classes, spells, talents, and class references
  such as the Ranger's `wolfPup` companion template.
- `src/game/data/items.js`: item templates and equipment data.
- `src/game/data/mobs.js`: mob templates and spawn areas shared by client and
  realm.
- `src/game/data/pets.js`: reusable companion templates and movement/stat
  constants.
- `src/game/data/quests.js`: quests and campaign progression.
- `src/ui/`: HUD and windows. Reuse `src/ui/primitives.jsx` and tokens from
  `src/ui/ui.css`.

## Current integrated behavior

- LMB and Tab select only; they never start auto-attack, including after a
  previous target dies.
- RMB on a live hostile target and an accepted offensive spell start
  auto-attack. Rejected spells do not.
- F toggles auto-attack on a valid live hostile target.
- LMB orbits the camera. RMB steers. A/D turn unless RMB is held, and Q/E
  strafe. Combat auto-facing does not drag the normal camera.
- Numpad 5 is the explicit lock-on action. Selection and combat never enable
  lock-on, and a real manual camera drag breaks it.
- Ranger bows fire from contact through 25 yards. Charge keeps its six-yard
  minimum range through the generic spell contract.
- Ranger pets are data-driven by `PET_TEMPLATES`; the Wolf Pup follows owner
  level and recalculates HP, damage, armor, crit, equipment effects, and talents.
  Pets are local-only and remote players' pets are intentionally not synced.
- Spawn anchors are deterministic and separated before local wandering. Open
  fauna keeps its authored separation during spawn and wander.

## Contracts that must not drift

1. Keep mob IDs as `${areaIndex}_${i}` in both `Game.js` and `server/index.js`.
2. Keep `src/game/data/mobs.js` as the shared roster source for client and
   server.
3. Put new content in `src/game/data/`, not in systems code.
4. Preserve the `World` API for terrain and obstacle queries.
5. Preserve the procedural-art rule; do not add downloaded textures, models,
   sounds, or generated binary assets to the repository.
6. UI intents call the Game singleton. React components must not become the
   simulation authority.
7. Balance or design changes belong in `docs/GAME_DESIGN.md` as part of the
   same change.

## Verification

Required baseline checks:

```bash
npm run lint
npm run build
node scripts/contentcheck.mjs
node scripts/playtest.mjs
```

The integrated feature checks are:

```bash
node scripts/interactioncheck.mjs
node scripts/cameracheck.mjs
node scripts/rangercheck.mjs
node scripts/petcheck.mjs
node scripts/spawncheck.mjs
```

Playwright checks start local servers and may use ports 8791 and 5199. Run them
one at a time when diagnosing failures. The scripts write screenshots to
`shots/`, which is ignored by Git.

## How to investigate a change

Start with `AGENTS.md` for repository rules, then inspect the relevant data file
and system contract. For input/combat/camera work, read `Game.js`, `Input.js`,
`Player.js`, and `CameraRig.js` together. For pets, read `classes.js`,
`pets.js`, `Pet.js`, `Player.js`, and `PetFrame.jsx`. For spawns, read
`mobs.js`, `spawnPositions.js`, `Mob.js`, `World.js`, and `server/index.js`.
Run the narrow feature check first, then the full baseline and playtest.
