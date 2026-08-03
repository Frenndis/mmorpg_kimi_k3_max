# AGENTS.md — Emberfall

A WoW-classic-style MMORPG: React 19 + Three.js + zustand client, Node ws server.
All art/audio procedural — no asset files.

## Commands

- `npm run dev` — Vite dev server (client)
- `npm run server` — multiplayer realm (ws, port 8791; PORT env overrides)
- `npm run build` — production build (must pass before finishing any change)
- `node scripts/playtest.mjs` — headless Playwright playtest (boots both servers,
  creates a character, fights, screenshots to `shots/`)

## Architecture

- `src/game/` — the sim (plain JS, no React). `Game.js` is the orchestrator and
  the only file that wires systems together.
- `src/state/store.js` — zustand store. Sim writes; React reads. UI intents call
  methods on the Game singleton (`getGame()`), never the reverse.
- `src/ui/` — React HUD/windows. Reuse `src/ui/primitives.jsx` (Panel/Bar/GameButton)
  and the style tokens in `ui.css`.
- `src/game/data/` — all content as data: classes/spells/talents, items, mobs,
  quests. Add content here, not in systems code.
- `server/index.js` — authoritative only for roster, chat, mob HP/respawn.
  Movement/AI are client-simulated (co-op trust model). Shares `src/game/data/mobs.js`.

## Conventions

- Graphics follow `docs/THREEJS_DETAIL_TECHNIQUES.md`: toon materials via
  `src/game/engine/materials.js` helpers (`toon`, `flat`, canvas textures).
  No external textures/models.
- Models are procedural primitive hierarchies (`src/game/entities/models.js`) with
  the ModelInstance API: `{ group, height, socket, animate(state, dt, t), setDead, dispose }`.
  Feet at origin, faces +Z at `rotation.y = 0`.
- The World API (`src/game/world/World.js`) is the contract for terrain height,
  obstacles, zones, and the gate — never raycast terrain manually elsewhere.
- Keep mob ids as `${areaIndex}_${i}` (server and client must agree).
- Balance/content changes go in `docs/GAME_DESIGN.md` first when they change the design.
