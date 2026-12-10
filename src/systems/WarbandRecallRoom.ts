type Point={x:number;y:number};

/** Temporarily open physical walking lanes when a stationary shield recall stops making progress. */
export class WarbandRecallRoom {
  private phase:'watch'|'open'|'close'='watch';
  private best=Infinity;
  private stalled=0;
  scale=1;
  get active():boolean {return this.phase!=='watch';}
  reset():void {this.phase='watch';this.scale=1;this.best=Infinity;this.stalled=0;}
  guide(post:Point,center:Point):Point {
    return {x:center.x+(post.x-center.x)*this.scale,y:center.y+(post.y-center.y)*this.scale};
  }
  step(dt:number,worstDistance:number,tolerance:number):void {
    if(this.phase==='watch'){
      if(worstDistance<=tolerance){this.reset();return;}
      if(worstDistance<this.best-4){this.best=worstDistance;this.stalled=0;}
      else this.stalled+=dt;
      if(this.stalled<1.25)return;
      this.phase='open';
    }
    // 34px between original rows becomes 75px, leaving a lane for a 28px body
    // between two 28px neighbours and their separation margins.
    if(this.phase==='open'){
      this.scale=Math.min(2.2,this.scale+dt*1.15);
      if(this.scale===2.2 && worstDistance<17)this.phase='close';
    }else {
      // Recompress together. Let a returning body catch up before closing its file.
      if(worstDistance<21)this.scale=Math.max(1,this.scale-dt*.8);
      if(this.scale===1 && worstDistance<tolerance)this.reset();
    }
  }
}
