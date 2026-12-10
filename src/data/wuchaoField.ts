import type {CampPoint} from '../systems/EnemyCamps';
import type {DepotPoint} from '../systems/GrainDepots';

export type WuchaoLayout = 'A' | 'B';
type Point = {x: number; y: number};
type Box = {left: number; right: number; top: number; bottom: number};

/** All points are inside the four outer palisades. The entry is (0, 0). */
export function wuchaoPositions(layout: WuchaoLayout): {camps: CampPoint[]; depots: DepotPoint[]} {
  const a = layout === 'A';
  const camps: CampPoint[] = [
    {x: a ? 500 : 150, y: a ? -530 : -260, kind: 'shield', name: '乌巢亲军营'},
    {x: a ? 80 : 675, y: a ? -285 : 210, kind: 'archer', name: '守粮弓营', hp: 4000},
  ];
  const positions = a ? [[-480, 155], [-760, -400], [720, 350]] : [[-275, -80], [-660, 440], [270, -740]];
  const names = a ? ['道口粮仓', '西翼粮仓', '东翼粮仓'] : ['道口粮仓', '西翼粮仓', '北翼粮仓'];
  const depots: DepotPoint[] = positions.map(([x, y], i) => ({x, y, name: names[i], frame: 1, size: 170}));
  return {camps, depots};
}

/** Segment against the same solid boxes that block movement. The x/y ranges
 * and the segment's normal are the three separating axes for this test. */
export function wuchaoLineOpen(from: Point, to: Point, walls: readonly Box[]): boolean {
  const dx = to.x - from.x, dy = to.y - from.y;
  for (const b of walls) {
    if (Math.max(from.x, to.x) < b.left || Math.min(from.x, to.x) > b.right ||
        Math.max(from.y, to.y) < b.top || Math.min(from.y, to.y) > b.bottom) continue;
    const cross = dx * (b.top + b.bottom - 2 * from.y) - dy * (b.left + b.right - 2 * from.x);
    if (Math.abs(cross) <= Math.abs(dx) * (b.bottom - b.top) + Math.abs(dy) * (b.right - b.left)) return false;
  }
  return true;
}
