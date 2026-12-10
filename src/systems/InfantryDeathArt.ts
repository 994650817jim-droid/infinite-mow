import type Phaser from 'phaser';
import { RENDER_SCALE } from '../config';
import { isV2Texture, v2Filter } from './ArtStyle';
import { buildRecolor, readIffMode, recolorKey } from './IffOverlay';

export const INFANTRY_DEATH = {
  key: 'yellow_swordsman-death-v1',
  file: 'assets/processed-v2/enemies/yellow_swordsman_death.png',
  cell: 160, ground: 153, buckleMs: 105, turnMs: 215, landMs: 345,
  holdMs: 1400, fadeMs: 280, cap: 28, liteCap: 14,
} as const;
const rows = ['down','left','right','up'] as const;
export type FallDirection = typeof rows[number];

export function registerInfantryDeathFrames(scene: Phaser.Scene): void {
  const {key,cell} = INFANTRY_DEATH;
  if (!scene.textures.exists(key)) return;
  const tex = scene.textures.get(key);
  const image = tex.getSourceImage();
  if (image.width !== cell * 4 || image.height !== cell * 4) return;
  for (const [row,dir] of rows.entries()) {
    for (let col=0;col<4;col++) {
      const name = dir+'_'+col;
      if (!tex.has(name)) tex.add(name,0,col*cell,row*cell,cell,cell);
    }
  }
  tex.setFilter(v2Filter(RENDER_SCALE));
  // Both overlays are ready before entering combat. A kill only looks up the cached texture.
  if (readIffMode()?.tint) {
    buildRecolor(scene.game,key,'enemy',true);
    buildRecolor(scene.game,key,'enemy',false,true);
  }
}

export function infantryFallArt(scene: Phaser.Scene, skin: string, dx: number, dy: number) {
  const match = /^(?:iffA_(enemy[YR]?)_)?(?:readable_)?(yellow_swordsman-(?:walk|attack)-v4)$/.exec(skin.replace(/^readable_/, ''));
  if (!match || !isV2Texture(match[2]) || !scene.textures.exists(INFANTRY_DEATH.key)) return;
  // The ordinary enemy overlay derives yellow from this skin name, just like enemyY.
  const red = match[1] === 'enemyR';
  const texture = match[1] ? recolorKey(INFANTRY_DEATH.key,'enemy',!red,red) : INFANTRY_DEATH.key;
  const direction: FallDirection = Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
  if (scene.textures.exists(texture) && scene.textures.get(texture).has(direction+'_3')) return {direction,texture};
}
