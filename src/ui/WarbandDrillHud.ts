import './warbandDrill.css';
import {translate} from '../i18n/language';
export type DrillCommand = 'shield'|'loose'|'charge'|'recall';
export interface DrillAction { key:string; label:string }
export class WarbandDrillHud {
  private root=document.createElement('aside');
  private line=document.createElement('div');
  private caption=document.createElement('div');
  private bar=document.createElement('div');
  private choices=document.createElement('section');
  private readonly choiceKey=(event:KeyboardEvent)=>{
    if(this.choices.hidden || event.altKey || event.ctrlKey || event.metaKey)return;
    const buttons=Array.from(this.choices.querySelectorAll('button'));
    const selected=buttons.indexOf(document.activeElement as HTMLButtonElement);
    if(event.key==='Tab'||event.key==='ArrowRight'||event.key==='ArrowLeft'){
      const step=event.shiftKey||event.key==='ArrowLeft'?-1:1;
      buttons[(selected+step+buttons.length)%buttons.length]?.focus();
    }else if(/^[1-4]$/.test(event.key)){
      if(!event.repeat)buttons[Number(event.key)-1]?.click();
    }else if((event.key==='Enter'||event.code==='Space')&&selected>=0){
      if(!event.repeat)buttons[selected].click();
    }else return;
    event.preventDefault();event.stopImmediatePropagation();
  };
  constructor(command:(s:DrillCommand)=>void,exit:()=>void){
    this.root.dataset.warband='';this.root.setAttribute('aria-label',translate('战团军令'));
    this.bar.className='wb-orders';this.line.className='wb-roster';this.caption.className='wb-caption';
    const top=document.createElement('header');const name=document.createElement('strong');name.textContent=translate('军阵演武');
    top.append(name,this.button('归营',exit));
    for(const [key,label] of Object.entries({shield:'盾阵',loose:'散阵',charge:'出击',recall:'撤回'})){
      const btn=this.button(label,()=>command(key as DrillCommand));btn.dataset.command=key;this.bar.append(btn);
      btn.title=translate(({shield:'盾兵在前，结阵缓行',loose:'散开间距，灵活行军',charge:'脱离阵位，向附近敌军出击',recall:'停止追击，返回主将身边'} as const)[key as DrillCommand]);
    }
    this.choices.hidden=true;this.root.append(top,this.line,this.caption,this.bar,this.choices);
    this.root.addEventListener('pointerdown',e=>e.stopPropagation());document.body.append(this.root);
    window.addEventListener('keydown',this.choiceKey,true);
  }
  private button(label:string,click:()=>void){
    const b=document.createElement('button');b.type='button';b.textContent=translate(label);b.onclick=click;return b;
  }
  paint(roster:string,hint:string,shape:string,order:string,enabled:boolean){
    const units=translate(roster), orderHint=translate(hint);
    if(this.line.textContent!==units)this.line.textContent=units;
    if(this.caption.textContent!==orderHint)this.caption.textContent=orderHint;
    for(const b of this.bar.querySelectorAll('button')){
      const k=b.dataset.command;b.disabled=!enabled;b.setAttribute('aria-pressed',String(k===shape||k===order));
    }
  }
  offer(title:string,group:string,options:DrillAction[],select:(s:string)=>void){
    this.choices.replaceChildren();const heading=document.createElement('b');heading.textContent=translate(title);this.choices.append(heading);
    for(const o of options){const btn=this.button(o.label,()=>select(o.key));btn.dataset[group]=o.key;this.choices.append(btn);}
    this.choices.hidden=false;
    this.choices.querySelector('button')?.focus({preventScroll:true});
  }
  close(){this.choices.hidden=true;this.choices.replaceChildren();}
  destroy(){window.removeEventListener('keydown',this.choiceKey,true);this.root.remove();}
}
