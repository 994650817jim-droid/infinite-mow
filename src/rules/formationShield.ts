type Point = {x:number; y:number};
export interface ShieldFace extends Point { nx:number; ny:number; halfWidth:number }
export interface HeldShieldFace extends ShieldFace { width:number; height:number; recoil:number; raised:number }
const angleTo=(from:number,to:number)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));

/** The arm turns independently of the marching direction. Both factions draw and hit this pose. */
export class ShieldPose {
  heading:number|null=null;
  private started=0;
  private updated=0;
  private contact=-Infinity;

  set(target:number|null, now:number, bodyFacing:number):void {
    if(target===null){
      this.heading=null;
      this.contact=-Infinity;
    }else if(this.heading===null){
      this.heading=bodyFacing;
      this.started=now;
    }else{
      const turn=angleTo(this.heading,target);
      const step=Math.max(0,Math.min(80,now-this.updated))*.0065;
      this.heading+=Math.sign(turn)*Math.min(step,Math.abs(turn));
    }
    this.updated=now;
  }

  ready(target:number,now:number):boolean {
    return this.heading!==null && now-this.started>=150 && Math.abs(angleTo(this.heading,target))<=.27;
  }
  hit(now:number):void { this.contact=now; }
  face(body:Point, heavy:boolean, now:number, walk=0):HeldShieldFace|null {
    if(this.heading===null)return null;
    const nx=Math.cos(this.heading),ny=Math.sin(this.heading);
    const raised=Math.min(1,Math.max(0,(now-this.started)/150));
    const impact=Math.min(1,Math.max(0,(now-this.contact)/180));
    const recoil=impact<.22?impact/.22:(1-impact)/.78;
    const reach=8+raised*(heavy?9:7)-recoil*4;
    const halfWidth=(heavy?16:12)*(.69+.31*raised);
    // In the oblique view a shield seen edge-on is tall and narrow; its vertical span
    // is the blocking edge for a horizontal arrow. Facing the camera exposes its breadth.
    const width=halfWidth*2*(1-.35*Math.abs(nx)),height=halfWidth*2+(heavy?6:0);
    const tangentLength=1/Math.hypot(ny/(width/2),nx/(height/2));
    return {x:body.x+nx*reach+ny*5, y:body.y-16-3*raised+ny*reach*.70+walk*(1-recoil),
      nx,ny,halfWidth:tangentLength,width,height,recoil,raised};
  }
}

/** Parametric entry may lie beyond this tick. This prevents the owner's oversized
 * body circle from stealing an impact one frame before its painted shield. */
export function shieldEntry(a:Point,dx:number,dy:number,face:ShieldFace):number {
  const approach=-(dx*face.nx+dy*face.ny);
  if(approach<=0 || approach<Math.hypot(dx,dy)*.25)return Infinity;
  const ox=a.x-face.x,oy=a.y-face.y;
  const t=(ox*face.nx+oy*face.ny)/approach;
  if(t<0)return Infinity;
  const side=-(ox+dx*t)*face.ny+(oy+dy*t)*face.nx;
  return Math.abs(side)<=face.halfWidth?t:Infinity;
}
