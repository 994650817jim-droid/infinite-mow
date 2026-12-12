import Phaser from 'phaser';
import { DEPTH, FONT, GAME_HEIGHT, GAME_WIDTH, HEADING_FONT, TOUCH_LANDSCAPE } from '../config';
import { setTutorialSeen, tutorialSeen } from '../world/WorldStore';
import { playIn } from '../systems/Sfx';

/** 屏幕坐标里的一块区域（界面元素的包围盒，或世界物件换算到屏幕后的位置）。 */
export interface ScreenRect { x: number; y: number; w: number; h: number }

const INK = 'btn_ink_secondary_normal';   // 手绘墨迹横条（与水墨按钮同一张）
const IVORY = '#f3e6c6', GOLD = '#f2c27a', STROKE = '#1a120b';

/**
 * 新手引导的界面层（只管画，不管流程；流程见 systems/Tutorial.ts）：
 *  - 一行提示：手绘墨迹横条打底，象牙白字 + 深色描边（同其他界面字体），可带按键图标（墨迹小块 + 字母）。
 *  - 指向：目标界面元素加柔光（WebGL 发光滤镜），旁边一枚金色指向箭头上下轻跳。
 *  - 右侧「跳过引导」。
 * 不画网页式矩形、不画像素、不画代码特效。
 */
export class TutorialOverlay {
  readonly root: Phaser.GameObjects.Container;
  private bar: Phaser.GameObjects.Image | null;
  private text: Phaser.GameObjects.Text;
  private keys: Phaser.GameObjects.GameObject[] = [];
  private skipBtn: Phaser.GameObjects.Text;
  private arrow: Phaser.GameObjects.Text;
  private glowOn: { obj: Phaser.GameObjects.GameObject & { postFX?: Phaser.GameObjects.Components.FX }; fx: Phaser.FX.Glow } | null = null;
  private y = GAME_HEIGHT - 82;
  /** 指向箭头的基准位置与方向（每帧按真实时间轻跳；升级 / 行营时游戏会暂停所有 Tween，所以不用 Tween）。 */
  private aim: { x: number; y: number; dx: number; dy: number } | null = null;
  /** 逻辑上在显示 / 被面板挡住（行囊、暂停、战报…打开时收起）/ 提示型步骤到点淡出的起始时刻。 */
  private active = false; private suppressed = false; private fadeAt: number | null = null;
  /** 层级：平时压在所有面板之下；升级 / 支援弹窗那两步要盖在弹窗上。 */
  static readonly DEPTH_UNDER = DEPTH.overlay - 5; static readonly DEPTH_TOP = DEPTH.overlay + 80;

  constructor(private scene: Phaser.Scene, onSkip: () => void) {
    const s = scene;
    this.root = s.add.container(0, 0).setScrollFactor(0).setDepth(TutorialOverlay.DEPTH_UNDER).setName('tutorial-overlay');
    this.bar = s.textures.exists(INK) ? s.add.image(GAME_WIDTH / 2, this.y, INK).setScrollFactor(0).setAlpha(.92).setName('tutorial-bar') : null;
    this.text = s.add.text(GAME_WIDTH / 2, this.y, '', { fontFamily: FONT, fontSize: '17px', color: IVORY, stroke: STROKE, strokeThickness: 4, resolution: 2 }).setOrigin(.5).setScrollFactor(0).setName('tutorial-text');
    this.skipBtn = s.add.text(0, 0, '跳过引导', { fontFamily: HEADING_FONT, fontSize: '14px', color: '#d9c7a3', stroke: STROKE, strokeThickness: 3, resolution: 2 }).setOrigin(0, .5).setScrollFactor(0).setAlpha(.85)
      .setInteractive({ useHandCursor: true }).setName('tutorial-skip').on('pointerover', () => this.skipBtn.setColor(GOLD)).on('pointerout', () => this.skipBtn.setColor('#d9c7a3')).on('pointerdown', () => onSkip());
    this.arrow = s.add.text(0, 0, '➤', { fontFamily: FONT, fontSize: '30px', color: GOLD, stroke: STROKE, strokeThickness: 5 }).setOrigin(.5).setScrollFactor(0).setVisible(false).setName('tutorial-arrow');
    this.root.add([...(this.bar ? [this.bar] : []), this.text, this.skipBtn, this.arrow]);
    this.root.setVisible(false);
  }

  /** 显示一行提示（keys：按键图标，如 ['W','A','S','D']）；at：'battle' 底部 / 'camp' 营地底部偏上 / 'top' 顶部。 */
  /** fadeMs：提示型步骤（只说一句、不等操作）几毫秒后自动淡出；popup：升级 / 支援那两步盖在弹窗上。 */
  show(line: string, keys: string[] = [], at: 'battle' | 'camp' | 'popup' = 'battle', fadeMs?: number): void {
    playIn(this.scene, 'tutorial_tip'); // 第一章新手引导提示音（自带 0.8 秒节流）
    this.active = true; this.fadeAt = fadeMs ? performance.now() + fadeMs : null;
    this.root.setDepth(at === 'popup' ? TutorialOverlay.DEPTH_TOP : TutorialOverlay.DEPTH_UNDER);
    // 战场：底部；行营：顶部居中（标题与「下一关」之间的空处）；弹窗（升级 / 支援）：卡片下沿之下
    // 弹窗（升级三选一 / 战斗支援）：不用墨团横幅，只一行小字贴在屏幕最下沿，不压卡片、不和面板上的按钮挤在一起（2026-11-18 用户「水墨特效太多」）
    const pop = at === 'popup';
    this.y = at === 'camp' ? 60 : pop ? GAME_HEIGHT - 14 : GAME_HEIGHT - 82;
    for (const k of this.keys) k.destroy(); this.keys = [];
    this.bar?.setVisible(!pop); this.text.setFontSize(TOUCH_LANDSCAPE ? (pop ? 15 : 21) : (pop ? 13 : 17)).setColor(pop ? '#d9c7a3' : IVORY); this.skipBtn.setFontSize(TOUCH_LANDSCAPE ? 16 : pop ? 12 : 14);
    this.text.setText(line).setScale(1);
    if (TOUCH_LANDSCAPE && this.text.width > 380) this.text.setScale(380 / this.text.width);
    const capW = 30, gap = 6, capsW = keys.length ? keys.length * (capW + gap) + 8 : 0, total = this.text.displayWidth + capsW;
    let x = GAME_WIDTH / 2 - total / 2;
    for (const k of keys) {
      const w = Math.max(capW, k.length * 13 + 14), cx = x + w / 2;
      const cap = this.scene.textures.exists(INK) ? this.scene.add.image(cx, this.y, INK).setDisplaySize(w + 10, 30).setScrollFactor(0).setTint(0x4a3420) : null;
      const t = this.scene.add.text(cx, this.y, k, { fontFamily: HEADING_FONT, fontSize: '15px', color: GOLD, stroke: STROKE, strokeThickness: 3, resolution: 2 }).setOrigin(.5).setScrollFactor(0).setName('tutorial-key');
      if (cap) this.keys.push(cap); this.keys.push(t); x += w + gap;
    }
    if (keys.length) x += 8;
    this.text.setPosition(x + this.text.displayWidth / 2, this.y);
    const barW = pop ? total + 24 : Math.max(320, total + 120);
    this.bar?.setPosition(GAME_WIDTH / 2, this.y).setDisplaySize(barW, 50);
    this.skipBtn.setPosition(GAME_WIDTH / 2 + barW / 2 + 6, this.y);
    this.root.add(this.keys);
    this.root.setVisible(!this.suppressed).setAlpha(1);
  }
  get arrowState() { return { vis: this.arrow.visible, x: Math.round(this.arrow.x), y: Math.round(this.arrow.y), aim: this.aim }; }
  get line(): string { return this.active ? this.text.text : ''; }
  /** 当前是否真的看得见（未被面板挡、未淡出）。 */
  get visible(): boolean { return this.root.visible && this.root.alpha > .01; }
  /** 面板（行囊 / 暂停 / 战报…）打开时收起，关上后恢复（若还没完成、没淡出）。 */
  suppress(on: boolean): void { this.suppressed = on; }

  /** 指向一块屏幕区域（箭头在旁边上下轻跳）；glow：给该界面元素加柔光。传 null 收起。 */
  point(rect: ScreenRect | null, glow?: Phaser.GameObjects.GameObject | null, from?: 'below'): void {
    this.clearGlow();
    if (!rect) { this.aim = null; this.arrow.setVisible(false); return; }
    // 靠右边缘的目标（护阵等）：箭头在左侧向右指；靠顶部：在下方向上指；其余在上方向下指
    const side = !from && rect.x + rect.w > GAME_WIDTH - 170, below = from === 'below' || (!side && rect.y < 120);
    const ax = side ? rect.x - 24 : rect.x + rect.w / 2, ay = side ? rect.y + rect.h / 2 : below ? rect.y + rect.h + (from ? 12 : 26) : rect.y - 26;
    this.arrow.setPosition(ax, ay).setRotation(side ? 0 : below ? -Math.PI / 2 : Math.PI / 2).setVisible(true);
    this.aim = { x: ax, y: ay, dx: side ? -1 : 0, dy: side ? 0 : below ? 1 : -1 };
    const g = glow as (Phaser.GameObjects.GameObject & { postFX?: Phaser.GameObjects.Components.FX }) | null | undefined;
    if (g?.postFX && this.scene.game.renderer.type === Phaser.WEBGL) { const fx = g.postFX.addGlow(0xf6d27a, 5, 0, false, .1, 14); this.glowOn = { obj: g, fx }; }
  }
  private clearGlow(): void { if (this.glowOn) { try { this.glowOn.obj.postFX?.remove(this.glowOn.fx); } catch { /* 目标已销毁 */ } this.glowOn = null; } }
  /** 每帧调用：箭头按真实时间来回轻跳。 */
  animate(): void {
    const now = performance.now();
    let a = 1; if (this.fadeAt !== null && now >= this.fadeAt) a = Math.max(0, 1 - (now - this.fadeAt) / 400);
    this.root.setVisible(this.active && !this.suppressed && a > 0).setAlpha(a);
    if (!this.aim) return; const k = (Math.sin(now / 210) + 1) * 4; this.arrow.setPosition(this.aim.x + this.aim.dx * k, this.aim.y + this.aim.dy * k);
  }
  /** 只挪箭头（世界物件跟随，不重设柔光）。 */
  follow(rect: ScreenRect): void { if (!this.aim) { this.point(rect); return; } const r = rect; this.aim.x = r.x + r.w / 2; this.aim.y = r.y - 26; this.arrow.setRotation(Math.PI / 2).setVisible(true); this.aim.dx = 0; this.aim.dy = -1; }
  hide(): void { this.point(null); this.active = false; this.fadeAt = null; this.root.setVisible(false); }
  destroy(): void { this.clearGlow(); this.root.destroy(); }
}

/** 设置面板里的「重看新手引导」小链接（MenuScene 军中设置里一行调用）：清掉存档里的引导标记，下次进 1-1 重新教学。 */
export function tutorialReplayLink(scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Text {
  const t = scene.add.text(x, y, '重看新手引导', { fontFamily: FONT, fontSize: '13px', color: '#d9c7a3', stroke: STROKE, strokeThickness: 3, resolution: 2 }).setOrigin(1, .5).setName('settings-tutorial-replay')
    .setInteractive({ useHandCursor: true });
  const sync = () => t.setText(tutorialSeen() ? '重看新手引导' : '下次重看引导 ✓').setColor(tutorialSeen() ? '#d9c7a3' : GOLD);
  sync();
  t.on('pointerover', () => t.setAlpha(.8)).on('pointerout', () => t.setAlpha(1)).on('pointerdown', () => { setTutorialSeen(false); try { localStorage.removeItem('im_tut_lessons'); } catch { /* ignore */ } sync(); }); // 连同按关分课的「看过的课」一起清（systems/Tutorial.ts TUTORIAL_LESSONS_KEY）
  return t;
}
