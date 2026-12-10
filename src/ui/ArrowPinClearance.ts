import type Phaser from 'phaser';
import { IS_DESKTOP } from '../config';
import type { MainBuildVariants } from '../systems/MainBuildVariants';

type Slot = {
  root: Phaser.GameObjects.Container;
  art: {alpha:number;setAlpha(value:number):void}[];
};

/** Leave a small window in the informational icons for the ground pin.
 * Touch rectangles, tooltip text and each star's active/inactive opacity stay independent.
 */
export function leaveRoomForArrowPin(scene: Phaser.Scene, panel: Phaser.GameObjects.Container, slots: Slot[], size: number): void {
  if (IS_DESKTOP) return;
  const battle = scene as Phaser.Scene & { buildVariants?: MainBuildVariants; mode?: string; over?: boolean };
  let faded = false;
  const update = () => {
    const pin = panel.visible && !battle.over && battle.mode === 'none' ? battle.buildVariants?.schools.groundPin : null;
    if (!pin && !faded) return;
    faded = false;
    // On portrait, HUD and battlefield share the same camera and zoom. Only scroll differs.
    const cam = scene.cameras.main;
    const x = pin ? pin.x - cam.scrollX - panel.x : 0;
    const y = pin ? pin.y - cam.scrollY - panel.y : 0;
    for (const slot of slots) {
      const dx = x - slot.root.x, dy = y - slot.root.y;
      const overlaps = pin && slot.root.visible && dx >= -20 && dx <= size + 20 && dy >= -12 && dy <= size + 32;
      const alpha = overlaps ? .16 : 1;
      if (overlaps) faded = true;
      if (slot.art[0].alpha !== alpha) for (const part of slot.art) part.setAlpha(alpha);
    }
  };
  scene.events.on('prerender', update);
  panel.once('destroy', () => scene.events.off('prerender', update));
}
