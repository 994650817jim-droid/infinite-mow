export type Language = 'zh' | 'en';
const preference = 'im_language';
const han = /[\u3400-\u9fff]/;
const marker = /\{(\d+|lord|hero|boss|city)\}/g;
type Pattern = { text: string; bits: string[]; slots: string[]; specificity: number };
let active: Language = 'zh';
let dictionary: Readonly<Record<string,string>> = Object.create(null);
const patterns = new Map<string,Pattern[]>();
const cache = new Map<string,string>();

export function isEnglish():boolean { return active === 'en'; }

// Only the home menu changes language. Restart the page there so cached textures,
// measured button labels and lazy scenes are rebuilt in the selected language.
export function switchLanguage(next:Language):void {
  try { localStorage.setItem(preference,next); } catch { /* URL works without storage. */ }
  const url = new URL(location.href);
  url.searchParams.set('lang',next);
  location.replace(url.href);
}

export async function initializeLanguage():Promise<void> {
  const requested = new URLSearchParams(location.search).get('lang');
  let stored: string | null = null;
  try {
    stored=localStorage.getItem(preference);
    if(requested==='zh' || requested==='en')localStorage.setItem(preference,requested);
  } catch { /* Private browsing can disable storage. */ }
  active=(requested==='en'||requested==='zh' ? requested : stored)==='en'?'en':'zh';
  document.documentElement.lang=isEnglish()?'en':'zh-CN';
  if(!isEnglish())return;
  document.title='Three Kingdoms: Endless War';
  const hint=document.getElementById('boot-hint');
  if(hint)hint.textContent='Entering the Three Kingdoms…';
  const meta=document.querySelector('meta[name="description"]');
  meta?.setAttribute('content','A Three Kingdoms action roguelite. Lead your army and build your own fighting style.');
  installCatalog((await import('./english')).default);
}

export function installCatalog(entries:Readonly<Record<string,string>>):void {
  dictionary=entries;
  cache.clear();
  patterns.clear();
  for(const [source,text] of Object.entries(entries)){
    const pieces=source.split(marker);
    if(pieces.length<3)continue;
    const bits=pieces.filter((_,i)=>i%2===0),slots=pieces.filter((_,i)=>i%2===1);
    if(bits.slice(1,-1).some(s=>!s))continue; // Adjacent arbitrary captures have no unambiguous division.
    const anchor=bits.reduce((a,b)=>a.length>=b.length?a:b,'').slice(0,2);
    if(!anchor || !han.test(source))continue;
    const list=patterns.get(anchor)??[];
    list.push({text,bits,slots,specificity:bits.join('').length});
    patterns.set(anchor,list);
  }
}

function matchSlots(value:string,p:Pattern):Map<string,string>|null {
  const {bits,slots}=p;
  if(!value.startsWith(bits[0])||!value.endsWith(bits[bits.length-1]))return null;
  let cursor=bits[0].length;
  const values=new Map<string,string>();
  for(let i=0;i<slots.length;i++){
    const literal=bits[i+1];
    const end=i===slots.length-1?value.length-literal.length:value.indexOf(literal,cursor);
    if(end<cursor)return null;
    const slot=value.slice(cursor,end),key=slots[i];
    if(values.has(key)&&values.get(key)!==slot)return null;
    values.set(key,slot);
    cursor=end+literal.length;
  }
  return values;
}

function render(source:string,depth:number):string {
  if(!han.test(source)||depth>5)return source;
  const direct=dictionary[source];
  if(typeof direct==='string')return direct;
  const stripped=source.trim();
  if(stripped!==source)return source.replace(stripped,()=>render(stripped,depth+1));
  const adornment=/^([✓▸◆▷▶›‹・★✦]\s*)(.+)$/s.exec(source);
  if(adornment)return adornment[1]+render(adornment[2],depth+1);
  const hits=new Set<Pattern>();
  for(let i=0;i<source.length;i++){
    for(const key of [source[i],source.slice(i,i+2)]){
      for(const candidate of patterns.get(key)??[])hits.add(candidate);
    }
  }
  for(const p of [...hits].sort((a,b)=>b.specificity-a.specificity)){
    const values=matchSlots(source,p);
    if(!values)continue;
    // A count or name from one row must never consume the next row of the HUD.
    if([...values.values()].some(v=>v.includes('\n')||v.includes(' · ')))continue;
    return p.text.replace(marker,(_,key:string)=>render(values.get(key)??'',depth+1));
  }
  // Many HUD lines join independently formatted labels with a separator.
  if(source.includes('\n'))return source.split('\n').map(line=>render(line,depth+1)).join('\n');
  const fragments=source.split(/([·◆｜|：:，、（）【】「」　]| +\/ +|\s{2,})/);
  if(fragments.length>1)return fragments.map((s,i)=>i%2?s:render(s,depth+1)).join('');
  return source;
}

export function translate(source:string):string {
  if(!isEnglish()||!han.test(source))return source;
  const result=cache.get(source);
  if(result!==undefined)return result;
  const output=render(source,0);
  if(cache.size>=2048)cache.clear(); // Timers and damage totals change throughout a long run.
  cache.set(source,output);
  return output;
}
