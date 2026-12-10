import {fieldPaintFor, FIELD_PAINT} from '../ui/FieldPaint';
import Phaser from 'phaser';
import type { Ally } from '../entities/Ally';
import type { Enemy } from '../entities/Enemy';
import type { SpatialGrid } from './SpatialGrid';
import { DEPTH } from '../config';
import { arrowEntry } from '../rules/borrowedArrow';
import { shieldEntry } from '../rules/formationShield';
import type { StrikeContact } from './StrikeContact';

interface Arrow { active: boolean; launched: boolean; owner: Ally; lifeId: number; target: Enemy; spawnId: number; due: number; x: number; y: number; vx: number; vy: number; ttl: number; damage: number; image: Phaser.GameObjects.Image | null; starOrder?:number;
  bow:boolean; aimX:number; aimY:number; targetLift:number; handLift:number; flightLength:number; traveled:number; action?:number }
/** Logical arrows have no gameplay cap; a small reusable display pool bounds visual cost. */
export class LegionProjectiles {
  blocked?: (fromX: number, fromY: number, toX: number, toY: number) => boolean;
  bowReleased?: (owner:Ally, due:number)=>void;
  sampleBlocked?: (fromX:number, fromY:number, toX:number, toY:number, victim?:Enemy)=>boolean;
  private readonly shots: Arrow[] = [];
  private readonly free:Arrow[]=[];
  private readonly images: Phaser.GameObjects.Image[] = [];
  private rendered = 0;
  private readonly impacts: Array<{x:number;y:number;until:number}> = [];
  private readonly near: Enemy[] = [];
  private readonly gfx: Phaser.GameObjects.Graphics;
  constructor(private readonly scene: Phaser.Scene) { this.gfx = scene.add.graphics().setDepth(DEPTH.projectile - .1); }
  fire(owner: Ally, target: Enemy, damage: number, due: number,starOrder?:number,action?:number): void {
    const shot = this.free.pop();
    const state = { active: true, launched: false, owner, lifeId: owner.lifeId, target, spawnId: target.spawnId, due, x: owner.x, y: owner.y, vx: 0, vy: 0, ttl: 0, damage, image: null,starOrder,
      bow:owner.kind==='archer',aimX:target.x,aimY:target.y,targetLift:Math.min(38,target.radius*1.5),handLift:0,flightLength:1,traveled:0,action };
    if (shot) Object.assign(shot, state); else this.shots.push(state);
  }
  clear(): void { for (const s of this.shots) if (s.active) this.release(s); this.gfx.clear(); this.impacts.length = 0; }
  get count(): number { return this.shots.filter(s => s.active).length; }
  update(dt: number, now: number, grid: SpatialGrid<Enemy>, damage: (e: Enemy, amount: number,owner?:Ally,life?:number,issued?:number,contact?:StrikeContact) => void): void {
    this.gfx.clear();
    for (const s of this.shots) {
      if (!s.active || now < s.due) continue;
      if ((!s.launched || !s.bow) && (!s.target.active || s.target.spawnId !== s.spawnId)) { this.release(s); continue; }
      let step=dt;
      if (!s.launched) {
        if (!s.owner.active || s.owner.lifeId !== s.lifeId) { this.release(s); continue; }
        if(s.bow && s.action!==undefined && (s.owner.attackStarted!==s.action || s.owner.attackUntil<s.due || s.owner.ai.recall)) { this.release(s); continue; }
        const speed = s.bow ? 540 : 650;
        let angle:number;
        if(s.bow){
          const hand=s.owner.bowHand(s.due);
          s.x=hand.x;s.y=s.owner.y;s.handLift=s.y-hand.y;
          s.flightLength=Math.max(1,Math.hypot(s.aimX-s.x,s.aimY-s.y));
          angle=Math.atan2(s.aimY-s.y,s.aimX-s.x);
          this.bowReleased?.(s.owner,s.due);
          if(this.sampleBlocked?.(s.owner.x,s.owner.y,s.x,s.y,s.target)){this.release(s);continue;}
          step=Math.min(dt,Math.max(0,(now-s.due)/1000));
        }else{
          const launchY=s.owner.warbandOwner==='player'?s.owner.y:s.owner.y-12;
          angle=Math.atan2(s.target.y-launchY,s.target.x-s.owner.x);
          s.x=s.owner.x+Math.cos(angle)*15;s.y=launchY+Math.sin(angle)*15;
        }
        s.vx = Math.cos(angle) * speed; s.vy = Math.sin(angle) * speed; s.ttl = .9; s.launched = true;
        if (s.owner.view && this.rendered < 96) {
          s.image = this.images.pop() ?? this.scene.add.image(0, 0, FIELD_PAINT,'arrow').setDepth(DEPTH.projectile);
          s.image.setDisplaySize(s.bow ? 28 : 23, 5).setOrigin(s.bow?1:.5,.5).setRotation(angle).setTint(0xffe0a3).setVisible(true); this.rendered++;
        }
      }
      const ax = s.x, ay = s.y; s.x += s.vx * step; s.y += s.vy * step; s.ttl -= step;
      const dx = s.x - ax, dy = s.y - ay, length2 = dx * dx + dy * dy;
      let first: Enemy | null = null, firstT = Infinity, shielded:boolean|undefined;
      const distance=Math.sqrt(length2);
      const liftAt=(traveled:number)=>s.handLift+(s.targetLift-s.handLift)*Math.min(1,traveled/s.flightLength);
      const lift0=liftAt(s.traveled),lift1=liftAt(s.traveled+distance);
      for (const e of grid.query((ax + s.x) / 2, (ay + s.y) / 2, distance / 2 + 56, this.near)) {
        if (!e.active) continue;
        const deployed=s.bow && e.formationShieldMember;
        const face=deployed?e.guardShieldFace:null;
        const entry=face?shieldEntry({x:ax,y:ay-lift0},dx,dy+lift0-lift1,face):Infinity;
        const guarded=Number.isFinite(entry);
        const t=guarded?entry:arrowEntry(ax,ay,dx,dy,e.x,e.y,e.radius + (s.bow?0:3));
        if(t<=1 && t<firstT){first=e;firstT=t;shielded=deployed?guarded:undefined;}
      }
      const fraction=first?firstT:1, px=ax+dx*fraction, py=ay+dy*fraction;
      // A targetable supply's collision footprint may extend past its hit circle. Still stop at any intervening wall.
      const coverTarget=first??(s.target.active && s.target.spawnId===s.spawnId?s.target:undefined);
      const covered=s.bow && this.sampleBlocked?this.sampleBlocked(ax,ay,px,py,coverTarget):this.blocked?.(ax,ay,px,py);
      if(covered){this.release(s);continue;}
      s.traveled+=Math.sqrt(length2)*fraction;
      const mix=Math.min(1,s.traveled/s.flightLength);
      const lift=s.bow?s.handLift+(s.targetLift-s.handLift)*mix:s.owner.warbandOwner==='player'?12:0;
      s.image?.setPosition(px,py-lift);
      if (first) {
        if(!s.bow && s.image && this.impacts.length<24)this.impacts.push({x:first.x,y:first.y-8,until:now+110});
        const contact:StrikeContact|undefined=s.bow?{kind:'archer',x:px,y:py-lift,dx:s.vx/540,dy:s.vy/540,shielded}:undefined;
        const amount=s.damage,owner=s.owner,life=s.lifeId,order=s.starOrder;
        this.release(s);damage(first,amount,owner,life,order,contact);
      }
      else if (s.ttl <= 0) this.release(s);
    }
    for (let i=this.impacts.length-1;i>=0;i--) {
      const p=this.impacts[i]; if(now>=p.until){this.impacts.splice(i,1);continue;}
      fieldPaintFor(this.gfx).stamp('impact',p.x,p.y,14,11,0,(p.until-now)/110);
    }
  }
  private release(s: Arrow): void { s.active = false;this.free.push(s); if (s.image) { s.image.setVisible(false); this.images.push(s.image); s.image = null; this.rendered--; } }
}
