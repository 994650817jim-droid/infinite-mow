import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import { TROOPS, type TroopKind } from '../data/legion';
import { fieldButton, fieldLabel, fieldPanel, fieldStyle as S } from './FieldCard';
import { padNavigator } from './PadNavigator';
import { isEnglish } from '../i18n/language';

const portraitKey = (kind: TroopKind) => 'recruit_bust_' + kind;
export function preloadRecruitPortraits(scene: Phaser.Scene, kinds: Iterable<TroopKind>) {
  for (const kind of new Set(kinds)) if (!scene.textures.exists(portraitKey(kind)))
    scene.load.image(portraitKey(kind), 'assets/troop-portraits-v2/' + kind + '_portrait.webp');
}

interface Offer { kinds: readonly TroopKind[]; level: number; count: number; price: number; funds: number; army: number }
export function drawRecruitCard(scene: Phaser.Scene, root: Phaser.GameObjects.Container, offer: Offer,
  enter: boolean, buy: (kind: TroopKind) => void) {
  const mobile = GAME_WIDTH < 600;
  const w = Phaser.Math.Clamp(offer.kinds.length * 110 + 2*S.inset, 360, mobile ? 496 : 560);
  const englishRows = isEnglish() && offer.kinds.length >= 4;
  const cardH = (mobile ? 80 : 64) + (englishRows ? 20 : 0), h = 57 + cardH;
  const x = (GAME_WIDTH - w)/2, y = GAME_HEIGHT - (mobile ? 258 : 69) - h;
  const canBuy = offer.funds >= offer.price;
  const focused = padNavigator()?.focused;
  const previous = focused?.parentContainer === root ? focused.name : undefined;
  scene.tweens.killTweensOf(root);
  root.removeAll(true);
  root.setPosition(x, y).setVisible(true).setAlpha(1);
  root.add(fieldPanel(scene, w, h));
  const heading = fieldLabel(scene, 32, 14, '点兵招募', 18, S.ivory, true);
  root.add(heading);
  root.add(fieldLabel(scene, Math.max(121, heading.x + heading.width + 12), 15, offer.level+' 阶', 14, S.metal));
  root.add(fieldLabel(scene, w-S.inset, 15, '兵力 '+offer.army, 14, S.muted).setOrigin(1, .5));
  const footerY = h - 13;
  const status = fieldLabel(scene, S.inset, footerY, '每次 '+offer.count+' 人 · '+offer.price+' 钱', mobile ? 16 : 14, S.metal);
  root.add([status, fieldLabel(scene, w-S.inset, footerY, '持有 '+offer.funds+' 钱', mobile ? 16 : 14,
    canBuy ? S.muted : S.error).setOrigin(1, .5)]);
  const cellW = (w - 2*S.inset - (offer.kinds.length-1)*S.gap) / offer.kinds.length;
  offer.kinds.forEach((kind, i) => {
    const cx = S.inset + cellW/2 + i*(cellW+S.gap), cy = 30+cardH/2;
    const name = 'gauntlet-recruit-'+kind;
    const hit = fieldButton(scene, root, cx, cy, cellW, cardH, TROOPS[kind].name, canBuy, () => {
      if (canBuy) buy(kind);
      else status.setText('钱币不足 · 还差 '+(offer.price-offer.funds)+' 钱').setColor(S.error);
    }, cardH, cardH/2-14);
    hit.setName(name).setData('padDefault', previous ? name === previous : i === 0);
    const portraitHeight = cardH - (englishRows ? 49 : 29);
    const img = scene.add.image(cx, cy-(englishRows ? 19 : 10), portraitKey(kind));
    img.setScale(portraitHeight/Math.max(img.width, img.height)).setAlpha(canBuy ? 1 : .55);
    root.add(img);
  });
  if (enter) scene.tweens.add({targets:root,y:{from:y+4,to:y},alpha:{from:.25,to:1},duration:S.enterMs,ease:'Sine.Out'});
}
