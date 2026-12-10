import { FIELD_GEAR_HP } from '../data/propLoot';
import type { Enemy } from '../entities/Enemy';
import { TACTICS, type BuildState } from '../data/builds';
import type { UpgradeOption } from '../types';
import { ENGINE, POISON, VARIANTS, variantIds, isPoison, isEngine, type VariantId, type VariantChoice } from '../data/buildVariants';

import { SchoolVariantCombat, type SchoolHost } from './SchoolVariantCombat';
type Point = {x:number;y:number};
type Anchor = Point & {angle:number;life:number};
type Mark = {e:Enemy;life:number;amount:number;until:number};
interface Host extends SchoolHost {
  now():number; live():boolean; origin():Point; heading():Point; weaponBase():number; armyMultiplier():number;
  nearby(x:number,y:number,r:number):Enemy[]; blocked(x:number,y:number,r:number):boolean;
  sight?(): (from:Point,to:Point)=>boolean;
  slow(targets:Enemy[]):void;
}
function target(e:Enemy){return e.active && e.hp>0 && !e.invulnerable && !e.isSupplySlot && !e.ward && e.def.behavior!=='wall';}
export function primaryVariantDamage(run:MainBuildVariants|undefined,e:Enemy,raw:number,secondary:'secondary'|undefined,preferred:()=>Enemy|null|undefined){
  if(secondary || !run || !isPoison(run.id))return raw;
  return run.deposit(e,raw,preferred());
}
export class MainBuildVariants {
  private marks:Mark[]=[];
  private anchor:Anchor|null=null;
  private frameHp=FIELD_GEAR_HP; private frameLife=0; private breaks=0;
  private ammo=4; private refillAt=0; private fireAt=0; private actionAt=0;
  private changed=false; private misses=0; private shown=false; private eligibleAtDraw=false;
  private pick: VariantChoice | null | undefined;
  private shots=0; private releases=0;private lastHit: number[]=[];
  schools:SchoolVariantCombat;
  nextStage(){
    this.h.clearFire?.('fire_recall');this.h.clearFire?.('fire_bulwark');
    this.schools=new SchoolVariantCombat(this.build,this.h);this.schools.sync();
    this.marks=[];this.anchor=null;this.frameHp=FIELD_GEAR_HP;this.ammo=4;this.fireAt=0;this.actionAt=0;this.refillAt=this.h.now()+2000;
    this.changed=false;this.misses=0;this.pick=undefined;this.eligibleAtDraw=false;this.shown=false;
    this.breaks=0;this.shots=0;this.releases=0;this.lastHit=[];
  }
  constructor(readonly build:BuildState,private h:Host){this.schools=new SchoolVariantCombat(build,h);}
  get id(){return this.build.actionVariant();}
  candidates():VariantChoice[]{
    if (!this.build.variantsEnabled || this.changed) return [];
    const active=this.build.activeVariants(), majors=this.build.majors();
    const choices:VariantChoice[]=variantIds.filter(id=>{
      const parent=VARIANTS[id].parent;
      return !active.includes(id) && this.build.rank(parent)>=3 && majors.includes(TACTICS[parent].tag);
    });
    if(active.length===1) choices.push('original');
    else for(const id of active) choices.push(`original_${VARIANTS[id].parent}`);
    return choices;
  }
  private replacement(choice:VariantChoice) {
    const active=this.build.activeVariants();
    const next=Object.hasOwn(VARIANTS,choice) ? choice as VariantId : undefined;
    const parent=next ? VARIANTS[next].parent : choice==='original' ? active[0] && VARIANTS[active[0]].parent : choice.slice('original_'.length);
    const removed=active.filter(id=>VARIANTS[id].parent===parent || !!next && VARIANTS[next].action && VARIANTS[id].action);
    return {next, removed, kept:active.filter(id=>!removed.includes(id))};
  }
  select(choice:VariantChoice){
    if(!this.candidates().includes(choice))return false;
    const {next,removed,kept}=this.replacement(choice);
    if (removed.some(isEngine) && this.anchor) this.stow(true);
    if (removed.some(isPoison)) this.marks=[];
    if (next && isEngine(next)) this.refillAt=this.h.now()+2000;
    this.build.setVariants(next ? [...kept,next] : kept);
    this.changed=true;this.schools.sync();
    return true;
  }
  /** A pending choice owns a stable offer, including paid rerolls and extra relic picks. */
  offer(options:UpgradeOption[],rng=Math.random):UpgradeOption[]{
    if(this.pick===undefined){
      const ids=this.candidates();
      this.eligibleAtDraw=ids.length>0;
      this.pick=ids.length && (this.misses>=3 || rng()<.35) ? ids[Math.floor(rng()*ids.length)] : null;
    }
    const choice=this.pick;
    if(!choice || options.length!==3 || !this.candidates().includes(choice))return options;
    const i=options.findIndex(o=>!o.coreSlot&&!o.protectedTacticSlot);
    if(i<0)return options;
    const {next,removed}=this.replacement(choice);
    const parent=VARIANTS[next ?? removed[0]].parent;
    const restored=removed.filter(id=>!next || VARIANTS[id].parent!==parent);
    const returned=restored.map(id=>TACTICS[VARIANTS[id].parent].name+'恢复原式').join('、');
    const same=removed.find(id=>VARIANTS[id].parent===parent);
    const title=next ? VARIANTS[next].name : TACTICS[parent].name+' · 恢复原式';
    const detail=next ? VARIANTS[next].desc.replace('。','。\n') : TACTICS[parent].desc;
    const losses=[returned,next && same ? '卸下'+VARIANTS[same].name.split(' · ')[1] : ''].filter(Boolean);
    options[i]={id:'variant_'+choice,type:'buildVariant',variantId:choice,kind:'tactic',scope:'run',
      name:title,categoryLabel:'本关改式一次',desc:[...losses,detail].join('。\n'),icon:'build_icon_'+parent,
      available:()=>this.candidates().includes(choice),resultLabel:[title,returned].filter(Boolean).join('，'),apply:()=>{this.select(choice);}};
    return options;
  }
  presented(cards:UpgradeOption[]){if(cards.some(o=>o.variantId)){this.shown=true;this.misses=0;}}
  completePick(){if(this.eligibleAtDraw&&!this.shown)this.misses++;this.pick=undefined;this.eligibleAtDraw=false;this.shown=false;}
  private prune(){const now=this.h.now();this.marks=this.marks.filter(m=>m.e.active&&m.e.hp>0&&m.e.spawnId===m.life&&now<m.until);}
  /** Pre-mitigation innate damage only. Unstored overflow stays in the original hit. */
  deposit(e:Enemy,raw:number,preferred?:Enemy|null){
    const id=this.id;if(!isPoison(id)||!this.h.live()||!target(e)||!(raw>0))return raw;
    this.prune();
    let m=this.marks.find(v=>v.e===e&&v.life===e.spawnId);
    const rule=POISON[id];
    if(!m && (this.marks.length>=rule.targets || preferred && target(preferred) && preferred!==e && !this.marks.some(v=>v.e===preferred)))return raw;
    const free=this.h.weaponBase()*rule.capacity-this.marks.reduce((n,v)=>n+v.amount,0);
    const take=Math.min(raw*.25,free);if(take<=0)return raw;
    if(!m){m={e,life:e.spawnId,amount:0,until:0};this.marks.push(m);}
    m.amount+=take;m.until=this.h.now()+8000;return raw-take;
  }
  private canReach(a:Point,b:Point){
    const d=Math.hypot(a.x-b.x,a.y-b.y),steps=Math.ceil(d/8);
    for(let i=1;i<=steps;i++)if(this.h.blocked(a.x+(b.x-a.x)*i/steps,a.y+(b.y-a.y)*i/steps,2))return false;
    return true;
  }
  act():boolean{
    const now=this.h.now(),id=this.id,p=this.h.origin();
    if(!id||!this.h.live()||now<this.actionAt)return false;
    if(isPoison(id)){
      this.prune();
      const ready=this.marks.filter(m=>target(m.e)&&Math.hypot(m.e.x-p.x,m.e.y-p.y)<=360);
      if(!ready.length){this.h.notice('360步内无储毒目标');return false;}
      this.marks=this.marks.filter(m=>!ready.includes(m));
      this.actionAt=now+POISON[id].cd;this.releases++;this.lastHit=ready.map(m=>m.life);
      this.h.slow(ready.map(m=>m.e));
      for(const m of ready)if(target(m.e)&&m.e.spawnId===m.life){this.h.ray(p,m.e,'venom',now);this.h.impact(m.e,m.amount*POISON[id].mult,'venom');}
      return true;
    }
    if(!isEngine(id)){
      const cd=this.schools.action(id);
      if(cd)this.actionAt=now+cd;
      return cd>0;
    }
    if(this.anchor){
      const discard=Math.hypot(p.x-this.anchor.x,p.y-this.anchor.y)>140;
      this.stow(discard);if(discard)this.h.notice('弃械 · 余弹丢失');
    }else{
      if(this.h.blocked(p.x,p.y,12)){this.h.notice('此处有阻挡，无法布阵');return false;}
      if(this.ammo<=0){this.h.notice('弩架正在补弹');return false;}
      const face=this.h.heading();this.anchor={...p,angle:Math.atan2(face.y,face.x),life:++this.frameLife};this.fireAt=now;
    }
    this.actionAt=now+2000;return true;
  }
  /** A deployed frame is scenery: it never occupies a unit slot or intercepts a shot aimed at a soldier. */
  get device(){return this.anchor;}
  private stow(lost:boolean){
    this.anchor=null;this.refillAt=this.h.now()+2000;
    if(lost){this.ammo=0;this.frameHp=FIELD_GEAR_HP;}
  }
  damageFrame(life:number,damage:number):boolean{
    if(!this.h.live() || !this.anchor || this.anchor.life!==life || !Number.isFinite(damage) || damage<=0)return false;
    this.frameHp=Math.max(0,this.frameHp-damage);
    if(this.frameHp===0){this.breaks++;this.stow(true);this.actionAt=Math.max(this.actionAt,this.h.now()+2000);this.h.notice('弩架已毁 · 重新备弩');}
    return true;
  }
  damageArea(x:number,y:number,r:number,damage:number){
    const a=this.anchor;if(a && Math.hypot(a.x-x,a.y-y)<=r+12)this.damageFrame(a.life,damage);
  }
  update(){
    if(!this.h.live())return;
    this.schools.update();this.prune();
    const id=this.id,now=this.h.now();
    if(!isEngine(id))return;
    if(!this.refillAt)this.refillAt=now+2000;
    if(!this.anchor){
      if(now>=this.refillAt){const ticks=Math.floor((now-this.refillAt)/2000)+1;this.ammo=Math.min(6,this.ammo+ticks);this.refillAt+=ticks*2000;}
      return;
    }
    const a=this.anchor;
    if(!this.ammo||now<this.fireAt)return;
    const cfg=ENGINE[id],dx=Math.cos(a.angle),dy=Math.sin(a.angle),limit=id==='engine_line'?Math.hypot(360,35):cfg.range;
    const hits=[...new Set(this.h.nearby(a.x,a.y,limit))].filter(target).map(e=>{
      const x=e.x-a.x,y=e.y-a.y;return {e,along:x*dx+y*dy,side:Math.abs(x*dy-y*dx),dist:Math.hypot(x,y)};
    }).filter(t=>id==='engine_line'?t.along>=0 && t.along<=360 && t.side<=35:t.dist<=190 && t.along>=t.dist*Math.cos(ENGINE.engine_fan.halfAngle))
      .sort((x,y)=>x.dist-y.dist||x.e.spawnId-y.e.spawnId);
    if(!hits.length){this.fireAt=now+120;return;}
    const batch:typeof hits=[];
    const visible=this.h.sight?.()??((from:Point,to:Point)=>this.canReach(from,to));
    for(const t of hits){if(visible(a,t.e))batch.push(t);if(batch.length===cfg.max)break;}
    this.fireAt=now+(batch.length?900:120);
    if(!batch.length)return;
    this.shots++;this.ammo--;this.lastHit=batch.map(t=>t.e.spawnId);
    const damage=cfg.damage*this.h.armyMultiplier();
    for(const {e} of batch)if(target(e)){this.h.ray(a,e,'engine',now);this.h.impact(e,damage,'engine');}
  }
  inspect(){return {schools:this.schools.inspect(),ids:this.build.activeVariants(),id:this.id??null,changed:this.changed,frameHp:this.frameHp,frameMaxHp:FIELD_GEAR_HP,breaks:this.breaks,misses:this.misses,ammo:this.ammo,deployed:this.anchor?{...this.anchor}:null,
    cooldown:Math.max(0,this.actionAt-this.h.now()),shots:this.shots,releases:this.releases,lastHit:[...this.lastHit],
    marks:this.marks.filter(m=>target(m.e)&&m.life===m.e.spawnId&&m.until>this.h.now()).map(m=>({spawnId:m.life,amount:m.amount,x:m.e.x,y:m.e.y,remaining:m.until-this.h.now()}))};}
}
