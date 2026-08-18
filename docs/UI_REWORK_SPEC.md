# Emberline Field Interface

Product and technical specification for the Emberfall UI rework.

Status: proposed, documentation-only. This document does not authorize production-code changes by itself.

## 1. Product intent

Emberline is the field interface for an adventurer who is moving through a
cartographic world, not a collection of detached menus. It combines:

- the information hierarchy and low-noise grouping associated with FFXIV;
- the high-contrast, high-presence combat read of a modern WoW HUD;
- Emberfall's own visual vocabulary: surveyed map lines, blackened metal,
  amber enamel, and cyan instrument light.

The reference games are directional references only. Emberline must not copy
their assets, exact layouts, iconography, terminology, or panel silhouettes.
The interface should feel authored for Dawnreach Plateau and the Emberwild:
field instruments built from scorched metal, map paper, guild marks, and
glowing route indicators.

### 1.1 Outcomes

1. A player can identify health, resource, current target, and next combat
   action within 1 second at every supported desktop resolution.
2. A player can inspect every quest reward's name, rarity, slot, and available
   stats before selecting it.
3. A quest conversation never hides the player character or the central combat
   read; desktop conversations use a right interaction rail and narrow views
   use a bottom sheet.
4. The HUD remains readable over the procedural world without adding an asset
   pipeline, external font, UI library, or simulation authority.
5. Windows have predictable safe areas. Opening a window does not silently
   rebind controls, move the camera, or enable an edit/drag mode.

### 1.2 Non-goals for this phase

- No Edit Mode, draggable frames, saved layout profiles, or user-authored
  anchors.
- No threat meter, gear score, DPS meter, raid roles, transmog, cooldown
  prediction, or other values not present in the current simulation.
- No new class, item, quest, reward, pet, or combat rule.
- No replacement of the Three.js canvas, WorldMap atlas, Minimap renderer,
  cursor-anchored Loot window, GCD/cooldown timing, or Zustand read-model
  boundary.
- No generic UI framework or component library.

## 2. Current contract and source of truth

### 2.1 Authority boundary

The simulation in `src/game/` owns truth. React components read Zustand and
send user intent to the `Game` singleton. A UI component may own ephemeral
presentation state such as a hovered reward, focused card, open tooltip, tab,
scroll position, or uncommitted reward selection. It must not write combat,
quest, inventory, equipment, or camera truth directly.

The only allowed intent pattern is equivalent to the existing calls below:

| Intent | Simulation entry point | Resulting read model |
|---|---|---|
| Accept quest | `game.acceptQuest(qid)` | `quests`, `dialog`, toasts/chat |
| Complete quest | `game.turnInQuest(qid, chosenItemId)` | `quests`, `player`, `dialog`, toasts/chat |
| Take one/all loot | `game.takeLoot(index)`, `game.takeAllLoot()` | `loot`, `player.bags`, chat/toast |
| Use/equip bag item | `game.player.useItem(index)` | `player`, buffs, cast/resource feedback |
| Unequip | `game.player.unequip(slot)` | `player.equipment`, `player.bags`, stats |
| Buy/sell | `game.buyItem(id)`, `game.sellItem(index)` | `player.money`, `player.bags`, toast |
| Cast | `game.castSlot(index)` | `casting`, `cooldowns`, `gcdUntil`, target/combat |
| Pet order | `game.petAttack()`, `game.petFollow()` | `pet`, target/combat |
| Lock-on | `game.toggleLockOn()` | `lockOn`, camera state |
| Talent | `game.spendTalent(id)` | `player.talents`, points, stats |
| Chat | `game.sendChat(text)` | `chat` |

### 2.2 Store fields that may be presented

The rework must use only fields already synchronized or already exposed by the
store. Names below are the current shapes, not a proposal for a parallel data
model.

| Store slice | Existing fields relevant to UI |
|---|---|
| `player` | `name`, `cls`, `classDef.name/color/resource`, `level`, `xp`, `xpToNext`, `hp/maxHp`, `resource/maxResource/resourceName`, `stats`, `armor`, `crit`, `buffs`, `spells`, `actionBar`, `equipment`, `bags`, `money`, `talentPoints`, `talents`, `inCombat`, `dead`, `eating`, `drinking` |
| `target` | `id`, `name`, `level`, `hp/maxHp`, `hostile`, `elite`, `dead`, `cls` |
| `pet` | `templateId`, `name`, `level`, `hp/maxHp`, `attackDamage`, `armor`, `crit`, `cadence`, `stats`, `dead`, `passive` |
| `casting` | `spellId`, `name`, `icon`, `start`, `duration` |
| combat | `cooldowns`, `gcdUntil`, `lockOn`, `mobBars` |
| quest/world | `quests`, `questPings`, `zoneName`, `zoneToast` |
| interaction | `dialog`, `loot`, `vendor`, `trainer` |
| social/system | `chat`, `toasts`, `connected`, `playerCount`, `phase`, `windows` |

The current `trainer` store field has no trainer panel component. Emberline
does not invent a training data set; it remains an explicit follow-up if the
simulation gains a trainer contract.

### 2.3 Data that is safe to derive in presentation

`src/game/data/items.js` and existing UI helpers may derive:

- rarity name and color from `RARITY`;
- slot name from `slot`;
- item icon from the current procedural/emoji rule in `ui/util.js`;
- stat lines from `item.stats` and `item.consumable`;
- comparison against `player.equipment[item.slot]`;
- money denominations from the existing copper value.

Comparison is a presentation aid, not a new gear score. It must never imply a
universal "upgrade" when the simulation does not define one.

## 3. Emberline visual language

### 3.1 Material vocabulary

| Token role | Proposed value/range | Use |
|---|---|---|
| Charcoal field | `#080b10`–`#111820` | canvas-adjacent chrome and modal surfaces |
| Blackened metal | `#1a2025`–`#2a3035` | headers, frame plates, rivets, button bodies |
| Map parchment | `#c7b98d`–`#e4d4a6` | readable primary text and map surfaces only |
| Ember amber | `#e4ad4b`–`#ffd276` | quest, focus, selection, headings, progress accent |
| Instrument cyan | `#62dbe7`–`#a3f4f5` | player position, resource feedback, lock-on/camera affordance |
| Danger red | `#d94b43`–`#ff8a80` | hostile, error, death, interrupted cast |
| Recovery green | `#62d77b`–`#a9f0a8` | health gain, complete objective, successful loot |
| Muted steel | `#7f8b91`–`#aab4b6` | secondary labels and unavailable content |

These are token roles, not permission to add gradients everywhere. A panel
uses one surface, one edge, and at most one active accent. The existing
Georgia/Times/system serif stack remains the font source; no webfont is added.

### 3.2 Shape and graphic rules

- Use 1px or 2px blackened-metal edges, inset seams, and occasional rivet
  dots. Use contour-line or coordinate ticks only where they reinforce a map
  or field-instrument context.
- Use amber for quest affordances and the selected state; use cyan for player
  position, resource/camera instrumentation, and active navigation.
- Reserve red for hostile/error/death states. Do not use red as a general
  decorative accent.
- Keep icons as the current text/procedural glyph system unless a future
  product decision creates a procedural icon contract. Do not import an icon
  pack.
- A panel is a field instrument: title, status, body, action. Decorative
  marks may occupy no more than 8% of panel area and may not reduce a content
  column below its minimum width.

### 3.3 Hierarchy

1. **Immediate survival:** player health/resource, target health/hostility,
   cast/GCD and combat state.
2. **Immediate action:** action bar, pet commands, interaction action, loot.
3. **Navigation:** minimap, zone, tracked quests, map markers.
4. **Progression:** quest log, character/equipment, talents, bags.
5. **Context:** chat, help, vendor, notifications.

Within a panel, the hierarchy is title → current status → inspectable content
→ primary action → secondary action. Long descriptions and secondary metadata
never compete with the primary action.

## 4. Layout model and safe areas

The viewport is divided into non-draggable zones:

```text
┌────────────────────────────────────────────────────────────────┐
│ player + pet       stage / player-safe zone          minimap    │
│ target             stage / nameplates                 quest list│
│                                                                  │
│ chat                 notifications                     rail     │
│                    cast · XP · action bar                       │
└────────────────────────────────────────────────────────────────┘
```

The stage is the only area where the player character is allowed to remain
visually unobstructed. A desktop interaction rail consumes the far-right safe
column; it is not centered over the scene. On narrow viewports, the sheet is a
bottom action surface with a protected character band above it.

### 4.1 Desktop interaction rail

At `min-width: 1024px`, quest conversation uses a right rail:

```css
right: max(16px, 2vw);
top: clamp(96px, 14vh, 144px);
bottom: max(76px, 10vh);
width: var(--interaction-rail-width);
```

`--interaction-rail-width` is a bounded CSS token calibrated to the resolution
matrix below: 336px at 1280px, 352px at 1366px, 368px at 1440px, 400px at
1920px, 420px at 2560px/3440px, and 440px at 5120px. The implementation may
interpolate between these buckets but must not exceed 440px. The resulting
rectangle must satisfy the matrix within 1 CSS pixel at the acceptance
resolutions. The rail body scrolls; the title and action row remain visible. It
may sit above the quest tracker/map column, but its left edge may not enter the
protected stage column defined in ADR-UI-002.

The rail does not require the camera to rotate or the player to move. If a
future presentation helper is needed to keep a close-up character above the
rail, it must be a Game/CameraRig presentation intent, not a direct React
camera mutation.

### 4.2 Narrow bottom sheet

At `max-width: 1023px`, conversation uses a bottom sheet:

- left/right inset: 8px at 900px and below, 12px above 900px;
- bottom inset: 8px plus the mobile safe-area inset when available;
- maximum height: `42vh`, never more than 360px;
- body scrolls independently from the page;
- the top edge is the protected stage boundary;
- an interaction presentation check must keep the projected player silhouette
  fully above that boundary before the sheet is shown. If the current camera
  cannot provide the space, the Game/CameraRig presentation layer must frame
  the existing player; the sheet must not paint over the character.

The sheet uses a sticky header and sticky primary action row. It is not a
full-screen modal and does not introduce a dimmer that hides the world.

### 4.3 Window priority

Only one high-attention interaction surface may claim the interaction rail or
bottom-sheet slot at a time. Priority is:

1. death overlay;
2. loot;
3. vendor/dialog;
4. world map;
5. ordinary progression windows.

The existing `windows` booleans remain the read model for ordinary windows.
Open state must be closed through the existing `closeWindow`/Game paths. The
rework does not add a window manager framework.

## 5. Component behavior

### 5.1 Player, target, and pet frames

The frame cluster is the persistent combat anchor:

- player frame: name, level marker, health, current resource label/value,
  short buff icons/timers, and eating/drinking feedback;
- target frame: name, level, elite mark, health, dead state, hostile color and
  explicit lock-on control;
- pet frame: name/level, health, following/reviving state, Attack and Follow.

No frame introduces threat, target class fantasy, or unavailable pet stats. The
pet is absent when `pet === null`, as it is a local Ranger companion and remote
players' pets are not synced.

The player frame occupies the upper-left safe zone. Target remains adjacent to
it at desktop widths and drops below it when the cluster would exceed 34% of
the viewport width. At narrow widths the cluster becomes one vertical stack.

### 5.2 Action bar, cast bar, GCD, and XP

The action bar keeps ten slots, current key labels, spell glyphs, cooldown
overlays, GCD sweep, resource warning, and the `F` auto-attack indicator. The
cast bar stays above XP/action controls and keeps the red `Interrupted` state.
Tooltips continue to use current Player stats (`spellDamageRange`, cost,
cast time, cooldown, range, and existing description). The XP bar remains the
progression strip below combat actions.

The rework changes the chrome and grouping only. It does not change the 1.5s
GCD, cooldown timestamps, queueing, spell effects, or auto-attack semantics.

### 5.3 Navigation and field read

The Minimap stays top-right, north-up, circular, live, zoomable, and M-linked.
The WorldMap stays the atlas/canvas renderer and keeps its live markers,
coordinates, key, regions, and fixed north. QuestTracker remains a right-side
HUD list but yields to the interaction rail. Nameplates remain a canvas-world
overlay with direct DOM transforms and no click authority.

Chat remains bottom-left and click-through behavior remains intact. ZoneBanner,
QuestPing, Toasts, and DeathOverlay preserve their existing notification and
death semantics.

### 5.4 Progression and commerce windows

- Bags retain 16 slots, stack counts, money, item use/equip behavior and item
  tooltips.
- Character/equipment presents the canonical equipment slots (`head`, `neck`,
  `shoulders`, `back`, `chest`, `wrists`, `hands`, `waist`, `legs`, `feet`,
  `ring1`, `ring2`, `trinket1`, `trinket2`, `mainHand`, `offHand`, `ranged`)
  and current calculated attributes. Main Hand, Off Hand, and Ranged are shown
  as a distinct weapon row.
- Talents keep their three tiers, level-10 unlock and existing `spendTalent`
  intent.
- Quest Log separates active, complete-ready, and completed entries without
  inventing quest filters or pins.
- Vendor keeps current buy/sell stock, money and item inspection; no new
  price/discount system.
- Help keeps the actual keyboard/mouse contract in `HelpWindow.jsx`.
- Character Select keeps the current name/class/Continue/Delete flow and
  current four data-defined classes.

## 6. Quest interaction wireframe

### 6.1 Desktop: interaction rail

```text
scene remains visible; character-safe stage is left of this column

                                      ┌─ blackened metal rail ─────────┐
                                      │ MARSHAL DAIN              [×] │
                                      │ Dawnshire Abbey · conversation│
                                      ├────────────────────────────────┤
                                      │ "The Light keep you..."       │
                                      │                                │
                                      │ QUESTS                         │
                                      │  ! A Threat Within       L1    │
                                      │  ! Wolf Pelts...          L2    │
                                      │                                │
                                      │ [selected quest detail]       │
                                      │ A Threat Within          L1    │
                                      │ Wolves press in...             │
                                      │                                │
                                      │ OBJECTIVES                    │
                                      │ ○ Young Wolf slain     0/4    │
                                      │                                │
                                      │ REWARDS                       │
                                      │ [fixed reward card]            │
                                      │ [fixed reward card]            │
                                      │ [ Info ]                       │
                                      │                                │
                                      │                    [Accept]    │
                                      │                         [Back] │
                                      └────────────────────────────────┘
```

The list view and detail view share the rail; entering detail never opens a
second centered modal. `Back` returns to the offer list, `×` closes the
conversation, and `Accept` calls `game.acceptQuest(qid)`. For a complete quest,
the primary action becomes `Complete` and is disabled until a `chooseOne`
selection exists.

### 6.2 Narrow: bottom sheet

```text
┌────────────────────────────────────────────┐
│ player and world remain above this boundary │
│                                            │
├────────────────────────────────────────────┤  ← protected stage line
│ MARSHAL DAIN                         [×]   │
│ [offers] [detail]                          │
│ A Threat Within · L1                       │
│ objective 0/4                              │
│ reward cards: [Info] [Select]              │
│                               [Accept]     │
└────────────────────────────────────────────┘
```

The sheet contains a scroll region if content exceeds its maximum height. The
primary action is always reachable without scrolling. Touch targets are at
least 44×44 CSS pixels.

## 7. Required reward flow

This flow applies to fixed rewards and `rewards.chooseOne`. Current data has
`chooseOne` on `chiefWhiskerfang`, `shardsOfBeacon`, and `wardenOfPeak`; the
renderer must remain data-driven for any future entry with the same shape.

### 7.1 Data and phases

1. `DialogWindow` receives the current `dialog` phase and resolves the quest
   through `QUESTS` and reward item ids through `ITEM_TEMPLATES`.
2. Fixed reward XP and money render as their exact current `q.rewards.xp` and
   `q.rewards.money` values; fixed reward item ids render as inspectable cards
   even though the player cannot choose them.
3. A `chooseOne` reward renders one card per option. The card exposes item
   name, rarity, slot, icon, and `statLines(item)` summary.
4. The detail view has a local `selectedRewardId` initialized to `null`.
   It is not written to Zustand, `questState`, or `Player`.

### 7.2 Inspection rules

- Desktop mouse hover opens an inspection pane or anchored tooltip associated
  with the card. Mouse focus and keyboard focus open the same content.
- Hover/focus must never set `selectedRewardId` or add an item to bags.
- The inspection includes every existing item fact needed to make a choice:
  item name, rarity, slot, `statLines`, and sell price only where the current
  item tooltip exposes it. For equipment, show the currently equipped item in
  that same slot when present and show a literal `Empty slot` when absent.
- Comparison displays current-versus-reward stat lines; it does not rank an
  item with a new score and does not claim a universal upgrade.
- A card's `Select` action is the only way to set `selectedRewardId`.
- For a fixed reward, `Info` is available but `Select` is omitted/disabled;
  fixed receipt is controlled by the existing quest completion intent.

### 7.3 Mouse/keyboard flow

```text
quest complete → open detail → inspect fixed/choice cards
      │                     │
      │                     ├─ hover/focus → preview only
      │                     └─ click Select → selectedRewardId = item id
      │                                           (card shows selected)
      └──────────────────────────────────────→ Complete
                                                calls turnInQuest(qid, id)
```

The selected state is a 2px amber edge plus an inline `Selected` label. A
hovered but unselected card never receives that state.

### 7.4 Touch flow

Each card has two explicit 44×44 CSS pixel controls:

- `Info`: toggles the card's inline inspection content; it never selects;
- `Select`: selects the card and updates only the local selected id.

The inline inspection is preferred on touch over a cursor-following tooltip.
If the card is selected, its inspection remains open until another card is
selected, `Back`/close is pressed, or the detail quest changes.

### 7.5 Tooltip and rail containment

The reward inspection must be rendered in a rail-owned region, not a viewport-
fixed box that can be clipped by the rail. At desktop:

- the inspection column width is at least 240px when the rail is at least
  360px wide;
- the inspection's `scrollHeight` may exceed its visible height, but its
  `scrollWidth` must equal its `clientWidth` (no horizontal clipping);
- the tooltip rectangle must remain inside the rail rectangle and the
  viewport with 8px minimum inset;
- the body scroll position is preserved while moving between cards.

At narrow widths, inspection is inline in the sheet and cannot open outside
the sheet's scroll container.

### 7.6 Empty slot and transaction boundary

An empty equipment slot is a comparison state, not permission to equip. The UI
shows `Empty slot` and the candidate's item facts; it does not auto-equip or
mutate bags. `Complete` is the single transaction boundary and calls the
existing `Game.turnInQuest(qid, chosenItemId)` method. The UI clears its local
selection after the intent and consumes the refreshed `dialog`/`quests` read
model. Bag-capacity behavior remains the simulation's responsibility and is
not papered over with a UI-only inventory count.

### 7.7 Cleanup rules

The local reward state is cleared when:

- dialog closes;
- NPC changes;
- the selected quest changes;
- `Back` returns to the offer list;
- `Complete` is invoked;
- the dialog refreshes to a different quest phase;
- the component unmounts.

Reopening the same NPC starts with no stale selection. A stale reward id must
never be sent to `turnInQuest` for a different quest.

## 8. Quest Log wireframe

```text
┌─ QUEST LOG ────────────────────────────────┐
│ JOURNAL / [close]                          │
│ [Active 3] [Ready 1] [Completed 12]        │
├────────────────────────────────────────────┤
│ ACTIVE                                      │
│ A Threat Within                    L1       │
│ Wolves press in...                         │
│ ○ 0/4 Young Wolf slain                     │
│                                            │
│ Wolf Pelts for the Abbey           L2       │
│ ○ 4/6 Vale Wolf Pelt                       │
│                                            │
│ READY TO TURN IN                           │
│ ? Chief Whiskerfang                L4       │
│                                            │
│ COMPLETED                                   │
│ ✓ A Threat Within                          │
└────────────────────────────────────────────┘
```

The counts in the wireframe are illustrative state labels, not new simulation
data. The implementation uses `quests`, `QUESTS`, `isQuestComplete`, objective
labels, and the existing progress arrays. The log may use local tabs for
Active/Ready/Completed; it must not add a persistent quest status to the
store.

Acceptance detail: an objective line shows `current/count` for all active
objectives; a complete objective uses the existing completion color and an
incomplete objective remains readable on a charcoal surface. Completed quests
are visibly de-emphasized but remain searchable by a direct scroll, not hidden
by an invented filter.

## 9. Character/equipment wireframe

```text
┌─ CHARACTER: Testworth ─────────────────────┐
│ Level 5 Mage                         [×]   │
├───────────────────┬────────────────────────┤
│      [Head]       │ Testworth               │
│      [Chest]      │ Level 5 Mage            │
│      [Legs]       │ Health       88/88      │
│      [Feet]       │ Mana       214/214      │
│ [Weapon][Off][Tri]│                          │
│                   │ ATTRIBUTES              │
│                   │ Strength       4        │
│                   │ Agility        6        │
│                   │ Intellect     22        │
│                   │ Stamina       15        │
│                   │ Spirit        14        │
│                   │ Armor          9        │
│                   │ Crit        2.1%        │
│                   │ Coin       4s 2c        │
└───────────────────┴────────────────────────┘
```

The values shown are illustrative labels; production rendering reads current
`player` values. Equipment cards use `rarityColor`, `itemIcon`, and
`ItemTooltip`. Clicking an equipped slot calls the existing `unequip(slot)`;
the UI must not add a second drag-to-equip path. An empty slot retains its
label and has an accessible name.

## 10. Player/target/pet frame wireframe

```text
┌ PLAYER ─────────────────┐      ┌ TARGET ──────────────┐
│ [portrait] Name   Lv 5  │      │ Young Wolf     Lv 1 │
│ HP  ████████ 88/88      │      │ HP  ████░░ 18/32   │
│ Mana ███████ 214/214    │      │ [◎ lock-on]         │
│ [buff 12] [buff 4]      │      └─────────────────────┘
└─────────────────────────┘
┌ PET: Wolf Pup      Lv 5 ┐
│ HP █████████ 35/35      │
│ following               │
│ [Attack]       [Follow] │
└─────────────────────────┘
```

For a Warrior the resource label is Rage; for a Ranger it is Focus because the
current class data uses the same mana pipeline with a different label. Bars
must show current/max text, never only color. A dead target says `Dead` and
does not present a live health bar. Lock-on remains explicit and does not
activate from selection or attack.

## 11. State matrix

The matrix is a product contract for visual and interaction states. `Focus`
means keyboard focus or touch-equivalent state, not selection.

| Component | Idle / hidden | Hover / focus | Active / selected | Unavailable / blocked | Error / transition |
|---|---|---|---|---|---|
| PlayerFrame | current bars and buffs | frame edge cyan on focusable affordance | damage/resource changes update read model | dead state uses existing overlay | eating/drinking label; buff timer expires |
| TargetFrame | absent when `target=null` | lock-on control highlights cyan | target name/edge amber; `LOCKED` only when `lockOn` | dead target shows `Dead`; lock-on disabled | target disappears clears frame/lock-on |
| PetFrame | absent when `pet=null` | command button edge amber | Attack/Follow reflects `passive` and target | dead pet says reviving; buttons cannot attack dead pet | respawn read model updates health/state |
| Nameplates | only in-range visible entities | no pointer state; world remains click-through | targeted/aggro class toggles existing emphasis | dead mobs are omitted | entity removal hides plate before React rebuild |
| ActionBar | empty/known slots | spell tooltip; no cast | key press/GCD/cooldown overlays | unknown/no-resource slot is visibly muted | cast interruption/toast uses existing timing |
| CastBar | absent | no pointer interaction | cast fill and remaining time | — | `Interrupted` red flash for 250ms |
| XpBar | current level/XP | title exposes current values | ding/toast may sit above it | — | level-up notification is transient |
| ChatBox | message list | input focus opens on Enter | send on Enter, close on Escape/blur | max 120 chars from current input | system/say/quest/loot colors remain distinct |
| MenuBar | realm and menu labels | button focus/hover | active window button amber | offline realm dot is red | count/connection updates from store |
| Minimap | live north-up map | zoom/map buttons focus | active zoom state; map opens | zoom buttons disabled at limits | markers/zone update on RAF loop |
| QuestTracker | absent when no active quest | none; pointer-through | completed objectives use existing green | none | disappears when quests leave active state |
| Dialog rail | absent | offer/reward focus opens info only | selected quest/reward uses amber edge | locked quest is muted and action disabled | stale dialog/quest refresh resets local state |
| QuestLog | absent | tab/entry focus | active/ready/completed section state | no quests uses explicit empty message | live progress refreshes entries |
| CharacterWindow | absent | item inspection | clicked equipped slot invokes unequip | empty slot shows slot name | full bag keeps item equipped and shows existing toast |
| TalentsWindow | absent | available talent description | learned talent amber | pre-level-10/zero point disabled | Game intent/toast reports tier requirement |
| Bags | absent | item tooltip follows existing helper | click invokes use/equip | empty slot inert; full bag remains data truth | bag refresh clears tooltip |
| ItemTooltip | absent | item facts and optional hint | comparison mode for reward/equipment | missing item renders nothing | tooltip is contained and scrollable, never clipped |
| LootWindow | absent | row highlights | clicked row calls takeLoot; Loot All is primary | no items closes/empty handled by Game | cursor anchor stays fixed through partial loot |
| VendorWindow | absent | buy/sell item inspection | click buy/sell calls Game | insufficient coin/quest item uses existing toast | stock read from `vendorStock()` |
| WorldMap | absent | close/keyboard focus | live atlas markers/region guide | — | canvas lifecycle is preserved; map closes on M |
| QuestPing | absent | no pointer interaction | stacked progress pings animate | — | simulation expires entries |
| ZoneBanner | absent | no pointer interaction | zone change animation | — | banner re-triggers on `zoneToast` |
| Toasts | absent | no pointer interaction | transient kind styling | error kind red | store timer removes toast |
| DeathOverlay | absent | Release Spirit focus | modal death state blocks scene input | only Release Spirit is enabled | respawn clears overlay through Player/Game |
| HelpWindow | absent | row/button focus | open window active | — | close through existing window state |
| CharacterSelect | initial screen | class/name focus | selected class has class-color edge | Enter disabled without valid name/class | `Entering...` guards duplicate start |
| HUD / window layer | click-through root | interactive child receives pointer | one priority surface claims focus | hidden phase does not render HUD | z-order remains nameplates → HUD → windows → notifications → death |

## 12. Resolution matrix

All dimensions are CSS viewport dimensions. Rail widths include its border and
padding. The values are target layout constraints, not new persistent data.

| Viewport | Mode | Interaction surface | Primary desktop anchors | Expected verification focus |
|---|---|---|---|---|
| 1280×720 | desktop rail | right rail 336px, top 96px, bottom 76px | frames 14px/14px; minimap 222px top-right; action bar centered | rail leaves stage/player column; reward tooltip fits 240px inspection column |
| 1366×768 | desktop rail | right rail 352px, top 100px, bottom 80px | quest tracker yields to rail | no horizontal overflow; target frame remains visible beside player |
| 1440×810 | desktop rail | right rail 368px, top 108px, bottom 82px | canonical Playwright visual viewport | all current windows open/close without canvas unmount |
| 1920×1080 | desktop rail | right rail 400px, top 120px, bottom 108px | action bar max width remains centered | player-safe stage does not become an oversized empty gap |
| 2560×1440 | desktop rail | right rail 420px, top 144px, bottom 120px | right column remains capped, not 30vw-wide | text measure remains ≤ 72 characters per content line |
| 3440×1440 | desktop rail | right rail 420px, right inset 48px | map/quest column and rail have a visible separation | no stretched panel; rail content remains same reading width |
| 5120×1440 | desktop rail | right rail 440px, right inset 64px | HUD anchors use max insets, not edge-pinned pixels | canvas/stage occupies the remaining field; no modal centered over player |

For widths below 1024px, use the narrow bottom-sheet contract in §4.2. The
existing 900×600 multiplayer Playwright viewport is the minimum regression
case: no dialog sheet may cover the projected player silhouette, and all
primary/touch actions remain reachable.

## 13. Preserved without rewrite

These are explicit preservation decisions for implementation planning:

1. **Canvas lifecycle:** `App.jsx` keeps `#game-canvas` mounted after game
   creation; the HUD never unmounts the Three.js surface.
2. **WorldMap:** `WorldMap.jsx` and `mapTerrain.js` remain the atlas/canvas
   renderer and keep live markers, coordinates, regions, and fixed north.
3. **Minimap:** `Minimap.jsx` remains north-up, circular, live, zoomable and
   M-linked; its RAF renderer is not replaced by a generic map widget.
4. **Cursor-anchored Loot:** `LootWindow.jsx` keeps the current cursor anchor,
   viewport clamp, frozen position during partial loot, and `Loot All` intent.
5. **GCD/cooldowns:** `ActionBar.jsx`, `CastBar.jsx`, and `Player.js` keep the
   existing `gcdUntil`, cooldown timestamps, cast queue, interruption flash,
   and 1.5s GCD contract.
6. **Store as read model:** React continues to read `useStore`; simulation
   writes via `syncStore` and specific interaction state updates; UI actions
   call Game/Player intents.

## 14. Acceptance criteria

### 14.1 Coverage and contract

- The inventory document lists all files currently under `src/ui/` and marks
  whether each is preserved, visually re-skinned, or structurally adjusted.
- A static review finds no new reward, stat, item slot, class resource,
  combat state, or quest phase in this specification that is absent from the
  current code/data contract.
- The four deliverables contain no production-code changes, external asset
  references, UI library dependency, webfont dependency, or Edit Mode.

### 14.2 Layout

- At each of the seven matrix viewports, every rail/panel bounding rectangle is
  inside the viewport with at least 8px clearance from the viewport edge.
- At each desktop viewport, the dialog rail's left edge remains in the right
  safe column and its rectangle has zero intersection with the projected
  player-character rectangle.
- At 900×600 and below the dialog sheet's top boundary is above the complete
  projected player silhouette; if framing is needed, it occurs before the
  sheet renders.
- The canvas element remains in the document before, during, and after opening
  Dialog, Quest Log, Character, Bags, Talents, Help, Map, Loot, and Vendor.

### 14.3 Rewards

- Every fixed reward and every `chooseOne` option has an inspectable path that
  reveals name, rarity, slot, all existing `statLines`, and comparison state.
- An empty equipment slot renders the literal `Empty slot`; no click on Info,
  hover, or keyboard focus changes the selected reward id.
- Each touch `Info` and `Select` control measures at least 44×44 CSS pixels.
- The selected reward is represented by an amber selected state only after
  `Select`; `Complete` is disabled for a `chooseOne` quest until one option is
  selected.
- The reward inspection has no horizontal clipping (`scrollWidth ===
  clientWidth`) and its bounding rectangle remains within the rail/sheet and
  viewport.
- Closing/backing out/reopening/refreshing a dialog leaves no stale selected
  reward, and the Complete intent receives only the current quest's item id.

### 14.4 Readability and interaction

- Player and target health/resource bars show current/max text at all matrix
  sizes; text does not overlap the bar edge.
- A keyboard user can reach Close, Back, Info, Select, and the primary quest
  action in DOM order without a pointer; focus is visible with a 2px cyan or
  amber outline.
- LMB/Tab selection, RMB/F/offensive auto-attack, explicit lock-on,
  cursor-anchored loot, and the current GCD/cooldown behavior remain unchanged
  in the existing Playwright checks.
- `npm run lint` and `npm run build` pass; the relevant Playwright checks can
  open the existing UI surfaces without page errors. Screenshots remain in the
  ignored `shots/` directory.

## 15. Risks and later decisions

The following are intentionally not solved by this rework and may require a
later ADR:

- whether a future quest reward transaction should report bag-full failure
  synchronously (the current `turnInQuest` path does not expose a transaction
  result to React);
- whether trainer state should become a real UI contract;
- whether a future accessibility pass should add a semantic icon/portrait
  source beyond the current glyph/procedural rules;
- whether camera presentation needs a dedicated `Game`/`CameraRig` helper for
  narrow-sheet character framing;
- whether the current `trainer` store field or the README's older class list
  should be reconciled in a separate documentation/data decision.
