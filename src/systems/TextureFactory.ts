import Phaser from 'phaser';

type Painter = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
function makeTexture(scene: Phaser.Scene, key: string, w: number, h: number, paint: Painter): void {
  if (scene.textures.exists(key)) return;
  const texture = scene.textures.createCanvas(key, w, h);
  if (!texture) return;
  paint(texture.context, w, h);
  texture.refresh();
}

/** 正式素材到位后：384x384、4x4、每格 96x96，行顺序 下/左/右/上。 */
export function registerWalkSheet(scene: Phaser.Scene): void {
  const dirs = ['down', 'left', 'right', 'up'];
  for (const sheetKey of ['hero_walk_sheet', 'guanyu_walk_sheet', 'huangzhong_walk_sheet', 'zhangfei_walk_sheet', 'huangyueying_walk_sheet', 'sunshangxiang_walk_sheet', 'diaochan_walk_sheet', 'pangtong_walk_sheet', 'liubei_walk_sheet', 'weiyan_walk_sheet', 'machao_walk_sheet', 'sun_maid_walk', 'enemy_infantry_walk_sheet', 'enemy_shield_walk_sheet', 'enemy_archer_walk_sheet', 'enemy_cavalry_run_sheet', 'enemy_officer_walk_sheet', 'shu_swordsman_walk_sheet', 'shu_archer_walk_sheet', 'shu_spearman_walk_sheet', 'zhuge_walk_sheet']) {
    if (!scene.textures.exists(sheetKey)) continue;
    const texture = scene.textures.get(sheetKey);
    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 4; col += 1) {
        texture.add(`${dirs[row]}_${col}`, 0, col * 96, row * 96, 96, 96);
      }
    }
  }
  // 骑兵冲锋表：4 行（方向）x 2 列（预警/冲锋）
  if (scene.textures.exists('enemy_cavalry_charge_sheet')) {
    const texture = scene.textures.get('enemy_cavalry_charge_sheet');
    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 2; col += 1) {
        texture.add(`chg_${dirs[row]}_${col}`, 0, col * 96, row * 96, 96, 96);
      }
    }
  }
  // 蜀国枪兵攻击表：4 行（方向）x 2 列（蓄力/前刺）
  if (scene.textures.exists('shu_spearman_attack_sheet')) {
    const texture = scene.textures.get('shu_spearman_attack_sheet');
    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 2; col += 1) {
        texture.add(`atk_${dirs[row]}_${col}`, 0, col * 96, row * 96, 96, 96);
      }
    }
  }
  // 蜀国弓兵攻击表：4 行（方向）x 2 列（拉弓/放箭）
  if (scene.textures.exists('shu_archer_attack_sheet')) {
    const texture = scene.textures.get('shu_archer_attack_sheet');
    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 2; col += 1) {
        texture.add(`atk_${dirs[row]}_${col}`, 0, col * 96, row * 96, 96, 96);
      }
    }
  }
  // 蜀国刀兵攻击表：4 行（方向）x 2 列（蓄力/横砍）
  if (scene.textures.exists('shu_swordsman_attack_sheet')) {
    const texture = scene.textures.get('shu_swordsman_attack_sheet');
    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 2; col += 1) {
        texture.add(`atk_${dirs[row]}_${col}`, 0, col * 96, row * 96, 96, 96);
      }
    }
  }
  // 弓兵攻击表：4 行（方向）x 2 列（拉弓/放箭）
  if (scene.textures.exists('enemy_archer_attack_sheet')) {
    const texture = scene.textures.get('enemy_archer_attack_sheet');
    for (let row = 0; row < 4; row += 1) {
      for (let col = 0; col < 2; col += 1) {
        texture.add(`atk_${dirs[row]}_${col}`, 0, col * 96, row * 96, 96, 96);
      }
    }
  }
}

/** 正式行走图未到位前，用赵云立绘生成四方向 + 4 帧的临时步态。 */
export function createWalkPlaceholders(scene: Phaser.Scene): void {
  if (!scene.textures.exists('hero_zhaoyun')) return;
  if (scene.textures.exists('hero_walk_sheet')) return;
  if (scene.textures.exists('hero_walk_down_0')) return;
  const source = scene.textures.get('hero_zhaoyun').getSourceImage() as HTMLCanvasElement;
  const dirs: Array<'down' | 'left' | 'right' | 'up'> = ['down', 'left', 'right', 'up'];
  const bobs = [0, -3, 0, -3];
  for (const dir of dirs) {
    for (let frame = 0; frame < 4; frame += 1) {
      makeTexture(scene, `hero_walk_${dir}_${frame}`, 96, 96, (ctx) => {
        ctx.save();
        if (dir === 'left') {
          ctx.translate(96, 0);
          ctx.scale(-1, 1);
        }
        const bob = bobs[frame];
        // 放大到 112 后按脚底对齐，保证和静态立绘大小接近
        ctx.drawImage(source, -8, -16 + bob, 112, 112);
        ctx.restore();
      });
    }
  }
}

export function createGameTextures(scene: Phaser.Scene): void {
  const copy = (key: string, source: string, w: number, h: number, frame?: number): void => {
    if (scene.textures.exists(key) || !scene.textures.exists(source)) return;
    const f = scene.textures.getFrame(source, frame);
    if (!f) return;
    makeTexture(scene, key, w, h, ctx => ctx.drawImage(f.source.image as CanvasImageSource, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, w, h));
  };
  // Static character art can fall back to a first walk frame while an optional file is missing.
  for (const [key, sheet] of [
    ['hero_zhaoyun', 'hero_walk_sheet'], ['enemy_infantry', 'xiliang_infantry_walk'],
    ['enemy_shield', 'xiliang_shield_walk'], ['enemy_archer', 'xiliang_archer_walk'],
    ['enemy_elite', 'xiliang_elite_walk'], ['enemy_cavalry', 'xiliang_cavalry_walk'],
    ['boss_zhangjiao', 'yellow_shaman_walk'], ['boss_lubu', 'lvbu_walk_sheet'],
  ] as const) {
    if (scene.textures.exists(key) || !scene.textures.exists(sheet)) continue;
    const art = scene.textures.get(sheet).getSourceImage() as HTMLImageElement;
    const cell = Math.floor(art.width / 4);
    makeTexture(scene, key, cell, cell, ctx => ctx.drawImage(art, 0, 0, cell, cell, 0, 0, cell, cell));
  }
  copy('icon_passive', 'icon_1', 64, 64);
  copy('icon_rare', 'icon_3', 64, 64);
  copy('ground', 'ground_ai', 128, 128);
  copy('ground_hulao', 'ground_ai2', 128, 128);
  copy('gem_small', 'gem_tok_small', 12, 14, 0);
  copy('gem_large', 'gem_tok_large', 16, 18, 0);
  for (const [key, source] of [['gem_small', 'orb'], ['gem_large', 'flame']] as const)
    copy(key, source, key === 'gem_small' ? 12 : 16, key === 'gem_small' ? 14 : 18);
}
