import { remainingFieldDamage, type FieldOwner } from '../rules/fieldBudget';
import type { Enemy } from '../entities/Enemy';
import type Phaser from 'phaser';
import { FIELD_PAINT } from '../ui/FieldPaint';
import { SHOW_OWN_RANGE_FX } from '../ui/HintStyle';
import type { WeaponHost } from '../weapons/registry';

type FireFx = { flames: Phaser.GameObjects.Image[]; animated: boolean };
interface Field {owner?:FieldOwner;start:number;x:number;y:number;r:number;damage:number;end:number;next:number;level:number;formation:boolean;fire?:FireFx;aura?:Phaser.GameObjects.Image;}
/** Bounded, combat-clock fields. No timers survive a restart; burn cooldowns use spawn IDs. */
export class MartialFields {
  private fields:Field[]=[];
  private burns=new Map<number,number>();
  constructor(private host:WeaponHost, private fieldHit?:(e:Enemy,damage:number,owner:FieldOwner)=>void) {}
  owned(owner:FieldOwner):number {return this.fields.filter(f=>f.owner===owner).length;}
  private remove(f:Field):void {
    this.fields.splice(this.fields.indexOf(f),1);f.aura?.destroy();if(f.fire)for(const flame of f.fire.flames)flame.destroy();
  }
  clearOwner(owner:FieldOwner):void {for(const f of [...this.fields])if(f.owner===owner)this.remove(f);}
  recall():boolean {
    const now=this.host.combatNow, fields=this.fields.filter(f=>f.owner==='fire_recall'&&now<=f.end).reverse();
    if(!fields.length)return false;
    const active=this.fields.filter(f=>!f.formation&&now<=f.end).reverse();
    const hits=new Set<Enemy>();
    for(const f of fields){
      for(const e of this.candidates(f))hits.add(e);
      this.remove(f);this.host.spawnFlameFx(f.x,f.y,f.r);
    }
    for(const e of hits){
      const covering=active.filter(f=>Math.hypot(e.x-f.x,e.y-f.y)<=f.r+e.radius)
        .map(f=>({next:f.next,end:f.end,damage:f.damage,collect:f.owner==='fire_recall'}));
      const damage=remainingFieldDamage(covering,now,this.burns.get(e.spawnId)??0);
      if(damage>0&&e.active)this.fieldHit?.(e,damage,'fire_recall');
    }
    return true;
  }
  private candidates(f:Field){
    return this.host.grid.query(f.x,f.y,f.r+40).filter(e=>e.active&&!e.isSupplySlot&&
      (!f.owner||e.hp>0&&!e.ward&&!e.invulnerable&&e.def.behavior!=='wall')&&Math.hypot(e.x-f.x,e.y-f.y)<=f.r+e.radius);
  }
  add(x:number,y:number,r:number,damage:number,duration:number,level:number,formation=false,owner?:FieldOwner):void {
    if(owner==='fire_bulwark'&&this.owned(owner)>=2)this.remove(this.fields.find(f=>f.owner===owner)!);
    const same=this.fields.filter(f=>!!f.owner===!!owner);
    if(same.length>=6)this.remove(same[0]);
    let fire:FireFx|undefined,aura:Phaser.GameObjects.Image|undefined;
    if(formation){
      if(SHOW_OWN_RANGE_FX)aura=this.host.add.image(x,y,FIELD_PAINT,'ring').setDisplaySize(r*2,r*2).setTint(0x83bda0).setAlpha(.55).setDepth(19);
    }
    else fire=this.spawnFire(x,y,r,level);
    this.fields.push({start:this.host.combatNow,owner,x,y,r,damage,end:this.host.combatNow+duration,next:this.host.combatNow+500,level,formation,fire,aura});
  }
  private spawnFire(x:number,y:number,r:number,level:number):FireFx{
    const add=this.host.add, scene=(add as unknown as {scene:Phaser.Scene}).scene;
    const animated=scene.textures.exists('fx_ground_fire');
    const flames:Phaser.GameObjects.Image[]=[];
    const count=3+Math.min(3,Math.max(1,level));
    for(let i=0;i<count;i++){
      const angle=(i-1)*Math.PI*2/(count-1), reach=i===0?0:r*.59;
      const size=r*(i===0?.95:.69);
      const flame=add.image(x+Math.cos(angle)*reach,y+Math.sin(angle)*reach,animated?'fx_ground_fire':FIELD_PAINT,animated?0:'fire');
      flames.push(flame.setOrigin(.5,.7).setDisplaySize(size,size).setDepth(19.6+Math.sin(angle)*.02).setAlpha(0));
    }
    return {flames,animated};
  }
  update(dt:number):void {
    const h=this.host,now=h.combatNow;
    for(const [id,until] of this.burns)if(until<=now)this.burns.delete(id);
    for(let i=this.fields.length-1;i>=0;i--){const f=this.fields[i];
      if(f.fire){
        const age=now-f.start,alpha=Math.max(0,Math.min(1,age/140,(f.end-now)/180));
        f.fire.flames.forEach((flame,i)=>{
          if(f.fire!.animated)flame.setFrame((Math.floor(age/90)+i*2)%6);
          flame.setAlpha(alpha*(i===0?.95:.75));
        });
      }
      const candidates=this.candidates(f);
      if(f.formation&&now<f.end)for(const e of candidates){if(e.kind==='boss'||e.controlImmune)continue;const elite=e.kind==='elite'?.4:1;e.martialSlow=Math.min(now>=e.martialSlowUntil?1:e.martialSlow,1-[.35,.45,.5][f.level-1]*elite);e.martialSlowUntil=now+100;
        if(f.level>=2){const d=Math.hypot(f.x-e.x,f.y-e.y)||1;const step=Math.min(d,18*elite*dt);e.sprite.x+=(f.x-e.x)/d*step;e.sprite.y+=(f.y-e.y)/d*step;}}
      if(!f.formation&&now>=f.next&&now<=f.end&&f.next<=f.end){f.next=now+500;for(const e of candidates)if((this.burns.get(e.spawnId)??0)<=now){this.burns.set(e.spawnId,now+500);if(f.owner)this.fieldHit?.(e,f.damage*.2,f.owner);else h.hitEnemy(e,f.damage*.2,now,'fire','secondary');}}
      if(now>=f.end){f.aura?.destroy();if(f.fire)for(const flame of f.fire.flames)flame.destroy();this.fields.splice(i,1);if(f.formation){h.spawnFlameFx(f.x,f.y,f.r);for(const e of candidates)h.hitEnemy(e,f.damage*.8,now,'fire','secondary');if(f.level===3){h.spawnFlameFx(f.x,f.y,f.r*1.2);for(const e of h.grid.query(f.x,f.y,f.r*1.2+40))if(e.active&&!e.isSupplySlot&&Math.hypot(e.x-f.x,e.y-f.y)<=f.r*1.2+e.radius)h.hitEnemy(e,f.damage*.45,now,'fire','secondary');}}}
    }
  }
}
