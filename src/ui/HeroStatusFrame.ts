import Phaser from 'phaser';
import { HEADING_FONT, FONT, TOUCH_LANDSCAPE } from '../config';
import { LQ } from './LacquerKit';
import { MEDAL_SIZE, drawHeroMedal } from './HeroMedal';

/**
 * 战斗左上主将状态框（电脑布局；2026-11-19 用户「这里ui做一下」：原为透明暗底 + 纯色扁平血条 / 经验条）。
 * 漆底金边框；左边圆形主将头像（水墨立绘裁圆 + 金圈）；名字 + 朱砂等级印 + 主属性印（hud-attr-badge，由场景建，这里只摆位置）；
 * 血条：铜框朱红、上沿高光，受伤时米白残血拖尾（停 0.25 秒后 0.6 秒追上，同首领血条的 trail），低于 30% 时外框朱红脉动；数字压在条中央；
 * 经验条：细的金色条，与血条分开；升级时闪一下。
 * 2026-11-20 用户「还有ui血条那里也不要用大框框住」：去掉整块漆底大框（同首领血条去框），只留头像金圈、名字 + 等级印、血条（细铜边）与经验条，浮在画面上；文字描边 + 投影、条下一道淡影保证可读。每帧由场景调用 update（不受 HUD 10 Hz 节流）。
 */
const GLINT_MS = 260;
export const STATUS_FRAME = { x: 14, y: 12, w: 238, h: 72, r: 27, barX: 74, hpY: 36, hpH: 15, xpY: 58, xpH: 5, trailHoldMs: 250, trailMs: 600, flashMs: 520, lowHp: .3 } as const;

export class HeroStatusFrame {
  private readonly back: Phaser.GameObjects.Graphics;
  private readonly bars: Phaser.GameObjects.Graphics;
  private readonly name: Phaser.GameObjects.Text;
  private readonly seal: Phaser.GameObjects.Text;
  private readonly sealG: Phaser.GameObjects.Graphics;
  private portrait?: Phaser.GameObjects.Image;
  private trail = 1; private lastRatio = 1; private lastNow = 0; private hitAt = -1e9; private lastLevel = -1; private flashAt = -1e9; private glintAt = -1e9; private lastXr = 0;
  /** 测试用。 */
  readonly stats = { trail: 1, ratio: 1, flashes: 0, glints: 0, low: false, portrait: false };

  constructor(private readonly scene: Phaser.Scene, private readonly hero: string, heroName: string, private readonly depth: number) {
    const F = STATUS_FRAME;
    this.back = scene.add.graphics().setScrollFactor(0).setDepth(depth).setName('hud-status-frame');
    this.bars = scene.add.graphics().setScrollFactor(0).setDepth(depth + .2).setName('hud-status-bars');
    this.sealG = scene.add.graphics().setScrollFactor(0).setDepth(depth + .3);
    this.name = scene.add.text(F.x + F.barX, F.y + 9, heroName, { fontFamily: HEADING_FONT, fontSize: TOUCH_LANDSCAPE ? '19px' : '17px', color: LQ.title, resolution: 2 }).setStroke('#140c06', 4).setShadow(1, 2, '#000000', 3, true, true).setScrollFactor(0).setDepth(depth + .4).setName('hud-status-name');
    this.seal = scene.add.text(0, F.y + 18, '', { fontFamily: FONT, fontSize: TOUCH_LANDSCAPE ? '13px' : '11px', color: '#fff1d0', fontStyle: 'bold', resolution: 2 }).setOrigin(.5).setScrollFactor(0).setDepth(depth + .5).setName('hud-status-level');
    this.drawBack();
    this.ensurePortrait();
  }

  /** 头像：主页厚涂立绘（assets/epic-home/<id>.webp，高清）按每将裁切画成头肩特写（ui/HeroMedal.ts），墨色晕染底；按需加载。 */
  private ensurePortrait(): void {
    const s = this.scene, key = 'hud_medal2_' + this.hero, src = 'epic_hero_' + this.hero, F = STATUS_FRAME;
    const make = (): void => {
      if (!s.textures.exists(key)) {
        if (!s.textures.exists(src)) return;
        const img = s.textures.get(src).getSourceImage() as HTMLImageElement, S = MEDAL_SIZE, c = document.createElement('canvas'); c.width = c.height = S;
        drawHeroMedal(c.getContext('2d')!, img, this.hero, S);
        s.textures.addCanvas(key, c); s.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
      }
      if (!this.portrait) this.portrait = s.add.image(F.x + 38, F.y + F.h / 2, key).setDisplaySize(F.r * 2, F.r * 2).setScrollFactor(0).setDepth(this.depth + .1).setName('hud-status-portrait');
      this.stats.portrait = true;
    };
    if (s.textures.exists(src) || s.textures.exists(key)) { make(); return; }
    s.load.image(src, 'assets/epic-home/' + this.hero + '.webp');
    s.load.once('filecomplete-image-' + src, () => { if (this.back.active) make(); });
    s.load.start();
  }

  /** 头像圈（静态，建一次）；不画整块大框。 */
  private drawBack(): void {
    const F = STATUS_FRAME, g = this.back, cx = F.x + 38, cy = F.y + F.h / 2;
    if (TOUCH_LANDSCAPE) {
      for (let i=0;i<32;i++) {
        g.fillStyle(0x100d0a, .66*(1-i/32)).fillRect(F.x+44+i*7,F.y+5,7,61);
      }
      g.lineStyle(1,0xe3b969,.65).lineBetween(F.x+58,F.y+5,F.x+160,F.y+5);
    }
    g.fillStyle(0x000000, .35).fillCircle(cx + 2, cy + 3, F.r + 4); // 头像投影
    // 头像金圈：外金、底暗
    g.fillStyle(0x0d0806, 1).fillCircle(cx, cy, F.r + 1);
    g.lineStyle(3, LQ.gold, 1).strokeCircle(cx, cy, F.r + 1.5).lineStyle(1, LQ.goldHi, .8).strokeCircle(cx, cy, F.r + 3.5);
  }

  setVisible(v: boolean): void { for (const o of [this.back, this.bars, this.name, this.seal, this.sealG, this.portrait]) o?.setVisible(v); }

  /** 每帧：hp / xp 比例、等级、真实时间（毫秒）；hpText 是场景的 HP 数字（摆到条中央）；badge 是主属性印。 */
  update(o: { hp: number; maxHp: number; xp: number; xpNext: number; level: number; now: number; hpText?: Phaser.GameObjects.Text; badge?: Phaser.GameObjects.Image | null; /** 已越过本关建议等级（软上限）：经验条换暗金、右端一道金色小刻度。 */ over?: boolean }): void {
    const F = STATUS_FRAME, ratio = Phaser.Math.Clamp(o.hp / Math.max(1, o.maxHp), 0, 1), xr = Phaser.Math.Clamp(o.xp / Math.max(1, o.xpNext), 0, 1), now = o.now;
    // 残血拖尾：掉血时停一会儿再追上；回血时直接跟上
    if (ratio < this.lastRatio - 1e-4) this.hitAt = now;
    const dt = Phaser.Math.Clamp(now - this.lastNow, 0, 100); this.lastNow = now;
    if (ratio >= this.trail) this.trail = ratio;
    else if (now - this.hitAt > F.trailHoldMs) this.trail = Math.max(ratio, this.trail - dt / F.trailMs);
    this.lastRatio = ratio;
    if (this.lastLevel >= 0 && o.level > this.lastLevel) { this.flashAt = now; this.stats.flashes++; }
    this.lastLevel = o.level;
    // 名字 · 等级印 · 主属性印
    const sx = this.name.x + this.name.width + 8, seal = `Lv.${o.level}`; // 等级统一写 Lv.N（2026-11-21 统筹）
    if (this.seal.text !== seal) this.seal.setText(seal);
    const sw = this.seal.width + 10, sh = 18; this.seal.setPosition(sx + sw / 2, F.y + 19);
    this.sealG.clear().fillStyle(0x000000, .3).fillRoundedRect(sx + 1, F.y + 11, sw, sh, 3).fillStyle(LQ.cinnabar, 1).fillRoundedRect(sx, F.y + 10, sw, sh, 3).lineStyle(1, LQ.goldHi, .9).strokeRoundedRect(sx + 1.5, F.y + 11.5, sw - 3, sh - 3, 2);
    o.badge?.setPosition(sx + sw + 14, F.y + 19);
    // 血条
    const g = this.bars.clear(), x0 = F.x + F.barX, w = F.w - F.barX - 12, y = F.y + F.hpY, h = F.hpH;
    g.fillStyle(0x000000, .32).fillRoundedRect(x0 - 1, y + 2, w + 4, h + 4, 4); // 条下淡影（代替大框）
    g.fillStyle(0x2a1a0e, 1).fillRoundedRect(x0 - 2, y - 2, w + 4, h + 4, 3).lineStyle(1.2, LQ.gold, .95).strokeRoundedRect(x0 - 2.5, y - 2.5, w + 5, h + 5, 3);
    g.fillStyle(0x140806, 1).fillRect(x0, y, w, h);
    if (this.trail > ratio) g.fillStyle(0xf3e2bc, .85).fillRect(x0 + w * ratio, y, w * (this.trail - ratio), h);
    if (ratio > 0) {
      g.fillStyle(0xa82e1c, 1).fillRect(x0, y, w * ratio, h);
      g.fillStyle(0xe2643f, .55).fillRect(x0, y + 1, w * ratio, 4);
      g.fillStyle(0x5a120a, .55).fillRect(x0, y + h - 3, w * ratio, 3);
    }
    g.lineStyle(1, 0x000000, .25); for (const k of [.25, .5, .75]) g.lineBetween(x0 + w * k, y + 2, x0 + w * k, y + h - 2);
    const low = ratio > 0 && ratio < F.lowHp; this.stats.low = low;
    if (low) { const a = .35 + .3 * Math.sin(now / 160); g.lineStyle(2, 0xff5a3a, a).strokeRoundedRect(x0 - 4, y - 4, w + 8, h + 8, 4); }
    o.hpText?.setOrigin(.5, .5).setPosition(x0 + w / 2, y + h / 2 + .5).setFontSize(TOUCH_LANDSCAPE ? 15 : 12).setStroke('#1a0a05', 3).setColor(low ? '#ffe0d0' : '#fff3dc');
    // 经验条（细金条）；升级闪一下
    const xy = F.y + F.xpY, xh = F.xpH;
    g.fillStyle(0x000000, .3).fillRect(x0 - 1, xy + 1, w + 3, xh + 2);
    g.fillStyle(0x140d06, 1).fillRect(x0, xy, w, xh).lineStyle(1, 0x7a5a2c, .9).strokeRect(x0 - .5, xy - .5, w + 1, xh + 1);
    if (xr > 0) g.fillStyle(o.over ? 0x9a7428 : 0xd9b35c, 1).fillRect(x0, xy, w * xr, xh).fillStyle(o.over ? 0xd8b060 : 0xfff0b8, .5).fillRect(x0, xy, w * xr, 1.5);
    if (o.over) g.fillStyle(0xf0c870, 1).fillRect(x0 + w - 2, xy - 3, 2, xh + 6); // 越级小刻度
    const fk = (now - this.flashAt) / F.flashMs;
    if (fk >= 0 && fk < 1) g.fillStyle(0xfff6d8, .85 * (1 - fk)).fillRect(x0 - 2, xy - 2, w + 4, xh + 4);
    // 军功符落到经验条：落点（填充末端）亮一下、上下鼓起一点（2026-11-21「军功捡起来会飞向经验条」）
    const gk = (now - this.glintAt) / GLINT_MS; this.lastXr = xr;
    if (gk >= 0 && gk < 1) {
      const e = Math.sin(gk * Math.PI), cx = x0 + w * xr, b = 2.2 * e, l = Math.max(x0 - 1, cx - 9 - 5 * e), r = Math.min(x0 + w + 1, cx + 9 + 5 * e);
      g.fillStyle(0xfff0b8, .5 * e).fillRect(l, xy - b, r - l, xh + b * 2);
      const l2 = Math.max(x0, cx - 3), r2 = Math.min(x0 + w, cx + 3);
      g.fillStyle(0xfffbe8, .9 * e).fillRect(l2, xy - b - .5, r2 - l2, xh + b * 2 + 1);
    }
    this.stats.trail = this.trail; this.stats.ratio = ratio;
  }
  /** 经验条填充末端（HUD 坐标）：军功符飞到这里。 */
  xpPoint(): { x: number; y: number } { const F = STATUS_FRAME, x0 = F.x + F.barX, w = F.w - F.barX - 12; return { x: x0 + Math.max(4, w * this.lastXr), y: F.y + F.xpY + F.xpH / 2 }; }
  /** 军功符到了：落点亮一下。 */
  xpGlint(now = performance.now()): void { this.glintAt = now; this.stats.glints++; }

  destroy(): void { for (const o of [this.back, this.bars, this.name, this.seal, this.sealG, this.portrait]) o?.destroy(); }
}
