import type Phaser from 'phaser';

export const HORSE_FRAME = 96, HORSE_FOOT = 88;

/** Fit the painted mount to the original rider anchor. The saddle is baked into the horse. */
export function ensureHorseTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists('mount_walk_base')) return;
  const source = scene.textures.get('mount_walk_base').getSourceImage() as HTMLImageElement;
  const cell = source.width / 4;
  for (const layer of ['mount_horse', 'mount_front', 'mount_tack']) {
    if (scene.textures.exists(layer)) continue;
    const sheet = scene.textures.createCanvas(layer, HORSE_FRAME * 4, HORSE_FRAME * 4);
    if (!sheet) continue;
    ['down', 'left', 'right', 'up'].forEach((direction, row) => {
      for (let col = 0; col < 4; col++) {
        const x = col * HORSE_FRAME, y = row * HORSE_FRAME;
        if (layer === 'mount_horse') {
          sheet.context.drawImage(source, col * cell, row * cell, cell, cell, x + 4, y + 2, 88, 88);
        } else if (layer === 'mount_front' && direction === 'down') {
          sheet.context.drawImage(source, col * cell, cell * .34, cell, cell * .20, x + 4, y + 2 + 88 * .34, 88, 88 * .20);
        }
        sheet.add(direction + '_' + col, 0, x, y, HORSE_FRAME, HORSE_FRAME);
      }
    });
    sheet.refresh();
  }
}
