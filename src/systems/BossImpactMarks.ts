import type Phaser from 'phaser';
import { fieldPaintFor } from '../ui/FieldPaint';
import { DEPTH } from '../config';

export type ImpactShape =
  | { kind: 'lane'; x: number; y: number; angle: number; len: number; width: number }
  | { kind: 'sector'; x: number; y: number; angle: number; arc: number; r: number }
  | { kind: 'circle'; x: number; y: number; r: number; inner?: number };

type GroundLayer = Phaser.GameObjects.Graphics;
const layers = new WeakMap<Phaser.Scene, GroundLayer[]>();

/** Large release accents share a small pool. The painted sprites still play during busy volleys. */
export function borrowBossImpact(scene: Phaser.Scene): GroundLayer | undefined {
  let pool = layers.get(scene);
  if (!pool) {
    pool = [];
    layers.set(scene, pool);
    scene.events.once('shutdown', () => layers.delete(scene));
  }
  let layer = pool.find(g => !g.visible);
  if (!layer && pool.length < 8) {
    layer = scene.add.graphics().setDepth(DEPTH.enemy - 1).setName('boss-impact-accent');
    pool.push(layer);
  }
  return layer?.setVisible(true);
}

export function releaseBossImpact(layer: GroundLayer): void { layer.clear().setVisible(false); }

export function drawBossImpact(g: GroundLayer, shape: ImpactShape, ink: number, light: number, progress: number): void {
  if (progress < 0 || progress >= 1) return;
  const paint = fieldPaintFor(g);
  const fade = (1 - progress) ** 1.4;
  const { x, y } = shape;
  if (shape.kind === 'lane') {
    const { angle, len, width } = shape;
    paint.stamp('furrow', x + Math.cos(angle)*len/2, y + Math.sin(angle)*len/2, len, width, angle, fade, ink);
    const along = len*(.38 + progress*.42);
    paint.stamp('chips', x+Math.cos(angle)*along, y+Math.sin(angle)*along, len*.16, width*.64, angle, fade, light);
  } else if (shape.kind === 'sector') {
    const { angle, arc, r } = shape;
    const mid = r*(.56 + progress*.12);
    const height = Math.min(r*.85, 2*(mid-r*.14)*Math.tan(Math.min(arc/2,1.45)));
    paint.stamp('fan', x+Math.cos(angle)*mid, y+Math.sin(angle)*mid, r*.28, height, angle, fade, light);
  } else if (shape.inner) {
    paint.band(x, y, shape.r, shape.inner, fade, ink);
  } else {
    paint.stamp('spin', x, y, shape.r*2, shape.r*2, 0, fade, ink);
    paint.stamp('chips', x, y, shape.r*(.48+progress*.5), shape.r*.55, 0, fade, light);
  }
}
