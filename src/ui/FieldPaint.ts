import type Phaser from 'phaser';

export const FIELD_PAINT='field_paint';
export function loadFieldPaint(scene:Phaser.Scene){
  if(!scene.textures.exists(FIELD_PAINT))scene.load.atlas(FIELD_PAINT,'assets/battle-paint/field.png','assets/battle-paint/field.json');
}
type Motif='arrow'|'hoof'|'standard'|'chips'|'furrow'|'ring'|'slash'|'fire'|'halberd'|'lightning'|'meteor'|'star'|'spear'|'net'|'shield'|'herb'|'spin'|'fan'|'arrowTrack'|'impact';

export function expandingPaint(scene: Phaser.Scene, motif: Motif, x: number, y: number, start: number, end: number, depth: number, duration: number, delay = 0) {
  const image = scene.add.image(x, y, FIELD_PAINT, motif).setDisplaySize(start, start).setDepth(depth);
  scene.tweens.add({targets: image, displayWidth: end, displayHeight: end, alpha: 0, duration, delay, onComplete: () => image.destroy()});
  return image;
}

/** Reuse the painted stamps from the previous draw. Distances are in world pixels. */
export class FieldPaint {
  private images:Phaser.GameObjects.Image[]=[];
  private used=0;
  private layerAlpha=1;
  private layerVisible=true;
  private stampAlpha:number[]=[];
  setOpacity(alpha:number){
    this.layerAlpha=alpha;
    for(let i=0;i<this.used;i++)this.images[i].setAlpha(this.stampAlpha[i]*alpha);
  }
  setShown(visible:boolean){
    this.layerVisible=visible;
    for(let i=0;i<this.used;i++)this.images[i].setVisible(visible);
  }
  constructor(private scene:Phaser.Scene,private depth:number){}
  clear(){
    for(let i=0;i<this.used;i++)this.images[i].setVisible(false);
    this.used=0;
  }
  stamp(frame:Motif,x:number,y:number,w:number,h:number,angle=0,alpha=1,tint=0xffffff){
    if(w<=0 || h<=0 || alpha<=0)return;
    const index=this.used++;
    this.stampAlpha[index]=alpha;
    const image=this.images[index]??(this.images[index]=this.scene.add.image(0,0,FIELD_PAINT,frame).setDepth(this.depth));
    if(image.frame?.name!==frame)image.setFrame(frame);
    image.setPosition(x,y).setRotation(angle).setDisplaySize(w,h)
      .setTint(tint).setAlpha(alpha*this.layerAlpha).setVisible(this.layerVisible);
  }
  arrowLane(x:number,y:number,a:number,length:number,width:number,progress:number){
    const count=Math.max(1,Math.ceil(length/93)),step=length/count;
    for(let i=0;i<count;i++){
      const along=(i+.5)*step;
      this.stamp('arrowTrack',x+Math.cos(a)*along,y+Math.sin(a)*along,step,width,a,.54+.40*progress);
    }
  }
  band(x:number,y:number,outer:number,inner:number,alpha:number,tint=0xffffff){
    const width=outer-inner;
    if(width<=0)return;
    // Radial tips sit on the dangerous side of both edges. Allow for the
    // stamp's corners at the outside radius, even for thin shockwaves.
    const h=Math.min(outer*.18,width*.72),edge=Math.sqrt(outer*outer-h*h/4);
    const mid=(inner+edge)/2;
    for(let i=0;i<16;i++){
      const a=i*Math.PI/8;
      this.stamp('furrow',x+mid*Math.cos(a),y+mid*Math.sin(a),edge-inner,h,a,alpha,tint);
    }
  }
  destroy(){for(const image of this.images)image.destroy();this.images.length=0;this.used=0;}
}

// Older boss controllers share a Graphics layer for several warnings and clear it
// explicitly on interrupt, retreat and cleanup. Keep their painted art on that same lifecycle.
const attached=new WeakMap<Phaser.GameObjects.Graphics,FieldPaint>();
export function fieldPaintFor(layer:Phaser.GameObjects.Graphics):FieldPaint{
  const existing=attached.get(layer);
  if(existing)return existing;
  const paint=new FieldPaint(layer.scene,layer.depth);
  paint.setOpacity(layer.alpha ?? 1);
  paint.setShown(layer.visible ?? true);
  const setAlpha=layer.setAlpha, setVisible=layer.setVisible;
  layer.setAlpha=function(value=1){paint.setOpacity(value);return setAlpha.call(this,value);};
  layer.setVisible=function(value){paint.setShown(value);return setVisible.call(this,value);};
  const clear=layer.clear;
  layer.clear=function(){paint.clear();return clear.call(this);};
  layer.once('destroy',()=>{paint.destroy();attached.delete(layer);});
  attached.set(layer,paint);
  return paint;
}
