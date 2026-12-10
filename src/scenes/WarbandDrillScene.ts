import { GameScene } from './GameScene';
import { getChapter, type ChapterDef } from '../data/chapters';
import { TROOPS } from '../data/legion';
import type { Enemy } from '../entities/Enemy';
import { actorDepth, DEPTH, IS_DESKTOP, RENDER_SCALE } from '../config';
import { paintV2Road } from '../systems/EnvGround';
import { SishuiObstacles } from '../systems/SishuiObstacles';
import { warbandLocation } from '../systems/WarbandSession';
import { WarbandDrillHud, type DrillCommand } from '../ui/WarbandDrillHud';
import { isEnglish, translate } from '../i18n/language';

const levy=['swordsman','spearman','archer'] as const;
type Offer='recruit'|'upgrade';
export class WarbandDrillScene extends GameScene {
  constructor(){super('WarbandDrillScene');}
  protected override get warbandDrill(){return true;}
  readonly drillLog:Array<{event:string;at:number;detail:string}>=[];
  private orders!:WarbandDrillHud;
  private gatePassed=false;
  private closed=false;
  private offers:Offer[]=[];
  private choosing=false;
  private base={x:0,y:0};
  private nextPaint=0;
  private nextFootfall=0;
  private rallySince:number|null=null;
  private recallIssued=false;
  private readonly fieldColumn=new URLSearchParams(location.search).get('formationDrill')==='20';
  protected override customChapter():ChapterDef{
    return {...getChapter('huangjin'),name:'军阵演武',label:'演武',bossName:'敌军校尉',ground:'ground_v2_grass',
      waves:[{name:'校场交锋',start:0}],recruitWaves:[],objective:undefined};
  }
  protected override setupStory(){}
  protected override phaseEligible(){return false;}
  protected override stableRewardKey(){return null;}
  protected override updateSpawner(){}
  protected override legionOrderOverride(){
    this.issue(this.legion.warbandStatus()?.order==='charge'?'recall':'charge');return true;
  }
  protected override leaveBattle(){location.replace(warbandLocation());}
  protected override onHeroLevelUp(gained:number){
    for(let i=0;i<gained;i++)this.offers.push('recruit');
    if(gained)this.log('level',String(this.player.level));
  }
  private log(event:string,detail:string){this.drillLog.push({event,at:Math.round(this.combatNow),detail});}
  override create(){
    super.create();
    this.base={x:this.player.x,y:this.player.y};
    this.legion.enableWarband(0,this.fieldColumn ? 4 : 'roster');
    const counts=this.fieldColumn?[8,6,6]:[2,2,1];
    levy.forEach((kind,i)=>this.legion.recruit(kind,counts[i],true));
    const {x,y}=this.base;
    if(this.fieldColumn){
      this.battlefieldDetails.useStructuredLayout();
      this.ground.setTint(0xd3d1bc);
      if(IS_DESKTOP)this.cameras.main.setZoom(RENDER_SCALE*.78);
    }
    if(paintV2Road(this,'warband-field-road','road_v2_dirt',144,false)){
      this.add.tileSprite(x+(this.fieldColumn?860:310),y,this.fieldColumn?2800:1750,144,'warband-field-road')
        .setAlpha(this.fieldColumn ? .63 : .88).setDepth(DEPTH.ground+.5);
    }
    const left=this.fieldColumn?420:100,right=this.fieldColumn?720:180,outer=this.fieldColumn?360:195;
    this.sishuiObstacles=new SishuiObstacles([-1,1].map(side=>({
      left:x+left,right:x+right,top:y+(side<0?-outer:46),bottom:y+(side<0?-46:outer)})));
    this.legion.navigation.setBoxes(this.sishuiObstacles.footprints);
    this.legion.projectileBlocker=this.friendlyShotBlocked=(ax,ay,bx,by)=>
      !this.legion.navigation.clearSegment(ax,ay,bx,by,1);
    // Each line of tents leaves a clear path between the two inner pegs.
    for(const side of [-1,1]){
      const columns=this.fieldColumn?[left+48,left+150,right-48]:[140];
      const rows=this.fieldColumn?[79,159,239,319]:[78,146];
      // Keep the paler tents along the inner line; officers' quarters and supplies sit behind them.
      const campArt=side<0?[8,9,8,9,1,13,8,10,9,1,9,8]:[12,13,12,9,8,9,1,13,10,9,8,1];
      for(const [col,cx] of columns.entries()){
        for(const [row,dy] of rows.entries()){
          const fy=y+side*dy+25;
          // Lower roofline on the near edge leaves room to read the marching files.
          const lowShelter=this.fieldColumn && side===1 && dy===79;
          if(this.fieldColumn)this.add.image(x+cx+4,fy,'shadow').setDisplaySize(108,23).setAlpha(.33).setDepth(DEPTH.ground+1);
          const frame=this.fieldColumn?campArt[row*columns.length+col]:8;
          this.add.image(x+cx,fy,'env_props',frame)
            .setFlipX(cx===right-48||dy===146).setDisplaySize(frame===1?98:126,lowShelter||frame===1?85:112)
            .setOrigin(.5,.88).setTint(this.fieldColumn?0xe0dac9:0xffffff).setDepth(actorDepth(fy));
        }
      }
      for(const cx of this.fieldColumn?[left,right]:[98]){
        this.add.image(x+cx,y+side*61,'env_props',4).setDisplaySize(64,73).setOrigin(.5,.91).setDepth(actorDepth(y+side*61));
      }
    }
    this.orders=new WarbandDrillHud(k=>this.issue(k),()=>location.replace(warbandLocation()));
    this.events.once('shutdown',()=>this.orders.destroy());
    this.log('start',this.fieldColumn?'八刀盾、六长枪、六弓':'两刀盾、两长枪、一弓');this.paint();
  }
  protected override updateCamera(dt:number){
    super.updateCamera(dt);
    if(this.fieldColumn && IS_DESKTOP)this.cameras.main.scrollX+=66*(1-Math.exp(-11*dt));
  }
  private issue(key:DrillCommand){
    if(this.closed||this.choosing||this.mode!=='none')return;
    if(this.legion.setWarbandCommand(key)){
      if(key==='recall'||key==='charge')this.recallIssued=key==='recall';
      this.log('command',key);this.paint();
    }
  }
  protected override killEnemy(e:Enemy,playerCredit=true){
    if(!e.active)return;
    const member=this.warbandEnemies?.ownership(e);
    super.killEnemy(e,playerCredit);
    if(!member||e.active)return;
    this.warbandEnemies?.refreshMarkers();
    this.log(member.commander?'captain-down':'enemy-down',member.id);
    if(member.commander)this.offers.push('upgrade');
  }
  private openReward(){
    const offer=this.offers[0];if(!offer||this.choosing||this.closed||this.mode!=='none')return;
    this.choosing=true;this.setMode('story');
    const opts=offer==='recruit'?levy.map(key=>({key,label:translate(TROOPS[key].name)+' +1'})):
      [...levy.filter(key=>this.legion.levels[key]<3).map(key=>{
        const level=this.legion.levels[key];
        return {key,label:isEnglish()?translate(TROOPS[key].name)+' Lv. '+level+' → '+(level+1):TROOPS[key].name+' '+level+'→'+(level+1)+'级'};
      }),{key:'hero',label:'主将兵刃 +8%'}];
    this.orders.offer(offer==='recruit'?'晋级 · 选一名援兵':'缴获军械 · 选一项强化',offer,opts,key=>{
      if(!this.choosing||this.offers[0]!==offer)return;
      const kind=levy.find(v=>v===key);
      if(offer==='upgrade'&&key==='hero')this.player.stats.damageMul+=.08;
      else if(!kind||!(offer==='recruit'?this.legion.recruit(kind,1,true):this.legion.train(kind,true)))return;
      this.log(offer,key);this.offers.shift();this.choosing=false;this.orders.close();
      this.sfx.play(offer==='recruit'?'recruit':'purchase');this.setMode('none');this.openReward();this.paint();
    });this.paint();
  }
  private paint(){
    const a=this.legion.warbandStatus();if(!a)return;
    const foes=this.warbandEnemies?.summaries()??[];
    const report=foes.map(t=>{
      const state=!t.leaderAlive?'·散':!this.fieldColumn?'':t.phase==='advance'?'·推进':'·接敌';
      return translate(t.name)+' '+t.alive+translate(state);
    }).join(isEnglish()?' · ':'　');
    let hint=this.warbandEnemies?'列阵迎敌，击破领军者':!this.gatePassed?'向东穿过两排营帐之间的旗门':'出营后向东整队，迎击两营';
    if(this.warbandEnemies?.defeated)hint='敌阵已破，撤回部曲归队';
    let status='已归队';
    if(a.order==='charge')status='出击';
    else if(a.narrow && a.passage && this.fieldColumn)status='过门 '+a.passage.cleared+'/'+a.total;
    else if(a.moving)status=a.gathering?'跟阵 '+a.following+'/'+a.total:'随阵行军';
    else if(a.gathering)status='集结 '+a.mustered+'/'+a.total;
    const roster=isEnglish()?'Troops '+a.total+' · Fallen '+this.legion.dead+' · '+translate(status):'我军 '+a.total+'　阵亡 '+this.legion.dead+'　'+status;
    this.orders.paint(roster,report?translate(hint)+(isEnglish()?'\n':'　')+report:hint,a.shape,a.order,!this.closed&&!this.choosing&&this.mode==='none');
  }
  protected override checkEnd(){
    if(!this.player.alive){this.finish(false);return;}
    if(!this.warbandEnemies?.defeated||this.choosing||this.offers.length)return;
    const a=this.legion.warbandStatus();
    if(a && (a.total===0 || this.recallIssued && a.order!=='charge' && a.gathering===0)){
      this.rallySince??=this.combatNow;
      if(this.combatNow-this.rallySince>=500)this.finish(true);
    }else this.rallySince=null;
  }
  protected override finish(win:boolean){
    if(this.closed)return;
    this.closed=true;this.over=true;this.setMode('story');this.log('result',win?'victory':'defeat');this.paint();
    const outcome=win?'演武告捷':'演武结束';
    this.orders.offer(isEnglish()?translate(outcome)+' · '+this.legion.count+' survived · '+this.legion.dead+' fell':outcome+' · 存活 '+this.legion.count+'　阵亡 '+this.legion.dead,'result',
      [{key:'retry',label:'再次演武'},{key:'exit',label:'返回首页'}],k=>k==='retry'?location.reload():location.replace(warbandLocation()));
  }
  override update(time:number,delta:number){
    super.update(time,delta);
    if(this.closed||this.mode!=='none')return;
    if(this.combatNow>=this.nextFootfall){
      const marching=this.allies.some(u=>u.active && u.isWalking && !u.garrison &&
        Math.hypot(u.x-this.player.x,u.y-this.player.y)<230);
      if(marching)this.sfx.play('warband_footfall');
      this.nextFootfall=this.combatNow+(marching?470:120);
    }
    const dx=this.player.x-this.base.x,dy=Math.abs(this.player.y-this.base.y);
    if(!this.gatePassed&&dx>=(this.fieldColumn?720:80)&&dx<=(this.fieldColumn?750:195)&&dy<46){
      this.gatePassed=true;this.log('gate','到达旗门');
      if(!this.fieldColumn)this.onHeroLevelUp(this.player.gainXp(this.player.xpNext-this.player.xp));
    }
    if(!this.warbandEnemies){
      if(this.fieldColumn && dx>=1100)this.startWarbandEnemies({x:this.player.x-340,y:this.player.y},20);
      if(!this.fieldColumn && (dx>=185||this.elapsed>=18))this.startWarbandEnemies(this.base);
    }
    this.openReward();
    if(this.combatNow>=this.nextPaint){this.nextPaint=this.combatNow+150;this.paint();}
  }
}
