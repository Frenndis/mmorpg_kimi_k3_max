// Pet templates. Mechanics consume this data so any class can reference a
// companion without adding a class-specific branch to the Pet entity.

export const PET_TEMPLATES = {
  wolfPup: {
    templateId: 'wolfPup',
    name: 'Wolf Pup',
    model: 'wolf',
    tint: 0x9aa88a,
    scale: 0.6,
    healthScale: 0.40,
    damageScale: 0.60,
    armorScale: 0.35,
    critScale: 1.0,
    cadence: 2.0,
    reviveTime: 8,
    movement: {
      followDistance: 2.5,
      catchupDistance: 4.0,
      teleportDistance: 30,
      attackRange: 2.0,
      runSpeed: 7.0,
      ownerSpeedBonus: 0.8,
      ownerOffset: { behind: 1.8, side: 0.9 },
      targetTurnRate: 9,
      ownerTurnRate: 7,
      attackStopFactor: 0.8,
      stuckProgressFactor: 0.25,
      detourAngle: 1.0,
      radius: 0.35,
      stuckTime: 3,
    },
  },
};

export function resolvePetTemplate(petRef) {
  const templateId = typeof petRef === 'string' ? petRef : petRef?.templateId;
  const template = PET_TEMPLATES[templateId];
  if (!template) throw new Error(`Unknown pet template: ${templateId || '(missing)'}`);
  return template;
}
