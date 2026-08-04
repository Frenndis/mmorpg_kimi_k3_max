// Classic-WoW attack table: ONE uniform roll per swing, walked in order
// miss → crit → hit. A single roll is what makes the outcomes mutually
// exclusive — stacking crit literally eats into the hit band, it never
// stacks on top of a separate crit coin-flip.
//
// Physical melee only (auto-attacks and melee instants). Casted/ranged spells
// use their own table in classic and are always-hit here — see GAME_DESIGN.md.

export const BASE_MISS = 0.05;       // even-level attacker vs even-level target
export const MISS_PER_LEVEL = 0.015; // per level the TARGET is above the attacker
export const MAX_MISS = 0.30;        // a red-skull mob still lets ~70% of swings through
export const CRIT_PER_LEVEL = 0.01;  // crit suppression, same direction as the miss bonus

// Levels the target has on the attacker. Attacking down never helps: a level 10
// hitting a level 1 gets the base 5% miss and its full crit, not a bonus.
function levelGap(attackerLevel, targetLevel) {
  return Math.max(0, (targetLevel || 1) - (attackerLevel || 1));
}

export function missChance(attackerLevel, targetLevel) {
  return Math.min(MAX_MISS, BASE_MISS + levelGap(attackerLevel, targetLevel) * MISS_PER_LEVEL);
}

export function critChance(attackerLevel, targetLevel, crit = 0) {
  return Math.max(0, crit - levelGap(attackerLevel, targetLevel) * CRIT_PER_LEVEL);
}

// -> 'miss' | 'crit' | 'hit'
export function rollAttack(attackerLevel, targetLevel, crit = 0) {
  const roll = Math.random();
  const miss = missChance(attackerLevel, targetLevel);
  if (roll < miss) return 'miss';
  if (roll < miss + critChance(attackerLevel, targetLevel, crit)) return 'crit';
  return 'hit';
}
