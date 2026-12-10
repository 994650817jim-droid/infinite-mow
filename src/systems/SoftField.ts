import type Phaser from 'phaser';
import { FIELD_PAINT } from '../ui/FieldPaint';

export function softField(scene: Phaser.Scene,x:number,y:number,r:number,color:number,alpha=.5,depth=19):Phaser.GameObjects.Image{
  return scene.add.image(x,y,FIELD_PAINT,'ring').setDisplaySize(r*2.08,r*1.7)
    .setTint(color).setAlpha(alpha).setDepth(depth);
}
