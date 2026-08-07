# ADR-UI-003: Melee/ranged equipment contract and save migration

- Status: Accepted
- Date: 2026-08-07
- Scope: equipment data, player combat, persistence, and Character UI
- Depends on: `docs/GAME_DESIGN.md` (The Ranger), `ADR-UI-001`, `ADR-UI-002`

## Context

The original equipment model has one ambiguous `weapon` slot plus the legacy
`offhand` and `trinket` names. That makes a character window unable to show a
real loadout and lets combat code accidentally use one weapon source for both
melee and ranged actions. The Ranger contract in the GDD requires a bow to
remain a true ranged weapon, with no silent melee fallback, while other classes
continue to auto-attack from a melee weapon.

The save format must evolve without losing bags, quests, position, talents,
money, XP, or the action bar. The UI must remain a Zustand read model and use
the existing Game/Player intent boundary.

## Decision

### Canonical equipment slots

`Player.equipment` and item templates use these canonical slots:

```text
head, neck, shoulders, back, chest, wrists, hands, waist, legs, feet,
ring1, ring2, trinket1, trinket2, mainHand, offHand, ranged
```

Weapon templates are explicit:

- ranged weapons, including every bow, use `slot: 'ranged'`;
- melee weapons use `slot: 'mainHand'`;
- no item uses the legacy `weapon`, `offhand`, or `trinket` slot after
  normalization.

The Character window presents all armor/accessory slots and a distinct weapon
row: **Main Hand**, **Off Hand**, **Ranged**. It does not add a second 3D
canvas. The active weapon visual is the weapon profile used by the current
action; dual/stowed weapon visuals are out of scope.

### Weapon source contract

Player combat must resolve the source through explicit helpers equivalent to
`weaponFor(mode)` and `autoAttackWeapon()`:

| Action | Weapon source | Fallback rule |
|---|---|---|
| Ranger auto-attack | `ranged` | no melee fallback; without ranged weapon it does not fire |
| Other-class auto-attack | `mainHand` | fists/melee default is allowed |
| Spell with `ranged: true` | `ranged` | no melee fallback; rejected if no ranged weapon |
| Weapon-multiplier melee spell | `mainHand` | fists/melee default is allowed |
| Pet scaling | explicit owner `autoAttackWeapon()` mean swing | follows owner action source; no second gear aggregation |
| Weapon visual | active/preferred action profile | stowed dual visuals are out of scope |

Passive stat effects from every equipped item continue to contribute to Player
attributes, armor, HP/resource/crit as currently calculated. Damage and speed
for one action come from exactly one resolved weapon; passive stats do not
become a second damage/speed source.

Ranger ranged spells and bow attacks use the existing projectile path and the
weapon's damage/speed. A missing Ranger ranged weapon is an explicit invalid
weapon state, not an implicit melee conversion. Other classes use `mainHand`
for auto-attack and melee weapon multipliers even if a ranged item is carried.

### Save migration

The canonical browser key is `emberfall_save_v4`. Its payload schema is `v: 3`
(the key version and payload version intentionally differ from the old v3 key
and v2 payload):

| Legacy field/value | Canonical field/value |
|---|---|
| `weapon` with a ranged template | `ranged` |
| `weapon` with a melee template | `mainHand` |
| `offhand` | `offHand` |
| `trinket` | `trinket1` |
| already canonical slots | unchanged |

The pure migrator accepts v1, v2, and v3 payloads, preserves unknown safe
progression fields, is idempotent, and normalizes equipment without mutating
its input. `position` is preserved when present; the existing `respawnPoint`
is preserved as the runtime checkpoint. Save/load round trips use only item
template IDs and bag indices/counts, so generated item UIDs are not persisted.

Delete Save removes `emberfall_save_v4` and all supported legacy keys.

## Consequences

### Positive

- The UI, Player combat, pet scaling, and save format share one unambiguous
  equipment vocabulary.
- A Ranger can carry/equip melee gear without losing ranged semantics, and a
  melee class can carry a bow without changing its auto-attack path.
- Old saves remain recoverable and repeated migration cannot duplicate or move
  equipment again.

### Costs and risks

- Existing item templates and tests must be updated from legacy slot names.
- A save with both old `weapon` and canonical weapon fields needs deterministic
  precedence: canonical fields win; the legacy weapon is only used when the
  canonical destination is empty.
- A Ranger created without a ranged item has no auto-attack until one is
  equipped. UI must make that state visible rather than implying melee damage.

## Verification contract

`equipmentcheck.mjs` must cover ranged/melee migration, idempotence, round-trip
save/load, simultaneous mainHand/ranged equipment, Warrior and Ranger action
source selection, ranged spell source selection, no Ranger melee fallback, pet
recalculation, and equip/unequip store plus visual state.
