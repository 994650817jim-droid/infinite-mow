import Phaser from 'phaser';
import { GAME_WIDTH as W, GAME_HEIGHT as H, FONT, HEADING_FONT } from '../config';
import { lqPanel, lqDivider } from './LacquerKit';
import type { CampaignJournal } from '../data/campaignJournal';

export function openCampaignJournal(scene:Phaser.Scene,pages:ReturnType<CampaignJournal['pages']>):void {
  const existing=scene.children.getByName('campaign-journal');
  if(existing)return;
  const root=scene.add.container(0,0).setScrollFactor(0).setDepth(100000).setName('campaign-journal');
  const width=Math.min(580,W-32),height=Math.min(430,H-64),x=(W-width)/2,y=(H-height)/2;
  root.add(scene.add.rectangle(0,0,W,H,0x110d09,.78).setOrigin(0).setInteractive());
  const ink=scene.add.graphics();
  lqPanel(ink,x,y,width,height);lqDivider(ink,W/2,y+98,width/2-20);root.add(ink);
  const label=(px:number,py:number,s:string,size:number,color='#e4d5ba')=>{
    const t=scene.add.text(px,py,s,{fontFamily:FONT,fontSize:size+'px',resolution:2,color});
    root.add(t);return t;
  };
  label(x+20,y+16,'本关战报',22).setFontFamily(HEADING_FONT);
  const close=label(x+width-65,y+12,'返回',17).setPadding(6,7).setInteractive({useHandCursor:true});
  close.on('pointerup',()=>root.destroy());
  const tabs=pages.map((p,i)=>label(x+16+i*(width-32)/3,y+55,p.title,16).setPadding(6,6).setInteractive({useHandCursor:true}));
  const body=label(x+24,y+112,'',17).setWordWrapWidth(width-48,true).setLineSpacing(5);
  const prev=label(x+18,y+height-46,'上一页',16).setPadding(6,5).setInteractive({useHandCursor:true});
  const next=label(x+width-88,y+height-46,'下一页',16).setPadding(6,5).setInteractive({useHandCursor:true});
  let active=0,offset=0,chunk=1;
  const render=()=>{
    const {lines}=pages[active];
    let out='';chunk=0;
    for(const line of lines.slice(offset)){
      const candidate=out?out+'\n'+line:line;
      body.setText(candidate);
      if(out&&body.height>height-176)break;
      out=candidate;chunk++;
    }
    body.setText(out||['本关尚无选牌记录','本关尚无军情结果','暂无部曲记录'][active]);
    tabs.forEach((t,i)=>t.setColor(i===active?'#ffdc93':'#ad9d83'));
    prev.setVisible(offset>0);next.setVisible(offset+chunk<lines.length);
  };
  const history:number[]=[];
  tabs.forEach((t,i)=>t.on('pointerup',()=>{active=i;offset=0;history.length=0;render();}));
  prev.on('pointerup',()=>{offset=history.pop()??0;render();});
  next.on('pointerup',()=>{history.push(offset);offset+=Math.max(1,chunk);render();});
  render();
}
