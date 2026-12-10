import type Phaser from 'phaser';
import { DEPTH,FONT,GAME_HEIGHT,GAME_WIDTH,IS_DESKTOP } from '../config';
import type { MainBuildVariants } from '../systems/MainBuildVariants';
import { BOW_LINE_RANGE,bowLineRangeReason,type VariantCue,type VariantSource } from '../systems/SchoolVariantCombat';
import { isEngine, isPoison } from '../data/buildVariants';
type Point={x:number;y:number};
type Hero=Point & {heading:Point};
const CUE_MS=400;
const CUE_TEXTURE='campaign_variant_cues_v1';
const CUE_ART:Record<VariantCue,{row:number;size:number}>={
  fire_bulwark:{row:0,size:76},fire_recall:{row:1,size:74},
  bow_cross:{row:2,size:71},bow_line:{row:3,size:56},
};
export class VariantHud {
  private world:Phaser.GameObjects.Graphics;
  private ground?:Phaser.GameObjects.Graphics;
  private artRequested=false;
  private cueArt:Phaser.GameObjects.Image[]=[];
  private cues:{id:VariantCue;x:number;y:number;start:number}[]=[];
  private status:Phaser.GameObjects.Text;
  private button:Phaser.GameObjects.Text;
  private labels:Phaser.GameObjects.Text[];
  private trails:{a:Point;b:Point;color:number;until:number;bow:boolean}[]=[];
  constructor(private scene:Phaser.Scene,private run:MainBuildVariants,private player:()=>Hero,private now:()=>number){
    this.world=scene.add.graphics().setDepth(DEPTH.fx).setName('variant-field');
    const style={fontFamily:FONT,fontSize:'14px',resolution:2,color:'#e4f0bf',stroke:'#171811',strokeThickness:4};
    this.status=scene.add.text(0,0,'',{...style,fontSize:'13px',align:'center'}).setOrigin(.5,1).setDepth(DEPTH.fx+1).setVisible(false).setName('variant-preparation');
    this.labels=[0,1].map(()=>scene.add.text(0,0,'',style).setOrigin(.5,1).setDepth(DEPTH.fx+1).setVisible(false));
    this.button=scene.add.text(IS_DESKTOP?GAME_WIDTH-164:GAME_WIDTH-207, IS_DESKTOP?GAME_HEIGHT-110:GAME_HEIGHT-220,'',
      {...style,fontSize:IS_DESKTOP?'15px':'19px',align:'center',backgroundColor:'#27271e',padding:{x:13,y:8}})
      .setOrigin(.5).setScrollFactor(0).setDepth(DEPTH.hud+4).setName('buildVariantAction').setVisible(false)
      .setInteractive({useHandCursor:true}).on('pointerdown',(_p:Phaser.Input.Pointer,_x:number,_y:number,ev:Phaser.Types.Input.EventData)=>{ev?.stopPropagation();this.run.act();});
  }
  private friendlyGround(){
    return this.ground??=this.scene.add.graphics().setDepth(DEPTH.enemy-.15).setName('variant-friendly-ground');
  }
  cue(id:VariantCue,at:Point){
    if(this.cues.length===4)this.cues.shift();
    this.cues.push({id,x:at.x,y:at.y,start:this.now()});
  }
  private drawCues(now:number){
    let used=0;
    for(let i=this.cues.length-1;i>=0;i--){
      const {id,x,y,start}=this.cues[i],t=(now-start)/CUE_MS;
      if(t>=1){this.cues.splice(i,1);continue;}
      if(this.scene.textures.exists(CUE_TEXTURE)){
        const {row,size}=CUE_ART[id];
        const sprite=this.cueArt[used]??=this.scene.add.image(x,y,CUE_TEXTURE).setDepth(DEPTH.player+1).setName('variant-impact');
        sprite.setFrame(row*4+Math.min(3,Math.floor(t*4))).setDisplaySize(size,size)
          .setPosition(x,y-(id==='bow_line'?size*.28:3)).setAlpha(Math.min(1,(1-t)*5)).setVisible(true);
        used++;
        continue;
      }
      const g=this.friendlyGround(),alpha=Math.min(1,(1-t)*2);
      if(id==='fire_bulwark'){
        // Sparks kick out of the pot, then fall back onto the actual field.
        const arc=Math.sin(Math.PI*t),spread=8+18*t;
        g.fillStyle(0xe99155,alpha).fillRect(x-spread,y-arc*18,4,3).fillRect(x+spread-3,y-arc*14-3,3,4)
          .fillStyle(0xffdeb0,alpha).fillRect(x-3,y-5-arc*23,3,5);
      }else if(id==='fire_recall'){
        const r=4+(1-t)*25;
        g.lineStyle(2,0xe6ad75,alpha);
        for(let n=0;n<3;n++){
          const a=n*2*Math.PI/3+t*.65;
          g.lineBetween(x+Math.cos(a)*r,y+Math.sin(a)*r*.7,x+Math.cos(a+.32)*(r+5),y+Math.sin(a+.32)*(r+5)*.7);
        }
      }else if(id==='bow_cross'){
        const reach=8+12*t;
        g.lineStyle(2,0xd5e9d5,alpha).lineBetween(x-reach,y-reach*.67,x-3,y-2).lineBetween(x+3,y+2,x+reach,y+reach*.67);
        g.lineStyle(2,0x73b9ad,alpha).lineBetween(x+reach,y-reach*.67,x+3,y-2).lineBetween(x-3,y+2,x-reach,y+reach*.67);
      }else{
        const lift=10*(1-t)*(1-t),r=3+8*t;
        g.lineStyle(2,0xc5dac3,alpha).lineBetween(x,y-lift,x+5,y-lift-14)
          .lineBetween(x+4,y-lift-9,x+9,y-lift-12);
        g.lineStyle(2,0x76ab9f,alpha).lineBetween(x-r-4,y+1,x-r,y+1).lineBetween(x+r,y+1,x+r+4,y+1);
      }
    }
  }
  ray(a:Point,b:Point,src:VariantSource,now:number){
    const bow=src==='bow_cross'||src==='bow_line';
    this.trails.push({a:{x:a.x,y:a.y},b:{x:b.x,y:b.y},color:src==='venom'?0x81bd75:src.startsWith('fire_')?0xff8950:bow?0x99ddc8:0xe6c482,until:now+280,bow});
  }
  draw(live:boolean){
    const s=this.run.inspect(),p=this.player(),g=this.world;g.clear();
    if(!this.artRequested&&(s.schools.fire||s.schools.bow)){
      this.artRequested=true;
      if(!this.scene.textures.exists(CUE_TEXTURE)){
        this.scene.load.spritesheet(CUE_TEXTURE,'assets/build-vfx/campaign-cues-v1.png',{frameWidth:96,frameHeight:96});
        if(!this.scene.load.isLoading())this.scene.load.start();
      }
    }
    this.cueArt.forEach(sprite=>sprite.setVisible(false));
    this.ground?.clear().setVisible(live);
    if(live)this.drawCues(this.now());
    this.labels.forEach(l=>l.setVisible(false));this.button.setVisible(live&&!!s.id);
    const school=s.schools;
    const tips:string[]=[];
    if(school.fire==='fire_bulwark')tips.push(school.fireReady?'火垒已备':'火垒 '+school.fields+'/2');
    if(school.might==='might_relay')tips.push(school.relay?'接刃 · 转火 '+school.relay:'连击 '+school.chain);
    if(school.might==='might_parry'){
      tips.push(school.counter?'反击已备':school.guard?'正面架势':school.stance>=3?'可以截锋 '+school.stance:'架势 '+school.stance+'/3');
      if(school.guard){const a=Math.atan2(school.guard.y,school.guard.x);g.lineStyle(4,0xffd888,1).beginPath().arc(p.x,p.y,34,a-Math.PI/3,a+Math.PI/3).strokePath();}
    }
    if(school.ride){
      const back=school.ride==='ride_return',o=school.rideStart;
      tips.push(school.rideRatio>=1?(back?'回马已备':'长驱已备'):back&&school.returnUntil?'回起点 '+Math.ceil(Math.max(0,school.returnUntil-this.now())/1000)+'秒':(back?'出击 ':'长驱 ')+Math.round(100*school.rideRatio)+'%');
      if(back){g.lineStyle(2,0xe7bd79,.65).strokeCircle(o.x,o.y,school.returnUntil?80:10);}
      const d=Math.hypot(p.x-o.x,p.y-o.y);
      if(d>10){const k=(back&&school.returnUntil?-1:1)*35/d;g.lineStyle(2,0xe7bd79,.8).lineBetween(p.x,p.y,p.x+(p.x-o.x)*k,p.y+(p.y-o.y)*k);}
    }
    if(school.bow==='bow_cross'){
      tips.push(school.cross?'换边再击':'命中标敌');
      if(live&&school.cross){
        const {x,y}=school.cross,m=this.friendlyGround().lineStyle(2,0x98c9b6,.9);
        m.lineBetween(x-20,y,x-15,y-3).lineBetween(x-15,y-3,x-15,y+2);
        m.lineBetween(x+20,y,x+15,y+3).lineBetween(x+15,y+3,x+15,y-2);
      }
    }
    if(school.bow==='bow_line'){
      let reason=school.aimReason;
      if(live&&school.pin){
        const dx=school.pin.x-p.x,dy=school.pin.y-p.y,d=Math.hypot(dx,dy);
        const m=this.friendlyGround(),{x,y}=school.pin;
        reason=bowLineRangeReason(d)||(school.aimReason==='墙体遮挡'?school.aimReason:'');
        if(!reason){
          m.lineStyle(1,0x9cc4b6,.58).beginPath();
          for(let k=18;k<BOW_LINE_RANGE;k+=28){
            const end=Math.min(BOW_LINE_RANGE,k+9);
            m.moveTo(p.x+k*dx/d,p.y+k*dy/d).lineTo(p.x+end*dx/d,p.y+end*dy/d);
          }
          m.strokePath();
        }
        m.lineStyle(2,0xc8d6ac,reason?.55:.94).lineBetween(x,y,x+4,y-10)
          .lineBetween(x+4,y-10,x+9,y-13).lineBetween(x+4,y-10,x+3,y-15);
      }
      tips.push(reason||(school.pin?'箭路 '+Math.ceil(school.arrowWait/1000)+'秒':'命中落标 · 360步'));
    }
    this.status.setText(tips.join(' · ')).setPosition(p.x,p.y-54).setVisible(live&&tips.length>0);
    if(!s.ids.length)return;
    const poison=isPoison(s.id),a=s.deployed,near=!a||Math.hypot(a.x-p.x,a.y-p.y)<=140;
    const op=s.id==='might_parry'?'截锋':s.id==='bow_line'?'换标':s.id==='fire_recall'?'收焰':poison?'释毒':!a?'布阵':near?'回收':'弃械';
    const value=s.id==='might_parry'?(school.stance>=3?'已备 '+school.stance:school.stance+'/3'):s.id==='bow_line'?(school.pin?'已标':'待命中'):s.id==='fire_recall'?'火区 '+school.fields:poison?'储毒 '+Math.round(s.marks.reduce((n,m)=>n+m.amount,0)):'弩矢 '+s.ammo+'/6';
    this.button.setText(op+'  '+(s.cooldown>0?Math.ceil(s.cooldown/1000)+'秒':value)).setColor(s.cooldown>0?'#a89f88':poison?'#d4e8b3':'#edce92');
    s.marks.forEach((m,i)=>{const warn=m.remaining<=2000;
      this.labels[i].setVisible(true).setPosition(m.x,m.y-38).setColor(warn?'#ffbc82':'#dcf1b6')
        .setText('毒 '+Math.round(m.amount)+(warn?' · '+Math.ceil(m.remaining/1000)+'秒':''));
      g.lineStyle(2,warn?0xe6ac67:0x9ec872,.9).strokeCircle(m.x,m.y-4,11);
    });
    if(isEngine(s.id)){
      const o=a??{x:p.x,y:p.y,angle:Math.atan2(p.heading.y,p.heading.x)};
      const cos=Math.cos(o.angle),sin=Math.sin(o.angle);
      const pt=(f:number,r:number)=>({x:o.x+cos*f-sin*r,y:o.y+sin*f+cos*r});
      if(a){
        g.fillStyle(0x201d16,.85).fillRect(a.x-13,a.y-22,26,3);
        g.fillStyle(s.frameHp<s.frameMaxHp*.4?0xd88754:0xcebf88,.9).fillRect(a.x-13,a.y-22,26*s.frameHp/s.frameMaxHp,3);
        // 固定木弩：床架、弓臂与弦。预览只显示弩口朝向。
        const base=[pt(-10,-6),pt(11,-6),pt(11,6),pt(-10,6)];
        g.fillStyle(0x261c14,.95).fillPoints(base,true).lineStyle(2,0xac7e48,.95).strokePoints(base,true);
        const arc=[pt(-4,-14),pt(8,-7),pt(10,0),pt(8,7),pt(-4,14)];
        g.lineStyle(3,0xc69e68,1).strokePoints(arc,false).lineStyle(1,0xe3cd9b,1).strokePoints([arc[0],pt(-7,0),arc[4]],false);
        g.lineStyle(3,0xd9bb7f,1).strokePoints([pt(-7,0),pt(16,0)],false);
      }
      const tint=a?0xc5aa70:0xc3c091;
      g.lineStyle(2,tint,a?.55:.8);
      if(!a)g.strokePoints([pt(16,0),pt(37,0),pt(30,-4),pt(37,0),pt(30,4)],false);
      else if(s.id==='engine_line')for(const side of [-35,35])for(let f=0;f<360;f+=32)g.strokePoints([pt(f,side),pt(f+11,side)],false);
      else {for(const sign of [-1,1])for(let f=8;f<=180;f+=28){
        const t=50*Math.PI/180;g.strokePoints([pt(f*Math.cos(t),sign*f*Math.sin(t)),pt((f+10)*Math.cos(t),sign*(f+10)*Math.sin(t))],false);
      } g.beginPath().arc(o.x,o.y,190,o.angle-50*Math.PI/180,o.angle+50*Math.PI/180).strokePath();}
    }
    const now=this.now();this.trails=this.trails.filter(t=>t.until>now);
    for(const t of this.trails){
      if(t.bow){
        if(live)this.friendlyGround().lineStyle(2,t.color,.8*(t.until-now)/280).lineBetween(t.a.x,t.a.y-4,t.b.x,t.b.y-4);
      }else{
        g.lineStyle(3,t.color,(t.until-now)/280).lineBetween(t.a.x,t.a.y-4,t.b.x,t.b.y-4);g.fillStyle(t.color,.8).fillCircle(t.b.x,t.b.y-4,4);
      }
    }
  }
  clearTransient(){this.cues.length=0;this.trails.length=0;this.ground?.clear();this.cueArt.forEach(sprite=>sprite.setVisible(false));}
  destroy(){this.clearTransient();this.cueArt.forEach(sprite=>sprite.destroy());this.status.destroy();this.button.destroy();this.world.destroy();this.ground?.destroy();this.labels.forEach(t=>t.destroy());}
}
