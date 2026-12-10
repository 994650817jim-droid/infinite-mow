import type Phaser from 'phaser';
import { fieldAttackByWalk } from '../data/fieldTroopActions';
import { isV2Texture, loadV2TroopSheets } from './ArtStyle';
import { ensureFactionTextures, type PaletteId } from './FactionPalette';
import { ensureYuanTextures } from './YuanPalette';

export function requestFieldAttack(scene: Phaser.Scene, walk: string): string {
  const prefix = walk.match(/^(yuan_|f_[a-z]+_)/)?.[0] ?? '';
  const key = fieldAttackByWalk[walk.slice(prefix.length)];
  if (!key || !isV2Texture(key)) return '';
  const loader = scene.load;
  if (!scene.textures.exists(key) && ![...loader.list.entries, ...loader.inflight.entries, ...loader.queue.entries].some(file => file.key === key)) {
    loadV2TroopSheets(scene, [key]);
    if (!loader.isLoading()) loader.start();
  }
  return prefix + key;
}

export function readyFieldAttack(scene: Phaser.Scene, key: string): boolean {
  if (!key) return false;
  if (!scene.textures.exists(key)) {
    const prefix = key.match(/^(yuan_|f_([a-z]+)_)/);
    if (!prefix) return false;
    const base = key.slice(prefix[0].length);
    if (!scene.textures.exists(base) || !scene.textures.get(base).has('down_3')) return false;
    if (prefix[0] === 'yuan_') ensureYuanTextures(scene, [base]);
    else ensureFactionTextures(scene, prefix[2] as PaletteId, [base]);
  }
  return scene.textures.exists(key) && scene.textures.get(key).has('down_3');
}
