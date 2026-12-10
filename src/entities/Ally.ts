import type { SquadTeam } from '../systems/LegionSquadOrders';
import {allyHp} from '../rules/retinue';
import {visualTextureKey} from '../systems/ReadableTextures';
import {figureCorrection} from '../systems/SpriteMetrics';
import {isV2Texture, V2_TROOP_SCALE, v2TroopGround} from '../systems/ArtStyle';
import Phaser from 'phaser';
import { createTacticState } from '../systems/LegionTactics';
import { GroundMotion, WALK_DIRECTIONS, walkRow } from '../systems/GroundMotion';
import { DEPTH, FONT, actorDepth } from '../config';
import { TROOPS, type TroopKind } from '../data/legion';
import { heldShield, drawHeldShield, guardBodySheet } from './AllyShield';
import { ShieldPose, type HeldShieldFace } from '../rules/formationShield';
export type AllyKind = TroopKind;
export interface AllyView { sprite: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text; heldShield?: Phaser.GameObjects.Image }
let sequence = 0;
/** 出手前冲距离（像素）；负数为远程后坐。 */
const LUNGE: Partial<Record<TroopKind, number>> = { spearman: 10, swordsman: 7, guardian: 5, rider: 6, halberdier: 3, archer: -2, crossbowman: -3 };
/** Persistent soldier record; render handles are pooled separately by Legion. */
export class Ally {
  readonly id = ++sequence;
  private campaignHpMultiplier=1;
  applyCampaignHp(multiplier:number):void{const ratio=this.maxHp>0?this.hp/this.maxHp:1;this.campaignHpMultiplier=multiplier;this.maxHp=allyHp(this.def.hp,this.level,multiplier);this.hp=Math.min(this.maxHp,this.maxHp*ratio);}
  active = true; level = 1; hp = 1; maxHp = 1; cooldown = 0; hurtUntil = 0; bossImmuneUntil = 0; attackUntil = 0;
  /** 太史慈「单骑突围」给的护盾：shieldUntil 前挨打先扣 shield（Legion.hurt）。 */
  shield = 0; shieldUntil = 0;
  squad: SquadTeam = 'A';
  /** 演武中归属主将的士兵。回收再招募时由 Legion 按新身份登记。 */
  warbandOwner: 'player' | null = null;
  reserveSoldier=false;
  /** 守城 v2 城防弓手：属于这座城的守军（不占玩家部曲、不进存档、不算战损；Legion.count / exportState / 阵亡数都跳过）。 */
  garrison = false;
  /**
   * 守城 v2 过渡姿态（推梯 / 放滚木 / 泼油，总制作人试玩反馈三）：转身朝城外（下）、前倾、举手 + 出手帧循环——用现有行走 / 出手帧做，
   * 不是手绘动作帧（要补的帧清单见共享笔记 defense-redesign-v2 r10）。
   */
  pose: { kind: 'push' | 'log' | 'oil'; start: number; until: number } | null = null;
  /** 守城 v2：城头上的远程兵往这条线以南（城垛内沿）射时探身前倾；null = 不探身（其它关）。 */
  static leanBelow: number | null = null;
  private aimY = 0;
  lifeId = 0; attackStarted = 0;
  /** 弓兵射击时目标在左侧（攻击表各行都朝右拉弓，向左射时需镜像）。 */
  private aimLeft = false;
  ai = createTacticState();
  slot = 0; simDebt = 0; deathsReported = false;
  /** 军阵移速倍率（FormationRuntime 每帧设；方圆 ×0.9、长蛇 ×1.25）。 */
  formSpeed = 1;
  private px: number; private py: number; private walked = 0;
  private moving = false;
  get isWalking(): boolean { return this.moving; }
  private readonly motion = new GroundMotion();
  private lastMove = -Infinity;
  private dir: 'down' | 'up' | 'left' | 'right' = 'down';
  private readonly guardPose=new ShieldPose();
  private guardNow=0;
  private shieldContact=-Infinity;
  setShieldGuard(heading:number|null,now:number):void {
    this.guardNow=now;
    const shield=this.kind==='swordsman' || this.kind==='guardian';
    this.guardPose.set(shield && !this.pose && !this.guardOpen(now)?heading:null,now,Math.atan2(this.facingY,this.facingX));
  }
  private guardOpen(now:number):boolean {
    return now<this.attackUntil || (now<this.hurtUntil && this.shieldContact<this.hurtUntil-350);
  }
  shieldReadyFor(heading:number):boolean {
    return !!this.guardShieldFace && this.guardPose.ready(heading,this.guardNow);
  }
  get guardShieldFace():HeldShieldFace|null {
    if(!this.active || this.guardOpen(this.guardNow))return null;
    return this.guardPose.face(this,this.kind==='guardian',this.guardNow,this.moving?Math.sin(this.walked/9)*1.1:0);
  }
  catchShield(now:number):void {
    this.shieldContact=now;
    this.guardPose.hit(now);
    this.guardNow=now;
    this.render(now);
  }
  view: AllyView | null = null;
  constructor(readonly scene: Phaser.Scene, x: number, y: number, public kind: TroopKind = 'swordsman', slot = 0) { this.px = x; this.py = y; this.reset(x, y, kind, 1, slot); }
  get def() { return TROOPS[this.kind]; }
  get facingX(): number { return this.dir === 'left' ? -1 : this.dir === 'right' ? 1 : 0; }
  get facingY(): number { return this.dir === 'up' ? -1 : this.dir === 'down' ? 1 : 0; }
  get x(): number { return this.view?.sprite.x ?? this.px; }
  get y(): number { return this.view?.sprite.y ?? this.py; }
  get radius(): number { return this.kind === 'rider' ? 18 : this.def.ranged || this.kind === 'medic' ? 12 : 14; }
  get sprite(): Phaser.GameObjects.Image { if (!this.view) this.attach(Ally.makeView(this.scene)); return this.view!.sprite; }
  get shadow(): Phaser.GameObjects.Image { if (!this.view) this.attach(Ally.makeView(this.scene)); return this.view!.shadow; }
  reset(x: number, y: number, kind: TroopKind, level: number, slot: number): void {
    this.guardPose.set(null,0,0);this.shieldContact=-Infinity;
    this.campaignHpMultiplier=1;this.kind = kind; this.active = true; this.level = level; this.maxHp = allyHp(this.def.hp,level); this.hp = this.maxHp;
    this.motion.stop(); this.lastMove = -Infinity;
    this.squad='A';this.warbandOwner=null;this.reserveSoldier=false;this.garrison=false;this.pose=null;this.lifeId++; this.attackStarted = 0; this.moving = false; this.ai = createTacticState(x, y); this.ai.nextThink = slot % 12 * 17;
    this.px = x; this.py = y; this.slot = slot; this.cooldown = (slot % 10) * .08; this.hurtUntil = this.bossImmuneUntil = this.attackUntil = this.simDebt = this.walked = 0; this.deathsReported = false; this.dir = 'down';
    this.view?.sprite.setPosition(x, y);
  }
  train(level: number): void { const old = this.maxHp; this.level = level; this.maxHp = allyHp(this.def.hp,level,this.campaignHpMultiplier); this.hp = Math.min(this.maxHp, this.hp + this.maxHp - old); }
  upgrade(): void { this.train(Math.min(3, this.level + 1)); }
  push(dx: number, dy: number): void { this.setPosition(this.x + dx, this.y + dy); }
  setPosition(x: number, y: number): void { this.px = x; this.py = y; this.view?.sprite.setPosition(x, y); }
  beginStep(): void { this.moving = false; }
  cancelWalkStep(x:number,y:number):void {
    this.walked=Math.max(0,this.walked-Math.hypot(this.x-x,this.y-y));
    this.setPosition(x,y);
    this.moving=false;
    this.motion.stop();
  }
  /** 地形（河水）移动倍率：有地形层的战场由 GameScene 设置，水里 0.6 */
  static terrainMul: ((x: number, y: number) => number) | null = null;
  moveTo(x: number, y: number, dt: number, speed: number, now: number, preserveFacing = false, immediate = false): void {
    if (Ally.terrainMul) speed *= Ally.terrainMul(this.x, this.y);
    if (now - this.lastMove > dt * 1000 + 5) this.motion.stop();
    this.lastMove = now;
    const dx = x - this.x, dy = y - this.y;
    this.motion.advance(dx, dy, dt, speed, Math.hypot(dx, dy) - 2, immediate);
    const mx = this.motion.vx * dt, my = this.motion.vy * dt, step = Math.hypot(mx, my);
    if (step <= .001) return;
    this.moving = true; this.walked += step;
    if (!preserveFacing) this.dir = WALK_DIRECTIONS[walkRow(mx, my, WALK_DIRECTIONS.indexOf(this.dir))];
    this.push(mx, my);
    if (immediate) this.motion.stop();
  }
  face(x: number, y: number): void { const dx = x - this.x, dy = y - this.y; if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return; this.dir = WALK_DIRECTIONS[walkRow(dx, dy, WALK_DIRECTIONS.indexOf(this.dir))]; }
  attach(view: AllyView): void {
    this.view = view;
    view.sprite.setPosition(this.px, this.py);
    if(this.warbandOwner)view.shadow.setDisplaySize(this.radius*2.2,this.radius*.8).setAlpha(.64);
    this.render(0);
  }
  act(x: number, y: number, now: number, duration: number): void { this.motion.stop(); this.aimLeft = x < this.x; this.aimY = y; this.dir = Math.abs(x - this.x) > Math.abs(y - this.y) ? x < this.x ? 'left' : 'right' : y < this.y ? 'up' : 'down'; this.attackStarted = now; this.attackUntil = now + duration; }
  /** Painted bow grip on the release frame, transformed with the same scale and origin as the actor. */
  bowHand(now:number):{x:number;y:number} {
    if (!this.view) return {x:this.x+(this.aimLeft?-15:15),y:this.y-23};
    this.render(now);
    const s=this.view.sprite;
    const v2=isV2Texture(this.def.art+'_attack_sheet');
    const u=v2?({left:.30,right:.69,up:.35,down:.64}[this.dir]):(this.aimLeft?.16:.84);
    const lx=(u-s.originX)*s.displayWidth, ly=((v2?.50:.49)-s.originY)*s.displayHeight;
    return {x:this.x+lx*Math.cos(s.rotation)-ly*Math.sin(s.rotation),
      y:this.y+lx*Math.sin(s.rotation)+ly*Math.cos(s.rotation)};
  }
  release(): AllyView | null { const v = this.view; if (v) { this.px = v.sprite.x; this.py = v.sprite.y; v.sprite.setVisible(false); v.shadow.setVisible(false); v.label.setVisible(false); v.heldShield?.setVisible(false); } this.view = null; return v; }
  render(now: number): void {
    const v = this.view; if (!v) return; const art = this.def.art, reused = art.startsWith('xiliang'), custom = this.def.walkVisual;
    const sheet = custom?.texture ?? (reused ? `${art}_walk` : `${art}_walk_sheet`);
    const pose = this.pose && now < this.pose.until ? this.pose : null, pp = pose ? Ally.posePhase(pose, now) : null; if (pose) this.dir = 'down';
    const guard=!pose && now>=this.attackUntil?this.guardShieldFace:null;
    const guardDir=guard?WALK_DIRECTIONS[walkRow(guard.nx,guard.ny,WALK_DIRECTIONS.indexOf(this.dir))]:this.dir;
    // The right-hand side view keeps the shield arm free in front of the torso.
    const walkDir=guard && guardDir==='left' && isV2Texture(sheet)?'right':guardDir;
    const recoil=guard?.recoil??0;
    const attack = !custom && !reused && this.kind !== 'medic' && (now < this.attackUntil || (!!pose && this.kind !== 'archer')) && this.scene.textures.exists(`${art}_attack_sheet`);
    const meleeAction=this.kind==='halberdier';
    // These two melee attacks settle immediately. Show the wind-up during the
    // existing cooldown, and the extended shield / spear on the contact tick.
    const instantMelee=this.kind==='guardian'||this.kind==='rider';
    const target=this.ai.target;
    const anticipation=(meleeAction||instantMelee&&!guard&&!pose)&&this.cooldown>0&&this.cooldown<=(instantMelee?.20:.1)&&target?.active&&Math.hypot(target.x-this.x,target.y-this.y)<=this.def.range;
    const progress=Math.max(0,Math.min(1,(now-this.attackStarted)/Math.max(1,this.attackUntil-this.attackStarted)));
    const action = this.def.actionVisual && (now < this.attackUntil || anticipation) && this.scene.textures.exists(this.def.actionVisual.texture);
    const texture = action ? this.def.actionVisual!.texture : attack ? `${art}_attack_sheet` : sheet;
    // 弓兵攻击表的“左”行实为朝右、上下行也朝右拉弓：统一用朝右的侧身拉弓/放箭两帧，目标在左时水平镜像
    const sample = attack && !pose && (this.kind === 'archer' || this.kind === 'swordsman');
    const sampleV2 = (sample || attack && !pose && this.kind==='spearman') && isV2Texture(texture);
    const archerAim = attack && this.kind === 'archer' && !sampleV2;
    const contactPhase=this.kind==='archer'?180/340:this.kind==='spearman'?.4:.5;
    const contactAt=this.attackStarted+(this.kind==='archer'?180:this.kind==='spearman'?120:150);
    const sampleCell=progress<.16?0:now<contactAt?1:progress<.78?2:3;
    let actionDir=this.dir, actionCell=Math.min(3,Math.floor(progress*4));
    if (action && instantMelee) {
      if (now < this.attackUntil) actionCell=progress<.42?2:3;
      else if (target) {
        actionDir=WALK_DIRECTIONS[walkRow(target.x-this.x,target.y-this.y,WALK_DIRECTIONS.indexOf(this.dir))];
        actionCell=this.cooldown>.1?0:1;
      }
    } else if (meleeAction) actionCell=now>=this.attackUntil?0:Math.min(3,1+Math.floor(progress*3));
    const frame = pp && !action ? (attack ? `atk_down_${pp.frame}` : `down_${pp.frame ? 2 : 0}`) : action ? `${actionDir}_${actionCell}` : sampleV2 ? `${this.dir}_${sampleCell}` : attack ? `atk_${archerAim ? 'right' : this.dir}_${progress < (sample?contactPhase:.5) ? 0 : 1}` : `${walkDir}_${!this.moving || (custom||this.kind==='spearman') && now < this.attackUntil ? 0 : Math.floor(this.walked / 14) % 4}`;
    // 人物画风 v2：图集格子更大、像素 1:1（ArtStyle.V2_TROOP_SCALE），按实际帧高换算脚底锚点
    const v2art = isV2Texture(texture), v2fh = v2art ? (this.scene.textures.getFrame(texture, frame)?.height || 96) : 0;
    const scale = v2art ? V2_TROOP_SCALE : custom?.scale ?? (this.kind === 'rider' ? .8 : .58);
    const frameHeight=v2art?v2fh:action&&meleeAction?112:96;
    const ground = v2art?v2TroopGround(v2fh):action&&meleeAction?100/112:custom?.groundY ?? (reused ? .875 : .98);
    // Keep the feet planted; the body follows the weight shift of each step.
    const stepStretch = this.moving && now >= this.attackUntil ? Math.abs(Math.sin(Math.PI * this.walked / 28)) * .022 : 0;
    // 出手动作：沿朝向前冲后收回（远程为后坐），并带轻微伸缩；保持同一角色素材，不冒充独立攻击帧。
    const strike=now<this.attackUntil && !(action&&instantMelee)?Math.sin(progress*Math.PI):0,lunge=(LUNGE[this.kind]??0)*strike,horizontal=this.facingX!==0;
    // 探身往下射：城头上的远程兵射城垛线以南的目标时前倾（朝目标那侧转 lean 弧度、往下沉 3 像素）
    const lean = !pose && Ally.leanBelow !== null && !!this.def.ranged && now < this.attackUntil + 250 && this.y < Ally.leanBelow && this.aimY > Ally.leanBelow;
    const poseSy = pp?.sy ?? 1, poseDy = pp?.dy ?? (lean ? 3 : 0), poseRot = pp?.rot ?? (lean ? (this.aimLeft ? -1 : 1) * .16 : 0);
    const tex=guard?guardBodySheet(this.scene,texture):visualTextureKey(this.scene,texture),corr=texture===sheet||v2art?1:figureCorrection(this.scene,visualTextureKey(this.scene,sheet),tex,frame,!(attack&&!action));
    v.sprite.setVisible(this.active).setTexture(tex, frame).setScale(corr*scale*(1+(horizontal?.07:-.03)*Math.abs(strike)*(lunge?1:0)),corr*scale*(1+(horizontal?-.03:.06)*Math.abs(strike)*(lunge?1:0))*poseSy*(1+stepStretch)).setTint(now < this.hurtUntil ? 0xff9999 : this.def.tint).setOrigin(.5-this.facingX*lunge/((v2art?v2fh:96)*scale), ground - this.radius * .72 / (frameHeight * scale)-this.facingY*lunge/(frameHeight*scale)-poseDy/(frameHeight*scale)).setDepth(actorDepth(this.y + this.radius * .72));
    // Same-character procedural follow-through where independent attack art is still absent.
    const follow=action&&instantMelee?0:strike;
    v.sprite.setRotation((this.kind==='guardian'?follow*.035*(this.facingX||1):this.kind==='rider'?follow*.045*(this.facingX||1):0)+poseRot);
    v.sprite.setFlipX(guard ? guardDir!==walkDir : archerAim && this.aimLeft);
    if(guard){
      const heavy=this.kind==='guardian';
      const image=v.heldShield=heldShield(this.scene,heavy,v.heldShield);
      v.sprite.setScale(v.sprite.scaleX,v.sprite.scaleY*(1-.03*guard.raised-.05*recoil));
      if(now<this.hurtUntil && this.shieldContact>=this.hurtUntil-350)v.sprite.setTint(this.def.tint);
      drawHeldShield(image,guard,v.sprite.depth);
    }else v.heldShield?.setVisible(false);
    v.shadow.setVisible(this.active).setPosition(this.x, this.y + this.radius * .72);
    v.label.setVisible(false);
  }
  /** 过渡姿态的这一刻：用第几帧出手帧（0 蓄力 / 1 出手）、纵向伸缩、往下沉几像素、转多少。推梯 = 0.52 秒一推循环；滚木 / 泼油 = 前 62% 举手（往上抻）、之后出手（前倾往下）。 */
  static posePhase(p: { kind: 'push' | 'log' | 'oil'; start: number; until: number }, now: number): { frame: 0 | 1; sy: number; dy: number; rot: number } {
    const el = now - p.start;
    if (p.kind === 'push') { const shove = (el % 520) / 520 >= .45; return { frame: shove ? 1 : 0, sy: shove ? .93 : .97, dy: shove ? 5 : 2, rot: 0 }; }
    const wind = el / Math.max(1, p.until - p.start) < .62;
    return { frame: wind ? 0 : 1, sy: wind ? 1.07 : .92, dy: wind ? -3 : 6, rot: 0 };
  }
  static makeView(scene: Phaser.Scene): AllyView { return { sprite: scene.add.image(0, 0, 'shu_swordsman_walk_sheet', 'down_0'), shadow: scene.add.image(0, 0, 'shadow').setDisplaySize(35, 14).setAlpha(.5).setDepth(DEPTH.enemy - 1), label: scene.add.text(0, 0, '', { fontFamily: FONT, fontSize: '11px', resolution: 2, stroke: '#162018', strokeThickness: 2 }).setOrigin(.5).setDepth(DEPTH.enemy + 3) }; }
}
