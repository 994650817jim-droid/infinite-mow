import type {StrikeContact} from './StrikeContact';
import type {Enemy} from '../entities/Enemy';
import type {BuildState} from '../data/builds';
import type {FieldOwner} from '../rules/fieldBudget';

export type Point={x:number;y:number};
export type VariantSource='venom'|'engine'|FieldOwner|'bow_cross'|'bow_line'|'ride_drive'|'ride_return'|'might_relay'|'might_parry';
export type VariantCue='fire_bulwark'|'fire_recall'|'bow_cross'|'bow_line';
export const BOW_LINE_RANGE=360;
export function bowLineRangeReason(distance:number){
  return distance<8?'离标太近':distance>BOW_LINE_RANGE?'超出360步':'';
}
export type VariantHitContext=[source?:VariantSource,receipt?:{killed:boolean},contact?:StrikeContact];
export type GuardAttack=Point&{kind:'normal'|'boss'};
export type RootAttack={fire?:string;bow?:string;might?:string;owner:SchoolVariantCombat;origin:Point;walk:Point;rideSeq?:number;used:Set<string>};
export function legalVariantTarget(e:Enemy){return e.active&&e.hp>0&&!e.invulnerable&&!e.isSupplySlot&&!e.ward&&e.def.behavior!=='wall';}
type CrossMark={e:Enemy;life:number;until:number;root:RootAttack;at:Point};
function angleChanged(a:Point,b:Point,c:Point){
  const x=a.x-c.x,y=a.y-c.y,u=b.x-c.x,v=b.y-c.y,ab=Math.hypot(x,y)*Math.hypot(u,v);
  return ab>1 && (x*u+y*v)<=ab*.5;
}
export interface SchoolHost {
  now():number; live():boolean; origin():Point; heading():Point; weaponBase():number;
  nearby(x:number,y:number,r:number):Enemy[]; sight?(): (from:Point,to:Point)=>boolean;
  impact(e:Enemy,damage:number,source:VariantSource):void;ray(a:Point,b:Point,source:VariantSource,now:number):void;
  notice(text:string):void;
  chargeBonus?(e:Enemy):number; pierced?(e:Enemy):boolean;
  comboStep?(e:Enemy):number;
  rideRelease?(e:Enemy,raw:number):void;
  clearFire?(owner:FieldOwner):void; recallFire?():boolean; ownedFire?(id:FieldOwner):number;
  fireReady?():boolean; bulwark?(at:Point):boolean;
  cue?(id:VariantCue,at:Point):void;
}
export class SchoolVariantCombat {
  private fire?:FieldOwner;
  private firstFire:{root:RootAttack;at:Point}|null=null;
  private might?:string;
  private chains=new WeakMap<Enemy,{life:number;count:number;until:number;root:RootAttack}>();
  private chain=0;
  private chainUntil=0;
  private transfer:{life:number;amount:number;until:number;root:RootAttack}|null=null;
  private stance=0;
  private guardUntil=0;
  private guardFace:Point={x:1,y:0};
  private counterUntil=0;
  private spent=0;
  private relayStored=0;
  private relayFinish=[0,0,0,0,0];
  private ride?:string;
  private rideStart:Point={x:0,y:0};
  private rideWalk:Point={x:0,y:0};
  private rideSeq=0;
  private rideRatio=0;
  private returnUntil=0;
  private backReady=false;
  private bow?:string;
  private cross:CrossMark|null=null;
  private pin:Point|null=null;
  get groundPin():Readonly<Point>|null{return this.pin;}
  private arrowAt=0;
  private aimReason='';
  private walk:Point={x:0,y:0};
  readonly triggers:Partial<Record<VariantSource,number>>={};
  constructor(private build:BuildState, private h:SchoolHost){}
  private note(id:VariantSource){this.triggers[id]=(this.triggers[id]??0)+1;}
  sync(){
    const might=this.build.variantFor('chain');
    if(this.might!==might){
      this.might=might;this.chains=new WeakMap();this.chain=0;this.chainUntil=0;this.transfer=null;this.stance=0;this.guardUntil=0;this.counterUntil=0;
    }
    const ride=this.build.variantFor('stored_edge');
    if(ride!==this.ride){this.ride=ride;this.restartRide();}
    const bow=this.build.variantFor('concentration');
    if(bow!==this.bow){this.bow=bow;this.cross=null;this.pin=null;this.aimReason='';this.arrowAt=Math.max(this.arrowAt,this.h.now()+2500);}
    const fire=this.build.variantFor('napalm') as FieldOwner|undefined;
    if(this.fire!==fire){if(this.fire)this.h.clearFire?.(this.fire);this.firstFire=null;this.fire=fire;}
  }
  meleeBonus(root:RootAttack,e:Enemy){
    const charge=root.rideSeq===this.rideSeq&&this.rideRatio===1?this.h.chargeBonus?.(e)??0:0;
    const m=this.chains.get(e);
    return charge+(this.might==='might_relay'&&root.might===this.might&&m?.life===e.spawnId&&this.h.now()<m.until ? m.count*.04:0);
  }
  private mightHit(root:RootAttack,e:Enemy,raw:number,killed:boolean){
    if(!this.might||root.used.has('might'))return;
    const now=this.h.now(),step=this.h.comboStep?.(e)??1,extra=this.h.pierced?.(e)?3:0;
    if(this.might==='might_parry'){
      root.used.add('might');
      if(this.counterUntil>now){this.counterUntil=0;if(legalVariantTarget(e)){
        this.h.ray(root.origin,e,'might_parry',now);this.h.impact(e,raw*(.65+.06*Math.max(0,this.spent-3)),'might_parry');this.note('might_parry');}
      }else if(this.guardUntil<=now)this.stance=Math.max(this.stance,Math.min(3+extra,this.stance+step));
      return;
    }
    if(this.transfer&&this.transfer.until>now){
      const stored=this.transfer;if(stored.root===root||stored.life===e.spawnId)return;
      this.transfer=null;root.used.add('might');this.chain=0;
      if(legalVariantTarget(e)){this.h.ray(root.origin,e,'might_relay',now);this.h.impact(e,raw*.10*stored.amount,'might_relay');this.note('might_relay');}
      return;
    }
    const old=this.chains.get(e),previous=old?.life===e.spawnId&&now<old.until?old:undefined;
    const count=previous?.root===root?previous.count:Math.min(4+extra,(previous?.count??0)+step);
    this.chains.set(e,{life:e.spawnId,count,until:now+1500,root});this.chain=count;this.chainUntil=now+1500;
    if(killed)this.relayFinish[Math.min(4,count)]++;
    if(killed&&count>=3){this.relayStored++;root.used.add('might');this.transfer={life:e.spawnId,amount:Math.min(4,count),until:now+3000,root};this.chain=0;this.chains.delete(e);}
  }
  guard(damage:number,incoming?:GuardAttack){
    const now=this.h.now();if(!this.h.live()||this.might!=='might_parry'||this.guardUntil<=now)return damage;
    if(!incoming){this.h.notice('此招无法招架');return damage;}
    const p=this.h.origin(),dx=incoming.x-p.x,dy=incoming.y-p.y,len=Math.hypot(dx,dy);
    if(!len||dx*this.guardFace.x+dy*this.guardFace.y<len*.5)return damage;
    this.guardUntil=0;this.counterUntil=now+3000;this.h.notice(incoming.kind==='boss'?'截锋减伤 · 可反击':'截锋成功 · 可反击');
    return incoming.kind==='boss'?Math.max(1,Math.round(damage*.65)):0;
  }
  private restartRide(){
    this.rideStart={...this.h.origin()};this.rideWalk={...this.walk};this.rideRatio=0;this.returnUntil=0;this.backReady=false;this.rideSeq++;
  }
  movement(dx:number,dy:number){
    this.walk.x+=dx;this.walk.y+=dy;if(!this.ride||(!dx&&!dy))return;
    const p=this.h.origin(),wx=this.walk.x-this.rideWalk.x,wy=this.walk.y-this.rideWalk.y;
    const voluntary=Math.hypot(wx,wy),actual=Math.hypot(p.x-this.rideStart.x,p.y-this.rideStart.y);
    if(this.ride==='ride_drive'){if(this.rideRatio<1)this.rideRatio=Math.min(1,voluntary/240,actual/240);return;}
    if(this.returnUntil&&this.h.now()>this.returnUntil){this.restartRide();return;}
    if(!this.returnUntil&&Math.min(voluntary,actual)>=180)this.returnUntil=this.h.now()+8000;
    if(this.returnUntil&&Math.max(voluntary,actual)<=80)this.backReady=true;
    this.rideRatio=this.backReady?1:this.returnUntil ? .5+.49*Math.max(0,1-(Math.max(voluntary,actual)-80)/100):.5*Math.min(1,voluntary/180,actual/180);
  }
  charge(){return this.rideRatio;}
  private rideHit(root:RootAttack,e:Enemy,raw:number,at:Point){
    if((this.ride!=='ride_drive'&&this.ride!=='ride_return')||root.rideSeq!==this.rideSeq||this.rideRatio<1||root.used.has('ride'))return;
    const id=this.ride;root.used.add('ride');this.restartRide();
    const d=Math.hypot(at.x-root.origin.x,at.y-root.origin.y);
    this.arrow(root.origin,at,raw*(id==='ride_drive'?.45:.65),id,d+100);
    this.h.rideRelease?.(e,raw);
  }
  private arrow(from:Point,to:Point,amount:number,src:'bow_cross'|'bow_line'|'ride_drive'|'ride_return',range:number){
    const dx=to.x-from.x,dy=to.y-from.y,d=Math.hypot(dx,dy);
    if(d<1)return;
    const ux=dx/d,uy=dy/d,end={x:from.x+ux*range,y:from.y+uy*range};
    const visible=this.h.sight?.();
    const targets=this.h.nearby(from.x,from.y,range+40).filter(legalVariantTarget)
      .map(e=>({e,along:(e.x-from.x)*ux+(e.y-from.y)*uy,side:Math.abs((e.x-from.x)*uy-(e.y-from.y)*ux)}))
      .filter(t=>t.along>=0&&t.along<=range+t.e.radius&&t.side<=13+t.e.radius&&(!visible||visible(from,t.e)))
      .sort((a,b)=>a.along-b.along||a.e.spawnId-b.e.spawnId).slice(0,4);
    this.h.ray(from,end,src,this.h.now());this.note(src);
    if(src==='bow_cross')this.h.cue?.(src,to);
    for(const {e} of targets)if(legalVariantTarget(e))this.h.impact(e,amount,src);
  }
  private bowHit(root:RootAttack,e:Enemy,raw:number,at:Point){
    const now=this.h.now();
    if(this.bow==='bow_line'&&!this.pin){
      const p=root.origin;
      if(Math.hypot(at.x-p.x,at.y-p.y)>BOW_LINE_RANGE){this.aimReason='超出360步';return;}
      if(this.h.sight&&!this.h.sight()(p,at)){this.aimReason='墙体遮挡';return;}
      this.pin={...at};this.aimReason='';this.h.cue?.('bow_line',this.pin);return;
    }
    if(this.bow!=='bow_cross'||root.used.has('bow')||!legalVariantTarget(e))return;
    const m=this.cross;
    if(!m||m.until<=now||!legalVariantTarget(m.e)||m.e.spawnId!==m.life){
      root.used.add('bow');this.cross={e,life:e.spawnId,until:now+6000,root,at:{...at}};return;
    }
    if(m.e!==e||root===m.root)return;
    const walkX=root.walk.x-m.root.walk.x,walkY=root.walk.y-m.root.walk.y;
    const volunteer={x:m.root.origin.x+walkX,y:m.root.origin.y+walkY};
    const actual={x:root.origin.x-at.x+m.at.x,y:root.origin.y-at.y+m.at.y};
    if(Math.hypot(walkX,walkY)<24||!angleChanged(m.root.origin,volunteer,m.at)||!angleChanged(m.root.origin,actual,m.at))return;
    this.cross=null;root.used.add('bow');this.arrow(root.origin,at,raw*.55,'bow_cross',Math.min(500,Math.hypot(root.origin.x-at.x,root.origin.y-at.y)+120));
  }
  update(){
    this.sync();const now=this.h.now();
    if(this.firstFire){const pending=this.firstFire;this.firstFire=null;this.dropFire(pending.root,pending.at);}
    if(this.returnUntil&&now>this.returnUntil)this.restartRide();
    if(this.cross&&(this.cross.until<=now||!legalVariantTarget(this.cross.e)||this.cross.e.spawnId!==this.cross.life))this.cross=null;
    if(this.bow==='bow_line'&&now>=this.arrowAt){
      this.arrowAt=now+2500;
      if(this.pin){
        const p=this.h.origin(),d=Math.hypot(p.x-this.pin.x,p.y-this.pin.y);
        this.aimReason=bowLineRangeReason(d)||(this.h.sight&&!this.h.sight()(p,this.pin)?'墙体遮挡':'');
        if(!this.aimReason)this.arrow(p,this.pin,this.h.weaponBase()*.45,'bow_line',BOW_LINE_RANGE);
      }
    }
  }
  private dropFire(root:RootAttack,at:Point){
    if(root.used.has('fire')||this.fire!=='fire_bulwark'||!this.h.fireReady?.())return;
    root.used.add('fire');this.firstFire=null;
    if(this.h.bulwark?.(at))this.h.cue?.('fire_bulwark',at);
    this.note(this.fire);
  }
  root():RootAttack{this.sync();return {fire:this.fire,bow:this.bow,might:this.might,rideSeq:this.rideRatio>=1?this.rideSeq:undefined,owner:this,origin:{...this.h.origin()},walk:{...this.walk},used:new Set()};}
  hit(root:RootAttack,e:Enemy,raw:number,at:Point,preferred?:Enemy|null,killed=false){
    if(root.owner!==this||!this.h.live())return;
    this.sync();
    if(root.might===this.might)this.mightHit(root,e,raw,killed&&!e.active);
    if(root.bow===this.bow)this.bowHit(root,e,raw,at);
    this.rideHit(root,e,raw,at);
    if(root.fire===this.fire&&this.fire==='fire_bulwark'&&this.h.fireReady?.()&&!root.used.has('fire')){
      if(!preferred||preferred===e||!legalVariantTarget(preferred))this.dropFire(root,at);
      else this.firstFire??={root,at:{...at}};
    }
  }
  action(id:string):number {
    this.sync();
    if(id==='might_parry'){
      if(this.stance<3){this.h.notice('需三次本命命中备势');return 0;}
      this.spent=this.stance;this.stance=0;this.guardUntil=this.h.now()+600;this.guardFace={...this.h.heading()};return 1200;
    }
    if(id==='bow_line'){
      if(!this.pin){this.h.notice('等待本命命中落标');return 0;}
      this.pin=null;this.aimReason='';return 1200;
    }
    if(id==='fire_recall'){
      if(!this.h.recallFire?.()){this.h.notice('尚无可收的火油罐火区');return 0;}
      this.note(id);this.h.cue?.(id,this.h.origin());return 1500;
    }
    return 0;
  }
  inspect(){const now=this.h.now();return {might:this.might,relayStored:this.relayStored,relayFinish:this.might==='might_relay'?[...this.relayFinish]:undefined,stance:this.stance,guard:this.guardUntil>now?this.guardFace:null,counter:this.counterUntil>now,relay:this.transfer&&this.transfer.until>now?this.transfer.amount:0,chain:this.chainUntil>now?this.chain:0,ride:this.ride,rideStart:this.rideStart,rideRatio:this.rideRatio,backReady:this.backReady,returnUntil:this.returnUntil,bow:this.bow,pin:this.pin,cross:this.cross?{x:this.cross.e.x,y:this.cross.e.y,life:this.cross.life,from:this.cross.root.origin,at:this.cross.at}:null,arrowWait:Math.max(0,this.arrowAt-this.h.now()),aimReason:this.aimReason,fire:this.fire,fireReady:this.h.fireReady?.()??false,fields:this.fire?this.h.ownedFire?.(this.fire)??0:0,triggers:{...this.triggers}};}
}
