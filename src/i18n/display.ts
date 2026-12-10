import Phaser from 'phaser';
import {isEnglish,translate} from './language';

/** Localize before Phaser measures, wraps and paints. Keep .text in the source
 * language for existing game code which appends to or inspects that property. */
export function installEnglishDisplay():void {
  if(!isEnglish())return;
  const proto=Phaser.GameObjects.Text.prototype;
  const draw=proto.updateText;
  proto.updateText=function(){
    const internal=this as unknown as {_text?:string};
    const original=internal._text;
    if(typeof original!=='string')return draw.call(this);
    internal._text=translate(original);
    try { return draw.call(this); } finally { internal._text=original; }
  };
}
