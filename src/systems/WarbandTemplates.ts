export type WarbandTemplate = 'shield' | 'line' | 'loose';
export type TemplateRole = 'shield' | 'melee' | 'ranged' | 'support';
export interface TemplateMember { id:number; role:TemplateRole; radius?:number }
export interface TemplatePost { across:number; ahead:number; shieldAngle?:number }

const roles = ['shield','melee','ranged','support'] as const;
const fileGap = 38, rankGap = 34;
interface Seat extends TemplatePost { row:number; file:number; edge:boolean; role?:TemplateRole }

/** Templates describe feet, in the local right/forward basis. They never move actors.
 * A living unit's previous post can be retained even if roster enumeration changes. */
export function buildTemplatePosts(template:WarbandTemplate, members:readonly TemplateMember[],
  previous:ReadonlyMap<number,TemplatePost> = new Map(), commanderRadius = 0):Map<number,TemplatePost> {
  const result = new Map<number,TemplatePost>();
  if (!members.length) return result;
  const groups:Record<TemplateRole,TemplateMember[]> = {shield:[],melee:[],ranged:[],support:[]};
  for (const m of members) groups[m.role].push(m);
  for (const role of roles) groups[role].sort((a,b)=>a.id-b.id);
  const count = members.length;
  // Company sizes share the same four files between 13 and 27 soldiers.
  const files = count <= 12 ? 3 : count<=27 ? 4 : Math.max(5,Math.round(Math.sqrt(count*.8)));
  const feet = {shield:0,melee:0,ranged:0,support:0};
  for(const m of members)feet[m.role]=Math.max(feet[m.role],m.radius??14);
  const spaced = template==='loose';
  const lateral = fileGap*(spaced?1.72:1);
  const longitudinal = rankGap*(spaced?1.75:1);
  const seats:Seat[] = [];
  let rows = 0;
  function addRow(size:number, role?:TemplateRole) {
    for (let i=0;i<size;i++) {
      const file=i-(size-1)/2;
      seats.push({file,row:rows,edge:i===0 || i===size-1,across:file*lateral,ahead:0,role});
    }
    rows++;
  }
  if (template==='line' || count<=6) {
    const limit=template==='line'?2*files+2:files;
    for (const role of roles) {
      for(let n=groups[role].length;n>0;n-=limit) addRow(Math.min(limit,n),role);
    }
  } else {
    for(let n=count;n>0;n-=files) addRow(Math.min(files,n));
    const centerFirst = (a:Seat,b:Seat)=>a.row-b.row || Math.abs(a.file)-Math.abs(b.file) || a.file-b.file;
    let shieldOrder:Seat[];
    if(template==='shield') {
      const priority=(p:Seat)=>p.row===0?0:p.edge?1:2;
      const wingBalance=groups.shield.reduce((sum,m)=>sum+Math.sign(previous.get(m.id)?.across??0),0);
      shieldOrder=[...seats].sort((a,b)=>priority(a)-priority(b) || a.row-b.row ||
        Math.abs(a.file)-Math.abs(b.file) || Math.sign(wingBalance)*(b.file-a.file) || a.file-b.file);
    } else shieldOrder=[...seats].sort(centerFirst);
    for(const s of shieldOrder.slice(0,groups.shield.length)) s.role='shield';
    const inside=seats.filter(s=>!s.role).sort(centerFirst);
    let i=0;
    for(const role of ['melee','ranged','support'] as const) {
      for (let j=0;j<groups[role].length;j++) inside[i++].role=role;
    }
  }

  let front=Math.floor((rows-1)/2);
  if(rows<=2 && groups.shield.length) front=1;
  if(!groups.shield.length && (groups.ranged.length+groups.support.length===count)) front=-1;
  for (const p of seats) {
    p.ahead=(front-p.row)*longitudinal;
    if (p.role==='shield') p.shieldAngle=template==='shield' && count>6 && p.row>0 && p.edge
      ? Math.sign(p.file)*Math.PI/2 : 0;
  }
  // On losing one person, a newly odd row can keep its previous half-file alignment.
  // Either permitted shift leaves the row centred to within half a foot spacing.
  const rankRows=Array.from({length:rows},(_,r)=>seats.filter(s=>s.row===r));
  const radii=rankRows.map(row=>Math.max(...row.map(p=>feet[p.role!])));
  for (let r=0;r<rows;r++) {
    const row=rankRows[r];
    const gapAcross=Math.max(lateral,2*radii[r]+3);
    const stagger=spaced && r%2===1 ? .32 : 0;
    for(const p of row)p.across=(p.file+stagger)*gapAcross;
    const old=members.filter(m=>previous.get(m.id)?.ahead===row[0].ahead);
    let best=0, most=0;
    for (const shift of [0,-gapAcross/2,gapAcross/2]) {
      let hits=0;
      for(const m of old) if(row.some(p=>p.role===m.role && Math.abs(previous.get(m.id)!.across-p.across-shift)<.01)) hits++;
      if(hits>most){most=hits;best=shift;}
    }
    for(const p of row)p.across+=best;
    const room=commanderRadius>0 ? commanderRadius+radii[r]+2 : 0;
    if(!room || Math.abs(row[0].ahead)>=room) continue;
    if(row[0].ahead!==0){
      const nearest=Math.min(...row.map(p=>Math.abs(p.across)));
      const depth=Math.max(Math.abs(row[0].ahead), Math.sqrt(Math.max(0,room*room-nearest*nearest)));
      for(const p of row)p.ahead=Math.sign(p.ahead)*depth;
      continue;
    }
    const gap=Math.sqrt(room*room-row[0].ahead**2);
    // Split this rank around the officer's actual feet, preserving file separation.
    for(const side of [-1,1]){
      const half=row.filter(p=>(p.across<0?-1:1)===side);
      const nearest=Math.min(...half.map(p=>Math.abs(p.across)));
      const widen=Math.max(0,gap-nearest);
      for(const p of half)p.across+=side*widen;
    }
  }
  // Carry officer clearance outwards. A mounted rear rank needs extra room only
  // beside its neighbours, so joining cavalry leave distant infantry ranks alone.
  for(let r=Math.min(rows-2,front-1);r>=0;r--){
    const gap=Math.max(longitudinal,radii[r]+radii[r+1]+2);
    const ahead=Math.max(rankRows[r][0].ahead,rankRows[r+1][0].ahead+gap);
    for(const p of rankRows[r])p.ahead=ahead;
  }
  for(let r=Math.max(1,front+1);r<rows;r++){
    const gap=Math.max(longitudinal,radii[r]+radii[r-1]+2);
    const ahead=Math.min(rankRows[r][0].ahead,rankRows[r-1][0].ahead-gap);
    for(const p of rankRows[r])p.ahead=ahead;
  }
  for(const role of roles) {
    const free=seats.filter(s=>s.role===role);
    const unplaced=groups[role].slice();
    function assign(i:number,j:number) {
      const m=unplaced.splice(i,1)[0], p=free.splice(j,1)[0];
      const post:TemplatePost={across:p.across,ahead:p.ahead};
      if(p.shieldAngle!==undefined)post.shieldAngle=p.shieldAngle;
      result.set(m.id,post);
    }
    // Preserve incumbents within each rank. If a shield file is broken, the
    // nearest guard advances first; a deeper wing can then take his place.
    const advanceByRank=role==='shield' && template==='shield';
    while(free.length){
      const row=free[0].row;
      const available=(s:Seat)=>!advanceByRank || s.row===row;
      for(let i=unplaced.length-1;i>=0;i--){
        const old=previous.get(unplaced[i].id);
        if(!old)continue;
        const j=free.findIndex(s=>available(s) && s.across===old.across && s.ahead===old.ahead);
        if(j>=0)assign(i,j);
      }
      if(!free.length || !available(free[0]))continue;
      let best=Infinity, mi=0, sj=0;
      for(let i=0;i<unplaced.length;i++){
        const old=previous.get(unplaced[i].id);
        if(!old)continue;
        for(let j=0;j<free.length;j++){
          if(!available(free[j]))continue;
          const d=(free[j].across-old.across)**2+(free[j].ahead-old.ahead)**2;
          if(d<best){best=d;mi=i;sj=j;}
        }
      }
      assign(mi,sj);
    }
  }
  return result;
}
