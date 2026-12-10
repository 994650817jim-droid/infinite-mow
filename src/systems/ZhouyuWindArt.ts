import {fieldPaintFor} from '../ui/FieldPaint';
import type Phaser from 'phaser';
import type {MythicWarning} from '../data/mythicGauntlet';
import {windBand,windPoint} from '../data/divineZhouyu';

export function drawZhouyuWind(g:Phaser.GameObjects.Graphics,w:MythicWarning,now:number){
  const field=w.wind!;
  const paint=fieldPaintFor(g), dx=Math.cos(w.angle);
  const flag=windPoint(w,17,(dx>=0?1:-1)*(field.width+30));
  paint.stamp('standard',flag.x,flag.y-(field.calm?13:22),field.calm?12:28,field.calm?26:44,
    field.calm?0:dx*.13,field.calm?.48:1);
  if(field.calm || now>=field.extinguish)return;
  for(let i=0;i<5;i++){
    const t=((now-w.startsAt)*.51+i*.2)%1;
    const p=windPoint(w,14+t*85,(i%3-1)*13);
    paint.stamp('chips',p.x,p.y-5,9,5,w.angle,.75*Math.sin(Math.PI*t));
  }
  if(now<field.ignite){
    for(const side of [-1,1]){
      const p=windPoint(w,43,side*(field.width-3));
      paint.stamp('furrow',p.x,p.y,24,6,w.angle,.85);
    }
    return;
  }
  const band=windBand(w,now);
  if(!band)return;
  const [back,front]=band, fade=Math.min(1,(field.extinguish-now)/.72);
  for(let row=0;row<2;row++)for(let i=0;i<7;i++){
    const side=field.width*(i-3)/3*.90,at=back+(front-back)*(row===0?.84:.32);
    const p=windPoint(w,at,side),h=(row===0?23:13)+3*Math.sin(i*2+now*8);
    paint.stamp('fire',p.x,p.y-h*.27,h*.88,h,0,fade*(row===0?.92:.55));
  }
}
