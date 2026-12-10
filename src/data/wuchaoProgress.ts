import type { PhasePlan, StagePhase } from './stagePhases';

export function wuchaoEnabled(dev: boolean, flag: string | null, scene: string, stage: number, alternateMode: boolean, testSave: boolean): boolean {
  return dev && testSave && flag === '1' && scene === 'GuanduGameScene' && stage === 3 && !alternateMode;
}

/** One sortie only. The original five-stage plan supplies the roster, fallback times and reward budget. */
export class WuchaoProgress {
  readonly original: PhasePlan;
  readonly phases: StagePhase[];
  private facility = false;
  private burnt = false;
  deputyDown = false;
  deputyFault = false;
  depotFault = false;

  constructor(original: PhasePlan) {
    this.original = original;
    this.phases = original.phases.filter(p => p.kind === 'vanguard' || p.kind === 'lieutenant' || p.kind === 'boss');
  }

  facilityDown(kind: 'camp' | 'depot'): void {
    this.facility = true;
    if (kind === 'depot') this.burnt = true;
  }

  phase(elapsed: number): number {
    const fallback = elapsed >= this.original.bossAt;
    if ((this.deputyDown && (this.burnt || fallback)) || (fallback && this.deputyFault)) return 2;
    return this.facility || elapsed >= this.phases[1].start ? 1 : 0;
  }

  /** Cumulative floors, credited by GameScene.ensurePicks alongside real level-ups. */
  pickFloor(elapsed: number): number {
    const phase = this.phase(elapsed);
    if (phase === 2) return 4;
    if (this.deputyDown) return 3;
    if (this.burnt) return 2;
    return phase;
  }
}
