// Shared UI helpers: money formatting, item icons, stat lines.
import { RARITY } from '../game/data/items.js'

// Money is stored in copper: 100c = 1s, 100s = 1g.
// Split into WoW-style denominations, omitting LEADING zero denominations
// (38 -> just copper; 105 -> silver+copper) but always keeping copper as the
// trailing unit so the amount is never silently dropped. Shared by
// formatMoney() (plain text, tooltips) and <Money/> (primitives.jsx, colored
// coin dots) so both stay in sync.
export function moneyParts(copper) {
  const c = Math.max(0, Math.floor(copper || 0))
  const g = Math.floor(c / 10000)
  const s = Math.floor((c % 10000) / 100)
  const rest = c % 100
  const parts = []
  if (g > 0) parts.push({ unit: 'g', amount: g })
  if (s > 0 || g > 0) parts.push({ unit: 's', amount: s })
  parts.push({ unit: 'c', amount: rest })
  return parts
}

export function formatMoney(copper) {
  return moneyParts(copper).map((p) => `${p.amount}${p.unit}`).join(' ')
}

const ICON_RULES = [
  [/sword|blade|shiv/i, '🗡️'],
  [/staff/i, '🪄'],
  [/mace/i, '🔨'],
  [/bow/i, '🏹'],
  [/vest|chest/i, '👕'],
  [/robe/i, '🥋'],
  [/legs|pants|leggings/i, '👖'],
  [/boots|treads|shoes|feet/i, '🥾'],
  [/cap|cowl|helm|hood|hat/i, '🪖'],
  [/signet|trinket|heart|charm/i, '📿'],
  [/bread/i, '🍞'],
  [/water/i, '💧'],
  [/potion/i, '🧪'],
  [/pelt|fur|orders|ear|scroll/i, '📜'],
  [/tail|fang|bone/i, '🦴'],
  [/ember|wool|yarn/i, '🧶'],
]

export function itemIcon(item) {
  if (!item) return ''
  for (const [re, icon] of ICON_RULES) {
    if (re.test(item.id) || re.test(item.name)) return icon
  }
  if (item.consumable) return '🧪'
  if (item.questItem) return '📜'
  if (item.slot && item.slot !== 'none') return '🎽'
  return '❔'
}

export function rarityColor(item) {
  return (RARITY[item?.rarity] || RARITY.common).color
}

const STAT_NAMES = {
  str: 'Strength', agi: 'Agility', int: 'Intellect', sta: 'Stamina', spi: 'Spirit',
}

const SLOT_NAMES = {
  head: 'Head', neck: 'Neck', shoulders: 'Shoulders', back: 'Back',
  chest: 'Chest', wrists: 'Wrists', hands: 'Hands', waist: 'Waist',
  legs: 'Legs', feet: 'Feet', ring1: 'Ring 1', ring2: 'Ring 2',
  trinket1: 'Trinket 1', trinket2: 'Trinket 2', mainHand: 'Main Hand',
  offHand: 'Off Hand', ranged: 'Ranged',
}

export function slotName(slot) {
  return SLOT_NAMES[slot] || null
}

// Equipment is canonical in Player, but presentation may receive an older
// item instance while a save is being migrated. Keep comparisons and labels
// on the same canonical vocabulary without changing the simulation payload.
export function normalizeEquipmentSlot(slot, item = null) {
  if (slot === 'weapon') return item?.ranged || item?.slot === 'ranged' ? 'ranged' : 'mainHand'
  if (slot === 'offhand') return 'offHand'
  if (slot === 'trinket') return 'trinket1'
  return slot
}

export function equippedForItem(player, item) {
  if (!player || !item) return null
  const slot = normalizeEquipmentSlot(item.slot, item)
  return player.equipment?.[slot] || null
}

// Tooltip stat lines for an item instance/template.
export function statLines(item) {
  const lines = []
  const st = item.stats || {}
  if (st.dmg) lines.push(`${st.dmg} Damage${st.speed ? `   Speed ${st.speed.toFixed(1)}` : ''}`)
  if (st.armor) lines.push(`${st.armor} Armor`)
  for (const k of ['str', 'agi', 'int', 'sta', 'spi']) {
    if (st[k]) lines.push(`+${st[k]} ${STAT_NAMES[k]}`)
  }
  const c = item.consumable
  if (c) {
    if (c.eat) lines.push(`Use: Restores ${c.eat} health while eating.`)
    if (c.drink) lines.push(`Use: Restores ${c.drink} mana while drinking.`)
    if (c.heal) lines.push(`Use: Instantly restores ${c.heal} health.`)
    if (c.mana) lines.push(`Use: Instantly restores ${c.mana} mana.`)
  }
  return lines
}

// Quest reward comparison lines stay presentation-only. The simulation keeps
// the item/equipment truth; this helper only gives the player a signed delta
// with the stat name beside it.
export function statDeltaLines(candidate, equipped) {
  if (!candidate) return []
  const candidateStats = candidate.stats || {}
  const equippedStats = equipped?.stats || {}
  const keys = [
    ['dmg', 'Damage'], ['speed', 'Speed'], ['armor', 'Armor'],
    ['str', 'Strength'], ['agi', 'Agility'], ['int', 'Intellect'],
    ['sta', 'Stamina'], ['spi', 'Spirit'],
  ]
  return keys
    .map(([key, label]) => {
      const value = Number(candidateStats[key] || 0) - Number(equippedStats[key] || 0)
      if (!value) return null
      const amount = key === 'speed' ? value.toFixed(1) : String(value)
      return { key, label, amount: `${value > 0 ? '+' : ''}${amount}`, positive: value > 0 }
    })
    .filter(Boolean)
}
