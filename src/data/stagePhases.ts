import type { WaveDef } from './waves';

/**
 * 主线关「五段」（wave-progression-redesign.md，2026-11-19 用户批准：「可以按照这样设计」）：
 * 先锋 → 精锐小队 → 本关事件 → 副将 → 首领，约 4–4.5 分钟（原来 3 波约 2.5 分钟）。
 * - 不显示「第 x/5 波」：顶部「战况」线（ui/BattleTrack）+ 段落故事名横幅。
 * - 第一章逐关加长：1-1 三段（先锋 / 精锐 / 首领，时间同原来）、1-2 四段（无副将）、1-3 起五段。
 * - 攻城 / 守城 / 军情 / 挑战、带关卡目标的关（2-3 洛阳）、开场即首领的关不套用（GameScene.phaseEligible）。
 * 数值是初值，交平衡会话校（§平衡会话意见）。
 */
export type PhaseKind = 'vanguard' | 'elite' | 'event' | 'lieutenant' | 'surge' | 'boss';
export interface StagePhase { kind: PhaseKind; start: number; name: string; caption?: string }
export interface PhasePlan { chapter: number; stage: number; phases: StagePhase[]; waves: WaveDef[]; bossAt: number; lieutenant?: string; event?: string;
  /** 自定段落表的关（withPhases）：原五段表的段数——首领 / 副将血量倍率仍按它算（不因段数少了就降成 ×1）。 */ tuneLen?: number;
  /** 按进度推进的关（7-3 进州府）：段落不按时间切换。 */ progress?: boolean }
/** 段数（算首领 / 副将血量倍率用）：自定表按原五段表算。 */
export function planLen(p: PhasePlan): number { return p.tuneLen ?? p.phases.length; }
/**
 * 换成本关自己的段落表（不套五段时间轴，同 2-3 走目标的思路）：9-3 麦城限时 180 秒突围、7-3 成都打进州府才出首领。
 * 章节成长（首领 / 副将血量倍率、精研格数等）仍按原五段表；副将名沿用本关名册。
 */
export function withPhases(plan: PhasePlan, phases: StagePhase[], progress = false): PhasePlan {
  const lt = phases.find(p => p.kind === 'lieutenant');
  return { ...plan, phases, waves: phases.map(p => ({ start: p.start, name: p.name })), bossAt: phases[phases.length - 1].start, lieutenant: lt ? (plan.lieutenant ?? lt.name.replace(/(压阵|截杀|守街)$/, '')) : undefined, event: phases.some(p => p.kind === 'event') ? plan.event : undefined, tuneLen: planLen(plan), progress };
}

export const PHASES = {
  /** 各段开始时刻（秒，关内时间）。首领段开始 = 首领登场。 */
  // 2026-11-19 用户「每一关拉长一点时间」：0 / 45 / 100 / 155 / 205 → 0 / 55 / 120 / 185 / 245（各段约 ×1.2，关长约 4.5～5 分；1-1 三段仍用原时刻 0 / 45 / 90）
  starts: { vanguard: 0, elite: 55, event: 120, lieutenant: 185, boss: 245 } as Record<PhaseKind, number>,
  /**
   * 「大军压境」段（chapter1-redesign.md v2，用户 11-20 批准）：没有副将的五段关（第一章、2-1）用它补第四段——
   * 段内刷兵间隔 ×intervalMul（更密），开段一队精锐 + 一圈 ring(章) 个兵。初值，交平衡会话。
   */
  surge: { intervalMul: 1 / 1.5, ring: (chapter: number): number => 6 + chapter },
  /** 段间喘息：换段后这几秒内刷兵间隔 ×calmIntervalMul（刷得更稀）。 */
  calmSec: 2.5, calmIntervalMul: 2,
  /** 精锐小队人数（按章）。 */
  eliteSquad: (chapter: number): number => chapter <= 3 ? 2 : chapter <= 7 ? 3 : 4,
  /** 本关事件段开头的一圈伏兵（P1；P2 起再加战场机缘事件）。 */
  ambush: (chapter: number): number => 8 + Math.min(8, chapter),
  /**
   * 副将生命 = 本关精锐生命 × eliteMul，夹在「参考首领生命」的 35%–60% 之间；参考首领生命 = 首领基础生命 × bossRef（不跟 bossHpMul 的章节加倍走，
   * 否则首领一加倍副将也翻倍）。P6 平衡（2026-11-19）：原 ×2、按实际首领夹，5-2 / 10-3 副将约 25 秒倒（段长 50 秒）；改 ×3、参考 ×1.6 后约 35 秒。体型 ×lieutenantScale。
   */
  lieutenantHp: { eliteMul: 3, minBoss: .35, maxBoss: .6, bossRef: 1.6 }, lieutenantScale: 1.3,
  /** 副将专属图（lieutenantArt）的显示倍率：不再乘 lieutenantScale；目标比本章精锐大 1.2–1.3 倍（不比首领大）。 */
  // 副将人物的目标显示身高（像素）= 本章精锐人物身高 × 1.25。实测（tools/test-lieutenant-art）：第 1–4 章精锐是本章专属精锐图（约 75 像素），
  // 第 5–12 章是通用 enemy_elite（约 68 像素）。各章 lt 图人物高矮不一（吴军将校画得矮），所以按图里实际人物身高（SpriteMetrics）算倍率。精锐图换了要重量。
  lieutenantFigure: (chapter: number): number => chapter <= 4 ? 94 : 85,
  /** 同一章三关的副将共用一套图：按关序轻微换色（第 1 关原色、第 2 关略灰绿、第 3 关略冷蓝），头顶另有「副将 · 名字」名牌。
   *  不用暖色：吴军将校（朱红）和益州将校（红褐）本来就接近，再往红偏更分不清（统筹 11-19）。 */
  lieutenantTints: [0xffffff, 0xe6eedd, 0xdfe6ff] as readonly number[],
  /** 副将段起小兵生命 ×（首领段不再乘：首领在场本来就少刷兵）。 */
  lieutenantWaveHp: 1.1,
  /** 首领生命 ×（玩家多一次三选一 + 关内机缘增益）。初值 1.15，见 bossHpMul（P6 平衡按章节）。 */
  bossHp: 1.15,
  /**
   * 首领生命倍率按章节（2026-11-19 P6 平衡，wave-progression-redesign.md「平衡会话 P6」）：
   * 同等级、同构筑对照，五段关打了 205 秒后（战场机缘约 +10～40% 伤害、锦囊、多 1～2 次三选一、局内升级），
   * 从接战到首领倒下比旧三波关快约 2.7 倍（5-2）、3.5 倍（10-3）。按章节线性补回到旧的首领战用时：
   * 段数 ≤ 3（1-1，首领时刻同旧）×1；第一章 4 / 5 段 ×1.6；第二章起 1.9 + 0.16 × 章，封顶 3.8（5-2 ≈ 2.7、10-3 ≈ 3.5、12 章 3.8）。
   */
  // 第一章 v2（11-20）：1-1 改 4 段（首领 1:30 → 2:35）先给 ×1.3，1-2 / 1-3 五段 ×1.6；交平衡会话量
  bossHpMul: (chapter: number, phases: number): number => phases <= 3 ? 1 : chapter <= 1 ? (phases === 4 ? 1.3 : 1.6) : (1.9 + .16 * chapter) * PHASES_LONGER(chapter),
  /** 三选一保底：进第 2 / 3 / 4 / 5 段时至少 1 / 2 / 3 / 4 次，首领宝箱补到 5 次。 */
  picks: { waves: [1, 2, 3, 4] as readonly number[], main: 5 },
} as const;

/**
 * 首领生命的追加倍率（2026-11-19 平衡，用户「每一关拉长一点时间」）：
 * - 首领晚 40 秒登场（205 → 245），局内经验 / 升级多一截：第二章起 ×1.08；
 * - 兵器专职（第四章起本命 Lv6、第八章 Lv7）：实测带分支时首领段 5-2 短约 30%、10-3 短约 10%：第五章 ×1.30，逐章降到第十章起 ×1.15。
 * 合起来：第二～四章 ×1.08；第五章 ×1.40，每章 −0.032，第十章起 ×1.24。
 */
export function PHASES_LONGER(chapter: number): number { return chapter < 5 ? 1.08 : Math.max(1.24, 1.40 - .032 * (chapter - 5)); }

/** 章节序号（hardKey → 1–12）。 */
export const CHAPTER_INDEX: Record<string, number> = { huangjin: 1, hulao: 2, qunxiong: 3, guandu: 4, chibi: 5, jingnan: 6, shu: 7, hanzhong: 8, xiangfan: 9, yiling: 10, nanzheng: 11, beifa: 12 };

/** 本关事件段的故事名（P1 是伏兵冲阵；P2 起该段另有战场机缘事件）。 */
export const EVENT_NAMES: Record<string, string> = {
  huangjin: '黄巾伏兵', hulao: '西凉铁骑冲阵', qunxiong: '并州狼骑', guandu: '袁军弩阵', chibi: '水军跳帮', jingnan: '山越伏兵',
  shu: '蜀道伏兵', hanzhong: '坡上冲锋', xiangfan: '汉水暴涨', yiling: '吴军火攻', nanzheng: '蛮兵出洞', beifa: '魏军方阵',
};
/** 各关副将（避开本关首领；空 = 该关没有副将段）。 */
export const LIEUTENANTS: Record<string, readonly string[]> = {
  // 玩法逐章解锁（mechanic-rollout.md）：副将 2-2 才登场——第一章三关与 2-1 不设副将，第四段改「大军压境」（原 1-3 卜己、2-1 胡轸）
  huangjin: ['', '', ''], hulao: ['', '李肃', '李傕'], qunxiong: ['樊稠', '胡车儿', '纪灵'], guandu: ['郭图', '韩猛', '眭元进'],
  chibi: ['夏侯恩', '张允', '牛金'], jingnan: ['鲍隆', '邢道荣', '杨龄'], shu: ['高沛', '泠苞', '刘循'], hanzhong: ['夏侯德', '夏侯尚', '徐晃'],
  xiangfan: ['满宠', '于禁', '马忠'], yiling: ['谢旌', '潘璋', '韩当'], nanzheng: ['董荼那', '阿会喃', '金环三结'], beifa: ['戴陵', '王双', '郭淮'],
};

/** 副将专属图（美术会话，ArtStyle 的 lt_<章节键>_walk / _attack，4×4 每格 176）。登记 / 载到与否由调用处查（isV2Texture + textures.exists）。 */
export function lieutenantArt(chapter: number): { walk: string; attack: string; cell: number } | null {
  const key = Object.keys(CHAPTER_INDEX).find(k => CHAPTER_INDEX[k] === chapter);
  return key ? { walk: `lt_${key}_walk`, attack: `lt_${key}_attack`, cell: 176 } : null;
}

/** 本关有几段：第一章 4 / 5 / 5（v2：1-1 四段约 3.5 分、1-2 五段约 4 分、1-3 五段约 4.5–5 分），其余 5。 */
export function phaseCount(chapter: number, stage: number): 3 | 4 | 5 {
  if (chapter === 1) return stage <= 1 ? 4 : 5;
  return 5;
}
/** 第一章各关的段落时刻（秒）；1-3 同第二章起的标准时刻。 */
export const CH1_STARTS: Readonly<Record<number, readonly number[]>> = { 1: [0, 45, 100, 155], 2: [0, 50, 105, 160, 215] };
/** 按关的事件段名（第一章没有机缘，事件段是本关的场景事件）。 */
export const STAGE_EVENT_NAMES: Record<string, string> = { 'huangjin-1': '黄巾营寨', 'huangjin-2': '法坛伏兵', 'huangjin-3': '城下伏兵' };
/** 「大军压境」段名（没有就叫「大军压境」）。 */
export const SURGE_NAMES: Record<string, string> = { 'huangjin-2': '黄巾大军', 'huangjin-3': '城门死战', 'hulao-1': '西凉大军' };
/** 段落开始时的一句台词（左下对话卡；剧情关闭时不出）。键：章节 id-关。 */
export const PHASE_BARKS: Record<string, Partial<Record<PhaseKind, { who: string; id?: string; text: string }>>> = {
  'huangjin-1': { elite: { who: '张飞', id: 'zhangfei', text: '这些拿盾的倒有几分硬！' }, event: { who: '刘备', id: 'liubei', text: '烧了他们的营帐、砍倒黄天旗，乱其军心！' } },
  'huangjin-2': { event: { who: '简雍', id: 'jianyong', text: '法坛两边有动静——先打那些摇符水的道徒！' }, surge: { who: '张飞', id: 'zhangfei', text: '来得好，俺正杀得手顺！' } },
  'huangjin-3': { elite: { who: '斥候', text: '黄天骑来了！' }, surge: { who: '关羽', id: 'guanyu', text: '城门已开——杀进去！' } },
};

/**
 * 由原来的波次（名字）排出五段：先锋 = 原第 1 波名，精锐 = 原第 2 波名，事件 = 本章事件名，副将 = 「X 压阵」，首领 = 原最后一波名。
 * 三段关（1-1）沿用原时刻（0 / 45 / 90）；四段关去掉副将。
 */
/** 本关副将名（名册）。 */
export function stageLieutenant(key: string, stage: number, bossName: string): string { const n = LIEUTENANTS[key]?.[Math.max(0, Math.min(2, stage - 1))] ?? ''; return n && n !== bossName ? n : ''; }
export function buildPhasePlan(key: string, stage: number, waves: readonly WaveDef[], bossName: string): PhasePlan {
  const chapter = CHAPTER_INDEX[key] ?? 2, n = phaseCount(chapter, stage), names = waves.map(w => w.name);
  const first = names[0] ?? '先锋', second = names[1] ?? '精锐来袭', last = names[names.length - 1] ?? bossName + '决战';
  const lt0 = LIEUTENANTS[key]?.[Math.max(0, Math.min(2, stage - 1))] ?? '', lieutenant = lt0 && lt0 !== bossName ? lt0 : '';
  const sk = key + '-' + stage, event = STAGE_EVENT_NAMES[sk] ?? EVENT_NAMES[key] ?? '伏兵四起', S = PHASES.starts;
  const st = (chapter === 1 ? CH1_STARTS[stage] : undefined) ?? [S.vanguard, S.elite, S.event, S.lieutenant, S.boss];
  let phases: StagePhase[];
  if (n === 3) phases = [{ kind: 'vanguard', start: 0, name: first }, { kind: 'elite', start: 45, name: second }, { kind: 'boss', start: 90, name: last }];
  else if (n === 4) phases = [{ kind: 'vanguard', start: st[0], name: first }, { kind: 'elite', start: st[1], name: second }, { kind: 'event', start: st[2], name: event }, { kind: 'boss', start: st[3], name: last }];
  else phases = [{ kind: 'vanguard', start: st[0], name: first }, { kind: 'elite', start: st[1], name: second }, { kind: 'event', start: st[2], name: event },
    lieutenant ? { kind: 'lieutenant', start: st[3], name: lieutenant + '压阵' } : { kind: 'surge', start: st[3], name: SURGE_NAMES[sk] ?? '大军压境' }, { kind: 'boss', start: st[4], name: last }];
  const bossAt = phases[phases.length - 1].start;
  return { chapter, stage, phases, waves: phases.map(p => ({ start: p.start, name: p.name })), bossAt, lieutenant: phases.some(p => p.kind === 'lieutenant') ? lieutenant : undefined, event: phases.some(p => p.kind === 'event') ? event : undefined };
}

/** 刷怪时间轴倍率：原表按「原首领时刻」压缩过，关变长后按比例放慢（不低于 1）。 */
export function phasedPace(pace: number | undefined, oldBossAt: number, newBossAt: number): number {
  const p = pace ?? 1; if (newBossAt <= oldBossAt) return p;
  return Math.max(1, p * oldBossAt / newBossAt);
}
