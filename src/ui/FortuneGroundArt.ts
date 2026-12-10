import type Phaser from 'phaser';
import { FIELD_PAINT } from './FieldPaint';

export const FORTUNE_CORD = 'fortune_capture_cord';
export const CORD_STEPS = 16;

/** World-space camp rope. The pickup and duel checks both use a circular distance. */
export class FortuneGroundArt {
  readonly root: Phaser.GameObjects.Container;
  private readonly cord: Phaser.GameObjects.Image;
  private tracks: Phaser.GameObjects.Image[] = [];
  private flag?: Phaser.GameObjects.Image;

  constructor(private scene: Phaser.Scene, depth: number) {
    this.cord = scene.add.image(0, 0, FORTUNE_CORD, 0);
    this.root = scene.add.container(0, 0, [this.cord]).setDepth(depth).setName('fortune-ring');
  }

  update(x: number, y: number, radius: number, progress: number, pulse: number, route?: {x:number; y:number}) {
    this.root.setPosition(x, y).setVisible(true);
    const frame = Math.floor(Math.max(0, Math.min(1, progress)) * CORD_STEPS);
    if (Number(this.cord.frame.name) !== frame) this.cord.setFrame(frame);
    // The centreline of the rope is 64 px from the centre of the 144 px sprite.
    const diameter = radius * (144 / 64);
    this.cord.setDisplaySize(diameter, diameter).setAlpha(.84 + .14 * pulse);
    if (!route) return;
    const dx = route.x - x, dy = route.y - y, distance = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const count = Math.min(14, Math.floor(distance / 70));
    for (let i = 0; i < count; i++) {
      const f = (i + 1) / (count + 1);
      let track = this.tracks[i];
      if (!track) {
        track = this.scene.add.image(0, 0, FIELD_PAINT, 'hoof').setDisplaySize(29, 18).setAlpha(.84);
        this.root.addAt(track, 0);
        this.tracks.push(track);
      }
      track.setPosition(f * dx, f * dy).setRotation(angle).setVisible(true);
    }
    for (let i = count; i < this.tracks.length; i++) this.tracks[i].setVisible(false);
    if (!this.flag) {
      this.flag = this.scene.add.image(0, 0, FIELD_PAINT, 'standard').setOrigin(.5, .92).setDisplaySize(30, 41);
      this.root.add(this.flag);
    }
    this.flag.setPosition(dx, dy);
  }
}
