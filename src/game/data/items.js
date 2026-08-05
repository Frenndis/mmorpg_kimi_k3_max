// Items: slots, rarities, stat rolling, named drops.

export const RARITY = {
  poor: { id: 'poor', name: 'Poor', color: '#9d9d9d', order: 0 },
  common: { id: 'common', name: 'Common', color: '#ffffff', order: 1 },
  uncommon: { id: 'uncommon', name: 'Uncommon', color: '#1eff00', order: 2 },
  rare: { id: 'rare', name: 'Rare', color: '#0070dd', order: 3 },
  epic: { id: 'epic', name: 'Epic', color: '#a335ee', order: 4 },
};

export const SLOTS = ['head', 'chest', 'legs', 'feet', 'weapon', 'offhand', 'trinket'];

// Item templates. Stats scale with ilvl (= required level roughly).
const T = (id, name, slot, rarity, ilvl, stats, extra = {}) => ({
  id, name, slot, rarity, ilvl, stats, sellPrice: computePrice(slot, rarity, ilvl), ...extra,
});

function computePrice(slot, rarity, ilvl) {
  const slotMult = { weapon: 4, chest: 3, legs: 2.5, head: 2, feet: 1.5, offhand: 2, trinket: 3, none: 0.3 }[slot] ?? 1;
  const rarMult = { poor: 0.4, common: 1, uncommon: 3, rare: 8, epic: 20 }[rarity] ?? 1;
  return Math.max(1, Math.round(slotMult * rarMult * (2 + ilvl * 1.5)));
}

export const ITEM_TEMPLATES = {
  // Starter / vendor whites
  wornSword: T('wornSword', 'Worn Shortsword', 'weapon', 'common', 1, { dmg: 4, speed: 2.2 }),
  wornStaff: T('wornStaff', 'Worn Staff', 'weapon', 'common', 1, { dmg: 3, speed: 2.6, int: 1 }),
  wornMace: T('wornMace', 'Worn Mace', 'weapon', 'common', 1, { dmg: 3, speed: 2.4, spi: 1 }),
  // `ranged: true` is what makes an auto-attack fire an arrow (25y, 6y minimum)
  // instead of swinging in melee — see Player#isRanged.
  huntingBow: T('huntingBow', 'Worn Hunting Bow', 'weapon', 'common', 1, { dmg: 5, speed: 2.6, agi: 1 }, { ranged: true }),
  clothVest: T('clothVest', 'Frayed Cloth Vest', 'chest', 'common', 1, { armor: 3 }),
  clothPants: T('clothPants', 'Frayed Cloth Pants', 'legs', 'common', 1, { armor: 2 }),
  clothShoes: T('clothShoes', 'Frayed Cloth Shoes', 'feet', 'common', 1, { armor: 1 }),

  // Vendor upgrades (white)
  footmanSword: T('footmanSword', 'Footman\'s Sword', 'weapon', 'common', 4, { dmg: 8, speed: 2.2 }, { buyPrice: 45 }),
  acolyteStaff: T('acolyteStaff', 'Acolyte\'s Staff', 'weapon', 'common', 4, { dmg: 6, speed: 2.6, int: 3 }, { buyPrice: 48 }),
  lightMace: T('lightMace', 'Cleric\'s Light Mace', 'weapon', 'common', 4, { dmg: 6, speed: 2.4, spi: 3 }, { buyPrice: 46 }),
  longbow: T('longbow', 'Fletcher\'s Longbow', 'weapon', 'common', 4, { dmg: 7, speed: 2.6, agi: 3 }, { buyPrice: 47, ranged: true }),
  paddedVest: T('paddedVest', 'Padded Vest', 'chest', 'common', 4, { armor: 8, sta: 2 }, { buyPrice: 30 }),
  paddedLegs: T('paddedLegs', 'Padded Leggings', 'legs', 'common', 4, { armor: 6, sta: 2 }, { buyPrice: 24 }),
  paddedBoots: T('paddedBoots', 'Padded Boots', 'feet', 'common', 4, { armor: 4, sta: 1 }, { buyPrice: 18 }),

  // Quest rewards (green)
  dawnshireBlade: T('dawnshireBlade', 'Dawnshire Defender', 'weapon', 'uncommon', 5, { dmg: 12, speed: 2.3, str: 3, sta: 2 }),
  emberStaff: T('emberStaff', 'Staff of the Vale', 'weapon', 'uncommon', 5, { dmg: 9, speed: 2.6, int: 5, spi: 2 }),
  abbeyMace: T('abbeyMace', 'Abbey Mace of Light', 'weapon', 'uncommon', 5, { dmg: 9, speed: 2.4, int: 3, spi: 4 }),
  dawnreachBow: T('dawnreachBow', 'Dawnreach Recurve', 'weapon', 'uncommon', 5, { dmg: 11, speed: 2.6, agi: 5, sta: 2 }, { ranged: true }),
  valeguardChest: T('valeguardChest', 'Valeguard Chestpiece', 'chest', 'uncommon', 5, { armor: 14, sta: 4, str: 2 }),
  scoutCloak: T('scoutCloak', 'Scout\'s Treads', 'feet', 'uncommon', 5, { armor: 6, agi: 3, sta: 2 }),

  // Boss drops
  whiskerfangBlade: T('whiskerfangBlade', 'Whiskerfang Shiv', 'weapon', 'uncommon', 5, { dmg: 11, speed: 1.8, agi: 4 }),
  whiskerfangCap: T('whiskerfangCap', 'Chief\'s Ratty Cap', 'head', 'uncommon', 5, { armor: 8, sta: 4, agi: 2 }),
  miraCharm: T('miraCharm', 'Charm of Lake Mira', 'trinket', 'uncommon', 3, { spi: 3, sta: 2 }),
  karholdSignet: T('karholdSignet', 'Karhold Signet', 'trinket', 'rare', 8, { sta: 5, str: 4 }),
  emberwoldBow: T('emberwoldBow', 'Emberwild Warblade', 'weapon', 'rare', 8, { dmg: 18, speed: 2.4, str: 5, sta: 3 }),
  ashenCowl: T('ashenCowl', 'Ashen Cowl', 'head', 'rare', 8, { armor: 12, int: 7, spi: 4 }),
  heartOfEmber: T('heartOfEmber', 'Heart of the Ember', 'trinket', 'epic', 10, { int: 8, sta: 6, spi: 5 }),

  // Consumables / misc
  breadLoaf: T('breadLoaf', 'Crusty Bread', 'none', 'common', 1, {}, { consumable: { eat: 60 }, buyPrice: 2, stack: 20 }),
  springWater: T('springWater', 'Spring Water', 'none', 'common', 1, {}, { consumable: { drink: 60 }, buyPrice: 2, stack: 20 }),
  healthPotion: T('healthPotion', 'Minor Health Potion', 'none', 'common', 3, {}, { consumable: { heal: 50 }, buyPrice: 8, stack: 5 }),
  manaPotion: T('manaPotion', 'Minor Mana Potion', 'none', 'common', 3, {}, { consumable: { mana: 50 }, buyPrice: 8, stack: 5 }),

  // Gray junk drops
  wolfFur: T('wolfFur', 'Matted Wolf Fur', 'none', 'poor', 1, {}, { stack: 10 }),
  ratTail: T('ratTail', 'Gnawrat Tail', 'none', 'poor', 2, {}, { stack: 10 }),
  chippedFang: T('chippedFang', 'Chipped Fang', 'none', 'poor', 3, {}, { stack: 10 }),
  burntEmber: T('burntEmber', 'Cold Ember', 'none', 'poor', 5, {}, { stack: 10 }),
  gnollEar: T('gnollEar', 'Charred Gnoll Ear', 'none', 'poor', 6, {}, { stack: 10 }),

  // Quest items
  wolfPelt: T('wolfPelt', 'Vale Wolf Pelt', 'none', 'common', 1, {}, { questItem: true, stack: 20 }),
  gateOrders: T('gateOrders', 'Sealed Orders', 'none', 'common', 1, {}, { questItem: true }),
};

let uid = 1;
export function makeItem(templateId, count = 1) {
  const tpl = ITEM_TEMPLATES[templateId];
  if (!tpl) throw new Error(`Unknown item template: ${templateId}`);
  return { ...tpl, uid: uid++, count };
}

export function rollMobLoot(mob) {
  // Returns array of item instances for a killed mob.
  const drops = [];
  const table = mob.lootTable || [];
  for (const entry of table) {
    if (Math.random() < entry.chance) {
      drops.push(makeItem(entry.item, entry.count ? 1 + Math.floor(Math.random() * entry.count) : 1));
    }
  }
  // World-drop rares: tiny chance scaled by mob level.
  if (mob.level >= 3 && Math.random() < 0.01) {
    const pool = mob.level >= 7 ? ['karholdSignet', 'ashenCowl'] : ['whiskerfangCap', 'scoutCloak'];
    drops.push(makeItem(pool[Math.floor(Math.random() * pool.length)]));
  }
  if (mob.level >= 8 && Math.random() < 0.003) drops.push(makeItem('heartOfEmber'));
  return drops;
}
