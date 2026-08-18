# ADR-UI-001: Emberline visual language

- Status: Proposed
- Date: 2026-08-06
- Scope: `src/ui` presentation only
- Depends on: `AGENTS.md`, `docs/PROJECT_CONTEXT.md`,
  `docs/THREEJS_DETAIL_TECHNIQUES.md`

## Context

Emberfall already has a readable classic-style HUD: near-black panels, gold
edges, Georgia/Times/system serif text, colored bars, procedural map canvases,
and a small set of text/procedural item icons. It also has a stronger authored
world identity than the current generic panel language communicates. The world
is organized around Dawnreach cartography, blackened material, amber quest
signals, and cyan player/map instrumentation.

The requested rework needs two qualities that can pull against each other:

1. FFXIV-like hierarchy: grouped information, quiet secondary metadata, and a
   clear reading path.
2. Modern WoW-like prominence: high-salience health/resource/target/action
   information that remains readable during combat.

The project cannot add a font, UI library, external texture, icon pack, model,
audio asset, or generic UI framework. React must remain a read model over the
Game simulation, and existing canvas/game contracts must remain intact.

## Decision

Adopt **Emberline Field Interface** as a procedural field-instrument language.
The visual system is defined by material roles, information hierarchy, and
state semantics rather than by copied game layouts.

### Material roles

| Role | Token range | Contract |
|---|---|---|
| Charcoal field | `#080b10`–`#111820` | primary surface adjacent to the game canvas |
| Blackened metal | `#1a2025`–`#2a3035` | header/edge/button plates, seams, rivet details |
| Map parchment | `#c7b98d`–`#e4d4a6` | primary readable text and cartographic surfaces |
| Ember amber | `#e4ad4b`–`#ffd276` | quest markers, focus, selection, headings, completion |
| Instrument cyan | `#62dbe7`–`#a3f4f5` | player position, resource/camera instrumentation, focus outlines |
| Danger red | `#d94b43`–`#ff8a80` | hostile, error, death, interrupted cast only |
| Recovery green | `#62d77b`–`#a9f0a8` | health gain, completed objective, successful loot |
| Muted steel | `#7f8b91`–`#aab4b6` | secondary labels, disabled/unavailable content |

The exact existing colors may be normalized into CSS custom properties when
implementation begins. The current fallback font stack remains the only font
source. No webfont is introduced.

### Information hierarchy

The interface presents information in this order:

1. survival: player HP/resource, target HP/hostility, cast/GCD;
2. action: action bar, pet command, loot/quest primary action;
3. navigation: Minimap, zone, quest tracker, WorldMap;
4. progression: Quest Log, Character, Bags, Talents;
5. context: Chat, Help, Vendor, notifications.

Panels follow `title → current status → inspectable content → primary action →
secondary action`. Decorative marks are limited to 8% of panel area and cannot
shrink a content column below its minimum readable width.

### State semantics

- Amber is the selected/focused quest state; it is not a universal highlight.
- Cyan is a field-instrument focus or player/camera signal; it is not a
  replacement for class identity.
- Red is reserved for actual danger/error/death/interruption.
- Green means successful progress or recovery, not generic positive decoration.
- Muted steel indicates unavailable data or disabled action.
- Hover, keyboard focus, and touch Info are inspection states. They never
  mutate `chosen`/`selectedRewardId`.

### Component shape

Every reusable surface keeps the existing `Panel`, `Bar`, `GameButton`, and
`Money` primitives or a small extension of them. A surface may use a seam,
coordinate tick, map contour or rivet as a supporting mark, but it must remain
content-first. The new look is not a medieval scroll, castle plaque, or
ornamental fantasy frame.

### Visual anchors

- Player/target/pet frames are the persistent combat instrument at upper-left.
- Action bar/cast/XP remain the bottom-center action instrument.
- Minimap remains a circular north-up cartographic instrument at upper-right.
- Conversation moves to a right interaction rail on desktop or bottom sheet on
  narrow screens. It never becomes a centered scene-covering dialog.
- WorldMap remains the existing procedural atlas; its map-paper identity is
  retained rather than replaced with a widget.

## Why this decision

This language gives the interface a project-specific signature using surfaces
and colors already present in the repository. It can be implemented with CSS,
HTML, existing primitives, and the current procedural glyph/map system. The
hierarchy is explicit enough for combat scanning while the restrained surface
rules prevent every panel from competing with the world.

## Rejected alternatives

### Copy a familiar FFXIV or WoW layout

Rejected because it would make Emberfall derivative, violate the request not to
copy layouts/assets, and ignore the existing cartographic identity.

### Generic medieval parchment UI

Rejected because parchment, scrollwork, and gold filigree do not distinguish
the Dawnreach survey instrument from any fantasy RPG and would flatten the
blackened-metal/cyan contrast already used by the atlas/minimap.

### High-saturation neon HUD

Rejected because it would compete with procedural terrain, map markers and
combat effects. Cyan is an instrument accent, not a full-surface theme.

### New icon pack or webfont

Rejected by the procedural-art and no-external-assets constraints. Existing
`itemIcon`, spell glyphs, and canvas-generated map marks are sufficient for
this phase.

## Consequences

### Positive

- The visual system is implementable without new dependencies or binary assets.
- Color meaning is testable and consistent across frames, quests, rewards,
  map markers, and notifications.
- Existing map and combat surfaces become part of one Emberfall identity.
- The visual hierarchy gives designers a stable basis for future components
  without turning the repo into a generic framework.

### Costs and risks

- Existing hard-coded colors in `ui.css` must be normalized carefully so no
  state loses contrast during the transition.
- Blackened surfaces can reduce contrast over dark terrain; acceptance tests
  must measure text/edge contrast and inspect screenshots in daylight and
  Emberwild palettes.
- The current glyph icon system has an intentional ceiling; any future icon
  expansion needs a separate procedural/icon ADR.

## Implementation constraints

The implementation phase must:

1. keep `#game-canvas` mounted;
2. keep `WorldMap`, `Minimap`, cursor-anchored `LootWindow`, GCD/cooldowns,
   and store-as-read-model behavior intact;
3. use `getGame()` for UI intents;
4. avoid Edit Mode/dragging and external UI/font/asset dependencies;
5. add no data fields absent from the current store/Game/Player/items
   contracts;
6. preserve selection-vs-attack semantics, explicit lock-on, local-only pet
   behavior, and the current item/quest data model.

## Acceptance checks

- At least 95% of primary text in each redesigned panel uses the charcoal/
  parchment/steel roles, with amber/cyan/red/green restricted to states and
  affordances; decorative accent pixels are no more than 8% of panel area.
- Every focusable redesigned control has a visible 2px cyan or amber outline
  and a minimum 44×44 CSS pixel target when it is an Info/Select/touch action.
- Screenshot review at 1280×720 and 1440×810 shows player/target/action
  hierarchy without a panel centered over the character.
- A static dependency review finds no new import from a UI library, font CDN,
  icon pack, external texture/model/audio file, or downloaded binary asset.
- `npm run lint` and `npm run build` remain passing after implementation.

## Follow-up ADR candidates

- procedural icon system beyond current glyphs;
- semantic accessibility icon/portrait alternatives;
- camera presentation helper for narrow bottom-sheet framing;
- high-contrast accessibility theme if the base token contrast is insufficient.
