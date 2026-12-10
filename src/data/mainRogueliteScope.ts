/** The first chapter keeps its existing unlock/tutorial sequence. Dedicated
 * arc scenes use "qunxiong" internally, including the later historical arcs. */
const campaignScenes: Readonly<Record<string,string>> = {
  hulao:'GameScene', qunxiong:'ThirdGameScene', guandu:'GuanduGameScene',
  chibi:'ChibiGameScene', jingnan:'JingnanGameScene', shu:'ShuGameScene',
  hanzhong:'HanzhongGameScene', xiangfan:'XiangfanGameScene', yiling:'YilingGameScene',
  nanzheng:'NanzhengGameScene', beifa:'BeifaGameScene',
};
interface CampaignMode {
  arc:string; scene:string; encounter?:string; hard:boolean; preview:boolean; replay:boolean; test:boolean;
}
export function ordinaryVariantCampaign(mode:CampaignMode):boolean {
  if (mode.hard || mode.preview || mode.test || mode.replay) return false;
  return campaignScenes[mode.arc] === mode.scene &&
    (!mode.encounter || (mode.scene !== 'GameScene' && mode.encounter === 'qunxiong'));
}
