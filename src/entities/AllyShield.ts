import type Phaser from 'phaser';
import { isV2Texture } from '../systems/ArtStyle';
import { FIELD_PAINT } from '../ui/FieldPaint';
import type { HeldShieldFace } from '../rules/formationShield';
import { visualTextureKey } from '../systems/ReadableTextures';

/** Preserve all foot and weapon cels. On front/back views the unoccupied arm supplies
 * the sleeve behind the detached shield. Side views use the blade-side row and its mirror. */
export function guardBodySheet(scene:Phaser.Scene,sheet:string):string {
  const base=visualTextureKey(scene,sheet);
  if(!isV2Texture(sheet))return base;
  const key=base+'-guard-body';
  if(scene.textures.exists(key))return key;
  const original=scene.textures.get(base),source=original.getSourceImage() as HTMLImageElement;
  const texture=scene.textures.createCanvas(key,source.width,source.height);
  if(!texture)return base;
  const c=source.width/4,ctx=texture.context;
  ctx.drawImage(source,0,0);
  for(let col=0;col<4;col++){
    for(const row of [0,3]){
      const x=col*c,y=row*c;
      ctx.save();ctx.translate(x,y);ctx.scale(c,c);
      const front=row===0,axis=front?.525:.5;
      ctx.beginPath();ctx.rect(front?axis:0,.295,front?1-axis:axis,.45);ctx.clip();
      ctx.clearRect(0,0,1,1);
      ctx.translate(axis*2,0);ctx.scale(-1,1);
      // Limit the transferred pixels to sleeve and hand; keep the blade on its own side.
      ctx.drawImage(source,x+c*(front?.345:.5),y+c*.295,c*.185,c*.45,front?.345:.5,.295,.185,.45);
      ctx.restore();
    }
  }
  for(const name of original.getFrameNames()){
    const f=original.get(name);
    texture.add(name,0,f.cutX,f.cutY,f.cutWidth,f.cutHeight);
  }
  texture.refresh();
  return key;
}

export function drawHeldShield(image:Phaser.GameObjects.Image,face:HeldShieldFace,depth:number):void {
  image.setVisible(true).setPosition(face.x,face.y).setDisplaySize(face.width,face.height)
    .setRotation((-.06+.12*face.recoil)*face.nx).setFlipX(face.nx>0)
    .setDepth(depth+(face.ny<-.70?-.05:.05));
}

/** Cut the soldier's own shield from the painted side view, once per loaded sheet. */
function shieldArt(scene:Phaser.Scene, heavy:boolean,enemySheet?:string) {
  const sheet=enemySheet??(heavy?'legion_guardian_walk':'shu_swordsman_walk_sheet');
  const key=sheet+'-held-shield';
  if(scene.textures.exists(key))return {key};
  if(isV2Texture(sheet) && scene.textures.exists(sheet)){
    const source=scene.textures.get(sheet).getSourceImage() as HTMLImageElement;
    const cell=source.width/4, k=cell/136;
    const crop=enemySheet ? heavy?{x:46,y:48,w:38,h:55}:{x:57,y:51,w:41,h:49}
      : heavy?{x:38,y:53,w:40,h:55}:{x:62,y:54,w:34,h:37};
    const texture=scene.textures.createCanvas(key,crop.w,crop.h);
    if(texture){
      const ctx=texture.context;
      ctx.save();ctx.beginPath();
      if(enemySheet && heavy)ctx.rect(2,4,crop.w-4,crop.h-6);
      else if(heavy){
        ctx.moveTo(1,11);ctx.lineTo(25,1);ctx.lineTo(37,8);ctx.lineTo(34,32);
        ctx.lineTo(19,54);ctx.lineTo(9,45);ctx.closePath();
      }else ctx.ellipse(crop.w/2,crop.h/2,crop.w*.46,crop.h*.46,-.15,0,Math.PI*2);
      ctx.clip();
      ctx.drawImage(source,crop.x*k,cell+crop.y*k,crop.w*k,crop.h*k,0,0,crop.w,crop.h);
      ctx.restore();texture.refresh();
      return {key};
    }
  }
  if(heavy){
    const key='formation-heavy-shield';
    if(!scene.textures.exists(key)){
      const tex=scene.textures.createCanvas(key,38,52);
      if(tex){
        const c=tex.context;
        c.beginPath();c.moveTo(3,8);c.lineTo(19,2);c.lineTo(35,8);c.lineTo(31,35);
        c.lineTo(19,50);c.lineTo(7,35);c.closePath();c.fillStyle='#395448';c.fill();
        c.lineWidth=3;c.strokeStyle='#aa8b63';c.stroke();c.clip();
        c.fillStyle='#293f35';for(const x of [9,18,27])c.fillRect(x,2,2,44);
        c.fillStyle='#bca47f';c.beginPath();c.arc(19,22,5,0,Math.PI*2);c.fill();
        tex.refresh();
      }
    }
    if(scene.textures.exists(key))return {key};
  }
  return {key:FIELD_PAINT,frame:'shield'};
}

export function heldShield(scene:Phaser.Scene, heavy:boolean, existing?:Phaser.GameObjects.Image,enemySheet?:string) {
  const {key,frame}=shieldArt(scene,heavy,enemySheet);
  if(!existing)return scene.add.image(0,0,key,frame);
  return existing.texture.key===key?existing:existing.setTexture(key,frame);
}
