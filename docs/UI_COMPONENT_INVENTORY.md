# Emberline UI Component Inventory

Audit of every file currently under `src/ui/` at baseline
`89c338852040cce3d01ec4c6f81fbb36170aec7f`.

The rework is a presentation specification. “Preserve” means retain the
current authority boundary and behavior while changing chrome/layout only.
“Adjust” means a planned presentation or accessibility change; it does not
authorize implementation in this documentation-only branch.

## 1. Inventory rules

- React components read `useStore` and call `getGame()`/existing Game or Player
  intents. They are never simulation authorities.
- Item facts come from `ITEM_TEMPLATES`, item instances, `RARITY`, and the
  current `statLines`/`itemIcon` helpers.
- Quest facts come from `QUESTS`, `dialog`, `quests`, and the existing progress
  arrays. No component may invent objective types, quest phases, or reward
  stats.
- Canvas renderers (`WorldMap`, `Minimap`, `mapTerrain`) stay procedural and
  keep their current canvas lifecycle.

## 2. Component inventory

| File | Current responsibility and source of truth | Existing intent / interaction | Emberline disposition |
|---|---|---|---|
| `ActionBar.jsx` | Ten action slots from `player.actionBar`; spell definitions from `SPELLS`; reads `cooldowns`, `gcdUntil`, current Player stats through `getGame()` | Slot click → `game.castSlot(i)`; hover → computed spell tooltip; F indicator is read-only | **Adjust chrome only. Preserve 10 slots, key labels, GCD/cooldown overlays, current-stat spell tooltip, and auto-attack semantics.** |
| `Bags.jsx` | 16 `player.bags` slots and `player.money`; item rendering via `itemIcon`, `rarityColor`, `ItemTooltip` | Click → `game.player.useItem(i)` + sync; hover → item tooltip | **Adjust layout. Preserve capacity, stack count, use/equip intent, and money.** |
| `CastBar.jsx` | `casting`, `castInterruptedAt`; rAF fill updates DOM refs | No direct user intent | **Adjust visual language only. Preserve cast timing and 250ms interruption flash.** |
| `CharacterSelect.jsx` | `Game.loadSave()`, `CLASSES`, name/class local state | Enter, Continue, Delete save; calls `onEnter` | **Adjust entry-screen chrome only. Preserve name validation, four data-defined classes, Continue, Delete, and duplicate-entry guard.** |
| `CharacterWindow.jsx` | `player.equipment`, `player.stats`, HP/resource, armor, crit, money | Equipped slot click → `game.player.unequip(slot)`; hover → item tooltip | **Adjust paper-doll layout. Preserve seven slots, Empty-slot labels, calculated stats, unequip intent, and no drag mode.** |
| `ChatBox.jsx` | `chat` array; local input state | Enter opens; Enter sends via `game.sendChat`; Escape/blur closes | **Adjust field-instrument shell only. Preserve 120-character input, channels, auto-scroll, keyboard behavior, and pointer re-enable.** |
| `DeathOverlay.jsx` | `player.dead` | Release Spirit → `game.releaseSpirit()` | **Preserve behavior; restyle only. It remains the highest-priority blocking layer.** |
| `DialogWindow.jsx` | `dialog`, `quests`, `QUESTS`, `ITEM_TEMPLATES`; local detail/chosen state | Accept → `game.acceptQuest`; Complete → `game.turnInQuest(qid, chosen)`; Back/Close local/store cleanup | **Primary structural adjustment. Move from centered panel to desktop interaction rail/narrow bottom sheet; replace name-only rewards with inspectable fixed/chooseOne flow; keep existing quest/Game contracts.** |
| `HelpWindow.jsx` | Static `CONTROLS` list that documents actual input contract | Close via `closeWindow('help')` | **Adjust panel layout only. Preserve actual controls; do not add undocumented actions.** |
| `HUD.jsx` | Composition root for Nameplates, HUD chrome, windows, notifications, death | Defines z-order and click-through layering | **Preserve as composition root and layer order; only update child placement contract when implementation begins.** |
| `ItemTooltip.jsx` | Item instance/template, `RARITY`, `statLines`, slot and price helpers | Pointer-through informational output | **Adjust containment/placement for rail reward inspection. Preserve item facts and no new gear score.** |
| `LootWindow.jsx` | `loot` with `mobId`, item instances, cursor x/y | `takeLoot(i)`, `takeAllLoot()`, close; panel measures and clamps | **Explicit preserve. Keep cursor anchor, frozen partial-loot position, viewport clamp, and loot intents.** |
| `MenuBar.jsx` | `windows`, `connected`, `playerCount` | Toggle ordinary windows | **Adjust shell/priority presentation only. Preserve window booleans, realm status, and labels/keys.** |
| `Minimap.jsx` | Procedural `baseTerrain`, live Game mobs/NPCs/remotes/quest markers, `zoneName` | Zoom buttons; M map button | **Explicit preserve. Keep north-up circular canvas, RAF renderer, zoom limits, markers, coordinates, and M link.** |
| `Nameplates.jsx` | `Game.getNameplates()` and direct DOM refs for projection/HP/class toggles | No pointer interaction; pointer-through | **Preserve renderer and click-through behavior. Restyle colors/frames only.** |
| `PetFrame.jsx` | `pet` read model: name, level, HP, dead/passive; existing commands | Attack → `game.petAttack`; Follow → `game.petFollow` | **Adjust frame styling only. Preserve absent-null behavior, following/reviving state, and two command intents.** |
| `PlayerFrame.jsx` | `player` name/level/class color/HP/resource/buffs/eating/drinking | Buffs are informational | **Adjust frame styling only. Preserve resource label (including Ranger Focus), current/max text, buff timers, and eating/drinking read.** |
| `QuestLog.jsx` | `quests`, `QUESTS`, `isQuestComplete` | Close via `closeWindow('quests')` | **Adjust hierarchy into Active/Ready/Completed views using local presentation state only; preserve live progress and completed entries.** |
| `QuestPing.jsx` | `questPings` from Game | No pointer interaction | **Preserve queue/expiry semantics; restyle notification to amber route marker.** |
| `QuestTracker.jsx` | Active `quests` and `QUESTS` objective progress | Pointer-through HUD list | **Adjust right-column typography; preserve active-only data, progress text, and rail priority.** |
| `TargetFrame.jsx` | `target`, `lockOn`, `CLASSES` color | Lock-on button → `game.toggleLockOn()` | **Adjust combat-anchor grouping only. Preserve target/dead/elite/hostile states and explicit lock-on.** |
| `TalentsWindow.jsx` | `player.talents`, `talentPoints`, level, `TALENTS` | Click available talent → `game.spendTalent(id)` | **Adjust tier cards only. Preserve level-10 gate, tier requirements supplied by Game, learned/available states, and no invented stats.** |
| `Toasts.jsx` | `toasts` with id/text/kind | No pointer interaction | **Preserve transient store-driven lifecycle; restyle kind tokens and priority placement.** |
| `VendorWindow.jsx` | `vendor`, `player`, `game.vendorStock()` and item helpers | Buy → `game.buyItem(id)`; sell → `game.sellItem(i)`; close vendor | **Adjust two-column shell/inspection containment. Preserve stock, price, money, quest-item restriction, and buy/sell intents.** |
| `WorldMap.jsx` | `windows.map`, `zoneName`, player level, live Game markers/remote players/NPCs | M/close; live canvas | **Explicit preserve. Keep atlas canvas, live markers, fixed north, region guide, coordinates, and world-map identity.** |
| `XpBar.jsx` | `player.level`, `xp`, `xpToNext` | Informational title | **Adjust token styling only. Preserve current/max XP wording and level read.** |
| `ZoneBanner.jsx` | `zoneName`, `zoneToast` | No pointer interaction | **Preserve key-based retrigger and zone transition semantics; restyle as map-coordinate announcement.** |
| `mapTerrain.js` | Procedural atlas/minimap raster helpers, `MAP`, world-to-map projection | Called by WorldMap/Minimap | **Explicit preserve. No external map asset or generic map widget.** |
| `primitives.jsx` | Shared `Panel`, `Bar`, `GameButton`, `Money` primitives | Pass-through presentation primitives | **Extend tokens/variants only if needed; reuse remains mandatory. Do not introduce a UI library.** |
| `ui.css` | Current global style tokens, layers, panel/window placement, responsive map rules | CSS controls pointer-through, z-order, breakpoints | **Primary styling surface for Emberline tokens and safe areas. Keep canvas/layer contracts; add no Edit Mode/dragging rules.** |
| `util.js` | `moneyParts`, `formatMoney`, `itemIcon`, `rarityColor`, `slotName`, `statLines` | Pure presentation helpers | **Preserve as item/money fact helpers. Reward preview must use these facts, not duplicate stat formatting.** |

## 3. Coverage cross-check

The current `src/ui/` file set is 31 files. The inventory above contains all
31 entries:

```text
ActionBar  Bags  CastBar  CharacterSelect  CharacterWindow  ChatBox
DeathOverlay  DialogWindow  HelpWindow  HUD  ItemTooltip  LootWindow
MenuBar  Minimap  Nameplates  PetFrame  PlayerFrame  QuestLog  QuestPing
QuestTracker  TargetFrame  TalentsWindow  Toasts  VendorWindow  WorldMap
XpBar  ZoneBanner  mapTerrain  primitives  ui.css  util
```

There is no `TrainerWindow.jsx`; the store's `trainer` field is documented as
an unrendered contract and is not filled with invented training data.

## 4. Cross-component contracts

### 4.1 Persistent HUD

`HUD.jsx` composes the persistent frames, ActionBar, CastBar, XP, ChatBox,
MenuBar, Minimap, QuestTracker and Nameplates. The new visual system may
change their grouping and CSS tokens, but it must retain the current
click-through root: the scene remains interactive where no UI control is
present.

### 4.2 Window layer

`LootWindow`, `VendorWindow`, `DialogWindow`, `QuestLog`, `Bags`,
`CharacterWindow`, `TalentsWindow`, `HelpWindow`, and `WorldMap` are still
ordinary React surfaces over the canvas. Loot/dialog/vendor priority is a
presentation rule; it is not permission to replace the store with a new
modal state machine.

### 4.3 Reward inspection

`DialogWindow` owns the local selected reward id. `ItemTooltip`, `util.js`,
`ITEM_TEMPLATES`, and `player.equipment` supply facts. Hover/focus/Info only
inspect. Select is the sole local selection transition. Complete calls the
existing Game intent once.

### 4.4 Safe-area ownership

`ui.css` owns panel rectangles and responsive media queries. The Game owns the
player/camera truth. If narrow-sheet framing needs projected player bounds,
the UI may request a read-only presentation helper from Game/CameraRig; React
must not access Three.js camera transforms as a second authority.

## 5. Explicit preservation checklist

- [x] Canvas lifecycle in `App.jsx` / `#game-canvas`.
- [x] `WorldMap.jsx` and `mapTerrain.js` atlas renderer.
- [x] `Minimap.jsx` live north-up renderer.
- [x] Cursor-anchored and viewport-clamped `LootWindow.jsx`.
- [x] GCD/cooldown/cast timing in `ActionBar.jsx`, `CastBar.jsx`, `Player.js`.
- [x] Zustand as read model; Game/Player as intent authority.
- [x] No Edit Mode or dragging.
- [x] No external UI library, font, asset, texture, audio or binary.
