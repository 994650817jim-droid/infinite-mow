type Point = {x:number; y:number};

/** One optional opening in the south fence of the Hebei archer camp. World coordinates. */
export class BaimaFlank {
  readonly x = 172;
  readonly y = -110;
  // Leave the packed-earth road at x=0 open, including room for a mounted unit.
  readonly walls = [-1,0,1,2].map(i => ({
    left:this.x+i*104-52, right:this.x+i*104+52,
    top:this.y-9, bottom:this.y+9,
  }));
  readonly gate = this.walls[1];
  readonly guards = [
    {kind:'archer', x:-112, y:-229, after:0},
    {kind:'archer', x:-28, y:-240, after:2},
    {kind:'cavalry', x:172, y:-315, after:9},
  ] as const;
  posted = 0;
  open = false;
  working = false;
  remaining = 2400;

  near(p:Point) { return Math.hypot(p.x-this.x,p.y-this.y)<=85; }
  begin(p:Point) {
    if(this.open || !this.near(p)) return false;
    this.working=true;
    return true;
  }
  cancel() { this.working=false; this.remaining=2400; }
  advance(dt:number,p:Point) {
    if(!this.working || dt<=0) return false;
    if(!this.near(p)){this.cancel(); return false;}
    this.remaining=Math.max(0,this.remaining-dt);
    if(this.remaining>0) return false;
    this.working=false;
    this.open=true;
    return true;
  }
}
