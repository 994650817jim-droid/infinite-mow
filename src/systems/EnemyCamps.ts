import Phaser from 'phaser';
import type{Enemy}from'../entities/Enemy';
import type{EnemyKind}from'../types';
import type{Ally}from'../entities/Ally';
import {ENEMY_CAMP as C}from'../data/enemyCamp';
import {actorDepth,IS_DESKTOP,pointerInJoystickArea}from'../config';
import {worldText}from'../world/WorldUI';
import {SPAWN_TENT,tentIntervalMs}from'../data/spawnTents';
import {registerTents,tentBurn,tentMuster,type TentCtx}from'./SpawnTents';
import type {CourierOrder} from './BattleFortunes';
import {FIELD_PAINT} from '../ui/FieldPaint';
export interface CampPoint{x:number;y:number;kind:EnemyKind;name:string;hp?:number;}
interface Camp{point:CampPoint;enemy:Enemy;life:number;next:number;warnUntil:number;destroyed:boolean;destroyedAt?:number;members:Array<{enemy:Enemy;life:number}>;label:Phaser.GameObjects.Text;effect:Phaser.GameObjects.Image;spawned:number;batches:number;labelMarked?:boolean;labelText?:string;cancelBatch?:number;}
interface Host{scene:Phaser.Scene;player:{x:number;y:number};create:(x:number,y:number,hp:number)=>Enemy|null;spawn:(kind:EnemyKind,x:number,y:number)=>Enemy|null;reward:(grain:number)=>void;support?:()=>readonly Ally[];/** 攻城：拆营时按这个批数折算「没出的兵」从守军里扣掉（onCut）。不再限制出兵批数——帐篷没毁就一直出（用户 11-19）。 */maxBatches?:number;/** 敌营被拆：还没出的兵数（maxBatches 时才有）。 */onCut?:(unsent:number)=>void;/** 刷兵帐篷统一规则的上下文（data/spawnTents；GameScene.tentCtx）。没给按第 2 章、首领未出。 */tent?:TentCtx;}
/** 敌营：不拆就一直出兵（间隔 / 每队人数 / 同时存活上限按 data/spawnTents 的章节规则，受损更急、首领出场后减半），拆掉停兵、起火、给粮和干粮。 */
export class EnemyCamps{
 /** Optional actual pool availability for the Yan-jin intercepted dispatch. */
 canDeploy?: () => boolean;
 private skipReady = new Set<number>();
 /** When enabled, name the actual reinforcement source on its world label. */
 tacticalLabels = false;
 onBatchCancelled?: (name: string, batch: number) => void;
 interceptedBatches = 0;
 private standing(c: Camp): boolean {
   return !c.destroyed && c.enemy.active && c.enemy.hp > 0 && c.enemy.spawnId === c.life;
 }
 hasSource(kind: EnemyKind): boolean {
   return this.camps.some(c => c.point.kind === kind && this.standing(c));
 }
 /** Cancel the next deployable squad from this exact standing camp. */
 skipNextSquad(life: number): boolean {
   const c = this.camps.find(c => c.life === life && this.standing(c));
   if (!c || this.skipReady.has(life)) return false;
   this.skipReady.add(life);
   return true;
 }
 courierOrder(kind?: EnemyKind, accept?: (point: {x:number;y:number}) => boolean): CourierOrder | null {
   const c = this.camps.filter(c => (!kind || c.point.kind === kind) && this.standing(c) && (!accept || accept(c.point)))
     .sort((a,b) => Math.hypot(a.point.x-this.h.player.x,a.point.y-this.h.player.y) - Math.hypot(b.point.x-this.h.player.x,b.point.y-this.h.player.y))[0];
   if (!c || c.cancelBatch !== undefined || !Number.isFinite(c.next)) return null;
   // The squad currently being readied may leave during the chase. The courier
   // carries the following squad's order, identified now and never retargeted.
   const batch = c.batches + 2;
   const label = c.point.name + (accept ? '下一批援军' : '第' + batch + '批援兵');
   return {
     label, camp: c.point,
     intercept: () => {
       if (!this.standing(c)) return '该营支援已切断';
       if (!accept && c.batches >= batch) return '该批援兵已过集结时点';
       // Regular courier plans cancel the next deployable squad. A slow chase
       // cannot allow its named batch to depart beforehand.
       if (accept) {
         if (!this.skipNextSquad(c.life)) return '该营该批军令已截';
         return '已截令 · ' + c.point.name + '下一批可出兵援军取消';
       }
       c.cancelBatch = batch;
       return '已截下' + label + '的军令';
     },
     missed: () => this.standing(c) ? '传令兵脱身，该营照常集结' : '传令兵脱身，该营支援已切断',
   };
 }
 readonly camps:Camp[]=[];private focus:Camp|null=null;private assistIds=new Set<number>();private assistAt=0;
 private marker:Phaser.GameObjects.Image;private selectedBar:Phaser.GameObjects.Graphics;
 private gfx:Phaser.GameObjects.Graphics;private unregister:()=>void;
 readonly stats={squads:0,spawned:0,paused:0,crowded:0};
 private ch(){return this.h.tent?.chapter()??2;}
 constructor(private h:Host,points:readonly CampPoint[],now:number){
  this.gfx=h.scene.add.graphics().setDepth(35);this.selectedBar=h.scene.add.graphics().setDepth(37);
  this.marker=h.scene.add.image(0,0,FIELD_PAINT,'star').setDisplaySize(32,19).setDepth(37).setVisible(false);
  for(const point of points){const enemy=h.create(point.x,point.y,point.hp??C.hp);if(!enemy)continue;const idx=this.camps.length;h.tent?.armor?.(enemy,'camp',{bar:false,keepHp:point.hp!==undefined,onAlarm:()=>{const c=this.camps[idx];if(c&&!c.destroyed)c.next=0;}}); // 营寨攻坚（耐久按章节、半血起火伏兵、守将；附近营寨被烧时本营马上出兵）
  const label=worldText(h.scene,point.x,point.y-155,'敌营',13,'#e4ba85').setOrigin(.5).setDepth(36);
  const effect=h.scene.add.image(point.x,point.y,FIELD_PAINT,'chips').setDepth(35).setVisible(false);
  this.camps.push({point,enemy,life:enemy.spawnId,next:now+C.firstDelay,warnUntil:0,destroyed:false,members:[],label,effect,spawned:0,batches:0});}
  // 舆图小帐 + 屏外边缘提示（systems/SpawnTents）
  this.unregister=registerTents(h.scene,()=>this.camps.filter(c=>!c.destroyed&&c.enemy.active&&c.enemy.spawnId===c.life).map(c=>({x:c.point.x,y:c.point.y,ratio:c.enemy.hp/Math.max(1,c.enemy.maxHp),hit:false,awake:Math.hypot(this.h.player.x-c.point.x,this.h.player.y-c.point.y)<=C.activationRadius})));
 }
 /** Validated by spawn life, never persisted or inherited across maps. */
 get selected():Enemy|null{const c=this.focus;if(!c)return null;if(c.destroyed||!c.enemy.active||c.enemy.spawnId!==c.life||Math.hypot(c.point.x-this.h.player.x,c.point.y-this.h.player.y)>600){this.cancel();return null;}return c.enemy;}
 cancel():void{this.focus=null;this.assistIds.clear();this.marker.setVisible(false);this.selectedBar.clear();}
 /** 手柄：600 内可锁定的敌营（距离、是否当前锁定、锁定它）。 */
 padTargets():Array<{dist:number;current:boolean;select:()=>void}>{return this.camps.filter(c=>!c.destroyed&&c.enemy.active&&c.enemy.spawnId===c.life).map(c=>({dist:Math.hypot(c.point.x-this.h.player.x,c.point.y-this.h.player.y),current:this.focus===c,select:()=>{this.focus=c;this.assistAt=0;this.updateMarker();}})).filter(t=>t.dist<=600);}
 target(range:number,bodyRadius=true):Enemy|null{const e=this.selected;return e&&Math.hypot(e.x-this.h.player.x,e.y-this.h.player.y)<=range+(bodyRadius?e.radius:0)?e:null;}
 pointer(pointer:Phaser.Input.Pointer):boolean{
  // Interactive HUD controls and the fixed joystick remain independent of world targeting.
  const hud=this.h.scene.input.hitTestPointer(pointer).some(o=>{const a=o as Phaser.GameObjects.Image;return a.scrollFactorX===0;});if(hud)return false;
  if(pointerInJoystickArea(pointer))return false;
  const p=this.h.scene.cameras.main.getWorldPoint(pointer.x,pointer.y);
  const c=this.camps.find(c=>!c.destroyed&&c.enemy.active&&c.enemy.spawnId===c.life&&c.enemy.sprite.getBounds().contains(p.x,p.y));
  if(!c){this.cancel();return false;}
  this.focus=c;this.assistAt=0;this.updateMarker();return true;
 }
 private eligible(u:Ally,e:Enemy){return u.active&&u.kind!=='medic'&&u.hp/u.maxHp>=.3&&u.ai.mode==='advance'&&u.ai.danger<=2&&Math.hypot(u.x-this.h.player.x,u.y-this.h.player.y)<=260&&Math.hypot(e.x-u.x,e.y-u.y)<=u.def.range;}
 assist(u:Ally):Enemy|null{const e=this.selected;return e&&this.assistIds.has(u.id)&&this.eligible(u,e)?e:null;}
 private updateMarker(){
  this.selectedBar.clear();const e=this.selected;
  this.marker.setVisible(!!e);if(!e)return;
  this.marker.setPosition(e.x,e.y+8);
  this.selectedBar.fillStyle(0x211a14,.9).fillRect(e.x-44,e.y-151,88,6)
    .fillStyle(0xe4b56c).fillRect(e.x-44,e.y-151,88*Math.max(0,e.hp/e.maxHp),6);
 }
 onDestroyed(enemy:Enemy,now:number):boolean{const c=this.camps.find(c=>c.enemy===enemy&&c.life===enemy.spawnId&&!c.destroyed);if(!c)return false;c.destroyed=true;c.destroyedAt=now;c.effect.setVisible(false);if(this.focus===c)this.cancel();if(this.h.maxBatches!==undefined)this.h.onCut?.(Math.max(0,this.h.maxBatches-c.batches)*C.waveSize);c.warnUntil=0;c.next=Infinity;tentBurn(this.h.scene,enemy.x,enemy.y,this.h.tent?.sfx);const food=Math.random()<SPAWN_TENT.foodChance;if(this.h.tent?.reward)this.h.tent.reward(enemy.x,enemy.y,SPAWN_TENT.grain,food);else this.h.reward(SPAWN_TENT.grain);c.label.setPosition(enemy.x,enemy.y-62).setFontSize(16).setPadding(5,3).setBackgroundColor('#241c15dc').setText('敌营已毁'+(food?' · 干粮':'')).setColor('#f4d89b');enemy.sprite.setDepth(actorDepth(enemy.y));this.gfx.clear();return true;}
 update(now:number):void{
  this.gfx.clear();this.updateMarker();const focus=this.selected;
  if(focus&&now>=this.assistAt){this.assistAt=now+250;this.assistIds.clear();for(const u of [...(this.h.support?.()??[])].filter(u=>this.eligible(u,focus)).sort((a,b)=>Math.hypot(a.x-focus.x,a.y-focus.y)-Math.hypot(b.x-focus.x,b.y-focus.y)).slice(0,6))this.assistIds.add(u.id);}
  for(const c of this.camps){const {point:p,enemy:e}=c,d=Math.hypot(this.h.player.x-p.x,this.h.player.y-p.y);c.label.setVisible(d<650);
   c.effect.setVisible(false);
   if(c.destroyed){
    const age=now-(c.destroyedAt??-9999);c.label.setVisible(d<650&&age>=0&&age<2600);
    if(age>=0&&age<480){const t=age/480;c.effect.setFrame('chips').setRotation(0).setPosition(p.x,p.y-7-t*(1-t)*18)
      .setDisplaySize(30+50*t,18+12*t).setAlpha((1-t)*.8).setVisible(true);}
    continue;
   }
   if(!e.active||e.spawnId!==c.life){c.destroyed=true;c.destroyedAt=now;c.label.setText('敌营已毁');continue;}
   c.members=c.members.filter(m=>m.enemy.active&&m.enemy.spawnId===m.life);
   if(d>C.activationRadius){c.warnUntil=0;c.next=Math.max(c.next,now+C.firstDelay);continue;}
   const warn=c.warnUntil>0,marked=this.focus===c;
   const ch=this.ch(),cap=SPAWN_TENT.live(ch),full=c.members.length>=cap,status=warn?'集结中':full?'满员待命':Number.isFinite(c.next)?'增援'+Math.max(0,Math.ceil((c.next-now)/1000))+'秒':'待命';
   const cam=this.h.scene.cameras.main;let labelY=p.y-(marked?188:160);
   if((labelY-cam.scrollY)*cam.zoom<(IS_DESKTOP?115:205))labelY=p.y+24;
   c.label.setPosition(p.x,labelY);
   // Style setters redraw Phaser text even if unchanged; only refresh on state changes.
   if(c.labelMarked!==marked){c.labelMarked=marked;c.label.setFontSize(marked?16:14).setPadding(marked?4:0,2).setBackgroundColor(marked?'#241c15dc':'#00000000').setColor(marked?'#ffe1a0':'#e4ba85');}
   const text=this.tacticalLabels ? (p.kind==='archer'?'弓 · ':'盾 · ')+p.name+'\n'+(marked?'拆营断援 · '+Math.round(d)+'步':status) : (marked?'优先拆营 '+Math.ceil(Math.max(0,e.hp))+'/'+e.maxHp:'敌营')+'\n'+status;
   if(c.labelText!==text){c.labelText=text;c.label.setText(text);}
   if(warn)c.effect.setFrame('arrowTrack').setPosition(p.x,p.y+30).setRotation(Math.PI/2).setDisplaySize(24,42).setAlpha(.8).setVisible(true);
   if(e.hp<e.maxHp){this.gfx.fillStyle(0x211a14,.8).fillRect(p.x-35,p.y-139,70,4).fillStyle(0xbf754d).fillRect(p.x-35,p.y-139,70*Math.max(0,e.hp/e.maxHp),4);}
   if(c.warnUntil&&now>=c.warnUntil){c.warnUntil=0;if((this.h.tent?.crowd()??0)>=SPAWN_TENT.crowdCap){c.next=now+1000;this.stats.crowded++;continue;} // 同屏敌兵太多：先不出，1 秒后再看
    c.next=now+tentIntervalMs(ch,e.hp/Math.max(1,e.maxHp),this.h.tent?.bossOn()??false)*(this.h.tent?.campMul?.(e)??1);
    c.batches++;
    const cancelled = c.cancelBatch === c.batches;
    if (cancelled) c.cancelBatch = undefined;
    const n = SPAWN_TENT.squad(ch);
    const skip = !cancelled && this.skipReady.has(c.life);
    if (!cancelled && !skip) this.stats.squads++;
    for (let i = 0; i < n && c.members.length < cap; i++) {
      const x = p.x + (i - (n - 1) / 2) * 42, y = p.y + C.spawnRadius;
      if (Math.hypot(this.h.player.x - x, this.h.player.y - y) < 65) continue;
      if (cancelled || skip) {
        if (skip && this.canDeploy && !this.canDeploy()) break;
        if (skip) this.skipReady.delete(c.life);
        this.interceptedBatches++;
        this.onBatchCancelled?.(p.name, c.batches);
        this.h.scene.events.emit('campaign-decision',p.name+'第'+c.batches+'批援军实际未出营');
        break;
      }
      const unit = this.h.spawn(p.kind, x, y);
      if (!unit) break;
      c.members.push({enemy: unit, life: unit.spawnId}); c.spawned++; this.stats.spawned++;
    }
    continue;
   }
   if(full)this.stats.paused++;
   if(!c.warnUntil&&now>=c.next&&!full){c.warnUntil=now+C.warning;tentMuster(this.h.scene,p.x,p.y+C.spawnRadius*.6,C.warning);} // 帐篷口扬尘：要出兵了
  }
 }
 clear(){this.unregister();this.cancel();this.marker.destroy();this.selectedBar.destroy();this.gfx.destroy();for(const c of this.camps){c.label.destroy();c.effect.destroy();}this.camps.length=0;}
}
