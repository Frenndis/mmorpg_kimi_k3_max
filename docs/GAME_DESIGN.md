# EMBERFALL — Game Design Document

A classic-era WoW-style MMORPG in React + Three.js. The feel: slow, deliberate,
dangerous. You start with nothing, kill wolves one at a time, loot gray furs,
ding level 2, and feel every inch of growth.

## Pillars

1. **Slow burn progression** — every level matters, every green drop is a win.
2. **A world with edges** — the starting zone is a safe plateau, knowable,
   with the burnt lowland visible from its rim. The descent is the promise.
3. **Classic combat rhythm** — auto-attack + a small spell kit, GCD, mana,
   pulling one mob at a time, eating/drinking to recover. Selection is separate
   from attack orders: LMB and Tab select only; RMB on a live enemy, F, or an
   accepted offensive ability starts auto-attack.
4. **Readable stylized graphics** — low-poly + vertex-color + baked-style
   lighting, bloom, fog. Detail through layering, not polygon count.
   (See docs/THREEJS_DETAIL_TECHNIQUES.md)

## The World

### Zone 1: The Dawnreach Plateau (starting region, levels 1–15)
A broad multi-biome mesa whose terraces range from low wet basins to exposed
highlands. Its rim overlooks the burnt lowland: the future is visible from the
start, but the descent is the earned finale of the opening campaign. The full
spatial, quest and balance contract lives in `PLATEAU_1_15_EXPANSION.md`.
Contains:
- **Dawnshire Abbey** (starting town, south-center): the enterable abbey sits
  west of the main road with Sister Anna at its altar; the enterable inn sits
  east of the plaza with Innkeeper Mae inside. Marshal Dain, vendor and trainer
  remain in the open courtyard. Player spawn (0, 10).
- **Dawnmeadow, Mistwood, Amberstep, Gloamfen, Sunscar and Crownspire**:
  connected biomes with distinct elevation, palette, ecology and level bands.
- **Lake Mira**: lake with a shrine islet (side quest, stepping stones) —
  the BOTW discovery beat.
- **Eastvale Logging Hamlet**: lodge, tents, mill yard and Logger Mina;
  gnawrat fields surround its timber road.
- **Gnawrat Burrow**: Chief Whiskerfang (first green weapon).
- **The Fall of Mira**: the creek pours off the rim beside the descent.
- **Watch Post**: Watcher Torvald at the top of the descent.

### The Descent (level 15–16)
A switchback ramp carved into the cliff face (Crownspire → lowland over
~150m, with a controlled carriageway grade).
Beats: watch post + waterfall at the top, a broken merchant cart with Cragpaw
Lookouts mid-way, Rella's Camp at the bottom (respawn bind). The cliff band is
blocked to movement everywhere except the descent.

### Zone 2: The Emberwild (outer world, levels 16–20)
Reached by walking the Descent. Burned-orange forest, tougher mobs (Ember
Boar, Charred Gnoll, Ash Spider), the ruins of **Karhold Keep** with the
first "dungeon-lite" boss. Five quests carry the player from Rella's Camp
through the neutral boars, gnoll warband and spider hollow to the Revenant.
See `PLATEAU_1_15_EXPANSION.md` for the complete route into this region.

### Mob density and placement contract

Mob spawn areas are ordered data. Their counts and the derived ids
`${areaIndex}_${i}` are stable network/content contracts; new spacing work must
not reorder the array or silently change a count. At startup, each area creates
deterministic per-mob anchors with a golden-angle/low-discrepancy sampler and
deterministic rejection against the World walkability contract. Anchors leave
room for their local wander radius, stay in the authored zone, and avoid roads,
water, town, NPC pads and landmark/obstacle clearances. Boss arenas and the
intentional Descent pairs may opt into their authored exceptions.

Open-fauna areas target roughly 9–12m between anchors. Young Wolves use at least
12m anchors and a 3m local wander radius, giving a theoretical centre-to-centre
floor of 6m (`minSeparation - 2 * wanderRadius`) while keeping both starter
groups reachable from the opening quest. A mob chooses wander targets around its
own `spawnPos`, not around the shared area centre; every target is rechecked by
World for area/zone, height, obstacles, blocked terrain and water. Target
selection happens only when a new destination is chosen, so there is no
per-frame all-mob separation scan.

## Classes (pick at character creation)

| Class   | Resource | Fantasy        | Kit (level-learned) |
|---------|----------|----------------|---------------------|
| Warrior | Rage     | Sword & board  | Strike (1), Heroic Slash (2), Charge (4), Rend (6), Shield Wall (8) |
| Mage    | Mana     | Glass cannon   | Firebolt (1), Frost Nova (3), Arcane Missiles (5), Pyroblast (7), Blink (9) |
| Priest  | Mana     | Healer/smite   | Smite (1), Heal (2), Shadow Word: Pain (4), Renew (6), Shield (8) |
| Ranger  | Focus    | Bow + pet      | Arrow Shot (1), Serpent Sting (2), Concussive Shot (4), Mend Pet (6) |

- Talents unlock at level 10: 3 tiers per class, 2 choices per tier
  (simple % modifiers / ability augments — classic talent feel).

### The Ranger

An agility class that fights at 25 yards with a wolf pup at its heel. Starts with
a **Worn Hunting Bow** (5 dmg, 2.6 speed, +1 Agility) — same damage bracket as the
Warrior's Worn Shortsword, traded across a slower swing for reach.

**Focus** is mana wearing a different name: identical pool, identical spirit
regen, identical drinking. Only the label on the bar changes
(`CLASSES.ranger.resourceLabel`), so nothing in the resource pipeline forks.

**Ranged auto-attack.** Reach comes off the *weapon*, not the class:
`ITEM_TEMPLATES.huntingBow.ranged === true` is the only thing that switches a
player from a 3y swing to a 25y shot, so no melee weapon and no melee class can
ever take the ranged path.

Equipment keeps the bow in the canonical `ranged` slot and melee weapons in
`mainHand`. The Ranger's auto-attack and ranged weapon-scaling abilities read
only `ranged`; other classes read `mainHand` for auto-attacks and melee weapon
multipliers. A Ranger without a ranged weapon has no implicit melee fallback.

| | Melee auto-attack | Ranged auto-attack |
|---|---|---|
| Reach | 3y | 25y |
| Minimum range | — | — (the bow fires from contact through 25y; **no melee fallback**) |
| Damage lands | 350ms impact frame of the swing (`_pendingSwing`) | when the arrow arrives (`onHit`) |
| Attack table | one roll on the impact frame | one roll **at release** — the arrow is already fated when it leaves the string |

The arrow is the existing `SpellFX.fireProjectile` with the neutral `physical`
school, tracking the target so a moving mob still gets hit.

Arrow Shot, Serpent Sting and Concussive Shot are bow abilities (`ranged: true`):
they fly as arrows from contact through 25y and resolve on arrival. Concussive
Shot's 1.5s stun applies with its damage — a shot that misses does not stun.
Serpent Sting is a weapon-scaling DoT that reuses the `shadow` school for its
venom colour (there is no nature school; school is cosmetic — mob damage math
ignores it).

**Talents** (tier 3 / tier 2 / tier 1, one point per level from 10, as every class):

| Tier | Choice A | Choice B |
|------|----------|----------|
| I | Lead Shot — Arrow Shot +15% damage | Lightning Reflexes — +10% Agility |
| II | Deadly Aim — +5% crit | Pack Leader — pet damage +20% |
| III | Quiver — ranged swings 0.3s faster | Improved Serpent Sting — +1 tick |

### Companion templates and the wolf pup

`src/game/data/pets.js` defines `PET_TEMPLATES`, and a class references a
template by id (`CLASSES.ranger.pet = 'wolfPup'`). `src/game/entities/Pet.js`
resolves that data generically, so another class can gain a companion by
referencing a template without a class-specific mechanic. Companions remain
local-only and deliberately small so no existing system has to learn about
them:

- **Follows** at 2.5m, runs to catch up past 4m (hysteresis, so a strafing owner
  never makes it jitter), **teleports** to the owner's side past 30m or after 3
  seconds of trying to move and going nowhere. It can be blocked, never stuck.
- **Commands** (pet frame, under the player frame): **Attack** pins the pup on
  the current target — even one you haven't swung at yet; **Follow** recalls it
  and leaves it *passive* until the next Attack order. The frame shows the
  pup's health and its state (following / reviving).
- **Fights** whatever the owner is fighting: it engages while `autoAttack` is on
  against a live hostile target, which the sim turns on for a right-click pull,
  F, and any accepted offensive ability. LMB and Tab never pull or attack. Bites
  every 2.0s with a mean attack damage equal to 60% of the owner's mean weapon
  swing, then applies the existing ±10% combat variation and the shared physical
  attack table using the pet's synchronized level and crit. Pack Leader's +20%
  modifier is applied exactly once to that result.
- Its bites are **credited to the owner**. That is what keeps `Mob.js` untouched:
  a mob the pet kills still grants XP and loot, and mob AI keeps chasing the
  player it already knows about. **Mobs never retarget the pet.**
- **Untargetable**: no `userData` id and no click proxy, so Tab-targeting and
  the click raycast cannot see it. It has no nameplate.
- **Stats** are explicit in the template: max HP is 40% of the owner's max HP,
  mean attack damage is 60% of the owner's mean weapon swing, armor is 35% of
  the owner's armor, and crit is 100% of the owner's crit. Its level follows
  the owner. `refreshStats()` recalculates after level, equipment, or talent
  changes while preserving the current HP percentage; a dead companion remains
  at 0 HP.
- *Nothing currently damages a pet* — mobs only ever swing at the player — so
  the pool is future-proofing, and **Mend Pet on a healthy pup is a wasted cast**
  (overheal is a no-op) exactly like any other overheal. Death (0 HP) despawns
  it and it returns at full health after 8s beside the owner; releasing after
  your own death brings it back with you.
- **Not synced in multiplayer.** A remote Ranger renders as a Ranger (hood,
  green leather, quiver) but their pet does not exist on your client. The server
  only ever knew about classes, and it still only knows about classes.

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

Every mob template carries a `family` (`youngwolf`, `valewolf`, `gnawrat`,
`boar`, `gnoll`, `spider`, `revenant`). Families are per-pack on purpose:
Young Wolves and Vale Wolves never cross-assist, so the starter meadow can be
dense without chain pulls cascading into the next camp. When a mob aggros —
from proximity *or* from being struck — it shouts once: idle, living,
same-family mobs **within 8m** join, capped at **2 assists per pulse** (one
bad pull is at most a 3-mob fight; 8m ≈ WoW's beast assist range). Chief
Whiskerfang is in the `gnawrat` family, so pulling the foragers next to his
burrow can bring the chief with them.

Young Wolves are **neutral** (Northshire-style yellow): the level-1 kill
target never swings first and pulls strictly solo — packs learn to bite back
one tier later, with the Vale Wolves.

- The shout does not chain: pulled mobs come, but they do not shout in turn.
  One bad pull is a fight, not a camp wipe.
- The `aggro` bark plays once for the pull, not once per mob that answers.
- Pulled mobs leash on the normal rules from wherever they were standing.
- **Neutral** mobs (`neutral: true`) never proximity-aggro and never answer or
  send a shout. They fight back when struck and nothing else. The **Ember Boar**
  is the roster's neutral: the first thing below the plateau that will let you walk
  right past it, and the lesson that "it did not attack me" is a choice you make.

## Progression

- XP curve: `xpToNext = 40 * level^2 + 120 * level` (classic-ish slow).
- Kill XP: mob level vs player level, grey mobs give 0.
- Stats: Strength, Agility, Intellect, Stamina, Spirit. Items roll stats by
  slot + rarity.
- Rarity colors: Poor gray, Common white, Uncommon green, Rare blue,
  Epic purple (rare world drops).

## Quests (starting chain — plateau flow)

The 20-quest main spine crosses every plateau biome before the descent:

1. **Dawnmeadow (1–5):** A Threat Within → Wolf Pelts → The Logger's
   Plight → Gnawrats in the Log Piles → Chief Whiskerfang.
2. **Lake Mira and Mistwood (5–7):** Mira's Warning → The Mistwood Trail →
   Roots in the Mist.
3. **Amberstep (7–10):** The Amberstep Signal → Talons on the Rise → Shards
   of the Beacon.
4. **Sunscar and Gloamfen (10–13):** Road to Sunscar → Echoes of Sunscar →
   The Sentinel Below → Gloamward → Lights in the Fen.
5. **Crownspire (13–15):** Crownward Bound → Storm at Crownwatch → Warden
   of the Peak → The Long Road Down.

Six optional discoveries branch from that spine: The Shrine in the Lake, A Map
from Above, Mirebloom Remedy, Stones That Remember, The Lost Patrol and The
Crown's View. The descent/Emberwild continuation is Ambush on the Switchbacks →
Into the Emberwild → Embers on the Road → Break the Warband → Silken Ash → The
Fall of Karhold. Exact objectives, rewards and level bands are maintained in
`PLATEAU_1_15_EXPANSION.md` and `src/game/data/quests.js`.

## Systems checklist

- Third-person camera (orbit + collision), WASD + mouse-look, space jump. Combat
  auto-facing is visual-only and cannot turn the camera; A/D and RMB steering
  retain the camera weld. Movement outside combat keeps the normal recentering.
- Tab-target / click-target, unit frames, enemy nameplates, and explicit FFXIV-
  style lock-on via Numpad 5 or the target-frame button. Lock-on eases in/out,
  keeps a live hostile target in the central safe zone, and cancels on toggle,
  Escape/clear, target change, death/disappearance, or real camera drag.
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
