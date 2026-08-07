# ZONE REWORK — The Dawnreach Plateau (legacy level 1–10 implementation)

> Superseded for current implementation by `PLATEAU_1_15_EXPANSION.md`. This
> document remains as the history and rationale for the first plateau rework.

Replaces the walled starting zone with a BOTW-style plateau. The player starts
on a high mesa, learns the game up there, then takes a switchback descent down
the cliff face into the lowland Emberwild. Inspirations: Great Plateau (BOTW),
Northshire→Elwynn flow and 1-15 pacing (WoW), guided tour + aetheryte moments
(FF14).

## Design pillars

1. **A safe high world with edges you can see over** — the plateau shows the
   burnt lowland below from its rim: the future is visible from the start.
2. **The descent is the rite of passage** — the way down is the quest. Small
   story beats on the switchbacks, not one door.
3. **Breadth over walls** — plateau ≈ Northshire + Elwynn footprint: town,
   logging hamlet, lake, burrow, forest. Two settlements, side content, secrets.

## Layout (units = meters; +z = south; north = -z = up on maps)

### 1. Dawnreach Plateau (levels 1–6) — elevation y≈18
Boundary (soft super-ellipse): covers z +25 … −260, x −165 … +165.
Cliff band: the outermost ~12m fall from 18 → 0 (steep, blocked to movement
except at the descent). From the rim you can see the Emberwild below.

- **Dawnshire Abbey** (south-center): open courtyard x∈[-24,24], z∈[-16,22]
  plus an enterable abbey centered at (−17,−21), reached by a short west spur,
  and an enterable inn centered at (17,−6). Sister Anna serves quests beside
  the abbey altar; Innkeeper Mae works inside the inn. Marshal Dain, vendor and
  trainer remain in the plaza. Player spawn (0, 10).
- **The Vale fields** (z −20 … −140): rolling green, pines, wolves. Main road
  north.
- **Lake Mira** (60, −60, r≈28): carved depression (bed y≈15.5), water at
  y≈16.4, **shrine islet** at center (stone pillars + warm glow) — side-quest
  explore target, BOTW-shrine moment. Creek drains the lake north along the
  west fields to the rim…
- **The Fall of Mira** (−30, −252): the creek pours off the plateau edge as a
  waterfall next to the descent entrance — the vista landmark.
- **Eastvale Logging Hamlet** (120, −150): timber lodge, 2 tents, campfire,
  log piles and Logger Mina. Breadcrumb travel target; gnawrat packs nearby.
- **Gnawrat Burrow** (100, −180): unchanged, Chief Whiskerfang.
- **Watch Post** (−20, −248): small wooden tower + brazier at the descent
  entrance. Watcher Torvald. Last quest hub on the plateau.

### 2. The Descent (levels 6–7) — the switchback ramp
Polyline (top→bottom): (−20,−252) → (−52,−268) → (−14,−284) → (−40,−300) →
(0,−316) at y≈0. Width ~5m, carved into the cliff; height follows a smooth
ramp along path arc-length (18 → 0). Cliff wall on one side, open drop with a
low stone parapet on the other.

Beats along the way:
- Top: Watcher Torvald + waterfall beside you.
- Mid: **broken merchant cart** (−14,−284) with Cragpaw Lookouts lurking.
- Bottom: **Rella's Camp** (0,−310): tent, campfire, Captain Rella (moved
  from the old gate). First lowland hub.

### 3. The Emberwild (levels 6–10)
Burnt forest + Karhold Keep (0,−480). Ember road starts at the descent bottom
(0,−316). A four-quest campaign now uses every lowland family and ends with
the Revenant rather than leaving levels 6–10 as an unstructured grind.

## Movement rules

- Crossing the cliff band is blocked in both directions except within ~4m of
  the descent road. Normal movement, mobs and gap closers all use the same
  swept World boundary check; there is no epsilon gap at the edge.
- No fall damage v1; you simply can't walk off. (Fall damage is a candidate
  fast-follow.)
- Lake Mira has a wadeable shelf and blocked deep water until swimming exists.
  The raised stepping stones are the readable, collision-safe route to the islet.

## Quest chain (reworked; same data shapes: kill/collect/talk/explore)

1. **A Threat Within** (lvl1) — Marshal Dain. Kill 4 Young Wolves.
2. **Wolf Pelts for the Abbey** (lvl2) — Marshal Dain. Collect 6 pelts.
3. **The Logger's Plight** (lvl3) — Marshal Dain → **Logger Mina** at Eastvale.
   Breadcrumb travel quest; teaches the first distant hub.
4. **Gnawrats in the Log Piles** (lvl3) — Mina. Kill 6 Gnawrat Scavengers.
5. **The Shrine in the Lake** (lvl3, SIDE quest) — Sister Anna. Explore the
   Lake Mira shrine islet. Reward: green trinket. (BOTW discovery beat.)
6. **Chief Whiskerfang** (lvl4) — Mina → Sister Anna. Burrow boss, four-way
   green weapon choice including the Ranger's Dawnreach Recurve.
7. **The Long Road Down** (lvl5) — Marshal Dain → **Watcher Torvald**.
8. **Ambush on the Switchbacks** (lvl6) — Torvald → Captain Rella. Kill 4
   Cragpaw Lookouts at the broken cart; the descent is the quest.
9. **Into the Emberwild** (lvl6) — Captain Rella. Find **Scout Vex**
   (−15,−330), scout Karhold Keep. Turn in at Rella.
10. **Embers on the Road** (lvl7) — Rella. Kill 6 neutral Ember Boars.
11. **Break the Warband** (lvl7) — Rella → Vex. Kill 6 Charred Gnolls.
12. **Silken Ash** (lvl8) — Vex. Kill 6 Ash Spiders.
13. **The Fall of Karhold** (lvl9) — Vex → Rella. Kill the lvl10 Revenant.

## Mobs

- Keep: youngWolf, valeWolf, gnawratScavenger, gnawratForager, whiskerfang,
  emberBoar, charredGnoll, ashSpider, karholdRevenant.
- NEW **cragpawLookout** (lvl6, hp 170, dmg 10–15, aggressive 7m): gnawrat
  model, slate-grey tint. 2 at (−14,−286) r4, 2 at (−38,−299) r4.
- emberBoar area shifts to (−40,−340) to clear the descent bottom.
- Young Wolves no longer drop Vale Wolf Pelts, and their eastern spawn moves
  clear of Lake Mira so the second quest introduces aggressive Vale Wolves.

## NPCs

- Keep courtyard five. Move Captain Rella to (0,−310). Scout Vex to (−15,−330).
- NEW **loggerMina** (120,−150, vendor-ish model, role quest).
- NEW **watcherTorvald** (−20,−246, guard model, role quest).

## Terrain function changes (heightfield.js — source of truth)

- `plateauY = 18`: `h += 18 * plateauMask(x,z)` where mask = smooth super-
  ellipse boundary with ~12m smoothstep falloff (the cliff band).
- Lake carve: `h -= depth * (1 − smoothstep(rim))` to bed 15.5; keep banks
  gentle. Creek unchanged visually but re-sourced from the lake's west shore.
- Descent ramp: nearest-point-on-polyline gives (dist, t). Where dist < 6:
  `h = lerp(h, 18*(1−t), smoothstep(6,2,dist))` — the road cuts through the
  cliff band smoothly; switchback turns slightly banked.
- Edge blocking: export `plateauEdgeDist(x,z)` and `descentDist(x,z)`;
  World.crossesCliff(from,to) = from inside & to outside & descentDist>4.
- Emberwild ruggedness unchanged (already z<−246 fades in — recheck blend vs
  new descent heights so the ramp doesn't get rugged noise).

## World.js changes

- DELETE wall + gatehouse + gate (and `gate` API). Game.collides drops the
  gate check; add crossesCliff check.
- New props: Lake Mira water disc (reuse creek water material), shrine islet
  (5 stone pillars, glow crystal, rubble, raised stepping slabs), Eastvale
  hamlet (timber lodge, 2 tents, campfire, log piles, stump stools), watch post (wooden tower, brazier,
  banner), broken cart + crates, Rella's camp (tent, fire, banner), waterfall:
  vertical scrolling water plane + lowland pool at y≈0.2.
- Dawnshire's abbey and inn use open doorway wall segments, furnished interiors
  and matching wall-hugging collision shells. The abbey moves west off the main
  road; the plaza road and both north/south fence exits remain unobstructed.
- The plateau creek ribbon is arc-sampled from the same path/profile as the
  heightfield. Its surface runs 16.4 → 16.25 (bed + 0.8), joining Lake Mira and
  the waterfall lip without a visible step; road crossings form shallow fords.
- Cliff band gets rock vertex-color (slope-based paint already does this) +
  scattered rock meshes on the rim for readability.
- Vista: from the rim, Emberwild visible below — fog density stays per-zone;
  make sure the shadow camera + sky follow still behave (setShadowTarget
  unchanged).

## Map/UI/test updates

- mapTerrain.js: labels move (abbey stays, add "Lake Mira", "The Descent",
  "Rella's Camp"; keep "Karhold Keep"/"The Emberwild"). No gate glyph; add
  waterfall tick. Colors: plateau greens unchanged; cliff band paints rock.
- Save: bump SAVE_KEY to `emberfall_save_v2` (old saves incompatible with the
  new chain — fresh start by design).
- questchain.mjs: validates the 12-main-quest campaign, side quest, real rim
  movement, descent traversal, lake spawns/route, respawn and persistence.
- playtest.mjs walk target unchanged (wolves still at (0,−70)).

## Review decisions implemented

1. The smoothed switchback stays at ≈13% maximum sampled grade.
2. Rim collision is exercised through actual keyboard movement, not only a
   direct collision call; the descent portal is tested separately.
3. Lake, plateau creek, falls and lowland creek use their own water surfaces.
4. Eastvale is promoted from camp to hamlet; Rella remains a frontier camp.
5. The plateau exits at level 6 and the Emberwild campaign reaches level 10.
6. The abbey and inn are navigable interiors, with wall, doorway, furniture and
   NPC interaction coverage in `scripts/interiorcheck.mjs`.
7. Water/bed continuity is regression-tested from Lake Mira to the falls lip.
