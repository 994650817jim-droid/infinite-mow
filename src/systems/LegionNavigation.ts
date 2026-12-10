import {SpatialGrid} from './SpatialGrid.ts';
export interface LegionObstacle {left:number;right:number;top:number;bottom:number;}
/** Projected onto the travel axis: forward is east, west, south or north. */
export interface WarbandGate {dx:number;dy:number;start:number;end:number;middle:number;width:number}
interface Box extends LegionObstacle{x:number;y:number;}
/** Local corner routing only: no position corrections, no artificial movement speed. */
export class LegionNavigation {
 private grid=new SpatialGrid<Box>(128);private maxHalf=0;
 private near:Box[]=[];private routes=new Map<number,{x:number;y:number;tx:number;ty:number;box:string;until:number}>();
 private boxKeys=new Set<string>();
 revision=0;
 private readonly gates:Box[]=[];
 private key(b:LegionObstacle){return `${b.left},${b.right},${b.top},${b.bottom}`;}
 setBoxes(boxes:readonly LegionObstacle[]){
   const keys=new Set(boxes.map(b=>this.key(b)));
   if(keys.size===this.boxKeys.size && [...keys].every(k=>this.boxKeys.has(k)))return;
   this.revision++;this.grid.clear();this.boxKeys=keys;this.maxHalf=0;
   for(const b of boxes){this.grid.insert({...b,x:(b.left+b.right)/2,y:(b.top+b.bottom)/2});this.maxHalf=Math.max(this.maxHalf,(b.right-b.left)/2,(b.bottom-b.top)/2);}
 }
 /** Capture nearby terrain once while fitting a whole rank. A conservative
  * radius-expanded line keeps even a displaced foot on the commander's bank. */
 rankGround(x:number,y:number,range:number):((px:number,py:number,r:number)=>boolean)|undefined {
   const boxes=this.grid.query(x,y,range+this.maxHalf,this.near)
     .filter(b=>b.right>=x-range && b.left<=x+range && b.bottom>=y-range && b.top<=y+range);
   if(!boxes.length)return;
   return (px,py,r)=>{
     const dx=px-x,dy=py-y;
     for(const b of boxes){
       const left=b.left-r,right=b.right+r,top=b.top-r,bottom=b.bottom+r;
       if(px>left && px<right && py>top && py<bottom)return false;
       if(Math.max(x,px)<=left || Math.min(x,px)>=right || Math.max(y,py)<=top || Math.min(y,py)>=bottom)continue;
       if(x>=left && x<=right && y>=top && y<=bottom){
         // An officer can brush a corner with a smaller body than a guard.
         if(this.clearCircleSegment(x,y,px,py,r))continue;
         return false;
       }
       let entry=0,exit=1;
       if(dx!==0){const a=(left-x)/dx,c=(right-x)/dx;entry=Math.max(entry,Math.min(a,c));exit=Math.min(exit,Math.max(a,c));}
       if(dy!==0){const a=(top-y)/dy,c=(bottom-y)/dy;entry=Math.max(entry,Math.min(a,c));exit=Math.min(exit,Math.max(a,c));}
       if(entry<exit)return false;
     }
     return true;
   };
 }
 nearWall(x:number,y:number,wasNarrow=false){const range=wasNarrow?140:100;for(const b of this.grid.query(x,y,range+this.maxHalf,this.near)){const dx=Math.max(b.left-x,0,x-b.right),dy=Math.max(b.top-y,0,y-b.bottom);if(Math.hypot(dx,dy)<range)return true;}return false;}
 /** A single wall never triggers column formation. Identify two overlapping, opposing faces. */
 passageAhead(x:number,y:number,heading:number,approach:number):WarbandGate|undefined {
   const cos=Math.cos(heading),sin=Math.sin(heading),horizontal=Math.abs(cos)>=Math.abs(sin);
   const sign=Math.sign(horizontal?cos:sin)||1, dx=horizontal?sign:0, dy=horizontal?0:sign;
   const along=x*dx+y*dy, side=-x*dy+y*dx;
   const walls=this.grid.query(x,y,approach+this.maxHalf+150,this.gates);
   let best:WarbandGate|undefined;
   for(const low of walls)for(const high of walls){
     const width=horizontal?high.top-low.bottom:high.left-low.right;
     if(width<66 || width>120)continue;
     const lo=horizontal?Math.max(low.left,high.left):Math.max(low.top,high.top);
     const hi=horizontal?Math.min(low.right,high.right):Math.min(low.bottom,high.bottom);
     if(hi-lo<46)continue;
     const start=sign>0?lo:-hi,end=sign>0?hi:-lo;
     const middle=horizontal?(low.bottom+width/2)*dx:-(low.right+width/2)*dy;
     if(along<start-approach || along>end || best && best.start<=start)continue;
     // Test the actual travel ray at the mouth. A commander skirting either
     // wall must not bring a whole formation into column just by proximity.
     const forward=cos*dx+sin*dy, lateral=-cos*dy+sin*dx;
     const atMouth=side+Math.max(0,start-along)*lateral/forward;
     if(Math.abs(atMouth-middle)>width/2-10)continue;
     best={dx,dy,start,end,middle,width};
   }
   return best;
 }
 /** Occupancy at a world point, independent of the commander's moving flow field. */
 openAt(x:number,y:number,r:number):boolean {
   return !this.grid.query(x,y,r+this.maxHalf,this.near).some(b=>
     x>b.left-r && x<b.right+r && y>b.top-r && y<b.bottom+r);
 }
 clearSegment(ax:number,ay:number,bx:number,by:number,r:number,except?:LegionObstacle):boolean {
   const range=Math.hypot(bx-ax,by-ay)/2+this.maxHalf+r;
   return !this.grid.query((ax+bx)/2,(ay+by)/2,range,this.near).some(box=>
     !(except && box.left===except.left && box.right===except.right && box.top===except.top && box.bottom===except.bottom) &&
     this.crosses(ax,ay,bx,by,box,r));
 }
 /** Sweep the same round footprint that SishuiObstacles.resolve uses, including its four rounded corners. */
 clearCircleSegment(ax:number,ay:number,bx:number,by:number,r:number):boolean {
   const vx=bx-ax,vy=by-ay,len2=vx*vx+vy*vy,pad=Math.max(0,r-.02);
   const nearby=this.grid.query((ax+bx)/2,(ay+by)/2,Math.sqrt(len2)/2+this.maxHalf+r,this.near);
   for(const b of nearby){
     const nx=ax-Math.max(b.left,Math.min(b.right,ax)),ny=ay-Math.max(b.top,Math.min(b.bottom,ay));
     // Soft body separation can leave a tiny penetration. Only allow a step strictly back out.
     if(nx*nx+ny*ny<pad*pad && nx*vx+ny*vy>0)continue;
     if(this.crosses(ax,ay,bx,by,{...b,left:b.left-pad,right:b.right+pad},0) ||
        this.crosses(ax,ay,bx,by,{...b,top:b.top-pad,bottom:b.bottom+pad},0))return false;
     for(const x of [b.left,b.right])for(const y of [b.top,b.bottom]){
       const t=len2?Math.max(0,Math.min(1,((x-ax)*vx+(y-ay)*vy)/len2)):0;
       const dx=ax+t*vx-x,dy=ay+t*vy-y;
       if(dx*dx+dy*dy<pad*pad)return false;
     }
   }
   return true;
 }
 private crosses(ax:number,ay:number,bx:number,by:number,b:Box,pad:number){let lo=0,hi=1;for(const [p,d,min,max]of [[ax,bx-ax,b.left-pad,b.right+pad],[ay,by-ay,b.top-pad,b.bottom+pad]]){if(Math.abs(d)<.001){if(p<=min||p>=max)return false;}else{const a=(min-p)/d,c=(max-p)/d;lo=Math.max(lo,Math.min(a,c));hi=Math.min(hi,Math.max(a,c));if(lo>=hi)return false;}}return lo<hi&&hi>0&&lo<1;}
 steer(id:number,x:number,y:number,tx:number,ty:number,r:number,now:number){
 if(this.clearCircleSegment(x,y,tx,ty,r)){this.routes.delete(id);return {x:tx,y:ty};}
 const prior=this.routes.get(id);
 if(prior&&now<prior.until&&this.boxKeys.has(prior.box)&&Math.hypot(prior.tx-tx,prior.ty-ty)<96&&
   Math.hypot(prior.x-x,prior.y-y)>3 && this.clearCircleSegment(x,y,prior.x,prior.y,r))return prior;
 this.routes.delete(id);
 const length=Math.hypot(tx-x,ty-y);let nearest:Box|undefined,d=Infinity;
 for(const b of this.grid.query((x+tx)/2,(y+ty)/2,length/2+this.maxHalf+r,this.near))if(this.crosses(x,y,tx,ty,b,r+3)){const dist=Math.hypot(b.x-x,b.y-y);if(dist<d){d=dist;nearest=b;}}
 if(!nearest)return{x:tx,y:ty};const b=nearest,pad=r+8;let best={x:tx,y:ty},score=Infinity;
 for(const cx of[b.left-pad,b.right+pad])for(const cy of[b.top-pad,b.bottom+pad]){
   const leg=Math.hypot(cx-x,cy-y);
   if(leg<=3 || !this.clearCircleSegment(x,y,cx,cy,r))continue;
   const clear=this.clearCircleSegment(cx,cy,tx,ty,r);
   const cost=leg+Math.hypot(cx-tx,cy-ty)+(clear?0:(b.right-b.left+b.bottom-b.top)*2);
   if(cost<score){score=cost;best={x:cx,y:cy};}
 }
 if(Number.isFinite(score)){const route={...best,tx,ty,box:this.key(b),until:now+1200};this.routes.set(id,route);return route;}return{x:tx,y:ty};
 }
 forget(id:number){this.routes.delete(id);}
 clear(){this.grid.clear();this.boxKeys.clear();this.routes.clear();this.revision++;}
}
