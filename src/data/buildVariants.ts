/** Ordinary campaign tactical variants. Only this versioned choice crosses a checkpoint. */
export const VARIANTS = {
  fire_bulwark: {parent:'napalm', action:false, name:'火油罐 · 火垒', desc:'准备后本命命中落下窄火区。最多两处，第三处替换最旧。放弃自动追投敌群。'},
  fire_recall: {parent:'napalm', action:true, name:'火油罐 · 收焰', desc:'按收焰，将油罐余火集中烧向区内敌人。火区消失，失去持续覆盖。'},
  venom_quick: {parent:'snare', action:true, name:'伏毒收网 · 急释', desc:'单敌储存25%本命伤害，上限2击。360步内释毒×1.25，冷却4秒。取代命中绊敌。'},
  venom_pair: {parent:'snare', action:true, name:'伏毒收网 · 并策', desc:'两敌共享3击储量，转存25%。360步内释毒×1.35，冷却6秒。取代命中绊敌。'},
  bow_cross: {parent:'concentration', action:false, name:'凝神 · 交叉', desc:'本命命中标敌，主动绕到另一面再击，射出交叉箭。放弃原周期贯穿。'},
  bow_line: {parent:'concentration', action:true, name:'凝神 · 牵线', desc:'命中钉下地标，周期沿你与标点射箭。按换标重新瞄准，敌人离线会射空。'},
  ride_drive: {parent:'stored_edge', action:false, name:'蓄势冲锋 · 长驱', desc:'拉开净距离后，下一击沿进攻方向冲击。原冲势改算直线距离。'},
  ride_return: {parent:'stored_edge', action:false, name:'蓄势冲锋 · 折返', desc:'远离起点后及时折返，下一击回马。只前冲会失去原满势爆发。'},
  might_relay: {parent:'chain', action:false, name:'连环 · 接刃', desc:'本命连击斩敌后，转打另一敌人继承部分连击。同目标叠伤上限降低。'},
  might_parry: {parent:'chain', action:true, name:'连环 · 截锋', desc:'本命命中攒连击，按截锋挡正面一击，再以本命反击。架空也消耗连击，取代原叠伤。'},
  engine_line: {parent:'coordination', action:true, name:'定向机阵 · 贯阵', desc:'布下窄长弩线，每发至多贯穿4敌。收起补弹，取代协击与点将符集火。'},
  engine_fan: {parent:'coordination', action:true, name:'定向机阵 · 护翼', desc:'布下近身宽扇面，每发至多3敌。收起补弹，取代协击与点将符集火。'},
} as const;
export type VariantId = keyof typeof VARIANTS;
export type VariantParent = typeof VARIANTS[VariantId]['parent'];
export type VariantChoice = VariantId | 'original' | `original_${VariantParent}`;
export interface VariantRecord {v:1; id:VariantId}
export const variantIds = Object.keys(VARIANTS) as VariantId[];
export function readVariant(raw: unknown, rank: (id:VariantParent)=>number): VariantRecord | undefined {
  if (!raw || typeof raw!=='object') return;
  const data=raw as Partial<VariantRecord>;
  if(data.v===1 && typeof data.id==='string' && Object.hasOwn(VARIANTS,data.id) && rank(VARIANTS[data.id].parent)>=3) return {v:1,id:data.id};
}
export const POISON = {
  venom_quick:{targets:1,capacity:2,mult:1.25,cd:4000},
  venom_pair:{targets:2,capacity:3,mult:1.35,cd:6000}
};
export const ENGINE = {
  engine_line:{range:360,halfWidth:35,max:4,damage:18},
  engine_fan:{range:190,halfAngle:50*Math.PI/180,max:3,damage:24}
};
export function isPoison(id: VariantChoice | null | undefined): id is keyof typeof POISON {return id==='venom_quick'||id==='venom_pair';}
export function isEngine(id: VariantChoice | null | undefined): id is keyof typeof ENGINE {return id==='engine_line'||id==='engine_fan';}
