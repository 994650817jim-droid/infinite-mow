import {WarbandRecallRoom} from './WarbandRecallRoom.ts';
import {WarbandMarch} from './WarbandMarch.ts';
import {buildTemplatePosts,type TemplatePost,type TemplateMember,type WarbandTemplate} from './WarbandTemplates.ts';
import type {LegionNavigation,WarbandGate} from './LegionNavigation';

type Point={x:number;y:number};
type Member=TemplateMember & {body:Point & {radius:number};keepingPost?:boolean};
export type RankTemplate='wall'|'line'|'open';
export type RankScope='all'|'A'|'B';
export const rankShape:Record<RankTemplate,WarbandTemplate>={wall:'shield',line:'line',open:'loose'};
const delta=(a:number,b:number)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));

/** One moving reference per commanded body. Attack facing never enters its inputs. */
export class CampaignRank {
  readonly march:WarbandMarch;
  heading:number;
  manual?:number;
  engaged=false;
  private contactLeft=0;
  private signature='';
  private posts=new Map<number,TemplatePost>();
  private files=new Map<number,number>();
  private extent=0;
  private groundPosts=new Map<number,Point>();
  private groundKey='';
  private exitQueue=new Map<number,number>();
  private passage?:WarbandGate;
  private passageFiles=new Map<number,number>();
  private onFarBank=false;
  private pitch=32;
  private lead=30;
  private turnVelocity=0;
  private exchangeIn=.45;
  readonly room=new WarbandRecallRoom();
  private regroup=false;
  recall(){this.regroup=true;}
  turning=false;
  constructor(at:Point,heading:number){
    this.march=new WarbandMarch(at,heading);
    this.heading=heading;
  }
  step(shape:RankTemplate,roster:Member[],pivot:Point,commanderRadius:number,dt:number,contact:boolean,
       gate:(heading:number)=>WarbandGate|undefined,stationary:boolean,navigation?:LegionNavigation,
       insideField?:(x:number,y:number,r:number)=>boolean,awaitingMembers=false){
    const signature=shape+';'+commanderRadius+';'+roster.map(u=>u.id+u.role+u.body.radius).join(',');
    if(signature!==this.signature){
      this.posts=buildTemplatePosts(rankShape[shape],roster,this.posts,commanderRadius);
      const ordered=[...this.posts].sort((a,b)=>b[1].ahead-a[1].ahead || a[1].across-b[1].across);
      this.files=new Map(ordered.map(([id],i)=>[id,i]));
      this.pitch=2*Math.max(12,...roster.map(u=>u.radius??14))+3;
      this.lead=commanderRadius+this.pitch/2+3;
      this.extent=0;
      for(const p of this.posts.values()){
        this.extent=Math.max(this.extent,Math.hypot(p.ahead,p.across));
      }
      this.signature=signature;
    }
    this.contactLeft=contact ? .7 :Math.max(0,this.contactLeft-dt);
    this.engaged=this.contactLeft>0;
    // The rear has its own exit queue. Stretching the commander's virtual centre
    // by the length of the column sends the front ranks past him and into terrain.
    this.march.step(pivot,dt,gate,roster.map(u=>u.body),0,2.5);
    const target=this.manual??(this.engaged || stationary?this.heading:this.march.heading);
    const turn=delta(target,this.heading);
    const step=Math.min(shape==='open'?2.6:1.9,100/Math.max(32,this.extent))*dt;
    const angular=Math.sign(turn)*Math.min(Math.abs(turn),step);
    this.heading+=angular;this.turnVelocity=dt>0?angular/dt:0;
    this.turning=Math.abs(turn)>.10;
    const g=this.march.gate;
    this.onFarBank=!!g && pivot.x*g.dx+pivot.y*g.dy>g.end+45;
    this.exitQueue.clear();
    if(g!==this.passage){
      this.passage=g;this.passageFiles.clear();
    }
    if(g && this.march.narrow){
      const joined=roster.filter(m=>!this.passageFiles.has(m.id))
        .sort((a,b)=>(b.body.x-a.body.x)*g.dx+(b.body.y-a.body.y)*g.dy || a.id-b.id);
      let left=0,right=0;
      for(const index of this.passageFiles.values()){
        if(index%2===0)left=Math.max(left,index/2+1);
        else right=Math.max(right,(index+1)/2);
      }
      for(const m of joined){
        const side=-m.body.x*g.dy+m.body.y*g.dx-g.middle;
        const takeLeft=Math.abs(side)<2?left<=right:side<0;
        this.passageFiles.set(m.id,takeLeft?2*left:2*right+1);
        if(takeLeft)left++;else right++;
      }
      const waiting=roster.filter(m=>!this.onFarBank || m.body.x*g.dx+m.body.y*g.dy<=g.end+m.body.radius+5)
        .sort((a,b)=>this.passageFiles.get(a.id)!-this.passageFiles.get(b.id)!);
      left=right=0;
      for(const m of waiting){
        const takeLeft=this.passageFiles.get(m.id)!%2===0;
        this.exitQueue.set(m.id,takeLeft?2*left:2*right+1);
        if(takeLeft)left++;else right++;
      }
    }
    const settling=(this.regroup || this.march.reformAfterPassage && !this.engaged) && !stationary &&
      !this.march.narrow && !this.march.moving && !this.turning && this.groundPosts.size===roster.length;
    if(settling){
      let worst=0;
      for(const m of roster){
        if(m.keepingPost===false)continue;
        const p=this.groundPosts.get(m.id);
        if(p)worst=Math.max(worst,Math.hypot(p.x-m.body.x,p.y-m.body.y));
      }
      this.room.step(dt,worst,24);
      if(!this.room.active && worst<=24 && !awaitingMembers){this.regroup=false;this.march.reformAfterPassage=false;}
    }else this.room.reset();
    this.fitGround(roster,pivot,commanderRadius,navigation,insideField);
    if(this.march.moving || this.turning || this.march.narrow){this.exchangeIn=.45;return;}
    this.exchangeIn-=dt;
    if(this.exchangeIn<=0){
      this.exchangeIn=.45;
      this.exchangeCrossedFiles(roster);
    }
  }
  /** A reversing file can arrive on its neighbour's post. Only exchange two
   * compatible duties when both walks shorten. The soldiers keep walking. */
  private exchangeCrossedFiles(roster:Member[]){
    for(const a of roster){
      const pa=this.groundPosts.get(a.id),sa=this.posts.get(a.id);
      if(!pa || !sa)continue;
      const distance=Math.hypot(pa.x-a.body.x,pa.y-a.body.y);
      if(distance<24)continue;
      let best:Member|undefined,saving=6;
      for(const b of roster){
        if(a.id===b.id || a.role!==b.role || a.body.radius!==b.body.radius)continue;
        const pb=this.groundPosts.get(b.id),sb=this.posts.get(b.id);
        if(!pb || sa.shieldAngle!==sb?.shieldAngle)continue;
        const other=Math.hypot(pb.x-b.body.x,pb.y-b.body.y);
        const gainA=distance-Math.hypot(pb.x-a.body.x,pb.y-a.body.y);
        const gainB=other-Math.hypot(pa.x-b.body.x,pa.y-b.body.y);
        if(gainA>1 && gainB>1 && gainA+gainB>saving){best=b;saving=gainA+gainB;}
      }
      if(!best)continue;
      const j=best.id;
      this.groundPosts.set(a.id,this.groundPosts.get(j)!);this.groundPosts.set(j,pa);
      this.posts.set(a.id,this.posts.get(j)!);this.posts.set(j,sa);
    }
  }
  private fitGround(roster:Member[],pivot:Point,commanderRadius:number,nav?:LegionNavigation,
                    inside?:(x:number,y:number,r:number)=>boolean){
    const march=this.march,g=march.gate,c=Math.cos(this.heading),s=Math.sin(this.heading);
    if(march.narrow && !this.onFarBank){this.groundKey='';this.groundPosts.clear();return;}
    const bank=g && this.onFarBank ? [g.dx,g.dy,g.end,g.middle,g.width,!!this.exitQueue.size].join(','):'';
    const scale=this.room.scale;
    const key=[scale,this.signature,nav?.revision,pivot.x,pivot.y,march.center.x,march.center.y,this.heading,bank].join('|');
    if(key===this.groundKey)return;
    this.groundKey=key;
    this.groundPosts.clear();
    const stride=this.pitch;
    const range=2*this.extent*scale+stride*8+Math.hypot(march.center.x-pivot.x,march.center.y-pivot.y);
    const terrain=nav?.rankGround(pivot.x,pivot.y,range);
    const displaced:Array<{member:Member;point:Point}>=[];
    const legal=(p:Point,r:number,replacement=false)=>{
      if(g && this.onFarBank){
        const along=p.x*g.dx+p.y*g.dy-g.end,side=-p.x*g.dy+p.y*g.dx-g.middle;
        if(along<r+8 || this.exitQueue.size && along<2*this.pitch && Math.abs(side)<g.width/2+r)return false;
      }
      if((terrain || this.onFarBank || replacement) && commanderRadius &&
        (p.x-pivot.x)**2+(p.y-pivot.y)**2<(commanderRadius+r+1)**2)return false;
      return inside?.(p.x,p.y,r)!==false && terrain?.(p.x,p.y,r+1)!==false;
    };
    for(const m of roster){
      const q=this.posts.get(m.id)!;
      const p={x:march.center.x+(c*q.ahead-s*q.across)*scale,y:march.center.y+(s*q.ahead+c*q.across)*scale};
      // The template already guarantees separation on open ground.
      if(legal(p,m.body.radius))this.groundPosts.set(m.id,p);
      else displaced.push({member:m,point:p});
    }
    if(!displaced.length)return;
    const largest=(stride-3)/2;
    const occupied=roster.flatMap(m=>{
      const p=this.groundPosts.get(m.id);
      return p?[{...p,r:m.body.radius}]:[];
    });
    // All replacement seats share a single foot-spaced lattice. Validate once
    // against existing files, then hand out nearest remaining seats by identity.
    const candidates:Point[]=[];
    const rings=Math.ceil(this.extent/stride)+4;
    for(let i=-rings;i<=rings;i++)for(let j=-rings;j<=rings;j++){
      const q={x:march.center.x+stride*(i*c-j*s),y:march.center.y+stride*(i*s+j*c)};
      if(!legal(q,largest,true))continue;
      if(occupied.some(f=>(f.x-q.x)**2+(f.y-q.y)**2<(largest+f.r+1)**2))continue;
      candidates.push(q);
    }
    for(const {member:m,point:p} of displaced){
      let best=-1,distance=Infinity;
      for(let i=0;i<candidates.length;i++){
        const q=candidates[i],d=(p.x-q.x)**2+(p.y-q.y)**2;
        if(d<distance){distance=d;best=i;}
      }
      if(best>=0)this.groundPosts.set(m.id,candidates.splice(best,1)[0]);
    }
  }
  at(u:{id:number;x:number;y:number;radius:number}):Point|undefined{
    const p=this.posts.get(u.id);
    if(!p)return;
    const m=this.march,g=m.gate;
    if(g && m.narrow && (!this.onFarBank || this.exitQueue.has(u.id))){
      const index=this.exitQueue.get(u.id)??this.files.get(u.id)!;
      const front=this.onFarBank?g.end+this.pitch+12:m.center.x*g.dx+m.center.y*g.dy-this.lead;
      const along=u.x*g.dx+u.y*g.dy;
      // The queue forms from the feet already at this mouth. On reversal a rear
      // file waits on its bank instead of walking away to a theoretical tail.
      const station=Math.max(along,front-Math.floor(index/2)*this.pitch,
        this.onFarBank?Math.min(front,along+this.pitch):along);
      const side=g.middle+(index%2===0?-1:1)*Math.min(this.pitch/2,g.width/4);
      return m.lane(u,{x:station*g.dx-side*g.dy,y:station*g.dy+side*g.dx});
    }
    const ground=this.groundPosts.get(u.id);
    if(!ground)return;
    return this.onFarBank?ground:m.lane(u,ground);
  }
  velocityAt(p:Point):Point|undefined {
    if(this.march.narrow || !this.march.moving && !this.turning)return;
    const x=this.march.velocity.x-this.turnVelocity*(p.y-this.march.center.y);
    const y=this.march.velocity.y+this.turnVelocity*(p.x-this.march.center.x);
    const limit=Math.min(1,185/(Math.hypot(x,y)||1));
    return {x:x*limit,y:y*limit};
  }
  shield(id:number):number|null{
    const angle=this.posts.get(id)?.shieldAngle;
    return angle===undefined || this.march.narrow?null:this.heading+angle;
  }
}
