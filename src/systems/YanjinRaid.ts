import Phaser from 'phaser';
import { pointerInJoystickArea } from '../config';
import type { Enemy } from '../entities/Enemy';
import { ordersOf } from './BattleOrders';
import type { EnemyCamps } from './EnemyCamps';
import type { GrainDepots } from './GrainDepots';
import { worldText } from '../world/WorldUI';
import { FieldPaint } from '../ui/FieldPaint';

type Point = {x: number; y: number};
type Footprint = {left: number; right: number; top: number; bottom: number};
interface Rider { enemy: Enemy; life: number; down: boolean; loadingSince?: number; lastLoadingStep?: number }
interface Host {
  scene: Phaser.Scene; player: Point; camps: EnemyCamps; depots: GrainDepots;
  footprint?(enemy: Enemy): Footprint | undefined;
  spawn(x: number, y: number): Enemy | null;
  move(enemy: Enemy, nx: number, ny: number, dt: number): void;
  banner(title: string, detail: string): void;
}

const ORDER = 'yanjin-wagon';
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const alive = (r: Rider) => !r.down && r.enemy.active && r.enemy.hp > 0 && r.enemy.spawnId === r.life;
const bearing = (a: Point, b: Point) =>
  ['东','东南','南','西南','西','西北','北','东北'][(Math.round(Math.atan2(b.y-a.y,b.x-a.x)/(Math.PI/4))+8)%8];

/** A single sortie drawn from the existing mid-battle ambush. Never persisted. */
export class YanjinRaid {
  state: 'waiting'|'riding'|'intercepted'|'looted'|'denied'|'bypassed' = 'waiting';
  readonly riders: Rider[] = [];
  wagon?: Point & {id: number};
  resultText = '';
  private source?: EnemyCamps['camps'][number];
  private depot?: GrainDepots['depots'][number];
  private wagonBox?: Footprint;
  private dispatched = false;
  private slots = 0;
  private departAt = 0;
  private retryAt = 0;
  private focus?: Rider;
  private gfx?: FieldPaint;
  private flags?: FieldPaint;
  private label?: Phaser.GameObjects.Text;
  private lastLabel = '';
  private dead = false;

  constructor(private readonly h: Host) {}

  begin(slots: number, now: number): number {
    if (this.dead || this.dispatched) return 0;
    this.dispatched = true;
    this.slots = Math.min(3, slots);
    this.source = this.h.camps.camps.find(c => c.point.kind === 'cavalry');
    const camp = this.source;
    if (!camp || camp.destroyed || camp.enemy.spawnId !== camp.life || !camp.enemy.active || camp.enemy.hp <= 0) {
      this.finish('bypassed', '河北骑营已破 · 无骑出营');
      return 0;
    }
    const wagons = this.h.depots.depots.filter(d => d.point.frame === 24 && d.state === 'intact' && d.enemy.active && d.enemy.spawnId === d.life);
    // Prefer a wagon on the far side of the junction. Shorter fallback routes still get a muster warning.
    const score = (p: Point) => dist(p,this.h.player) + Math.max(0,530-dist(camp.point,p))*2;
    this.depot = wagons.sort((a,b) => score(a.point)-score(b.point))[0];
    if (!this.depot) { this.finish('bypassed','辎重已尽 · 无粮可劫'); return 0; }
    this.wagon = {x:this.depot.point.x, y:this.depot.point.y, id:this.depot.life};
    this.wagonBox = this.h.footprint?.(this.depot.enemy);
    this.spawnSquad(now);
    return this.slots;
  }

  private spawnSquad(now: number) {
    const camp = this.source!;
    for (let i=0; i<this.slots; i++) {
      const e = this.h.spawn(camp.point.x+(i-1)*36, camp.point.y+92+(i%2)*20);
      if (!e) break;
      this.riders.push({enemy:e, life:e.spawnId, down:false});
    }
    if (!this.riders.length) { this.retryAt = now+500; return; }
    this.state = 'riding'; this.departAt = now+3200;
    this.gfx = new FieldPaint(this.h.scene,8);
    this.flags = new FieldPaint(this.h.scene,46);
    this.label = worldText(this.h.scene,0,0,'',13,'#fff2b8').setOrigin(.5,1).setStroke('#25190f',3).setDepth(38);
    ordersOf(this.h.scene)?.set(ORDER,{kind:'side',label:'守住辎重',detail:'沿途可截骑断援，或乘隙拆营',at:()=>this.wagon!,order:-2});
    this.h.banner('河北轻骑出营', '截骑可断一批援兵 · 也可乘隙拆营');
  }

  private finish(state: 'intercepted'|'looted'|'denied'|'bypassed',message: string) {
    this.state=state; this.resultText=message; this.focus=undefined;
    this.gfx?.destroy(); this.gfx=undefined; this.flags?.destroy();this.flags=undefined;this.label?.destroy(); this.label=undefined;
    ordersOf(this.h.scene)?.remove(ORDER);
    this.h.banner('延津军报',message);
    this.h.scene.events.emit('campaign-decision','延津争粮 · '+message);
  }

  update(now: number, bossOn: boolean) {
    if (!this.dispatched || this.dead || (this.state!=='riding' && this.state!=='waiting')) return;
    if (bossOn) { this.finish('bypassed','河北双雄已至 · 骑队归阵'); return; }
    const depot = this.depot;
    if (!depot || depot.state!=='intact' || !depot.enemy.active || depot.enemy.spawnId!==depot.life || depot.enemy.hp<=0) {
      this.finish('denied',depot?.state==='burned'?'辎重已焚 · 骑兵扑空':'目标已失 · 骑兵归阵'); return;
    }
    if (this.state==='waiting') {
      if (!this.h.camps.hasSource('cavalry')) this.finish('bypassed','河北骑营已破 · 无骑出营');
      else if (now>=this.retryAt) this.spawnSquad(now);
      return;
    }
    const live=this.riders.filter(alive);
    if (!live.length) {
      if (this.riders.every(r=>r.down)) {
        const skipped=this.h.camps.skipNextSquad(this.source!.life);
        this.finish('intercepted',skipped?'劫骑尽退 · 骑营下批援军取消':'劫骑尽退 · 骑营已断援');
      } else this.finish('bypassed','劫骑离场 · 未夺辎重');
      return;
    }
    this.draw(live,now);
  }

  step(enemy: Enemy,dt: number,now: number): boolean {
    if (this.state!=='riding') return false;
    const rider=this.riders.find(r=>r.enemy===enemy && r.life===enemy.spawnId && !r.down);
    if (!rider) return false;
    const wagon=this.wagon!;
    const box=this.wagonBox;
    const tx=box?Math.max(box.left,Math.min(enemy.x,box.right)):wagon.x;
    const ty=box?Math.max(box.top,Math.min(enemy.y,box.bottom)):wagon.y+22;
    const dx=tx-enemy.x,dy=ty-enemy.y,d=Math.hypot(dx,dy);
    // A horse loads from the accessible edge of the physical cart on any approach.
    if (now<this.departAt || d<=(box?enemy.radius+8:35)) {
      enemy.moveVx=enemy.moveVy=0;
      if (now>=this.departAt) {
        // Movement, rout, stun or charm can take over this unit's step.
        // Loading requires uninterrupted combat ticks at the wagon.
        if (rider.lastLoadingStep===undefined || now-rider.lastLoadingStep>dt*1000+.5) rider.loadingSince=now;
        rider.loadingSince ??= now;
        rider.lastLoadingStep=now;
        if (now-rider.loadingSince>=2200 && this.h.depots.loot(wagon.id,now)) {
          this.finish('looted',this.h.camps.hasSource('cavalry')?'一车被劫 · 骑营照常增援':'一车被劫 · 骑营已破，援军中断');
        }
      }
    } else {
      rider.loadingSince=undefined; rider.lastLoadingStep=undefined;
      this.h.move(enemy,dx/d,dy/d,dt);
    }
    return true;
  }

  noteKill(e: Enemy) {
    if (this.state==='riding') {
      const r=this.riders.find(r=>r.enemy===e && r.life===e.spawnId);
      if (r) r.down=true;
    }
  }

  cancelFocus() { this.focus=undefined; }
  target(range: number, bodyRadius: boolean) {
    if (this.state!=='riding' || !this.focus) return null;
    if (!alive(this.focus)) this.focus=this.riders.find(alive);
    const e=this.focus?.enemy;
    return e && dist(e,this.h.player)<=range+(bodyRadius?e.radius:0) ? e : null;
  }
  padTargets() {
    return this.state!=='riding'?[]:this.riders.filter(alive).map(r=>({dist:dist(r.enemy,this.h.player),current:r===this.focus,select:()=>{this.focus=r;}})).filter(t=>t.dist<=600);
  }
  pointer(p: Phaser.Input.Pointer) {
    if (this.state!=='riding') return false;
    const s=this.h.scene;
    if (s.input.hitTestPointer(p).some(o=>(o as Phaser.GameObjects.Image).scrollFactorX===0) || pointerInJoystickArea(p)) return false;
    const at=s.cameras.main.getWorldPoint(p.x,p.y);
    this.focus=this.riders.find(r=>alive(r) && r.enemy.sprite.getBounds().contains(at.x,at.y));
    return !!this.focus;
  }

  get hint(): string {
    if (this.state!=='riding') return '';
    const w=this.wagon!, p=this.h.player;
    return '辎重在'+bearing(p,w)+' · 距车'+Math.round(dist(p,w)/10)*10+'步';
  }
  private draw(live: Rider[],now: number) {
    const gfx=this.gfx!, w=this.wagon!;
    gfx.clear();this.flags!.clear();
    let lead=live[0]; for (const r of live) if(dist(r.enemy,w)<dist(lead.enemy,w)) lead=r;
    for (const r of live) {
      const e=r.enemy, y=e.y-46;
      const selected=r===this.focus;
      this.flags!.stamp('standard',e.x+9,y,selected?17:11,selected?25:16,0,selected?1:.83,selected?0xffffff:0xccae8a);
    }
    const e=lead.enemy,dx=w.x-e.x,dy=w.y-e.y,d=Math.hypot(dx,dy)||1,nx=dx/d,ny=dy/d;
    for (let t=28+(now/35)%44;t<d-16;t+=44) {
      const x=e.x+nx*t,y=e.y+ny*t;
      gfx.stamp('hoof',x,y,15,12,Math.atan2(dy,dx),.82);
    }
    const text=live.some(r=>r.loadingSince!==undefined && r.lastLoadingStep===now)?'劫骑装车中':'夺粮目标';
    if(text!==this.lastLabel){ this.label!.setText(text); this.lastLabel=text; }
    this.label!.setPosition(w.x,w.y-74);
  }
  clear() {
    if(this.dead) return;
    this.dead=true; this.gfx?.destroy(); this.flags?.destroy(); this.label?.destroy(); this.riders.length=0;
    ordersOf(this.h.scene)?.remove(ORDER);
  }
}
