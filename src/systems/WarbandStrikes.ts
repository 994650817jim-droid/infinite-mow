import type { Enemy } from '../entities/Enemy';
import type { Ally } from '../entities/Ally';
import type { Player } from '../entities/Player';
import { arrowEntry } from '../rules/borrowedArrow.ts';
import { shieldEntry, type ShieldFace } from '../rules/formationShield.ts';

type Point = { x:number; y:number };
type Victim = Player | Ally;
type Clear = (a:Point,b:Point)=>boolean;
type Action = { enemy:Enemy; spawn:number; target:Victim; life:number; aim:Point; nx:number; ny:number; due:number };
const chest = (p:Point & {radius:number}) => ({x:p.x,y:p.y-p.radius*.7});

// Bow grip in the release cell of enemy_archer_attack_sheet: v2 has 160px
// cells, v1 has 96px cells. Transform the painted grip using the current origin and scale.
export function bowReleasePoint(e:Enemy):Point {
  const s=e.sprite, v2=s.frame.width>96;
  const left=e.direction==='left'||(v2 && e.direction==='up');
  const u=v2 ? (left ? .235 : .725) : e.direction==='up' ? .37 : left ? .17 : .85;
  const v=v2 ? .51 : .46;
  return {x:e.x+(u-s.originX)*s.displayWidth,y:e.y+(v-s.originY)*s.displayHeight};
}

export function sweepDrillArrow(a:Point,b:Point,hero:Point & {radius:number},units:readonly Ally[],clear:Clear,
  shieldOf?:(u:Ally)=>ShieldFace|null) {
  const dx=b.x-a.x,dy=b.y-a.y;
  const entry=(p:Point & {radius:number})=>arrowEntry(a.x,a.y,dx,dy,p.x,chest(p).y,p.radius+3);
  let t=entry(hero), soldier:Ally|undefined, shield:Ally|undefined;
  for(const u of units) if(u.active){
    const face=shieldOf?.(u);
    const faceAt=face?shieldEntry(a,dx,dy,face):Infinity;
    const front=Number.isFinite(faceAt);
    const at=front?faceAt:entry(u);
    if(at<=1 && at<t){t=at;soldier=u;shield=front?u:undefined;}
  }
  const fraction=Math.min(t,1), contact={x:a.x+dx*fraction,y:a.y+dy*fraction};
  const blocked=!clear(a,contact);
  return {blocked,fraction,soldier:blocked?undefined:soldier,shield:blocked?undefined:shield,hero:!blocked && !soldier && Number.isFinite(t)};
}

/** All deadlines are on the scene combat clock. A release is consumed once, even if it misses. */
export class WarbandStrikes {
  private pending=new Map<Enemy,Action>();
  begin(e:Enemy,target:Victim,now:number):boolean {
    if(this.pending.has(e)||e.attackUntil>now)return false;
    const dx=target.x-e.x,dy=target.y-e.y,d=Math.hypot(dx,dy)||1;
    e.startAttack(now,Math.abs(dx)>Math.abs(dy)?(dx<0?'left':'right'):(dy<0?'up':'down'));
    if(e.attackUntil<=now)return false;
    this.pending.set(e,{enemy:e,spawn:e.spawnId,target,life:'lifeId' in target?target.lifeId:0,
      aim:chest(target),nx:dx/d,ny:dy/d,due:now+180});
    return true;
  }
  tick(now:number,host:{clear:Clear;turned:(e:Enemy)=>boolean;hit:(e:Enemy,t:Victim)=>void;shoot:(e:Enemy,t:Victim,aim:Point)=>void}):void {
    for(const [e,a] of this.pending){
      const t=a.target;
      if(!e.active||e.spawnId!==a.spawn||e.hp<=0||e.stunUntil>now||e.routUntil>now||host.turned(e)||
        Math.abs(e.attackUntil-a.due-180)>.01||t.hp<=0||('lifeId' in t && (!t.active||t.lifeId!==a.life))){
        this.pending.delete(e);continue;
      }
      if(now<a.due)continue;
      this.pending.delete(e);
      if(e.kind==='archer'){host.shoot(e,t,a.aim);continue;}
      const reach=e.radius+6;
      // Sweep the locked weapon line against the chosen body on the contact frame.
      if(Number.isFinite(arrowEntry(e.x,e.y,a.nx*reach,a.ny*reach,t.x,t.y,t.radius+2)) && host.clear(e,t))host.hit(e,t);
    }
  }
}
