interface ArmyCount {count:number; dead:number; recruited:number}
interface JournalPage {title:string;lines:string[]}
export class CampaignJournal {
  private readonly picks:string[]=[];
  private readonly encounters:string[]=[];
  private boss?:ArmyCount;
  private startingDead:number;
  constructor(startingDead:number){this.startingDead=startingDead;}
  add(kind:'pick'|'decision',text:string):void {
    if (!text.trim()) return;
    const list=kind==='pick'?this.picks:this.encounters;
    list.push(text);
    if(list.length>32)list.shift();
  }
  markBoss(army:ArmyCount):void {
    this.boss??={count:army.count,dead:army.dead,recruited:army.recruited};
  }
  pages(army:ArmyCount,victory:boolean):JournalPage[] {
    const end=this.boss??army;
    const lines=[`本关阵亡 ${Math.max(0,end.dead-this.startingDead)} 人`];
    if(this.boss) lines.push(`斩将时存活 ${end.count} 人`,`战后新募 ${Math.max(0,army.recruited-end.recruited)} 人`);
    else lines.push(`现存部曲 ${army.count} 人`);
    if(!victory&&!this.boss&&this.encounters.length)lines.push('末次军情 · '+this.encounters[this.encounters.length-1]);
    return [{title:'本关选策',lines:[...this.picks]}, {title:'军情得失',lines:[...this.encounters]}, {title:'部曲战况',lines}];
  }
}
