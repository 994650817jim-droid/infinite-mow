export const HEAVY_ARROW = {
  speed:320, reach:560, radius:6, windup:1500, reload:3900,
  maxPierced:3, enemyDamageRatio:6, encounterMs:30000,
} as const;

/** First intersection along a single travel step, including contact at its origin. */
export function arrowEntry(x:number,y:number,dx:number,dy:number,cx:number,cy:number,r:number):number {
  const ox=x-cx,oy=y-cy,c=ox*ox+oy*oy-r*r;
  if(c<=0)return 0;
  const a=dx*dx+dy*dy,b=ox*dx+oy*dy,disc=b*b-a*c;
  if(a===0 || b>=0 || disc<0)return Infinity;
  const t=(-b-Math.sqrt(disc))/a;
  return t<=1?t:Infinity;
}

export function crossedFoes<T extends {x:number;y:number;radius:number;spawnId:number}>(
  x:number,y:number,dx:number,dy:number,candidates:readonly T[],source:number,hits:ReadonlySet<number>,blockAt:number,
):T[] {
  if(hits.size>=HEAVY_ARROW.maxPierced)return [];
  return candidates.filter(e=>e.spawnId!==source && !hits.has(e.spawnId))
    .map(e=>({e,t:arrowEntry(x,y,dx,dy,e.x,e.y,e.radius+HEAVY_ARROW.radius)}))
    .filter(c=>c.t<blockAt).sort((a,b)=>a.t-b.t || a.e.spawnId-b.e.spawnId)
    .slice(0,HEAVY_ARROW.maxPierced-hits.size).map(c=>c.e);
}
