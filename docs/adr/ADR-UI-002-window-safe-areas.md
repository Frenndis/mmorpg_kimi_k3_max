# ADR-UI-002: Window safe areas and character-preserving interaction surfaces

- Status: Proposed
- Date: 2026-08-06
- Scope: UI window placement and responsive behavior
- Supersedes: centered quest-dialog placement as the intended interaction layout

## Context

The current dialog is a centered `Panel`. That placement is simple but can
cover the player character and the point of interaction in the 3D scene. The
new interface must keep quest interaction prominent without hiding the person
the player is talking to or the surrounding field. The same problem appears at
narrow widths, where a side column no longer has enough horizontal room.

Emberfall has fixed HUD anchors that must remain usable:

- upper-left player/pet/target frames;
- upper-right Minimap and zone plate;
- right-side QuestTracker;
- bottom-left ChatBox;
- bottom-center cast, XP, and ActionBar;
- full-screen but procedural WorldMap;
- cursor-anchored LootWindow.

The project does not have an Edit Mode and must not gain draggable or saved
layout state in this phase.

## Decision

Use two deterministic window modes:

1. **Interaction rail** at `min-width: 1024px`.
2. **Bottom sheet** at `max-width: 1023px`.

The interaction surface is an ordinary React/CSS presentation of existing
`dialog` data. It is not a new simulation state machine and does not directly
mutate Three.js camera state.

## Safe-area model

### 1. Protected stage

The protected stage is the area reserved for the player and the current field
read. At desktop widths its right boundary is the left edge of the interaction
rail minus 16px. Its left boundary is the right edge of the largest upper-left
frame cluster plus 16px. Its vertical extent is the viewport minus the
bottom-center action stack and its top/bottom safe insets.

For acceptance, the projected player-character rectangle must have zero pixel
intersection with any interaction surface rectangle. The player rectangle
includes the projected model bounds, not only its feet or origin.

### 2. Fixed safe inset

```text
minimum edge clearance: 8px
desktop outer inset: max(16px, 2vw)
narrow outer inset: 8px at <=900px, 12px at 901–1023px
```

Safe-area CSS must account for `env(safe-area-inset-top/right/bottom/left)`
where supported. The values are layout constraints, not user-editable
preferences.

## Desktop interaction rail

At desktop widths, the rail is the only quest-conversation surface. It is
anchored to the right edge, never centered over the stage.

```css
.interaction-rail {
  position: fixed;
  right: max(16px, 2vw);
  top: clamp(96px, 14vh, 144px);
  bottom: max(76px, 10vh);
  width: var(--interaction-rail-width);
  max-width: 440px;
}
```

The width token is calibrated to the acceptance matrix: 336px at 1280px,
352px at 1366px, 368px at 1440px, 400px at 1920px, 420px at 2560px/3440px,
and 440px at 5120px. It may interpolate between those buckets but may not
exceed 440px.

Implementation may use a class/token equivalent, but the computed rectangle
must satisfy the following:

- `left >= protectedStageRight + 16px`;
- `right <= viewportWidth - 8px`;
- `top >= 8px` and `bottom <= viewportHeight - 8px`;
- content body is scrollable when `scrollHeight > clientHeight`;
- header and primary action row remain visible while body scrolls;
- rail width is never less than 320px at 1024px and never grows past 440px;
- reward inspection stays inside the rail, with no viewport-fixed child that
  can be clipped by the rail.

The rail may occupy the right-side QuestTracker/map column while open. This is
intentional priority behavior; it does not move or rewrite QuestTracker,
WorldMap, or Minimap.

## Narrow bottom sheet

At widths below 1024px, a rail would reduce the stage below a useful width.
Conversation becomes a bottom sheet:

```css
.interaction-sheet {
  left: max(8px, env(safe-area-inset-left));
  right: max(8px, env(safe-area-inset-right));
  bottom: max(8px, env(safe-area-inset-bottom));
  max-height: min(42vh, 360px);
}
```

Rules:

- The sheet's top edge is a protected stage boundary.
- The sheet body scrolls; the header and primary action row are sticky.
- The sheet must not exceed 42% of viewport height or 360px.
- At least 44×44 CSS pixels are reserved for Info, Select, Close, Back and the
  primary action.
- The sheet has no full-screen opaque backdrop; the field must remain legible.
- The sheet is not draggable, swipe-repositionable, or resizable.

### Player-preserving presentation check

The UI must not assume that a fixed bottom sheet is safe for every camera
angle. Before rendering the sheet, a presentation check must verify that the
projected player model rectangle is entirely above the sheet top minus 16px.

The check may be implemented in the next code phase as a read-only helper
owned by `Game`/`CameraRig`, because those systems already own player/camera
truth. It must not add a second camera authority to React. If the rectangle
would intersect, the presentation layer may request a bounded camera framing
adjustment before showing the sheet. That adjustment:

- does not change player position, target, combat, or lock-on truth;
- does not persist as a layout preference;
- ends when the conversation closes;
- is bounded to the minimum movement needed to place the player above the
  protected stage boundary.

If no bounded framing can provide the required space, the sheet must reduce its
body to the minimum scrollable content rather than paint over the character.
This is an interaction safety failure to be surfaced in visual QA, not hidden
with opacity.

## Window priority and collision policy

The window layer uses this priority for the shared rail/sheet slot:

```text
DeathOverlay > LootWindow > Vendor/Dialog > WorldMap > progression windows
```

Only one priority surface claims the shared slot. Ordinary windows may still be
open in their fixed locations when no higher-priority surface is active, but a
new implementation must ensure that keyboard Escape and Close produce the
existing store/Game state transitions.

### Existing surface exceptions

1. **LootWindow:** remains cursor-anchored and viewport-clamped; it does not
   become a rail/sheet. Its partial-loot position remains frozen.
2. **WorldMap:** remains the existing atlas and keeps its own backdrop and
   responsive layout. It is not converted into the quest rail.
3. **Minimap:** remains a fixed north-up circle and is not moved by dialog.
4. **DeathOverlay:** remains full-screen and blocking because death is the
   highest-priority interaction state.

## Resolution matrix

These values are the minimum target geometry for the required desktop test
viewports. `rail top/bottom` are viewport-relative CSS positions after safe
insets. A rail body may scroll inside the rectangle.

| Viewport | Mode | Rail/sheet geometry | Reserved stage rule |
|---|---|---|---|
| 1280×720 | rail | 336px wide; top 96px; bottom 76px; right 16px | player rectangle left of rail by ≥16px |
| 1366×768 | rail | 352px wide; top 100px; bottom 80px; right 16px | player rectangle left of rail by ≥16px |
| 1440×810 | rail | 368px wide; top 108px; bottom 82px; right 16px | canonical visual QA frame; no centered dialog |
| 1920×1080 | rail | 400px wide; top 120px; bottom 108px; right 38px | stage remains wide enough for world read |
| 2560×1440 | rail | 420px wide; top 144px; bottom 120px; right 51px | rail remains capped; no 30vw expansion |
| 3440×1440 | rail | 420px wide; top 144px; bottom 120px; right 68px | stage and rail have ≥16px separation |
| 5120×1440 | rail | 440px wide; top 144px; bottom 120px; right 102px | rail remains a readable field column, not a stretched banner |

For a viewport below 1024px, use a sheet with a maximum height of
`min(42vh, 360px)`. The existing 900×600 Playwright viewport is a required
narrow regression case.

## Accessibility and focus order

The safe-area decision includes focus safety:

1. rail/sheet close;
2. offer or quest detail heading;
3. reward Info/Select controls in data order;
4. Back;
5. primary Accept/Complete action.

Focus remains within the active rail/sheet while it is open, but the
implementation must not invent a global focus manager if native React/DOM
focus handling is sufficient. Focus outline is 2px cyan for navigation and 2px
amber for selected reward. A focus ring cannot be clipped by the panel edge.

## Consequences

### Positive

- Quest interaction is prominent without covering the player or central combat
  read.
- Desktop and narrow layouts have deterministic, testable geometry.
- Existing world/canvas surfaces remain stable and require no new map/widget
  framework.
- Reward inspection can be contained in the rail/sheet, avoiding the current
  viewport-following tooltip clipping risk.

### Costs and risks

- The right rail competes with the existing Minimap/QuestTracker column and
  needs clear priority styling.
- Narrow-sheet character framing may require a small read-only Game/CameraRig
  presentation helper; that work is a future implementation detail and may
  need its own ADR.
- Very long quest text or reward inspection content must scroll, so acceptance
  tests must verify sticky actions and no horizontal overflow.

## Rejected alternatives

### Centered modal for all viewports

Rejected because it obscures the player and violates the interaction-rail
decision.

### Full-screen backdrop/modal on mobile

Rejected because it hides the field and makes a conversation feel disconnected
from the NPC/world.

### Drag-to-move safe areas

Rejected because Edit Mode/dragging is explicitly out of scope and introduces
persisted layout state that the current store does not own.

### Let CSS `overflow: hidden` clip tooltips

Rejected because every reward must be inspected before selection. The tooltip
or inline inspection must be contained and scrollable, not truncated.

## Acceptance checks

- At every required resolution, computed rail/sheet bounds are inside the
  viewport with at least 8px clearance.
- At each desktop resolution, dialog rail and projected player rectangle have
  zero intersection; the test records both rectangles.
- At 900×600 and any narrower supported viewport, the sheet top is at least
  16px above the projected player model rectangle bottom.
- Reward inspection has no horizontal clipping and remains inside the active
  surface; `scrollWidth === clientWidth` for the inspection region.
- Opening/closing dialog does not unmount `#game-canvas`, alter player
  position, enable auto-attack, enable lock-on, or change target selection.
- Escape closes the highest-priority active surface in the existing order, and
  closing the surface clears local reward selection.
- No drag handler, Edit Mode label, saved panel position, or external UI/font/
  asset dependency is added.
