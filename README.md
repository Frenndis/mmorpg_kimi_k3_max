# EMBERFALL — A Classic Realm

A WoW-classic-style MMORPG in the browser: React 19 + Three.js + zustand client,
Node ws multiplayer server. All art and audio are procedural — zero asset files.

## Run it

```bash
npm install
npm run server   # multiplayer realm on ws://localhost:8791 (optional but recommended)
npm run dev      # client on http://localhost:5173
```

Open the URL in multiple browser windows to play together. If the server isn't
running, the game falls back to solo mode automatically. **Progress saves
automatically to your browser** — use "Continue" on the character screen.

## Tests (headless, Playwright)

```bash
node scripts/playtest.mjs      # UI walkthrough: create, walk, fight, loot, quest accept, windows
node scripts/contentcheck.mjs  # quest/item/mob references and level 1-15 XP contract
node scripts/geographycheck.mjs # biomes, relief, roads, rim, descent and water continuity
node scripts/questchain.mjs    # full data-driven campaign through level 20 + save/reload
node scripts/biomevisual.mjs   # visual tour of six biomes, descent and expanded atlas
node scripts/multiplayer.mjs   # 9 assertions: two clients, move relay, chat dedup, shared mob HP
```

## The game

- Pick Warrior, Mage, or Priest. Spawn in **Dawnshire Abbey**.
- A complete level 1–15 plateau campaign crosses six biomes, reconnects the
  Dawnward beacons and earns the descent into **The Emberwild** and Karhold.
- Classic combat: auto-attack, GCD, cast bars, mana/rage, eating/drinking.
- Loot with rarities (poor → epic), vendors, bags, equipment, talents at 10.
- See `docs/GAME_DESIGN.md` for the full design and
  `docs/THREEJS_DETAIL_TECHNIQUES.md` for the graphics techniques.
- See `docs/PROJECT_CONTEXT.md` for the architecture map, non-negotiable
  contracts, integrated systems, and an AI/developer orientation guide.

## Controls

| Key | Action |
|---|---|
| W / S | Move forward / backpedal |
| A / D | Turn left / right (camera follows behind) |
| Q / E | Strafe |
| Hold LMB | Look around (character stays put) |
| Hold RMB | Steer camera / character (A/D or Q/E strafe) |
| RMB click enemy | Target + auto-attack |
| RMB click NPC | Talk |
| Wheel | Zoom |
| Space | Jump |
| LMB / Tab | Select target only (never starts auto-attack) |
| F | Toggle auto-attack on a live hostile target |
| Numpad 5 | Toggle explicit target lock-on |
| 1–0 | Cast action bar spells |
| G | Interact / loot |
| B C L N M H | Bags / Character / Quests / Talents / Map / Help |
| Enter | Chat (`/who`, `/help`) |

## Multiplayer model

The server (`server/index.js`) is authoritative for the player roster, chat,
and mob HP/respawn. Movement and AI are client-simulated and relayed — a
deliberate co-op trust model, classic private-server style.
