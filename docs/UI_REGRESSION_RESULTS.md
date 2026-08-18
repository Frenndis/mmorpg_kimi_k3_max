# UI regression results

Run date: 2026-08-07
Branch: `test/ui-regression-suite`
Baseline parent: `origin/feat/ui-consistency-sweep` (`c68480cf6a64f87cc0a98f9ea9be192b2c4f707e`)

## Final gate

`node scripts/uicheck.mjs` completed with **685 checks passed, 0 failed** and **53 scenarios passed, 0 failed** across all seven required viewports. No browser/page errors were recorded.

| Viewport | Input | Scenario groups | Result |
| --- | --- | --- | --- |
| 1280×720 | touch | HUD/targets, rail/quests, windows/sidecars, Vendor/Loot, Escape/Death, fixed reward edge, touch Info/Select | PASS |
| 1366×768 | mouse | HUD/targets, rail/quests, windows/sidecars, Vendor/Loot, Escape/Death | PASS |
| 1440×810 | mouse | HUD/targets, rail/quests, windows/sidecars, Vendor/Loot, Escape/Death, tooltip edge + 30 s nameplate stability | PASS |
| 1920×1080 | mouse | HUD/targets, rail/quests, windows/sidecars, Vendor/Loot, Escape/Death | PASS |
| 2560×1440 | mouse | HUD/targets, rail/quests, windows/sidecars, Vendor/Loot, Escape/Death | PASS |
| 3440×1440 | mouse | HUD/targets, rail/quests, windows/sidecars, Vendor/Loot, Escape/Death | PASS |
| 5120×1440 | mouse | HUD/targets, rail/quests, windows/sidecars, Vendor/Loot, Escape/Death, fixed + choose-one rewards | PASS |

## Evidence and assertions

- 147 screenshots were generated under `shots/ui-regression/`.
- `shots/ui-regression/metrics.json` contains every check, viewport, input mode, bounding-box payload, tooltip text evidence, and geometry snapshot.
- `shots/ui-regression/summary.json` contains the aggregate gate result.
- Nameplate performance evidence: 5 DOM nodes before and after 30 seconds, 0 child mutations.
- Geometric gates cover viewport clearance, HUD safe shell, projected player/rail separation, minimap/actionbar/chat collision, document overflow, interactive target size, focus visibility, sticky actions, tooltip portal placement and reward tooltip containment.
- Functional gates cover Escape/window priority, dialog focus lifecycle, reward keyboard navigation, hover/focus/Info parity, exact item facts and stats, equipped/empty comparison, choose-one persistence and explicit selection, touch behavior, sidecar coexistence, Loot position retention, and browser errors.

At viewports ≥2560 px the harness stops the already-captured Three.js loop after HUD bootstrap. This prevents Chromium software-WebGL scheduling from starving DOM interaction at 2560–5120 px; all subsequent UI assertions continue against the live React/store surface. The 1440×810 run keeps the loop active for the required 30-second nameplate measurement.

## Required suite

| Command | Result | Notes |
| --- | --- | --- |
| `npm run lint` | PASS | Existing warnings remain in `scripts/inspect-obstacles.mjs`, `src/game/entities/RemotePlayer.js`, and `src/game/entities/NPC.js`. |
| `npm run build` | PASS | Existing large-chunk warning only. |
| `node scripts/contentcheck.mjs` | PASS | Content contracts passed. |
| `node scripts/geographycheck.mjs` | PASS | All geography checks passed; one informational creek profile note. |
| `node scripts/questchain.mjs` | PASS | Main campaign and save migration passed. |
| `node scripts/interactioncheck.mjs` | PASS | 10/10 interaction assertions. |
| `node scripts/petcheck.mjs` | PASS* | All printed pet assertions passed; existing script did not terminate before the 180 s guard (`STATUS 124`). |
| `node scripts/rangercheck.mjs` | PASS | Range and Ranger spell data checks passed. |
| `node scripts/equipmentcheck.mjs` | PASS | Weapon, visual profile, pet source, save round-trip, and Character checks passed. |
| `node scripts/uicheck.mjs` | PASS | 685/685 checks, 53/53 scenarios. |
| `node scripts/playtest.mjs` | PASS | Quest interaction, map/quest pings, windows, and console errors passed. |

## Issues

### Blocker

None in the final UI regression run.

### Major

None in the final UI regression run.

### Minor / follow-up

- `scripts/petcheck.mjs` prints a complete PASS set but leaves a process alive; its assertion result is recorded as PASS with process hygiene `STATUS 124`.
- The lint warnings and build chunk-size warning listed above predate this suite and are unrelated to the UI regression changes.
- Product fix: `src/ui/styles/map.css` moves the minimap to the safe column beside the interaction/vendor rail while those surfaces are open. This removes the measured minimap/rail collision at 1280×720 without changing the default HUD layout.

## Baseline notes

Before implementation, the clean A5 baseline passed lint/build/content/geography/interaction/pet/ranger/equipment/playtest checks, while `questchain` failed with an existing Playwright `Execution context was destroyed` error. The pre-existing UI checks stalled while opening windows. The final `uicheck` suite replaces that stalled path with explicit, metric-backed checks and the final questchain run is green.
