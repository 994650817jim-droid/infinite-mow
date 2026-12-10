import {chapterRoster,chapterCaption,chapterOpponent} from '../ui/ChapterRoster';
import {isEnglish} from '../i18n/language';
import { sortieBlocked } from '../ui/SortieGuard';
import {playMenuMusic,menuMusic} from '../systems/Music';
import {startCityAmbient} from '../systems/ContentSfx';
import {uiSfx} from '../systems/Sfx';
import {takeDirectDepart} from '../systems/DirectDepart';
import {defaultHero} from '../systems/RosterStore';
import Phaser from 'phaser';
import {HANZHONG_STAGES,HANZHONG_SHEETS,hanzhongTexture,type HanzhongStage} from '../data/hanzhongChapter';
import {arcUnlocked,arcStageUnlocked,arcStagePlayable,arcStages,loadWorld,alertLossWarning} from '../world/WorldStore';
const hanzhongOpen=()=>arcUnlocked('hanzhong'),stageOpen=(n:number)=>arcStagePlayable('hanzhong',n),stageDone=(n:number)=>arcStages('hanzhong')>=n;
import {isChapterTestRun} from '../systems/ChapterProgress';
import {CHARACTERS,type CharacterId} from '../data/characters';
import {worldText,W,H} from '../world/WorldUI';
import {TITLE_FONT} from '../config';
import { loadBossSheet } from '../systems/ArtStyle';
import {storyScroll} from '../ui/StoryScroll';
import {IS_DESKTOP} from '../config';
/** 章头剧情卷轴只看一次（开发期不做存档迁移）。 */
const OPEN_KEY='im_story_hanzhong_open_v1';
type StageCard={bg:Phaser.GameObjects.Rectangle;strip:Phaser.GameObjects.Rectangle;status:Phaser.GameObjects.Text;art:Phaser.GameObjects.Image};
/** 第八章 · 汉中之战 选关（与第三章选关同一布局）。 */
export class HanzhongChapterScene extends Phaser.Scene {
 private selected:HanzhongStage=1;private hero:CharacterId='zhaoyun';private cards:StageCard[]=[];private heroButtons:Phaser.GameObjects.Rectangle[]=[];private deployText!:Phaser.GameObjects.Text;private deployBg!:Phaser.GameObjects.Rectangle;
 constructor(){super('HanzhongChapterScene');}
 preload(){for(const [key,url] of Object.entries(HANZHONG_SHEETS))if(!this.textures.exists(key))loadBossSheet(this.load,key,url);}
 private text(x:number,y:number,s:string,size=16,color='#ded2b9'){return worldText(this,x,y,s,size,color);}
 private action(x:number,y:number,w:number,h:number,label:string,fn:()=>void,primary=false){const bg=this.add.rectangle(x,y,w,h,primary?0x744530:0x241e1a,.96).setStrokeStyle(1,primary?0xc39b61:0x70604b).setInteractive({useHandCursor:true});const t=this.text(x,y,label,primary?22:17,primary?'#ffdf9d':'#d1c2a7').setOrigin(.5);bg.on('pointerover',()=>bg.setFillStyle(primary?0x8b5438:0x3a2c23)).on('pointerout',()=>bg.setFillStyle(primary?0x744530:0x241e1a)).on('pointerdown',()=>bg.setAlpha(bg.getData('locked')?.3:.7)).on('pointerup',()=>{bg.setAlpha(bg.getData('locked')?.35:1);fn();});return{bg,t};}
 create(){playMenuMusic(this, 'map'); startCityAmbient(this, k => uiSfx().play(k), ["amb_wind","amb_wind","amb_horn","amb_drum","amb_flag"]);
  if(!this.registry.get('battleReady')){this.registry.set('pendingWarlord','HanzhongChapterScene');this.registry.set('loadBattle',true);this.scene.start('BootScene');return;}
  this.cards=[];this.heroButtons=[];const desk=W>600,state=loadWorld(),test=isChapterTestRun();this.selected=Math.min(3,state.hanzhongStages+1)as HanzhongStage;{const pick=Number(this.registry.get('worldStagePick'));this.registry.remove('worldStagePick');if([1,2,3].includes(pick)&&(stageOpen(pick)||test))this.selected=pick as HanzhongStage;}
  try{this.hero=defaultHero(localStorage.getItem('im_last_hero'));}catch{this.hero=defaultHero(null);}
  // 2026-11-19 用户「打第三章的时候又出现这个老界面了」：电脑版从天下地图 / 选关 / 战役回顾出征时不显示本页（选将 + 选关），直接以主公打选中的关（DIRECT_DEPART，见 systems/DirectDepart.ts）
  if(takeDirectDepart(this)){this.depart();return;}
  this.cameras.main.setBackgroundColor('#191815');
  // Quiet campaign-map lines and mountain silhouettes, all behind interactive content.
  const g=this.add.graphics();g.fillStyle(0x29261f,.6);for(let i=0;i<8;i++)g.fillTriangle(i*W/6-140,H*.62,i*W/6+80,H*.2+(i%3)*44,i*W/6+290,H*.62);
  g.lineStyle(1,0x8a7049,.09);for(let y=110;y<H;y+=40)g.lineBetween(0,y,W,y-90);g.lineStyle(1,0xa98250,.45).lineBetween(28,desk?113:144,W-28,desk?113:144);
  this.text(30,desk?19:24,'征 战  ·  第 八 章',12,'#b69a6b');chapterCaption(this.text(28,desk?40:49,'汉中之战',desk?35:39,'#e8cf98').setFontFamily(isEnglish()?'Georgia, serif':TITLE_FONT),W-228,desk?43:54);
  chapterCaption(this.text(30,desk?86:106,'益州既定，北取汉中。阳平关、定军山、汉水，与曹操争天下咽喉。',desk?14:17,'#b9ae99'),desk?W-215:W-60,desk?24:37);
  this.action(W-98,desk?48:52,140,40,'返回天下地图',()=>this.scene.start('WorldMapScene')).bg.setName('hanzhong-return');
  if(test)this.text(W-30,desk?91:116,'试炼模式 · 全关可选',11,'#b09573').setOrigin(1,0);
  const cardY=desk?135:166,cw=desk?(W-84)/3:W-56,ch=desk?248:170;
  HANZHONG_STAGES.forEach((d,i)=>{
   const x=desk?28+i*(cw+14):28,y=desk?cardY:cardY+i*(ch+14),open=stageOpen(d.stage)||test;
   const bg=this.add.rectangle(x+cw/2,y+ch/2,cw,ch,0x29231d,.94).setStrokeStyle(1,0x6a5740).setName('hanzhong-stage-'+d.stage).setInteractive({useHandCursor:open});
   const strip=this.add.rectangle(x+2,y+ch/2,3,ch-4,0xc8a468).setOrigin(0,.5);
   this.add.rectangle(x+cw/2,y+ch-22,cw-2,42,0x120f0d,.48);
   this.text(x+17,y+14,'0'+d.stage+'  /  '+d.tag,12,'#b2956d');
   const art=this.add.image(desk?x+cw-76:x+cw-73,desk?y+105:y+76,hanzhongTexture(d.id),0).setDisplaySize(desk?142:126,desk?142:126).setAlpha(open?1:.3);
   chapterCaption(this.text(x+17,desk?y+145:y+47,d.name,desk?26:27,open?'#f0dfbb':'#9c9281'),desk?cw-34:cw-153,desk?35:39);
   chapterCaption(this.text(x+18,desk?y+182:y+88,open?chapterOpponent(d.boss,d.feature):stageDone(d.stage)?d.boss+' · 已平定':'战报未至 · 待前关告捷',desk?13:15,'#baad94'),desk?cw-34:cw-153,desk?40:54);
   const status=this.text(x+cw-16,y+ch-22,'',13).setOrigin(1,.5);
   this.text(x+17,y+ch-22,'8-'+d.stage,13,'#9a8666').setOrigin(0,.5);
   bg.on('pointerover',()=>{if(open)bg.setFillStyle(0x3a2e23);}).on('pointerout',()=>this.refresh()).on('pointerdown',()=>{if(open){this.selected=d.stage;this.refresh();}});
   this.cards.push({bg,strip,status,art});
  });
  const hy=desk?431:787;
  this.text(30,desk?397:735,'出战武将',13,'#b6a07b');this.text(W-30,desk?397:735,'点击更换 · 不影响征程进度',11,'#8f8473').setOrigin(1,0);
  this.heroButtons=chapterRoster('hanzhong',hy,this.hero,this.action.bind(this),id=>{this.hero=id;this.refresh();});
  g.lineStyle(1,0x8b704a,.45).lineBetween(28,desk?466:838,W-28,desk?466:838);
  const a=this.action(desk?W-178:W/2,desk?503:885,desk?300:W-56,desk?50:62,'',()=>this.depart(),true);this.deployBg=a.bg.setName('hanzhong-deploy');this.deployText=a.t;
  {const warn=isChapterTestRun()?'':alertLossWarning();if(warn)this.text(desk?W-178:W/2,desk?459:826,warn,desk?11:12,'#ff8a70').setOrigin(.5).setName('chapter-alert-warning');}
  if(desk)this.text(30,488,'军旗所向 · 率众再征',15,'#b8a17d');
  this.text(desk?30:W/2,desk?512:934,'关间可休整 · 成长与部队随军继承',11,'#8f8473').setOrigin(desk?0:.5,0);this.refresh();
  let seen=true;try{seen=localStorage.getItem(OPEN_KEY)==='1';}catch{}
  if(!seen)this.openStory();
 }
 /** 第八章开篇：法正献策取汉中；交代「夺高地」玩法与定军山黄忠。 */
 openStory(){const lord=CHARACTERS.find(c=>c.id===this.hero)?.name??'主公';
  storyScroll(this,W,H,IS_DESKTOP,{name:'story-hanzhong-open',confirmName:'story-hanzhong-open-confirm',kicker:'第八章 · 汉中之战',title:'北取汉中',
   lines:[{text:'建安二十三年，益州既定。北面汉中为曹操所据，夏侯渊、张郃屯兵阳平关，扼住益州咽喉。'},
    {who:'法正',text:(this.hero==='liubei'?'主公':'将军')+'，曹操留夏侯渊、张郃守汉中，自引大军回邺，此天以汉中与我也。只要抢住山头，居高临下，必能破之。'},
    {text:'本章「夺高地」：站上山头读条占领，伤害、射程提高；敌军会来反夺。定军山上，若老将黄忠随军，夏侯渊难逃一刀。'},
    {who:lord,text:'先破阳平关，再上定军山。'}],
   reward:'本章玩法：夺高地',confirm:'出征汉中',background:'rest_camp',onDone:()=>{try{localStorage.setItem(OPEN_KEY,'1');}catch{}}});}
 private depart(){if(sortieBlocked(this,()=>this.depart()))return; /* 出征确认：会让告急城池失守时先问（ui/SortieGuard） */if(!stageOpen(this.selected)&&!isChapterTestRun())return;if(!isChapterTestRun())try{localStorage.setItem('im_last_hero',this.hero);}catch{}this.registry.remove('campaignTransfer');this.registry.remove('hanzhongTransfer');this.registry.set('hanzhongStage',this.selected);this.registry.set('runConfig',{character:this.hero,thirdStage:this.selected});this.scene.start('HanzhongGameScene');}
 private refresh(){const save=loadWorld(),test=isChapterTestRun();this.cards.forEach((c,i)=>{const open=stageOpen(i+1)||test,chosen=this.selected===i+1;c.bg.setFillStyle(chosen?0x413020:0x29231d).setStrokeStyle(chosen?2:1,chosen?0xd7b778:0x65543f);c.strip.setVisible(chosen);c.status.setText(save.hanzhongStages>=i+1?'✓ 已告捷':!open?!hanzhongOpen()?'锁定 · 入蜀告捷':'锁定 · 完成前关':chosen?'◆ 当前出征':'可出征').setColor(chosen?'#f0ce8f':'#a99c86');});this.heroButtons.forEach((h,i)=>h.setFillStyle(CHARACTERS[i].id===this.hero?0x51402b:0x241e1a).setStrokeStyle(1,CHARACTERS[i].id===this.hero?0xd7b778:0x70604b).setAlpha(h.getData('locked')?.35:1));this.deployText.setText('出征  ·  '+HANZHONG_STAGES[this.selected-1].name);}
}
