// Items: slots, rarities, stat rolling, named drops.

export const RARITY = {
  poor: { id: 'poor', name: 'Poor', color: '#9d9d9d', order: 0 },
  common: { id: 'common', name: 'Common', color: '#ffffff', order: 1 },
  uncommon: { id: 'uncommon', name: 'Uncommon', color: '#1eff00', order: 2 },
  rare: { id: 'rare', name: 'Rare', color: '#0070dd', order: 3 },
  epic: { id: 'epic', name: 'Epic', color: '#a335ee', order: 4 },
};

export const SLOTS = [
  'head', 'neck', 'shoulders', 'back', 'chest', 'wrists', 'hands', 'waist',
  'legs', 'feet', 'ring1', 'ring2', 'trinket1', 'trinket2', 'mainHand',
  'offHand', 'ranged',
];

// Item templates. Stats scale with ilvl (= required level roughly).
const T = (id, name, slot, rarity, ilvl, stats, extra = {}) => ({
  id, name, slot, rarity, ilvl, stats, sellPrice: computePrice(slot, rarity, ilvl), ...extra,
});

function computePrice(slot, rarity, ilvl) {
  const slotMult = {
    mainHand: 4, ranged: 4, chest: 3, legs: 2.5, head: 2, feet: 1.5,
    offHand: 2, trinket1: 3, trinket2: 3, ring1: 2, ring2: 2, none: 0.3,
  }[slot] ?? 1;
  const rarMult = { poor: 0.4, common: 1, uncommon: 3, rare: 8, epic: 20 }[rarity] ?? 1;
  return Math.max(1, Math.round(slotMult * rarMult * (2 + ilvl * 1.5)));
}

export const ITEM_TEMPLATES = {
  // Starter / vendor whites
  wornSword: T('wornSword', 'Worn Shortsword', 'mainHand', 'common', 1, { dmg: 4, speed: 2.2 }),
  wornStaff: T('wornStaff', 'Worn Staff', 'mainHand', 'common', 1, { dmg: 3, speed: 2.6, int: 1 }),
  wornMace: T('wornMace', 'Worn Mace', 'mainHand', 'common', 1, { dmg: 3, speed: 2.4, spi: 1 }),
  // `ranged: true` is what makes an auto-attack fire an arrow (25y reach)
  // instead of swinging in melee — see Player#weaponFor/autoAttackWeapon.
  huntingBow: T('huntingBow', 'Worn Hunting Bow', 'ranged', 'common', 1, { dmg: 5, speed: 2.6, agi: 1 }, { ranged: true }),
  clothVest: T('clothVest', 'Frayed Cloth Vest', 'chest', 'common', 1, { armor: 3 }),
  clothPants: T('clothPants', 'Frayed Cloth Pants', 'legs', 'common', 1, { armor: 2 }),
  clothShoes: T('clothShoes', 'Frayed Cloth Shoes', 'feet', 'common', 1, { armor: 1 }),

  // Vendor upgrades (white)
  footmanSword: T('footmanSword', 'Footman\'s Sword', 'mainHand', 'common', 4, { dmg: 8, speed: 2.2 }, { buyPrice: 45 }),
  acolyteStaff: T('acolyteStaff', 'Acolyte\'s Staff', 'mainHand', 'common', 4, { dmg: 6, speed: 2.6, int: 3 }, { buyPrice: 48 }),
  lightMace: T('lightMace', 'Cleric\'s Light Mace', 'mainHand', 'common', 4, { dmg: 6, speed: 2.4, spi: 3 }, { buyPrice: 46 }),
  longbow: T('longbow', 'Fletcher\'s Longbow', 'ranged', 'common', 4, { dmg: 7, speed: 2.6, agi: 3 }, { buyPrice: 47, ranged: true }),
  paddedVest: T('paddedVest', 'Padded Vest', 'chest', 'common', 4, { armor: 8, sta: 2 }, { buyPrice: 30 }),
  paddedLegs: T('paddedLegs', 'Padded Leggings', 'legs', 'common', 4, { armor: 6, sta: 2 }, { buyPrice: 24 }),
  paddedBoots: T('paddedBoots', 'Padded Boots', 'feet', 'common', 4, { armor: 4, sta: 1 }, { buyPrice: 18 }),

  // Quest rewards (green)
  dawnshireBlade: T('dawnshireBlade', 'Dawnshire Defender', 'mainHand', 'uncommon', 5, { dmg: 12, speed: 2.3, str: 3, sta: 2 }),
  emberStaff: T('emberStaff', 'Staff of the Vale', 'mainHand', 'uncommon', 5, { dmg: 9, speed: 2.6, int: 5, spi: 2 }),
  abbeyMace: T('abbeyMace', 'Abbey Mace of Light', 'mainHand', 'uncommon', 5, { dmg: 9, speed: 2.4, int: 3, spi: 4 }),
  dawnreachBow: T('dawnreachBow', 'Dawnreach Recurve', 'ranged', 'uncommon', 5, { dmg: 11, speed: 2.6, agi: 5, sta: 2 }, { ranged: true }),

  // Plateau milestone weapons: Whiskerfang's level-5 weapon remains useful,
  // but no longer has to carry a character all the way to Crownspire.
  amberstepBlade: T('amberstepBlade', 'Amberstep Edge', 'mainHand', 'uncommon', 9, { dmg: 22, speed: 2.3, str: 6, sta: 4 }),
  amberstepStaff: T('amberstepStaff', 'Beacon-Tender Staff', 'mainHand', 'uncommon', 9, { dmg: 17, speed: 2.6, int: 9, spi: 5 }),
  amberstepMace: T('amberstepMace', 'Dawnward Scepter', 'mainHand', 'uncommon', 9, { dmg: 16, speed: 2.4, int: 6, spi: 8 }),
  amberstepBow: T('amberstepBow', 'Windcarved Recurve', 'ranged', 'uncommon', 9, { dmg: 21, speed: 2.6, agi: 9, sta: 4 }, { ranged: true }),
  sunscarWard: T('sunscarWard', 'Sunscar Warding Stone', 'trinket1', 'uncommon', 12, { armor: 8, sta: 7, spi: 4 }),
  gloamguardCoat: T('gloamguardCoat', 'Gloamguard Coat', 'chest', 'uncommon', 13, { armor: 24, sta: 8, spi: 4 }),
  stormforgedBlade: T('stormforgedBlade', 'Stormforged Longblade', 'mainHand', 'rare', 15, { dmg: 34, speed: 2.3, str: 10, sta: 7 }),
  stormforgedStaff: T('stormforgedStaff', 'Crownspire Stormstaff', 'mainHand', 'rare', 15, { dmg: 27, speed: 2.6, int: 15, spi: 8 }),
  stormforgedMace: T('stormforgedMace', 'Crownwatch Beacon-Mace', 'mainHand', 'rare', 15, { dmg: 26, speed: 2.4, int: 10, spi: 12 }),
  stormforgedBow: T('stormforgedBow', 'Harrier-Sky Bow', 'ranged', 'rare', 15, { dmg: 33, speed: 2.6, agi: 15, sta: 7 }, { ranged: true }),
  crownwatchSeal: T('crownwatchSeal', 'Seal of Crownwatch', 'trinket1', 'rare', 15, { str: 5, agi: 5, int: 5, sta: 8, spi: 5 }),

  // Descent / Emberwild gear now belongs to the 16-20 campaign.
  scoutCloak: T('scoutCloak', 'Scout\'s Treads', 'feet', 'uncommon', 15, { armor: 15, agi: 8, sta: 6 }),
  valeguardChest: T('valeguardChest', 'Valeguard Chestpiece', 'chest', 'uncommon', 19, { armor: 36, sta: 12, str: 8 }),

  // Boss drops
  whiskerfangBlade: T('whiskerfangBlade', 'Whiskerfang Shiv', 'mainHand', 'uncommon', 5, { dmg: 11, speed: 1.8, agi: 4 }),
  whiskerfangCap: T('whiskerfangCap', 'Chief\'s Ratty Cap', 'head', 'uncommon', 5, { armor: 8, sta: 4, agi: 2 }),
  miraCharm: T('miraCharm', 'Charm of Lake Mira', 'trinket1', 'uncommon', 4, { spi: 3, sta: 2 }),
  karholdSignet: T('karholdSignet', 'Karhold Signet', 'trinket1', 'rare', 20, { sta: 13, str: 10 }),
  emberwoldBow: T('emberwoldBow', 'Emberwild Warblade', 'mainHand', 'rare', 20, { dmg: 45, speed: 2.4, str: 13, sta: 9 }),
  ashenCowl: T('ashenCowl', 'Ashen Cowl', 'head', 'rare', 19, { armor: 28, int: 16, spi: 10 }),
  heartOfEmber: T('heartOfEmber', 'Heart of the Ember', 'trinket1', 'epic', 20, { int: 18, sta: 14, spi: 12 }),

  // Consumables / misc
  breadLoaf: T('breadLoaf', 'Crusty Bread', 'none', 'common', 1, {}, { consumable: { eat: 60 }, buyPrice: 2, stack: 20 }),
  springWater: T('springWater', 'Spring Water', 'none', 'common', 1, {}, { consumable: { drink: 60 }, buyPrice: 2, stack: 20 }),
  healthPotion: T('healthPotion', 'Minor Health Potion', 'none', 'common', 3, {}, { consumable: { heal: 50 }, buyPrice: 8, stack: 5 }),
  manaPotion: T('manaPotion', 'Minor Mana Potion', 'none', 'common', 3, {}, { consumable: { mana: 50 }, buyPrice: 8, stack: 5 }),
  greaterHealthPotion: T('greaterHealthPotion', 'Greater Health Potion', 'none', 'common', 16, {}, { consumable: { heal: 220 }, stack: 5 }),
  greaterManaPotion: T('greaterManaPotion', 'Greater Mana Potion', 'none', 'common', 16, {}, { consumable: { mana: 220 }, stack: 5 }),

  // Gray junk drops
  wolfFur: T('wolfFur', 'Matted Wolf Fur', 'none', 'poor', 1, {}, { stack: 10 }),
  ratTail: T('ratTail', 'Gnawrat Tail', 'none', 'poor', 2, {}, { stack: 10 }),
  chippedFang: T('chippedFang', 'Chipped Fang', 'none', 'poor', 3, {}, { stack: 10 }),
  burntEmber: T('burntEmber', 'Cold Ember', 'none', 'poor', 5, {}, { stack: 10 }),
  gnollEar: T('gnollEar', 'Charred Gnoll Ear', 'none', 'poor', 6, {}, { stack: 10 }),
  mistResidue: T('mistResidue', 'Clotted Mist', 'none', 'poor', 6, {}, { stack: 10 }),
  sunscarRelic: T('sunscarRelic', 'Sunscar Fragment', 'none', 'poor', 9, {}, { stack: 10 }),
  fenReed: T('fenReed', 'Black Fen Reed', 'none', 'poor', 12, {}, { stack: 10 }),
  stormglass: T('stormglass', 'Stormglass Shard', 'none', 'poor', 14, {}, { stack: 10 }),

  // Quest items
  wolfPelt: T('wolfPelt', 'Vale Wolf Pelt', 'none', 'common', 1, {}, { questItem: true, stack: 20 }),
  chargedBeaconShard: T('chargedBeaconShard', 'Charged Beacon Shard', 'none', 'common', 9, {}, { questItem: true, stack: 20 }),
  lumenSac: T('lumenSac', 'Lumen Sac', 'none', 'common', 8, {}, { questItem: true, stack: 20 }),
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
    const pool = mob.level >= 18
      ? ['karholdSignet', 'ashenCowl']
      : mob.level >= 12
        ? ['sunscarWard', 'gloamguardCoat']
        : ['whiskerfangCap', 'miraCharm'];
    drops.push(makeItem(pool[Math.floor(Math.random() * pool.length)]));
  }
  if (mob.level >= 18 && Math.random() < 0.003) drops.push(makeItem('heartOfEmber'));
  return drops;
}
