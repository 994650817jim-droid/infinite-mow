import type { Player } from '../entities/Player';
import type { Legion } from '../systems/Legion';
import type { TroopKind } from '../data/legion';
import type { TacticId } from '../data/builds';
import { weaponUpgrade } from '../data/upgrades';

/** Disclosed mid-campaign practice loadout, available only on a fresh isolated preview. */
export function prepareWuchaoParty(player: Player, legion: Legion, variants = false): void {
  const weapon = player.weapons[0];
  if (!weapon) return;
  while (weapon.level < 5) {
    const before = weapon.level;
    weaponUpgrade(weapon, player).apply(player, player.weapons, player.growth);
    if (weapon.level === before) break;
  }
  const tactics: TacticId[] = variants ? ['snare','coordination','traction','rally','watch'] : weapon.id === 'crossbow'
    ? ['eagle','sunder','reap','coordination','rally','watch']
    : ['chain','pursuit','heavy_break','coordination','rally','watch'];
  for (const tactic of tactics) while (player.growth.build.rank(tactic) < (variants && (tactic==='snare' || tactic==='coordination') ? 3 : 2) && player.growth.build.learn(tactic)) { /* normal slot and school limits */ }
  const squad: TroopKind[] = ['swordsman','spearman','archer','archer'];
  for (let i = legion.count; i < 12; i++) legion.recruit(squad[i % squad.length], 1, true);
  legion.food = Math.max(legion.food, 60);
}
