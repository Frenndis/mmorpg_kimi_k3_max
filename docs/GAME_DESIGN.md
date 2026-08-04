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

## Combat depth

### The hit table (single roll)

Every melee swing resolves with **one** uniform roll, walked in order
`miss → crit → hit` (classic single-roll table — crit eats into the hit band, it
is never a second coin flip). Constants live in `src/game/systems/hitTable.js`:

| Band | Formula |
|------|---------|
| Miss | `5% + 1.5%` per level the **target** is above the attacker, capped at `30%` |
| Crit | attacker's crit stat `− 1%` per level the target is above, floored at `0` |
| Hit  | whatever is left |

Attacking *down* a level never helps: the level gap floors at 0, so a level 10
still misses a level 1 five percent of the time and keeps its full crit.

- Applies to: player auto-attacks and melee instants (Strike, Heroic Slash — any
  spell whose damage is a weapon multiplier), and every mob swing.
- A miss shows a grey **Miss** over the victim, deals no damage, and gives the
  player no swing rage — but it still pulls. Threat comes from the attempt.
- Mobs have no crit stat yet, so their crit band is empty. Their swings roll
  miss first, and a swing that gets past the table can still be **dodged**
  (dodge stays a separate player-side stat, exactly as before).
- **Casted and ranged spells always hit.** Classic runs spell hit off a separate
  table with its own resist mechanics; that is deliberately out of scope for now.

### Mob families, social aggro, disposition

Every mob template carries a `family` (`wolf`, `gnawrat`, `boar`, `gnoll`,
`spider`, `revenant`). When a mob aggros — from proximity *or* from being struck
— it shouts once: idle, living, same-family mobs **within 15m** join the fight on
the same target. Chief Whiskerfang is in the `gnawrat` family, so pulling the
foragers next to his burrow can bring the chief with them.

- The shout does not chain: pulled mobs come, but they do not shout in turn.
  One bad pull is a fight, not a camp wipe.
- The `aggro` bark plays once for the pull, not once per mob that answers.
- Pulled mobs leash on the normal rules from wherever they were standing.
- **Neutral** mobs (`neutral: true`) never proximity-aggro and never answer or
  send a shout. They fight back when struck and nothing else. The **Ember Boar**
  is the roster's neutral: the first thing beyond the gate that will let you walk
  right past it, and the lesson that "it did not attack me" is a choice you make.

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
