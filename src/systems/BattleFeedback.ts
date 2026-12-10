import type {StrikeContact} from './StrikeContact';
import {fieldPaintFor} from '../ui/FieldPaint';
import Phaser from 'phaser';
import type { Enemy } from '../entities/Enemy';
import { DEPTH } from '../config';
import { enemyArrowTexture } from './ArrowPalette';
import type { HitType } from '../data/hitFeel';
/** 打击感火花（池化）：按攻击类型选现成的手绘序列帧，暴击加大星芒，首领加金属火星。 */
interface Spark { image: Phaser.GameObjects.Image; start: number; until: number; frames: number; }
const SPARK_CAP = 28;
interface Slot { image: Phaser.GameObjects.Image; enemy: Enemy | null; spawnId: number; start: number; duration: number; angle: number; kind: string; active: boolean; death: boolean; elapsed: number; }
/** Reuses supplied art for procedural transitions; not independent hand-drawn attack frames. */
export class BattleFeedback {
  private readonly slots: Slot[] = [];
  private readonly impacts: Array<{x:number;y:number;angle:number;until:number;color:number}> = [];
  private readonly hitSprites:Array<{image:Phaser.GameObjects.Image;start:number;until:number}>=[];
  private readonly sparks: Spark[] = [];
  private readonly lights:Array<{image:Phaser.GameObjects.Image;target:Enemy;life:number;until:number}>=[];
  /** Translucent light preserves the armor and the current animation frame underneath. */
  light(enemy:Enemy,now:number):void {
    if(!this.scene.cameras.main.worldView.contains(enemy.x,enemy.y))return;
    let light=this.lights.find(l=>l.until<=now);
    if(!light){
      if(this.lights.length>=6)return;
      light={image:this.scene.add.image(0,0,enemy.sprite.texture.key).setName('strike-light'),target:enemy,life:0,until:0};
      this.lights.push(light);
    }
    light.target=enemy;light.life=enemy.spawnId;light.until=now+55;
    this.drawLight(light,now);
  }
  private drawLight(l:typeof this.lights[number],now:number):void {
    const sp=l.target.sprite;
    if(now>=l.until || !l.target.active || l.life!==l.target.spawnId || !sp.visible){
      l.image.setVisible(false);l.until=0;return;
    }
    l.image.setTexture(sp.texture.key,sp.frame.name).setPosition(sp.x,sp.y).setOrigin(sp.originX,sp.originY)
      .setScale(sp.scaleX,sp.scaleY).setFlip(sp.flipX,sp.flipY).setRotation(sp.rotation).setDepth(sp.depth+.01)
      .setTintFill(0xfff4d7).setAlpha(.40*Math.min(1,(l.until-now)/32)).setVisible(true);
  }
  /** x/y is already the height of the weapon; never apply the legacy foot offset here. */
  contact(c:StrikeContact,now:number,guard:boolean,crit:boolean,boss:boolean):void {
    if(!this.scene.cameras.main.worldView.contains(c.x,c.y))return;
    const a=Math.atan2(c.dy,c.dx);
    const trail=guard?'fx_drag_sparks':c.kind==='archer'?'refined_impact':'fx_strike_glint';
    const key=this.scene.textures.exists(trail)?trail:'refined_impact';
    const size=guard?31:crit?45:boss?34:c.kind==='archer'?20:c.kind==='spear'?29:25;
    this.spark(key,c.x,c.y,size,a,now,guard?140:crit?150:105,key!=='refined_impact',
      guard?0xffda98:crit?0xffd07c:undefined);
  }
  /** 统计（测试用）：放出的火花数、因上限丢弃的数 */
  readonly sparkStats = { shown: 0, dropped: 0 };
  private readonly impactGfx: Phaser.GameObjects.Graphics;
  constructor(private readonly scene: Phaser.Scene) { this.impactGfx=scene.add.graphics().setDepth(DEPTH.fx); }
  hit(x:number,y:number,angle:number,now:number,source:'melee'|'arrow'|'fire',o:{type?:HitType;crit?:boolean;boss?:boolean}={}):void {
    if(o.crit||o.boss){this.typedHit(x,y,angle,now,source,o);return;}
    if((source!=='fire'||o.type==='spell')&&this.scene.textures.exists('refined_impact')){
      if(!this.scene.cameras.main.worldView.contains(x,y))return;
      let slot=this.hitSprites.find(s=>s.until<=now);
      if(!slot&&this.hitSprites.length<20){slot={image:this.scene.add.image(0,0,'refined_impact',0).setDepth(DEPTH.fx),start:0,until:0};this.hitSprites.push(slot);}
      const sz=o.type==='blunt'?46:o.type==='slash'?38:o.type==='pierce'?32:source==='arrow'?26:34;
      if(slot){if(source==='fire')slot.image.setTint(0xffb070);else slot.image.clearTint();slot.start=now;slot.until=now+180;slot.image.setPosition(x,y-8).setRotation(angle).setFrame(0).setDisplaySize(sz,sz).setAlpha(1).setVisible(true);}
      return;
    }
    if(this.impacts.length>=32)return;
    this.impacts.push({x,y:y-8,angle,until:now+130,color:source==='fire'?0xffbd76:source==='arrow'?0xe9d49c:0xf1ebcc});
  }
  /** 按攻击类型的命中火花：斩击 / 穿刺 / 钝击 / 箭矢 / 法术；暴击叠大星芒；首领叠金属火星。全部是现成手绘序列帧，同屏上限 SPARK_CAP，超出丢弃。 */
  private typedHit(x:number,y:number,angle:number,now:number,source:'melee'|'arrow'|'fire',o:{type?:HitType;crit?:boolean;boss?:boolean}):void {
    if(!this.scene.cameras.main.worldView.contains(x,y))return;
    const type=o.type??(source==='arrow'?'arrow':source==='fire'?'spell':'slash'),cy=y-8;
    // 基础火花：refined_impact（手绘命中星光）按类型改大小 / 色调；穿刺用 strike_glint 星芒
    if(type==='pierce')this.spark('fx_strike_glint',x,cy,30,angle,now,160,true);
    else{const size=type==='blunt'?46:type==='arrow'?26:type==='spell'?32:38;this.spark('refined_impact',x,cy,size,angle,now,180,false,type==='spell'?0xffb070:undefined);}
    if(o.crit)this.spark('fx_strike_glint',x,cy-4,o.boss?64:54,angle,now,200,true,0xffd27a);
    if(o.boss){this.spark('fx_drag_sparks',x-Math.cos(angle)*6,cy,58,angle+Math.PI,now,260,true);if(!o.crit)this.spark('fx_strike_glint',x,cy,40,angle,now,170,true);}
  }
  private spark(key:string,x:number,y:number,size:number,angle:number,now:number,ms:number,add:boolean,tint?:number):void{
    if(!this.scene.textures.exists(key))return;
    let sp=this.sparks.find(s=>s.until<=now);
    if(!sp){if(this.sparks.length>=SPARK_CAP){this.sparkStats.dropped++;return;}sp={image:this.scene.add.image(0,0,key,0).setDepth(DEPTH.fx+.2).setName('hit-spark'),start:0,until:0,frames:1};this.sparks.push(sp);}
    const tex=this.scene.textures.get(key);sp.frames=Math.max(1,tex.frameTotal-1);sp.start=now;sp.until=now+ms;this.sparkStats.shown++;
    sp.image.setTexture(key,0).setPosition(x,y).setRotation(angle).setDisplaySize(size,size).setAlpha(1).setVisible(true).setBlendMode(add?Phaser.BlendModes.ADD:Phaser.BlendModes.NORMAL);
    if(tint===undefined)sp.image.clearTint();else sp.image.setTint(tint);
  }
  /** 当前可见火花数（测试用） */
  liveSparks(now:number):number{return this.sparks.filter(s=>s.until>now).length;}
  attack(enemy: Enemy, angle: number, now: number, duration = 230): void {
    if (!enemy.def.walkVisual || !enemy.walkSheet || enemy.hasPaintedStrike(now)) return;
    enemy.holdAttackPose(now, angle, duration);
    const slot = this.acquire(); if (!slot) return;
    slot.enemy = enemy; slot.spawnId = enemy.spawnId; slot.start = now; slot.duration = duration;
    slot.angle = angle; slot.kind = enemy.kind; slot.death = false; slot.active = true;
    // 弓兵拉弓那支箭也跟阵营色（与射出的箭一致）
    const texture = enemy.kind === 'archer' ? enemyArrowTexture(enemy.sprite.scene, enemy.sprite.texture.key) : enemy.kind === 'cavalry' ? 'spear_thrust' : 'blade';
    slot.image.setTexture(texture, texture === 'spear_thrust' ? 'tight' : undefined).setOrigin(.5).setAlpha(.85).setRotation(angle).setVisible(true);
    this.draw(slot, now);
  }
  death(enemy: Enemy): void {
    const slot = this.acquire(true); if (!slot) return;
    slot.enemy = null; slot.death = true; slot.active = true; slot.elapsed = 0; slot.duration = 420;
    slot.image.setTexture(enemy.sprite.texture.key, enemy.sprite.frame.name).setOrigin(enemy.sprite.originX, enemy.sprite.originY)
      .setPosition(enemy.x, enemy.y).setScale(enemy.sprite.scaleX, enemy.sprite.scaleY).setRotation(0).setAlpha(.85).setVisible(true);
  }
  update(now: number, resultDeltaMs = 0): void {
    for(const l of this.lights)if(l.until)this.drawLight(l,now);
    for(const sp of this.sparks){if(now>=sp.until){if(sp.image.visible)sp.image.setVisible(false);continue;}const t=(now-sp.start)/(sp.until-sp.start);sp.image.setFrame(Math.min(sp.frames-1,Math.floor(t*sp.frames)));}
    for(const slot of this.hitSprites){if(now>=slot.until){slot.image.setVisible(false);continue;}slot.image.setFrame(Math.min(5,Math.floor((now-slot.start)/30)));}
    this.impactGfx.clear();
    for(let i=this.impacts.length-1;i>=0;i--) {
      const p=this.impacts[i],t=(p.until-now)/130;
      if(t<=0){this.impacts.splice(i,1);continue;}
      const size=13+(1-t)*12;
      fieldPaintFor(this.impactGfx).stamp('impact',p.x,p.y,size,size*.88,p.angle,t,p.color);
    }
    for (const slot of this.slots) {
      if (!slot.active) continue;
      if (slot.death) {
        slot.elapsed += resultDeltaMs;
        const t = Math.min(1, slot.elapsed / slot.duration);
        slot.image.setAlpha(.85 * (1 - t)).setRotation(-.22 * t);
        if (t >= 1) this.release(slot);
      } else if (!slot.enemy?.active || slot.enemy.spawnId !== slot.spawnId || now - slot.start >= slot.duration) this.release(slot);
      else this.draw(slot, now);
    }
  }
  clearAttacks(): void { for(const l of this.lights){l.until=0;l.image.setVisible(false);} for(const sp of this.sparks){sp.until=0;sp.image.setVisible(false);} for(const s of this.hitSprites){s.until=0;s.image.setVisible(false);}this.impacts.length=0;this.impactGfx.clear(); for (const slot of this.slots) if (!slot.death) this.release(slot); }
  private acquire(priority = false): Slot | undefined {
    let slot = this.slots.find(s => !s.active);
    if (!slot && this.slots.length < 24) {
      slot = { image: this.scene.add.image(0, 0, 'blade').setDepth(DEPTH.enemy + 2).setVisible(false), enemy: null, spawnId: 0, start: 0, duration: 0, angle: 0, kind: '', active: false, death: false, elapsed: 0 };
      this.slots.push(slot);
    }
    if (!slot && priority) slot = this.slots.find(s => !s.death);
    return slot;
  }
  private release(slot: Slot): void { slot.active = false; slot.enemy = null; slot.image.setVisible(false); }
  private draw(slot: Slot, now: number): void {
    const e = slot.enemy!; const t = Math.max(0, Math.min(1, (now - slot.start) / slot.duration));
    const thrust = slot.kind === 'cavalry'; const bow = slot.kind === 'archer';
    // Bow release stays at the existing 180ms point; contact attacks start at impact, then follow through.
    const reach = bow ? (t < .5 ? 16 - t * 8 : 12 + (t - .5) * 44) : thrust ? 22 + Math.sin(t * Math.PI) * 25 : 24;
    const angle = bow || thrust ? slot.angle : slot.angle + Math.sin(t * Math.PI) * .65;
    slot.image.setPosition(e.x + Math.cos(angle) * reach, e.y - 5 + Math.sin(angle) * reach).setRotation(angle + (bow || thrust ? 0 : Math.PI / 2))
      .setDisplaySize(bow ? 22 : thrust ? 57 : 13, bow ? 6 : thrust ? 10 : e.kind === 'elite' ? 40 : 30)
      .setAlpha((bow && t < .5 ? .5 : .85) * (t < .7 ? 1 : (1 - t) / .3));
  }
}
