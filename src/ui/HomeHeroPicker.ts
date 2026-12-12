import Phaser from 'phaser';
import {canPickLord,heroHired,lordFinal,lordHero,lordRules} from '../systems/RosterStore';
import {worldUnlocked} from '../world/WorldStore';
/** 已归附（可选为主将）但本档还没在招贤馆招为随从（2026-11-20 用户：解锁不等于能跟随）。 */
const needHire=(id:string):boolean=>{try{return heroUnlocked(id)&&worldUnlocked()&&!heroHired(id as Parameters<typeof heroHired>[0]);}catch{return false;}};
import {FONT,HEADING_FONT,TITLE_FONT,GAME_WIDTH as W,GAME_HEIGHT as H,IS_DESKTOP as D,TOUCH_LANDSCAPE as phone} from '../config';
import {goldRule} from './PhoneArt';
import {HeroWarCard} from './HeroWarCard';
import {CHARACTERS} from '../data/characters';
import {homeCommand} from './HomeCommand';
import {lqSkin,lqHitBox} from './LacquerKit';
import {heroUnlocked} from '../systems/HeroUnlocks';
import {LOCKED_HINT,LOCKED_TITLE,LOCKED_HOW} from '../data/heroUnlocks';
import {isEnglish} from '../i18n/language';
/** 每页 4 名武将（电脑一行 4 张、手机 2×2），武将多于 4 名时用 ‹ › 翻页。
 *  2026-11-17 用户「这里ui也需要调整字体美术不统一」（电脑版）：一个大标题（与主页标题同字体同金色）、提示移到标题下（象牙白描边、无暗底、短句）、
 *  页码只写「1 / 3」放在卷轴与按钮之间；字体统一 TITLE / HEADING / FONT 三档，金 #efd399 / 象牙 #e8d8b2，描边 #120904。 */
const GOLD='#efd399',IVORY='#e8d8b2',STROKE='#120904';
const PER=4;
/**
 * 选项（默认 = 战役选将，行为不变）：free = 不看主将规则（名将连战这类不继承战役的模式：已归附 + 开局就有的武将都能选，不弹「定为主将」）；
 * title / okLabel / note = 大标题、确认按钮、标题下那行说明；name = 根容器名。
 */
export interface HeroPickerOpts{route?:{label:()=>string;toggle:()=>void};title?:string;okLabel?:string;free?:boolean;note?:string;name?:string}
export class HomeHeroPicker{
 readonly root:Phaser.GameObjects.Container;private candidate=0;private page=0;private cards:HeroWarCard[]=[];
 /** 显示顺序（CHARACTERS 下标）：已来投的在前、没来投的在后（2026-11-19 武将解锁，systems/HeroUnlocks）。 */
 private order:number[]=CHARACTERS.map((_,i)=>i);private lockTexts:Phaser.GameObjects.Text[]=[];private pageText?:Phaser.GameObjects.Text;private hint?:Phaser.GameObjects.Text;private armed=-1;
 /** 选中卷轴的金边 + 外光（2026-11-21 制作人验收：点了赵云后四张卷轴看起来一样）。 */private selG?:Phaser.GameObjects.Graphics;
 /** 确认按钮文字：从「匡扶汉室」进来是「确认出战」（确认后直接开打），从「更换武将」进来是「选定武将」。 */private okLabel='确认出战';private okButton?:ReturnType<typeof homeCommand>;
 get preview():Phaser.GameObjects.Image{return this.cards[this.candidate].art;}
 private get pages(){return Math.ceil(CHARACTERS.length/PER);}
 constructor(private s:Phaser.Scene,private confirm:(index:number)=>void,private close:()=>void,private opts:HeroPickerOpts={}){
 this.root=s.add.container(0,0).setDepth(300).setVisible(false).setName(opts.name??'hero-picker');this.root.add(s.add.rectangle(W/2,H/2,W,H,0x17130e,1).setInteractive());
 if (phone) {
   const camp = s.textures.exists('epic_bg_huangjin_desktop') ? 'epic_bg_huangjin_desktop' : 'rest_camp';
   if(s.textures.exists(camp)) {
     const field=s.add.image(W/2,H/2,camp).setAlpha(.42);
     field.setScale(Math.max(W/field.width,H/field.height));
     this.root.add(field);
   }
   const frame=s.add.graphics();
   for (let i=0;i<24;i++){
     frame.fillStyle(0x0f0c09,.82*(1-i/24)).fillRect(0,i*6,W,6).fillRect(0,H-(i+1)*6,W,6);
   }
   goldRule(frame,W/2, H-90,170);
   frame.fillStyle(0x1b120d,1).fillRoundedRect(W/2-43,H-106,86,32,9);
   for (const x of [26,W-26]) {
     frame.fillStyle(0x24170e,.88).fillCircle(x,253,21).lineStyle(1.5,0xecc77c,.92).strokeCircle(x,253,21);
   }
   this.root.add(frame);
 }
 const text=(x:number,y:number,value:string,size:number)=>s.add.text(x,y,value,{fontFamily:HEADING_FONT,fontSize:size+'px',color:'#e6c88e',resolution:2}).setOrigin(.5);
 const pad=D?0:Math.max(0,Math.round((H-960)/2));
 if(D)this.root.add(s.add.text(W/2,32,opts.title??'择 一 良 将',{fontFamily:TITLE_FONT,fontSize:isEnglish()?'30px':'36px',color:GOLD,resolution:2}).setOrigin(.5).setLetterSpacing(isEnglish()?0:6).setShadow(0,3,'#130a05',2,true,true).setName('hero-picker-title'));
 else{this.root.add(text(W/2,57+pad,opts.title??'点将 · 义军将录',29));if(!opts.route)this.root.add(text(W/2,99+pad,opts.note??'择一良将，匡扶汉室',13));}
 if(opts.route){
   const route=opts.route;
   const mode=text(D?W-128:W/2,D?38:99+pad,route.label(),D?15:18).setPadding(9,8)
     .setName('challenge-route').setInteractive({useHandCursor:true});
   mode.on('pointerdown',()=>{route.toggle();mode.setText(route.label());});
   this.root.add(mode);
 }
 this.order=CHARACTERS.map((c,i)=>({i,u:heroUnlocked(c.id)})).sort((a,b)=>Number(b.u)-Number(a.u)||a.i-b.i).map(o=>o.i);
 CHARACTERS.forEach((_c,i)=>{const c=CHARACTERS[this.order[i]];const k=i%PER,w=D?198:216,h=330,x=D?W/2+(k-2)*214+8:46+k%2*232,y=D?88+Math.abs(k-1.5)*8:137+pad+Math.floor(k/2)*352;
  const card=new HeroWarCard(s,x,y,w,h);card.root.setData('baseY',y);card.hit.setName('pick-'+c.id).on('pointerdown',()=>{this.candidate=i;this.refreshArt();});card.root.setName('pick-'+c.id).on('pointerdown',()=>{this.candidate=i;this.refreshArt();});{const lt=s.add.text(w/2,h*(isEnglish()?.43:.56),'',{fontFamily:HEADING_FONT,fontSize:(D?15:15)+'px',color:'#f3e0b8',resolution:2,align:'center',wordWrap:{width:w-36,useAdvancedWrap:true}}).setOrigin(.5).setStroke(STROKE,4).setBackgroundColor('rgba(18,9,4,0.72)').setPadding(10,6).setName('pick-lock-'+c.id).setVisible(false);card.root.add(lt);this.lockTexts.push(lt);}this.root.add(card.root);this.cards.push(card);
 });
 this.selG=s.add.graphics().setName('hero-picker-selected');this.root.add(this.selG);
 if(this.pages>1){
  // 翻页：电脑放在卡片两侧，手机放在标题两侧
  const py=D?88+165:99+pad,lx=D?26:58,rx=D?W-26:W-58;
  const arrow=(x:number,label:string,name:string,dir:number)=>{const t=s.add.text(x,py,label,{fontFamily:HEADING_FONT,fontSize:(D?44:34)+'px',color:D?GOLD:'#e6c88e',resolution:2}).setOrigin(.5).setStroke(STROKE,D?4:0).setName(name).setInteractive({useHandCursor:true});lqHitBox(t,phone?52:D?48:64,phone?82:D?52:60);t.on('pointerdown',()=>this.turn(dir));this.root.add(t);};
  arrow(lx,'‹','hero-page-prev',-1);arrow(rx,'›','hero-page-next',1);
  this.pageText=text(W/2,D?H-90:H-142,'',phone?19:D?16:14).setStroke(STROKE,4).setColor(D?GOLD:'#e6c88e').setLetterSpacing(D&&!isEnglish()?3:0);this.root.add(this.pageText);
 }
 // 一屏一个水墨按钮（2026-11-21 制作人验收）：「返回」改漆金小按钮
 const back=s.add.text(D?W/2-150:128,D?H-40:H-82,'返 回',{fontFamily:HEADING_FONT,fontSize:phone?'21px':'17px',color:'#ffe9bd',resolution:2}).setOrigin(.5).setInteractive({useHandCursor:true}).setName('hero-picker-close');lqHitBox(back,phone?148:120,phone?54:40);const backSkin=lqSkin(s,back,back,()=>({w:phone?148:120,h:phone?54:40}),{tone:'quiet'});back.on('pointerdown',()=>this.close());this.root.add([backSkin.gfx,back]);
 const ok=this.okButton=homeCommand(s,D?W/2+105:356,D?H-40:H-82,phone?296:D?260:248,64,'确认出战',true,true,phone?26:undefined);ok.hit.setName('hero-confirm').setData('padDefault',true).on('pointerdown',()=>this.tryConfirm());
 // 提示：电脑放在标题下（象牙白 + 深色描边，不要暗底块，不压卷轴）；手机沿用原位
 this.hint=D?s.add.text(W/2,66,'',{fontFamily:FONT,fontSize:phone?'17px':'15px',color:IVORY,resolution:2}).setOrigin(.5).setStroke(STROKE,4).setShadow(0,1,'#000',2,true,true).setName('hero-locked-hint')
  :text(W/2,H-142-28,'',15).setColor('#ff9a72').setStroke('#120904',4).setBackgroundColor('rgba(18,9,4,0.82)').setPadding(16,5,16,5).setName('hero-locked-hint');this.root.add(this.hint);this.root.add([ok.g,ok.hit,ok.caption]);
 if(isEnglish())this.hint.setAlign('center').setWordWrapWidth(W-(D?140:64),false);
 }
 /** 这名武将能不能选：free（不继承战役的模式）只看是否已归附，否则还要过主将规则。 */
 private canPick(id:string):boolean{return this.opts.free||canPickLord(id as Parameters<typeof canPickLord>[0]);}
 /** 择主公：主公规则生效、且这一下会定下（或改选）主公时，要点两次「确认出战」。 */
 private tryConfirm():void{const c=CHARACTERS[this.order[this.candidate]];if(!c)return;
  if(!heroUnlocked(c.id)){this.hint?.setText(`${c.name} · ${LOCKED_HINT}`).setVisible(true);return;}
  if(!this.canPick(c.id)){this.hint?.setText(this.lockText()).setVisible(true);return;}
  const decides=!this.opts.free&&lordRules()&&(!lordHero()||!lordFinal());
  if(decides&&this.armed!==this.candidate){this.armed=this.candidate;this.hint?.setColor(D?GOLD:'#ffd98a').setText(D?`再点一次「${this.okLabel}」· 定 ${c.name} 为主将，选定后不可更改`:`主将选定后本存档不可更改 · 再点一次「${this.okLabel}」，以 ${c.name} 为主将`).setVisible(true);return;}
  this.armed=-1;this.confirm(this.order[this.candidate]);}
 private lockText():string{const l=lordHero(),n=CHARACTERS.find(c=>c.id===l)?.name??'';return D?`主将 · ${n} · 不可更换（其他武将可招为随行）`:`主将已定为 ${n} · 本存档不可更换（其他武将可在招贤馆招为随行）`;}
 private turn(dir:number){
  this.page=(this.page+dir+this.pages)%this.pages;
  this.candidate=this.page*PER;
  this.armed=-1;
  this.refreshArt();
 }
 /** startAfter：从「匡扶汉室」打开（还没选过将）——确认后直接出征，按钮写「确认出战」；否则只是换将 / 定主公，按钮写「选定武将」。 */
 open(index:number,startAfter=false):void{this.okLabel=this.opts.okLabel??(startAfter?'确认出战':'选定武将');this.order=CHARACTERS.map((c,i)=>({i,u:heroUnlocked(c.id)})).sort((a,b)=>Number(b.u)-Number(a.u)||a.i-b.i).map(o=>o.i); /* 打开时按当前解锁重排 */index=Math.max(0,this.order.indexOf(index));if(!heroUnlocked(CHARACTERS[this.order[index]].id))index=0;this.candidate=index;this.page=Math.floor(index/PER);this.root.setVisible(true);this.refreshArt();}
 refreshArt(_animate=false):void{
  this.cards.forEach((c,i)=>{const on=Math.floor(i/PER)===this.page;c.root.setVisible(on);c.hit.setVisible(on);if(c.hit.input)c.hit.input.enabled=on;if(on){const id=CHARACTERS[this.order[i]].id,locked=!heroUnlocked(id);c.setHero(this.order[i]);c.setSelected(i===this.candidate);const sel=i===this.candidate;c.root.setAlpha(locked?1:!this.canPick(id)?.4:sel?1:phone?.83:isEnglish()?.88:.62).setY((c.root.getData('baseY') as number)-(sel?12:0)); /* 选中的抬起、其余压暗 */
   // 没归附：立绘压成墨色剪影 + 通用提示（用户：不写哪一章来投，只说需劝降招募）
   if(locked)c.art.setTintFill(0x17120c);else c.art.clearTint();this.lockTexts[i]?.setName('pick-lock-'+id).setText(locked?(isEnglish()?LOCKED_TITLE:LOCKED_TITLE+'\n'+LOCKED_HOW):'').setVisible(locked);}});
  if(this.armed!==this.candidate)this.armed=-1;
  const g=this.selG,c=this.cards[this.candidate];g?.clear();
  if(g&&c&&c.root.visible){
    const x=c.root.x,y=c.root.y,w=c.width,h=c.height;
    if(phone){
      g.lineStyle(5,0xd29747,.36).strokeRect(x-4,y-4,w+8,h+8);
      g.lineStyle(1.5,0xffde91,1).strokeRect(x-4,y-4,w+8,h+8);
      for(const dx of [1,-1]) for(const dy of [1,-1]){
        const u=dx===1?x-6:x+w+6,v=dy===1?y-6:y+h+6;
        g.lineStyle(3,0xffedb0).lineBetween(u,v,u+dx*28,v).lineBetween(u,v,u,v+dy*28);
      }
      // A vermilion confirmation seal identifies the selection independently of brightness.
      g.fillStyle(0x8e2515).fillCircle(x+15,y+17,16).lineStyle(2,0xffdc8c).strokeCircle(x+15,y+17,16);
      g.lineStyle(3,0xfff2cd).lineBetween(x+7,y+17,x+13,y+23).lineBetween(x+13,y+23,x+24,y+11);
    } else g.lineStyle(10,0xf0c860,.14).strokeRoundedRect(x-9,y-9,w+18,h+18,14).lineStyle(5,0xf0c860,.22).strokeRoundedRect(x-6,y-6,w+12,h+12,12).lineStyle(2.5,0xf3d48a,.95).strokeRoundedRect(x-3,y-3,w+6,h+6,10);
  }
  const cid=CHARACTERS[this.order[this.candidate]]?.id??'zhaoyun',lock=!this.canPick(cid);
  const canConfirm=heroUnlocked(cid)&&!lock;
  if(this.okButton){
   this.okButton.caption.setText(canConfirm?this.okLabel:heroUnlocked(cid)?'主将已定':'未归附').setAlpha(canConfirm?1:.75);
   this.okButton.g.setAlpha(canConfirm?1:.45);
   if(this.okButton.hit.input)this.okButton.hit.input.enabled=canConfirm;
  }
  if(!heroUnlocked(cid)&&this.armed<0){this.hint?.setVisible(true).setColor(D?IVORY:'#ff9a72').setText(`${CHARACTERS[this.order[this.candidate]].name} · ${LOCKED_HINT}`);this.pageText?.setText(D?`${this.page+1} / ${this.pages}`:`第 ${this.page+1} / ${this.pages} 页 · 共 ${CHARACTERS.length} 将`);return;}if(this.armed<0)this.hint?.setColor(D?IVORY:'#ff9a72').setText(lock?(needHire(cid)?`${CHARACTERS[this.order[this.candidate]].name}已归附 · 随行需往招贤馆招募`:this.lockText()):this.opts.free?(this.opts.note??''):lordRules()&&!lordHero()?(D?'选定即为主将 · 不可更改':'择一良将为主将 · 选定后本存档不可更改'):'');this.hint?.setVisible(!!this.hint.text);
  this.pageText?.setText(D?`${this.page+1} / ${this.pages}`:`第 ${this.page+1} / ${this.pages} 页 · 共 ${CHARACTERS.length} 将`);
 }
}
