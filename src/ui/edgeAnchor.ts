import { GAME_HEIGHT, GAME_WIDTH, IS_DESKTOP } from '../config';

/** 屏外箭头可停的边框（屏幕坐标）。 */
export interface EdgeBox { top: number; bottom: number; left: number; right: number }

/**
 * 屏外提示箭头贴边的位置（机缘事件 / 回血点 / 军令箭头共用）。
 * 2026-12-11 用户：「事件提示指向针应该靠边缘点」——电脑布局原来离上下边 100px、右边 110–140px，箭头浮在画面里。
 * 电脑布局改为贴近屏幕边（上 64、下 44、左右 36 / 44），只在三块 HUD 处让开：
 * 左上主将状态框（250×260）、右上小地图 / 设置 / 行囊（右 260 × 上 170）、右侧星图 / 护阵圆钮列（右 110，y > 290）。
 * 手机布局不变，用调用方原来的边框 mobile。
 */
export function edgeAnchor(sx: number, sy: number, mobile: EdgeBox, desktopTop = 64): { x: number; y: number; a: number; dx: number; dy: number } {
  const W = GAME_WIDTH, H = GAME_HEIGHT, cx = W / 2, cy = H / 2;
  const b = IS_DESKTOP ? { top: desktopTop, bottom: H - 44, left: 36, right: W - 44 } : mobile;
  const a = Math.atan2(sy - cy, sx - cx), dx = Math.cos(a), dy = Math.sin(a);
  const tx = dx > 0 ? (b.right - cx) / dx : dx < 0 ? (b.left - cx) / dx : Infinity;
  const ty = dy > 0 ? (b.bottom - cy) / dy : dy < 0 ? (b.top - cy) / dy : Infinity;
  const t = Math.min(tx, ty), onSide = tx <= ty;
  let x = cx + dx * t, y = cy + dy * t;
  if (!IS_DESKTOP) { if (x < 250 && y < 260) x = 250; return { x, y, a, dx, dy }; }
  if (x < 250 && y < 260) { if (onSide) y = 260; else x = 250; }
  if (x > W - 260 && y < 170) { if (onSide) y = 170; else x = W - 260; }
  if (onSide && dx > 0 && y > 290) x = W - 110;
  return { x, y, a, dx, dy };
}
