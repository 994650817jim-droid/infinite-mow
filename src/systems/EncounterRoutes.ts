export interface FieldPoint { x: number; y: number }
type Place = (x: number, y: number) => FieldPoint;
const distance = (a: FieldPoint, b: FieldPoint) => Math.hypot(a.x - b.x, a.y - b.y);
export function distanceToRoute(p:FieldPoint,from:FieldPoint,to:FieldPoint):number{
  const dx=to.x-from.x,dy=to.y-from.y;
  const t=Math.max(0,Math.min(1,((p.x-from.x)*dx+(p.y-from.y)*dy)/(dx*dx+dy*dy||1)));
  return Math.hypot(p.x-from.x-t*dx,p.y-from.y-t*dy);
}

/** Verify a whole walkable corridor, including its endpoints, before offering it. */
export function openRoute(from: FieldPoint, to: FieldPoint, place: Place, margin=0): boolean {
  const length=distance(from,to), n = Math.max(1, Math.ceil(length / 12));
  const dx=length?(to.x-from.x)/length:1, dy=length?(to.y-from.y)/length:0;
  const offsets=margin?[-margin,0,margin]:[0];
  for (let i = 0; i <= n; i++) {
    const x = from.x + (to.x - from.x) * i / n, y = from.y + (to.y - from.y) * i / n;
    for(const offset of offsets){
      const px=x-dy*offset, py=y+dx*offset, allowed=place(px,py);
      if(Math.hypot(allowed.x-px,allowed.y-py)>6)return false;
    }
  }
  return true;
}
export function fieldDirections(origin: FieldPoint, place: Place, angle: number, radii: number[]): FieldPoint[] {
  const result: FieldPoint[] = [];
  for (const radius of radii) for (let i = 0; i < 12; i++) {
    const a = angle + i * Math.PI / 6;
    const p = { x: origin.x + Math.cos(a) * radius, y: origin.y + Math.sin(a) * radius };
    if (openRoute(origin, p, place)) result.push(p);
  }
  return result;
}
