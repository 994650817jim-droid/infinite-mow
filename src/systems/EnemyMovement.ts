import type { Enemy } from '../entities/Enemy';
import type { Ally } from '../entities/Ally';
import type { SpatialGrid } from './SpatialGrid';
import type { WarbandOrder } from './WarbandEnemies';

/** 绕障导航（systems/EnemyFlowField）：返回 true = 被挡、out 是绕路方向。 */
export interface EnemyFlowSteer { steer(x: number, y: number, out: { x: number; y: number }): boolean }

/** Velocity steering, solved from one spatial snapshot before any enemy is moved. */
export class EnemyMovement {
  private readonly allies: Ally[] = [];
  private readonly neighbors: Enemy[] = [];
  private readonly flowDir = { x: 0, y: 0 };

  prepare(enemies: readonly Enemy[], grid: SpatialGrid<Enemy>, allyGrid: SpatialGrid<Ally>, px: number, py: number, dt: number, now=0, flow?: EnemyFlowSteer | null, commands?: { order(e: Enemy): WarbandOrder | undefined } | null): void {
    const blend = 1 - Math.exp(-14 * dt);
    for (const enemy of enemies) {
      if (!enemy.active||enemy.isSupplySlot) continue;
      if (enemy.kind === 'boss' || enemy.controlImmune || (enemy.kind === 'cavalry' && enemy.chargeState !== 'none')) {
        enemy.moveVx = enemy.moveVy = 0;
        continue;
      }
      const yellow=eYellow(enemy);
      if(enemy.def.behavior==='wall'||(yellow||enemy.def.walkVisual?.texture.startsWith('yellow_'))&&(enemy.poseUntil>now||enemy.attackUntil>now)){enemy.moveVx=enemy.moveVy=0;continue;}
      // Ordinary troops can engage soldiers. Bosses and cavalry keep their special targeting.
      const order = commands?.order(enemy);
      if (order) {
        enemy.targetAlly = order.target;
        enemy.targetLife = order.target?.lifeId ?? 0;
      } else if (enemy.kind !== 'cavalry') {
        const old = enemy.targetAlly;
        let best = old?.active && old.lifeId === enemy.targetLife && Math.hypot(old.x - enemy.x, old.y - enemy.y) < 650 ? old : null;
        let score = best ? Math.hypot(best.x - enemy.x, best.y - enemy.y) * .8 : Math.hypot(px - enemy.x, py - enemy.y);
        if (Math.hypot(px - enemy.x, py - enemy.y) < score * .8) { best = null; score = Math.hypot(px - enemy.x, py - enemy.y); }
        for (const ally of allyGrid.query(enemy.x, enemy.y, Math.min(650, score + 1), this.allies)) {
          if (!ally.active) continue;
          const d = Math.hypot(ally.x - enemy.x, ally.y - enemy.y);
          if (d < score && d < 650) { best = ally; score = d; }
        }
        enemy.targetAlly = best; enemy.targetLife = best?.lifeId ?? 0;
      }
      const target = enemy.targetAlly;
      const dx = (order?.waypoint.x ?? target?.x ?? px) - enemy.x, dy = (order?.waypoint.y ?? target?.y ?? py) - enemy.y, distance = Math.hypot(dx, dy);
      let nx = distance > .001 ? dx / distance : 0, ny = distance > .001 ? dy / distance : 0;
      const speed = enemy.def.speed;
      // Preserve ranged approach/retreat distances and retreat speed. No arrive slowdown for melee.
      const behavior=enemy.def.behavior,ranged=behavior==='shaman'||behavior==='thunder',reach=ranged?240:behavior==='spear'?92:behavior==='halberd'?105:62;
      // 近战被栅栏 / 营栅 / 城墙挡住：顺着绕障导航走到缺口（远程兵照旧，可隔栏放箭）；追的是主将或主将身边的部曲才用（导航图以主将为终点）
      if (!order && flow && !ranged && enemy.kind !== 'archer' && (!target || Math.hypot(target.x - px, target.y - py) < 260) && flow.steer(enemy.x, enemy.y, this.flowDir)) { nx = this.flowDir.x; ny = this.flowDir.y; }
      const goal = order ? Math.min(1, distance / 14) : yellow ? distance>reach*.9?1:ranged&&distance<145?-1:0 : enemy.kind === 'archer' ? distance > 230 ? 1 : distance < 150 ? -.8 : 0 : target && distance < enemy.radius + target.radius ? 0 : 1;
      let sx = 0, sy = 0;
      for (const other of grid.query(enemy.x, enemy.y, enemy.radius + 38, this.neighbors)) {
        if (other === enemy || !other.active) continue;
        let ox = enemy.x - other.x, oy = enemy.y - other.y;
        const range = (enemy.radius + other.radius) * 1.06;
        let dist = Math.hypot(ox, oy);
        if (dist >= range) continue;
        if (dist < .001) {
          // Stable opposite directions for coincident pool instances; never random each frame.
          const angle = (Math.min(enemy.uid, other.uid) * 2.399963 + Math.max(enemy.uid, other.uid) * .618034);
          const sign = enemy.uid < other.uid ? 1 : -1;
          ox = Math.cos(angle) * sign; oy = Math.sin(angle) * sign; dist = 1;
        }
        const pressure = (range - dist) / Math.max(dist, range * .12);
        sx += ox / dist * pressure; sy += oy / dist * pressure;
      }
      // A few allies use the same avoidance budget, instead of a second hard push per ally.
      for (const ally of allyGrid.query(enemy.x, enemy.y, enemy.radius + 22, this.allies)) {
        if (!ally.active) continue;
        const ox = enemy.x - ally.x, oy = enemy.y - ally.y;
        const range = enemy.radius + ally.radius;
        const dist = Math.hypot(ox, oy);
        if (dist >= range) continue;
        if (dist < .001) {
          sx += Math.cos(enemy.uid * 2.399963);
          sy += Math.sin(enemy.uid * 2.399963);
        } else {
          const pressure = (range - dist) / Math.max(dist, range * .12);
          sx += ox / dist * pressure; sy += oy / dist * pressure;
        }
      }
      // Bounded velocity avoidance rather than repeatedly teleporting positions apart.
      const repel = Math.hypot(sx, sy);
      const limit = repel > 1.3 ? 1.3 / repel : 1;
      sx *= limit; sy *= limit;
      let vx = nx * goal * speed + sx * speed * 4.5;
      let vy = ny * goal * speed + sy * speed * 4.5;
      const magnitude = Math.hypot(vx, vy);
      if (magnitude > speed) { vx *= speed / magnitude; vy *= speed / magnitude; }
      enemy.moveVx += (vx - enemy.moveVx) * blend;
      enemy.moveVy += (vy - enemy.moveVy) * blend;
    }
  }
}

function eYellow(enemy:Enemy):boolean{return !!enemy.def.behavior||enemy.kind==='shield'&&!!enemy.def.walkVisual?.texture.startsWith('yellow_');}
