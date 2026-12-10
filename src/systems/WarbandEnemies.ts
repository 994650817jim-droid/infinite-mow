import type { Ally } from '../entities/Ally';
import type { Enemy } from '../entities/Enemy';
import type { EnemyKind } from '../types';
import { ENEMY_DEFS } from '../data/enemies.ts';
import { WarbandRanks, type WarbandRole, type WarbandShape } from './WarbandRanks.ts';

type Point = { x: number; y: number; radius?: number };
type BandId = 'shield' | 'archer';
type BandPhase = 'advance' | 'contact' | 'broken';
type Member = { e: Enemy; life: number; id: number; role: WarbandRole; radius?:number; templateRole?:'support' };
interface Band {
  id: BandId;
  name: string;
  captain: Member;
  soldiers: Member[];
  ranks: WarbandRanks;
  shape: WarbandShape;
  narrow: boolean;
  focus: Ally | null;
  focusLife: number;
  phase: BandPhase;
  shieldOffset:number;
  facedObjective?: boolean;
  externalCaptain: boolean;
}
interface Host {
  staggerBowEntry?: boolean;
  nearWall?(x: number, y: number, wasNarrow: boolean): boolean;
  route?(e: Enemy, waypoint: Point): Point;
  mark?(id: BandId, title: string, at?: Enemy): void;
}
interface DrillHost extends Host {
  spawn(kind: EnemyKind, x: number, y: number, id: BandId, commander: boolean): Enemy | null;
}
export interface WarbandOrder { target: Ally | null; waypoint: Point }
const alive = (m: Member) => m.e.active && m.e.spawnId === m.life && m.e.hp > 0;
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const roleOf = (kind: EnemyKind): WarbandRole => kind === 'archer' ? 'ranged' : kind === 'shield' ? 'shield' : 'melee';
const formalSoldierLimit = { shield: 10, archer: 8 };

/** Formation commands supply goals to the normal crowd solver. Attacks, impacts and deaths
 * still belong to the scene, and all membership is tied to a specific life in its enemy pool. */
export class WarbandEnemies {
  private readonly bands: Band[] = [];
  private readonly owners = new WeakMap<Enemy, { member: Member; band: Band }>();
  private readonly orders = new Map<Enemy, WarbandOrder & { commanded:boolean }>();
  private readonly host: Host;
  private readonly company: boolean;
  private readonly formal: boolean;

  constructor(host: Host);
  constructor(host: DrillHost, origin: Point, drillSize?: 5|20);
  constructor(host: Host | DrillHost, origin?: Point, drillSize:5|20=5) {
    this.host = host;
    this.formal = !origin;
    this.company=this.formal || drillSize===20;
    if (!origin || !('spawn' in host)) return;
    if(this.company){
      this.spawnBand(host,'shield','盾卫营',{x:origin.x+760,y:origin.y-16},
        ['shield','shield','shield','shield','shield','shield','infantry','infantry','infantry','infantry']);
      this.spawnBand(host,'archer','弓营',{x:origin.x+945,y:origin.y+34},Array<EnemyKind>(8).fill('archer'));
      return;
    }
    this.spawnBand(host,'shield', '盾卫营', { x: origin.x + 470, y: origin.y - 28 },
      ['shield', 'shield', 'shield', 'infantry', 'infantry', 'infantry']);
    this.spawnBand(host,'archer', '弓营', { x: origin.x + 660, y: origin.y + 38 },
      ['archer', 'archer', 'archer', 'archer', 'archer']);
  }

  private createBand(id: BandId, name: string, e: Enemy, externalCaptain=false): Band {
    const captain: Member = { e, life: e.spawnId, id: -1, role: roleOf(e.kind) };
    const profile=id==='shield' && this.company ? (this.formal?'template':3) : undefined;
    const ranks = new WarbandRanks(Math.PI,profile,e.radius);
    const shape = id === 'shield' ? 'shield' : 'loose';
    ranks.setShape(shape);
    const band: Band = { id, name, captain, externalCaptain, soldiers: [], ranks, shape, narrow: false, focus: null, focusLife: 0, phase:'advance',shieldOffset:0 };
    this.bands.push(band);
    this.orders.delete(e);
    if (!externalCaptain) this.owners.set(e, { member: captain, band });
    return band;
  }

  private spawnBand(host: DrillHost, id: BandId, name: string, at: Point, kinds: EnemyKind[]): void {
    const e = host.spawn(id === 'archer' ? 'archer' : 'elite', at.x, at.y, id, true);
    if (!e) return;
    const band = this.createBand(id, name, e), ranks = band.ranks;
    const roster = kinds.map((kind, i) => ({ id: i, role: roleOf(kind) }));
    ranks.sync(roster);
    ranks.step(e.x, e.y, 0, false);
    const innerShield=Math.min(...roster.filter(s=>s.role==='shield').map(s=>e.x-ranks.position(s.id)!.x));
    band.shieldOffset=ranks.compactShield ? Math.max(0,e.radius+ENEMY_DEFS.shield.radius+3-innerShield) : 0;
    for (const slot of roster) {
      const p = this.post(band,slot.id,slot.role);
      const unit = host.spawn(kinds[slot.id], p.x, p.y, id, false);
      if (!unit) continue;
      const member = { ...slot, e: unit, life: unit.spawnId };
      band.soldiers.push(member);
      this.owners.set(unit, { member, band });
    }
  }

  formalOpening(id: BandId): 'commander' | 'soldier' | null {
    if (!this.formal) return null;
    const band = this.bands.find(b => b.id === id);
    if (!band) return 'commander';
    const count = band.soldiers.filter(alive).length;
    if (!alive(band.captain)) return count === 0 ? 'commander' : null;
    if (band.externalCaptain) return null;
    return count < formalSoldierLimit[id] ? 'soldier' : null;
  }

  /** Enrol a life already spawned by its chapter or boss encounter. The normal solver
   * walks it from that spawn point into its post on subsequent frames. */
  addFormalMember(id: BandId, e: Enemy, commander: boolean): boolean {
    if (!e.active || e.hp <= 0 || e.kind==='boss' || this.owns(e) || this.formalOpening(id) !== (commander ? 'commander' : 'soldier')) return false;
    const index = this.bands.findIndex(b => b.id === id);
    if (commander) {
      if (index >= 0) this.bands.splice(index, 1);
      const band = this.createBand(id, id === 'shield' ? '盾卫营' : '弓营', e);
      this.markBand(band, true);
      return true;
    }
    this.enrolSoldier(this.bands[index], e);
    return true;
  }

  /** The encounter controller owns the boss. Only his actual guards receive movement orders. */
  attachFormalEscort(boss: Enemy, guard: Enemy): boolean {
    if (!this.formal || boss.kind !== 'boss' || !boss.active || boss.hp <= 0 || boss.isSupplySlot ||
        !guard.active || guard.hp <= 0 || guard.kind === 'boss' || guard.isSupplySlot || guard.controlImmune ||
        guard.def.behavior === 'wall' || guard.def.behavior === 'supply' || this.owns(guard)) return false;

    let band = this.bands.find(b => b.id === 'shield');
    if (!band || (!alive(band.captain) && !band.soldiers.some(alive))) {
      if (band) this.bands.splice(this.bands.indexOf(band), 1);
      band = this.createBand('shield', '主将亲兵', boss, true);
    }
    if (!band.externalCaptain || band.captain.e !== boss || !alive(band.captain) ||
        band.soldiers.filter(alive).length >= formalSoldierLimit.shield) return false;
    this.enrolSoldier(band, guard);
    this.markBand(band, true, band.soldiers[0].e);
    return true;
  }

  private enrolSoldier(band: Band, e: Enemy): void {
    const lead = band.captain.e;
    const member:Member = { id: e.spawnId, life: e.spawnId, e, role: roleOf(e.kind),radius:e.radius,
      templateRole:e.kind==='cavalry'?'support':undefined };
    band.soldiers = band.soldiers.filter(alive);
    band.soldiers.push(member);
    band.ranks.sync(band.soldiers);
    band.ranks.step(lead.x, lead.y, 0, band.narrow);
    this.owners.set(e, { member, band });
    this.orders.delete(e);
  }

  ownership(e: Enemy): { id: BandId; commander: boolean } | undefined {
    const owner = this.owners.get(e);
    if (owner && owner.member.life === e.spawnId) return { id: owner.band.id, commander: owner.band.captain === owner.member };
  }

  owns(e: Enemy): boolean { return !!this.ownership(e); }
  get defeated(): boolean {
    return this.bands.length === 2 && this.bands.every(b => !alive(b.captain) && !b.soldiers.some(alive));
  }
  summaries() {
    return this.bands.map(b => ({
      id: b.id, name: b.name, shape: alive(b.captain) ? b.shape : 'loose' as WarbandShape,
      leaderAlive: alive(b.captain), alive: Number(alive(b.captain)) + b.soldiers.filter(alive).length,
      phase: alive(b.captain) ? b.phase : 'broken' as BandPhase,
    }));
  }
  order(e: Enemy): WarbandOrder | undefined {
    const owner = this.owners.get(e);
    if(!owner || !alive(owner.member))return;
    const order=this.orders.get(e);
    return order?.commanded && !alive(owner.band.captain) ? undefined : order;
  }
  shieldHeading(e:Enemy):number|null {
    const owner=this.owners.get(e);
    if(!owner || e.kind!=='shield' || owner.member===owner.band.captain ||
       !alive(owner.member) || !alive(owner.band.captain) || owner.band.narrow)return null;
    const {member,band}=owner;
    const slot=this.post(band,member.id,member.role);
    // A guard can carry his shield between files. Only widely detached troops
    // lose organised facing; the collider itself is always on the actor.
    if(distance(slot,e)>3*38)return null;
    return band.ranks.shieldHeading(member.id);
  }

  private commanded(e: Enemy, id: BandId): boolean {
    const o = this.owners.get(e);
    return !!o && o.band.id === id && o.member !== o.band.captain && alive(o.member) && alive(o.band.captain)
      && distance(e, o.band.captain.e) <= 175;
  }
  incoming(e: Enemy): number { return !this.formal && e.kind === 'shield' && this.commanded(e, 'shield') ? .78 : 1; }
  shotInterval(e: Enemy): number { return !this.formal && this.commanded(e, 'archer') ? 1.85 : 2.4; }

  canShoot(e:Enemy,range:number):boolean {
    const o=this.owners.get(e);
    if(!this.company || !o || o.member.life!==e.spawnId || o.band.externalCaptain)return true;
    if (!alive(o.band.captain)) {
      // The captain can die after this frame's orders, before the archer's attack check.
      if (this.formal && o.band.id === 'archer') return o.band.phase === 'broken';
      return this.formal || range <= 400;
    }
    if(o.band.phase!=='contact'||(!this.formal && range>395))return false;
    return e===o.band.captain.e || distance(e,this.post(o.band,o.member.id))<=90 || range<125;
  }

  private nearest(at: Point, hero: Point, allies: readonly Ally[], preferred: Ally | null): Ally | null {
    let best: Ally | null = null, cost = distance(at, hero);
    for (const a of allies) {
      if (!a.active) continue;
      const d = distance(at, a) * (a === preferred ? .85 : 1);
      if (d < cost) { best = a; cost = d; }
    }
    return best;
  }

  private command(e: Enemy, target: Ally | null, point: Point): void {
    const owner=this.owners.get(e)!;
    this.orders.set(e, { target, waypoint: this.host.route?.(e, point) ?? point, commanded:alive(owner.band.captain) });
  }

  private post(b:Band,id:number,role?:WarbandRole):Point {
    const lead=b.captain.e, slot=b.ranks.position(id)??lead;
    if(!this.formal && b.ranks.compactShield && alive(b.captain)){
      const h=b.ranks.heading;
      // This captain has an elite-sized body. Move the whole shield block forward
      // just enough to clear him, preserving the spacing within and between ranks.
      if(role==='shield')return {x:slot.x+Math.cos(h)*b.shieldOffset,y:slot.y+Math.sin(h)*b.shieldOffset};
      const d=distance(slot,lead), room=lead.radius+ENEMY_DEFS.infantry.radius+3;
      if(d>0 && d<room)return {x:lead.x+(slot.x-lead.x)*room/d,y:lead.y+(slot.y-lead.y)*room/d};
    }
    if(!this.company || b.id!=='archer' || !alive(b.captain))return slot;
    // The support company has two firing ranks. Keep the files within bowshot of their captain.
    const sx=-Math.sin(b.ranks.heading),sy=Math.cos(b.ranks.heading);
    const lateral=(slot.x-lead.x)*sx+(slot.y-lead.y)*sy;
    const depth=(slot.x-lead.x)*sy-(slot.y-lead.y)*sx;
    return {x:slot.x-sx*lateral*.48-sy*depth*.25,y:slot.y-sy*lateral*.48+sx*depth*.25};
  }

  private rearTarget(b:Band,hero:Point,allies:readonly Ally[]):Ally|null {
    const lead=b.captain.e;
    const old=b.focus?.lifeId===b.focusLife?b.focus:null;
    const nearest=this.nearest(lead,hero,allies,old);
    const frontDistance=distance(lead,nearest??hero);
    if(nearest && frontDistance<90)return nearest;
    // The rear of a twenty-person column can still be coming out of the pass
    // when its shields make contact. Keep that rear as the support objective.
    const limit=frontDistance+480;
    let rear:Ally|null=null,score=limit;
    for(const a of allies){
      if(!a.active || !a.def.ranged || distance(a,hero)>620)continue;
      const d=distance(lead,a)*(a===old ? .88:1);
      if(d<score){rear=a;score=d;}
    }
    if(rear)return rear;
    return distance(lead,hero)<=frontDistance+205 ? null : nearest;
  }

  /** Keep the second rank out of the occupied front file. A vacancy is determined
   * from the surviving soldiers' shared rank positions, including after turns. */
  private shieldContact(b:Band,members:Member[],hero:Point,allies:readonly Ally[]):void {
    const lead=b.captain.e,fx=Math.cos(b.ranks.heading),fy=Math.sin(b.ranks.heading);
    const ranks=members.map(m=>{
      const slot=this.post(b,m.id,m.role),dx=slot.x-lead.x,dy=slot.y-lead.y;
      return {m,slot,depth:dx*fx+dy*fy,file:-dx*fy+dy*fx};
    });
    const shields=ranks.filter(r=>r.m.role==='shield');
    const frontDepth=Math.max(0,...shields.map(r=>r.depth));
    const target=b.focus??hero;
    const fd=(target.x-lead.x)*fx+(target.y-lead.y)*fy;
    const side=-(target.x-lead.x)*fy+(target.y-lead.y)*fx;
    const screen=shields.find(r=>Math.abs(r.file-side)<lead.radius+r.m.e.radius && fd>=r.depth-4);
    // Once the shield touches a target's body, the officer no longer pushes his
    // own two ranks through that target. Flankers still reach him normally.
    if(screen){
      const targetRadius=b.focus?.radius??hero.radius??14;
      const advance=Math.max(0,fd-frontDepth-screen.m.e.radius-targetRadius-1);
      this.command(lead,b.focus,{x:lead.x+fx*advance,y:lead.y+fy*advance});
    }else this.command(lead,b.focus,target);
    for(const r of ranks){
      const {m,slot}=r,e=m.e;
      const victim=this.nearest(slot,hero,allies,e.targetAlly?.lifeId===e.targetLife?e.targetAlly:null);
      const foe=victim??hero, dx=foe.x-slot.x,dy=foe.y-slot.y;
      const across=-dx*fy+dy*fx,forward=dx*fx+dy*fy;
      const blocked=shields.some(other=>other.depth>r.depth+e.radius && Math.abs(other.file-r.file)<e.radius+4);
      const radius=e.radius+(victim?.radius??hero.radius??14)+1;
      if((blocked && forward>0) || Math.abs(across)>radius+2 || forward<0){
        this.command(e,victim,slot);continue;
      }
      // Contact the edge of the opposing body. Up to two pixels of lateral
      // correction keeps the 38px files outside the 33.92px avoidance distance.
      const shift=Math.max(-2,Math.min(2,across));
      const stop=Math.sqrt(Math.max(0,radius*radius-(across-shift)**2));
      const available=Math.max(0,frontDepth-r.depth)+(m.role==='shield'?10:18);
      const advance=Math.min(available,Math.max(0,forward-stop));
      this.command(e,victim,{x:slot.x+fx*advance-fy*shift,y:slot.y+fy*advance+fx*shift});
    }
  }

  /** The front officer leads an advance with six shield files, then joins their melee.
   * Bowmen follow their own officer, who holds a firing distance from the opposing rear rank. */
  private advanceCompany(b:Band,survivors:Member[],hero:Point,allies:readonly Ally[]):void {
    const lead=b.captain.e, front=b.id==='shield';
    const selected=front ? this.nearest(lead,hero,allies,b.focus?.lifeId===b.focusLife?b.focus:null)
      :this.rearTarget(b,hero,allies);
    b.focus=selected;b.focusLife=selected?.lifeId??0;
    const objective=selected??hero, range=distance(lead,objective);
    const inTouch=front ? range<68 || survivors.some(m=>{
      if(m.role!=='shield')return false;
      const foe=this.nearest(m.e,hero,allies,null)??hero;
      return distance(m.e,foe)<=55;
    }) : range<=345;
    const held=b.phase==='contact' && range<=(front?210:435);
    if (this.host.staggerBowEntry && !front && b.phase === 'advance' && inTouch) {
      // A long approach can leave every bow ready. The officer opens and each
      // following file draws in turn, retaining any longer native cooldown.
      survivors.forEach(({ e }, i) => { e.shootCd = Math.max(e.shootCd, (i + 1) * .14); });
    }
    b.phase=inTouch||held?'contact':'advance';
    if(front && b.phase==='contact' && b.ranks.compactShield && (!this.formal || survivors.some(m => m.role === 'shield'))){
      this.shieldContact(b,survivors,hero,allies);
      return;
    }
    if(front)this.command(lead,selected,objective);
    else {
      const stop=255;
      const goal=range>=stop-30 && range<=stop+35 ? lead :
        {x:objective.x+(lead.x-objective.x)/Math.max(1,range)*stop,y:objective.y+(lead.y-objective.y)/Math.max(1,range)*stop};
      this.command(lead,selected,goal);
    }
    for(const m of survivors){
      const e=m.e,slot=this.post(b,m.id,m.role);
      if(!front || b.phase==='advance'){
        // The native solver slows inside 14px of its waypoint. Lead a moving
        // rank by this arrival time so the inner shields don't lag into the officer.
        const v=b.ranks.compactShield?b.ranks.velocity(m.id):undefined;
        const lookahead=14/e.def.speed;
        this.command(e,selected,v?{x:slot.x+v.x*lookahead,y:slot.y+v.y*lookahead}:slot);
        continue;
      }
      // Each file engages opponents opposite its own position. The lateral limit keeps
      // the outer files on the line when the centre finds a target first.
      const target=this.nearest(slot,hero,allies,e.targetAlly?.lifeId===e.targetLife?e.targetAlly:null);
      const hostile=target??hero, dx=hostile.x-slot.x,dy=hostile.y-slot.y;
      const lateral=Math.abs(-dx*Math.sin(b.ranks.heading)+dy*Math.cos(b.ranks.heading));
      const reach=m.role==='shield'?105:160;
      const engage=lateral<65 && distance(e,hostile)<reach && distance(slot,hostile)<reach;
      this.command(e,target,engage?hostile:slot);
    }
  }

  private pursuit(e: Enemy, target: Point): Point {
    if (e.kind !== 'archer') return target;
    const d = distance(e, target) || 1;
    if (d >= 180 && d <= 265) return e;
    return { x: target.x + (e.x - target.x) / d * 220, y: target.y + (e.y - target.y) / d * 220 };
  }

  private followBoss(band: Band, guards: Member[], hero: Point, allies: readonly Ally[]): void {
    band.phase = 'advance';
    for (const guard of guards) {
      const e = guard.e, post = this.post(band, guard.id, guard.role);
      const target = this.nearest(e, hero, allies, e.targetAlly?.lifeId === e.targetLife ? e.targetAlly : null);
      const foe = target ?? hero, range = distance(e, foe);
      const ranged = guard.role === 'ranged';
      const close = range <= (ranged ? 460 : 130);
      if (close) band.phase = 'contact';
      // A guard can intercept a nearby fighter without following him away from
      // the boss. Archers cover the engagement from their own rear rank.
      const intercept = !ranged && close && distance(foe, post) <= 130;
      this.command(e, target, intercept ? foe : post);
    }
  }

  private markBand(band:Band, led:boolean, survivor?:Enemy):void {
    const at = led && !band.externalCaptain ? band.captain.e : survivor;
    const title = led ? band.name + (band.externalCaptain ? '' : '主将') : band.name + ' · 散兵';
    this.host.mark?.(band.id,title,at);
  }

  refreshMarkers():void {
    for(const band of this.bands)this.markBand(band,alive(band.captain),band.soldiers.find(alive)?.e);
  }

  update(dt: number, hero: Point, allies: readonly Ally[]): void {
    this.orders.clear();
    for (const b of this.bands) {
      const lead = b.captain.e, led = alive(b.captain), survivors = b.soldiers.filter(alive);
      this.markBand(b,led,survivors[0]?.e);
      if (!led && !survivors.length) continue;
      const anchor: Point = led ? lead : {
        x: survivors.reduce((sum, m) => sum + m.e.x, 0) / survivors.length,
        y: survivors.reduce((sum, m) => sum + m.e.y, 0) / survivors.length,
      };
      b.narrow = this.host.nearWall?.(anchor.x, anchor.y, b.narrow) ?? false;
      if (!led && b.shape !== 'loose') { b.shape = 'loose'; b.ranks.setShape(b.shape); }
      b.ranks.sync(survivors);
      const target=b.focus?.active && b.focus.lifeId===b.focusLife?b.focus:hero;
      const h=b.ranks.heading;
      const holdingLine=led && b.ranks.compactShield && b.phase==='contact' &&
        (target.x-anchor.x)*Math.cos(h)+(target.y-anchor.y)*Math.sin(h)>0;
      let heading=holdingLine?h:undefined;
      if (this.formal && led) {
        // Campaign waves can arrive on any side. The support rank keeps facing
        // the fight even when its captain walks backwards to restore bow range.
        const objective = this.nearest(anchor, hero, allies, b.focus) ?? hero;
        const facing = Math.atan2(objective.y-anchor.y, objective.x-anchor.x);
        const turn = Math.atan2(Math.sin(facing-h), Math.cos(facing-h));
        heading = b.facedObjective ? h + turn*(1-Math.exp(-3.6*dt)) : facing;
        b.facedObjective = true;
      }
      b.ranks.step(anchor.x, anchor.y, dt, b.narrow, heading);
      if (b.externalCaptain && led) { this.followBoss(b, survivors, hero, allies); continue; }
      if(this.company && led){this.advanceCompany(b,survivors,hero,allies);continue;}
      if (!led && b.phase !== 'broken') {
        if (this.formal && b.id === 'archer') {
          let reaim = 0.5;
          for (const member of survivors) {
            if (member.role !== 'ranged') continue;
            member.e.shootCd = Math.max(member.e.shootCd, reaim);
            reaim += 0.25;
          }
        }
        b.phase = 'broken';
      }
      b.focus = this.nearest(anchor, hero, allies, b.focus?.lifeId === b.focusLife ? b.focus : null);
      b.focusLife = b.focus?.lifeId ?? 0;
      if(led)b.phase=distance(anchor,b.focus??hero)<(b.id==='archer'?395:140)?'contact':'advance';
      if (led) this.command(lead, b.focus, this.pursuit(lead, b.focus ?? hero));
      for (const m of survivors) {
        const e = m.e;
        const target = led ? b.focus : this.nearest(e, hero, allies, null);
        const hostile = target ?? hero;
        const slot = b.ranks.position(m.id) ?? anchor;
        if (!led) {
          const d = distance(anchor, hostile) || 1;
          const sideX = -(hostile.y - anchor.y) / d, sideY = (hostile.x - anchor.x) / d;
          const spread = (slot.x - anchor.x) * sideX + (slot.y - anchor.y) * sideY;
          const approach = distance(e, hostile) > (e.kind === 'archer' ? 290 : 110)
            ? { x: hostile.x + sideX * spread, y: hostile.y + sideY * spread } : hostile;
          this.command(e, target, this.pursuit(e, approach));
          continue;
        }
        const engage = e.kind === 'archer'
          ? distance(e, hostile) < 130 && distance(e, slot) < 65
          : distance(e, hostile) < 100 && distance(hostile, slot) < 135;
        this.command(e, target, engage ? this.pursuit(e, hostile) : slot);
      }
    }
  }
}
