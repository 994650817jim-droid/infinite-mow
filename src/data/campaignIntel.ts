export type IntelId = 'story' | 'courier' | 'beacon' | 'rescue' | 'armory' | 'yanjin' | 'wuchao';
export interface IntelOption { id: IntelId; name: string; detail: string }
export interface SortieIntel { arc: string; stage: number; id: IntelId; seed: number }
export const INTEL_KEY = 'im_sortie_intel_v1';
export const INTEL_DRAFT = 'campaignIntelDraft';

const field: Record<Exclude<IntelId, 'story'>, IntelOption> = {
  courier: { id: 'courier', name: '途中截令', detail: '追上传令兵，截断该营一批援军' },
  beacon: { id: 'beacon', name: '守住烽燧', detail: '一侧来敌，守满三秒可减缓出兵' },
  rescue: { id: 'rescue', name: '两路驰援', detail: '解救义军补员，或转向另一侧取粮' },
  armory: { id: 'armory', name: '军械候令', detail: '已接斩将悬赏时，军械与副将争时；否则争粮' },
  yanjin: { id: 'yanjin', name: '延津争粮', detail: '两分钟后骑兵装车；可先削营，或转火截骑断援' },
  wuchao: { id: 'wuchao', name: '乌巢留仓', detail: '早焚仓减压，或留到守将出招时焚仓破招' },
};
type StageIntel = string | readonly [IntelId, IntelId] | 'yanjin' | 'wuchao';
const stages: Readonly<Record<string, readonly StageIntel[]>> = {
  huangjin: ['依军令破黄巾营寨', '留意法坛两侧的伏兵', '破旗后进军广宗'],
  hulao: ['关外破营，迎战华雄', '注意四角伏兵营帐', '摧毁洛阳敌营，迎战吕布'],
  qunxiong: [['courier', 'beacon'], ['rescue', 'beacon'], ['courier', 'rescue']],
  guandu: [['courier', 'beacon'], 'yanjin', 'wuchao'],
  chibi: ['护军突围长坂', '留意风向、火船与水面火势', ['beacon', 'armory']],
  jingnan: [['rescue', 'beacon'], ['courier', 'armory'], '长沙依次会战，留意守将更替'],
  shu: ['攻下葭萌关', '保护同行主将，穿过落凤坡', '破城门与箭楼，进军成都'],
  hanzhong: [['beacon', 'rescue'], '争夺定军山高地', ['armory', 'courier']],
  xiangfan: ['破樊城防线', '避开涨水区域，等候水退', '护军穿过麦城防线'],
  yiling: [['rescue', 'beacon'], '拆掉营帐，逼朱然出营', '留意风向，向上风口退'],
  nanzheng: ['渡过泸水，留意毒瘴', ['beacon', 'rescue'], '按军令擒孟获'],
  beifa: ['守住街亭水源', '限时攻破陈仓城门', '先拆营垒，逼司马懿出营'],
};
export function intelOptions(arc: string, stage: number): IntelOption[] {
  const spec = Object.hasOwn(stages, arc) ? stages[arc][stage - 1] : undefined;
  if (!spec) return [];
  if (typeof spec !== 'string') return spec.map(id => field[id as keyof typeof field]);
  if (spec === 'yanjin' || spec === 'wuchao') return [field[spec]];
  return [{ id: 'story', name: '本关军情', detail: spec }];
}
export function resolveIntel(arc: string, stage: number, raw: Partial<SortieIntel> | null, newSeed: () => number): SortieIntel | null {
  const options = intelOptions(arc, stage);
  if (!options.length) return null;
  const match = raw?.arc === arc && raw.stage === stage;
  return { arc, stage, id: options.find(o => match && o.id === raw.id)?.id ?? options[0].id,
    seed: match && Number.isInteger(raw.seed) ? raw.seed! >>> 0 : newSeed() >>> 0 };
}
/** Named streams share only the sortie seed. Rendering and combat rolls cannot advance them. */
export function intelRandom(seed: number, stream: string): () => number {
  let state = seed >>> 0;
  for (const ch of stream) state = Math.imul(state ^ ch.charCodeAt(0), 16777619);
  return () => { state = (state + 0x6d2b79f5) >>> 0; let v = Math.imul(state ^ state >>> 15, state | 1);
    v ^= v + Math.imul(v ^ v >>> 7, v | 61); return ((v ^ v >>> 14) >>> 0) / 4294967296; };
}
export function storedIntel(): SortieIntel | null {
  try { return JSON.parse(localStorage.getItem(INTEL_KEY) ?? 'null'); } catch { return null; }
}
export function sortieSeed(): number { return crypto.getRandomValues(new Uint32Array(1))[0]; }
