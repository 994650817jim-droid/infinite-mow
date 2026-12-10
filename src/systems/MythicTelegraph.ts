import {fieldPaintFor} from '../ui/FieldPaint';
import {drawSpearShadow,hideSpearDouble} from './SpearShadowArt';
import {drawZhouyuWind} from './ZhouyuWindArt';
import type Phaser from 'phaser';
import {drawWeiRanks,hideWeiRanks} from './WeiFormationArt';
import {weiPoint} from '../data/divineCaocao';
import { drawBossImpact } from './BossImpactMarks';
import { mythicBoss, type MythicTier, type MythicWarning } from '../data/mythicGauntlet';

const DIRECTIONS = ['ghost','divine'] as const;
const STAMPS = ['trail','impact'] as const;
type GroundWarning = Pick<MythicWarning, 'x'|'y'|'angle'|'radius'|'kind'|'halfWidth'|'innerRadius'|'lanes'|'spread'> & { mythic?: MythicTier };
type Stamp = typeof STAMPS[number];
const stampKey = (tier: MythicTier, shape: Stamp) => 'mythic_telegraph_'+tier+'_'+shape;
const fieldArt = new WeakMap<Phaser.GameObjects.Graphics,{ images: Phaser.GameObjects.Image[]; used: number }>();

export function preloadMythicTelegraph(scene: Phaser.Scene): void {
  for (const tier of DIRECTIONS) {
    for (const shape of STAMPS) {
      const key = stampKey(tier,shape);
      if (!scene.textures.exists(key)) scene.load.image(key,'assets/mythic-gauntlet/telegraph-'+tier+'-'+shape+'.png');
    }
  }
}

export function clearMythicWarning(graphics: Phaser.GameObjects.Graphics): void {
  hideSpearDouble(graphics);
  hideWeiRanks(graphics);
  spiritActors.get(graphics)?.setVisible(false);
  warningAccents.get(graphics)?.clear();
  graphics.clear();
  const art = fieldArt.get(graphics);
  if (!art) return;
  for (let i=0;i<art.used;i++) art.images[i].setVisible(false);
  art.used=0;
}

function stamp(g: Phaser.GameObjects.Graphics, tier: MythicTier | undefined, shape: Stamp, x: number, y: number,
  width: number, height: number, rotation: number, alpha: number): void {
  if (!tier) return;
  const key = stampKey(tier,shape);
  if (!g.scene.textures.exists(key)) return;
  let art = fieldArt.get(g);
  if (!art) {
    art={images:[],used:0};
    const images=art.images;
    g.once('destroy',() => { for (const image of images) image.destroy(); fieldArt.delete(g); });
    fieldArt.set(g,art);
  }
  if (art.used>=8) return;
  const image = art.images[art.used] ?? g.scene.add.image(0,0,key);
  art.images[art.used++]=image;
  if (image.texture.key!==key) image.setTexture(key);
  if (image.depth!==g.depth-.1) image.setDepth(g.depth-.1);
  image.setPosition(x,y).setDisplaySize(width,height).setRotation(rotation).setAlpha(alpha).setVisible(true);
}

/** Subtle anchor pixels along both sides. No continuous closed border. */
function drawLane(g: Phaser.GameObjects.Graphics,w: GroundWarning,angle: number,color: number,amount: number): void {
  const length=w.radius, half=w.halfWidth??25;
  const dx=Math.cos(angle),dy=Math.sin(angle);
  const x=(along: number,side: number) => w.x+dx*along-dy*side;
  const y=(along: number,side: number) => w.y+dy*along+dx*side;
  stamp(g,w.mythic,'trail',x(length*.5,0),y(length*.5,0),length,half*2,angle,amount);
  const paint=fieldPaintFor(g);
  if(!w.mythic)paint.arrowLane(w.x,w.y,angle,length,half*2,amount);
  paint.stamp('arrow',x(length*.90,0),y(length*.90,0),length*.18,Math.min(half*1.6,18),angle,amount);
}

function arcMarks(g:Phaser.GameObjects.Graphics,x:number,y:number,r:number,from:number,arc:number,count:number,
  fraction:number,width:number,color:number,alpha:number):void{
  const size=Math.min(r*.44,r*arc/count*fraction),side=Math.min(width*2.5,r*.18);
  const reach=Math.sqrt(Math.max(0,r*r-size*size/4))-side/2;
  for(let i=0;i<count;i++){
    const a=from+(i+.5)*arc/count;
    fieldPaintFor(g).stamp('furrow',x+reach*Math.cos(a),y+reach*Math.sin(a),size,side,a+Math.PI/2,alpha,color);
  }
}

function drawGroundMarks(g:Phaser.GameObjects.Graphics,w:GroundWarning,color:number,amount:number,progress:number):void{
  const {x,y,radius,angle}=w, paint=fieldPaintFor(g);
  if(w.kind==='sweep'){
    arcMarks(g,x,y,radius,angle-Math.PI/3,Math.PI*2/3,6,.85,3,color,amount);
    paint.stamp('slash',x+Math.cos(angle)*radius*.58,y+Math.sin(angle)*radius*.58,radius*.36,radius*.76,angle,amount,color);
  }else if(w.kind==='ring' && w.innerRadius){
    paint.band(x,y,radius,w.innerRadius,amount,color);
  }else{
    paint.stamp('spin',x,y,radius*2,radius*2,angle,amount*.78);
    if(w.mythic)stamp(g,w.mythic,'impact',x,y,radius*1.22,radius*1.22,angle,amount*(.54+progress*.22));
    else paint.stamp('chips',x,y,radius*.55,radius*.43,angle,amount);
  }
}

function drawSkyImpact(g:Phaser.GameObjects.Graphics,w:MythicWarning,id:string,color:number,age:number):void{
  const alpha=Math.max(0,1-age*1.45),height=Math.min(208,w.radius*3.15);
  if(alpha<=0)return;
  if(id==='ghost_zhangjiao'){
    fieldPaintFor(g).stamp('lightning',w.x,w.y-height*.5,height*.5,height,0,alpha);
  }else{
    for(let i=-1;i<=1;i++){
      const p=(1-age)*height*(i===0?.5:.3);
      const x=w.x+i*w.radius*.28,y=w.y-p;
      fieldPaintFor(g).stamp('meteor',x,y,p*.46,p*1.75,i*.17,alpha);
      fieldPaintFor(g).stamp('chips',x,y+p*.75,w.radius*.28,w.radius*.24,0,alpha,color);
    }
  }
}

export function drawMortalWarning(g: Phaser.GameObjects.Graphics, w: GroundWarning & { startsAt?: number; endsAt: number; resolved: boolean }, now: number, accentDepth = 46): void {
  const start = w.startsAt ?? w.endsAt - .9;
  const progress = Math.max(0, Math.min(1, (now - start) / Math.max(.01, w.endsAt - start)));
  const ink = progress < .72 ? 0xf19c68 : 0xffc384;
  const amount = .76 + .24 * progress;
  const age = Math.max(0, now - w.endsAt) / .32;
  const {x, y, radius, angle} = w;
  if (!w.resolved) edgeNotches(accentLayer(g,accentDepth), w, 0xffe4ad, amount);
  if (w.kind === 'line') {
    const count = w.lanes ?? 1;
    for (let i=0; i<count; i++) {
      const heading = angle + (i - (count-1)/2) * (w.spread ?? 0);
      if (w.resolved) drawBossImpact(g,{kind:'lane',x,y,angle:heading,len:radius,width:(w.halfWidth??25)*2},ink,0xffe9af,age);
      else drawLane(g,w,heading,ink,amount);
    }
  } else if (!w.resolved) {
    drawGroundMarks(g,w,ink,amount,progress);
  } else if (w.kind === 'sweep') drawBossImpact(g,{kind:'sector',x,y,angle,r:radius,arc:Math.PI*2/3},ink,0xffe9af,age);
  else drawBossImpact(g,{kind:'circle',x,y,r:radius,inner:w.innerRadius},ink,0xffe9af,age);
}

const warningAccents = new WeakMap<Phaser.GameObjects.Graphics, Phaser.GameObjects.Graphics>();

function accentLayer(g: Phaser.GameObjects.Graphics, depth: number) {
  let layer = warningAccents.get(g);
  if (!layer) {
    layer = g.scene.add.graphics().setDepth(depth);
    warningAccents.set(g, layer);
    const owned = layer;
    g.once('destroy', () => owned.destroy());
  }
  return layer;
}

// Small notches remain visible through crowds without painting over the entire battlefield.
function edgeNotches(g: Phaser.GameObjects.Graphics, w: GroundWarning, color: number, alpha: number) {
  const paint=fieldPaintFor(g);
  if(w.kind==='line'){
    for(let j=0;j<(w.lanes??1);j++){
      const a=w.angle+(j-((w.lanes??1)-1)/2)*(w.spread??0);
      const half=w.halfWidth??25,h=Math.min(6,half);
      for(const side of [-1,1])for(const fraction of [.48,.94]){
        const d=w.radius*fraction, off=side*(half-h/2);
        paint.stamp('furrow',w.x+Math.cos(a)*d-Math.sin(a)*off,w.y+Math.sin(a)*d+Math.cos(a)*off,Math.min(13,w.radius*.08),h,a,alpha,color);
      }
    }
  }else{
    const arc=w.kind==='sweep'?Math.PI*2/3:Math.PI*2;
    arcMarks(g,w.x,w.y,w.radius,w.angle-arc/2,arc,8,.24,2.5,color,alpha);
    if(w.kind==='ring' && w.innerRadius){
      const h=Math.min(5,(w.radius-w.innerRadius)*.5), d=w.innerRadius+h/2;
      for(let i=0;i<8;i++){
        const a=i*Math.PI/4;
        const length=Math.min(10,2*Math.sqrt(Math.max(0,w.radius**2-(d+h/2)**2)));
        paint.stamp('furrow',w.x+Math.cos(a)*d,w.y+Math.sin(a)*d,length,h,a+Math.PI/2,alpha,color);
      }
    }
  }
}

const spiritActors = new WeakMap<Phaser.GameObjects.Graphics,Phaser.GameObjects.Image>();
function drawSpirit(g:Phaser.GameObjects.Graphics,w:MythicWarning,now:number) {
  if(!w.spirit)return;
  const blade=w.spirit==='guanyu', ink=blade?0xa4dfc5:0xecc38b;
  const paint=fieldPaintFor(g);
  if(w.nextFlag)paint.stamp('standard',w.nextFlag.x,w.nextFlag.y-9,11,18,0,.52);
  paint.stamp('standard',w.x,w.y-15,20,30,0,.95,ink);
  const key='mythic_divine_'+w.spirit+'_walk';
  if(!g.scene.textures.exists(key))return;
  let actor=spiritActors.get(g);
  if(!actor){
    actor=g.scene.add.image(0,0,key);
    spiritActors.set(g,actor);
    const owned=actor;
    g.once('destroy',()=>owned.destroy());
  }
  const dx=Math.cos(w.face),dy=Math.sin(w.face);
  const row=Math.abs(dx)>Math.abs(dy)?(dx<0?1:2):(dy<0?3:0);
  const step=Math.min(3,Math.floor(Math.max(0,now-w.startsAt)*4));
  actor.setTexture(key,row*4+step).setOrigin(.5,.8).setDisplaySize(85,85).setPosition(w.x,w.y)
    .setTint(ink).setDepth(g.depth+1).setAlpha(w.resolved?.84:.54).setVisible(true);
}
export function drawMythicWarning(g: Phaser.GameObjects.Graphics,w: MythicWarning,id: string,now: number,accentDepth = 46): void {
  if(w.shadow){
    if(w.shadow.folded)return;
    drawSpearShadow(g,accentLayer(g,accentDepth),w,now);
    if(now<w.shadow.plantAt)return;
  }
  if(w.wind){drawZhouyuWind(g,w,now);return;}
  if(w.wei){
    drawWeiRanks(g,w,now);
    if(w.wei.stance==='bow')for(const side of w.wei.lanes){
      const lane={...w,...weiPoint(w,0,side),wei:undefined,lanes:1};
      drawMythicWarning(g,lane,id,now,accentDepth);
    }
    return;
  }
  const progress=Math.max(0,Math.min(1,(now-w.startsAt)/Math.max(.01,w.endsAt-w.startsAt)));
  const h=w.halberd;
  if(h && now>=h.appears){
    const x=h.x,y=h.y,solid=now>=h.solid;
    if(h.broken){
      const left=Math.max(0,(h.recoverUntil-now)/3.2);
      fieldPaintFor(g).stamp('chips',x,y,27,14,0,.85,0xb4eedc);
      arcMarks(g,x,y,22,-Math.PI/2,Math.PI*2*left,6,.8,2,0xaaffd7,.85);
      return;
    }
    const paint=fieldPaintFor(g);
    paint.stamp('ring',x,y,34,12,0,solid?.88:.46);
    paint.stamp('halberd',x+3,y-21,21,45,.15,solid?1:.5,solid?0xffe9ac:0xacb3bb);
    if(w.charge && (!h.locked || w.resolved))return;
  }
  drawSpirit(g,w,now);
  const field=w.constellation;
  if (field) {
    if (w.closing && field.broken) return;
    for(let i=0;i<7;i++){
      const a=field.rotation+i*2*Math.PI/7;
      const x=field.center.x+Math.cos(a)*field.radius,y=field.center.y+Math.sin(a)*field.radius;
      const lit=i===0 && !field.broken && field.hp>0 && now>=field.opens && now<field.closes;
      const color=lit?0xffe8a5:0xa49bc9, size=lit?10:3;
      const paint=fieldPaintFor(g);
      paint.stamp('star',x,y,size*2.6,size*2.6,0,lit?1:.72,color);
      if(lit)for(let life=0;life<field.hp;life++)paint.stamp('chips',x+(life-(field.hp-1)/2)*6,y-17,5,5,0,1);

    }
  }
  if (w.transit?.harmless) {
    for(let i=1;i<6;i++){
      const f=i/6;
      fieldPaintFor(g).stamp('hoof',w.x+(w.transit.to.x-w.x)*f,w.y+(w.transit.to.y-w.y)*f,7,6,w.angle,.45,0xa3c6d2);
    }
    return;
  }
  const scar=w.scar;
  if (scar && now>=scar.createdAt && now<scar.lightsAt) {
    if (scar.kind==='line') {
      const dx=Math.cos(scar.angle),dy=Math.sin(scar.angle);
      for (let i=0;i<6;i++) {
        const start=scar.radius*i/6,end=start+scar.radius*.085;
        const mid=(start+end)/2;
        fieldPaintFor(g).stamp('furrow',scar.x+dx*mid,scar.y+dy*mid,end-start,6,scar.angle,.58,0x7c9993);
      }
    }
    else arcMarks(g,scar.x,scar.y,scar.radius,scar.angle-Math.PI/3,Math.PI*2/3,9,.46,2,0x638986,.6);
    if (w.retracesScar) return;
  }
  if (!w.resolved) edgeNotches(accentLayer(g,accentDepth),w,w.retracesScar?0x9ffff0:0xffdeb0,.90);
  const warming = w.retracesScar ? 0xabfff1 : progress>.72 ? 0xffc384 : 0xff9c65;
  const lanes = w.lanes ?? 1;
  if (!w.resolved) {
    const amount = .66+progress*.31;
    if (w.kind==='line') {
      for (let i=0;i<lanes;i++) drawLane(g,w,w.angle+(i-(lanes-1)/2)*(w.spread??0),warming,amount);
    } else drawGroundMarks(g,w,warming,amount,progress);
    return;
  }
  const age = Math.max(0,now-w.endsAt) / .32;
  const {x,y,radius,angle} = w;
  const ink = mythicBoss(id)?.ink ?? (w.mythic==='ghost'?0x84d9c8:0xe5c285);
  const light = w.mythic==='ghost' ? 0xd4f4ec : 0xfff0c9;
  if (w.kind==='line') {
    for (let i=0;i<lanes;i++) {
      const heading = angle+(i-(lanes-1)/2)*(w.spread??0);
      drawBossImpact(g,{kind:'lane',x,y,angle:heading,len:radius,width:(w.halfWidth??25)*2},ink,light,age);
    }
  } else if (w.kind==='sweep') drawBossImpact(g,{kind:'sector',x,y,r:radius,angle,arc:Math.PI*2/3},ink,light,age);
  else {
    drawBossImpact(g,{kind:'circle',x,y,r:radius,inner:w.innerRadius},ink,light,age);
    if (w.kind==='circle'&&(id==='ghost_zhangjiao'||id==='divine_zhugeliang')) drawSkyImpact(g,w,id,ink,age);
  }
}
