/** IS_DESKTOP selects the wide scene geometry. Input must be chosen independently. */
export let GAME_WIDTH = 540;
export let GAME_HEIGHT = 960;
export let IS_DESKTOP = false;
export let TOUCH_LANDSCAPE = false;
export let USE_JOYSTICK = true;
/** 渲染倍率：画布按 设计分辨率×RENDER_SCALE 实际绘制，各场景相机放大同倍数，逻辑坐标不变。
 * 解决 540×960 / 960×540 画布被拉伸到高分屏后发糊的问题。?hd=1|2|3 或 localStorage im_render_scale 可覆盖。 */
export let RENDER_SCALE = 1;
/** 指针的画布像素坐标 → 设计分辨率坐标（与界面摆放坐标一致）。 */
export function screenPoint(p: { x: number; y: number }): { x: number; y: number } {
  return { x: p.x / RENDER_SCALE, y: p.y / RENDER_SCALE };
}

/** The fixed stick reserves the same logical area at every canvas resolution. */
export function pointerInJoystickArea(pointer: {x:number; y:number}): boolean {
  if (!USE_JOYSTICK) return false;
  const p=screenPoint(pointer);
  if (TOUCH_LANDSCAPE) return Math.hypot(p.x - WIDE_STICK.x, p.y - (GAME_HEIGHT - WIDE_STICK.bottom)) <= WIDE_STICK.hit;
  return p.x < 180 && p.y > GAME_HEIGHT - 250;
}

export const WIDE_STICK = { x: 112, bottom: 102, radius: 64, hit: 94 } as const;

/** 启动前根据 URL / 本地偏好 / 设备自动选择布局。 */
export function initLayout(): boolean {
  let pref: string | null = null;
  try {
    pref = localStorage.getItem('im_layout');
  } catch {
    /* ignore */
  }
  const fromUrl = new URLSearchParams(window.location.search).get('layout');
  const touch = window.matchMedia('(pointer: coarse)').matches ||
    (navigator.maxTouchPoints > 0 && /iPhone|iPad|iPod|Android|Macintosh/.test(navigator.userAgent));
  // The original QR code uses layout=mobile. Keep that link on the phone UI.
  // layout=portrait is an explicit fallback, including for the old 540-wide tests.
  const choice = fromUrl || pref;
  TOUCH_LANDSCAPE = !window.imDesktop && (choice === 'landscape' || (touch && choice !== 'portrait'));
  IS_DESKTOP = !!window.imDesktop || TOUCH_LANDSCAPE || (choice ? choice === 'desktop' : window.innerWidth >= 900);
  USE_JOYSTICK = !IS_DESKTOP || TOUCH_LANDSCAPE;
  GAME_WIDTH = IS_DESKTOP ? 960 : 540;
  // 手机竖屏：宽固定540，高度按屏幕比例延伸（9:16→960，19.5:9约1170，最高1280），消除长屏上下黑边。
  // 960以内的设计坐标保持不变；新增高度由各场景按 GAME_HEIGHT 贴底或居中处理。?tall=0 可关闭。
  GAME_HEIGHT = IS_DESKTOP ? 540 : mobileHeight();
  RENDER_SCALE = pickRenderScale();
  return IS_DESKTOP;
}

function mobileHeight(): number {
  if (new URLSearchParams(window.location.search).get('tall') === '0') return 960;
  const w = window.innerWidth, h = window.innerHeight;
  if (!(w > 0 && h > 0)) return 960;
  return Math.round(Math.min(1280, Math.max(960, 540 * h / w)) / 2) * 2;
}

/** 手机 / 低内存设备（iOS、触屏小屏、deviceMemory ≤ 4；?lores=1 强制开、?lores=0 强制关；桌面版 Electron 不算）。
 *  用于：大图缩半（systems/LowResTextures）、精简启动（systems/LeanBoot）、默认渲染倍率 1。 */
export const LOW_MEM = ((): boolean => {
  try {
    const q = new URLSearchParams(location.search).get('lores');
    if (q === '1') return true;
    if (q === '0') return false;
    if ((window as unknown as { imDesktop?: unknown }).imDesktop) return false;
    const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
    const touchSmall = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900;
    return ios || touchSmall || (typeof mem === 'number' && mem <= 4);
  } catch { return false; }
})();

function pickRenderScale(): number {
  let forced: string | null = new URLSearchParams(window.location.search).get('hd');
  if (!forced) try { forced = localStorage.getItem('im_render_scale'); } catch { /* ignore */ }
  const n = Number(forced);
  if (forced && [1, 2, 3].includes(n)) return n;
  // 手机默认 1 倍（2026-11-18 实测：2 倍画布连同 Phaser 各全屏帧缓冲，在首页就多占约 390 MB 显存，是 iOS 页面崩溃的大头）；?hd= / 设置里仍可改
  if (LOW_MEM) return 1;
  // 按实际显示像素选择：显示区域比设计分辨率大 1.25 倍以上才提升到 2 倍，默认最高 2 倍以控制填充开销。
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const fit = Math.min(window.innerWidth / GAME_WIDTH, window.innerHeight / GAME_HEIGHT) * dpr;
  return fit >= 1.25 ? 2 : 1;
}

/** 切换布局：写偏好并刷新页面（画布尺寸需重建）。 */
export function switchLayout(mode: 'desktop' | 'mobile'): void {
  try {
    localStorage.setItem('im_layout', mode === 'mobile' ? 'portrait' : mode);
  } catch {
    /* ignore */
  }
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete('layout');
    window.history.replaceState({}, '', url.toString());
  } catch {
    /* ignore */
  }
  window.location.reload();
}

export const TITLE_FONT = '"IMWarTitle","STKaiti","KaiTi",serif';
export const HEADING_FONT = '"IMWarHeading","Noto Serif SC","Songti SC","SimSun",serif';
export const FONT = '"PingFang SC","Microsoft YaHei","Noto Sans SC",Arial,sans-serif';

export const COLORS = {
  bg: '#14100c',
  ink: 0x0b0906,
  panel: 0x1d1712,
  panelLight: 0x2a211a,
  gold: 0xe8c76a,
  goldDark: 0x9a7a34,
  red: 0xd24b3f,
  jade: 0x4fd1a5,
  white: 0xf5efe6,
  grey: 0x8a8078,
  hp: 0xe04a3a,
  xp: 0x5ac8fa,
  steel: 0xb9c2cc,
} as const;

/** 数值平衡：集中在此处，方便改数值不碰逻辑。 */
/** 电脑布局战场镜头倍数（用户「镜头拉远 10–15%」，统筹定 0.88）：只缩战场，HUD 分到 UI 镜头保持原大小（GameScene.setupUiCamera）。手机布局不缩。 */
export const BATTLE_ZOOM_DESKTOP = .88;

export const BALANCE = {
  player: {
    maxHp: 100,
    speed: 178,
    radius: 16,
    invuln: 0.6,
    pickupRadius: 95,
  },
  gameTime: 360,
  bossTime: 300,
  enemyCap: 150,
  /** 普通刷兵离主将多远（用户：「敌军刷在屏幕外更远处」）：镜头可见范围半对角线 + pad + 0～jitter 随机；帐篷 / 城门 / 伏兵等固定来路不走这里。 */
  spawnRing: { pad: 140, jitter: 160 },
  enemyCapLow: 100,
  /** 首领在场时刷杂兵（2026-11-18 用户：boss 出来后减少小兵生成）：同屏上限、刷兵间隔、每次数量的倍率。 */
  // xpMul：首领在场时杂兵经验倍率（2026-11-18 平衡方案 A：少刷兵后首领战经验约少一半，×2 补回）
  bossSpawn: { capMul: .5, intervalMul: 2, burstMul: .5, xpMul: 2 },
  /** 首领走路提速（2026-11-19 用户：「boss 移动速度都很慢，我在骑着马的时候打 boss」；systems/BossPace）：朝主将走时 ×walkMul；离主将 chaseFrom 起渐增，到 chaseFull 再 ×chaseMul（追击）；
   *  一帧位移超过 def.speed × walkCap 的算招式位移（冲锋 / 突进），不放大。主将步行约 178、骑马约 196～210。 */
  bossPace: { walkMul: 1.3, chaseMul: 2, chaseFrom: 300, chaseFull: 500, walkCap: 1.8 },
  eliteFirst: 55,
  eliteInterval: 60,
  critMultiplier: 1.8,
  maxWeapons: 4,
  maxWeaponLevel: 5,
} as const;

export const DEPTH = {
  ground: 0,
  deco: 4,
  gem: 8,
  enemy: 20,
  player: 30,
  blade: 32,
  projectile: 40,
  fx: 45,
  dmgText: 50,
  hud: 1000,
  overlay: 1500,
} as const;

/** Shared ground-contact ordering, bounded below weapon and effect layers. */
export function actorDepth(footY: number): number {
  return DEPTH.enemy + 1 + Math.atan(footY / 256) / Math.PI * 1.8;
}
