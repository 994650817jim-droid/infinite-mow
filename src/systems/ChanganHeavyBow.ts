import type Phaser from 'phaser';
import type {Enemy} from '../entities/Enemy';
import type {ArmyThreat} from '../rules/retinueTactics';
import {HEAVY_ARROW as H} from '../rules/borrowedArrow';
import {FieldPaint} from '../ui/FieldPaint';

type Point={x:number;y:number};
export class ChanganHeavyBow {
  private posted=0;
  private end=0;
  private next=0;
  private bow?:Enemy;
  private life=0;
  private aim?:ArmyThreat;
  private release=0;
  private impact?:{x:number;y:number;until:number};
  private readonly ink:FieldPaint;
  private readonly caption:Phaser.GameObjects.Text;
  constructor(private scene:Phaser.Scene,private warnings:Map<object,ArmyThreat>,private fire:(e:Enemy,angle:number)=>void){
    this.ink=new FieldPaint(scene,9);
    this.caption=scene.add.text(0,0,'',{fontSize:'14px',color:'#ffdfa5',stroke:'#312419',strokeThickness:3}).setOrigin(.5,1).setDepth(46).setVisible(false);
    scene.events.on('borrowed-arrow-hit',this.onImpact,this);
  }
  private onImpact(x:number,y:number,now:number){this.impact={x,y,until:now+800};}
  enlist(now:number,p:Point,spawn:(kind:'shield'|'archer',x:number,y:number)=>Enemy|null){
    if(this.posted>=2 || now<1500 || now>12000)return null;
    const bow=this.posted===1;
    // Offset the pursuer from the opening shot: lining up the two calls for a lateral move.
    const e=spawn(bow?'archer':'shield',p.x+(bow?178:-104),p.y+(bow?-114:-85));
    if(e){this.posted++;if(bow){this.bow=e;this.life=e.spawnId;this.next=now+1250;this.end=now+H.encounterMs;}}
    return e;
  }
  beforeEnemies(now:number){
    if(!this.bow && !this.impact)return;
    this.warnings.delete(this);this.ink.clear();this.caption.setVisible(false);
    if(this.impact){
      if(now<this.impact.until)this.caption.setPosition(this.impact.x,this.impact.y-40).setText('敌箭误中').setVisible(true);
      else this.impact=undefined;
    }
    const e=this.bow;
    if(!e)return;
    if(!e.active || e.spawnId!==this.life || now>=this.end){this.stop();return;}
  }
  afterEnemies(now:number){
    // The regular enemy loop skipped a stunned, turned or retreating shooter.
    if(this.aim && !this.warnings.has(this))this.cancel(now);
  }
  step(e:Enemy,now:number,p:Point):boolean{
    if(e!==this.bow || e.spawnId!==this.life)return false;
    e.moveVx=e.moveVy=0;
    if(!this.aim && now>=this.next){
      const dx=p.x-e.x,dy=p.y-e.y,d=Math.hypot(dx,dy);
      if(d<1 || d>460)return true;
      this.release=now+H.windup;
      this.aim={kind:'line',x:e.x,y:e.y,angle:Math.atan2(dy,dx),radius:H.reach,halfWidth:H.radius};
      e.startAttack(now,Math.abs(dx)>Math.abs(dy)?(dx<0?'left':'right'):(dy<0?'up':'down'));
      e.attackUntil=this.release+180;
    }
    const lane=this.aim;
    if(!lane)return true;
    if(Math.hypot(e.x-lane.x,e.y-lane.y)>12){this.cancel(now);return true;}
    lane.x=e.x;lane.y=e.y;
    const a=lane.angle!;
    if(now>=this.release){
      this.fire(e,a);this.cancel(now);return true;
    }
    this.warnings.set(this,lane);
    this.caption.setPosition(e.x,e.y-40).setText('重箭蓄势').setVisible(true);
    this.ink.arrowLane(e.x,e.y,a,H.reach,H.radius*2,1-(this.release-now)/H.windup);
    return true;
  }
  private cancel(now:number){this.warnings.delete(this);this.aim=undefined;this.next=now+H.reload;}
  stop(){
    this.posted=2;this.aim=undefined;this.warnings.delete(this);
    if(this.bow?.active && this.bow.spawnId===this.life)this.bow.shootCd=Math.max(this.bow.shootCd,2.4);
    this.bow=undefined;this.ink.clear();this.caption.setVisible(false);
  }
  destroy(){this.scene.events.off('borrowed-arrow-hit',this.onImpact,this);this.warnings.delete(this);this.ink.destroy();this.caption.destroy();}
}
