import type Phaser from 'phaser';
import { CHARACTERS, type CharacterId } from '../data/characters';
import { heroOwned, LOCKED_HINT } from '../systems/RosterStore';
import { isEnglish, translate } from '../i18n/language';
import { GAME_WIDTH as W } from '../config';

type Button = {bg: Phaser.GameObjects.Rectangle; t: Phaser.GameObjects.Text};
type Action = (x:number,y:number,w:number,h:number,label:string,press:()=>void)=>Button;

/** Chapter screens retain an entry for every hero so existing ownership and
 * selection highlighting keep using the original roster order. */
export function chapterRoster(prefix:string,y:number,selected:CharacterId,action:Action,pick:(id:CharacterId)=>void) {
  const desk=W>600, paged=isEnglish(), height=desk?42:55;
  const perPage=paged?(desk?6:3):CHARACTERS.length;
  const gap=paged?8:5, margin=paged?80:28;
  const width=paged?(W-2*margin-(perPage-1)*gap)/perPage:(W-50-gap*perPage)/perPage;
  const entries=CHARACTERS.map((c,i)=>{
    const col=i%perPage;
    const b=action(margin+col*(width+gap)+width/2,y,width,height,c.name,()=>{
      if(heroOwned(c.id))pick(c.id);
    });
    b.bg.setName(prefix+'-hero-'+c.id);
    b.t.setName(prefix+'-name-'+c.id);
    if(!heroOwned(c.id)){b.bg.setAlpha(.35).setData('locked',LOCKED_HINT);b.t.setAlpha(paged?.55:.35);}
    if(paged&&b.t.width>width-12)b.t.setWordWrapWidth(width-12,true).setAlign('center').setFontSize(15);
    return b;
  });
  if(paged){
    let page=Math.floor(Math.max(0,CHARACTERS.findIndex(c=>c.id===selected))/perPage);
    const pages=Math.ceil(entries.length/perPage);
    const previous=action(49,y,46,height,'‹',()=>show(page-1));
    const next=action(W-49,y,46,height,'›',()=>show(page+1));
    previous.bg.setName('chapter-roster-prev');next.bg.setName('chapter-roster-next');
    function show(nextPage:number){
      page=Math.max(0,Math.min(pages-1,nextPage));
      entries.forEach(({bg,t},i)=>{
        const visible=Math.floor(i/perPage)===page;
        bg.setVisible(visible);t.setVisible(visible);
      });
      for(const [b,enabled] of [[previous,page>0],[next,page<pages-1]] as const){
        if(b.bg.input)b.bg.input.enabled=enabled;
        b.bg.setAlpha(enabled?1:.35);b.t.setAlpha(enabled?1:.35);
      }
    }
    show(page);
  }
  return entries.map(entry=>entry.bg);
}

export function chapterOpponent(boss:string,feature:string){
  return translate(boss)+' · '+translate(feature);
}

export function chapterCaption(label:Phaser.GameObjects.Text,width:number,maxHeight:number){
  if(!isEnglish())return label;
  label.setWordWrapWidth(width,true);
  const initial=parseInt(String(label.style.fontSize),10);
  for(let size=initial-1;label.height>maxHeight&&size>=13;size--)label.setFontSize(size);
  return label;
}
