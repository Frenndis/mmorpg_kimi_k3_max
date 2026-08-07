import { ITEM_TEMPLATES, SLOTS } from '../data/items.js'

export const SAVE_KEY = 'emberfall_save_v4'
export const LEGACY_SAVE_KEYS = ['emberfall_save_v3', 'emberfall_save_v2', 'emberfall_save_v1']
export const SAVE_SCHEMA_VERSION = 3

const CANONICAL_SLOTS = new Set(SLOTS)
const LEGACY_SLOT_MAP = { offhand: 'offHand', trinket: 'trinket1' }

function itemId(value) {
  return typeof value === 'string' ? value : value?.id
}

function putIfEmpty(out, slot, value) {
  const id = itemId(value)
  if (!id || !ITEM_TEMPLATES[id] || out[slot]) return
  out[slot] = id
}

export function migrateEquipment(equipment = {}) {
  const out = {}

  // Canonical fields always win when a malformed/partially migrated save has
  // both canonical and legacy aliases present.
  for (const [slot, value] of Object.entries(equipment || {})) {
    if (CANONICAL_SLOTS.has(slot)) putIfEmpty(out, slot, value)
  }

  for (const [legacy, canonical] of Object.entries(LEGACY_SLOT_MAP)) {
    putIfEmpty(out, canonical, equipment?.[legacy])
  }

  // The old `weapon` field was overloaded. Its item template is the only
  // reliable discriminator: bows/ranged templates move to ranged, everything
  // else moves to mainHand.
  const oldWeaponId = itemId(equipment?.weapon)
  if (oldWeaponId && ITEM_TEMPLATES[oldWeaponId]) {
    const destination = ITEM_TEMPLATES[oldWeaponId].ranged ? 'ranged' : 'mainHand'
    putIfEmpty(out, destination, oldWeaponId)
  }

  return out
}

function cloneSave(save) {
  if (!save || typeof save !== 'object' || Array.isArray(save)) return null
  return JSON.parse(JSON.stringify(save))
}

// Pure, idempotent migration for every browser save schema shipped so far.
// It never mutates the caller's payload and keeps unrelated progression data
// (including future fields) intact.
export function migrateSave(save) {
  const migrated = cloneSave(save)
  if (!migrated) return null
  migrated.v = SAVE_SCHEMA_VERSION
  migrated.equipment = migrateEquipment(migrated.equipment)
  return migrated
}
