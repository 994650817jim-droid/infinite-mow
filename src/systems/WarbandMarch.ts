import type {WarbandGate} from './LegionNavigation';
type Point={x:number;y:number};
type Body=Point & {radius:number};
const angleDelta=(a:number,b:number)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const reversed=(g:WarbandGate):WarbandGate=>({dx:-g.dx,dy:-g.dy,start:-g.end,end:-g.start,middle:-g.middle,width:g.width});

/** An allied formation has its own moving reference; weapon aim never enters this calculation. */
export class WarbandMarch {
  readonly center:Point;
  readonly velocity:Point={x:0,y:0};
  moving=false;
  gate?:WarbandGate;
  private expanded=false;
  get narrow():boolean { return !!this.gate && !this.expanded; }
  private reverseSeconds=0;
  private readonly exits=new Map<Body,WarbandGate>();
  // A flow-field cell touching the old mouth can still contain a walking soldier.
  // Its wall geometry remains useful for a sweep after the formation stops using it.
  releasedGate?:WarbandGate;
  reformAfterPassage=false;
  private previous:Point;
  private quiet=0;
  private turnTime=0;
  private turnDirection=0;
  private nextGateCheck=0;
  heading:number;
  constructor(at:Point,heading:number){
    this.heading=heading;this.center={x:at.x,y:at.y};this.previous={...this.center};
  }
  step(hero:Point,dt:number,findGate:(direction:number)=>WarbandGate|undefined,roster:readonly Body[],rearDepth=0,turnRate=2.6):void {
    if(dt<=0)return;
    const mx=hero.x-this.previous.x,my=hero.y-this.previous.y,speed=Math.hypot(mx,my)/dt;
    this.previous.x=hero.x;this.previous.y=hero.y;
    this.quiet=speed>12?0:this.quiet+dt;
    this.moving=speed>12 || this.moving && this.quiet<.16;
    if(speed>12){
      const direction=Math.atan2(my,mx);
      if(Math.abs(angleDelta(direction,this.turnDirection))>.32){this.turnDirection=direction;this.turnTime=0;}
      this.turnTime+=dt;
      if(this.turnTime>=.15 || Math.abs(angleDelta(direction,this.heading))<.20) {
        const turn=angleDelta(direction,this.heading);
        this.heading+=Math.sign(turn)*Math.min(Math.abs(turn),turnRate*dt);
      }
    } else if(!this.moving)this.turnTime=0;
    this.nextGateCheck-=dt;
    for(const [u,exit] of this.exits){
      if(u.x*exit.dx+u.y*exit.dy>exit.end+u.radius+14 || !roster.includes(u))this.exits.delete(u);
    }
    if(speed>12 && this.nextGateCheck<=0){
      this.nextGateCheck=.10;
      const g=this.gate,along=g?hero.x*g.dx+hero.y*g.dy:0;
      const outside=g && Math.abs(-hero.x*g.dy+hero.y*g.dx-g.middle)>g.width/2;
      if(!g || along<g.start || outside){
        const next=findGate(Math.atan2(my,mx));
        if(g && (!next || next.dx!==g.dx || next.dy!==g.dy || next.start!==g.start || next.middle!==g.middle)){
          const exit=along<g.start?reversed(g):g;
          for(const u of roster){
            const station=u.x*g.dx+u.y*g.dy,side=-u.x*g.dy+u.y*g.dx;
            if(station>=g.start-u.radius && station<=g.end+u.radius && Math.abs(side-g.middle)<=g.width/2+u.radius)this.exits.set(u,exit);
          }
          this.releasedGate=g;
          this.reformAfterPassage=true;
          this.gate=undefined;
        }
        if(!this.gate && next){
          this.gate=next;this.expanded=false;this.reverseSeconds=0;this.reformAfterPassage=false;
        }
      }
    }
    let tx=hero.x,ty=hero.y;
    if(this.gate){
      let g=this.gate;
      this.reverseSeconds=(mx*g.dx+my*g.dy)/dt < -24?this.reverseSeconds+dt:0;
      if(this.reverseSeconds>.18){
        this.gate=g=reversed(g);
        this.reverseSeconds=0;this.expanded=false;
      }
      const along=hero.x*g.dx+hero.y*g.dy;
      if(along>g.end+45){
        if(!this.expanded && roster.every(u=>u.x*g.dx+u.y*g.dy>g.end+u.radius+5)){
          this.expanded=true;this.reformAfterPassage=true;
        }
        // The hero can stop just past the exit. Place the re-forming line on that bank so
        // the last archer has an actual destination outside the gate under either order.
        const advance=Math.max(0,g.end+rearDepth+38-along);
        tx+=g.dx*advance;ty+=g.dy*advance;
        if(this.expanded && along>g.end+rearDepth+90)this.gate=undefined;
      }
    }
    const k=1-Math.exp(-6.3*dt);
    const oldX=this.center.x,oldY=this.center.y;
    const dx=(tx-oldX)*k,dy=(ty-oldY)*k;
    const cap=Math.max(240,speed*1.15)*dt;
    const fraction=Math.min(1,cap/(Math.hypot(dx,dy)||1));
    this.center.x+=dx*fraction;this.center.y+=dy*fraction;
    this.velocity.x=(this.center.x-oldX)/dt;this.velocity.y=(this.center.y-oldY)/dt;
  }
  guideGate(u:Body):WarbandGate|undefined { return this.exits.get(u) ?? this.gate; }
  /** Guide each body through its own file, including the tail after the hero clears the exit. */
  lane(u:Body,target:Point):Point {
    const exit=this.exits.get(u);
    if(exit){
      const station=exit.end+u.radius+34;
      const side=exit.middle+Math.max(-18,Math.min(18,-u.x*exit.dy+u.y*exit.dx-exit.middle));
      return {x:station*exit.dx-side*exit.dy,y:station*exit.dy+side*exit.dx};
    }
    const g=this.gate;
    if(!g || this.expanded)return target;
    const along=u.x*g.dx+u.y*g.dy, side=-u.x*g.dy+u.y*g.dx;
    const goal=target.x*g.dx+target.y*g.dy;
    const lane=Math.max(-18,Math.min(18,-target.x*g.dy+target.y*g.dx-g.middle));
    const sideGoal=g.middle+lane;
    // A shoulder tangent to the rounded corner cannot turn diagonally into the lane.
    // Keep its longitudinal coordinate fixed until it has real lateral clearance.
    const atLip=Math.abs(along-g.start)<=u.radius+8 || Math.abs(along-g.end)<=u.radius+8;
    if(atLip && Math.abs(side-g.middle)>g.width/2-u.radius-5){
      return {x:along*g.dx-g.middle*g.dy,y:along*g.dy+g.middle*g.dx};
    }
    const before=g.start-u.radius-16,after=g.end+u.radius+16;
    let station=goal;
    if(along<before && goal>before && Math.abs(side-sideGoal)>16)station=before-12;
    else if(along<after && goal>after)station=after+8;
    return {x:station*g.dx-sideGoal*g.dy,y:station*g.dy+sideGoal*g.dx};
  }
}
