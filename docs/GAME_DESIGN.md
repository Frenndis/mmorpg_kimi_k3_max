# EMBERFALL — Game Design Document

A classic-era WoW-style MMORPG in React + Three.js. The feel: slow, deliberate,
dangerous. You start with nothing, kill wolves one at a time, loot gray furs,
ding level 2, and feel every inch of growth.

## Pillars

1. **Slow burn progression** — every level matters, every green drop is a win.
2. **A world with edges** — the starting zone is safe, walled, knowable. The
   gate at its edge is a promise and a threat.
3. **Classic combat rhythm** — auto-attack + a small spell kit, GCD, mana,
   pulling one mob at a time, eating/drinking to recover.
4. **Readable stylized graphics** — low-poly + vertex-color + baked-style
   lighting, bloom, fog. Detail through layering, not polygon count.
   (See docs/THREEJS_DETAIL_TECHNIQUES.md)

## The World

### Zone 1: Dawnshire Vale (starting zone, levels 1–6)
A walled valley. Contains:
- **Dawnshire Abbey** (starting town): quest givers, vendor, inn (rest area),
  trainer. Players spawn in the abbey courtyard.
- **The Vale**: rolling green hills, scattered pines, a creek. Mobs:
  - Young Wolf (lvl 1–2, passive-ish, low HP)
  - Vale Wolf (lvl 2–3, aggressive)
  - Gnawrat Scavenger (lvl 3–4, kobold-like, camps around a burrow)
- **Gnawrat Burrow** (mini-camp, lvl 4–5): Gnawrat Foragers + Boss: "Chief
  Whiskerfang" (lvl 5 elite-ish, drops guaranteed green).

### Zone 2: The Emberwild (outer world, levels 5–10+)
Reached through the **North Gate** after the quest chain. Burned-orange forest,
tougher mobs (Ember Boar, Charred Gnoll, Ash Spider), the ruins of
**Karhold Keep** with the first "dungeon-lite" boss. Designed as the hook that
pulls the player out — quests send you through the gate.

## Classes (pick at character creation)

| Class   | Resource | Fantasy        | Kit (level-learned) |
|---------|----------|----------------|---------------------|
| Warrior | Rage     | Sword & board  | Strike (1), Heroic Slash (2), Charge (4), Rend (6), Shield Wall (8) |
| Mage    | Mana     | Glass cannon   | Firebolt (1), Frost Nova (3), Arcane Missiles (5), Pyroblast (7), Blink (9) |
| Priest  | Mana     | Healer/smite   | Smite (1), Heal (2), Shadow Word: Pain (4), Renew (6), Shield (8) |

- Talents unlock at level 10: 3 tiers per class, 2 choices per tier
  (simple % modifiers / ability augments — classic talent feel).

## Progression

- XP curve: `xpToNext = 40 * level^2 + 120 * level` (classic-ish slow).
- Kill XP: mob level vs player level, grey mobs give 0.
- Stats: Strength, Agility, Intellect, Stamina, Spirit. Items roll stats by
  slot + rarity.
- Rarity colors: Poor gray, Common white, Uncommon green, Rare blue,
  Epic purple (rare world drops).

## Quests (starting chain — Northshire-style)

1. **"A Threat Within"** — Kill 4 Young Wolves. (Quest giver: Marshal Dain, Abbey)
2. **"Wolf Pelts for the Abbey"** — Collect 6 Vale Wolf Pelts.
3. **"The Gnawrat Problem"** — Kill 6 Gnawrat Scavengers.
4. **"Chief Whiskerfang"** — Slay the chief in the burrow. Reward: green weapon.
5. **"Report to the Gate"** — Talk to Captain Rella at the North Gate.
   → opens the gate, breadcrumb into the Emberwild.
6. **"Into the Emberwild"** — Scout Karhold Keep (exploration quest, outer zone).

## Systems checklist

- Third-person camera (orbit + collision), WASD + mouse-look, space jump.
- Tab-target / click-target, unit frames, enemy nameplates.
- Auto-attack swing timer, GCD 1.5s, cast bars, cooldowns, mana/rage regen.
- Loot window, bags (16 slots), equip/unequip, character sheet, vendor buy/sell.
- Combat text (floating damage numbers), XP bar, ding effect + level-up flash.
- Rest XP in the inn, death → ghost run back to corpse (or simple respawn at
  graveyard with durability-free penalty).
- Procedural audio: Web Audio ambient music per zone, combat sting, SFX
  (swing, hit, loot, ding, quest complete).
- Multiplayer: Node ws server, authoritative mob health/respawn, player
  position/animation sync, zone-wide chat, /who.

## Tech

- Client: React 19 + Three.js + zustand (Vite).
- Server: Node + ws + express (`server/index.js`), `npm run server`.
- All geometry procedural (no external assets); textures via canvas painting.
- Graphics per docs/THREEJS_DETAIL_TECHNIQUES.md.
