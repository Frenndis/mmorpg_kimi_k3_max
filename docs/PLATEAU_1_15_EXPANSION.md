# Dawnreach Plateau 1–15 Expansion

## Product goal

Turn Dawnreach into a complete levels 1–15 opening region: a large, readable
mesa with several ecologically connected biomes, meaningful height changes,
long sightlines, optional discoveries, and a single simple story that naturally
ends at the descent. The player should repeatedly see future destinations from
high ground and understand how to reach them by following roads, rivers,
beacons, and settlement silhouettes.

The experience combines a classic MMO hub-and-breadcrumb structure with a
Great-Plateau-style promise: the whole playspace is visible early, but ridges,
water and danger make each route feel earned.

## World contract

- Playable world: `x = -285..285`, `z = 60..-1040`.
- Plateau rim: approximately `x = -260..260`, `z = 60..-700`, rounded corners.
- Descent: starts near `(-18,-680)`, crosses the cliff in switchbacks, and
  reaches the lowland near `(0,-820)`.
- Emberwild staging camp: `(0,-835)`; Karhold remains visible near `(0,-985)`.
- Dawnshire remains the spawn at `(0,10)`, on a town terrace near `y=24`.
- Ordinary roads should stay below roughly 18% grade. Steeper land is reserved
  for readable side slopes, cliffs, overlooks and ravines.
- The rim remains blocked outside the descent corridor. Water without a
  stepping-stone or ford route remains blocked.

## Biomes and vertical profile

### 1. Dawnmeadow — levels 1–4

Temperate grassland around Dawnshire, with farm clearings, broad roads and low
rolling terraces (`y≈23–27`). Lake Mira at `(80,-110)` forms a lower blue basin
(`water≈22.2`) that can be seen from the abbey road. This is the safest and most
legible biome. A sheltered green arm follows the lake road east to the Eastvale
logging hamlet and Whiskerfang burrow, previewing the Amberstep cliffs above it
without putting level-8 wildlife on the level-3 route.

### 2. Mistwood — levels 5–7

The western half of the central plateau (`x<20`, `z≈-140..-360`) rises into
pine-covered shelves (`y≈26–35`). Creek gullies and a high cartographer perch
create short vertical detours. Tree density increases away from roads and
clearings.

### 3. Amberstep Highlands — levels 7–10

The eastern center (`x>20`, `z≈-170..-410`) is a warm, wind-dried upland with
gold grass, exposed stone and stacked terraces (`y≈29–42`). Eastvale moves to
`(165,-220)`. A beacon on the high shelf near `(105,-345)` is visible across
Lake Mira and acts as the first major vertical destination.

### 4. Gloamfen — levels 11–13

A rain-catching western basin (`x<15`, `z≈-380..-590`) enclosed by the
Amberstep and Crownspire ridges. Its floor drops to `y≈19–24`; dark wet soil,
reeds, sparse deadwood and the widening creek distinguish it from Mistwood.
Raised banks and islands keep navigation readable without swimming.

### 5. Sunscar Expanse — levels 10–12

The southeastern rain shadow (`x>20`, `z≈-400..-590`) holds ochre rock,
fractured gullies and old beacon ruins (`y≈27–38`). Ravines run below high road
shelves, giving the player safe overlooks before they commit to combat.

### 6. Crownspire — levels 13–15

The exposed northern crown (`z≈-560..-700`) climbs through grey stone and
short alpine grass to `y≈35–48`. Crownwatch at `(-20,-650)` and the final
beacon/warden arena sit above the descent. The last approach should show both
the completed plateau behind the player and the Emberwild below.

Transitions are geographic, not hard seams: Mistwood drains into Gloamfen;
Amberstep shelters Sunscar from rain; both ridges converge at Crownspire; the
plateau creek ultimately reaches the falls beside the descent.

## Landmark and road hierarchy

Primary route:

`Dawnshire → Lake Mira → Eastvale → Amberstep Beacon → Sunscar Ruins →
Crownwatch → Descent`

Secondary loop:

`Lake Mira → Mistwood Grove → Cartographer Perch → Gloamfen → Crownwatch`

Every main hub needs a silhouette visible from at least one previous hub:
abbey tower, Eastvale smoke, Amberstep beacon, Sunscar monoliths, Crownwatch
tower. Roads are 7–9m wide near hubs and 5–7m in the wild. Fords, bridges and
switchbacks must be obvious before the player reaches them.

## Narrative: The Broken Dawnward

The plateau's old beacon chain, the Dawnward, once warned the settlements of
danger below. Its lights have gone dark from south to north. Wildlife is being
driven out of each biome, old stone guardians are waking, and storm energy has
gathered at Crownwatch. The player carries reports between isolated keepers,
restores the route one landmark at a time, and defeats the Stormbound Warden
that is trapping the final signal. Re-lighting Crownwatch does not magically
save the world; it simply makes the descent safe enough for scouts to use.

This keeps the stakes local and understandable: reconnect the plateau, learn
its people and paths, then earn permission to descend.

## Main quest spine

1. **A Threat Within** (1) — defend Dawnshire from Young Wolves.
2. **Wolf Pelts for the Abbey** (2) — meet the aggressive Vale Wolves.
3. **The Logger's Plight** (3) — breadcrumb to Eastvale.
4. **Gnawrats in the Log Piles** (3) — restore Eastvale's worksite.
5. **Chief Whiskerfang** (4–5) — first local boss and class weapon.
6. **Mira's Warning** (5) — inspect Lake Mira and report to the Mistwood guide.
7. **The Mistwood Trail** (6) — reach Ranger Thalia's western grove.
8. **Roots in the Mist** (6–7) — clear displaced Mist Stalkers.
9. **The Amberstep Signal** (7) — climb to the first Dawnward beacon.
10. **Talons on the Rise** (8) — secure the high terraces.
11. **Shards of the Beacon** (9) — recover charged stone from guardians.
12. **Road to Sunscar** (10) — breadcrumb to Archivist Orin.
13. **Echoes of Sunscar** (10) — visit three ruin sites, using the ravines.
14. **The Sentinel Below** (11) — defeat the Sunscar Sentinel.
15. **Gloamward** (12) — cross the low basin to Fenwarden Nara.
16. **Lights in the Fen** (12–13) — clear the creatures choking the waterway.
17. **Crownward Bound** (13) — climb from the basin to Crownwatch.
18. **Storm at Crownwatch** (14) — break the storm packs around the tower.
19. **Warden of the Peak** (15) — defeat the Stormbound Warden.
20. **The Long Road Down** (15) — report to Torvald and begin the descent.

The existing descent and Emberwild campaign moves after this spine: descent
content begins at level 16 and Karhold closes the current prototype around 20.

## Exploration side quests

- **The Shrine in the Lake** (4): existing Lake Mira stepping-stone discovery.
- **A Map from Above** (6): Cartographer Pell at an off-road Mistwood perch;
  reach a western vista and return.
- **Mirebloom Remedy** (8): Herbalist Cora on Gloamfen's southern bank;
  recover lumen sacs from bog creatures.
- **Stones That Remember** (10): Orin asks for three optional monolith visits.
- **The Lost Patrol** (12): find a scout stranded on a raised fen island.
- **The Crown's View** (14): discover the eastern Crownspire overlook.

Side-quest NPCs sit just outside the main road or are revealed by a landmark.
They provide useful XP and flavor but never gate the main chain.

## Content and balance contract

- Main-chain completion plus required kills should reach level 15 without
  grinding. Completing most side quests may put the player modestly ahead.
- Mob bands: 1–5 Dawnmeadow/Eastvale, 6–7 Mistwood, 8–10 Amberstep, 10–12
  Sunscar, 12–13 Gloamfen, 14–15 Crownspire, 16+ descent/Emberwild.
- Packs near narrow roads are solo or pairs. Wider clearings may use groups of
  three. Elites have readable arenas and no dense trash immediately beside them.
- Add level-appropriate rewards near levels 9, 12 and 15 so the class weapon
  from Whiskerfang does not carry the entire plateau.
- Preserve mob ids as `${areaIndex}_${i}` and keep server/client spawn ordering
  identical through the shared `SPAWN_AREAS` data.

## Validation gates

- Production build and lint pass.
- Full main chain reaches level 15 before the descent and persists after reload.
- Every biome has a zone name, map label, hostile level band and quest visit.
- Sampled primary road grades remain below 18%; biome centers differ in height
  by at least 8m and contain both lower basins and higher overlooks.
- Rim blocking and descent traversal still pass using real movement.
- Lake route, creek continuity, fords and deep-water rules remain valid.
- Atlas/minimap cover the expanded world and remain readable at 1280×720.
- Visual screenshots cover Dawnmeadow, Mistwood, Amberstep, Gloamfen,
  Sunscar, Crownspire and the top of the descent.
