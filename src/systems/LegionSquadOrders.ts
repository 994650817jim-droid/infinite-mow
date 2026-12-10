import type { Ally } from '../entities/Ally';
import type { Enemy } from '../entities/Enemy';
import type { Order } from '../data/legion';

export type SquadTeam = 'A' | 'B';
export type SquadOrder = Order | 'focus' | 'recall' | 'hold';
type Point = { x: number; y: number };
export interface SquadStatus { order: SquadOrder; point?: Point; target?: Enemy }
interface Command extends SquadStatus { spawn?: number }

/** Only explicit team orders live here. A team without one follows the whole-army order. */
export class LegionSquadOrders {
  private commands = new Map<SquadTeam, Command>();

  constructor(
    private readonly units: Ally[],
    private readonly reachable: (point: Point) => boolean,
    private readonly postOpen: (point: Point) => boolean,
    private readonly available: (u: Ally) => boolean,
    private readonly independentFocus:()=>boolean=()=>false,
    private readonly defaultOrder:()=>Order=()=>"guard",
  ) {}

  get(team: SquadTeam) { return this.commands.get(team); }

  issue(team: SquadTeam, order: SquadOrder, target?: Enemy | Point): boolean {
    if (!this.units.some(u => this.available(u) && u.squad === team)) return false;
    const previous=this.commands.get(team);
    const held=this.independentFocus() && previous?.order==='hold'?previous.point:undefined;
    const command: Command = { order };
    if (order === 'focus') {
      if (!target || !('spawnId' in target) || !this.validTarget(target) || !this.reachable(target)) {
        this.apply(team, held?{order:'hold',point:held}:{order:'guard'});
        return false;
      }
      if(this.independentFocus()){
        command.order=previous?.order==='sortie' || !previous && this.defaultOrder()==='sortie'?'sortie':held?'hold':'guard';
        command.point=held;
      }
      command.target = target;
      command.spawn = target.spawnId;
    } else if (order === 'hold') {
      if (!target || !this.reachable(target)) {
        this.apply(team, {order: 'guard'});
        return false;
      }
      command.point = {x: target.x, y: target.y};
    }
    if(this.independentFocus() && !command.target && order!=='recall' && previous?.target &&
       previous.target.spawnId===previous.spawn && this.validTarget(previous.target)){
      command.target=previous.target;command.spawn=previous.spawn;
    }
    this.apply(team, command);
    return true;
  }

  private validTarget(e: Enemy): boolean {
    return e.active && e.hp > 0 && !e.invulnerable && !e.isSupplySlot && e.def.behavior !== 'wall';
  }

  update(): void {
    for (const [team, cmd] of this.commands) {
      if(this.independentFocus() && (!cmd.point || this.postOpen(cmd.point)) && cmd.target && (!this.validTarget(cmd.target) || cmd.target.spawnId!==cmd.spawn || !this.reachable(cmd.target))){
        this.apply(team,{order:cmd.order,point:cmd.point});
      } else if (cmd.target && (!this.validTarget(cmd.target) || cmd.target.spawnId !== cmd.spawn || !this.reachable(cmd.target)) ||
          cmd.point && !this.postOpen(cmd.point)) {
        this.apply(team, {order: 'guard'});
      } else if (cmd.order === 'recall' && !this.units.some(u => this.available(u) && u.squad === team && u.ai.recall)) {
        this.commands.set(team, {order: 'guard'});
      }
    }
  }

  private apply(team: SquadTeam, command: Command): void {
    this.commands.set(team, command);
    for (const u of this.units) if (this.available(u) && u.squad === team) this.wake(u, command.order);
  }

  wake(u: Ally, order: SquadOrder): void {
    const ai = u.ai;
    ai.target = null;
    ai.spawn = 0;
    ai.nextThink = 0;
    ai.recall = order === 'recall' || order === 'guard';
    ai.recallAt = 0;
    if (ai.mode === 'charge') ai.mode = 'advance';
  }

  clear(): void { this.commands.clear(); }
}
