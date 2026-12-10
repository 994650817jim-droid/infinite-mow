import { fieldFootScale } from '../data/fieldTroopActions';
import { requestFieldAttack, readyFieldAttack } from '../systems/FieldTroopActions';
import { FIELD_PAINT } from '../ui/FieldPaint';
import {visualTextureKey} from '../systems/ReadableTextures';
import {figureCorrection,sheetFigureHeight} from '../systems/SpriteMetrics';
import {isV2Texture, V2_TROOP_SCALE, v2TroopGround} from '../systems/ArtStyle';
import Phaser from 'phaser';
import { WALK_DIRECTIONS, walkRow } from '../systems/GroundMotion';
import { DEPTH } from '../config';
import { ENEMY_DEFS, type EnemyDef } from '../data/enemies';
import type { Ally } from './Ally';
import type { EnemyKind } from '../types';
import { presenceScale } from '../systems/BossPresence';
import { ShieldPose, type HeldShieldFace } from '../rules/formationShield';
import { drawHeldShield, guardBodySheet, heldShield } from './AllyShield';

/** 敌人（含精英与 Boss）：数值 + sprite；AI 行为在 GameScene 中调度。 */
let enemyUidSeq = 0;
const WALK_STRIDES: Partial<Record<EnemyKind, number>> = { infantry: 11, shield: 13, archer: 12, cavalry: 12, elite: 15 };

/**
 * 受击闪白：一次多久、闪完多久才能再闪（连击时不再一直是白剪影）；
 * 全场每 windowMs 最多 budget 个敌人闪白（含 DeathFx 死亡闪白）——范围技一下打中一大片时不会整群变成白剪影（2026-11-20 攻击特效检查）。
 */
export const HIT_FLASH = { ms: 60, gapMs: 160, budget: 6, windowMs: 100, /** 战场物件受击：暖色着色（不刷白）。 */ propTint: 0xffc89a } as const;
let flashWindowAt = -Infinity, flashUsed = 0;
/** 申请一个闪白名额（受击闪白 / 死亡闪白共用）；本窗口用完返回 false。 */
export function takeFlashSlot(now: number): boolean {
  if (now - flashWindowAt >= HIT_FLASH.windowMs || now < flashWindowAt) { flashWindowAt = now; flashUsed = 0; }
  if (flashUsed >= HIT_FLASH.budget) return false;
  flashUsed++; return true;
}

export class Enemy {
  static spawnSeq = 0;
  isSupplySlot=false;
  /** 可破坏障碍（用户 11-19「攻击逻辑也要加上打障碍物」）：补给箱 / 酒罐 / 油桶 / 军旗 / 敌营 / 箭楼 / 城门 / 绳索 / 火油车等，没敌人时自动索敌会去打。BattlefieldSupplies 放物件时设 true；不该被自动打的（断桥）设回 false。 */
  breakable=false;
  /** 首领的护法符柱（BossMoveset wards）：符柱没全碎时首领几乎不受伤，自动索敌先打它（GameScene.priorityWeaponTarget）。 */
  ward=false;
  /** 关卡锁定目标（摧毁型关卡的营寨等，StageObjectives 设）：虽然是补给槽位的物件，武器照样当敌人打。 */
  lockTarget=false;
  readonly uid: number = (enemyUidSeq += 1);
  /** 每次 spawn 递增的实例 ID：池复用后仍能区分新旧生成。 */
  spawnId = 0;
  targetAlly: Ally | null = null;
  targetLife = 0;
  readonly scene: Phaser.Scene;
  readonly sprite: Phaser.GameObjects.Image;
  readonly shadow: Phaser.GameObjects.Image;

  kind: EnemyKind = 'infantry';
  /** 普通杂兵临时步动：记录基础缩放与相位。 */
  baseScaleY = 1;
  /** 额外体型倍率（副将放大等）：v2 图每帧按 V2_TROOP_SCALE 重算缩放，单改 setScale 会被冲掉，所以记在这里。spawn 时归 1。 */
  sizeMul = 1;
  /** 素材比例校正倍数（按行走表标准身高统一攻击表与个别画小的帧）。 */
  frameScale = 1;
  private stepStretch = 0;
  private baseOriginY = .5;
  /** 步伐相位：每 1.0 换一帧；按实际速度自适应步幅，慢速被挤动时也保持每秒约 7 次换帧。 */
  private stepPhase = 0;
  walkPhase = Math.random() * Math.PI * 2;
  /** 四方向行走（仅普通步兵启用）。 */
  static walkEnabled = true;
  walkSheet = '';
  attackSheet = '';
  /** 出手时长超过 360ms 时（蓄力），蓄力段停在攻击图的第几帧（张梁砍击用 1 = 抬刀）。 */
  windupCol = 0;
  attackUntil = 0;
  /** 由专属控制器自己推着走、自己调 updateWalk 的敌人（2-3 吕布）：场景的通用步态更新跳过它，否则那一帧位移为 0 会把步态计时清零，变成定格平移。 */
  externalWalk = false;
  /** 帧后被额外推着走的距离（BossPace 放大首领步子）：下一次 updateWalk 计进步频，免得步子跟不上位移（滑步）；不参与「被击退」判定。 */
  extraWalk = 0;
  poseUntil = 0;
  chargeSheet = '';
  chargeState: 'none' | 'warn' | 'charge' | 'recover' = 'none';
  chargeAt = 0;
  chargeHit = false;
  chargeVx = 0;
  chargeVy = 0;
  private chargeFrame = '';
  private attackFrame = '';
  direction: 'down' | 'up' | 'left' | 'right' = 'down';
  private frameElapsed = 0;
  private walkDistance = 0;
  /** 本帧开始位置：用于碰撞/分离后的真实位移判断步态。 */
  frameStartX = 0;
  frameStartY = 0;
  intentDx = 0;
  intentDy = 0;
  moveVx = 0;
  moveVy = 0;
  private facingVx = 0;
  private facingVy = 0;
  private walking = false;
  private walkTimer = 0;
  private appliedFrame = '';
  def: EnemyDef = ENEMY_DEFS.infantry;
  /** 盾牌兵两段血（data/shields.ts）：当前盾值与上限，0 表示没有盾。 */
  shieldHp = 0;
  shieldMax = 0;
  formationShieldMember=false;
  private guardPose?:ShieldPose;
  private guardImage?:Phaser.GameObjects.Image;
  private guardNow=0;
  private get heavyGuard():boolean { return this.walkSheet.includes('xiliang_shield'); }
  setFormationShield(member:boolean, heading:number|null, now:number):void {
    this.formationShieldMember=member;
    this.guardNow=now;
    const lowered=!member || this.shieldHp<=0 || now<Math.max(this.attackUntil,this.contactPoseUntil,this.stunUntil,this.routUntil) || !!this.withdrawUntil;
    if(!this.guardPose && (lowered || heading===null))return;
    this.guardPose??=new ShieldPose();
    const angle=this.direction==='left'?Math.PI:this.direction==='right'?0:this.direction==='up'?-Math.PI/2:Math.PI/2;
    this.guardPose.set(lowered?null:heading,now,angle);
    if(this.guardPose.heading===null && this.guardImage?.visible){this.guardImage.setVisible(false);this.sprite.setFlipX(false);}
  }
  get guardShieldFace():HeldShieldFace|null {
    if(!this.active || this.shieldHp<=0 || this.guardNow<Math.max(this.attackUntil,this.contactPoseUntil,this.stunUntil,this.routUntil))return null;
    return this.guardPose?.face(this,this.heavyGuard,this.guardNow,this.walking?Math.sin(this.stepPhase)*.9:0)??null;
  }
  catchShield(now:number):void { this.guardPose?.hit(now); }
  drawFormationShield():void {
    const face=this.guardShieldFace;
    if(!face){this.guardImage?.setVisible(false);return;}
    this.guardImage=heldShield(this.scene,this.heavyGuard,this.guardImage,this.walkSheet);
    this.guardImage.setTint(this.baseTint);
    drawHeldShield(this.guardImage,face,this.sprite.depth);
    if(!this.walkSheet || !this.scene.textures.exists(this.walkSheet))return;
    const dir=WALK_DIRECTIONS[walkRow(face.nx,face.ny,WALK_DIRECTIONS.indexOf(this.direction))];
    this.direction=dir;
    const flip=dir==='left' && isV2Texture(this.walkSheet);
    this.sprite.setTexture(guardBodySheet(this.scene,this.walkSheet),(flip?'right':dir)+'_'+(this.walking?Math.floor(this.stepPhase)%4:0))
      .setFlipX(flip);
  }
  hp = 1;
  maxHp = 1;
  active = false;
  /** 最近一次受击来自我方部曲 / 随行（死亡特效据此找来源方向；主将和弹道都从主将出手，按主将位置算）。 */
  lastHitFromAlly = false;
  /** 最近一次受击是不是「重击」（暴击 / 马超冲锋 / 张飞大喝）：死亡时击飞。 */
  lastHitHeavy = false;
  lastStrikeAngle?:number;
  private flinchX=0;
  private flinchY=0;
  invulnerable = false;
  controlImmune = false;
  /** Special controllers may keep physical prop collision while immune to crowd control. */
  collidesWithPropsWhileImmune = false;
  ownsBossWalk = false;
  stunUntil = 0;
  /** 张辽「震慑」层数 / 最后叠层时间、「溃逃」到期时间、溃兵踩踏冷却（weapons/zhangliaoWeapon.ts）。 */
  zhenshe = 0; zhensheAt = 0; routUntil = 0; trampleAt = 0;
  /** 首领登场「鸣金让道」（data/bossClear.ts）：退开到此时刻撤走；退开速度。0 = 没在退。 */
  withdrawUntil = 0; withdrawVx = 0; withdrawVy = 0;
  /** 首领阶段防拖（data/bossStall.ts）：首领可交战（不无敌、不在城头 / 过场）的累计毫秒、震怒层数、染红前的底色。 */
  engagedMs = 0; rageStacks = 0; rageTint0 = 0xffffff;
  /** 曹操「军令」标记到期时间（weapons/mengdeWeapon.ts；受伤加成在 CharacterPassives.vulnerability）。 */
  junlingUntil = 0;
  /** P3：甘宁铁索钩钩过的到期时间（被钩过的被击杀才攒「锦帆」）；P3 火攻（甘宁 / 祝融）着火标记到期时间。 */
  hookedUntil = 0; p3BurnUntil = 0;
  martialSlow = 1;
  martialSlowUntil = 0;
  /** 首领出招间隔倍率与截止（诸葛亮八阵图 3 级；ArcBossV2 系首领在 toIdle 时读）。 */
  gapSlowMul = 1;
  gapSlowUntil = 0;

  flashUntil = 0; flashReadyAt = 0;
  /** 受击后仰（打击感 2026-11-17）：压扁结束时间与强度 0–1 */
  private recoilUntil = 0;
  private recoilMs = 90;
  private squash = 0;
  baseTint = 0xffffff;
  contactCd = 0;
  shootCd = 0;
  dashCd = 0;
  dashUntil = 0;
  orbitCd = 0;
  dashVx = 0;
  dashVy = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.shadow = scene.add.image(0, 0, 'shadow').setDepth(DEPTH.enemy - 1).setAlpha(0.5).setVisible(false);
    this.sprite = scene.add.image(0, 0, 'enemy_infantry').setDepth(DEPTH.enemy).setVisible(false);
  }

  get x(): number {
    return this.sprite.x;
  }

  get y(): number {
    return this.sprite.y;
  }

  get radius(): number {
    return this.def.radius;
  }

  spawn(x: number, y: number, def: EnemyDef, hpScale: number, now: number): void {
    // 首领 ×1.4、精锐 ×1.15：身体判定半径跟显示体型同倍（BossPresence；招式范围不变）
    const grow = presenceScale(def.kind);
    this.def = grow !== 1 ? { ...def, radius: def.radius * grow } : def;
    def = this.def;
    this.kind = def.kind;
    this.martialSlow=1;this.martialSlowUntil=0;this.gapSlowMul=1;this.gapSlowUntil=0;
    this.spawnId = (Enemy.spawnSeq += 1); this.engagedMs = 0; this.rageStacks = 0; this.rageTint0 = 0xffffff;
    this.breakable = false; this.ward = false;
    this.hp = Math.round(def.hp * hpScale);
    this.shieldHp = this.shieldMax = 0;
    this.setFormationShield(false,null,now);
    this.guardImage?.setVisible(false);
    this.sprite.setFlipX(false);
    this.maxHp = this.hp;
    this.active = true;
    this.invulnerable = false;
    this.controlImmune = false;
    this.collidesWithPropsWhileImmune = this.ownsBossWalk = false;
    this.stunUntil = 0;
    this.zhenshe = 0; this.zhensheAt = 0; this.routUntil = 0; this.trampleAt = 0; this.withdrawUntil = 0; this.withdrawVx = 0; this.withdrawVy = 0; this.junlingUntil = 0; this.hookedUntil = 0; this.p3BurnUntil = 0;
    this.targetAlly = null; this.targetLife = 0;
    this.flashUntil = 0; this.flashReadyAt = 0;
    this.recoilUntil = 0; this.squash = 0;
    this.flinchX=this.flinchY=0; this.lastStrikeAngle=undefined;
    this.contactCd = 0;
    this.shootCd = 1 + Math.random();
    this.dashCd = 1.5;
    this.dashUntil = 0;
    this.orbitCd = 0;
    const aiScale: Record<string, number> = {
      enemy_infantry: 46 / 128,
      enemy_archer: 46 / 128,
      enemy_shield: 50 / 128,
      enemy_cavalry: 68 / 128,
      enemy_elite: 78 / 128,
      boss_zhangjiao: 120 / 192,
      boss_lubu: 110 / 64,
    };
    const visualScale = aiScale[def.texture] ?? (def.kind === 'boss' ? 1.45 : def.kind === 'elite' ? 1.35 : def.kind === 'cavalry' ? 1.4 : def.kind === 'shield' ? 1.5 : 1.6);
    this.sprite
      .setOrigin(.5)
      .setTexture(def.texture)
      .setScale(visualScale)
      .setPosition(x, y)
      .setVisible(true)
      .setActive(true)
      .setAlpha(1)
      .clearTint();
    this.baseTint = def.tint ?? 0xffffff;
    if (this.baseTint !== 0xffffff) this.sprite.setTint(this.baseTint);
    this.sprite.setRotation(0);
    this.baseScaleY = visualScale; this.sizeMul = 1;
    this.walkPhase = Math.random() * Math.PI * 2;
    this.direction = 'down';
    this.frameElapsed = 0;
    this.walkDistance = 0;
    this.frameStartX = x;
    this.frameStartY = y;
    this.externalWalk = false;
    this.extraWalk = 0;
    this.intentDx = 0;
    this.intentDy = 0;
    this.moveVx = this.moveVy = this.facingVx = this.facingVy = 0;
    this.walking = false;
    this.walkTimer = 0;
    this.appliedFrame = '';
    this.walkSheet = '';
    const walkSheets: Partial<Record<EnemyKind, string>> = {
      infantry: 'enemy_infantry_walk_sheet',
      shield: 'enemy_shield_walk_sheet',
      archer: 'enemy_archer_walk_sheet',
      cavalry: 'enemy_cavalry_run_sheet',
      elite: 'enemy_officer_walk_sheet',
    };
    const sheetKey = def.walkVisual?.texture ?? walkSheets[this.kind];
    if (sheetKey && Enemy.walkEnabled && this.scene.textures.exists(sheetKey)) {
      this.walkSheet = sheetKey;
      // 行走表为 96 帧：按该兵种目标显示高度重新定缩放（校尉 78px、步兵 46px…）
      const displayHeights: Partial<Record<EnemyKind, number>> = {
        infantry: 46, shield: 50, archer: 46, cavalry: 68, elite: 78,
      };
      const displayH = displayHeights[this.kind] ?? 66;
      // 普通兵按人物实际像素身高统一：不同章节/批次的素材留白不同，按格子缩放会一高一矮。
      const figureTarget: Partial<Record<EnemyKind, number>> = { infantry: 48, archer: 46, shield: 50 };
      const median = figureTarget[this.kind] && !def.walkVisual?.matched ? sheetFigureHeight(this.scene, sheetKey) : undefined;
      this.sprite.setScale(median ? figureTarget[this.kind]! / median : def.walkVisual?.scale ?? displayH / 96);
      // 首帧：行走表都有 down_0；数字帧的首领图（徐荣等，由首领控制器接管帧）没有，取第一帧——取不到的帧 Phaser 会画整张图集（2026-11-19 全面检查 #9）
      const sheetTex = this.scene.textures.get(sheetKey), firstFrame = sheetTex.has('down_0') ? 'down_0' : (sheetTex.getFrameNames()[0] ?? 'down_0');
      const frameH = this.scene.textures.getFrame(sheetKey, firstFrame)?.height ?? 96;
      this.sprite.setOrigin(.5, (def.walkVisual?.groundY ?? 94 / 96) - def.radius * .72 / (frameH * this.sprite.scaleY));
      this.baseScaleY = this.sprite.scaleY;
      this.baseOriginY = this.sprite.originY;
      this.frameScale = 1;
      this.applyFrame(this.walkSheet, firstFrame);
      this.appliedFrame = firstFrame;
    }
    if (def.texture === 'boss_lubu' && this.scene.textures.get('boss_lubu').has('down_0')) {
      // v2：288 格 × 0.5（1080p 像素 1:1），脚底 256/288；v1：256 格显示 218
      if (isV2Texture('boss_lubu')) this.sprite.setTexture('boss_lubu', 'down_0').setScale(V2_TROOP_SCALE).setOrigin(.5, 256 / 288 - def.radius * .7 / 144);
      else this.sprite.setTexture('boss_lubu', 'down_0').setScale(218 / 256).setOrigin(.5, .875 - def.radius * .7 / 218);
      this.baseScaleY = this.sprite.scaleY;
    }
    this.fieldAttack = !def.attackVisual && this.kind !== 'boss' ? requestFieldAttack(this.scene, this.walkSheet) : '';
    this.contactPoseUntil = 0;
    this.attackSheet = '';
    this.attackUntil = 0;
    this.poseUntil = 0;
    this.attackFrame = '';
    if (!def.walkVisual && this.kind === 'archer' && this.scene.textures.exists('enemy_archer_attack_sheet')) {
      this.attackSheet = 'enemy_archer_attack_sheet';
    }
    if(def.attackVisual&&this.scene.textures.exists(def.attackVisual))this.attackSheet=def.attackVisual;
    this.chargeSheet = '';
    this.chargeState = 'none';
    this.chargeAt = 0;
    this.chargeHit = false;
    this.chargeVx = 0;
    this.chargeVy = 0;
    this.chargeFrame = '';
    if (this.kind === 'cavalry' && this.scene.textures.exists('enemy_cavalry_charge_sheet')) {
      this.chargeSheet = 'enemy_cavalry_charge_sheet';
    }
    const shadowSize = def.kind === 'boss'
      ? { w: 120, h: 50 }
      : def.kind === 'elite'
        ? { w: 70, h: 28 }
        : def.kind === 'cavalry'
          ? { w: 66, h: 26 }
          : def.kind === 'shield'
            ? { w: 54, h: 22 }
            : { w: 48, h: 19 };
    const shadowScale = this.walkSheet === 'nz_elephant_walk' ? (def.walkVisual?.v2Mul ?? 1) : 1;
    this.shadow
      .setVisible(true)
      .setPosition(x, y + def.radius * 0.7)
      .setDisplaySize(shadowSize.w * shadowScale, shadowSize.h * shadowScale)
      .setRotation(0);
    void now;
  }

  /** 盾破：换成无盾造型（同章步兵行走表），保留生命、位置与编号；keepLook 时只去掉盾值（飞熊军等专属造型）。 */
  dropShield(look: EnemyDef | null): void {
    this.shieldHp = 0;
    this.guardImage?.setVisible(false);this.sprite.setFlipX(false);
    if (look) this.reskin(look);
  }
  /** 换造型（行走表 / 攻击表 / 色调），保留生命、位置与编号：碎盾换步兵、董卓正式图加载完成后换图。 */
  reskin(look: EnemyDef): void {
    const sheet = look.walkVisual?.texture ?? 'enemy_infantry_walk_sheet';
    this.def = {...this.def, texture: look.texture, walkVisual: look.walkVisual, attackVisual: look.attackVisual, tint: look.tint};
    this.baseTint = look.tint ?? 0xffffff; this.sprite.clearTint(); if (this.baseTint !== 0xffffff) this.sprite.setTint(this.baseTint);
    if (!Enemy.walkEnabled || !this.scene.textures.exists(sheet)) return;
    this.walkSheet = sheet; this.attackSheet = look.attackVisual && this.scene.textures.exists(look.attackVisual) ? look.attackVisual : '';
    this.fieldAttack = !look.attackVisual && this.kind !== 'boss' ? requestFieldAttack(this.scene, sheet) : '';
    this.contactPoseUntil = 0; this.attackFrame = '';
    const median = !look.walkVisual?.matched ? sheetFigureHeight(this.scene, sheet) : undefined;
    this.sprite.setScale(median ? 48 / median : look.walkVisual?.scale ?? 46 / 96);
    const frameH = this.scene.textures.getFrame(sheet, 'down_0')?.height ?? 96;
    this.sprite.setOrigin(.5, (look.walkVisual?.groundY ?? 94 / 96) - this.def.radius * .72 / (frameH * this.sprite.scaleY));
    this.baseScaleY = this.sprite.scaleY; this.baseOriginY = this.sprite.originY;
    this.appliedFrame = ''; this.applyFrame(this.walkSheet, `${this.direction}_0`); this.appliedFrame = `${this.direction}_0`;
  }

  deactivate(): void {
    this.active = false;
    this.guardImage?.setVisible(false);
    this.moveVx = this.moveVy = this.facingVx = this.facingVy = 0;
    this.intentDx = this.intentDy = 0;
    this.sprite.setVisible(false).setActive(false);
    this.shadow.setVisible(false);
  }

  /** 根据实际移动向量切换朝向；主轴判定 + 迟滞，避免斜向抖动。 */
  startCharge(now: number, dir: 'down' | 'up' | 'left' | 'right'): void {
    if (!this.chargeSheet) return;
    this.chargeState = 'warn';
    this.chargeAt = now + 450;
    this.chargeHit = false;
    this.direction = dir;
    // 冲锋表现复用奔跑表（v1 charge 表切图有边缘/朝向问题，暂不使用）；v2 冲锋表干净，直接用：勒马蓄势帧
    const chargeArt = this.chargeArt;
    if (chargeArt) { this.applyFrame(chargeArt, `${dir}_0`); this.chargeFrame = `${dir}_0`; this.sprite.setTint(0xff8888); return; }
    if (this.walkSheet) this.applyFrame(this.walkSheet, `${dir}_${this.def.walkVisual ? 0 : 1}`);
    this.chargeFrame = this.walkSheet ? `${dir}_${this.def.walkVisual ? 0 : 1}` : '';
    this.sprite.setTint(0xff8888);
  }

  updateChargeVisual(now: number): void {
    if (!this.chargeSheet || this.chargeState === 'none') return;
    if (this.chargeState === 'warn' && now >= this.chargeAt) {
      this.chargeState = 'charge';
      this.chargeAt = now + 600;
      this.sprite.setTint(this.baseTint);
    } else if (this.chargeState === 'charge' && now >= this.chargeAt) {
      this.chargeState = 'recover';
      this.chargeAt = now + 350;
    } else if (this.chargeState === 'recover' && now >= this.chargeAt) {
      this.chargeState = 'none';
      this.sprite.setTint(this.baseTint);
      this.chargeFrame = '';
    }
    if (this.chargeState === 'none') return;
    const chargeArt = this.chargeArt;
    if (chargeArt) {
      // v2 冲锋表 4 帧：0 勒马蓄势 / 1~2 冲刺交替 / 3 收缰
      const col = this.chargeState === 'warn' ? 0 : this.chargeState === 'charge' ? 1 + Math.floor(now / 110) % 2 : 3, key = `${this.direction}_${col}`;
      if (key !== this.chargeFrame) { this.applyFrame(chargeArt, key); this.chargeFrame = key; }
      return;
    }
    if (!this.walkSheet) return;
    const v2Walk = isV2Texture(this.walkSheet);
    // 专属动作载入前，继续使用本兵种的奔跑帧。
    const frame = this.def.walkVisual ? (this.chargeState === 'charge' ? Math.floor(now / (v2Walk ? 70 : 90)) % 4 : 0) : this.chargeState === 'charge' ? 2 : 1;
    const key = `${this.direction}_${frame}`;
    if (key !== this.chargeFrame) {
      this.applyFrame(visualTextureKey(this.scene,this.walkSheet), key);
      this.chargeFrame = key;
    }
    if (!v2Walk) return;
    const side = this.direction === 'right' ? 1 : this.direction === 'left' ? -1 : 0;
    this.sprite.setRotation(this.chargeState === 'charge' ? side * .1 : this.chargeState === 'warn' ? -side * .04 : 0);
    if (this.chargeState === 'charge' && now >= this.nextDustAt) { this.nextDustAt = now + 55; this.kickDust(); }
  }

  /** 冲锋尘土：马蹄后方一团淡黄褐烟尘，0.35 秒散开。 */
  private nextDustAt = 0;
  private kickDust(): void {
    const dx = this.direction === 'right' ? -1 : this.direction === 'left' ? 1 : 0, dy = this.direction === 'down' ? -1 : this.direction === 'up' ? 1 : 0;
    const x = this.x + dx * (this.radius + 6) + (Math.random() - .5) * 10, y = this.y + this.radius * .7 + dy * 8 + (Math.random() - .5) * 4;
    const puff = this.scene.add.image(x, y, FIELD_PAINT, 'furrow').setDisplaySize(16 + Math.random() * 8, 8 + Math.random() * 4).setTint(0xb89a6a).setAlpha(.55).setDepth(this.sprite.depth - .5);
    this.scene.tweens.add({targets: puff, scaleX: puff.scaleX * 2.2, scaleY: puff.scaleY * 1.8, alpha: 0, y: y - 6, duration: 350, ease: 'Quad.easeOut', onComplete: () => puff.destroy()});
  }
  /** 只有通用敌骑（没有专属行走图）才用 v2 通用冲锋表；专属骑兵换成通用冲锋表，冲锋时会变成另一个人。 */
  private get chargeArt(): string {
    if (this.def.walkVisual) return readyFieldAttack(this.scene, this.fieldAttack) ? this.fieldAttack : '';
    return isV2Texture(this.chargeSheet) ? this.chargeSheet : '';
  }
  /** Chapter-controlled charge: the controller owns movement and collision. Only stamp its painted pose. */
  showChargePhase(now: number, angle: number, phase: number): void {
    if (!readyFieldAttack(this.scene, this.fieldAttack)) return;
    const dx=Math.cos(angle),dy=Math.sin(angle);
    this.direction=Math.abs(dx)>Math.abs(dy)?(dx<0?'left':'right'):(dy<0?'up':'down');
    const frame=`${this.direction}_${phase}`;
    if(this.sprite.texture.key!==this.fieldAttack || this.sprite.frame.name!==frame)this.applyFrame(this.fieldAttack,frame);
    this.poseUntil=now+80;
    this.appliedFrame='';
  }
  private fieldAttack = '';
  private contactPoseUntil = 0;
  private contactPoseAt = 0;
  private contactPoseSheet = '';

  // Contact attacks already dealt damage this tick. Show contact and recovery without locking AI movement.
  showContactPose(now: number, dx: number, dy: number, preserveHold = false): boolean {
    if (this.kind === 'boss' || this.kind === 'archer' || this.chargeState !== 'none' || this.attackUntil > now) return false;
    const sheet = this.fieldAttack || this.attackSheet;
    if (!isV2Texture(sheet) || !readyFieldAttack(this.scene, sheet)) return false;
    if(this.formationShieldMember){this.guardImage?.setVisible(false);this.sprite.setFlipX(false);}
    this.contactPoseSheet = sheet;
    this.direction = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
    this.contactPoseAt = now;
    if (preserveHold && this.def.walkVisual) this.attackUntil = now + 360;
    this.contactPoseUntil = Math.max(now + 180, this.attackUntil);
    this.attackFrame = '';
    this.updateAttackVisual(now);
    return true;
  }

  startAttack(now: number, dir: 'down' | 'up' | 'left' | 'right'): void {
    if(this.formationShieldMember){this.sprite.setFlipX(false);this.guardImage?.setVisible(false);}
    this.contactPoseUntil = 0;
    if (readyFieldAttack(this.scene, this.fieldAttack)) this.attackSheet = this.fieldAttack;
    if (!this.attackSheet && !this.def.walkVisual && !this.fieldAttack) return;
    this.attackUntil = now + 360;
    this.attackFrame = '';
    this.direction = dir;
    // Walk-only assets hold a neutral pose; never impersonate an attack animation.
    if (!this.attackSheet) {
      if (this.walkSheet) this.applyFrame(this.walkSheet, `${dir}_0`);
      return;
    }
    this.attackFrame = this.def.attackVisual || isV2Texture(this.attackSheet) ? `${dir}_0` : `atk_${dir}_0`;
    this.applyFrame(visualTextureKey(this.scene,this.attackSheet), this.attackFrame);
  }

  /** 接触帧固定在 180ms。旧式两帧图集沿用原先的放箭别名。 */
  updateAttackVisual(now: number): void {
    if (this.contactPoseUntil > now) {
      const frame = `${this.direction}_${now - this.contactPoseAt < 90 ? 2 : 3}`;
      if (frame !== this.attackFrame) { this.applyFrame(this.contactPoseSheet, frame); this.attackFrame = frame; }
      return;
    }
    if (this.contactPoseUntil) { this.contactPoseUntil = 0; this.appliedFrame = ''; }
    if (this.attackUntil <= now) {
      if (this.attackUntil > 0) this.appliedFrame = '';
      this.attackUntil = 0;
      return;
    }
    if (!this.attackSheet) return;
    const remain = this.attackUntil - now;
    const col = remain > 180 ? 0 : 1;
    const key = this.def.attackVisual || isV2Texture(this.attackSheet) ? `${this.direction}_${remain > 360 ? this.windupCol : Math.min(3,Math.max(0,Math.floor((360-remain)/90)))}`/* 出手时长 >360ms 时开头会算出 -1 帧 */ : `atk_${this.direction}_${col}`;
    if (key !== this.attackFrame) {
      this.applyFrame(visualTextureKey(this.scene,this.attackSheet), key);
      this.attackFrame = key;
    }
  }

  hasPaintedStrike(now: number): boolean {
    return this.contactPoseUntil > now || (this.attackUntil > now && !!this.attackSheet && isV2Texture(this.attackSheet));
  }

  holdAttackPose(now: number, angle: number, duration: number): void {
    if (!this.def.walkVisual || !this.walkSheet) return;
    this.poseUntil = now + duration;
    this.direction = Math.abs(Math.cos(angle)) > Math.abs(Math.sin(angle)) ? (Math.cos(angle) < 0 ? 'left' : 'right') : (Math.sin(angle) < 0 ? 'up' : 'down');
    this.applyFrame(this.walkSheet, `${this.direction}_0`);
    this.appliedFrame = '';
  }

  /** 专属控制器推着冲锋 / 快跑时出走路帧（帧按跑过的距离推进、朝向随跑向）；配合 externalWalk（通用步态别再改帧）。11-19「张梁移动和动作有问题」：冲锋整段定格平移。 */
  driveRun(dx: number, dy: number, stride: number): void {
    if (!this.walkSheet) return;
    const m = Math.hypot(dx, dy); if (m < .01) return;
    this.direction = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
    this.walkDistance += m; this.walking = true;
    const tex = visualTextureKey(this.scene, this.walkSheet), key = `${this.direction}_${Math.floor(this.walkDistance / stride) % 4}`;
    if (key !== this.appliedFrame || this.sprite.texture.key !== tex) { this.applyFrame(tex, key); this.appliedFrame = key; }
  }
  updateWalk(dt: number, dx: number, dy: number): void {
    if (!this.walkSheet) return;
    if (this.contactPoseUntil > 0 || this.attackUntil > 0 || this.chargeState !== 'none' || this.poseUntil > ((this.scene as Phaser.Scene & { combatNow?: number }).combatNow ?? 0)) return;
    const moved = Math.hypot(dx, dy), extra = this.extraWalk; this.extraWalk = 0;
    const actualSpeed = (moved + extra) / Math.max(dt, 0.0001);
    const intentSpeed = Math.hypot(this.intentDx, this.intentDy) / Math.max(dt, 0.0001);
    // 按实际位移判定走路：与蜀军缠斗、相互挤开、被友军推着走时也播放步伐，避免定格站立帧“平移”。
    // 单帧位移远超自身步速视为被击退/冲撞，不算走路。
    const startSpeed = Math.min(12, this.def.speed * .18);
    const stopSpeed = Math.min(5, this.def.speed * .08);
    const shoved = moved > Math.max(5, this.def.speed * Math.max(dt, 1 / 60) * 2.5);
    const wantsMove = !shoved && actualSpeed >= startSpeed;
    if (wantsMove) this.walkTimer += dt;
    else if (!shoved) this.walkTimer = 0;
    if (this.walkTimer >= 0.06) this.walking = true;
    if (actualSpeed < stopSpeed) this.walking = false;
    const intended = intentSpeed >= startSpeed;

    // The newer 4-frame Yellow Turban sheets have a short, readable step cycle.
    const stride = this.walkSheet==='yellow_spear_walk'?7:this.walkSheet.startsWith('yellow_')?10:WALK_STRIDES[this.kind] ?? 18;
    if (this.walking && !shoved) {
      // 朝向跟随自己的移动意图；纯被推挤时保持原朝向（不随推力乱转身）。
      const blend = 1 - Math.exp(-12 * dt);
      const fx = intended ? this.intentDx : 0, fy = intended ? this.intentDy : 0;
      if (intended) {
        this.facingVx += (fx / Math.max(dt, .0001) - this.facingVx) * blend;
        this.facingVy += (fy / Math.max(dt, .0001) - this.facingVy) * blend;
      }
      const next = intended && Math.hypot(this.facingVx, this.facingVy) > stopSpeed
        ? WALK_DIRECTIONS[walkRow(this.facingVx, this.facingVy, WALK_DIRECTIONS.indexOf(this.direction))]
        : this.direction;
      if (next !== this.direction && this.frameElapsed > 0.16) {
        this.direction = next;
        this.frameElapsed = 0;
      }
      this.frameElapsed += dt;
      this.walkDistance += moved + extra;
      // Tie cadence to travelled distance so eased movement and low FPS stay in sync, but never
      // slower than ~7 frame changes per second (slow archers / crowd-pushed units no longer slide).
      const effStride = Math.min(stride, Math.max(4, actualSpeed / 7));
      this.stepPhase += (moved + extra) / effStride;
    } else if (!this.walking) {
      this.walkDistance = 0;
      this.stepPhase = 0;
    }
    const frame = this.walking ? Math.floor(this.stepPhase) % 4 : 0;
    const key = `${this.direction}_${frame}`;
    if (key !== this.appliedFrame || this.sprite.texture.key !== visualTextureKey(this.scene,this.walkSheet)) {
      this.applyFrame(visualTextureKey(this.scene,this.walkSheet), key);
      this.appliedFrame = key;
    }
    // 步伐感：4 帧一个循环 = 两步，每步一次轻微的身体伸缩与左右重心摆动（左脚 / 右脚方向相反）。
    // 以前按“每帧一次”起伏（一循环跳 4 下）、整个人抬离地面 2.5px、摆 0.06 弧度，看起来一跳一跳（v1 / v2 都一样）。
    // 现在锚点在脚底不动（脚踏实地），只让上身随步伐伸缩约 2.5%（头顶约 1.2px）、摆约 0.015 弧度。
    const step = this.walking ? Math.sin(Math.PI * this.stepPhase / 2) : 0;
    // At a shuffle the four animation cels carry the motion; keep the body at its native proportions.
    const strideWeight = Math.min(1, Math.max(0, (actualSpeed - 14) / 16));
    this.stepStretch = Math.abs(step) * strideWeight;
    this.sprite.setRotation(step * .015);
    this.applyScale();
  }

  /** 设置帧并按素材比例校正缩放；非行走调用会清除步伐摆动。 */
  private applyFrame(key: string, frame: string): void {
    this.sprite.setTexture(key, frame);
    if (isV2Texture(key)) {
      // 人物画风 v2：0.5 倍（1080p 像素 1:1），脚底 = 帧高-7；行走 / 攻击格子大小可以不同，按当前帧重算锚点
      const fh = this.sprite.frame.height || 96;
      this.baseScaleY = V2_TROOP_SCALE * (this.def.walkVisual?.v2Mul ?? fieldFootScale[this.walkSheet] ?? 1) * this.sizeMul;
      this.baseOriginY = v2TroopGround(fh) - this.def.radius * .72 / (fh * this.baseScaleY);
      this.frameScale = 1;
    } else
    this.frameScale = this.walkSheet && this.kind !== 'boss' && !this.def.walkVisual?.matched ? figureCorrection(this.scene, this.walkSheet, key, frame) : 1;
    this.stepStretch = 0;
    this.sprite.setRotation(0);
    this.applyScale();
  }

  /** 设额外体型倍率（v1 / v2 图都持久；spawn 后调用）。 */
  setSizeMul(k: number): void {
    const r = k / this.sizeMul; this.sizeMul = k;
    if (!this.walkSheet) { this.sprite.setScale(this.sprite.scaleX * r, this.sprite.scaleY * r); return; }
    this.baseScaleY *= r; this.applyScale();
  }

  private applyScale(): void {
    if (!this.walkSheet) return;
    const k = this.baseScaleY * this.frameScale;
    this.sprite.setScale(k * (1 - .012 * this.stepStretch) * (1 + .14 * this.squash), k * (1 + .026 * this.stepStretch) * (1 - .12 * this.squash));
    // 不再抬高原点：脚底始终贴着阴影（以前每步整体上移 2.5px，像在跳）。
    // Offset the picture around its fixed feet; the sprite's world position is also its collision center.
    this.sprite.setOrigin(.5 - this.flinchX*this.squash / Math.max(1,this.sprite.displayWidth),
      this.baseOriginY - this.flinchY*this.squash / Math.max(1,this.sprite.displayHeight));
  }

  /**
   * 受击：原画短暂着暖色 HIT_FLASH.ms；闪完要隔 HIT_FLASH.gapMs 才能再闪（2026-11-20 用户截图「敌将旁边一大块白色剪影」：
   * 连击每 50ms 一下时旧写法每下都重新闪白，敌人 97% 的帧都是一整块白剪影）。
   */
  flash(now: number, overlay=false): boolean {
    if (now < this.flashReadyAt || !takeFlashSlot(now)) return false;
    if(overlay){
      this.flashReadyAt=now+HIT_FLASH.ms+HIT_FLASH.gapMs;
      return true;
    }
    this.flashUntil = now + HIT_FLASH.ms; this.flashReadyAt = now + HIT_FLASH.ms + HIT_FLASH.gapMs;
    // 战场物件（栅栏 / 拒马 / 营帐 / 城门等补给格）：不整块刷白，只短暂着暖色——2026-11-20 制作人巡检截图「栅栏整个纯白剪影、像贴图丢失」：
    // 部曲 / 主将连着打物件时每 220ms 白 60ms，截图常拍到整块白剪影。复原同样走 updateVisual（setTint(baseTint)）。
    if (this.isSupplySlot) this.sprite.setTint(HIT_FLASH.propTint);
    else this.sprite.setTint(this.kind === 'elite' ? 0xff9a77 : 0xffb098);
    return true;
  }

  /** 受击后仰：横向压扁一下再弹回；push 像素沿 angle 方向轻推（首领 / 不受控的单位只压扁不推）。 */
  contactPose(now:number,angle:number,pixels:number):void {
    if(this.kind==='boss' || this.isSupplySlot || !this.walkSheet)return;
    const lean=pixels*(this.kind==='elite' || this.kind==='cavalry' ? .58 : 1);
    this.flinchX=Math.cos(angle)*lean;
    this.flinchY=Math.sin(angle)*lean;
    this.hitRecoil(now,angle,0);
  }

  hitRecoil(now: number, angle: number, push: number, ms = 90): void {
    if (this.isSupplySlot) return; // 营垒 / 营寨 / 城门等补给格：可以被打（锁定），但不被击退挪位（碰撞框、耐久条跟着物件）
    if (this.kind === 'boss' || !this.walkSheet) return; // 首领的缩放由各首领控制器管，不在这里压扁
    this.recoilUntil = now + ms; this.recoilMs = ms; this.squash = 1; this.applyScale();
    if (push > 0 && !this.controlImmune && this.def.behavior !== 'wall') this.sprite.setPosition(this.sprite.x + Math.cos(angle) * push, this.sprite.y + Math.sin(angle) * push);
  }

  updateVisual(now: number): void {
    if (this.squash > 0) { this.squash = now >= this.recoilUntil ? 0 : (this.recoilUntil - now) / this.recoilMs; if (!this.squash) this.flinchX=this.flinchY=0; this.applyScale(); }
    if (this.flashUntil > 0 && now >= this.flashUntil) {
      this.flashUntil = 0;
      this.sprite.setTint(this.baseTint);
    }
  }
}
