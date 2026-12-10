/** A drill is a separate document. All battle-side saves die with that document. */
export const warbandPage = typeof location !== 'undefined' && new URLSearchParams(location.search).get('warband') === '1';
class DrillStorage implements Storage {
  private values = new Map<string,string>();
  get length() { return this.values.size; }
  key(i:number) { return [...this.values.keys()][i] ?? null; }
  getItem(k:string) { return this.values.get(String(k)) ?? null; }
  setItem(k:string, v:string) { this.values.set(String(k),String(v)); }
  removeItem(k:string) { this.values.delete(String(k)); }
  clear() { this.values.clear(); }
}
if (warbandPage) {
  for (const key of ['localStorage','sessionStorage'] as const) {
    const memory = new DrillStorage();
    if (key === 'localStorage') {
      for (const pref of ['im_muted','im_music','im_sfx_vol','im_bgm_vol','im_layout','im_render_scale','im_art_style','im_language']) {
        try { const value = window.localStorage.getItem(pref); if(value!==null) memory.setItem(pref,value); } catch { /* defaults */ }
      }
    }
    Object.defineProperty(window,key,{configurable:true,get:()=>memory});
  }
}
export function warbandLocation(hero?:string):string {
  const url = new URL(location.pathname,location.href);
  if(hero){url.searchParams.set('warband','1');url.searchParams.set('commander',hero);}
  return url.href;
}
