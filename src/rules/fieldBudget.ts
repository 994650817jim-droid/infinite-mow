export type FieldOwner = 'fire_bulwark' | 'fire_recall';
type TickBudget = {next:number;end:number;damage:number;collect?:boolean};

/** Fields are supplied newest first, matching MartialFields.update's overlap priority. */
export function remainingFieldDamage(fields:TickBudget[], now:number, available:number):number {
  const ticks:{time:number;damage:number}[]=[];
  const last=Math.max(now,...fields.filter(f=>f.collect!==false).map(f=>f.end));
  for(const f of fields){
    for(let time=Math.max(now,f.next);time<=Math.min(last,f.end);time+=500)ticks.push({time,damage:f.collect===false?0:f.damage*.2});
  }
  ticks.sort((a,b)=>a.time-b.time);
  let total=0;
  for(const t of ticks)if(t.time>=available){available=t.time+500;total+=t.damage;}
  return total;
}
