// Keys mirror the existing walk textures, including the legacy generic infantry names.
const units = [
  'enemy_infantry', 'enemy_officer', 'enemy_shield', 'hubao', 'nz_elephant',
  'nz_manbing', 'nz_tengjia', 'shu_nushou', 'xf_baier', 'xf_jiangdong',
  'xiliang_archer', 'xiliang_cavalry', 'xiliang_elite', 'xiliang_infantry', 'xiliang_shield',
];
export const fieldAttackByWalk: Record<string, string> = Object.fromEntries(units.map(unit => [
  unit + (unit.startsWith('enemy_') ? '_walk_sheet' : '_walk'), unit + '_field_attack',
]));
export const fieldAttackFiles = Object.fromEntries(units.map(unit => [
  unit + '_field_attack', 'assets/processed-v2/enemies/' + unit + '_attack.webp',
]));

// These chapter walking sheets portray a standing foot soldier at ~154 art pixels,
// versus ~118 on allied infantry. Apply the same factor to the corresponding action.
export const fieldFootScale: Readonly<Record<string,number>> = {
  nz_manbing_walk:.76, nz_tengjia_walk:.78, shu_nushou_walk:.74,
  xf_baier_walk:.78, xf_jiangdong_walk:.76,
};
