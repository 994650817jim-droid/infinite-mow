import {FIELD_PAINT, fieldPaintFor} from '../ui/FieldPaint';
import {ArmyEvasion,threatened,insideArmyThreat,type ArmyThreat} from '../rules/retinueTactics';
import {shadowExit} from '../data/ghostZhangxiu';
import {weiAdvance,weiBowExit} from '../data/divineCaocao';
import {STAR_OUTER_TUNING as SO} from '../data/starOuter';
import {windExit} from '../data/divineZhouyu';
import {halberdExit} from '../data/ghostLubu';
import type {MythicWarning} from '../data/mythicGauntlet';
import { LegionSquadOrders, type SquadOrder, type SquadStatus, type SquadTeam } from './LegionSquadOrders';
export type { SquadOrder, SquadStatus, SquadTeam } from './LegionSquadOrders';
import {LegionNavigation, type LegionObstacle} from './LegionNavigation';
import {arrowEntry} from '../rules/borrowedArrow';
import type {StrikeContact} from './StrikeContact';
import {WarbandRanks, type WarbandShape, type WarbandRole} from './WarbandRanks';
import {CampaignRank,type RankTemplate,type RankScope} from './CampaignRank';
import type {TemplateRole} from './WarbandTemplates';
import {WarbandMarch} from './WarbandMarch';
import {WarbandRecallRoom} from './WarbandRecallRoom';
import {ALLY_SEP} from './AllySeparation';
import {LegionFormation, SquadFormations, type SquadShape} from './LegionFormation';
export type {SquadShape} from './LegionFormation';
import {CAMP_TRAINING,freshTraining,type CampTraining,type CampTrainingId,type CampGroup} from '../data/camp';
import {CommandBuild} from './CommandBuild';
import { ArtEffects } from './ArtEffects';
import Phaser from 'phaser';
import { Ally, type AllyView } from '../entities/Ally';
import type { Enemy } from '../entities/Enemy';
import type { Player } from '../entities/Player';
import { LegionTactics, TACTICS } from './LegionTactics';
import { LegionProjectiles } from './LegionProjectiles';
import { SpatialGrid } from './SpatialGrid';
import { LEGION, TROOPS, TROOP_KINDS, type Order, type TroopKind, BOSS_VS_TROOPS, BOSS_VS_ALLY, BOSS_CHARGE, RECRUIT_PRICE } from '../data/legion';
import { DEPTH } from '../config';
import { AllyCorpses } from './AllyCorpses';
import { HINT_MOCK, groundScar } from '../ui/HintStyle';
import { playSheet } from './SkillFxSheets';
import { CH1V6 } from '../data/ch1Trial';

/** 战场支援援兵入场（用户 2026-11-17：「支援的兵不要立刻出现在武将脚下，而是场外进入到武将那里」）：比平时跑得快一点，3 秒还没到就直接归位。 */
export const ARRIVAL = { speedMul: 1.25, maxSeconds: 3, joinDist: 34, dustEvery: .16, /** 超时后冲刺：移速倍率、再给几秒；还到不了才走兜底换位（AllyRejoin：屏外直接换、屏内淡出淡入） */ sprintMul: 2.2, sprintSeconds: 3 } as const;
const RANK_TOLERANCE = 28;
const FOLLOW_TOLERANCE = 56;
const SHIELD_MARCH_PACE = .88;
const WARBAND_MOVEMENT: Record<'charge' | 'recall' | 'form', SquadStatus> = {
  charge: {order:'sortie'}, recall: {order:'recall'}, form: {order:'guard'},
};
export type WarbandCommand = WarbandShape | 'charge' | 'recall';
export interface LegionState { rankTemplate?:RankTemplate; rankOverride?:boolean; recruitSquad?:SquadTeam; training?:CampTraining;groups?:Partial<Record<TroopKind,CampGroup>>; food: number; dead: number; recruited: number; levels: Record<TroopKind, number>; soldiers: Array<{ kind: TroopKind; hp: number;soldierId?:number;squad?:SquadTeam;reserveSoldier?:boolean;/** 生命上限（营寨 / 城池军医判断伤兵用；旧档没有） */max?:number }> }

export class Legion {
  /** 部曲挨了一次打（扣血之后）：太史慈「信义」攒量用（GameScene 接）。 */
  onHurt?: (u: Ally, now: number) => void;
  /** 部曲阵亡：曹操「奸雄」攒量 + 回血用（GameScene 接）。 */
  onDeath?: (u: Ally, now: number) => void;
  /** 部曲集火目标：曹操倚天剑这一剑的目标（host.focusAllies 设；目标死了 / 换了一条命就失效）。 */
  focus: Enemy | null = null; focusLife = 0;
  private starOrders=new Map<Ally,{life:number;target:Enemy;spawn:number;until:number;issued:number;used:boolean}>();
  private starClock=0;
  private starTarget(u:Ally):Enemy|null{const m=this.starOrders.get(u);return m&&!m.used&&m.life===u.lifeId&&this.starClock<m.until&&m.target.active&&m.target.hp>0&&m.target.spawnId===m.spawn&&!m.target.invulnerable?m.target:null;}
  onStarVolleyHit?:(e:Enemy,now:number,issued:number)=>void;
  private takeStarOrder(u:Ally,e:Enemy,now:number):number|undefined{const m=this.starOrders.get(u);if(!m||m.used||m.life!==u.lifeId||m.target!==e||m.spawn!==e.spawnId||now>=m.until||!this.tactics.canAttack(u))return;m.used=true;return m.issued;}
  requestStarVolley(e:Enemy,now:number,count:number,shield:boolean,accelerate:boolean):number{
    if(this.stopped||!e.active||e.hp<=0||e.invulnerable)return 0;this.starClock=now;let n=0;
    for(const u of this.units){if(!u.active||u.hp<=0||u.kind==='medic'||this.arriving.has(u)||this.busy?.(u)||u.ai.recall||['retreat','regroup','return'].includes(u.ai.mode)||!this.tactics.canAttack(u))continue;
      const squad = this.squadCommand(u);
      if (squad && (squad.order === 'hold' || squad.order === 'recall' || squad.target && squad.target !== e)) continue;
      const command=this.command.target(u);if(command&&command!==e||this.focus?.active&&this.focus!==e)continue;
      const range=u.def.range*(u.def.ranged?this.rangeMul:u.kind==='halberdier'&&u.level===3?1.25:1)*(this.fm?.range(u)??1)*(this.postRangeMul?.(u)??1);
      if(Math.hypot(u.x-this.player.x,u.y-this.player.y)>SO.volleyNear||Math.hypot(u.x-e.x,u.y-e.y)>range)continue;
      if(accelerate){this.starOrders.set(u,{life:u.lifeId,target:e,spawn:e.spawnId,until:now+SO.volleyWindow,issued:now,used:false});u.cooldown=Math.min(u.cooldown,SO.volleyReady);u.ai.nextThink=0;}
      if(shield){u.shield=Math.max(now<u.shieldUntil?u.shield:0,u.maxHp*SO.shieldRatio);u.shieldUntil=Math.max(u.shieldUntil,now+SO.shieldMs);}
      if(++n>=count)break;
    }return n;
  }
  training=freshTraining();groups:Partial<Record<TroopKind,CampGroup>>={};
  purchaseCampTraining(id:CampTrainingId):boolean{const def=CAMP_TRAINING[id],lv=this.training[id];if(!def||lv>=3||this.food<def.costs[lv])return false;this.food-=def.costs[lv];this.training[id]++;if(id==='hp')for(const u of this.units)if(u.active)u.applyCampaignHp(this.hpMultiplier());return true;}
  campTarget?:(u:Ally)=>Enemy|null;
  /** 第八章夺高地：占着山头时远程射程、部曲伤害倍率（HanzhongHills）。 */
  rangeMul=1;damageMul=1;
  /** 守城 v2（systems/DefenseWallV2）：给了就按岗位站（不跟主将、不退），postRangeMul 是岗位上的射程倍率（垛口远程兵够得到墙脚）。 */
  postOf?:(u:Ally)=>{x:number;y:number}|null;postRangeMul?:(u:Ally)=>number;
  /** 守城 v2：这个兵正在用守城道具（推梯 / 放滚木 / 泼油读条）——这期间不走位、不出手。 */
  busy?:(u:Ally)=>boolean;
  /** 守城 v2：出手伤害倍率（居高临下：城头往下打 ×height.down.damage）。 */
  hitMul?:(u:Ally,e:Enemy)=>number;
  /** 受伤倍率（守城 v2：城外射上来的箭打到垛口后的士兵 × 掩护倍率）。 */
  hurtMul?:(u:Ally,source?:{x:number;y:number;normal:boolean})=>number;
  /** 军阵（systems/FormationRuntime）：入阵士兵的伤害 / 受伤 / 射程倍率；没有 = 1。 */
  fm?:{dmg(u:Ally,e:Enemy):number;taken(u:Ally):number;range(u:Ally):number;cancelSortie?():void};
  /** 护阵 / 出击切换后（军阵的出击打法）。 */
  onOrder?:(o:Order)=>void;
  /** 军阵齐射（雁行出击）：借部曲的箭矢。 */
  volley(u:Ally,e:Enemy,amount:number,due:number):void{
    if(u.kind==='archer')u.act(e.x,e.y,due-180,340);
    this.projectiles.fire(u,e,amount,due);
  }
  /** 部曲的战术中心：平时是主将，守城「部曲守门」时是城门内的锚点（拴绳、回撤、找安全点都按它算）。 */
  private centerProxy(player:Player):Player{const self=this;return{get x(){return self.formation?.anchor?.x??player.x;},get y(){return self.formation?.anchor?.y??player.y;}} as unknown as Player;}
  squadsEnabled = false;
  arrowShieldGuard = false;
  campaignRankMarch = false;
  squadShapesEnabled = false;
  recruitSquad: SquadTeam = 'A';
  squadReachable?: (x: number, y: number) => boolean;
  squadLineClear?: (x: number, y: number, tx: number, ty: number) => boolean;
  squadPostOpen?: (x: number, y: number) => boolean;
  private readonly squadOrders: LegionSquadOrders;
  private readonly squadFormations: SquadFormations;
  private readonly deploymentRevision:Record<SquadTeam,number>={A:0,B:0};
  private warband: {ranks:WarbandRanks; march:WarbandMarch; members:Ally[]; shape:WarbandShape; order:'form'|'charge'|'recall'; recallQuiet:number; exchanged:Set<number>; room:WarbandRecallRoom} | null = null;
  private readonly marchOrigins=new WeakMap<Ally,{x:number;y:number}>();
  private readonly rankTraffic=new WeakMap<Ally,{life:number;at:number;distance:number;until:number}>();
  private needsLocalDetour(u:Ally,x:number,y:number,now:number):boolean {
    const rank=this.rankByUnit.get(u),distance=Math.hypot(x-u.x,y-u.y);
    if(!rank || rank.march.narrow || rank.march.moving || rank.turning || this.unitOrder(u)!=='guard' ||
       u.ai.mode!=='advance' || distance<=RANK_TOLERANCE || distance>150){
      this.rankTraffic.delete(u);return false;
    }
    let t=this.rankTraffic.get(u);
    if(!t || t.life!==u.lifeId){
      t={life:u.lifeId,at:now,distance,until:0};this.rankTraffic.set(u,t);
    }else if(now-t.at>=500){
      if(distance>t.distance-5)t.until=now+850;
      t.at=now;t.distance=distance;
    }
    return now<t.until;
  }
  private readonly compactBypass=new WeakMap<Ally,{body:number;side:number}>();
  /** Body separation happens after walking. Both substeps must still form one wall-safe visible step. */
  separateWarbandBody(u:Ally,dx:number,dy:number):void {
    const origin=this.marchOrigins.get(u)??u;
    const safe=(x:number,y:number)=>this.navigation.clearCircleSegment(origin.x,origin.y,x,y,u.radius) &&
      this.navigation.clearCircleSegment(u.x,u.y,x,y,u.radius) && this.insideField?.(x,y,u.radius)!==false;
    if(safe(u.x+dx,u.y+dy))u.push(dx,dy);
    else if(dx!==0 && safe(u.x+dx,u.y))u.push(dx,0);
    else if(dy!==0 && safe(u.x,u.y+dy))u.push(0,dy);
  }
  get warbandMarchPace(): number {
    const band = this.warband;
    if(this.usesCampaignRanks && this.order==='guard'){
      let pace=Infinity;
      for(const u of this.units){
        const order=this.squadStatus(u.squad).order;
        if(u.active && this.campaignInfantry(u) && (order==='guard' || order==='recall'))pace=Math.min(pace,u.def.speed);
      }
      return Math.min(1,pace/Math.max(1,this.player.speed));
    }
    return band?.shape === 'shield' && band.order === 'form' && band.ranks.hasMembers ? SHIELD_MARCH_PACE : 1;
  }
  rankTemplate:RankTemplate='wall';
  rankOverride=false;
  private ranks=new Map<RankScope,CampaignRank>();
  private rankByUnit=new Map<Ally,CampaignRank>();
  private soldierIds=new WeakMap<Ally,number>();
  private nextSoldierId=1;
  private pendingJoin=new Set<Ally>();
  private facingTeams=new Set<SquadTeam>();
  private restoring=false;
  get rankTemplatesEnabled():boolean {return this.campaignRankMarch && this.squadsEnabled && !this.warband;}
  private get usesCampaignRanks():boolean {
    return this.rankTemplatesEnabled && (this.rankOverride || !this.formation.shape) && !this.formation.anchor;
  }
  private campaignInfantry(u:Ally):boolean {
    return !u.garrison && !this.postOf?.(u) && !this.squadShape(u.squad);
  }
  setRankTemplate(value:RankTemplate):boolean {
    if(!this.rankTemplatesEnabled || this.stopped || !['wall','line','open'].includes(value))return false;
    this.rankOverride=true;this.rankTemplate=value;
    return true;
  }
  private separateTeam(team:SquadTeam){
    const cmd=this.squadOrders.get(team);
    return this.facingTeams.has(team) || !!cmd && (!!cmd.target || cmd.order==='hold' || cmd.order==='sortie');
  }
  setRankFacing(scope:RankScope,x:number,y:number):boolean {
    if(!this.usesCampaignRanks || this.stopped || !Number.isFinite(x) || !Number.isFinite(y))return false;
    if(scope!=='all' && !this.units.some(u=>u.active && this.campaignInfantry(u) && u.squad===scope))return false;
    const pivot=(scope==='all'?undefined:this.squadStatus(scope).point)??this.ranks.get(scope)?.march.center??this.player;
    if(Math.hypot(x-pivot.x,y-pivot.y)<8)return false;
    if(scope!=='all')this.facingTeams.add(scope);
    this.stepRanks(0);
    const list=scope==='all'?[...this.ranks.values()]:[this.ranks.get(scope)];
    if(!list.some(Boolean))return false;
    for(const rank of list)if(rank)rank.manual=Math.atan2(y-rank.march.center.y,x-rank.march.center.x);
    return true;
  }
  rankStatus(scope:RankScope='all'):string {
    if(this.formation.anchor)return '岗位驻防';
    if(!this.usesCampaignRanks)return '军阵部署中';
    let ready=0,total=0,gate=false,turning=false,sortie=false,routed=0,straggler=false;
    for(const u of this.units){
      if(!u.active || !this.campaignInfantry(u) || scope!=='all' && u.squad!==scope)continue;
      total++;
      const rank=this.rankByUnit.get(u),p=rank?.at(u);
      if(!rank || !p){straggler=true;continue;}
      const distance=Math.hypot(u.x-p.x,u.y-p.y);
      if(distance>FOLLOW_TOLERANCE || this.arriving.has(u))straggler=true;
      gate ||= rank.march.narrow;turning ||= rank.turning || rank.room.active;
      const attacking=this.unitOrder(u)==='sortie';
      sortie ||= attacking;
      if(u.ai.mode==='retreat')routed++;
      const shield=attacking?null:rank.shield(u.id);
      if(!this.arriving.has(u) && distance<=18 &&
        (shield===null || u.shieldReadyFor(shield)))ready++;
    }
    return gate?'双列过门':!total?'待编':routed*2>=total?'阵列受冲':sortie?'出击展开':turning || straggler || ready<Math.ceil(total*.85)?'重整 '+ready+'/'+total:'已成阵';
  }
  private stepRanks(dt:number,grid?:SpatialGrid<Enemy>):void {
    if(!this.usesCampaignRanks){this.rankByUnit.clear();this.ranks.clear();return;}
    const groups=new Map<RankScope,Ally[]>();
    for(const u of this.units){
      if(!u.active || !this.campaignInfantry(u)){this.pendingJoin.delete(u);continue;}
      const scope=this.separateTeam(u.squad)?u.squad:'all';
      const list=groups.get(scope);
      if(list)list.push(u);else groups.set(scope,[u]);
    }
    const mobile=[...groups.keys()].filter(scope=>scope==='all' || !this.squadStatus(scope).point && !(this.squadStatus(scope).order==='sortie' && this.squadStatus(scope).target));
    const previous=this.rankByUnit;
    this.rankByUnit=new Map();
    for(const [scope,units] of groups){
      const cmd=scope==='all'?undefined:this.squadStatus(scope);
      const fixed=cmd?.point;
      let anchor=fixed??(cmd?.order==='sortie' && cmd.target?.active?cmd.target:undefined)??this.player;
      if(anchor===this.player && mobile.length>1){
        const index=mobile.indexOf(scope);
        const span=(this.rankTemplate==='line'?75:this.rankTemplate==='open'?66:42)*Math.sqrt(Math.max(...mobile.map(k=>groups.get(k)!.length)));
        const side=(index-(mobile.length-1)/2)*span;
        const h=this.ranks.get('all')?.heading??this.formation.facing;
        anchor={x:this.player.x-side*Math.sin(h),y:this.player.y+side*Math.cos(h)};
      }
      let rank=this.ranks.get(scope);
      if(!rank || fixed && (rank.march.center.x!==fixed.x || rank.march.center.y!==fixed.y)){
        const prior=previous.get(units[0]);
        const initial=prior?.march.center??units[0];
        const inherited=rank?.manual??prior?.manual;
        rank=new CampaignRank(fixed??(dt===0 && !prior?anchor:initial),prior?.heading??this.formation.facing);
        rank.manual=inherited;
        this.ranks.set(scope,rank);
      }
      const members=[];
      for(const u of units){
        const last=previous.get(u);
        if(scope==='all' && last && last!==rank && Math.hypot(u.x-anchor.x,u.y-anchor.y)>115)this.pendingJoin.add(u);
        this.rankByUnit.set(u,rank);
        if(this.pendingJoin.has(u)){
          if(Math.hypot(u.x-anchor.x,u.y-anchor.y)>100)continue;
          this.pendingJoin.delete(u);
        }
        const role:TemplateRole=u.kind==='guardian'||u.kind==='swordsman'?'shield':u.kind==='medic'||u.kind==='rider'?'support':u.def.ranged?'ranged':'melee';
        members.push({id:u.id,radius:u.radius,role,body:u,
          keepingPost:u.ai.mode!=='retreat' && u.hp/u.maxHp>=TACTICS.retreatHp});
      }
      const sense=rank.engaged?305:240;
      const contact=!!grid?.query(rank.march.center.x,rank.march.center.y,sense,this.near).some(e=>e.active && e.hp>0 && !e.isSupplySlot && !e.invulnerable && e.def.behavior!=='wall' && Math.hypot(e.x-rank.march.center.x,e.y-rank.march.center.y)<=sense);
      rank.step(this.rankTemplate,members,anchor,anchor===this.player?this.player.radius:0,dt,contact,
        direction=>this.navigation.passageAhead(anchor.x,anchor.y,direction,members.length>8?225:100),!!fixed,this.navigation,this.insideField,members.length<units.length);
    }
    for(const key of this.ranks.keys())if(!groups.has(key))this.ranks.delete(key);
  }
  private rankPost(u:Ally){
    const r=this.rankByUnit.get(u);
    return r?.at(u)??r?.march.center;
  }
  private campaignRankStep(u:Ally,dt:number,now:number,grid:SpatialGrid<Enemy>,forward:number):boolean {
    const rank=this.rankByUnit.get(u),cmd=this.squadCommand(u);
    if(!rank || u.kind==='rider' && this.unitOrder(u)==='sortie' ||
       u.hp/u.maxHp<TACTICS.retreatHp || u.ai.mode==='retreat' && (now<u.ai.until || u.hp/u.maxHp<TACTICS.returnHp))return false;
    if(cmd?.order==='focus' && !cmd.point)return false;
    const home=this.rankPost(u)!;
    const depth=this.unitOrder(u)==='sortie' && !u.def.ranged && !rank.march.narrow?forward:0;
    const x=home.x+Math.cos(rank.heading)*depth,y=home.y+Math.sin(rank.heading)*depth;
    const post=depth?(this.freeAt?.(x,y)??{x,y}):home;
    const velocity=cmd?.point?undefined:rank.velocityAt(post);
    const contact=!rank.march.narrow && cmd?.order!=='recall' ? this.tactics.rankContact(u,post,grid,now,this.grid,this.player.radius) : null;
    this.tactics.formUp(u,post,dt,now,this.grid,velocity?FOLLOW_TOLERANCE:RANK_TOLERANCE,
      rank.heading,1,velocity,contact,this.player.radius);
    return true;
  }

  enableWarband(facing = -Math.PI / 2,compactFiles?:4|'roster'): void {
    if (this.warband) return;
    this.warband = {ranks:new WarbandRanks(facing,compactFiles), march:new WarbandMarch(this.player,facing), members:[], shape:'shield', order:'form',recallQuiet:0,exchanged:new Set(),room:new WarbandRecallRoom()};
    this.order = 'guard';
    for (const u of this.units) if (u.active && !u.garrison) u.warbandOwner = 'player';
    this.syncWarband();
  }

  private syncWarband(): void {
    if (!this.warband) return;
    const roster = this.units.filter(u => u.active && !u.garrison && u.warbandOwner === 'player');
    this.warband.members=roster;
    this.warband.ranks.sync(roster.map(u => {
      const role: WarbandRole = u.kind === 'guardian' || u.kind === 'swordsman' ? 'shield' :
        u.def.ranged || u.kind === 'medic' ? 'ranged' : 'melee';
      return {id:u.id, role,radius:u.radius};
    }));
    this.stepWarband(0);
  }

  private stepWarband(dt:number,enemies:readonly Enemy[]=[]):void {
    const b=this.warband;if(!b)return;
    const m=b.march;
    const turnRate=b.members.length>8?(b.shape==='loose'?1.15:1.8):2.6;
    m.step(this.player,dt,direction=>this.navigation.passageAhead(this.player.x,this.player.y,direction,b.members.length>8?225:100),b.members,b.ranks.rearDepth,turnRate);
    const g=m.gate;
    if(g && m.narrow){
      const along=m.center.x*g.dx+m.center.y*g.dy;
      b.ranks.step(along*g.dx-g.middle*g.dy,along*g.dy+g.middle*g.dx,dt,true,Math.atan2(g.dy,g.dx));
    }else b.ranks.step(m.center.x,m.center.y,dt,false,m.heading);
    const passageRest=b.order==='form' && m.reformAfterPassage && !m.moving && !this.warnings.size &&
      !enemies.some(e=>e.active && Math.hypot(e.x-this.player.x,e.y-this.player.y)<400);
    if((b.order==='recall' || passageRest) && b.ranks.compactShield && b.ranks.settledShape && !m.moving){
      b.recallQuiet+=dt;
      if(!b.room.active && b.recallQuiet>=.5){this.exchangeOccupiedPosts();b.recallQuiet=.3;}
      let worst=0;
      for(const u of b.members){
        if(this.arriving.has(u))continue;
        const p=this.recallGuide(u);
        if(p)worst=Math.max(worst,Math.hypot(p.x-u.x,p.y-u.y));
      }
      b.room.step(dt,worst,RANK_TOLERANCE);
      if(passageRest && !b.room.active && worst<=RANK_TOLERANCE)m.reformAfterPassage=false;
    }else {b.recallQuiet=0;b.room.reset();}
  }

  private recallGuide(u:Ally):{x:number;y:number}|undefined {
    const b=this.warband,post=b?.ranks.position(u.id);
    if(!b || !post)return;
    if(!b.room.active)return this.openWarbandPoint(u,post);
    let pivot=b.march.center;
    const g=b.march.gate;
    if(g && !b.march.narrow){
      // Once every foot has cleared the exit, make space away from that bank.
      // Expanding around the commander would send rear files back between the walls.
      const offset=pivot.x*g.dx+pivot.y*g.dy-g.end;
      pivot={x:pivot.x-offset*g.dx,y:pivot.y-offset*g.dy};
    }
    return this.openWarbandPoint(u,b.room.guide(post,pivot));
  }

  /** Late in a recall, two comrades can each be standing on the other's nearby post. */
  private exchangeOccupiedPosts():void {
    const b=this.warband!;
    const candidates=b.members.flatMap(unit=>{
      const post=this.warbandSlot(unit);
      return !post || this.arriving.has(unit)?[]:[{unit,post,distance:Math.hypot(unit.x-post.x,unit.y-post.y)}];
    });
    const displaced=candidates.filter(a=>a.distance>RANK_TOLERANCE);
    if(displaced.length>candidates.length/4)return;
    for(const a of displaced){
      if(b.exchanged.has(a.unit.id))continue;
      for(const other of candidates){
        if(a.unit===other.unit || a.unit.kind!==other.unit.kind || b.exchanged.has(other.unit.id))continue;
        const nextA=Math.hypot(a.unit.x-other.post.x,a.unit.y-other.post.y);
        const nextB=Math.hypot(other.unit.x-a.post.x,other.unit.y-a.post.y);
        if(Math.max(nextA,nextB)>20 || a.distance-nextA<10 || other.distance-nextB<10 ||
            Math.hypot(a.post.x-other.post.x,a.post.y-other.post.y)>76)continue;
        if(!this.navigation.clearCircleSegment(a.unit.x,a.unit.y,other.post.x,other.post.y,a.unit.radius) ||
            !this.navigation.clearCircleSegment(other.unit.x,other.unit.y,a.post.x,a.post.y,other.unit.radius))continue;
        if(!b.ranks.swapSeats(a.unit.id,other.unit.id))continue;
        for(const u of [a.unit,other.unit]){
          b.exchanged.add(u.id);
          this.compactBypass.delete(u);
          this.navigation.forget(u.id);
          u.ai.nextThink=0;
        }
        break;
      }
    }
  }

  warbandSlot(u: Ally): {x:number;y:number} | undefined {
    if (!u.active || u.garrison || u.warbandOwner !== 'player') return;
    const p = this.warband?.ranks.position(u.id);
    return p && this.openWarbandPoint(u,p);
  }

  private openWarbandPoint(u: Ally, point: {x:number;y:number}): {x:number;y:number} {
    const p = this.freeAt?.(point.x,point.y) ?? point;
    const open = (x:number,y:number) => this.navigation.openAt(x,y,u.radius+2) &&
      this.insideField?.(x,y,u.radius+2) !== false && this.squadReachable?.(x,y) !== false;
    if (open(p.x,p.y)) return p;
    // A flow-field cell may be free while a soldier's shoulders still overlap a fence.
    const toward = Math.atan2(this.player.y-p.y,this.player.x-p.x);
    for (let r=20; r<=120; r+=20) for (let i=0; i<8; i++) {
      const a = toward + i*Math.PI/4;
      const x=p.x+r*Math.cos(a), y=p.y+r*Math.sin(a);
      if (open(x,y)) return {x,y};
    }
    return {x:this.player.x,y:this.player.y};
  }

  /** Distribution outside the assigned file avoids marching an entire wave through the commander's seat. */
  private compactEntry(u:Ally,post:{x:number;y:number},pending:Set<Ally>):{x:number;y:number} {
    const center=this.warband!.march.center;
    const dx=post.x-center.x,dy=post.y-center.y,d=Math.hypot(dx,dy)||1,nx=dx/d,ny=dy/d;
    for(const depth of [54,82,112,148])for(const lateral of [0,24,-24]){
      const p=this.openWarbandPoint(u,{x:post.x+nx*depth-ny*lateral,y:post.y+ny*depth+nx*lateral});
      if(Math.hypot(p.x-this.player.x,p.y-this.player.y)<u.radius+this.player.radius+ALLY_SEP.gap)continue;
      if(this.units.every(f=>f===u||!f.active||pending.has(f)||Math.hypot(p.x-f.x,p.y-f.y)>=u.radius+f.radius+ALLY_SEP.gap))return p;
    }
    return this.openWarbandPoint(u,{x:post.x+nx*170,y:post.y+ny*170});
  }

  private compactWalkTarget(u:Ally,x:number,y:number):{x:number;y:number} {
    const dx=x-u.x,dy=y-u.y,d=Math.hypot(dx,dy);
    if(d<=RANK_TOLERANCE)return {x,y};
    const nx=dx/d,ny=dy/d;
    let blocker:{x:number;y:number;radius:number;id:number}|undefined,front=Infinity;
    const consider=(f:{x:number;y:number;radius:number;id:number})=>{
      const ox=f.x-u.x,oy=f.y-u.y,along=ox*nx+oy*ny,side=ox*ny-oy*nx,clear=f.radius+u.radius+ALLY_SEP.gap;
      if(along<=0 || along>d || along>clear+30 || along>=front || Math.abs(side)>=clear-1)return;
      blocker=f;front=along;
    };
    consider({x:this.player.x,y:this.player.y,id:0,radius:this.player.radius});
    for(const f of this.grid.query(u.x,u.y,68,this.friends))if(f.active && f!==u && !this.arriving.has(f) && !f.isWalking)consider(f);
    if(!blocker)return {x,y};
    const obstacle=blocker as {x:number;y:number;radius:number;id:number};
    const angle=Math.atan2(u.y-obstacle.y,u.x-obstacle.x),radius=obstacle.radius+u.radius+ALLY_SEP.gap+8;
    const previous=this.compactBypass.get(u);
    let best:{x:number;y:number}|undefined,bestScore=Infinity,chosen=1;
    for(const side of [1,-1]){
      const a=angle+side*.55,p={x:obstacle.x+radius*Math.cos(a),y:obstacle.y+radius*Math.sin(a)};
      if(!this.navigation.clearCircleSegment(u.x,u.y,p.x,p.y,u.radius))continue;
      let cost=Math.hypot(p.x-x,p.y-y);
      if(previous?.body===obstacle.id && previous.side!==side)cost+=12;
      for(const f of this.friends)if(f.active && f!==u && f.id!==obstacle.id)
        cost+=3*Math.max(0,u.radius+f.radius+ALLY_SEP.gap-Math.hypot(p.x-f.x,p.y-f.y));
      if(obstacle.id!==0)cost+=3*Math.max(0,u.radius+this.player.radius+ALLY_SEP.gap-Math.hypot(p.x-this.player.x,p.y-this.player.y));
      if(cost<bestScore){best=p;bestScore=cost;chosen=side;}
    }
    if(best)this.compactBypass.set(u,{body:obstacle.id,side:chosen});
    return best??{x,y};
  }

  setWarbandCommand(command: WarbandCommand): boolean {
    const band = this.warband;
    if (!band || this.stopped) return false;
    if(command!==band.order)band.room.reset();
    if(command==='recall' && band.order!=='recall'){band.exchanged.clear();band.recallQuiet=0;}
    if (command === 'shield' || command === 'line' || command === 'loose') {
      band.shape = command;
      band.ranks.setShape(command);
      band.order = 'form';
    } else band.order = command;
    this.order = band.order === 'charge' ? 'sortie' : 'guard';
    for (const u of this.units) if (u.active && !u.garrison && u.warbandOwner === 'player') {
      this.squadOrders.wake(u, WARBAND_MOVEMENT[band.order].order);
      this.navigation.forget(u.id);
    }
    return true;
  }

  warbandStatus() {
    const band = this.warband;
    if (!band) return null;
    let total = 0, mustered = 0, following=0, entered=0, cleared=0;
    const moving=band.order==='form' && band.march.moving;
    const gate=band.march.gate;
    for (const u of this.units) {
      const p = this.warbandSlot(u);
      if (!p) continue;
      total++;
      const distance=Math.hypot(u.x-p.x,u.y-p.y);
      if (!this.arriving.has(u)) {
        if (!band.room.active && distance<=RANK_TOLERANCE) mustered++;
        if (moving && distance<=FOLLOW_TOLERANCE) following++;
      }
      if(gate){
        const along=u.x*gate.dx+u.y*gate.dy;
        if(along>=gate.start)entered++;
        if(along>gate.end+u.radius)cleared++;
      }
    }
    return {shape:band.shape,order:band.order,total,mustered,following,moving,reforming:band.room.active,
      gathering:total-(moving?following:mustered),narrow:band.march.narrow,center:{...band.march.center},heading:band.ranks.heading,
      passage:gate?{entered,cleared,total}:null};
  }

  setSquadShape(team:SquadTeam, shape:SquadShape|null):boolean {
    if (!this.squadsEnabled || !this.squadShapesEnabled || this.stopped) return false;
    const previous=this.squadShape(team);
    if (!this.squadFormations.set(team,shape)) return false;
    if (previous!==shape) this.deploymentRevision[team]++;
    return true;
  }
  squadShape(team:SquadTeam):SquadShape|null {
    return this.squadsEnabled && this.squadShapesEnabled ? this.squadFormations.shape(team) : null;
  }
  squadCenter(team:SquadTeam) {
    return this.squadShape(team) ? this.squadFormations.center(team,this.squadStatus(team)) : null;
  }
  squadSlot(u:Ally) {
    if (!this.squadShape(u.squad) || !u.active || u.garrison || this.postOf?.(u)) return null;
    return this.squadFormations.slot(u,this.squadStatus(u.squad));
  }

  squadStatus(team: SquadTeam): SquadStatus {
    return this.squadsEnabled && this.squadOrders.get(team) || {order: this.order};
  }
  private squadCommand(u: Ally) {
    return this.squadsEnabled && !u.garrison && !this.postOf?.(u) ? this.squadOrders.get(u.squad) : undefined;
  }
  /** Movement safety applies to a shaped team even while it inherits the whole-army order. */
  private movementOrder(u:Ally) {
    if (this.warband && u.warbandOwner === 'player' && !u.garrison) return WARBAND_MOVEMENT[this.warband.order];
    if (this.usesCampaignRanks && this.campaignInfantry(u)) return this.squadStatus(u.squad);
    return this.squadCommand(u) ?? (this.squadShape(u.squad) && !u.garrison && !this.postOf?.(u) ? this.squadStatus(u.squad) : undefined);
  }
  private unitOrder(u: Ally): Order {
    if (this.warband && u.warbandOwner === 'player' && !u.garrison) return this.warband.order === 'charge' ? 'sortie' : 'guard';
    const command = this.squadCommand(u);
    if (!command) return this.order;
    return command.order === 'sortie' || command.order === 'focus' ? 'sortie' : 'guard';
  }
  private shieldGuardHeading(u:Ally):number|null {
    if(!this.arrowShieldGuard || !u.active || u.garrison || u.warbandOwner || u.pose ||
      u.kind!=='swordsman' && u.kind!=='guardian' || u.ai.mode!=='advance' || u.ai.recall ||
      this.arriving.has(u) || this.busy?.(u) || this.postOf?.(u))return null;
    const cmd=this.squadStatus(u.squad);
    if(cmd.order!=='guard' && cmd.order!=='hold')return null;
    const rank=this.rankByUnit.get(u);
    if(rank)return rank.shield(u.id);
    return this.squadFormations.facing(u.squad,cmd);
  }
  formationGuard(u: Ally): boolean {
    if (this.warband && u.warbandOwner === 'player') return false;
    const cmd = this.squadCommand(u);
    return !cmd || cmd.order === 'guard';
  }
  acceptsFormationSortie(u: Ally): boolean {
    if (this.warband && u.warbandOwner === 'player') return false;
    return !this.squadCommand(u);
  }
  private leashExtent(u:Ally,order:Order):number {
    const extent=this.formation.extent+(order==='guard'?this.formation.leashAdj:0);
    return this.squadShape(u.squad) ? Math.max(extent,this.squadFormations.extent(u.squad)) : extent;
  }
  private postOpen(p: {x:number;y:number}): boolean {
    return Number.isFinite(p.x) && Number.isFinite(p.y) && this.squadPostOpen?.(p.x, p.y) !== false &&
      this.insideField?.(p.x, p.y, 14) !== false && this.navigation.openAt(p.x, p.y, 14);
  }
  private squadStepClear(x: number, y: number, tx: number, ty: number, r: number, u?: Ally): boolean {
    const clear=this.warband || this.usesCampaignRanks?this.navigation.clearCircleSegment(x,y,tx,ty,r):this.navigation.clearSegment(x,y,tx,ty,r);
    if(!clear)return false;
    const march=this.warband?.march ?? (u?this.rankByUnit.get(u)?.march:undefined);
    const gate=u && march ? march.guideGate(u) ?? march.releasedGate : march?.gate;
    if(gate){
      const along=x*gate.dx+y*gate.dy,side=-x*gate.dy+y*gate.dx;
      // The flow-field raster may close a clear lane that shares one grid cell with a fence.
      // Inside this pair of physical walls, the radius-expanded segment test above is exact.
      if(along>=gate.start-110 && along<=gate.end+85 &&
        (Math.abs(side-gate.middle)<gate.width/2+90 || gate===march?.releasedGate && this.navigation.nearWall(x,y)))
        return this.insideField?.(tx,ty,r)!==false;
    }
    return this.squadLineClear?.(x, y, tx, ty) !== false;
  }
  private reachable(p: {x: number; y: number}): boolean {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) ||
        Math.hypot(p.x - this.player.x, p.y - this.player.y) > TACTICS.sortieLeash + this.formation.extent ||
        this.squadReachable?.(p.x, p.y) === false || this.insideField?.(p.x, p.y, 14) === false) return false;
    return this.postOpen(p);
  }
  setSquadOrder(team: SquadTeam, order: SquadOrder, target?: Enemy | {x:number;y:number}): boolean {
    if (!this.squadsEnabled || this.stopped) return false;
    if(order==='recall')this.facingTeams.delete(team);
    const accepted=this.squadOrders.issue(team, order, target);
    if (this.squadOrders.get(team)) this.deploymentRevision[team]++;
    if (accepted && order==='hold') this.squadFormations.freeze(team);
    return accepted;
  }
  assignSquad(u: Ally, team: SquadTeam): boolean {
    if (!this.squadsEnabled || !u.active || u.garrison || !this.units.includes(u)) return false;
    if (u.squad !== team) {
      this.deploymentRevision[u.squad]++;
      this.deploymentRevision[team]++;
      u.squad = team;
      this.formation.invalidateHoldSlots();
      this.squadFormations.rebuild();
      this.squadOrders.wake(u, this.squadStatus(team).order);
      this.stuck.delete(u);
      this.navigation.forget(u.id);
    }
    return true;
  }
  emergencyGuard(): void {
    this.facingTeams.clear();
    const deployed = (['A','B'] as const).filter(team => this.squadOrders.get(team));
    this.squadOrders.clear();
    this.order = 'guard';
    for (const team of deployed) this.squadOrders.issue(team, 'guard');
    for (const u of this.units) {
      if (u.active && !u.garrison && !this.postOf?.(u) && !this.squadOrders.get(u.squad)) this.squadOrders.wake(u, 'guard');
    }
    this.fm?.cancelSortie?.();
    // The two detached teams may be the only existing ranks. Merge their
    // deployment first so the recall belongs to the rank that will receive them.
    if(this.usesCampaignRanks){
      this.stepRanks(0);
      this.ranks.get('all')?.recall();
    }
  }
  private preferred(u: Ally): Enemy | null {
    const cmd = this.squadCommand(u);
    if (cmd?.target) return cmd.target;
    if (cmd?.order === 'hold' || cmd?.order === 'recall') return null;
    return this.command.target(u) ?? this.starTarget(u) ??
      (this.focus?.active && this.focus.spawnId === this.focusLife ? this.focus : null) ?? this.campTarget?.(u) ?? null;
  }
  readonly command:CommandBuild;
  readonly formation:LegionFormation;
  readonly navigation=new LegionNavigation();
  readonly warnings=new Map<object,ArmyThreat>();
  private readonly evasion=new ArmyEvasion();
  insideField?: (x:number,y:number,r:number)=>boolean;
  /**
   * 我方绕障（2026-11-21 用户试玩「关于我自己的兵也会被围栏卡住」）：GameScene 接到敌兵绕障导航（EnemyFlowField，以主将为终点）。
   * flowRoute：去阵位 / 目标的连线被挡时给绕路路点（null = 直走或交回 navigation 局部绕角）；freeAt：阵位点压在栅栏 / 城墙里时挪到最近可走点。
   */
  flowRoute:((x:number,y:number,tx:number,ty:number)=>{x:number;y:number}|null)|null=null;
  /** 兜底换位（用户「为什么我感觉我自己的兵有时候在瞬移」）：GameScene 接 AllyRejoin——屏外直接换、屏内淡出 → 换位 → 尘土淡入；没接时退回直接换。 */
  relocate:((u:Ally,x:number,y:number,apply:()=>boolean)=>void)|null=null;
  private place(u:Ally,x:number,y:number,onPlaced?:()=>void):void {
    const life=u.lifeId, team=u.squad, revision=this.deploymentRevision[team];
    // The actual move may run after a fade. A new deployment or pooled life owns the body by then.
    const apply=()=>{
      if (this.stopped || !u.active || u.lifeId!==life || !this.units.includes(u)) return false;
      if (this.usesCampaignRanks && this.campaignInfantry(u)) return false;
      if (this.squadsEnabled && this.squadShapesEnabled &&
          (u.squad!==team || this.deploymentRevision[team]!==revision || this.movementOrder(u))) return false;
      u.setPosition(x,y); onPlaced?.(); return true;
    };
    if (this.relocate) this.relocate(u,x,y,apply);
    else apply();
  }
  freeAt:((x:number,y:number)=>{x:number;y:number})|null=null;
  /** 掉队卡住：离阵位 > STUCK.far 且 STUCK.ms 内没再靠近 → 在阵位旁可走点淡入归队。 */
  private readonly stuck=new Map<Ally,{best:number;at:number}>();readonly navStats={routed:0,rejoined:0};
  private visualAt=0;
  /** Legacy callers may still inspect capacity; recruitment has no gameplay cap. */
  readonly capacity=Infinity;
  /** 本场战地免费招兵每波人数（GameScene 开局按章节设定，LegionUI 显示用）。 */
  freeRecruitCount=1;
  private groupSignature='';
  awakeningDefense?:{incoming:(u:Ally,now:number)=>number;onAllyHurt:(u:Ally,now:number)=>void};
  defense?:{incoming:(u:Ally,now:number)=>number;onAllyHurt:(u:Ally,now:number)=>void};
  readonly grid = new SpatialGrid<Ally>(64);
  readonly levels = Object.fromEntries(TROOP_KINDS.map(k => [k, 1])) as Record<TroopKind, number>;
  readonly squads = new Map<TroopKind, Ally[][]>();
  healingMultiplier = 1;
  /** 营寨军营「练兵」：全体部曲生命、伤害、军医治疗量倍率（setDrill 设置，开局与每关都设）。 */
  drillMultiplier = 1;
  /** 设置练兵倍率，并按新倍率重算在场部曲的生命上限（保持血量比例）。 */
  setDrill(multiplier: number): void { this.drillMultiplier = Math.max(1, multiplier); for (const u of this.units) if (u.active) u.applyCampaignHp(this.hpMultiplier()); }
  private hpMultiplier(): number { return (1 + CAMP_TRAINING.hp.perLevel * this.training.hp) * this.drillMultiplier * this.player.growth.allyHpMultiplier() * (this.ch1Trial ? CH1V6.troopHp : 1); } // 统御：部曲生命
  food: number = LEGION.startingFood; dead = 0; recruited = 0;
  order: Order = 'guard';
  private readonly projectiles: LegionProjectiles;
  targetCover?: (e:Enemy)=>LegionObstacle|undefined;
  set projectileBlocker(test: LegionProjectiles['blocked']) { this.projectiles.blocked = test; }
  private readonly tactics: LegionTactics;
  private readonly strikes:Array<{owner:Ally;life:number;target:Enemy;spawn:number;due:number;amount:number;starOrder?:number;
    swing?:{dx:number;dy:number;range:number;start:number}}>=[];
  private readonly soundedAt=new WeakMap<Ally,number>();
  private soundOnce(u:Ally,due:number):void {
    if(this.soundedAt.get(u)===due)return;
    this.soundedAt.set(u,due);this.attackSound?.(u.kind);
  }
  private covered(ax:number,ay:number,bx:number,by:number,e?:Enemy):boolean {
    return !!this.projectiles.blocked?.(ax,ay,bx,by) ||
      !this.navigation.clearSegment(ax,ay,bx,by,0,e?.isSupplySlot?this.targetCover?.(e):undefined);
  }
  private readonly heals: Array<{ owner: Ally; life: number; target: Ally; targetLife: number; due: number; amount: number }> = [];
  visibleCount = 0;
  private viewClock = 0; private combatClock = 0; private nextSquadSlot = 0;
  private stopped = false;
  managedEnemyContact?: (e:Enemy)=>boolean;
  /** 下一次 recruit 的入场点（场外）；用一次就清掉。没设时照旧出现在主将脚下（军营 / 开局 / 读档）。 */
  arriveFrom: { x: number; y: number } | null = null;
  /** 正在从场外跑来入列的援兵：剩余秒数、扬尘计时。跑来途中照常挨打，到了才入列（跟随 / 出击）。 */
  private readonly arriving = new Map<Ally, { left: number; dust: number; life: number ;sprint?:boolean}>();
  get arrivingCount(): number { return this.arriving.size; }
  isArriving(u: Ally): boolean { return this.arriving.has(u); }
  private readonly views: AllyView[] = [];
  /** 阵亡士兵的倒地动画与尸体（留 60 秒）。 */
  readonly corpses: AllyCorpses;
  private readonly near: Enemy[] = []; private readonly friends: Ally[] = [];
  private readonly effects: Array<{ x: number; y: number; tx: number; ty: number; until: number; heal: boolean; sweep: boolean; stab?:boolean; ranged?:boolean }> = [];
  private readonly artEffects: ArtEffects;
  private readonly gfx: Phaser.GameObjects.Graphics;
  /** 兵种出手音效（GameScene 接到 Sfx；HeroSfx.TROOP_ATTACK_SFX）。 */
  attackSound: ((kind: TroopKind) => void) | null = null;
  constructor(private readonly scene: Phaser.Scene, readonly units: Ally[], private readonly player: Player, _legacyCapacity?: number) {
    this.squadOrders = new LegionSquadOrders(units, p => this.reachable(p), p => this.postOpen(p),
      u => u.active && !u.garrison && !this.postOf?.(u),()=>this.rankTemplatesEnabled,()=>this.order);
    this.corpses = new AllyCorpses(scene);
    this.formation=new LegionFormation(player);
    this.formation.campaignPost=u=>this.usesCampaignRanks?this.rankPost(u):undefined;
    this.formation.campaignFacing=()=>this.usesCampaignRanks?this.ranks.get('all')?.heading:undefined;
    this.artEffects=new ArtEffects(scene);
    this.squadFormations = new SquadFormations(player,this.formation,
      team=>units.filter(u=>u.active && !u.garrison && !this.postOf?.(u) && u.squad===team));
    this.command=new CommandBuild(scene,player.growth.build,units,player,(u,now)=>this.fx(u,u.x,u.y,now,true));
    this.gfx = scene.add.graphics().setDepth(DEPTH.fx);
    this.projectiles = new LegionProjectiles(scene);
    this.projectiles.bowReleased=(u,due)=>this.soundOnce(u,due);
    this.projectiles.sampleBlocked=(ax,ay,bx,by,e)=>this.covered(ax,ay,bx,by,e);
    this.tactics = new LegionTactics(this.centerProxy(player), u=>this.preferred(u), u=>{
      const bandPost=this.warbandSlot(u);
      if (bandPost) return bandPost;
      const p=this.rankPost(u) ?? this.squadSlot(u) ?? this.formation.position(u);
      return this.freeAt?.(p.x,p.y) ?? p;
    }, (order,u)=>this.leashExtent(u,order), (u,x,y,now)=>{
      if(this.warband?.ranks.compactShield && this.warband.order!=='charge' && u.warbandOwner==='player' || this.needsLocalDetour(u,x,y,now)){
        const goal=this.compactWalkTarget(u,x,y);x=goal.x;y=goal.y;
      }
      if(this.warband?.march.guideGate(u) && this.warband.order!=='charge' && u.warbandOwner==='player'){
        const p=this.warband.march.lane(u,{x,y});
        if(this.navigation.clearCircleSegment(u.x,u.y,p.x,p.y,u.radius))return p;
        return this.navigation.steer(u.id,u.x,u.y,p.x,p.y,u.radius,now);
      }
      const gate=this.rankByUnit.get(u)?.march;
      if(gate && !this.navigation.clearCircleSegment(u.x,u.y,x,y,u.radius)){
        const corner=this.navigation.steer(u.id,u.x,u.y,x,y,u.radius,now);
        if((corner.x!==x || corner.y!==y) && this.navigation.clearCircleSegment(u.x,u.y,corner.x,corner.y,u.radius))return corner;
      }
      if(gate?.guideGate(u) && this.unitOrder(u)==='guard' && !this.warnings.size && u.ai.mode==='advance' && this.navigation.clearCircleSegment(u.x,u.y,x,y,u.radius))return {x,y};
      const w=this.flowRoute?.(u.x,u.y,x,y);
      if(w){this.navStats.routed++;return w;}
      return this.navigation.steer(u.id,u.x,u.y,x,y,u.radius,now);
    });
    this.tactics.squadOrders = u => this.movementOrder(u);
    this.tactics.hasSquadShape = u => !!this.squadShape(u.squad) && !u.garrison && !this.postOf?.(u);
    this.tactics.squadCanReturn = (u, home) => this.squadReachable?.(u.x, u.y) === true ||
      this.squadStepClear(u.x, u.y, home.x, home.y, u.radius);
    this.tactics.squadChargeClear = (u, tx, ty) => this.squadStepClear(u.x, u.y, tx, ty, u.radius);
    this.tactics.squadEscapeOpen = (u, x, y) => this.postOpen({x,y}) && this.squadStepClear(u.x,u.y,x,y,u.radius);
    this.tactics.holdPosition = (u, point) => {
      const p = this.rankPost(u) ?? this.squadSlot(u) ?? this.formation.holdPosition(u, point);
      return this.postOpen(p) ? p : point;
    };
    this.tactics.relocate=(u,x,y)=>this.place(u,x,y); // 收回兜底也走统一换位（屏外直接换、屏内淡出淡入）
  }
  /** 在编兵力（城防弓手是城里的守军，不算）。 */
  weiBounds?: (x:number,y:number,r:number)=>boolean;
  spearShadow?: MythicWarning;
  spearBounds?: (x:number,y:number,r:number)=>boolean;
  weiWarning?: MythicWarning;
  windWarning?: MythicWarning;
  windBounds?: (x:number,y:number,r:number)=>boolean;
  halberdWarning?: MythicWarning;
  halberdBounds?: (x:number,y:number,r:number)=>boolean;
  get count(): number { let n = 0; for (const u of this.units) if (u.active && !u.garrison) n++; return n; }
  recover(): void { for (const u of this.units) if (u.active) u.hp = u.maxHp; }
  exportState():LegionState {
    return {
      ...(this.squadsEnabled?{recruitSquad:this.recruitSquad}:{}),
      ...(this.rankTemplatesEnabled || this.rankOverride?{rankTemplate:this.rankTemplate,rankOverride:this.rankOverride || undefined}:{}),
      training:{...this.training},groups:{...this.groups},food:this.food,dead:this.dead,recruited:this.recruited,
      levels:{...this.levels},
      soldiers:this.units.filter(u=>u.active && !u.garrison).map(u=>({
        kind:u.kind,hp:u.hp,max:u.maxHp,reserveSoldier:u.reserveSoldier || undefined,
        ...(this.squadsEnabled?{squad:u.squad,soldierId:this.soldierIds.get(u)}:{})
      }))
    };
  }
  restore(state:LegionState):void {
    this.clear();
    if(this.squadsEnabled)this.order='guard';
    this.recruitSquad=state.recruitSquad==='B'?'B':'A';
    this.training=freshTraining();
    for(const id of Object.keys(this.training) as CampTrainingId[]){
      this.training[id]=Math.max(0,Math.min(3,Math.floor(state.training?.[id]??0)));
    }
    this.groups={...state.groups};
    this.command.setState(this.player.growth.build);
    Object.assign(this.levels,state.levels);
    this.rankTemplate=state.rankTemplate==='line' || state.rankTemplate==='open'?state.rankTemplate:'wall';
    this.rankOverride=state.rankOverride===true;
    const ids=new Set<number>();
    for(const {soldierId} of state.soldiers){
      if(soldierId && Number.isSafeInteger(soldierId) && soldierId>0)this.nextSoldierId=Math.max(this.nextSoldierId,soldierId+1);
    }
    this.restoring=true;
    try {
      for(const kind of TROOP_KINDS){
        const saved=state.soldiers.filter(s=>s.kind===kind);
        const start=this.units.length;
        if(saved.length)this.recruit(kind,saved.length,true,true);
        saved.forEach((s,i)=>{
          const u=this.units[start+i];
          u.hp=s.max && Number.isFinite(s.max) && s.max>0 ? u.maxHp*Math.max(0,Math.min(1,s.hp/s.max)) : Math.max(0,Math.min(u.maxHp,s.hp));
          u.reserveSoldier=s.reserveSoldier===true;
          u.squad=s.squad==='B'?'B':'A';
          if(s.soldierId && Number.isSafeInteger(s.soldierId) && s.soldierId>0 && !ids.has(s.soldierId)){
            ids.add(s.soldierId);this.soldierIds.set(u,s.soldierId);
          }
        });
      }
    } finally {this.restoring=false;}
    this.stepRanks(0);
    for(const u of this.units){
      const p=this.rankPost(u)??this.formation.position(u);
      const q=this.freeAt?.(p.x,p.y)??p;
      u.setPosition(q.x,q.y);
    }
    this.food=state.food;this.dead=state.dead;this.recruited=state.recruited;
    this.rebuildGrid();
  }
  /** 招兵价格随当前在编兵力递增：基础价 ×（1 + 0.2 × 在编人数），大军团需要更多军粮维持。extra 用于一次招多人时逐个累加。 */
  recruitCost(kind: TroopKind, extra = 0): number { const n = this.count + extra; return Math.max(1, Math.round(TROOPS[kind].cost * (RECRUIT_PRICE.a + RECRUIT_PRICE.b * n + RECRUIT_PRICE.c * n * n))); }
  /** Legacy bypass argument is accepted for old DEV/Campaign callers; all recruitment is uncapped. */
  recruit(kind: TroopKind, count = 1, free = false, _bypassCapacity = false, team: SquadTeam = this.recruitSquad): boolean {
    if (!TROOPS[kind] || !Number.isSafeInteger(count) || count <= 0) return false;
    if (!Number.isSafeInteger(TROOPS[kind].cost*count)) return false;
    let cost = 0; for (let i = 0; i < count; i++) cost += this.recruitCost(kind, i);
    const newborn:Ally[]=[],reusable=this.units.filter(u=>!u.active);
    if (!free && this.food < cost) return false;
    if (!free) this.food -= cost;
    for (let i = 0; i < count; i++) {
      const x = this.player.x + (i % 3 - 1) * 26, y = this.player.y + 55 + Math.floor(i / 3) * 26;
      let u = reusable.pop();
      if (u) u.reset(x, y, kind, this.levels[kind], this.nextSquadSlot++);
      else { u = new Ally(this.scene, x, y, kind, this.nextSquadSlot++); u.train(this.levels[kind]); this.units.push(u); }
      this.rankByUnit.delete(u);this.pendingJoin.delete(u);
      this.soldierIds.set(u,this.nextSoldierId++);u.squad=this.squadsEnabled?team:'A';
      if (this.warband) u.warbandOwner = 'player';
      this.navigation.forget(u.id);u.applyCampaignHp(this.hpMultiplier());newborn.push(u);this.recruited++;
    }
    const from=this.arriveFrom;this.arriveFrom=null;
    this.regroup();
    const marchEntry=this.usesCampaignRanks && !this.restoring;
    if(marchEntry)for(const u of newborn)this.pendingJoin.add(u);
    const staging=!from && this.warband?.ranks.compactShield?new Set(newborn):undefined;
    newborn.forEach((u,i)=>{
      const bandSlot = this.warbandSlot(u);
      const p = bandSlot ?? this.formation.position(u);
      if (from) u.setPosition(from.x+(i%3-1)*30,from.y+Math.floor(i/3)*30);
      if (bandSlot) {
        const entry = staging?this.compactEntry(u,bandSlot,staging):this.openWarbandPoint(u,u);
        u.setPosition(entry.x,entry.y);
        staging?.delete(u);
      }
      if(marchEntry && !from){
        const heading=this.ranks.get('all')?.heading??this.formation.facing;
        const depth=125+Math.floor(i/3)*28,side=(i%3-1)*28;
        const x=this.player.x-depth*Math.cos(heading)-side*Math.sin(heading);
        const y=this.player.y-depth*Math.sin(heading)+side*Math.cos(heading);
        const q=this.freeAt?.(x,y)??{x,y};u.setPosition(q.x,q.y);
      }
      if (from || bandSlot || marchEntry) this.arriving.set(u,{left:ARRIVAL.maxSeconds,dust:0,life:u.lifeId});
      else u.setPosition(p.x,p.y);
      u.ai.x=p.x; u.ai.y=p.y;
    });
    this.viewClock = 1; this.rebuildGrid(); return true;
  }
  train(kind: TroopKind, free = false): boolean {
    const level = this.levels[kind]; if (!level || level >= 3) return false;
    const cost = LEGION.trainCost[level]; if (!free && this.food < cost) return false;
    if (!free) this.food -= cost; this.levels[kind]++;
    for (const u of this.units) if (u.active && u.kind === kind) u.train(this.levels[kind]);
    return true;
  }
  /** 护阵 / 出击。切回护阵：士兵进入收回状态（RECALL，按行走速度 ×1.2 跑回阵位，正在出手的打完再走）。 */
  cycleOrder(): void { if (this.warband) { this.setWarbandCommand(this.warband.order === 'charge' ? 'recall' : 'charge'); return; } this.squadOrders.clear();this.order = this.order === 'guard' ? 'sortie' : 'guard'; const back = this.order === 'guard'; for (const u of this.units) { u.ai.nextThink = 0; u.ai.recall = back; u.ai.recallAt = 0; } this.onOrder?.(this.order); }
  private regroup(): void {
    this.squads.clear();
    for (const k of TROOP_KINDS) {
      const members = this.units.filter(u => u.active && u.kind === k), groups: Ally[][] = [];
      for (let i = 0; i < members.length; i += LEGION.squadSize) groups.push(members.slice(i, i + LEGION.squadSize));
      this.squads.set(k, groups);
    }
    this.formation.rebuild(this.units,this.groups);
    this.syncWarband();
    this.squadFormations.rebuild();
    let slot = 0;
    // Ranged and healers occupy later, rearward slots in line formations.
    for (const k of ['guardian', 'swordsman', 'spearman', 'halberdier', 'rider', 'archer', 'crossbowman', 'medic'] as TroopKind[]) for (const squad of this.squads.get(k) ?? []) for (const u of squad) u.slot = slot++;
  }
  position(slot: number, count = this.count): { x: number; y: number } {
    const columns = Math.max(3, Math.ceil(Math.sqrt(count)*1.25));
    return { x: (slot % columns - (columns - 1) / 2) * 38, y: 70 + Math.floor(slot / columns) * 38 };
  }
  rebuildGrid(): void { this.grid.clear(); for (const u of this.units) if (u.active) this.grid.insert(u); }
  /** floor：最少留几点血（首领一招打死数到上限后留 1 血）。 */
  onDamageTrace?: (event: {unit:number; life:number; at:number; cause:string; before:number; after:number}) => void;
  private readonly chargeDeaths = new WeakMap<object, number>();
  hurt(u: Ally, raw: number, now: number, source?: { x: number; y: number; normal: boolean }, floor = 0, ignoreHurtGap = false, cause = 'ordinary'): boolean {
    if (!u.active || (!ignoreHurtGap && now < u.hurtUntil)) return false;
    const armor = u.def.armor + (u.kind === 'guardian' && u.level === 3 ? 5 : 0);
    let mitigation = Math.min(this.command.incoming(u,now),this.defense?.incoming(u,now)??1,this.awakeningDefense?.incoming(u,now)??1)*(this.fm?.taken(u)??1)*(this.hurtMul?.(u,source)??1)*this.player.growth.allyNearTakenFactor(u.x-this.player.x,u.y-this.player.y); // 末项：星图「身先士卒」（开关关着恒为 1）
    if (source?.normal) {
      const dx = source.x - u.x, dy = source.y - u.y, d = Math.hypot(dx, dy) || 1;
      const shield=(this.rankTemplatesEnabled || cause==='shield-arrow')?u.guardShieldFace:null;
      const frontal = (dx * (shield?.nx ?? u.facingX) + dy * (shield?.ny ?? u.facingY)) / d >= .25;
      if (frontal && (u.kind === 'guardian' || u.kind === 'swordsman')) {
        let block = 1;
        if (u.kind === 'guardian') block = .55;
        else if (now >= u.ai.blockReady) { block = .5; u.ai.blockReady = now + TACTICS.blockMs; }
        const band=this.warband;
        if (band?.shape === 'shield' && band.order === 'form' && band.ranks.settledShape &&
            u.warbandOwner === 'player' && !u.garrison &&
            (dx*Math.cos(band.ranks.heading)+dy*Math.sin(band.ranks.heading))/d >= .5 &&
            this.warbandStatus()?.mustered === band.members.length) {
          // Replace the personal block factor once; a braced shield still takes damage.
          block = block < 1 ? .46 : .78;
        }
        if (block < 1) {
          mitigation *= block;
          u.ai.blockUntil=now+180;
          if(shield && cause!=='shield-arrow')u.catchShield(now);
        }
      }
    }
    mitigation*=1-CAMP_TRAINING.armor.perLevel*this.training.armor;
    let dmg = Math.max(1, Math.round(Math.max(1, raw - armor) * mitigation));
    if (u.shield > 0 && now < u.shieldUntil) { const a = Math.min(u.shield, dmg); u.shield -= a; dmg -= a; } // 太史慈突围护盾先扣
    const before = u.hp;
    u.hp = Math.max(Math.min(floor, u.hp), u.hp - dmg);
    this.onDamageTrace?.({unit:u.id, life:u.lifeId, at:now, cause, before, after:u.hp});
    u.hurtUntil = now + 350;
    this.onHurt?.(u, now);
    this.defense?.onAllyHurt(u,now);this.awakeningDefense?.onAllyHurt(u,now);
    if (!u.hp) {
      this.onDeath?.(u, now);
      this.corpses.spawn(u, u.view?.sprite, now);
      u.active = false; if (!u.garrison) this.dead++; u.deathsReported = true; const v = u.release(); if (v) this.views.push(v); this.regroup();
     
    }
    return true;
  }
  /** 首领横扫提示：一圈淡金刀光，0.25 秒散去（不震屏）。 */
  private bossSweepFx(x: number, y: number, r: number): void {
    if (HINT_MOCK) { if (HINT_MOCK === 'b') groundScar(this.scene, x, y, r * .8, 'crack'); return; }
    const ring = this.scene.add.image(x, y, FIELD_PAINT, 'ring').setDisplaySize(r * 1.2, r * 1.2).setTint(0xffe0a0).setAlpha(.75).setDepth(DEPTH.fx);
    this.scene.tweens.add({ targets: ring, displayWidth: 2 * r, displayHeight: 2 * r, alpha: 0, duration: 250, onComplete: () => ring.destroy() });
  }
  /** 首领招式打到士兵（伤害 × BOSS_VS_TROOPS.skillMul）。各首领系统直接结算士兵伤害时都走这里。 */
  hurtByBoss(u: Ally, raw: number, now: number): boolean { return this.hurtFromBoss(u, raw * BOSS_VS_TROOPS.skillMul, now); }
  private bossCastAt = -1; private bossCastKills = 0;
  /**
   * 首领打士兵的唯一入口（招式 hurtByBoss / hurtArea、近身横扫都走这里）：× BOSS_VS_ALLY.mul；
   * 挨首领一下后 immuneMs 内不再吃首领伤害（同一招多次判定、持续伤害只算一次）；同一帧结算的一招最多打死 killCapPerCast 个，其余留 1 血。
   */
  hurtFromBoss(u: Ally, raw: number, now: number, source?: { x: number; y: number; normal: boolean }): boolean {
    if (!u.active || now < u.bossImmuneUntil) return false;
    if (now !== this.bossCastAt) { this.bossCastAt = now; this.bossCastKills = 0; }
    const ok = this.hurt(u, raw * BOSS_VS_ALLY.mul * this.player.growth.allyBossTakenMultiplier(), now, source, this.bossCastKills >= BOSS_VS_ALLY.killCapPerCast ? 1 : 0, false, source?.normal ? 'boss-contact' : 'boss-skill');
    if (ok) { u.bossImmuneUntil = now + BOSS_VS_ALLY.immuneMs; if (!u.active) this.bossCastKills++; }
    return ok;
  }
  /**
   * 首领冲锋撞兵（平衡会话审计 S8：原来按冲锋起点时间结算，正在近战、刚挨过小兵的士兵受击间隔没过就被跳过，冲过兵阵几乎不伤兵）：
   * 每名士兵每次冲锋只判定一次（调用方去重），按当前时间结算、无视士兵自身 0.35 秒受击间隔；扣约 BOSS_CHARGE.hpFrac 的最大生命（护甲抵掉，阵型 / 防御 buff 照常减伤）；
   * 一次冲锋（castKey 相同）最多打死 BOSS_VS_ALLY.killCapPerCast 个，其余留 1 血；之后 immuneMs 内不再吃首领伤害。返回是否命中。
   * 不看首领免伤（bossImmuneUntil）：冲锋前一帧首领近身碰到的兵会有 0.5 秒首领免伤，原来冲锋那一下就被吞掉；冲锋本身每兵每次只判一次，叠不起来。
   */
  hurtByCharge(u: Ally, now: number, castKey: object): boolean {
    if (!u.active) return false;
    const kills = this.chargeDeaths.get(castKey) ?? 0;
    const armor = u.def.armor + (u.kind === 'guardian' && u.level === 3 ? 5 : 0);
    const ok = this.hurt(u, u.maxHp * BOSS_CHARGE.hpFrac + armor, now, undefined, kills >= BOSS_VS_ALLY.killCapPerCast ? 1 : 0, true, 'boss-charge');
    if (ok) { u.bossImmuneUntil = now + BOSS_VS_ALLY.immuneMs; if (!u.active) this.chargeDeaths.set(castKey, kills + 1); }
    return ok;
  }
  /** 范围伤害：目前只有首领招式调用（张角雷、华雄、吕布、徐荣），按首领倍率结算。 */
  hurtThreat(threat:ArmyThreat,damage:number,now:number):void {
    const r=threat.radius+(threat.halfWidth??0)+30;
    for(const u of this.grid.query(threat.x,threat.y,r,this.friends)){
      if(u.active && insideArmyThreat(threat,u,u.radius*.5))this.hurtByBoss(u,damage,now);
      if(this.stopped)break;
    }
  }
  hurtArea(x: number, y: number, radius: number, damage: number, now: number, angle?: number, arc = Math.PI * 2): void {
    for (const u of this.grid.query(x, y, radius + 20, this.friends)) if (u.active && Math.hypot(u.x - x, u.y - y) <= radius + u.radius && (angle === undefined || Math.cos(Math.atan2(u.y - y, u.x - x) - angle) >= Math.cos(arc / 2))) this.hurtByBoss(u, damage, now);
  }
  /** 最近一次「打怪得钱」的来源（世界坐标 + 时刻）：钱币飞入钱袋从这里飞起（ui/CoinFly）。 */
  foodFrom: { x: number; y: number; t: number } | null = null;
  onKill(enemy: Enemy): void {
    this.foodFrom = { x: enemy.sprite.x, y: enemy.sprite.y, t: performance.now() };
    if (this.ch1Trial) { const F = CH1V6.food; if (enemy.kind === 'boss') this.food += F.boss; else if (enemy.kind === 'elite') this.food += F.elite; else if (++this.trialKills >= F.perKills) { this.trialKills = 0; this.food += 1; } return; } // 第一章试验数值 ch1v6
    this.food += enemy.kind === 'boss' ? 20 : enemy.kind === 'elite' ? 5 : 1;
  }
  /** 第一章试验数值 ch1v6（GameScene 每帧设）：随军粮、部曲生命按 data/ch1Trial。 */
  private ch1Trial = false; private trialKills = 0;
  setCh1Trial(on: boolean): void { if (on === this.ch1Trial) return; this.ch1Trial = on; for (const u of this.units) if (u.active) u.applyCampaignHp(this.hpMultiplier()); }
  stop(): void { this.starOrders.clear();this.command.clear(); this.stopped = true; this.player.armyDamageTakenMul = 1; this.effects.length = 0; this.artEffects.clear(); this.heals.length = 0; this.strikes.length=0; this.projectiles.clear(); this.gfx.clear(); }
  clear(): void { this.rankByUnit.clear();this.ranks.clear();this.pendingJoin.clear();this.facingTeams.clear();this.rankOverride=false;this.rankTemplate='wall';this.squadOrders.clear();this.squadFormations.clear();this.stuck.clear();this.arriving.clear();this.warnings.clear(); this.starOrders.clear();this.corpses.clear(); this.command.clear();this.projectiles.clear(); this.heals.length = 0;this.strikes.length=0; for (const u of this.units) { const v = u.release(); if (v) this.views.push(v); } this.units.length = 0;this.navigation.clear();this.formation.clear(); this.squads.clear(); this.grid.clear(); }
  /** 援兵从场外跑向自己的阵位：到了（或 3 秒到点）才入列。 */
  private stepArrival(u: Ally, dt: number, now: number): void {
    const a = this.arriving.get(u)!; if (!u.active || u.lifeId !== a.life) { this.arriving.delete(u); return; }
    const bandSlot = this.warbandSlot(u);
    const ranked=this.usesCampaignRanks && this.campaignInfantry(u);
    const shaped=bandSlot ?? this.rankPost(u) ?? this.squadSlot(u) ?? (ranked ? this.formation.position(u) : undefined);
    const p=shaped ?? this.formation.position(u); a.left -= dt; a.dust -= dt;
    // 超时没到：先冲刺（移速 ×sprintMul、再给 sprintSeconds 秒，被挡时沿绕障导航），还到不了才兜底换位（不再直接瞬移到阵位）
    if (a.left <= 0 && !a.sprint) { a.sprint = true; a.left = ARRIVAL.sprintSeconds; }
    const x=u.x, y=u.y;
    const gate=bandSlot && this.warband?.march.guideGate(u);
    const goal=bandSlot && this.warband?.ranks.compactShield?this.compactWalkTarget(u,p.x,p.y):p;
    const post=gate ? this.warband!.march.lane(u,goal) : goal;
    const waypoint=(!gate && this.flowRoute?.(x,y,post.x,post.y)) || (shaped ? this.navigation.steer(u.id,x,y,post.x,post.y,u.radius,now) : post);
    u.moveTo(waypoint.x, waypoint.y, dt, u.def.speed * (a.sprint ? ARRIVAL.sprintMul : ARRIVAL.speedMul), now);
    if (shaped && (!this.squadStepClear(x,y,u.x,u.y,u.radius,u) || (ranked || bandSlot) && this.insideField?.(u.x,u.y,u.radius) === false)) {
      if(ranked || bandSlot)u.cancelWalkStep(x,y);else u.setPosition(x,y);
    }
    if (a.dust <= 0) { a.dust = ARRIVAL.dustEvery; playSheet(this.scene, 'fx_collapse_dust', u.x, u.y + 8, { size: 46, depth: DEPTH.ground + 4, ms: 420, alpha: .42 }); }
    const reached = Math.hypot(p.x-u.x,p.y-u.y) <= (bandSlot ? RANK_TOLERANCE : ARRIVAL.joinDist);
    if (reached || !ranked && !bandSlot && a.left <= 0) { if (a.left <= 0 && !shaped) { const q = this.freeAt?.(p.x, p.y) ?? p; this.place(u, q.x, q.y); } u.ai.x = p.x; u.ai.y = p.y; u.ai.nextThink = 0; this.arriving.delete(u); }
  }
  /** 掉队卡住（离阵位 260 以外、2 秒没靠近 40 像素）：在阵位旁的可走点淡入归队（不穿墙：落点由 freeAt 挑主将走得到的格）。出击追敌时不管。 */
  private rejoinIfStuck(u: Ally, now: number): void {
    const cmd = this.movementOrder(u);
    if (cmd || this.order === 'sortie' && this.tactics.canAttack(u)) { this.stuck.delete(u); return; }
    const p = this.postOf?.(u) ?? this.formation.position(u), d = Math.hypot(p.x - u.x, p.y - u.y); let s = this.stuck.get(u);
    if (d < 260) { if (s) this.stuck.delete(u); return; }
    if (!s || d < s.best - 40) { this.stuck.set(u, { best: d, at: now }); return; }
    if (now - s.at < 2000) return;
    const q=this.freeAt!(p.x,p.y);
    this.stuck.delete(u);
    this.place(u,q.x,q.y,()=>{
      u.ai.x=q.x; u.ai.y=q.y; u.ai.nextThink=0; this.navStats.rejoined++;
    });
  }
  update(dt: number, now: number, enemies: Enemy[], enemyGrid: SpatialGrid<Enemy>, damage: (e: Enemy, n: number, contact?:StrikeContact) => boolean|void): void {
    this.corpses.update(now);
    const threats=this.warnings.size?[...this.warnings.values()]:null;
    this.evasion.begin(threats??[]);
    if (this.stopped) return;
    const ranked=this.usesCampaignRanks;
    this.formation.setNarrow(this.navigation.nearWall(this.player.x,this.player.y,this.formation.narrow));this.formation.update(dt,ranked);const signature=JSON.stringify(this.groups);if(signature!==this.groupSignature){this.groupSignature=signature;this.regroup();for(const u of this.units)u.ai.nextThink=now+(u.id*53)%240;}
    let forward=0;
    if(ranked && (this.squadStatus('A').order==='sortie' || this.squadStatus('B').order==='sortie')){
      const reach=this.formation.extent+240;
      const ahead=enemyGrid.query(this.player.x,this.player.y,reach,this.near).some(e=>{
        if(!e.active || e.hp<=0 || e.invulnerable || e.isSupplySlot || e.def.behavior==='wall')return false;
        const p=this.formation.local(e.x,e.y);
        return p.y>0 && p.y<reach && Math.abs(p.x)<Math.min(p.y+48,this.formation.extent+75);
      });
      if(ahead)forward=64;
    }
    this.stepWarband(dt,enemies);
    if (this.squadsEnabled) this.squadOrders.update();
    this.stepRanks(dt,enemyGrid);
    this.command.update(now,(x,y,r)=>enemyGrid.query(x,y,r));
    const deal=(e:Enemy,n:number,u?:Ally,life?:number,issued?:number,contact?:StrikeContact):boolean=>{
      const hp=e.hp,spawn=e.spawnId,accepted=damage(e,n,contact),wounded=e.spawnId===spawn && e.hp<hp;
      if(issued!==undefined && u?.active && u.lifeId===life && wounded)this.onStarVolleyHit?.(e,now,issued);
      return accepted??wounded;
    };
    this.projectiles.update(dt, now, enemyGrid, deal);
    if (this.stopped) return;
    for (let i = this.heals.length - 1; i >= 0; i--) {
      const h = this.heals[i]; if (now < h.due) continue;
      this.heals.splice(i, 1);
      if (h.owner.active && h.owner.lifeId === h.life && h.target.active && h.target.lifeId === h.targetLife && Math.hypot(h.owner.x - h.target.x, h.owner.y - h.target.y) <= h.owner.def.range) { h.target.hp = Math.min(h.target.maxHp, h.target.hp + h.amount); this.fx(h.owner, h.target.x, h.target.y, now, true); }
    }
    for(let i=this.strikes.length-1;i>=0;i--){
      const hit=this.strikes[i];if(now<hit.due)continue;
      this.strikes.splice(i,1);
      const {owner:u,target:e,swing}=hit;
      if(!u.active||u.lifeId!==hit.life)continue;
      if(swing){
        if(u.attackStarted!==swing.start || u.attackUntil<hit.due || u.ai.recall || this.busy?.(u))continue;
        this.soundOnce(u,hit.due);
      }
      if(!e.active || e.spawnId!==hit.spawn)continue;
      if(swing){
        const vx=swing.dx*swing.range,vy=swing.dy*swing.range;
        const t=arrowEntry(u.x,u.y,vx,vy,e.x,e.y,e.radius);
        if(!Number.isFinite(t))continue;
        const x=u.x+t*vx,y=u.y+t*vy;
        if(this.covered(u.x,u.y,x,y,e))continue;
        const contact={kind:'swordsman' as const,x,y:y-Math.min(38,e.radius*1.5),dx:swing.dx,dy:swing.dy};
        const accepted=deal(e,hit.amount,u,hit.life,hit.starOrder,contact);
        if(accepted && e.active && e.spawnId===hit.spawn && this.navigation.clearCircleSegment(e.x,e.y,e.x+3*swing.dx,e.y+3*swing.dy,e.radius))
          this.knock(u,e,3,now);
      }else if(Math.hypot(u.x-e.x,u.y-e.y)<=u.def.range+e.radius){
        this.fx(u,e.x,e.y,now,false);this.knock(u,e,4,now);deal(e,hit.amount,u,hit.life,hit.starOrder);
      }
      if(this.stopped)return;
    }
    this.viewClock += dt; this.combatClock += dt;
    this.starClock=now;for(const[u,m]of this.starOrders)if(!u.active||u.lifeId!==m.life||now>=m.until||!m.target.active||m.target.spawnId!==m.spawn)this.starOrders.delete(u);
    const stats = { range: this.rangeMul, melee: this.damageMul*this.player.growth.allyDamageMultiplier()*1, attackSpeed: 1 };
    for (const u of this.units) {
      if (!u.active) continue;
      if(this.warband && u.warbandOwner==='player'){
        const origin=this.marchOrigins.get(u);
        if(origin){origin.x=u.x;origin.y=u.y;}else this.marchOrigins.set(u,{x:u.x,y:u.y});
      }
      u.beginStep();
      if (this.arriving.size && this.arriving.has(u)) { this.stepArrival(u, dt, now); continue; }
      if (this.busy?.(u)) continue;
      u.simDebt += dt; const nearPlayer = Math.hypot(u.x - this.player.x, u.y - this.player.y) < 900;
      if (!nearPlayer && u.simDebt < LEGION.farStep) continue;
      const step = nearPlayer ? dt : u.simDebt; u.simDebt = 0;
      if(threats){
        const goal=this.evasion.exit(u,u.radius*.5,(a,b)=>(this.insideField?.(b.x,b.y,u.radius)??true) && this.navigation.clearSegment(a.x,a.y,b.x,b.y,u.radius),u.id,now/1000);
        if(goal){u.moveTo(goal.x,goal.y,step,u.def.speed,now);continue;}
      }
      if(this.spearShadow){
        const exit=shadowExit(this.spearShadow,u,(a,b)=>(this.spearBounds?.(b.x,b.y,u.radius)??true) && this.navigation.clearSegment(a.x,a.y,b.x,b.y,u.radius));
        if(exit){u.moveTo(exit.x,exit.y,step,u.def.speed,now);continue;}
      }
      if(this.windWarning){
        const exit=windExit(this.windWarning,u,now/1000,(a,b)=>(this.windBounds?.(b.x,b.y,u.radius)??true)&&this.navigation.clearSegment(a.x,a.y,b.x,b.y,u.radius));
        if(exit){u.moveTo(exit.x,exit.y,step,u.def.speed,now);continue;}
      }
      if(this.halberdWarning){
        const exit=halberdExit(this.halberdWarning,u,(a,b)=>(this.halberdBounds?.(b.x,b.y,u.radius) ?? true) && this.navigation.clearSegment(a.x,a.y,b.x,b.y,u.radius));
        if(exit){u.moveTo(exit.x,exit.y,step,u.def.speed,now);continue;}
      }
      const wei=this.weiWarning;
      if(wei?.wei?.stance==='bow'){
        const exit=weiBowExit(wei,u,(a,b)=>(this.weiBounds?.(b.x,b.y,u.radius)??true) && this.navigation.clearSegment(a.x,a.y,b.x,b.y,u.radius));
        if(exit){u.moveTo(exit.x,exit.y,step,u.def.speed,now);continue;}
      }
      const localCommand = this.movementOrder(u);
      const before=localCommand || threats || wei?.wei?.stance==='shield'?{x:u.x,y:u.y}:undefined;
      this.tactics.postOf = this.postOf;
      const bandPost = this.warband?.room.active && u.warbandOwner==='player' && !u.garrison ? this.recallGuide(u) :
        this.warband?.order !== 'charge' ? this.warbandSlot(u) : undefined;
      if (bandPost) {
        const b=this.warband!,marching=b.march.moving && b.order==='form';
        const compactHeroRadius=b.ranks.compactShield?this.player.radius:undefined;
        const contact=b.order==='form' && !marching && !b.march.narrow && !threats?.length
          ? this.tactics.rankContact(u,bandPost,enemyGrid,now,this.grid,compactHeroRadius) : null;
        this.tactics.formUp(u,bandPost,step,now,this.grid,marching?FOLLOW_TOLERANCE:RANK_TOLERANCE,
          b.ranks.heading,this.warbandMarchPace,marching?b.ranks.velocity(u.id):undefined,contact,compactHeroRadius);
        if(b.room.active)u.ai.recall=true;
      } else if(!ranked || !this.campaignRankStep(u,step,now,enemyGrid,forward)) {
        this.tactics.think(u, now, this.unitOrder(u), enemyGrid, this.grid);
        this.tactics.move(u, step, now, this.grid);
      }
      if (localCommand && before && (!this.squadStepClear(before.x,before.y,u.x,u.y,u.radius,u) ||
          (ranked || u.warbandOwner === 'player') && this.insideField?.(u.x,u.y,u.radius) === false)) {
        if(ranked || u.warbandOwner==='player')u.cancelWalkStep(before.x,before.y);else u.setPosition(before.x,before.y);
        if (u.ai.mode === 'charge') u.ai.mode = 'advance';
        u.ai.nextThink = 0;
      }
      const held=before && weiAdvance(wei,before,u,now/1000);
      if(held)u.setPosition(held.x,held.y);
      if(before && threats && !threatened(threats,before,u.radius*.5) && threatened(threats,u,u.radius*.5))u.setPosition(before.x,before.y);
      u.cooldown = Math.max(0, u.cooldown - step);
      if (this.freeAt) this.rejoinIfStuck(u, now);
    }
    this.rebuildGrid();
    if (this.warband?.order === 'recall' && this.warbandStatus()?.gathering === 0) this.warband.order = 'form';
    if (this.combatClock >= LEGION.nearStep) {
      this.combatClock = 0;
      for (const u of this.units) {
        if (!u.active || u.cooldown > 0 || u.kind === 'rider' && u.ai.mode === 'return' || u.ai.recall || this.arriving.has(u) || this.busy?.(u)) continue;
        const range = u.def.range * (u.def.ranged ? stats.range : u.kind === 'halberdier' && u.level === 3 ? 1.25 : 1) * (this.fm?.range(u) ?? 1) * (this.postRangeMul?.(u) ?? 1);
        if (u.kind === 'medic') {
          const wounded = this.grid.query(u.x, u.y, range, this.friends).filter(a => a.active && a.hp < a.maxHp && Math.hypot(a.x - u.x, a.y - u.y) <= range).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
          for (const friend of wounded.slice(0, u.level === 3 ? 3 : 1)) { u.act(friend.x, friend.y, now, 480); this.heals.push({ owner: u, life: u.lifeId, target: friend, targetLife: friend.lifeId, amount: u.def.damage * (1 + .35 * (u.level - 1)) * this.healingMultiplier * this.drillMultiplier, due: now + 240 }); }
          if (wounded.length) u.cooldown = u.def.cooldown * (1 - .1 * (u.level - 1)) / stats.attackSpeed;
          continue;
        }
        const defensive = !this.tactics.canAttack(u);
        const seekRange = defensive && !u.def.ranged ? Math.min(range, 55) : range;
        const order=this.unitOrder(u);
        const target = this.tactics.select(u, enemyGrid, seekRange, defensive ? Infinity : (order==='guard'?TACTICS.guardLeash:TACTICS.sortieLeash)+this.leashExtent(u,order));
        if (!target) continue;
        const candidates = enemyGrid.query(u.x, u.y, seekRange, this.near).filter(e => e.active && !e.invulnerable && Math.hypot(e.x - u.x, e.y - u.y) <= seekRange);
        candidates.sort((a, b) => a === target ? -1 : b === target ? 1 : (a.x - u.x) ** 2 + (a.y - u.y) ** 2 - (b.x - u.x) ** 2 - (b.y - u.y) ** 2);
        const hits = u.kind === 'halberdier' ? candidates.filter(e => Math.hypot(e.x - candidates[0].x, e.y - candidates[0].y) < 75) : candidates.slice(0, u.level === 3 && ['swordsman', 'archer'].includes(u.kind) ? 2 : u.kind === 'rider' && u.level === 3 ? 3 : 1);
        u.cooldown = u.def.cooldown / stats.attackSpeed;
        if(u.kind!=='archer' && u.kind!=='swordsman')this.attackSound?.(u.kind);
        u.act(candidates[0].x, candidates[0].y, now, u.kind === 'crossbowman' ? 420 : u.def.ranged ? 340 : 300);
        const starOrder=this.takeStarOrder(u,target,now);
        for (const e of hits) {
          if (u.kind === 'rider' && u.ai.mode === 'charge') {
            if (u.ai.chargeHits.has(e.spawnId) || u.ai.chargeHits.size >= (u.level === 3 ? 3 : 1)) continue;
            u.ai.chargeHits.add(e.spawnId);
          }
          const amount = u.def.damage * this.drillMultiplier * (1+CAMP_TRAINING.attack.perLevel*this.training.attack) * (1 + .25 * (u.level - 1)) * stats.melee * (u.kind === 'spearman' && e.kind === 'cavalry' && u.level === 3 ? 2 : 1) * (this.fm?.dmg(u, e) ?? 1) * (this.hitMul?.(u, e) ?? 1) * this.player.growth.allyNearDamageFactor(u.x - this.player.x, u.y - this.player.y); // 末项：星图「号令」（开关关着恒为 1）
          if (u.def.ranged) { if (u.kind === 'crossbowman') { const total = Math.max(1, Math.round(amount)), first = u.level === 3 ? total : Math.ceil(total / 2), second = u.level === 3 ? total : Math.floor(total / 2); this.projectiles.fire(u, e, first, now + 180,starOrder); if (second) this.projectiles.fire(u, e, second, now + 260,starOrder); } else this.projectiles.fire(u, e, amount, now + 180,starOrder,now); }
          else if(u.kind==='swordsman'){
            const dx=e.x-u.x,dy=e.y-u.y,d=Math.hypot(dx,dy);
            this.strikes.push({owner:u,life:u.lifeId,target:e,spawn:e.spawnId,due:now+150,amount,starOrder,
              swing:{dx:d?dx/d:u.facingX,dy:d?dy/d:u.facingY,range,start:now}});
          }
          else if(u.kind==='spearman'){this.strikes.push({owner:u,life:u.lifeId,target:e,spawn:e.spawnId,due:now+120,amount,starOrder});}
          else { this.fx(u, e.x, e.y, now, false); this.knock(u, e, u.kind==='rider'?5:3, now); deal(e, amount,u,u.lifeId,starOrder); }
          if (this.stopped) return;
        }
      }
      for (const e of enemies) if (e.active && e.def.behavior!=='wall' && !e.isSupplySlot && !e.invulnerable && (e.controlImmune || now >= e.stunUntil) && e.contactCd <= 0 && !this.managedEnemyContact?.(e)) {
        const boss = e.kind === 'boss', reach = boss ? BOSS_VS_TROOPS.sweepReach : 2, victims = this.grid.query(e.x, e.y, e.radius + 20 + reach, this.friends);
        { let hitAny = false;
          // 首领：伤害 × contactMul，横扫身边 sweepReach 内所有士兵；其他敌人贴身一次只打一个
          for (const u of victims) if (u.active && Math.hypot(u.x - e.x, u.y - e.y) < u.radius + e.radius + reach) { if (boss) this.hurtFromBoss(u, e.def.damage * BOSS_VS_TROOPS.contactMul, now, { x: e.x, y: e.y, normal: false }); else this.hurt(u, e.def.damage, now, { x: e.x, y: e.y, normal: true }); hitAny = true; if (!boss && e.kind !== 'cavalry' && !e.showContactPose(now,u.x-e.x,u.y-e.y,true)) e.startAttack(now, Math.abs(u.x - e.x) > Math.abs(u.y - e.y) ? u.x < e.x ? 'left' : 'right' : u.y < e.y ? 'up' : 'down'); if (!boss) break; }
          if (hitAny) { e.contactCd = 1; if (boss) this.bossSweepFx(e.x, e.y, e.radius + reach); } }
      }
    }
   
    if (this.viewClock >= .25) { this.viewClock = 0; this.selectViews(); }
    this.artEffects.update(now);
    const paint=fieldPaintFor(this.gfx.clear());
    for (const u of this.units) if (u.active) {
      if(this.arrowShieldGuard)u.setShieldGuard(this.shieldGuardHeading(u),now);
      if(!u.view)continue;
      u.render(now);
      u.view.label.setVisible(false);
      const signal=this.starOrders.get(u);
      if(signal&&signal.life===u.lifeId&&now<signal.until){
        paint.stamp('standard',u.x-9,u.y-32,10,15,0,Math.min(1,(signal.until-now)/180),signal.used?0xb5d9c2:0xffffff);
      }
      if(now<u.ai.blockUntil && !u.view.heldShield?.visible)paint.stamp('shield',u.x+u.facingX*16,u.y+u.facingY*16-10,17,17);
      if(u.ai.mode==='retreat')paint.stamp('hoof',u.x,u.y+15,11,7,Math.atan2(u.ai.faceY,u.ai.faceX),.55,0xbadaca);
      if(u.ai.mode==='charge')paint.stamp('hoof',u.x-u.ai.faceX*19,u.y-u.ai.faceY*19,20,13,Math.atan2(u.ai.faceY,u.ai.faceX),.58);
    }
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i]; if (now >= e.until) { this.effects.splice(i, 1); continue; }
      const fade = Math.min(1,(e.until-now)/(e.heal?160:200));
      if (e.heal) {
        paint.stamp('herb',e.tx,e.ty-19-(1-fade)*5,15,16,0,fade);
      } else {
        const t=1-fade, angle=Math.atan2(e.ty-e.y,e.tx-e.x), cx=Math.cos(angle),cy=Math.sin(angle),hitY=e.ty-8;
        if(e.stab){
          const sx=e.x+cx*12,sy=e.y-10+cy*12,reach=Math.min(1,t/.35);
          const tx=sx+(e.tx-cx*6-sx)*reach,ty=sy+(hitY-sy)*reach;
          const length=Math.hypot(tx-sx,ty-sy);
          paint.stamp('spear',(sx+tx)/2,(sy+ty)/2,length,Math.min(14,length*.32),Math.atan2(ty-sy,tx-sx),Math.min(1,fade*1.6));
        }else if(!e.sweep && !e.ranged){
          paint.stamp('slash',e.tx,hitY,18,28,angle+(t-.5)*.8,fade);
        }
        if(!e.ranged && t>.25)paint.stamp('impact',e.tx,hitY,18,13,angle,fade);
        if(e.sweep){
          const r=Math.min(100,Math.hypot(e.tx-e.x,e.ty-e.y));
          paint.stamp('slash',e.x+cx*r*.82,e.y+cy*r*.82,18,r*.76,angle,fade*.72);
        }
      }
    }
  }
  /** 近战受击小幅后退，增加打击感；首领、免控、墙体与补给不受影响。 */
  private readonly knockedAt = new WeakMap<Enemy, number>();
  private knock(u: Ally, e: Enemy, px: number, now: number): void { if ((this.knockedAt.get(e) ?? -Infinity) > now - 120) return; this.knockedAt.set(e, now); if (!e.active || e.kind === 'boss' || e.controlImmune || e.def.behavior === 'wall' || e.isSupplySlot) return; const dx = e.x - u.x, dy = e.y - u.y, d = Math.hypot(dx, dy) || 1; e.sprite.x += dx / d * px; e.sprite.y += dy / d * px; }
  private fx(u: Ally, x: number, y: number, now: number, heal: boolean): void { if(!heal&&this.visibleCount>=60){if(now<this.visualAt)return;this.visualAt=now+24;} if(heal)this.artEffects.show(5,x,y-10,38,now,260); else if(u.kind==='rider')this.artEffects.show(6,x,y,44,now,180); else if(u.kind==='halberdier')this.artEffects.show(1,u.x,u.y,65,now,140,Math.atan2(y-u.y,x-u.x)); if (this.effects.length < 48 && u.view) this.effects.push({ x: u.x, y: u.y, tx: x, ty: y, until: now + 200, heal, sweep: u.kind === 'halberdier',stab:u.kind==='spearman',ranged:!!u.def.ranged }); }
  private selectViews(): void {
    const view=this.scene.cameras.main.worldView;
    const active=this.units.filter(u=>u.active&&u.x>=view.x-100&&u.x<=view.right+100&&u.y>=view.y-100&&u.y<=view.bottom+100);
    const show=new Set(active.map(u=>u.id));
    for(const u of this.units)if(u.view&&(!u.active||!show.has(u.id))){const v=u.release();if(v)this.views.push(v);}
    for(const u of active)if(!u.view)u.attach(this.views.pop()??Ally.makeView(this.scene));
    this.visibleCount=active.length;
  }
}
