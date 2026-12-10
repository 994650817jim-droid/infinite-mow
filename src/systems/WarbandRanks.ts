import { buildTemplatePosts, type TemplatePost, type TemplateRole, type WarbandTemplate } from './WarbandTemplates.ts';

export type WarbandRole = 'shield' | 'melee' | 'ranged';
export type WarbandShape = WarbandTemplate;
type Member = {id: number; role: WarbandRole; radius?:number; templateRole?:TemplateRole};
type Post = {across:number; ahead:number};
type CompactProfile = 3 | 4 | 'roster' | 'template';
const FILE_GAP = 38;
const RANK_GAP = 34;
type Slot = {role: WarbandRole; index: number; compact?:TemplatePost; across: number; ahead: number; placed: boolean; vx:number;vy:number; wx:number;wy:number};

function shieldLane(column:number, files:3|4):number {
  if(files===3) return column===0 ? 0 : column===1 ? -1 : 1;
  return (Math.floor(column/2)+.5)*(column%2 ? 1 : -1);
}

// The commander occupies the middle seat. Spears share that rank, and archers
// fill the shoulders of the rank behind it. Each recruit keeps its seat for life.
function shieldPost(role:WarbandRole, index:number, files:3|4):Post {
  const sign = index % 2 ? 1 : -1;
  const lane = shieldLane(index%files,files);
  const middle = files === 4 ? 4 : 2;
  let rank:number, side:number;
  if (role === 'shield') {
    rank = 1 + Math.floor(index/files);
    side = lane;
  } else if (role === 'melee') {
    if (index < middle) {
      rank = 0;
      side = sign*(1+Math.floor(index/2));
    } else if (index < middle+2) {
      rank = -1;
      side = sign*.5;
    } else {
      const pair = Math.floor((index-middle-2)/2);
      rank = pair%2 ? 0 : -1;
      side = sign*((rank===0 ? 3 : 2.5) + Math.floor(pair/2));
    }
  } else if (index < files) {
    rank = -2;
    side = lane;
  } else if (index < files+2) {
    rank = -1;
    side = (index===files ? -1 : 1)*1.5;
  } else {
    const extra = index-files-2, column = extra%files;
    rank = -3-Math.floor(extra/files);
    side = shieldLane(column,files);
  }
  return {across:side*FILE_GAP, ahead:rank*RANK_GAP};
}

/** Pack the living roster around the commander's seat. Front/back preferences form
 * one continuous block even when an entire troop type is missing. Called on roster changes. */
export function compactRosterPosts(members:readonly Member[], previous:ReadonlyMap<number,Post>=new Map(), narrow=false):Map<number,Post> {
  const groups:Record<WarbandRole,Member[]>={shield:[],melee:[],ranged:[]};
  let largestRadius=0;
  for(const member of members){
    groups[member.role].push(member);
    largestRadius=Math.max(largestRadius,member.radius??0);
  }
  // Cavalry have larger feet than infantry. Only enlarge the grid if physical clearance needs it.
  const fileGap=Math.max(FILE_GAP,2*largestRadius+4);
  const rankGap=Math.max(RANK_GAP,2*largestRadius+4);
  const count=members.length;
  const files=Math.max(2,2*Math.round(Math.sqrt(count)*(narrow?.72:1)/2));
  const centerCount=Math.min(files,count<files*2 ? groups.melee.length : count);
  const outside=count-centerCount;
  const frontCount=Math.max(0,Math.min(outside,Math.max(Math.floor(outside/2)-files,
    Math.min(Math.ceil(outside/2)+files,groups.shield.length))));
  const ordered=[...groups.shield,...groups.melee,...groups.ranged];
  const key=(p:Post)=>p.across+','+p.ahead;
  const seats:Record<WarbandRole,Map<string,Post>>={shield:new Map(),melee:new Map(),ranged:new Map()};
  for(let i=0;i<count;i++){
    const centered=i>=frontCount && i<frontCount+centerCount;
    const front=i<frontCount;
    const local=front?i:centered?i-frontCount:i-frontCount-centerCount;
    const row=Math.floor(local/files),column=local%files;
    const rowSize=Math.min(files,(front?frontCount:outside-frontCount)-row*files);
    const sign=column%2===0?-1:1;
    const side=centered ? sign*(1+Math.floor(column/2)) : rowSize%2===0
      ? sign*(.5+Math.floor(column/2)) : (column%2===0?1:-1)*Math.ceil(column/2);
    const post={across:side*fileGap,ahead:centered?0:(front?1:-1)*(row+1)*rankGap};
    seats[ordered[i].role].set(key(post),post);
  }
  const result=new Map<number,Post>();
  for(const member of members){
    const old=previous.get(member.id);
    if(old && seats[member.role].delete(key(old)))result.set(member.id,old);
  }
  for(const role of ['shield','melee','ranged'] as const){
    const free=seats[role].values();
    for(const member of groups[role])if(!result.has(member.id))result.set(member.id,free.next().value!);
  }
  return result;
}

/** Moving targets for native actors. Changing shape never writes an actor's position. */
export class WarbandRanks {
  private readonly slots = new Map<number, Slot>();
  private shape: WarbandShape = 'shield';
  private x = 0;
  private y = 0;
  private facing: number;
  private anchored = false;
  private lastMelee = -1;
  private settled = false;
  rearDepth = 0;
  private narrow = false;
  private readonly compactFiles?:CompactProfile;
  private readonly commanderRadius:number;
  private templateRoster:readonly Member[]=[];
  private templateShape?:WarbandShape;
  constructor(facing = -Math.PI / 2, compactFiles?:CompactProfile, commanderRadius=0) {
    this.facing=facing;
    this.compactFiles=compactFiles;
    this.commanderRadius=commanderRadius;
  }
  get compactShield():boolean { return this.compactFiles!==undefined && this.shape==='shield' && !this.narrow; }
  get heading(): number { return this.facing; }
  get hasMembers(): boolean { return this.slots.size > 0; }
  get settledShape(): boolean { return this.settled; }
  shieldHeading(id:number):number|null {
    const slot=this.slots.get(id);
    if(this.narrow || slot?.role!=='shield' || !slot.placed)return null;
    return this.facing+(slot.compact?.shieldAngle??0);
  }

  setShape(shape: WarbandShape): void {
    if (shape !== this.shape) this.settled = false;
    this.shape = shape;
    if(this.compactFiles==='template' && this.templateShape!==shape)this.sync(this.templateRoster);
  }

  /** Two returning comrades can occupy each other's file. Exchange assignments only. */
  swapSeats(a:number,b:number):boolean {
    if(a===b || !this.compactShield)return false;
    const first=this.slots.get(a),second=this.slots.get(b);
    if(!first || !second || first.role!==second.role)return false;
    this.slots.set(a,second);
    this.slots.set(b,first);
    return true;
  }

  sync(members: readonly Member[]): void {
    if(this.compactFiles==='template' && this.templateShape===this.shape &&
        this.templateRoster.length===members.length && members.every((m,i)=>{
          const old=this.templateRoster[i];
          return m.id===old.id && m.role===old.role && m.templateRole===old.templateRole && m.radius===old.radius;
        }))return;
    const used: Record<WarbandRole, Set<number>> = {shield: new Set(), melee: new Set(), ranged: new Set()};
    const roles = new Map(members.map(m => [m.id, m.role]));
    for (const [id, slot] of this.slots) {
      if (roles.get(id) === slot.role) used[slot.role].add(slot.index);
      else this.slots.delete(id);
    }
    const next = {shield: 0, melee: 0, ranged: 0};
    let adaptive:Map<number,Post>|undefined;
    if(this.compactFiles==='roster'){
      const previous=new Map<number,Post>();
      for(const [id,slot] of this.slots)if(slot.compact)previous.set(id,slot.compact);
      adaptive=compactRosterPosts(members,previous);
      for(const [id,slot] of this.slots)slot.compact=adaptive.get(id);
    }else if(this.compactFiles==='template'){
      const previous=new Map<number,TemplatePost>();
      for(const [id,slot] of this.slots)if(slot.compact)previous.set(id,slot.compact);
      adaptive=buildTemplatePosts(this.shape,members.map(m=>({...m,role:m.templateRole??m.role})),previous,this.commanderRadius);
      for(const [id,slot] of this.slots)slot.compact=adaptive.get(id);
      this.templateRoster=[...members];
      this.templateShape=this.shape;
    }
    for (const [id, role] of roles) {
      if (this.slots.has(id)) continue;
      while (used[role].has(next[role])) next[role]++;
      const index = next[role]++;
      used[role].add(index);
      const compact = typeof this.compactFiles==='number' ? shieldPost(role,index,this.compactFiles) : adaptive?.get(id);
      this.slots.set(id, {role, index, compact, across: 0, ahead: 0, placed: false,vx:0,vy:0,wx:0,wy:0});
    }
    if (!members.length) this.lastMelee = -1;
    for (const index of used.melee) this.lastMelee = Math.max(this.lastMelee, index);
  }

  step(x: number, y: number, dtSeconds: number, narrow: boolean, marchHeading?:number): void {
    this.narrow=narrow;
    const dt = Math.max(0, dtSeconds);
    const dx = x - this.x, dy = y - this.y;
    if (marchHeading!==undefined) this.facing=marchHeading;
    else if (this.anchored && Math.hypot(dx, dy) > .01) {
      const turn = Math.atan2(dy, dx) - this.facing;
      this.facing += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-3.6 * dt));
    }
    this.x = x;
    this.y = y;
    this.anchored = true;
    const loose = this.shape === 'loose';
    const dispersed = loose && !narrow;
    const spacing = narrow ? 32 : dispersed ? 90 : 38;
    const rowDepth = dispersed ? 66 : 42;
    const meleeFiles = narrow ? 2 : 6;
    // Reserve the next middle rank in larger bands, so one new spear does not displace every archer.
    const meleeRows = Math.max(this.lastMelee>=3?(narrow?4:2):1, Math.floor(this.lastMelee / meleeFiles) + 1);
    const blend = 1 - Math.exp(-6 * dt);
    this.settled = true;
    this.rearDepth=0;
    const cos=Math.cos(this.facing),sin=Math.sin(this.facing);
    for (const slot of this.slots.values()) {
      // Frontline files fill in pairs beside the commander; a single archer covers the centre.
      const centered = slot.role === 'ranged' && !narrow;
      const files = centered ? meleeFiles + 1 : meleeFiles;
      const file = slot.index % files;
      const side = centered ? Math.ceil(file / 2) * (file % 2 ? -1 : 1) :
        (Math.floor(file / 2) + .5) * (file % 2 ? 1 : -1);
      const row = Math.floor(slot.index / files);
      let across = side * spacing;
      let ahead = slot.role === 'shield' ? (dispersed ? 84 : 65) + row * rowDepth :
        -(dispersed ? 70 : 48) - (row + (slot.role === 'ranged' ? meleeRows : 0)) * rowDepth;
      if (dispersed) ahead += (Math.floor(Math.abs(side)) % 2) * 17;
      if ((this.compactShield || (this.compactFiles==='template' && !narrow)) && slot.compact) {
        across=slot.compact.across;
        ahead=slot.compact.ahead;
      }
      this.rearDepth=Math.max(this.rearDepth,-ahead);
      const k = slot.placed ? blend : 1;
      slot.across += (across - slot.across) * k;
      slot.ahead += (ahead - slot.ahead) * k;
      const wx=x+slot.ahead*cos-slot.across*sin, wy=y+slot.ahead*sin+slot.across*cos;
      if(dt>0 && slot.placed){slot.vx=(wx-slot.wx)/dt;slot.vy=(wy-slot.wy)/dt;}
      slot.wx=wx;slot.wy=wy;
      if (Math.hypot(across-slot.across,ahead-slot.ahead)>4) this.settled = false;
      slot.placed = true;
    }
  }

  position(id: number): {x: number; y: number} | undefined {
    const slot = this.slots.get(id);
    if (!slot?.placed) return;
    return {x:slot.wx,y:slot.wy};
  }
  velocity(id:number):{x:number;y:number}|undefined {
    const s=this.slots.get(id);if(!s)return;
    // A shape change is a walk to a new rank; its initial rotation never grants a sprint.
    const k=Math.min(1,250/(Math.hypot(s.vx,s.vy)||1));
    return {x:s.vx*k,y:s.vy*k};
  }
}
