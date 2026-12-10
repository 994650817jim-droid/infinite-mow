import type Phaser from 'phaser';
import { INTEL_DRAFT, intelOptions, resolveIntel, storedIntel, sortieSeed, type SortieIntel } from '../data/campaignIntel';

/** The map and the camp edit the same stage-bound draft. Only the battle writer saves it. */
export function intelDetail(scene: Phaser.Scene, arc: string, stage: number, changed: () => void) {
  const options = intelOptions(arc,stage);
  const draft = scene.registry.get(INTEL_DRAFT) as SortieIntel|undefined;
  const choice = resolveIntel(arc,stage,draft?.arc===arc && draft.stage===stage ? draft : storedIntel(),sortieSeed);
  if (!choice) return null;
  const i=options.findIndex(o=>o.id===choice.id), current=options[i], other=options[(i+1)%options.length];
  return { choice, name:current.name, detail:current.detail, line:options.length>1 ? '✓ '+current.name+'　切换 › '+other.name : current.name,
    toggle:options.length>1 ? () => { scene.registry.set(INTEL_DRAFT,{...choice,id:other.id}); changed(); } : undefined };
}
