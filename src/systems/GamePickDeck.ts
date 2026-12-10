import type { UpgradeOption } from '../types';
import { intelRandom } from '../data/campaignIntel';

/** 只属于本场战斗。奖励来源独立编号，重新推进一场已回滚战斗时自然重建。 */
export class GamePickDeck {
  private sources = new Map<string,number>();
  private queue: string[] = [];
  private issued=new Set<string>();
  private cards?: UpgradeOption[];
  private revision=0;
  private claimed = new Set<string>();
  private serial=0;
  readonly history: {node:string; revision:number; cards:string[]; chosen?:string}[] = [];
  constructor(readonly seed:number) {}
  enqueue(source:string,count=1,first?:number) {
    for(let i=0;i<count;i++){
      const seq=first===undefined ? (this.sources.get(source) ?? 0)+1 : first+i;
      const node=source+'/'+seq;
      if(this.issued.has(node))continue;
      this.issued.add(node);this.sources.set(source,seq);this.queue.push(node);
    }
  }
  get node() { return this.queue[0]; }
  get open() { return !!this.cards; }

  private generate(make:(random:()=>number)=>UpgradeOption[]) {
    const random=intelRandom(this.seed,'cards/'+this.node+'/'+this.serial++);
    return make(random).filter(c=>!this.claimed.has(c.id));
  }
  private show(cards:UpgradeOption[]){
    this.cards=cards;this.history.push({node:this.node,revision:this.revision,cards:cards.map(c=>c.id)});
    return cards;
  }
  openCards(make:(random:()=>number)=>UpgradeOption[]) {
    if(!this.node)this.enqueue('军略补选');
    return this.cards ?? this.show(this.generate(make));
  }
  reroll(make:(random:()=>number)=>UpgradeOption[]) {
    const before=this.cards;
    if(!before?.length)return;
    const key=(cards:UpgradeOption[])=>cards.map(c=>c.id).sort().join('|');
    for(let i=0;i<12;i++){
      const next=this.generate(make).slice(0,before.length);
      if(next.length && key(next)!==key(before)){this.revision++;return this.show(next);}
    }
  }
  claim(card:UpgradeOption) {
    if (!this.cards?.includes(card) || this.claimed.has(card.id) || card.available?.()===false) return false;
    this.claimed.add(card.id);
    this.history.push({node:this.node,revision:this.revision,cards:this.cards.map(c=>c.id),chosen:card.id});
    return true;
  }
  remaining() {
    this.cards=(this.cards ?? []).filter(c=>!this.claimed.has(c.id) && c.available?.()!==false);
    return this.cards;
  }
  deferSource(source:string):number {
    const prefix=source+'/';if(!this.node?.startsWith(prefix))return 0;
    let count=0;
    for(let i=this.queue.length-1;i>=0;i--)if(this.queue[i].startsWith(prefix)){this.queue.splice(i,1);count++;}
    this.cards=undefined;this.claimed.clear();this.revision=0;this.serial=0;
    return count;
  }
  finish() { this.queue.shift();this.cards=undefined;this.claimed.clear();this.revision=0;this.serial=0; }
}
