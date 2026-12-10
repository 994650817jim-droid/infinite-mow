import type Phaser from 'phaser';
import { FIELD_PAINT, fieldPaintFor } from './FieldPaint';

/**
 * 技能 / 预警提示整体方案（2026-11-16 用户：「技能释放提示范围没有优化好，可以用其他特效代替，或者更好方案，设计一下」，
 * 看过三套样图后选定 c「只保留关键的」）。默认即 c；只改画面，不改任何判定和数值。
 * 回退：?hints=old 恢复上一版（我方光阵 / 火阵 / 月环 + 敌方地裂纹）；?rings=1 或 ?telegraph=1 也会整体回到上一版（再叠加各自的旧几何圈）。
 * 对比：?mock=a / ?mock=b 仍可看另外两套样品。
 *  a「动作 + 命中特效」：去掉一切地面范围提示（我方阵纹、火阵、月环、敌方地裂），敌人出招只靠身上闪光，落下时只扬一点尘土。
 *  b「地面痕迹」：释放 / 落下瞬间在地上留一道像素刀痕、焦痕或裂纹，约 0.3 秒淡掉；不再有持续的圈和阵纹。
 *  c「只保留关键的」：我方和敌方普通招式全部不提示，只有首领大招落点留一条细虚线外沿（不填色）。
 */
export type HintMock = '' | 'a' | 'b' | 'c';
export const HINT_MOCK: HintMock = (() => {
  try {
    const q = new URLSearchParams(globalThis.location?.search ?? ''), v = q.get('mock');
    if (v === 'a' || v === 'b' || v === 'c') return v;
    if (q.get('hints') === 'old' || q.get('rings') === '1' || q.get('telegraph') === '1') return '';
    return 'c';
  } catch { return 'c'; }
})();

/** 我方技能的「范围样」特效（八卦火阵、月环、镇军盘、火门、护阵石环、断桥区）是否还画。 */
export const SHOW_OWN_RANGE_FX = HINT_MOCK === '';

/** At a crowded impact, give hero/boss/critical numbers first use of the space. */
export function allyLabelFits(active: readonly {kind: string; text: {visible: boolean; x: number; y: number}}[], x: number, y: number) {
  if (active.length < 12) return true;
  let allies = 0;
  for (const f of active) {
    if (!f.text.visible) continue;
    const dx = Math.abs(f.text.x - x), dy = Math.abs(f.text.y - y);
    if (f.kind !== 'ally' && dx < 36 && dy < 18) return false;
    if (f.kind === 'ally' && dx < 120 && dy < 75 && ++allies >= 4) return false;
  }
  return true;
}

export function threatLaneEdges(g: Phaser.GameObjects.Graphics, x: number, y: number, angle: number, length: number, width: number, progress: number) {
  const paint=fieldPaintFor(g), c=Math.cos(angle), s=Math.sin(angle);
  const size=Math.min(24,length*.14), h=Math.min(7,width*.24);
  for(const side of [-1,1])for(const fraction of [.2,.6,1]){
    const d=length*fraction-size/2, offset=side*(width-h)/2;
    paint.stamp('furrow',x+c*d-s*offset,y+s*d+c*offset,size,h,angle,.66+progress*.32);
  }
}

export function threatCircleEdges(g: Phaser.GameObjects.Graphics, x: number, y: number, radius: number, progress: number) {
  fieldPaintFor(g).stamp('ring',x,y,radius*2,radius*2,0,.64+progress*.32);
}

export function groundScar(scene: Phaser.Scene, x: number, y: number, r: number, kind: 'blade' | 'fire' | 'crack', angle=0, life=320) {
  const frame=kind==='blade'?'slash':kind==='fire'?'fire':'furrow';
  const mark=scene.add.image(x,y,FIELD_PAINT,frame).setDepth(18.9).setName('hint-scar')
    .setDisplaySize(r,kind==='crack'?r*.36:r*.8).setAlpha(.85).setRotation(angle);
  scene.tweens.add({targets:mark, alpha:0, delay:life*.35, duration:life*.65,onComplete:()=>mark.destroy()});
}

export function impactDust(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number) {
  fieldPaintFor(g).stamp('chips',x,y,r*1.2,r*.82,0,.85);
}

export function keyLane(g: Phaser.GameObjects.Graphics,x:number,y:number,angle:number,length:number,width:number,progress=0) {
  threatLaneEdges(g,x,y,angle,length,width,progress);
}

export function keyOutline(g: Phaser.GameObjects.Graphics,x:number,y:number,r:number,progress=0,_now=0) {
  threatCircleEdges(g,x,y,r,progress);
}
