import type Phaser from 'phaser';
import {actorDepth, pointerInJoystickArea} from '../config';
import {BaimaFlank} from '../data/baimaFlank';
import {FACTION_PROPS} from './PropsV2';
import type {SishuiObstacles} from './SishuiObstacles';

export class BaimaFlankRoute {
  readonly field = new BaimaFlank();
  private readonly gate: Phaser.GameObjects.Image;
  private readonly notice: Phaser.GameObjects.Text;
  private brokenAt=0;
  private hintLeft=0;

  constructor(private scene:Phaser.Scene, private obstacles:SishuiObstacles, private player:{x:number;y:number}) {
    const f=this.field;
    obstacles.footprints.push(...f.walls);
    const images=f.walls.map(b=>scene.add.image((b.left+b.right)/2,f.y,FACTION_PROPS[2].key,3)
      .setOrigin(.5,.83).setDisplaySize(136,136).setDepth(actorDepth(f.y)));
    this.gate=images[f.walls.indexOf(f.gate)].setTint(0xffdcaa);
    this.notice=scene.add.text(f.x,f.y-47,'东栅 · 近前可拆',{
      fontFamily:'serif',fontSize:'15px',color:'#ffe5af',stroke:'#271b11',strokeThickness:3,
    }).setOrigin(.5,1).setDepth(actorDepth(f.y)+1);
  }
  private hint(text:string) {
    this.notice.setText(text);
    this.hintLeft=1400;
  }
  private begin():true|'hint' {
    if(!this.field.begin(this.player)){
      this.hint('靠近木栅再拆');
      return 'hint';
    }
    this.hintLeft=0;
    return true;
  }
  pointer(p:Phaser.Input.Pointer) {
    if(this.field.open || pointerInJoystickArea(p))return false;
    if(this.scene.input.hitTestPointer(p).some(obj=>(obj as Phaser.GameObjects.Image).scrollFactorX===0))return false;
    const at=this.scene.cameras.main.getWorldPoint(p.x,p.y),f=this.field;
    if(Math.abs(at.x-f.x)>53 || at.y<f.y-76 || at.y>f.y+15)return false;
    return this.begin();
  }
  padTargets() {
    const f=this.field;
    return !f.open && f.near(this.player) ? [{dist:Math.hypot(this.player.x-f.x,this.player.y-f.y),current:f.working,select:()=>this.begin()}] : [];
  }
  update(now:number,dt:number) {
    const f=this.field;
    if(f.open) {
      const frame=Math.floor((now-this.brokenAt)/65);
      if(frame<6)this.gate.setFrame(frame);
      else if(this.gate.visible)this.gate.setVisible(false);
      if(now-this.brokenAt>=3000 && this.notice.visible)this.notice.setVisible(false);
      return;
    }
    const wasWorking=f.working;
    if(f.advance(dt,this.player)){
      const idx=this.obstacles.footprints.indexOf(f.gate);
      if(idx>=0)this.obstacles.footprints.splice(idx,1);
      this.brokenAt=now;
      this.gate.setTexture('prop_break_fx',0).clearTint().setDisplaySize(118,118);
      this.notice.setText('缺口已开 · 提防敌骑');
      this.scene.events.emit('campaign-decision','白马 · 拆东栅，打开弓营侧路');
    } else if(wasWorking && !f.working){
      this.hint('拆栅中断 · 靠近重试');
    } else if(this.hintLeft>0){
      this.hintLeft=Math.max(0,this.hintLeft-dt);
    } else {
      const text=f.working?'拆栅 '+(Math.ceil(f.remaining/100)/10).toFixed(1)+'秒':f.near(this.player)?'点按拆栅 · 离开中断':'东栅 · 近前可拆';
      if(this.notice.text!==text)this.notice.setText(text);
    }
  }
}
