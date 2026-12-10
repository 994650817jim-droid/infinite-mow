import type Phaser from 'phaser';
import type {Enemy} from '../entities/Enemy';
import type {ArmyThreat} from '../rules/retinueTactics';
import {FieldPaint} from '../ui/FieldPaint';

type Point = {x:number; y:number};
type Role = 'shield' | 'archer';
type Phase = 'forming' | 'aim' | 'release' | 'reload' | 'done';
type Member = {unit:Enemy; id:number; file:number; role:Role; sight?:Point; aim?:Point; lane?:ArmyThreat; lastAim:number; atHero:boolean};
type Spawn = (kind:Role,x:number,y:number)=>Enemy|null;
const files:ReadonlyArray<readonly [Role,number]> = [
  ['shield',-1], ['archer',0], ['archer',-1], ['shield',1], ['archer',1],
];
const living = (m:Member) => m.unit.active && m.unit.spawnId === m.id;

/** An opening formation drawn from Yanjin's ordinary spawn budget. All times use combatNow. */
export class YanjinVolley {
  private members = new Map<Enemy,Member>();
  private posted = 0;
  private deadline = 0;
  private endsAt = 0;
  private phase:Phase = 'forming';
  private anchor?:Point;
  private focus?:Member;
  private readonly ink:FieldPaint;
  private readonly flags:FieldPaint;
  private readonly caption:Phaser.GameObjects.Text;

  constructor(scene:Phaser.Scene, private hero:Point, private warnings:Map<object,ArmyThreat>,
    private move:(e:Enemy,nx:number,ny:number,dt:number)=>void,
    private arrow:(e:Enemy,p:Point,atHero:boolean)=>void, private readonly atCart=false) {
    this.ink=new FieldPaint(scene,8);
    this.flags=new FieldPaint(scene,46);
    this.caption=scene.add.text(0,0,'',{fontSize:'14px',color:'#fff0ce',stroke:'#37251e',strokeThickness:3})
      .setOrigin(.5,1).setDepth(46).setVisible(false);
  }
  enlist(now:number,spawn:Spawn):Enemy|null {
    if(this.atCart || this.phase!=='forming' || this.posted===files.length || now<800 || now>15000)return null;
    this.anchor??={x:this.hero.x+125,y:this.hero.y-172};
    const [role,file]=files[this.posted],x=this.anchor.x+file*(role==='shield'?40:67),y=this.anchor.y+(role==='shield'?75:0);
    if(Math.hypot(x-this.hero.x,y-this.hero.y)<90)return null;
    const e=spawn(role,x,y);
    if(e){
      if(!this.posted){this.deadline=now+10000;this.endsAt=now+30000;}
      this.members.set(e,{unit:e,id:e.spawnId,file,role,atHero:false,lastAim:0});
      this.posted++;
    }
    return e;
  }
  /** Replace part of this ambush with a single battery covering the last stretch to its actual cart. */
  coverRaid(now:number,horse:Point,cart:Point,budget:number,spawn:Spawn):number {
    if(!this.atCart || this.anchor || this.phase!=='forming' || budget<2)return 0;
    const dx=cart.x-horse.x,dy=cart.y-horse.y,d=Math.hypot(dx,dy);
    if(d<100)return 0;
    const ux=dx/d,uy=dy/d;
    const crossing={x:cart.x-ux*Math.min(d*.4,136),y:cart.y-uy*Math.min(d*.4,136)};
    // Prefer the accessible flank beside the hero, but never put a formation on top of them.
    const sides=[1,-1].map(side=>({x:crossing.x-uy*side*154,y:crossing.y+ux*side*154,side}))
      .sort((a,b)=>Math.hypot(a.x-this.hero.x,a.y-this.hero.y)-Math.hypot(b.x-this.hero.x,b.y-this.hero.y));
    const post=sides.find(p=>Math.hypot(p.x-this.hero.x,p.y-this.hero.y)>150)??sides[1];
    this.anchor=post;
    for(const [role,file] of files.slice(0,budget)){
      const offset=file*(role==='archer'?48:36),depth=role==='shield'?56:0;
      const e=spawn(role,post.x+ux*offset+uy*depth*post.side,post.y+uy*offset-ux*depth*post.side);
      if(!e)continue;
      const sight={x:crossing.x+ux*offset,y:crossing.y+uy*offset};
      this.members.set(e,{unit:e,id:e.spawnId,role,file,sight,lastAim:0,atHero:false});
      this.posted++;
    }
    this.deadline=now+1400;this.endsAt=now+15000;
    return this.posted;
  }
  cancelFocus(){this.focus=undefined;}
  endCover(){if(this.atCart && this.anchor && this.phase!=='done')this.stop();}
  target(range:number,bodyRadius:boolean){
    const m=this.focus;
    return m && living(m) && Math.hypot(m.unit.x-this.hero.x,m.unit.y-this.hero.y)<=range+(bodyRadius?m.unit.radius:0)?m.unit:null;
  }
  private archers(){return [...this.members.values()].filter(m=>this.atCart && m.role==='archer' && living(m));}
  selectAt(point:Point){
    this.focus=this.archers().find(m=>m.unit.sprite.getBounds().contains(point.x,point.y));
    return !!this.focus;
  }
  padTargets(){
    return this.archers().map(m=>({dist:Math.hypot(m.unit.x-this.hero.x,m.unit.y-this.hero.y),current:this.focus===m,select:()=>{this.focus=m;}})).filter(t=>t.dist<=600);
  }
  tick(now:number) {
    if(this.phase==='done')return;
    this.ink.clear();this.flags.clear();
    for(const m of this.members.values())this.warnings.delete(m);
    if(!this.posted){if(!this.atCart && now>15000)this.stop();return;}
    if(this.focus && living(this.focus)){
      const {x,y}=this.focus.unit;
      this.flags.stamp('standard',x+11,y-48,15,22);
    }
    const bows=[...this.members.values()].filter(m=>m.role==='archer' && living(m));
    if(now>=this.endsAt || (!bows.length && (this.phase!=='forming' || now>=this.deadline))){this.stop();return;}
    if(this.phase==='release'){
      this.phase='reload';this.deadline=now+3400;
      for(const m of bows){m.aim=undefined;m.lane=undefined;}
    } else if((this.phase==='forming' && ((!this.atCart && this.posted===files.length) || now>=this.deadline)) ||
              (this.phase==='reload' && now>=this.deadline)){
      this.phase='aim';this.deadline=now+1550;
    } else if(this.phase==='aim' && now>=this.deadline)this.phase='release';
    if(!bows.length){this.caption.setVisible(false);return;}
    const center=(bows.find(m=>m.file===0)??bows[0]).unit;
    this.caption.setPosition(center.x,center.y-42).setVisible(true)
      .setText(this.phase==='reload'?'装填':this.phase==='aim'?'举弓':this.phase==='release'?'齐射':'盾弓列阵');
  }
  step(e:Enemy,dt:number,target:Point,now:number):boolean {
    const m=this.members.get(e);
    if(!m || !living(m) || !this.anchor)return false;
    if(m.role==='shield'){
      const dx=target.x-this.anchor.x,dy=target.y-this.anchor.y,d=Math.hypot(dx,dy)||1;
      const reach=Math.min(78,d),side=m.file*Math.min(40,d*.4);
      this.walkTo(e,this.anchor.x+(dx*reach-dy*side)/d,this.anchor.y+(dy*reach+dx*side)/d,dt);
    } else {
      e.moveVx=e.moveVy=0;
      if(this.phase==='aim'){
        const at=m.sight??target,dx=at.x-e.x,dy=at.y-e.y,d=Math.hypot(dx,dy);
        if(!m.aim && this.deadline-now>=1200 && d>1 && d<460){
          m.aim={x:dx/d,y:dy/d};m.atHero=!m.sight && target===this.hero;
          m.lane={kind:'line',x:e.x,y:e.y,radius:546,angle:Math.atan2(dy,dx),halfWidth:8};
          e.startAttack(now,Math.abs(dx)>Math.abs(dy)?(dx<0?'left':'right'):(dy<0?'up':'down'));
          if(e.attackUntil>now)e.attackUntil=this.deadline+180;
        }
        if(m.aim){
          m.lastAim=now;
          if(m.lane){m.lane.x=e.x;m.lane.y=e.y;this.warnings.set(m,m.lane);}
          // Same ray and lifetime as the existing 210 px/s enemy arrow.
          if(m.lane)this.ink.arrowLane(e.x,e.y,m.lane.angle!,m.lane.radius,m.lane.halfWidth!*2,1-(this.deadline-now)/1550);
        }
      } else if(this.phase==='release' && m.aim && now-m.lastAim<=dt*1000+1){
        const {x,y}=m.aim;m.aim=undefined;
        this.arrow(e,{x:e.x+x*546,y:e.y+y*546},m.atHero);
      }
    }
    return true;
  }
  private walkTo(e:Enemy,x:number,y:number,dt:number){
    const dx=x-e.x,dy=y-e.y,d=Math.hypot(dx,dy);
    const scale=d>3?Math.min(1,d/18)/d:0;
    this.move(e,dx*scale,dy*scale,dt);
  }
  stop(){
    for(const m of this.members.values()){
      this.warnings.delete(m);
      if(living(m) && m.role==='archer')m.unit.shootCd=Math.max(m.unit.shootCd,2.4);
    }
    this.phase='done';this.focus=undefined;this.members.clear();this.ink.clear();this.flags.clear();this.caption.setVisible(false);
  }
  destroy(){
    for(const m of this.members.values())this.warnings.delete(m);
    this.members.clear();this.ink.destroy();this.flags.destroy();this.caption.destroy();
  }
}
