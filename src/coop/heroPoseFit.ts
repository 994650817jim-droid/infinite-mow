import type { CharacterId } from '../data/characters';

// Median opaque figure height and foot baseline of the V2 walk cycle vs. standing action row.
// Measured from the source pixels offline so receiving a hit snapshot never reads back a texture.
export const companyHeroFit: Record<CharacterId,{heightRatio:number;walkFoot:number;actionFoot:number}> = {
  zhaoyun: {heightRatio:1.0000, walkFoot:169, actionFoot:217},
  guanyu: {heightRatio:0.9903, walkFoot:169, actionFoot:217},
  zhangfei: {heightRatio:0.9935, walkFoot:169, actionFoot:217},
  machao: {heightRatio:0.9935, walkFoot:169, actionFoot:217},
  huangzhong: {heightRatio:1.0033, walkFoot:169, actionFoot:217},
  zhuge: {heightRatio:1.0000, walkFoot:169, actionFoot:217},
  weiyan: {heightRatio:1.0000, walkFoot:169, actionFoot:217},
  liubei: {heightRatio:1.0000, walkFoot:169, actionFoot:217},
  pangtong: {heightRatio:1.0033, walkFoot:169, actionFoot:217},
  huangyueying: {heightRatio:1.0033, walkFoot:169, actionFoot:217},
  diaochan: {heightRatio:0.9967, walkFoot:169, actionFoot:217},
  sunshangxiang: {heightRatio:0.9870, walkFoot:169, actionFoot:217},
  lvbu: {heightRatio:0.9967, walkFoot:169, actionFoot:217},
  zhangliao: {heightRatio:1.0000, walkFoot:169, actionFoot:217},
  zhouyu: {heightRatio:1.0000, walkFoot:169, actionFoot:217},
  taishici: {heightRatio:1.0033, walkFoot:169, actionFoot:217},
  mengde: {heightRatio:1.0000, walkFoot:169, actionFoot:217},
  ganning: {heightRatio:0.7444, walkFoot:157, actionFoot:207},
  dianwei: {heightRatio:0.7541, walkFoot:157, actionFoot:207},
  sunquan: {heightRatio:0.7528, walkFoot:157, actionFoot:207},
  menghuo: {heightRatio:0.6473, walkFoot:157, actionFoot:207},
  zhurong: {heightRatio:0.7528, walkFoot:157, actionFoot:207},
};
