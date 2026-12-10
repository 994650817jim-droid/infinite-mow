import Phaser from 'phaser';
import type {Enemy} from '../entities/Enemy';
import { FIELD_PAINT, fieldPaintFor } from '../ui/FieldPaint';

/**
 * 赤壁鏖兵 · 东风火船：每隔一段战斗时间，东南风起，一列火船自画面一侧顺风冲过主将附近的一条横向航道。
 * 先有 2 秒地面预警（橙色航道 + 风向箭头），随后火墙扫过，烧伤航道内的敌军（我方不受伤）；首领只受三成伤害。
 * 所有计时用战斗时钟（毫秒），暂停时不推进。一个 Graphics 画预警与火墙，火星粒子数有上限。
 */
import { sceneSfx } from './ContentSfx';
export interface FireShipHost {
  scene: Phaser.Scene;
  enemies: () => readonly Enemy[];
  player: () => {x: number; y: number};
  boss: () => Enemy | undefined;
  burn: (e: Enemy, dmg: number, now: number) => void;
  announce: (text: string) => void;
}
export const FIRE_SHIP = {interval: 26000, first: 14000, warnMs: 2000, sweepMs: 1500, laneH: 120, damage: 60, bossShare: .3} as const;

export class FireShips {
  private gfx: Phaser.GameObjects.Graphics;
  private next: number;
  private lane: {y: number; dir: 1 | -1; start: number} | null = null;
  private hitIds = new Set<number>();
  private sparks: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  /** 统计（测试用）：已发动次数、烧到的敌军数。 */
  readonly metrics = {waves: 0, burned: 0};
  /** opts：间隔与首次时间（遗珍「楼船令旗」用 12 秒间隔复用火船）。 */
  private readonly interval: number;
  constructor(private h: FireShipHost, now: number, opts: {interval?: number; first?: number} = {}) {
    this.interval = opts.interval ?? FIRE_SHIP.interval;
    this.gfx = h.scene.add.graphics().setDepth(23);
    this.next = now + (opts.first ?? FIRE_SHIP.first);
    this.sparks = h.scene.add.particles(0, 0, 'spark', {lifespan: 650, speedY: {min: -90, max: -30}, speedX: {min: -40, max: 40}, scale: {start: .82, end: 0}, alpha: {start: .95, end: 0}, tint: [0xffe08a, 0xff9a3c, 0xe04a1c], blendMode: 'ADD', emitting: false, maxAliveParticles: 90}).setDepth(24);
  }
  private flames: Phaser.GameObjects.Image[] = [];
  /** 火带上铺一排手绘火苗（池化，最多 28 个）：前沿最亮、身后渐熄；返回是否用了手绘图。 */
  private drawFlames(x0: number, x1: number, top: number, now: number, sweep: number, dir: number): boolean {
    const sc = this.h.scene, animated=sc.textures.exists('fx_ground_fire');
    const step = 64, n = Math.min(28, Math.max(1, Math.ceil((x1 - x0) / step))), size = FIRE_SHIP.laneH * 1.25;
    for (let i = 0; i < n; i++) {
      let im = this.flames[i]; if (!im) { im = sc.add.image(0, 0, animated?'fx_ground_fire':FIELD_PAINT, animated?0:'fire').setOrigin(.5, .7).setDepth(24); this.flames.push(im); }
      const t = n > 1 ? i / (n - 1) : 1, fromFront = dir > 0 ? t : 1 - t; // 0 = 尾 1 = 前沿
      const x = x0 + (x1 - x0) * (n > 1 ? i / (n - 1) : .5), fade = Math.min(1, .25 + fromFront * .9) * (sweep > 1 ? Math.max(0, 1 - (sweep - 1) / .4) : 1);
      im.setTexture(animated ? 'fx_ground_fire' : FIELD_PAINT, animated ? (Math.floor(now / 90) + i * 2) % 6 : 'fire');
      im.setVisible(true).setPosition(x, top + FIRE_SHIP.laneH * .72).setDisplaySize(size, size).setAlpha(.9 * fade);
    }
    for (let i = n; i < this.flames.length; i++) this.flames[i].setVisible(false);
    return true;
  }
  /** 立即发动（测试 / 调试用）。 */
  force(now: number) { this.next = now; }
  update(now: number) {
    const g = this.gfx; g.clear(); if (!this.lane) for (const im of this.flames) im.setVisible(false);
    if (!this.lane && now >= this.next) {
      const p = this.h.player();
      this.lane = {y: p.y + Phaser.Math.Between(-60, 60), dir: Math.random() < .5 ? 1 : -1, start: now};
      this.hitIds.clear(); this.metrics.waves++;
      this.h.announce('东南风起 · 火船顺流而下！');
      // 东南风起（风声）→ 预警结束火船扫过（爆燃）
      sceneSfx(this.h.scene, 'zg_wind'); this.h.scene.time.delayedCall(FIRE_SHIP.warnMs, () => sceneSfx(this.h.scene, 'ship_boom'));
    }
    const L = this.lane; if (!L) return;
    const cam = this.h.scene.cameras.main, left = cam.worldView.x - 80, right = cam.worldView.right + 80, top = L.y - FIRE_SHIP.laneH / 2, age = now - L.start;
    if (age < FIRE_SHIP.warnMs) {
      const paint=fieldPaintFor(g),alpha=.4+.5*age/FIRE_SHIP.warnMs;
      const angle=L.dir>0?0:Math.PI;
      for(let x=left+((L.dir*age/10)%96);x<right;x+=96){
        for(const edge of [-1,1])paint.stamp('furrow',x,L.y+edge*(FIRE_SHIP.laneH/2-6),44,12,angle,alpha);
      }
      return;
    }
    const sweep = (age - FIRE_SHIP.warnMs) / FIRE_SHIP.sweepMs;
    if (sweep >= 1.4) { this.lane = null; this.next = now + this.interval; for (const im of this.flames) im.setVisible(false); return; }
    // 火墙前沿从上风处推到下风处，身后留一段渐熄的火带
    const span = right - left, front = L.dir > 0 ? left + span * Math.min(1, sweep) : right - span * Math.min(1, sweep), tail = 260;
    const x0 = L.dir > 0 ? Math.max(left, front - tail) : front, x1 = L.dir > 0 ? front : Math.min(right, front + tail);
    this.drawFlames(x0,x1,top,now,sweep,L.dir);
    if (sweep <= 1) for (let i = 0; i < 4; i++) this.sparks?.emitParticleAt(front + Phaser.Math.Between(-14, 14), top + Math.random() * FIRE_SHIP.laneH, 1);
    // 伤害：每艘火船对每名敌人只烧一次
    const boss = this.h.boss();
    for (const e of this.h.enemies()) {
      if (!e.active || this.hitIds.has(e.spawnId) || Math.abs(e.y - L.y) > FIRE_SHIP.laneH / 2) continue;
      if (e.x < x0 || e.x > x1) continue;
      this.hitIds.add(e.spawnId); this.metrics.burned++;
      this.h.burn(e, e === boss ? Math.round(FIRE_SHIP.damage * FIRE_SHIP.bossShare) : FIRE_SHIP.damage, now);
    }
  }
  clear() { this.gfx.destroy(); this.sparks?.destroy(); this.sparks = null; for (const im of this.flames) im.destroy(); this.flames = []; }
}
