import Phaser from 'phaser';
import type{Enemy}from'../entities/Enemy';
import{laneCracks,windupFlash}from'../ui/Telegraph';
export interface SpearWindup{spawn:number;due:number;x:number;y:number;angle:number;}
export const THIRD_SPEAR={windupMs:450,cooldown:1.6,length:120,width:36,maxWarnings:10}as const;
/** One reusable graphic, locked ground cues, no per-enemy timers or display objects. */
export class ThirdSpearWarnings{
 private gfx:Phaser.GameObjects.Graphics;private nearest:Enemy[]=[];
 constructor(scene:Phaser.Scene){this.gfx=scene.add.graphics().setDepth(22);}
 draw(enemies:readonly Enemy[],pending:WeakMap<Enemy,SpearWindup>,now:number,player:{x:number;y:number},visible:boolean){
  this.gfx.clear();this.nearest.length=0;
  for(const e of enemies){const p=pending.get(e);if(!p)continue;if(!e.active||e.spawnId!==p.spawn||e.stunUntil>now){pending.delete(e);continue;}if(!visible||now>=p.due||Math.hypot(e.x-player.x,e.y-player.y)>600)continue;
   if(this.nearest.length<THIRD_SPEAR.maxWarnings)this.nearest.push(e);else{let far=0;for(let i=1;i<this.nearest.length;i++)if((this.nearest[i].x-player.x)**2+(this.nearest[i].y-player.y)**2>(this.nearest[far].x-player.x)**2+(this.nearest[far].y-player.y)**2)far=i;if((e.x-player.x)**2+(e.y-player.y)**2<(this.nearest[far].x-player.x)**2+(this.nearest[far].y-player.y)**2)this.nearest[far]=e;}
  }
  for(const e of this.nearest){const p=pending.get(e)!;const progress=Math.max(0,Math.min(1,1-(p.due-now)/THIRD_SPEAR.windupMs));
   laneCracks(this.gfx,p.x,p.y,p.angle,THIRD_SPEAR.length,THIRD_SPEAR.width,progress);
   windupFlash(e,now);
  }
 }
 clear(){this.gfx.destroy();}
}
