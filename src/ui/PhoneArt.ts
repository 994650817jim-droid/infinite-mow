import Phaser from 'phaser';
import { HEADING_FONT, TITLE_FONT } from '../config';
import { CHARACTERS } from '../data/characters';
import { weaponName } from '../data/upgrades';
import { isEnglish, translate } from '../i18n/language';
import { MEDAL_CROP } from './HeroMedal';
import type { HeroWarCard } from './HeroWarCard';

// These textures are shared by scenes. All artwork is drawn once at UI resolution.
function texture(scene: Phaser.Scene, key: string, width: number, height: number,
  paint: (c: CanvasRenderingContext2D) => void): string {
  if (!scene.textures.exists(key)) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    paint(canvas.getContext('2d')!);
    scene.textures.addCanvas(key, canvas);
  }
  return key;
}

export function goldRule(g: Phaser.GameObjects.Graphics, x: number, y: number, half: number): void {
  for (const side of [-1, 1]) {
    const line = (a: number, b: number, opacity: number) =>
      g.lineStyle(1, 0xeac27d, opacity).lineBetween(x + side*a, y, x + side*b, y);
    line(10, half * .66, .84);
    line(half * .66, half, .4);
    g.fillStyle(0xecc689, .95).fillCircle(x + side * half, y, 1.8);
  }
  g.fillStyle(0xffdf9c, 1).fillTriangle(x-5,y,x,y-4,x+5,y).fillTriangle(x-5,y,x,y+4,x+5,y);
}

/** Use the existing full-colour character art, keeping each hero's eyes at the same height. */
export class PhoneHero {
  private image: Phaser.GameObjects.Image;
  private name: Phaser.GameObjects.Text;
  private weapon: Phaser.GameObjects.Text;
  private root: Phaser.GameObjects.Container;
  constructor(private scene: Phaser.Scene, private card: HeroWarCard) {
    this.root = scene.add.container(0,0).setName('phone-hero');
    const haze = texture(scene, 'phone-sunset', 480, 400, ctx => {
      const light = ctx.createRadialGradient(240,190,8,240,190,225);
      light.addColorStop(0,'#ffe4aece'); light.addColorStop(.48,'#f1ac534c'); light.addColorStop(1,'#b3491300');
      ctx.fillStyle=light; ctx.fillRect(0,0,480,400);
    });
    this.image=scene.add.image(230,122,'__WHITE').setVisible(false).setName('phone-hero-art');
    const wash = texture(scene,'phone-ink-fade',256,160,ctx=>{
      const fade=ctx.createLinearGradient(0,0,0,160);
      fade.addColorStop(0,'#0b080500'); fade.addColorStop(.46,'#110e0cc9'); fade.addColorStop(1,'#090707fc');
      ctx.fillStyle=fade; ctx.fillRect(0,0,256,160);
      ctx.globalCompositeOperation='destination-in';
      const edge=ctx.createLinearGradient(0,0,256,0);
      edge.addColorStop(0,'#000'); edge.addColorStop(.72,'#000'); edge.addColorStop(1,'#0000');
      ctx.fillStyle=edge; ctx.fillRect(0,0,256,160);
    });
    const type = (y:number, size:number, family:string, color:string) =>
      scene.add.text(230,y,'',{fontSize:size+'px',fontFamily:family,color,resolution:2})
        .setOrigin(.5).setStroke('#170e09',3).setShadow(0,2,'#000',5,true,true);
    this.name=type(379,isEnglish()?37:46,TITLE_FONT,'#ffedbd').setLetterSpacing(isEnglish()?1:6);
    this.weapon=type(429,19,HEADING_FONT,'#f2d5a1').setLetterSpacing(isEnglish()?0:2);
    const rule=scene.add.graphics();
    goldRule(rule,230,408,123);
    const hit=scene.add.zone(230,266,365,365).setInteractive().setName('phone-hero-details');
    this.root.add([scene.add.image(230,194,haze),this.image,
      scene.add.image(0,540,wash).setOrigin(0,1).setDisplaySize(590,242),this.name,rule,this.weapon,hit]);
    hit.on('pointerup',()=>this.showCard(true));
    card.hit.on('pointerup',()=>this.showCard(false));
    this.showCard(false);
  }
  private showCard(open: boolean): void {
    this.card.root.setVisible(open);
    this.root.setVisible(!open);
  }
  setHero(index: number): void {
    const hero=CHARACTERS[index], key='epic_hero_'+hero.id;
    this.name.setText(translate(hero.name)).setScale(1);
    if (this.name.width>365) this.name.setScale(365/this.name.width);
    this.weapon.setText(translate(weaponName(hero.startWeapon,hero.id))).setScale(1);
    if(this.weapon.width>365)this.weapon.setScale(365/this.weapon.width);
    if (!this.scene.textures.exists(key)) { this.showCard(true); return; }
    if (this.image.texture.key===key) return;
    const crop=MEDAL_CROP[hero.id] ?? {cx:.5,cy:.14,side:.19};
    this.image.setTexture(key).setOrigin(crop.cx,crop.cy).setVisible(true);
    this.image.setScale(Math.min(560/this.image.width, 144/(crop.side*this.image.height)));
    this.showCard(false);
    this.scene.tweens.killTweensOf(this.image);
    this.image.setAlpha(.2);
    this.scene.tweens.add({targets:this.image,alpha:1,duration:230,ease:'Quad.easeOut'});
  }
}

// Five gold line pictograms: bamboo slips, open book, scroll, cog and linked allies.
const glyphs: Record<string,string> = {
  'home-saves':'M-12 -11H12V12H-12Z M-6 -11V12 M0 -11V12 M6 -11V12 M-15 -6H15 M-15 7H15',
  'home-codex':'M0 -8Q-8 -13 -15 -10V10Q-8 7 0 12Q8 7 15 10V-10Q8 -13 0 -8V12 M-11 -4L-5 -3 M5 -3L11 -4 M-11 1L-5 2 M5 2L11 1',
  'home-review':'M-10 -12H12Q16 -10 13 -6H9 M10 -11V10Q10 14 6 13H-12 M-10 -12V7 M-14 7H5Q4 13 8 13 M-14 7Q-16 13 -12 13 M-5 -6H5 M-5 -1H4',
  'home-settings':'M-3 -15H3L4 -11L8 -9L12 -10L15 -5L12 -2V2L15 5L12 10L8 9L4 11L3 15H-3L-4 11L-8 9L-12 10L-15 5L-12 2V-2L-15 -5L-12 -10L-8 -9L-4 -11Z M-5 0A5 5 0 1 0 5 0A5 5 0 1 0 -5 0Z',
  'home-coop':'M-5 0A6 6 0 1 0 -5 -12A6 6 0 1 0 -5 0 M-16 12Q-14 -2 -5 2Q4 2 6 12Z M5 -11A5 5 0 1 1 6 -1 M8 2Q15 3 16 11H10',
};

export function phoneIcon(scene: Phaser.Scene, name: string, fallback: string): string {
  if(!glyphs[name])return fallback;
  return texture(scene,'phone-icon-'+name,108,108,c=>{
    c.translate(54,54); c.scale(2,2);
    const gold=c.createLinearGradient(0,-24,0,24);
    gold.addColorStop(0,'#ffedba');gold.addColorStop(.62,'#e8c17d');gold.addColorStop(1,'#a37639');
    c.fillStyle='#1b130ced';c.strokeStyle=gold;c.lineWidth=1.4;
    c.beginPath();c.arc(0,0,23,0,Math.PI*2);c.fill();c.stroke();
    c.lineWidth=2;c.lineJoin='round';c.lineCap='round';c.stroke(new Path2D(glyphs[name]));
    c.fillStyle='#ffda98';
    for (const x of [-23,23]) { c.beginPath();c.arc(x,0,2,0,Math.PI*2);c.fill(); }
  });
}
