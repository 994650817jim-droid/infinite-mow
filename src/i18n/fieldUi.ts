const fieldUi: Record<string, string> = {
  '\n点按锦囊使用 · 限持 1 个': '\nTap the stratagem to use · Limit 1',
  '回复 30% 生命\n点按药囊服用\n药囊满时立即服用': 'Restore 30% HP\nTap the pouch to use\nUsed now if the pouch is full',
  '拖动左下角摇杆移动': 'Drag the lower-left stick to move', '点按收起舆图': 'Tap to close the map', '点击继续战斗': 'Tap to resume',
  '甲胄': 'Armor', '头盔': 'Helm', '战靴': 'Boots', '信物': 'Token', '遗珍': 'Relic', '首领遗珍': 'Boss Relic', '坐骑': 'Mount',
  '未穿戴 {0} / {1}': 'Unequipped {0} / {1}', '生命低于 35% 时，伤害 +25%': '+25% damage below 35% HP',
  '束发三叉，威风凛凛': 'Three prongs crown the knot of hair.', '未获得': 'Locked',
  '青骢': 'Dapple Gray', '黄骠马': 'Golden Horse', '赤兔': 'Red Hare', '乌骓': 'Black Charger', '骡车': 'Mule Cart',
  '骅骝': 'Chestnut', '绝影': 'Shadowless', '大宛马': 'Ferghana Horse', '的卢': 'Dilu', '白马': 'White Horse', '驽马': 'Workhorse',
  '汜水关击败华雄': 'Defeat Hua Xiong at Sishui Pass.', '荥阳击败徐荣': 'Defeat Xu Rong at Xingyang.',
  '人中吕布，马中赤兔 · 天下地图挑战关「三英战吕布」首胜': 'Win Three Heroes vs. Lü Bu on the world map.',
  '群雄割据第一关首领': 'Defeat the first Warlords boss.', '群雄割据第二关首领': 'Defeat the second Warlords boss.',
  '群雄割据章末首领': 'Defeat the final Warlords boss.', '官渡第一关首领': 'Defeat the first Guandu boss.',
  '宛城舍身救主 · 官渡章末首领': 'Defeat the final Guandu boss.', '赤壁第一关首领': 'Defeat the first Red Cliffs boss.',
  '一跃三丈过檀溪 · 赤壁章末首领': 'Defeat the final Red Cliffs boss.', '荥阳':'Xingyang',
  '义军':'Rebel Army','黄巾余党':'Yellow Turban Remnants','汉廷':'Han Court','刘焉 / 刘璋':'Liu Yan / Liu Zhang',
};
for (const [source, name] of Object.entries({
  '武器伤害':'Weapon damage', '攻击速度':'Attack speed', '暴击率':'Crit chance', '生命上限':'Max HP', '移动速度':'Move speed',
  '受到伤害':'Damage taken', '拾取范围':'Pickup range', '经验获取':'XP gain', '友军伤害':'Ally damage', '每秒回血':'HP/sec', '首领精锐伤害':'Boss and elite damage',
})) {
  fieldUi[source] = name;
  for (const sign of ['+', '−', '-']) fieldUi[source + ' ' + sign + '{0}'] = name + ' ' + sign + '{0}';
}


Object.assign(fieldUi,{
  '三国天下':'Three Kingdoms','三国天下 · 义军起势':'Rise of the Volunteer Army','全国':'Overview','义军营寨':'Volunteer Camp','营寨招募':'Reserve Recruitment',
  '招募1人':'Recruit','招募 1 人':'Recruit','查看后四兵种':'Next units','查看前四兵种':'Previous units','后备 {0}':'Reserve: {0}','后备 {0} 人':'Reserve: {0}',
  '{0}钱币/人':'{0} coins each','{0} 钱币 / 人':'{0} coins each','军营 Lv.{0} 解锁':'Barracks Lv.{0}',
  '钱币 {0} · 后备 {1}人':'Coins {0} · Reserves {1}','钱币 {0}':'Coins {0}','后备 {0}人':'Reserves {0}',
  '每次出征最多带 2 名后备 + 军营增援':'Bring up to 2 reserves plus barracks reinforcements.',
  '最多携带2名后备 + 军营增援，存活归营；中途放弃不返还':'Bring up to 2 reserves plus reinforcements. Survivors return unless you abandon the battle.',
  '新招兵种优先出征，超出编制的士兵继续留守。':'New unit types deploy first. Extra soldiers stay in reserve.',
  '天下地图 · 出征':'World Map','营中已设马厩：点马厩换马':'Your stables are ready. Select them to change mounts.',
  '主帐可扩建为州府（钱币 {0}）':'Upgrade HQ to a provincial capital ({0} coins).','有 {0} 星未点':'{0} unspent stars','主帐「武将谱」里点亮':'Spend them in Hero Records at HQ.',
  '每战产出：钱币 +{0}':'Battle income: +{0} coins','每战 钱币 +{0}':'+{0} coins per battle','城池 {0}':'Cities: {0}',
  '一键穿戴':'Auto-equip','二章通关开放':'Clear Ch. 2','要换粮？去军需商人「出售兵装」':'Sell spare gear to the quartermaster.','尚未穿戴兵装 · 点行囊中的道具穿戴':'No gear equipped. Select an item to equip it.',
  '中原':'Central Plains','玩家领地':'Your territory','从义军营寨出发，建设后再次出征。':'Build up your camp before your next campaign.','已平定（3/3 关）':'Cleared (3/3 stages)',
  '史事已定，不再出征':'Campaign complete','按史事时序逐章解锁。':'Chapters unlock in historical order.',
  '进行中：已过 {0}/3 关':'In progress: {0}/3 cleared','主将 {0}':'Commander: {0}','随行 {0}':'Companions: {0}','详情':'Details',
  '战斗中的随军钱币只在本局有效，战后另结算营寨钱币。':'Field coins last for this run. Camp coins are awarded after battle.',
  '拖动查看 · 滚轮/双指缩放 · 点城池查看':'Drag to pan · Scroll or pinch to zoom · Select a city','未解锁：通关第{0}章「{1}」后解锁':'Clear Chapter {0}, {1}, to unlock.',
  '未解锁：通关第{0}章「{1}」后开放':'Clear Chapter {0}, {1}, to unlock.','本关军情':'Battle Intel','摧毁洛阳敌营，迎战吕布':'Destroy the Luoyang camp and face Lü Bu.',
  '吕布横扫与蓄力冲锋 · 三波后吕布出阵':'Lü Bu enters after three waves. Watch for sweeps and charges.',
  '奖励：首胜得名马「赤兔」（入马厩）· 钱币 +{0}':'First win: Red Hare joins your stable, plus {0} coins.',
  '从零开局':'Start fresh','十阵斩将':'Ten boss fights','{0} 阵连斩':'{0} rounds','通关后可继续无尽':'Endless play unlocks after victory.',
  '从零开局（1 级、不带战役成长）· 每阵割草 {0} 秒，名将带亲兵杀到；斩将后战利品三选一':'Start at Lv. 1 without campaign bonuses. Fight for {0} seconds, defeat the general and escort, then choose one of three rewards.',
  '奖励：按斩将数给钱币、武学残卷 · 不影响战役进度':'Earn coins and scroll fragments for each general defeated. Campaign progress is separate.',
  '选将 · 名将连战幸存者':'Choose a Hero','名将连战幸存者':'Generals’ Gauntlet','司隶':'Sili','冀州':'Jizhou','豫州':'Yuzhou',
  '公元{0}年（{1}）':'AD {0} ({1})','讲武堂':'War Academy','军需':'Supply','兵略':'Tactics','武备':'Arms','随行操练':'Retinue Drills','旅商':'Merchant',
  '返回天下地图':'World Map','县城':'County Seat','州府':'Provincial Capital','县城主帐':'County HQ','主帐':'HQ','军营':'Barracks','粮仓':'Granary','农田':'Farm','府衙':'City Hall','募兵所':'Muster Hall','屯田':'Garrison Farm','麒麟阁':'Qilin Pavilion','招贤馆':'Recruit Hall','马厩':'Stables','许昌':'Xuchang',
  '义军中枢，决定营寨规模；其它建筑的等级不能高于主帐。':'HQ sets the size of your camp and the level cap for its buildings.',
  '操练义军，招募后备兵；升级解锁新兵种。':'Train troops and recruit reserves. Upgrades unlock new units.',
  '营外良田，每打完一仗收一次粮。':'Harvest after each battle.','研习兵法、改良军械：研究科技。':'Research tactics, supplies and equipment.',
  '养马换马之所：第一章通关后营中自动设立；只能在营中休整时换马。':'Keep and change mounts here. The stables open after Chapter 1. Change mounts while resting in camp.',
  '广积粮：后备兵吃得少，荒时可开仓募兵。':'Reduce reserve upkeep and use stored grain to recruit troops.',
  '延揽四方英才：招募武将，随你出征。':'Recruit officers to accompany you in battle.','奇观：图画功臣、表彰忠义，天下英雄慕名来投。':'Honor distinguished officers and attract heroes from across the realm.',
  '一城之治所，决定城池等级；其它建筑的等级不能高于府衙。':'City Hall sets the level cap for other buildings.',
  '兵农合一，开荒屯田。每打完一仗收一次粮。':'Your garrison farms the land. Collect income after each battle.','招募本地子弟，补充后备。':'Recruit local troops to replenish your reserves.',
  '扩建为州府':'A provincial capital','建成后':'Once built','现在':'Current','下一级':'Next','需要':'Requires','尚未建造':'Unbuilt',
  '建造':'Build','升级到 Lv{0}':'Upgrade to Lv.{0}','未建':'Unbuilt','已满级':'Max level','已达最高等级':'At maximum level',
  '军需 {0}/{1}':'Supply {0}/{1}','武备 {0}/{1}':'Arms {0}/{1}','兵略 {0}/{1}':'Tactics {0}/{1}',
  '回血药':'Healing Potions','良药':'Potent Medicine','医术':'Medicine','募兵有方':'Efficient Recruitment','刀枪操练':'Melee Drills','弓弩操练':'Ranged Drills','重盾操练':'Shield Drills','骑戟精锐':'Elite Troops','磨砺兵刃':'Honed Blades','坚甲':'Reinforced Armor','操练':'Training','百炼':'Tempered Steel',
  '出征开局药囊里带 2 份回血药，每份回复 30% 生命（Q 键 / 用药按钮）':'Start with two potions that each restore 30% HP. Press Q or tap Heal.',
  '军医治疗量 +12%':'Medics heal 12% more.','每场出征的钱币收益 +15%':'+15% coins per battle.','招募后备兵花费 −10%':'Reserve recruitment costs 10% less.',
  '刀盾兵、长枪兵出征开局即为 Lv2':'Swordsmen and spearmen start at Lv. 2.','弓箭兵、连弩兵出征开局即为 Lv2':'Archers and crossbowmen start at Lv. 2.',
  '重盾兵、军医出征开局即为 Lv2':'Shield guards and medics start at Lv. 2.','轻骑兵、精锐戟兵出征开局即为 Lv2':'Light cavalry and elite halberdiers start at Lv. 2.',
  '第{0}层':'Tier {0}','研究 {0}':'Research {0}','需要：{0}':'Requires: {0}','{0}钱币':'{0} coins',
  '招募后备':'Recruit reserves','研究科技':'Research','战功换残卷':'Trade merit','操练随从':'Train retinue','进入招贤馆':'Recruit officers','进入马厩':'Visit stables',
  '一键穿戴 · {0} 换上 {1} 件更好的兵装':'Auto-equipped {1} upgrades for {0}.','身上已是行囊里最好的兵装':'Already wearing the best gear in your bag.',
  '军需商人 · 旅商':'Quartermaster','随军钱币 {0}':'Field coins {0}','钱币不足':'Not enough coins','每位武将星 +1':'+1 star per hero',
  '将阶 {0}/{1}':'Rank {0}/{1}','上限 {0}':'cap {0}','随行':'Following','兵器':'Weapon','被动':'Passive',
});

const facilityNames = ['主帐','义军营寨主帐','县城主帐','州府主帐','府衙','讲武堂','军营','马厩','招贤馆','粮仓','农田','募兵所','屯田','麒麟阁'];
for (const name of facilityNames) {
  const en = fieldUi[name] ?? 'Headquarters';
  fieldUi[name + ' Lv{0}'] = en + ' Lv.{0}';
  fieldUi['＋ ' + name] = '+ ' + en;
}
for (const [source,en] of Object.entries({
  '规模：{0}；可建 Lv{1} 建筑':'{0}, building cap Lv.{1}', '规模：{0}；可建全部 Lv3 建筑':'{0}, all buildings can reach Lv.3',
  '可研究第 {0} 层科技（军需 / 兵略 / 武备）':'Research tier {0} in Supply, Tactics and Arms.',
  '可招 {0} 种兵（刀盾、长枪、弓箭）；出征开局增援 {1} 人':'Recruit {0} unit types: sword, spear and bow. Starting reinforcements: {1}.',
  '可招 {0} 种兵（本级解锁 {1}）；出征开局增援 {2} 人':'Recruit {0} unit types, including {1}. Starting reinforcements: {2}.',
  '可养马 {0} 匹；在此更换坐骑':'Keep up to {0} horses and switch mounts here.',
  '每场出征后产钱币 {0}；战场钱币收益 +{1}%':'Earn {0} coins after battle, plus {1}% field coin income.',
  '后备兵口粮 −{0}%；每季可开仓募兵 {1} 人':'Reserve upkeep −{0}%. Raise {1} troops per season.',
  '席位 {0} · 随行 {1} 人':'{0} seats · {1} companions',
  '出征时伤害 +6%、主将生命 +6%、每位武将星 +1':'+6% damage, +6% commander HP and +1 star per hero.',
  '城池等级 {0}；基础钱币产出 +{1}%':'City level {0}, base coin income +{1}%.','每战产钱币 +{0}':'+{0} coins per battle.',
  '每战送后备兵 {0} 人（军营已解锁的基础兵种）':'Gain {0} reserves after each battle from basic units unlocked at the barracks.',
})) {
  fieldUi[source]=en;
  for (const [prefix,label] of [['现在：','Current: '],['下一级：','Next: '],['建成后：','Once built: ']]) fieldUi[prefix+source]=label+en;
}
Object.assign(fieldUi,{
  '练兵 Lv.{0} / {1}：全体部曲生命、伤害 ×{2}；下一级 ×{3}':'Training Lv.{0}/{1}: troop HP and damage ×{2}, next ×{3}.',
  '城池 {0} · 每战 钱币 +{1}':'Cities {0} · +{1} coins per battle','有 {0} 星未点 · 主帐「武将谱」里点亮':'{0} unspent stars. Open Hero Records at HQ.',
  '伤害+{0}%':'Damage +{0}%','生命+{0}% 攻速+{1}%':'HP +{0}%, attack speed +{1}%',
  '兵器　伤害+{0}% → 伤害+{1}%':'Weapon: damage +{0}% → +{1}%',
  '被动　生命+{0}% 攻速+{1}% → 生命+{2}% 攻速+{3}%':'Passive: HP +{0}% → +{2}%, speed +{1}% → +{3}%',
  'Lv {0} / 上限 {1}':'Lv.{0}/{1}','{0} Lv {1} / 上限 {2}':'{0} Lv.{1}/{2}',
});

Object.assign(fieldUi,{
  '当阳长坂':'Changban','长坂':'Changban','延津':'Yanjin','乌巢':'Wuchao','江陵':'Jiangling','桂阳':'Guiyang','零陵':'Lingling','长沙':'Changsha','葭萌':'Jiameng Pass','乌戈':'Wuge','孟获蛮洞':'Meng Huo’s Stronghold','罾口川':'Zengkou River','麦城':'Maicheng','长安':"Chang’an",'宛城':'Wancheng','寿春':'Shouchun',
  '中平元年':'Zhongping 1','初平元年':'Chuping 1','初平三年':'Chuping 3','建安十六年':"Jian’an 16",'章武二年':'Zhangwu 2','建兴十二年':'Jianxing 12',
  '公元192年（初平三年）':'192 AD (Chuping 3)','公元211年（建安十六年）':'211 AD (Jian’an 16)','公元222年（章武二年）':'222 AD (Zhangwu 2)','公元234年（建兴十二年）':'234 AD (Jianxing 12)',
  '已平定（3/3 关） · 史事已定，不再出征':'Cleared (3/3 stages). Campaign complete.',
  '第贰章 · 讨伐董卓 · 详情':'Ch. 2 · Against Dong Zhuo · Details','2-2 荥阳':'2-2 Xingyang','义军县城':'Volunteer County Seat','讨董前夕':'Before the Coalition','2-3 火烧洛阳':'2-3 Burning of Luoyang',
  '下一步 · {0}':'Next: {0}','城池':'Cities','钱币':'Coins','势力':'Factions','势力 · 城':'Factions · Cities','领地 {0}  ▾':'Territory {0}  ▾',
  '黄巾虽平，余党散入青、冀；董卓入京废立、专擅朝政，关东州郡仍奉汉廷。':'The remaining Yellow Turbans have scattered into Qing and Ji. Dong Zhuo controls the imperial court, but the eastern provinces still recognize Han rule.',
  '花费：钱币 {0}':'Cost: {0} coins','扩建':'Expand','扩建为州府：开放城池发展、奇观麒麟阁，建筑可升到 Lv3':'A provincial capital unlocks city development, the Qilin Pavilion and Lv.3 buildings.',
  '未穿戴 {0} / {1} · 战斗中可换装':'Bag {0}/{1} · Field gear','未穿戴 {0} / {1} · 休整中':'Bag {0}/{1} · Resting',
  '已超出，可去军需商人出售':'Over capacity. Sell spare gear at the quartermaster.','战斗中可换装':'Gear can be changed in battle.','休整中':'Resting',
  '皮甲':'Leather Armor','札甲':'Lamellar Armor','鱼鳞甲':'Scale Armor','锁子甲':'Chainmail','犀皮甲':'Rhino-hide Armor','絮衣':'Padded Coat','明光铠':'Mirror Armor','竹札甲':'Bamboo Armor',
  '武弁':'War Cap','铁胄':'Iron Helm','鹖冠':'Pheasant Crown','皮弁':'Leather Cap','青铜盔':'Bronze Helm','进贤冠':'Scholar’s Cap','兜鍪':'War Helm','绛帻':'Crimson Headband',
  '草履':'Straw Sandals','皮靴':'Leather Boots','云头履':'Cloud Shoes','铁护胫':'Iron Greaves','猎靴':'Hunter’s Boots','毡靴':'Felt Boots','行縢':'Marching Wraps','虎头靴':'Tiger Boots',
  '玉佩':'Jade Pendant','虎钮印':'Tiger Seal','兵书竹简':'Bamboo War Manual','牙旗':'Command Standard','铜镜':'Bronze Mirror','香囊':'Sachet','令箭':'Command Arrow','金印':'Gold Seal',
  '护身甲片':'Armor Plate','紫金冠':'Purple-Gold Crown','「束发三叉，威风凛凛」':'“Three prongs crown the knot of hair.”',
});
for(const [name,en] of Object.entries({'汉廷':'Han Court','董卓':'Dong Zhuo','黄巾余党':'Yellow Turbans','刘焉 / 刘璋':'Liu Yan / Liu Zhang','马腾':'Ma Teng','义军':'Volunteer Army','袁绍':'Yuan Shao','曹操':'Cao Cao','袁术':'Yuan Shu','公孙瓒':'Gongsun Zan','陶谦':'Tao Qian','刘表':'Liu Biao','孙氏':'Sun Clan','张鲁':'Zhang Lu'}))fieldUi[name+' {0}']=en+' {0}';
Object.assign(fieldUi,{
  '公元192年（初平三年） · 长安 · 宛城 · 寿春':'192 AD (Chuping 3) · Chang’an · Wancheng · Shouchun',
  '公元211年（建安十六年） · 葭萌 · 落凤坡 · 成都':'211 AD (Jian’an 16) · Jiameng · Fallen Phoenix Slope · Chengdu',
  '公元222年（章武二年） · 猇亭 · 连营 · 火烧连营':'222 AD (Zhangwu 2) · Xiaoting · Linked Camps · Burning Camps',
  '公元234年（建兴十二年） · 街亭 · 陈仓 · 五丈原':'234 AD (Jianxing 12) · Jieting · Chencang · Wuzhang Plains',
  '公元200年（建安五年） · 白马 · 延津 · 乌巢':'200 AD (Jian’an 5) · Baima · Yanjin · Wuchao',
  '归属：{0}（公元{1}年 · {2}）':'Held by {0} ({1} AD · {2})','你的城池':'You control this city.',
  '产出（进入城池可建设）：每战 钱币 +{0}':'Income: {0} coins per battle. Enter the city to build.',
  '相邻：洛阳、陈留、汝南、官渡、汜水关、宛城、义军营寨':'Neighbors: Luoyang, Chenliu, Runan, Guandu, Sishui Pass, Wancheng and Volunteer Camp.',
  '讲武堂 · 战功换武学残卷':'War Academy · Scroll Exchange','战功 {0}　·　武学残卷 {1}':'Merit {0} · Scroll fragments {1}',
  '× {0}　（战功 {1}）':'× {0} ({1} merit)','最多':'Max','兑换 {0} 张':'Exchange for {0}',
  '战功不足：去战场击杀精英、首领获得战功':'Earn more merit by defeating elites and bosses.',
  '现有战功最多可换 {0} 张':'You can claim up to {0} fragments.',
  '将阶上限 {0}（招贤馆 Lv{1}）· 钱币 {2} · 花费只收钱币':'Rank cap {0} (Recruit Hall Lv.{1}) · Coins {2}',
  '邺城':'Ye','蓟城':'Ji','临淄':'Linzi','上党':'Shangdang','北海':'Beihai','陈留':'Chenliu','函谷关':'Hangu Pass','襄阳':'Xiangyang','马腾':'Ma Teng','三国天下开启':'The World Map Opens',
  '骑乘移速 ×{0}':'Mounted speed ×{0}','践踏伤害 ×{0}':'Trample damage ×{0}','践踏伤害 +{0}%':'Trample damage +{0}%','耐力 +{0}':'Stamina +{0}',
  '走得慢、不践踏，但耐力 +60':'Slower mount, no trample, +60 stamina.','落马那一下免伤并向前跃出':'Leap forward unharmed when dismounted.',
});
for(const [name,en] of Object.entries({'刘备':'Liu Bei','关羽':'Guan Yu','张飞':'Zhang Fei','赵云':'Zhao Yun'})) {
  fieldUi[name+' Lv {0} / 上限 {1} · 随行　将阶 {2}/{3}']=en+' Lv.{0}/{1} · Following · Rank {2}/{3}';
}

export default fieldUi;
