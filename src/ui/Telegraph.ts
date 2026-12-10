import type Phaser from 'phaser';
import { fieldPaintFor } from './FieldPaint';
import { HINT_MOCK, impactDust } from './HintStyle';
import { WARN_FX_ON, warnFx, type ShapeKind } from './WarnFx';

/** 特效型警示（默认）：按形状和招式类型用像素序列帧；返回 true 表示已画（缺图时 false，调用方退回方案 C 的「不画」）。 */
function fxShape(g: Phaser.GameObjects.Graphics, kind: ShapeKind, x: number, y: number, size: number, angle: number, progress: number, impact: boolean, width = 0): boolean {
  const scene = g.scene; if (!scene || !WARN_FX_ON || HINT_MOCK !== 'c') return false;
  const now = (scene as unknown as { combatNow?: number }).combatNow ?? scene.time.now, fx = warnFx(scene);
  const id = kind + ':' + Math.round(x) + ',' + Math.round(y) + ',' + Math.round(size) + ',' + Math.round(angle * 100);
  if (impact) return fx.shapeImpact(id, kind, x, y, size, angle, now, width);
  if (kind === 'charge') return fx.lane(id, kind, x, y, angle, size, width, progress, now);
  if (kind === 'sweep') return fx.sector(id, x, y, size, angle, progress, now);
  return fx.circle(id, kind, x, y, size, progress, now);
}

export const TELEGRAPH_CLASSIC: boolean = (() => { try { return new URLSearchParams(window.location.search).get('telegraph') === '1'; } catch { return false; } })();

export function warnCircle(g:Phaser.GameObjects.Graphics,x:number,y:number,r:number,progress=0,_color=0xd2573a,_accent=0xf2c27a,impact=false,_now=0,fx?:ShapeKind){
  groundCracks(g,x,y,r,progress,0,Math.PI*2,0,impact,fx);
}
export function warnLane(g:Phaser.GameObjects.Graphics,x:number,y:number,angle:number,length:number,width:number,progress=0,_color=0xd2573a,_accent=0xf2c27a,impact=false){
  laneCracks(g,x,y,angle,length,width,progress,impact);
}
export function groundCracks(g:Phaser.GameObjects.Graphics,x:number,y:number,r:number,progress=0,angle=0,arc=Math.PI*2,inner=0,impact=false,fx?:ShapeKind){
  if(HINT_MOCK==='a'){if(impact && !inner)impactDust(g,x,y,r*.6);return;}
  const full=arc>=Math.PI*1.99;
  if(inner>0 && full){warnRing(g,x,y,r,inner,progress,impact);return;}
  if(inner===0 && fxShape(g,fx??(full?'slam':'sweep'),x,y,r,angle,progress,impact))return;
  const paint=fieldPaintFor(g),alpha=impact?1:.58+.36*progress;
  if(full){
    paint.stamp('ring',x,y,2*r,2*r,0,alpha);
    paint.stamp(impact?'chips':'furrow',x,y,r*.72,r*.32,angle,alpha);
  }else{
    const d=(inner+r)*.5, w=(r-inner)*.45;
    const height=Math.min(Math.sqrt(Math.max(0,r*r-(d+w/2)**2))*2,(d-w/2)*2*Math.tan(Math.min(arc/2,1.45)));
    paint.stamp('slash',x+Math.cos(angle)*d,y+Math.sin(angle)*d,w,height,angle,alpha);
  }
}
export function laneCracks(g:Phaser.GameObjects.Graphics,x:number,y:number,angle:number,length:number,width:number,progress=0,impact=false){
  if(HINT_MOCK==='a'){if(impact)impactDust(g,x+Math.cos(angle)*length*.5,y+Math.sin(angle)*length*.5,width);return;}
  if(!fxShape(g,'charge',x,y,length,angle,progress,impact,width)){
    fieldPaintFor(g).arrowLane(x,y,angle,length,width,impact?1:progress);
  }
}

export function windupFlash(target: { flash(now: number): void; flashUntil?: number; sprite?: { setTint(c: number): unknown } } | null | undefined, now: number): void {
  if (!target || Math.floor(now / 60) % 4 !== 0) return;
  if (target.sprite && target.flashUntil !== undefined) { target.sprite.setTint(0xffb27a); target.flashUntil = now + 70; }
  else target.flash(now);
}

export function warnRing(g:Phaser.GameObjects.Graphics,x:number,y:number,outer:number,inner:number,progress:number,impact=false){
  fieldPaintFor(g).band(x,y,outer,inner,impact?1:.6+.38*progress);
}
