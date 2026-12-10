import type Phaser from 'phaser';
import {GAUNTLET_RECRUIT} from '../data/gauntletRecruit';
export type CompanyRow=[number,number,number,number,number,number,number,number,number];
export interface CompanyStatus {coins:number;men:number;cap:number;order:'guard'|'sortie';deaths:number;receipt:number;cost:number}
const kinds=[...new Set(GAUNTLET_RECRUIT.tiers.flatMap(t=>t.kinds))];
const cell:Record<string,number>={swordsman:136,spearman:136,archer:136,guardian:136,rider:176,halberdier:152};
const attackCell:Record<string,number>={swordsman:176,spearman:176,archer:176,guardian:176,rider:256,halberdier:208};
// The 136px infantry walk cell established the original 49px display scale. Keep one
// pixel scale for the full cohort so a larger horse and long weapons stay larger.
const companyScale=49/cell.swordsman;
export function preloadCompany(scene:Phaser.Scene):void{
  for(const kind of kinds){
    for(const action of ['walk','attack'] as const){
      const key='coop_ally_'+kind+(action==='attack'?'_attack':'');
      if(scene.textures.exists(key))continue;
      const size=action==='attack'?attackCell[kind]:cell[kind];
      const ext=action==='attack'&&(kind==='guardian'||kind==='rider')?'webp':'png';
      scene.load.spritesheet(key,`assets/processed-v2/troops/${kind}_${action}.${ext}`,{frameWidth:size,frameHeight:size});
    }
  }
}
interface Pose {body:Phaser.GameObjects.Image;kind:string;startX:number;startY:number;x:number;y:number;t:number;dir:number;walk:number;moving:boolean;strike:number;strikeAt:number;strikeDir:number}
export class CoopRetinueView {
  private poses=new Map<number,Pose>();
  sync(scene:Phaser.Scene,rows:CompanyRow[],now:number):void{
    const alive=new Set<number>();
    for(const [id,owner,kind,x,y,,,dir,strike] of rows){
      alive.add(id);let p=this.poses.get(id);
      if(!p){
        const body=scene.add.image(x,y,'coop_ally_'+kinds[kind],0).setOrigin(.5,1-7/cell[kinds[kind]]).setScale(companyScale);
        if(owner===1)body.setTint(0xc3dfef);
        p={body,kind:kinds[kind],strikeAt:-Infinity,strikeDir:dir,startX:x,startY:y,x,y,t:now,dir,walk:0,moving:false,strike};this.poses.set(id,p);
      }
      const jump=Math.hypot(x-p.x,y-p.y)>90||now-p.t>550;
      p.moving=!jump&&(p.x!==x||p.y!==y);p.startX=jump?x:p.body.x;p.startY=jump?y:p.body.y;
      p.x=x;p.y=y;p.t=now;p.dir=dir;
      if(jump||strike<p.strike)p.strikeAt=-Infinity;
      else if(strike>p.strike){p.strikeAt=now;p.strikeDir=dir;}
      p.strike=strike;
    }
    for(const [id,p] of this.poses)if(!alive.has(id)){p.body.destroy();this.poses.delete(id);}
  }
  draw(now:number,delta:number):void{
    for(const p of this.poses.values()){
      const t=Math.min(1,Math.max(0,(now-p.t)/100));
      const x=p.startX+(p.x-p.startX)*t,y=p.startY+(p.y-p.startY)*t;
      if(p.moving)p.walk+=Math.min(delta,100)*.009;
      // The authority reports a completed hit. Start at contact, then recover on the same facing.
      const age=now-p.strikeAt,attacking=age>=0&&age<220;
      const key='coop_ally_'+p.kind+(attacking?'_attack':'');
      const frame=attacking?p.strikeDir*4+(age<95?2:3):p.dir*4+(p.moving?Math.floor(p.walk)%4:0);
      if(p.body.texture.key!==key){
        p.body.setTexture(key,frame);
        const size=attacking?attackCell[p.kind]:cell[p.kind];
        p.body.setOrigin(.5,1-7/size);
      }else if(Number(p.body.frame.name)!==frame)p.body.setFrame(frame);
      p.body.setPosition(x,y).setDepth(y/10-.1);
    }
  }
  clear():void{for(const p of this.poses.values())p.body.destroy();this.poses.clear();}
}
