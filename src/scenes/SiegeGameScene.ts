import {isEnglish} from '../i18n/language';
import type {VariantHitContext} from '../systems/SchoolVariantCombat';
import { DefenseObjectiveUI, type DefenseBrief } from '../ui/DefenseObjectiveUI';
import { getCharacter } from '../data/characters';
import { storyScroll } from '../ui/StoryScroll';
import { showBarkCard } from '../ui/StoryBarkCard';
import type { BattleCapKind } from '../data/battleLootCap';
import { storyWanted } from '../systems/Story';
import { defenseBrief, defenseBossLine, DEFENSE_FIRST_KEY } from '../data/story/defense';
import { DefenseBattle } from '../systems/DefenseBattle';
import { DEFENSE, defenseTier, type DefenseTier } from '../data/defenseBattle';
import { SishuiPass } from '../systems/SishuiPass';
import { mainlineCleared } from '../data/mechanicUnlocks';
import { DEFENSE_RULES } from '../data/defenseRules';
import { mechOpen } from '../data/mechanicUnlocks';
import Phaser from 'phaser';
import {captureLine, factionGeneral, tryCapture} from '../systems/RosterStore';
import {EnemyCamps} from '../systems/EnemyCamps';
import {GameScene} from './GameScene';
import {GuanduBoss} from '../systems/GuanduBoss';
import {GUANDU_ATLAS_FILES} from '../data/guanduChapter';
import {SIEGE, SIEGE_GOALS as SG, FIRST_CAPTURE_BONUS, siegeBattle, defenseBattle, siegeLargeKit, siegeSourceKeys} from '../data/siege';
import {actorDepth, BATTLE_ZOOM_DESKTOP, DEPTH, FONT, GAME_HEIGHT, GAME_WIDTH, IS_DESKTOP, RENDER_SCALE} from '../config';
import {warText} from '../ui/WarStyle';
import {isChapterTestRun} from '../systems/ChapterProgress';
import {beginSiege, beginDefense, loadWorld, permanentEffects, settleSiege, settleDefense, takeExpeditionReserve, abandonExpedition} from '../world/WorldStore';
import {routeSiegeOpen} from '../world/RouteMap';
import {cityAttacker, cityById, cityOwner, eraIndexFor, FACTIONS, TIER_NAME, type CityDef, type FactionId} from '../world/WorldCities';
import {ensureFactionTextures, factionKey} from '../systems/FactionPalette';
import {enemyArrowTexture} from '../systems/ArrowPalette';
import {applyCitySpecialties} from '../systems/CityBonuses';
import {cityIncomeLine, cityLevels} from '../world/WorldStore';
import {siegeScenery, SIEGE_GATE} from '../systems/SiegeScenery';
import {SishuiObstacles} from '../systems/SishuiObstacles';
import {worldText} from '../world/WorldUI';
import type {Enemy} from '../entities/Enemy';
import type {RunEndReason} from '../types';
import type {RunConfig} from '../data/characters';
import { loadBossSheet } from '../systems/ArtStyle';
import {SiegeMidCity} from '../systems/SiegeMidCity';
import {MID_SIEGE, SIEGE_GARRISON as GAR, SIEGE_PROFILES, SIEGE_ALLIES} from '../data/siegeMedium';
import {AllyPush, pushOutBoxes} from '../systems/AllyPush';
import {loadMidSiegeArt} from '../systems/SiegeMidArt';
import type {EnemyKind} from '../types';
import {SIEGE_TIMER} from '../data/siegeTimer';
import {EdgeGuide} from '../ui/EdgeGuide';
import {DefenseWallV2, preloadDefenseV2Wall} from '../systems/DefenseWallV2';
import {DEFENSE_V2, defenseV2On, onWalk, v2ArenaDef, v2WaveStarts} from '../data/defenseV2';
import {Ally} from '../entities/Ally';
import {isRangedSpawn} from '../data/gateSpawn';
import {propFootprint} from '../systems/PropFootprint';
import {hotkeyCodes, hotkeyLabel} from '../data/hotkeys';
import {playSheet} from '../systems/SkillFxSheets';
import {arenaTerrain} from '../data/stageMaps';
import {DefenseAssaultV2, preloadDefenseV2Assault} from '../systems/DefenseAssaultV2';

/**
 * 攻城战（WORLD_MAP_PLAN.md · W2）：按城市档位的短战。胜利（击败守将 / 大将）即占领该城。
 * 大城须先破城门，大将才会出城（借用第四章首领技能，W5 前为过渡造型）。无关间休整。
 * W4 守城战（registry siegeMode='defense'）：敌势力来犯告急中的我方城池，无城门，击败敌将即守住。
 */
export function siegeGameSceneClass(Base: typeof GameScene) {
  return class SiegeGameScene extends Base {
    protected achievementArc() { return this.defense ? 'defense' : 'siege'; }
    /** 攻城 / 守城带上当前征程构筑（只读，打完不写回；2026-11-20 用户「攻城战之前的build没有了」）。 */
    protected inheritsCampaign() { return true; }
    protected padTargets() { return this.enemyCamps?.padTargets() ?? []; }
    protected padClearTargets() { this.enemyCamps?.cancel(); }
    private defenseObjective?: DefenseObjectiveUI;
    private city!: CityDef; private owner: FactionId = 'han'; private defense = false; private intercept = false;
    /** 守城战（守城重做 · systems/DefenseBattle）：城墙在北、城门有耐久、府衙最后防线；迎击不用。 */
    private defend: DefenseBattle | null = null;
    /** 守城 v2（data/defenseV2.ts 开关 defenseV2On，默认关）：视角翻转的新守城；开着时不建旧的 DefenseBattle。 */
    private defV2: DefenseWallV2 | null = null; /** 守城 v2 b 段：云梯 / 冲车 / 一键 F / 占段。 */ private assault: DefenseAssaultV2 | null = null; private v2Rampart = false;
    /** 守城 v2 横幅：出过的提示（数字换成 #）；第二次起只出短句；v2Big = 这一条走全屏大横幅。 */ private v2Seen = new Set<string>(); private v2Short: string | undefined; private v2Big = false; /** 全屏大横幅（城门已破）出着到几时（time.now）：这期间普通提示先不出，免得把它顶掉。 */ private v2BigUntil = 0;
    /** 守城 v2：按着的键（推梯要按住 F）。 */ v2Held = new Set<string>();
    /** 守城 v2：喘息跳过键；守得干净的部曲伤害加成（到关内秒数 until 为止）。 */ private v2Space?: Phaser.Input.Keyboard.Key; private v2Buff: {mul: number; until: number} | null = null; private defInside = false; private defTier: DefenseTier = 'early'; private receipt = ''; private test = false;
    private enemyCamps?: EnemyCamps; private controller?: GuanduBoss;
    private gate: Enemy | null = null; private gateLife = 0; private gateLabel?: Phaser.GameObjects.Text; private gateWarned = false;
    /** 攻城目标：帅旗 / 箭楼（可摧毁）→ 占领府衙。 */
    private flag: {e: Enemy; life: number; art: Phaser.GameObjects.Image} | null = null;
    private towers: Array<{e: Enemy; life: number; shotAt: number; label: Phaser.GameObjects.Text}> = [];
    /** 中城样板（攻城战重做）：三段推进控制器；小城 / 大城 / 守城为 undefined，沿用原玩法。 */
    private mid?: SiegeMidCity;
    private capturing = false; private captured = false; private captureProgress = 0;
    private captureRing?: Phaser.GameObjects.Image;
    private captureMask?: Phaser.GameObjects.Graphics;
    private captureLabel?: Phaser.GameObjects.Text; private goalText?: Phaser.GameObjects.Text;
    /** 守军池（攻城有限守军，data/siegeMedium SIEGE_GARRISON）：spent 已出、cut 拆营扣掉；守城为 null。 */
    private garrison: {total: number; spent: number; cut: number; reinf: number} | null = null;
    /** 攻城限时（data/siegeTimer）：normal → warn（剩 60 秒预警）→ reinforce（援军抵达，仍可破城）→ 到点撤军。 */
    private timerPhase: 'normal' | 'warn' | 'reinforce' = 'normal'; private squadWaves = 0; private buffedBoss = -1; private speedBonus = false;
    /** 上一帧的攻城段（城外 → 瓮城 / 城内时发破门援军）。 */ private lastMidPhase: string | undefined;
    /** 池空后仍必刷的兵（目标 / 剧情）：不给经验、不掉落、不记战功。 */
    private unpaid = new Set<number>(); private noLoot = false; private scripted = false; private garrisonText?: Phaser.GameObjects.Text;
    constructor() { super('SiegeGameScene'); }
    preload() { super.preload();  for (const [key, url] of Object.entries(GUANDU_ATLAS_FILES)) if (!this.textures.exists(key)) loadBossSheet(this.load, key, url); loadMidSiegeArt(this); if (this.registry.get('siegeMode') === 'defense' && defenseV2On()) { preloadDefenseV2Wall(this); preloadDefenseV2Assault(this); } } // 守城 v2 场地图开打前就载好（走查 G；preload 早于 create，this.defense 还没设，按 registry 判断）
    get gateAlive() { return !!this.gate && this.gate.active && this.gate.spawnId === this.gateLife; }
    create() {
      this.test = isChapterTestRun();
      const city = cityById(String(this.registry.get('siegeCity') ?? '')), s = loadWorld();
      const era = eraIndexFor({hulaoCleared: s.cleared.hulao, warlordStages: s.warlordStages, guanduStages: s.guanduStages});
      const mode = this.registry.get('siegeMode'); this.intercept = mode === 'intercept'; this.defense = mode === 'defense' || this.intercept;
      this.defend?.clear(); this.defend = null; { let n = 6; try { n = mainlineCleared(); } catch { /* 存档不可用 */ } this.defTier = defenseTier(Math.floor(n / 3) + 1); } // 守城档：按主线进度（第几章） // 迎击（守城重做）：集结期间出城野战，走原守城流程、结算按迎击
      const alert = city && s.alerts.find(a => a.city === city.id);
      if (!city || (!this.test && (this.defense ? !alert || !s.ownedCities.includes(city.id) : !mechOpen('siege') || !routeSiegeOpen(city.id, s, s.ownedCities)))) { this.scene.start('WorldMapScene'); return; } // 天下地图 v2 规则 B / C：挂靠主线关打下即可攻、不要求相邻
      // 守城：守军配色换成来犯势力
      this.city = city; this.owner = this.defense ? alert?.attacker ?? cityAttacker(city.id, era, s.ownedCities.filter(c => c !== city.id)) ?? 'caocao' : cityOwner(city.id, era, s.ownedCities);
      // 守军配色须在敌兵生成前就绪
      const paletteKeys = ensureFactionTextures(this, this.owner, siegeSourceKeys());
      const saved = this.registry.get('runConfig') as RunConfig | undefined;
      this.registry.remove('campaignTransfer');
      this.registry.set('runConfig', {...saved, character: saved?.character ?? 'zhaoyun', chapter: 'hulao', westStage: 3, encounter: 'qunxiong'});
      this.gate = null; this.gateLabel = undefined; this.gateWarned = false; this.controller = undefined;
      this.lastMidPhase = undefined; this.unpaid = new Set(); this.noLoot = false; this.garrisonText = undefined;
      this.garrison = this.defense ? null : {total: Math.round(GAR.total[city.tier] * (1 + GAR.eraStep * (era - 1))), spent: 0, cut: 0, reinf: 0};
      this.timerPhase = 'normal'; this.squadWaves = 0; this.buffedBoss = -1; this.speedBonus = false;
      super.create();
      this.chapter = this.battleDef(); this.runConfig = {...this.runConfig, encounter: 'qunxiong'};
      this.receipt = this.test ? '' : this.defense ? beginDefense(city.id) : beginSiege(city.id, true);
      const effect = permanentEffects(); this.legion.healingMultiplier = effect.healMultiplier; applyCitySpecialties(this.player, effect, true, {legion: this.legion, supplies: this.supplies});
      for (let i = 0; i < effect.reinforcements; i++) this.legion.recruit(i === 0 ? 'swordsman' : 'spearman', 1, true);
      if (!this.test) for (const kind of takeExpeditionReserve(effect.reserveSlots)) { this.legion.recruit(kind, 1, true); this.allies[this.allies.length - 1].reserveSoldier = true; }
      this.battlefieldDetails.useStructuredLayout(); if (this.supplies) this.supplies.randomGeneration = false;
      // 攻城战重做：小 / 中 / 大城都走分段推进（SiegeMidCity 按档位配置）；守城不变
      const midCity = !this.defense;
      const v2 = this.defense && !this.intercept && defenseV2On(); // 守城 v2：只铺地面，城墙 / 营帐由 DefenseWallV2 摆
      const art = siegeScenery(this, city, (frame, x, y, size) => this.spawnSceneProp(frame, x, y, size), {liveTowers: !this.defense, mid: midCity, bare: v2});
      this.ground.setTexture(art.key).setTileScale(1);
      this.sishuiObstacles = new SishuiObstacles(); this.sishuiObstacles.footprints.splice(0, this.sishuiObstacles.footprints.length, ...art.boxes);
      this.enemyCamps = new EnemyCamps({scene: this, player: this.player, create: (x, y, hp) => this.supplies?.spawnCamp(x, y, hp) ?? null, spawn: (kind, x, y) => this.spawnEnemy(kind, x, y, 1), support: () => this.legion.grid.query(this.player.x, this.player.y, 260), reward: n => { this.legion.food += n; }, tent: this.tentCtx(), ...(this.garrison ? {maxBatches: GAR.campBatches, onCut: (n: number) => { const g = this.garrison!; g.cut += Math.min(n, this.garrisonLeft); }} : {})}, art.camps, this.combatNow);
      this.legion.campTarget = u => this.enemyCamps?.assist(u) ?? null;
      if (city.tier === 'large' && !this.defense && !midCity) {
        this.gate = this.supplies?.spawnGate(SIEGE_GATE.x, SIEGE_GATE.y, SIEGE[city.tier].gateHp, SIEGE_GATE.size) ?? null; this.gateLife = this.gate?.spawnId ?? 0;
        this.gateLabel = worldText(this, SIEGE_GATE.x, SIEGE_GATE.y - SIEGE_GATE.size - 8, '', 15, '#ffe1a0').setOrigin(.5).setDepth(36).setStroke('#1a120b', 3);
      }
      const keys = (this.registry.get('battleTextureKeys') ?? []) as string[];
      this.registry.set('battleTextureKeys', [...new Set([...keys, ...Object.keys(GUANDU_ATLAS_FILES), art.key, art.roadKey, ...paletteKeys])]);
      this.hudTexts.chapter.setText(`${this.chapter.name} · ${TIER_NAME[city.tier]}`);
      this.flag = null; this.towers = []; this.edgeGuide = undefined; this.capturing = false; this.captured = false; this.captureProgress = 0; this.captureRing = undefined; this.captureMask = undefined; this.captureLabel = undefined; this.goalText = undefined;
      this.mid?.clear(); this.mid = undefined;
      if (midCity) this.setupMid();
      if (!this.defense) this.setupGoals();
      this.defV2?.clear(); this.defV2 = null;
      if (this.defense && !this.intercept) { if (v2) this.setupDefenseV2(); else this.setupDefense(); }
      this.defenseObjective?.destroy(); this.defenseObjective = undefined;
      if (this.defend || this.assault) this.defenseObjective = new DefenseObjectiveUI({scene: this,
        read: () => this.defenseBriefing(), available: () => !this.over && this.mode === 'none' && this.sys.isActive(),
        pause: () => { const was = this.mode; this.v2Held.clear(); this.input.keyboard?.resetKeys(); this.setMode('story');
          return () => { if (this.sys.isActive() && !this.over) { if (this.mode === 'story') this.setMode(was); } }; }
      });
      this.events.once('shutdown', () => { this.events.off('postupdate', this.v2Clamp, this); this.legion.hurtMul = undefined; this.legion.busy = undefined; this.legion.hitMul = undefined; Ally.leanBelow = null; if (this.v2Buff) { this.legion.damageMul /= this.v2Buff.mul; this.v2Buff = null; } this.assault?.clear(); this.assault = null; if (this.v2Rampart) { this.player.passive.rampartMul = 1; this.v2Rampart = false; } this.defV2?.clear(); this.defV2 = null; this.legion.postOf = undefined; this.legion.postRangeMul = undefined; this.mid?.clear(); this.mid = undefined; this.enemyCamps?.clear(); this.enemyCamps = undefined; this.controller?.clear(); this.controller = undefined; this.gateLabel?.destroy(); this.gateLabel = undefined; this.gate = null; });
    }
    /** 攻城目标布置：小城帅旗，中大城两座可摧毁箭楼（会放箭）。 */
    private setupGoals() {
      const t = this.city.tier, hp = (n: number) => Math.round(n * this.chapter.hpScale(this.elapsed));
      if (t === 'small' && !this.mid) {
        const e = this.supplies?.spawnCamp(0, -330, hp(SG.flagHp)) ?? null;
        if (e) {
          e.sprite.setAlpha(0);
          const art = this.add.image(e.x, e.y, 'siege_mid_hall', 5).setOrigin(.5, 1).setDisplaySize(118, 118).setDepth(actorDepth(e.y)).setName('siege-flag');
          this.flag = {e, life: e.spawnId, art};
        }
      } else if (!this.mid) for (const x of [-250, 250]) {
        const e = this.supplies?.spawnCamp(x, -265, hp(SG.towerHp)) ?? null; if (!e) continue;
        e.sprite.setTexture('sishui_props_refined', 1).setOrigin(.5, 1).setDisplaySize(126, 126).setAlpha(1);
        this.towers.push({e, life: e.spawnId, shotAt: this.combatNow + 1500 + (x > 0 ? 600 : 0), label: worldText(this, x, -265 - 140, '箭楼', 15, '#ffd28a').setOrigin(.5).setStroke('#1a120b', 4).setDepth(36)});
      }
      const lowerHud = !IS_DESKTOP && isEnglish();
      const goalY = lowerHud ? GAME_HEIGHT - 318 : 78;
      this.goalText = this.add.text(GAME_WIDTH / 2, goalY, '', warText(14, '#ffd98a')).setOrigin(.5, 0).setScrollFactor(0).setDepth(DEPTH.hud + 1).setStroke('#1a120b', 4).setName('siege-goal').setAlign('center').setWordWrapWidth(lowerHud ? GAME_WIDTH - 64 : GAME_WIDTH * .5);
      this.garrisonText = this.add.text(GAME_WIDTH / 2, lowerHud ? goalY + 44 : 100, '', warText(13, '#e8c99a')).setOrigin(.5, 0).setScrollFactor(0).setDepth(DEPTH.hud + 1).setStroke('#1a120b', 4).setName('siege-garrison');
      if (!this.mid) this.time.delayedCall(900, () => { if (!this.over) this.showWaveBanner(t === 'small' ? '拔掉帅旗' : '摧毁箭楼', false, t === 'large' ? '破城门、毁箭楼、败大将，再占领府衙' : '然后占领府衙'); });
    }
    /** 府衙位置（小城在帅旗处，中大城在城门之后）。 */
    get capturePoint() { return {x: SG.capture.x, y: this.city.tier === 'small' ? SG.capture.smallY : SG.capture.y}; }
    private get goalsCleared() { return !this.flag && !this.towers.length && (this.city.tier !== 'large' || this.bossKilled); }
    private startCapture() {
      if (this.capturing) return; this.capturing = true;
      const cp = this.capturePoint, r = SG.capture.radius, diameter = r * 256 / 118;
      this.captureRing = this.add.image(cp.x, cp.y, 'siege_capture', 1).setDisplaySize(diameter, diameter).setDepth(2).setName('siege-capture');
      const fill = this.add.image(cp.x, cp.y, 'siege_capture', 1).setDisplaySize(diameter * .55, diameter * .55).setDepth(2.01).setTint(0x8fe0b4);
      const mask = this.make.graphics({x: cp.x, y: cp.y}, false);
      fill.setMask(mask.createGeometryMask());
      fill.once('destroy', () => { fill.clearMask(true); mask.destroy(); });
      this.captureMask = mask;
      this.captureLabel = worldText(this, cp.x, cp.y - r - 26, '府衙', 16, '#ffe1a0').setOrigin(.5).setStroke('#1a120b', 4).setDepth(36);
      this.showWaveBanner('城防已破 · 占领府衙', true, '站进府衙圈内，进度满即破城');
    }
    private edgeGuide?: EdgeGuide;
    /** 屏边要指的目标：中城按 SiegeMidCity.guideTargets；小城是还在的箭楼、军旗。 */
    private siegeGuideTargets(): Array<{key: string; x: number; y: number; label: string}> {
      // 军令箭头（舆图那套，指当前军令目标）在时，不再重复指「当前目标」，只补冲车
      const ordersOn = (() => { const c = (this as unknown as {battleOrders?: {current(): {kind: string} | null} | null}).battleOrders?.current(); return !!c && c.kind !== 'boss'; })();
      if (this.mid) return this.mid.guideTargets.filter(t => !(ordersOn && t.key === 'goal'));
      const tw = this.towers.find(t => t.e.active && t.e.spawnId === t.life);
      if (ordersOn) return [];
      if (tw) return [{key: 'goal', x: tw.e.x, y: tw.e.y, label: '箭楼'}];
      if (this.flag && this.flag.e.active && this.flag.e.spawnId === this.flag.life) return [{key: 'goal', x: this.flag.e.x, y: this.flag.e.y, label: '军旗'}];
      return [];
    }
    private updateGoals(dt: number) {
      this.paintGarrison();
      if (this.mid) { this.mid.update(dt); this.goalText?.setText('目标 · ' + this.mid.goalLine()).setVisible(!this.ordersPanelOn); return; } // 电脑布局有军令面板：顶部目标行收起（面板里有同样内容）
      const now = this.combatNow, p = this.player;
      // 箭楼放箭
      for (const t of this.towers) {
        if (!t.e.active || t.e.spawnId !== t.life) continue;
        if (now >= t.shotAt && Math.hypot(p.x - t.e.x, p.y - (t.e.y - 70)) <= SG.towerRange) { t.shotAt = now + SG.towerShotMs; this.fireBolt(this.bullets, t.e.x, t.e.y - 80, p.x, p.y, SG.towerDamage, 0, false, SG.towerArrowSpeed, enemyArrowTexture(this, factionKey(this.owner, 'xiliang_archer_walk'))); /* 箭塔箭矢用守城势力色 */ }
      }
      if (!this.capturing && this.goalsCleared && (this.city.tier !== 'large' || !this.boss?.active)) this.startCapture();
      if (this.capturing && this.captureRing && this.captureMask) {
        const c = {...SG.capture, ...this.capturePoint}, inside = Math.hypot(p.x - c.x, p.y - c.y) <= c.radius;
        let foes = 0; for (const e of this.enemies) if (e.active && !e.isSupplySlot && Math.hypot(e.x - c.x, e.y - c.y) <= c.radius) foes++;
        if (inside) this.captureProgress = Math.min(1, this.captureProgress + dt / c.seconds * (foes ? c.contestedMul : 1));
        this.captureRing.setTint(foes && inside ? 0xd65a3f : 0xe8c76a).setAlpha(inside ? .95 : .7);
        const mask = this.captureMask.clear();
        if (this.captureProgress > 0) mask.fillStyle(0xffffff).slice(0, 0, c.radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * this.captureProgress, false).fillPath();
        this.captureLabel?.setText(`府衙 · 占领 ${Math.round(this.captureProgress * 100)}%${foes && inside ? ' · 有敌兵' : ''}`);
        if (this.captureProgress >= 1) { this.captured = true; this.bossKilled = true; this.finish(true, 'boss'); return; }
      }
      this.goalText?.setText(this.goalLine());
    }
    private goalLine(): string {
      if (this.capturing) return `目标 · 占领府衙 ${Math.round(this.captureProgress * 100)}%`;
      const parts: string[] = [];
      if (this.flag) parts.push('拔帅旗');
      if (this.towers.length) parts.push(`毁箭楼 ${2 - this.towers.length}/2`);
      if (this.city.tier === 'large') { if (this.gateAlive) parts.push('破城门'); if (!this.bossKilled) parts.push('败大将'); }
      return '目标 · ' + (parts.join(' · ') || '占领府衙');
    }
    /** 攻城限时（各档城 limitSeconds）。 */
    private get limit() { return this.mid ? this.mid.prof.limitSeconds : SG.limit[this.city.tier]; }
    private get timerTier() { return SIEGE_TIMER.tiers[this.city.tier]; }
    /** 攻城：剩 60 秒预警 → 限时到「敌援抵达」（仍可破城）→ 援军阶段结束未破城则撤军（失败）；守城沿用原规则。 */
    protected checkEnd() {
      if (this.defense || this.over) { super.checkEnd(); return; }
      if (!this.player.alive) { this.finish(false); return; }
      const L = this.limit, T = this.timerTier;
      if (this.timerPhase === 'normal' && this.elapsed >= L - SIEGE_TIMER.warnSeconds) { this.timerPhase = 'warn'; if (this.elapsed < L) this.showWaveBanner('敌援将至', true, `${Math.ceil(L - this.elapsed)} 秒后敌军援兵抵达 · 速破城池`); }
      if (this.timerPhase !== 'reinforce' && this.elapsed >= L) this.startReinforce();
      if (this.timerPhase === 'reinforce') { this.sendSquads(); this.buffBoss(); if (this.elapsed >= L + T.reinforceSeconds) this.finish(false, 'timeout'); }
    }
    /** 敌援抵达：守军池补充、守将加强、我军士气受挫（随从伤害下降）。 */
    private startReinforce() {
      const T = this.timerTier; this.timerPhase = 'reinforce'; this.squadWaves = 0;
      const cut = this.mid?.refillMul() ?? 1; // 城内要点：每占一处守军补充 −15%、粮仓再 −30%
      if (this.garrison) this.garrison.reinf += Math.round(this.garrison.total * T.garrisonRefill * cut);
      this.legion.damageMul *= T.allyDamageMul;
      this.showWaveBanner('敌援抵达', true, `守军补充${cut < 1 ? `（城内要点削减 ${Math.round((1 - cut) * 100)}%）` : ''} · 守将更凶 · 我军士气受挫　${T.reinforceSeconds} 秒内未破城即撤军`);
    }
    /** 守将伤害加成（援军阶段才出的守将也补上；每个守将只加一次）。 */
    private buffBoss() {
      const b = this.boss as Enemy | null; if (!b?.active || this.buffedBoss === b.spawnId) return;
      this.buffedBoss = b.spawnId; b.def = {...b.def, damage: b.def.damage * this.timerTier.bossDamageMul};
    }
    /** 城外两侧援兵：阶段开始一批，之后每 waveEverySeconds 再来一批（从补充的守军池里出，给经验）。 */
    private sendSquads() {
      const T = this.timerTier, waves = Math.max(0, T.squadWaves - (this.mid?.squadCut() ?? 0)), due = Math.min(waves, 1 + Math.floor(Math.max(0, this.elapsed - this.limit) / T.waveEverySeconds)); // 城内每占一处要点，城外援兵少一批
      const blocks = (this.sishuiObstacles?.footprints ?? []) as unknown as Array<{left: number; right: number; top: number; bottom: number}>;
      const blocked = (x: number, y: number) => blocks.some(b => x > b.left - 30 && x < b.right + 30 && y > b.top - 30 && y < b.bottom + 30);
      const cam = this.cameras.main, half = cam.width / 2 / cam.zoom + 70, p = this.player;
      while (this.squadWaves < due) {
        this.squadWaves++;
        for (const side of [-1, 1]) for (let i = 0; i < T.squadSize; i++) {
          const kind: EnemyKind = i === 0 ? 'cavalry' : i % 3 === 2 ? 'archer' : 'infantry';
          let x = p.x + side * half, y = p.y + (i - (T.squadSize - 1) / 2) * 46;
          if (blocked(x, y)) { const pt = this.mid?.spawnPoint(kind); if (pt) { x = pt.x; y = pt.y; } }
          this.scriptedSpawn(() => this.spawnEnemy(kind, x, y, 1, true));
        }
      }
    }
    /** 城内要点给的结算军粮加成（粮仓 / 全取比例 + 市集一笔）。 */
    private get cityBonus() { return this.mid?.provisionsBonus() ?? {share: 0, flat: 0}; }
    /** 测试用：限时状态。 */
    get siegeTimer() { return {phase: this.timerPhase, limit: this.limit, reinforceSeconds: this.timerTier.reinforceSeconds, squads: this.squadWaves, reinf: this.garrison?.reinf ?? 0, allyMul: this.legion.damageMul, bossBuffed: this.buffedBoss, speedBonus: this.speedBonus}; }
    /** 测试用状态。 */
    get siegeGoals() { return {flag: !!this.flag, towers: this.mid ? this.mid.towersAlive : this.towers.length, capturing: this.capturing, progress: this.captureProgress, captured: this.captured, mid: this.mid ? {tier: this.mid.tier, bridge: this.mid.bridgeDown, ropes: this.mid.ropesLeft, inner: this.mid.innerGateHp, phase: this.mid.phase, gate: Math.round(this.mid.gateHp), ram: this.mid.ramInfo, points: this.mid.pointsInfo, boss: this.mid.bossInfo, stats: {...this.mid.stats}, zones: this.mid.volleyZones} : null}; }
    /** 守军还剩多少（总数 − 已出 − 拆营扣掉）。 */
    get garrisonLeft() { const g = this.garrison; return g ? Math.max(0, g.total + g.reinf - g.spent - g.cut) : Infinity; }
    /** 当前段放出的份额上限（累计到当前段）。 */
    private get garrisonCap() {
      const g = this.garrison; if (!g) return Infinity; const P = SIEGE_PROFILES[this.city.tier].phases, sum = P.reduce((n, p) => n + GAR.share[p], 0);
      const at = this.mid ? Math.max(0, P.indexOf(this.mid.phase as typeof P[number])) : P.length - 1, reached = this.mid?.phase === 'done' ? P.length - 1 : at;
      return Math.round(g.total * P.slice(0, reached + 1).reduce((n, p) => n + GAR.share[p], 0) / sum) + g.reinf;
    }
    /** 测试用：守军池状态。 */
    get garrisonInfo() { const g = this.garrison; return g ? {...g, left: this.garrisonLeft, cap: this.garrisonCap, unpaid: this.unpaid.size} : null; }
    private paintGarrison() {
      if (!this.garrison || !this.garrisonText) return; const g = this.garrison, reinforce = this.timerPhase === 'reinforce', left = Math.max(0, Math.ceil(this.limit + (reinforce ? this.timerTier.reinforceSeconds : 0) - this.elapsed));
      // 剩 60 秒起计时变红；援军阶段改为「敌援已至 · 撤军」倒计时
      const clock = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
      const message = isEnglish()
        ? `Garrison ${this.garrisonLeft}/${g.total + g.reinf}${this.garrisonLeft ? '' : ' · No reinforcements left'} · ${reinforce ? 'Enemy reinforcements · Withdraw in' : 'Time left'} ${clock}`
        : `守军 ${this.garrisonLeft}/${g.total + g.reinf}${this.garrisonLeft ? '' : ' · 援兵已尽'}　·　${reinforce ? '敌援已至 · 撤军' : '限时'} ${clock}`;
      if (!IS_DESKTOP && isEnglish() && this.goalText) this.garrisonText.setY(this.goalText.y + this.goalText.height + 4);
      this.garrisonText.setText(message).setColor(reinforce || left <= SIEGE_TIMER.warnSeconds ? '#ff8a70' : '#e8c99a');
    }
    /** 攻城守军有限：首领以外的兵从守军池出；池空（或本段份额用完）后普通刷兵停止，必刷的兵照出但不给经验 / 掉落。 */
    protected spawnEnemy(kind: EnemyKind, x: number, y: number, hpScale?: number, force = false, override?: Parameters<GameScene['spawnEnemy']>[5]): Enemy | null {
      // 守城：城里不刷兵（精锐小队、特色兵等「在主将身边刷」的都挪到墙外敌营；云梯爬上来的除外）
      if (this.defend && kind !== 'boss' && !this.defInside && y > this.defend.gatePos.y - 20) { const sp = this.defend.spawnPoint(); x = sp.x; y = sp.y; }
      if (this.defV2 && kind !== 'boss' && !this.defInside && !this.defV2.isOutside({x, y})) { const sp = this.defV2.spawnPoint(); x = sp.x; y = sp.y; } // 守城 v2：敌兵只从城外（下方）来
      if (this.defV2 && kind !== 'boss' && !this.defInside && !force) { const F = this.defV2.g.F; let n = 0; for (const e of this.enemies) if (e.active && !e.isSupplySlot && e.y > F - 30) n++; if (n >= DEFENSE_V2.assault.outsideCap) return null; } // 守城 v2：城外同屏上限（多的预算换成器械）
      const g = this.garrison; if (!g || kind === 'boss') return this.v2Enlist(super.spawnEnemy(kind, x, y, hpScale, force, override));
      const paid = this.garrisonLeft > 0 && g.spent + g.cut < this.garrisonCap;
      // 池空后：只有剧情 / 目标必刷的兵（中城段落脚本、首领召唤）照出；普通刷兵（含强制精英）不再出
      if (!paid && !(force && this.scripted)) return null;
      const e = super.spawnEnemy(kind, x, y, hpScale, force, override); if (!e) return e;
      if (paid) { g.spent++; this.unpaid.delete(e.spawnId); } else this.unpaid.add(e.spawnId);
      return this.v2Enlist(e);
    }
    private scriptedSpawn<T>(f: () => T): T { this.scripted = true; try { return f(); } finally { this.scripted = false; } }
    /** 横幅（「冲车被毁」「吊桥已落」等）出现时，顶部目标行 / 守军行和场上说明字先淡出，免得叠字。 */
    protected showWaveBanner(text: string, danger = false, captionText?: string) {
      if (this.defV2 && !this.v2Big && this.time.now < this.v2BigUntil) return; // 全屏大横幅出着：普通提示（守军推梯 / 车毁…）不顶掉它
      if (this.v2Big) this.v2BigUntil = this.time.now + DEFENSE_V2.notice.bigMs;
      if (this.defV2 && !this.v2Big) this.v2Notice(text, danger, captionText); else super.showWaveBanner(text, danger, captionText);
      // 顶部目标行 / 守军行，加上场上的城门血量 / 绳索 / 营地说明字（吊桥已落时横幅正压在城门字上）
      const lines = [this.goalText, this.garrisonText, this.defend?.hudText, ...(this.mid?.floatLabels ?? [])].filter((t): t is Phaser.GameObjects.Text => !!t?.active); if (!lines.length) return;
      this.tweens.killTweensOf(lines); for (const t of lines) t.setAlpha(0);
      this.tweens.add({ targets: lines, alpha: 1, delay: 2600, duration: 300 });
    }
    /**
     * 守城 v2 的横幅：一次一行，放在计时器下方那一行（a 段验收第 4 条：不压主将；b 段验收第 3 条：别挡墙面上爬的敌兵）。
     * 同类提示（数字不算）第一次出完整句子（标题 + 说明），第二次起只出短句（v2Short，没给就只出标题）。
     */
    private v2Notice(text: string, danger: boolean, caption?: string) {
      this.sfx?.play(danger ? 'gong' : 'waveDrum');
      for (const n of this.children.list.filter(o => o.name === 'combat-notice')) { this.tweens.killTweensOf(n); n.destroy(); }
      const key = (this.v2Short ?? text).replace(/\d+/g, '#'), first = !this.v2Seen.has(key); this.v2Seen.add(key);
      const line = first ? (caption ? text + '　' + caption : text) : (this.v2Short ?? text), y = DEFENSE_V2.notice.y;
      const t = this.add.text(GAME_WIDTH / 2, y, line, { fontFamily: FONT, fontSize: first ? '16px' : '15px', color: danger ? '#f6b29c' : '#f4e4b9', fontStyle: 'bold', align: 'center', resolution: 2, stroke: '#241d12', strokeThickness: 4, wordWrap: { width: GAME_WIDTH - 40 } })
        .setOrigin(.5).setScrollFactor(0).setDepth(DEPTH.overlay - 10).setName('combat-notice').setVisible(this.mode === 'none');
      t.setBackgroundColor(DEFENSE_V2.notice.bg).setPadding(18, 3, 18, 3); // 半透明深色衬底细条（走查 H：红字压在城头石板上不好读）
      this.tweens.add({ targets: t, alpha: 0, y: y - 6, delay: first ? DEFENSE_V2.notice.firstMs : DEFENSE_V2.notice.shortMs, duration: 350, onComplete: () => t.destroy() });
    }
    protected spawnGem(x: number, y: number, value: number) { if (!this.noLoot) super.spawnGem(x, y, value); }
    protected dropCoins(enemy: Enemy) { if (!this.noLoot) super.dropCoins(enemy); } // 不给战利品的敌人（noLoot）也不掉钱币（coin-drops.md 第 5 节）
    /** 测试用：中城控制器。 */
    get siegeMid() { return this.mid ?? null; }
    /** 中城：按段从固定方向刷兵（城门 / 两翼 / 巷口 / 回廊）。 */
    protected spawnAroundPlayer(kind: EnemyKind, force = false): Enemy | null {
      if (this.defend) { const p = this.defend.spawnPoint(); return this.spawnEnemy(kind, p.x, p.y, undefined, force); } // 守城：从墙外敌营来
      if (this.defV2) { const p = this.defV2.spawnPoint(); return this.spawnEnemy(kind, p.x, p.y, undefined, force); } // 守城 v2：城外敌营
      if (!this.mid) return super.spawnAroundPlayer(kind, force);
      const pt = this.mid.spawnPoint(kind); return pt ? this.spawnEnemy(kind, pt.x, pt.y, undefined, force) : null;
    }
    /** 中城：一半敌兵在冲车附近时转去打冲车。 */
    protected customEnemyStep(enemy: Enemy, dt: number, now: number, target: {x: number; y: number}) {
      if (this.assault?.step(enemy, dt)) return true; // 守城 v2：爬云梯 / 摔下城 / 城外排梯、砍门
      if (this.mid?.steer(enemy, dt)) return true;
      if (this.defend?.step(enemy, dt)) return true; // 守城：城外近战去砍门 / 穿门洞，城内的去打府衙
      return super.customEnemyStep(enemy, dt, now, target);
    }
    private setupMid() {
      const O = MID_SIEGE.outside; this.player.sprite.setPosition(O.start.x, O.start.y);
      { const c = this.cameras.main; c.scrollX = O.start.x - c.width / (2 * c.zoom); c.scrollY = O.start.y - c.height / (2 * c.zoom); }
      this.allies.forEach((a, i) => { if (a.active) a.setPosition(O.start.x + ((i % 5) - 2) * 34, O.start.y + 50 + Math.floor(i / 5) * 30); });
      const kinds: Array<'swordsman' | 'spearman'> = ['swordsman', 'spearman'];
      this.mid = new SiegeMidCity({
        scene: this, player: this.player, allies: () => this.allies, enemies: () => this.enemies, now: () => this.combatNow,
        footprints: this.sishuiObstacles!.footprints as unknown as Array<{left: number; right: number; top: number; bottom: number}>,
        spawnEnemy: (kind, x, y, force) => this.scriptedSpawn(() => this.spawnEnemy(kind, x, y, 1, force)),
        advance: (e, nx, ny, dt) => this.advanceEnemy(e, nx, ny, dt),
        spawnTarget: (x, y, hp, size, tex, frame) => { const e = this.supplies?.spawnGate(x, y, hp, size) ?? null; e?.sprite.setTexture(tex, frame).setOrigin(.5, 1).setDisplaySize(size, size).setAlpha(1); return e; },
        opts: {tier: this.city.tier, bossName: this.siegeBossLabel(), externalBoss: this.city.tier === 'large'},
        spawnTower: (x, y) => { const e = this.supplies?.spawnCamp(x, y, Math.round(SG.towerHp * this.chapter.hpScale(this.elapsed))) ?? null; e?.sprite.setTexture('sishui_props_refined', 1).setOrigin(.5, 1).setDisplaySize(140, 140).setAlpha(1); return e; },
        spawnBarrel: (x, y) => { this.env?.spawnForTest('barrel', x - this.player.x, y - this.player.y); },
        hurtTroops: (x, y, r, d) => this.legion.hurtArea(x, y, r, d, this.combatNow),
        recruit: n => { for (let i = 0; i < n; i++) this.legion.recruit(kinds[i % 2], 1, true); }, gainFood: n => { this.legion.food += n; }, cutGarrison: share => { const g = this.garrison; if (!g) return 0; const n = Math.min(this.garrisonLeft, Math.round(g.total * share)); g.cut += n; return n; },
        banner: (t, danger, cap) => this.showWaveBanner(t, !!danger, cap), sfx: k => this.sfx.play(k),
        spawnBoss: () => this.spawnBoss(), boss: () => this.boss,
        campsAlive: () => { const c = this.enemyCamps?.camps ?? []; return [c.filter(x => !x.destroyed).length, c.length]; },
        allyNear: (x, y, r) => this.allyPush?.near(x, y, r) ?? 0, moveAllies: (x, y) => this.allyPush?.relocate(x, y),
        // 攻城器械等级：讲武堂科技预留（存档字段 siegeEngineLevel，暂无升级入口，默认 0；测试可用 registry siegeEngineLevel 覆盖）
        engineLevel: Number(this.registry.get('siegeEngineLevel') ?? (loadWorld() as {siegeEngineLevel?: number}).siegeEngineLevel ?? 0),
      });
      // 我方义军攻势（用户 11-19「也需要点我方小兵一起进攻」；data/siegeMedium SIEGE_ALLIES，复用 2-3 的 AllyPush）：城外跟着冲车推进、城内去要点帮着占 / 守、府衙跟主将；
      // 军营等级（城建 reinforcements）每级每队多 1 人。地图上的行军线 / 碧点由 BattleMap 读 allyPush.squads。
      const A = SIEGE_ALLIES, lv = permanentEffects().reinforcements;
      this.allyPush?.clear();
      this.allyPush = new AllyPush({route:(x,y,tx,ty)=>this.enemyFlow.route(x,y,tx,ty),scene: this, now: () => this.combatNow, paused: () => this.mode !== 'none' || this.over, player: () => this.player,
        camps: () => this.mid?.allyTargets() ?? [], enemies: () => this.enemies, hit: (e, d) => { this.hitEnemy(e, d, this.combatNow, 'melee', true, false); },
        push: (x, y, r) => pushOutBoxes((this.sishuiObstacles?.footprints ?? []) as unknown as Array<{left: number; right: number; top: number; bottom: number}>, x, y, r),
        rally: () => this.mid?.rallyPoint() ?? null, origin: () => this.mid?.allyOrigin() ?? null}, {...A, squad: Math.min(A.maxSquad, A.squad + A.perLevel * lv)});
    }
    /** 守将称呼：小城县尉、中城守将、大城为势力名将（RosterStore 的势力武将名单里抽一位）。 */
    private siegeBossLabel(): string | undefined {
      if (this.city.tier === 'small') return '县尉';
      if (this.city.tier !== 'large') return undefined;
      const g = factionGeneral(this.owner); if (g) this.chapter.bossName = `${FACTIONS[this.owner].name}大将 · ${g}`;
      return g ?? '大将';
    }
    private battleDef() {
      if (this.defense && !this.intercept && defenseV2On()) { const n = DEFENSE_V2.waves.count[this.city.tier], d = defenseBattle(this.city, this.owner, false, n); return {...d, waves: v2WaveStarts(n).map((start, i) => ({name: i === n - 1 ? '敌将来攻' : i === 0 ? '敌军压城' : '敌军再攻', start}))}; } // 守城 v2：按城池档几波、v2 的攻 / 喘息时长
      return this.defense ? defenseBattle(this.city, this.owner, this.intercept, this.intercept ? undefined : DEFENSE.waves[this.defTier]) : siegeBattle(this.city, this.owner);
    }
    /**
     * 守城 v2 试玩版（共享笔记 defense-redesign-v2.md v2.2，开关 defenseV2On）：a 段——视角翻转的城墙场地（城外在下）、城头走道、镜头往城外让、
     * 我方士兵自动上墙站垛口 / 梯口 / 马道口、预备队补位、E 叫预备队来这段。主将开局站在城头走道上。云梯 / F / 出城 / 府衙失守在 b、c 段接。
     */
    private setupDefenseV2() {
      const start = {x: this.player.x, y: this.player.y};
      this.enemyCamps?.clear(); this.enemyCamps = undefined; this.legion.campTarget = () => null;
      const w = this.defV2 = new DefenseWallV2({ scene: this, player: () => this.player, units: () => this.legion.units, banner: (t, d, c, short) => { this.v2Short = short; try { this.showWaveBanner(t, d, c); } finally { this.v2Short = undefined; } } }, start);
      this.sishuiObstacles = new SishuiObstacles(w.footprints);
      this.legion.postOf = u => this.defV2?.postOf(u) ?? null; this.legion.postRangeMul = u => this.defV2?.rangeMul(u) ?? 1;
      { const G = DEFENSE_V2.garrison; this.v2GarrisonMax = { archer: G.perSeg[this.city.tier] * w.g.segs.length, gate: G.gate }; this.v2Garrison(this.v2GarrisonMax.archer, G.kind); this.v2Garrison(G.gate, G.gateKind); } // 城防弓手 + 门楼守军（这座城的守军，不占部曲）
      w.assignAll(true);
      // 居高临下：城头往下打（目标在城垛内沿以南）伤害 ×height.down.damage；士兵用守城道具时不走位、不出手；城头远程兵射城下时探身
      { const rim = w.g.W - DEFENSE_V2.layout.rim; this.legion.hitMul = (u, e) => (e.y > rim && onWalk(w.g, u) ? DEFENSE_V2.height.down.damage : 1) * (u.garrison ? DEFENSE_V2.garrison.damageMul : 1) * (this.assault?.isEngine(e) ? DEFENSE_V2.troops.engineMul : this.assault?.climbingNow(e) ? DEFENSE_V2.troops.climberMul : 1); this.legion.busy = u => this.assault?.troopBusy(u) ?? false; Ally.leanBelow = rim; }
      if (this.itemDrops) this.itemDrops.place = (x, y) => this.fieldPlace(x, y); // 宝箱别落在墙面上
      this.player.sprite.setPosition(start.x, w.g.W - DEFENSE_V2.layout.heroDy); // 开打站在垛口后面（走道南半边）
      this.hudTexts.chapter.setAlpha(0); // 计时器下的关名（「守城 · 某城」）正好压在城头主将头上；城名开场横幅里有（HUD 每帧重设可见性，所以用透明度）
      // 电脑布局：战场镜头再拉远一点（墙脚以下要看得到城外列阵、云梯车开过来）；HUD 在 UI 镜头上不受影响
      if (IS_DESKTOP) this.cameras.main.setZoom(RENDER_SCALE * BATTLE_ZOOM_DESKTOP * DEFENSE_V2.camera.zoomMul);
      this.assault = new DefenseAssaultV2({ scene: this, g: w.g, player: () => this.player, units: () => this.legion.units, enemies: () => this.enemies, now: () => this.combatNow, elapsed: () => this.elapsed, tier: this.city.tier,
        spawnTarget: (x, y, hp, size, tex, frame) => { const e = this.supplies?.spawnGate(x, y, hp, size) ?? null; e?.sprite.setTexture(tex, frame).setOrigin(.5, 1).setDisplaySize(size, size).setAlpha(1); return e; },
        hit: (e, d) => this.hitEnemy(e, d, this.combatNow, 'arrow', true, false), kill: e => { if (!e.active) return; e.hp = 0; this.killEnemy(e); },
        advance: (e, nx, ny, dt) => this.advanceEnemy(e, nx, ny, dt), hpScale: () => this.chapter.hpScale(this.elapsed),
        banner: (t, d, c, short) => { this.v2Short = short; try { this.showWaveBanner(t, d, c); } finally { this.v2Short = undefined; } }, sfx: k => this.sfx.play(k as never), walkKey: w.walkKey,
        waves: this.chapter.waves.length, skipTo: sec => { this.elapsed = Math.max(this.elapsed, sec); },
        win: () => { if (this.over) return; this.bossKilled = true; this.finish(true, 'boss'); }, lose: () => { if (!this.over) this.finish(false, 'keep'); }, // 府衙失守（主将还活着）：不按阵亡结算（b338b649）
        gainFood: n => { this.legion.food += n; },
        allyBuff: (mul, until) => { if (this.v2Buff) this.legion.damageMul /= this.v2Buff.mul; this.v2Buff = {mul, until}; this.legion.damageMul *= mul; },
        teleport: (x, y) => { this.player.sprite.setPosition(x, y); },
        heroBoost: (mul, sec) => { for (const wp of this.player.weapons) wp.cooldownLeft = 0; this.player.stats.moveMul *= mul; this.time.delayedCall(sec * 1000, () => { if (this.player?.stats) this.player.stats.moveMul /= mul; }); },
        guide: key => this.v2Guide(key),
        block: (img, frameKey) => { this.sishuiObstacles?.footprints.push(...propFootprint(img, frameKey)); },
        fx: (key, x, y, size, depth) => { playSheet(this, key, x, y, {size, ms: 700, depth}); },
        skipPressed: () => !!this.v2Space && Phaser.Input.Keyboard.JustDown(this.v2Space),
        bigBanner: (t, c) => { this.v2Big = true; try { this.showWaveBanner(t, true, c); } finally { this.v2Big = false; } },
        canInteract: () => this.mode === 'none' && !this.over,
        gateArt: broken => this.defV2?.setGateBroken(broken), gateSortieArt: open => this.defV2?.setGateSortie(open), interactHeld: () => hotkeyCodes('sortie').some(c => this.v2Held.has(c)),
        holders: (kind, seg) => this.defV2?.holders(kind, seg) ?? [], restStart: () => this.v2GarrisonRefill() });
      // 推梯要按住 F：记下现在按着的键（按 event.code，跟着改键走）
      this.v2Held.clear(); const kb = this.input.keyboard, down = (e: KeyboardEvent) => this.v2Held.add(e.code), up = (e: KeyboardEvent) => this.v2Held.delete(e.code);
      kb?.on('keydown', down); kb?.on('keyup', up); this.events.once('shutdown', () => { kb?.off('keydown', down); kb?.off('keyup', up); });
      // 低打高（居高临下）：城外射上来的箭打到城头上的我方士兵 / 城防弓手 × height.arrowIn.troop
      this.legion.hurtMul = (u, src) => { const gg = this.defV2?.g; return gg && src?.normal && src.y > gg.W - DEFENSE_V2.layout.rim - 10 && u.y > gg.top && u.y < gg.W + 6 ? DEFENSE_V2.height.arrowIn.troop : 1; };
      // 一键预览（?dev=1&defenseV2=1&defensePreview=1）：测试战斗没有出征带兵，补一支部曲
      if (this.registry.get('defensePreview')) { for (const [k, n] of DEFENSE_V2.preview.army) this.legion.recruit(k, n, true); w.assignAll(true); }
      this.v2Space = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
      this.time.delayedCall(2600, () => { if (!this.over) this.v2Guide('start'); });
      this.sishuiObstacles.pass = e => this.assault?.ghost(e) ?? false; // 爬梯 / 摔下城的人在墙面上，不受墙身碰撞
      if (this.supplies) this.supplies.pass = e => this.assault?.ghost(e) ?? false; // 也不受梯脚云梯车的碰撞（车就停在梯子底下）
      if (this.supplies) this.supplies.envBlocked = (_x, y) => y < w.g.F + 40; // 场地互动物件（军旗等）只放城外
      this.events.on('postupdate', this.v2Clamp, this); // 走道南沿每帧夹住（走查 E）
      this.time.delayedCall(600, () => { if (!this.over) this.showWaveBanner('守城 · ' + this.city.name, true, '敌军从下方城外攻来，守住城头' + (this.registry.get('defensePreview') ? '　预览：不计入存档' : '')); });
    }
    /** 守城 v2：城外刷出来的兵编队（营前列队、成队推进到墙脚再散开；走查 I）。 */
    private v2Enlist(e: Enemy | null): Enemy | null { const g = this.defV2?.g; if (e && g && this.assault && !this.defInside && e.kind !== 'boss' && e.kind !== 'cavalry' && !isRangedSpawn(e.kind, e.def) && !e.isSupplySlot && e.y > g.F + 200) this.assault.enlist(e); return e; } // 弓手不编队（照常找位置放箭）
    /**
     * 守城 v2：城头走道南沿每帧夹住（总制作人走查 E：主将放到走道南沿外 30 像素就停在城垛上、不被推回）——主将、部曲、随从、敌兵（爬梯 / 摔下 / 穿门洞的除外）
     * 脚都不越过城垛内沿 W − rim；落在墙面上半截（到 W + clampBelow）的挪回走道。
     */
    private v2Clamp() {
      const g = this.defV2?.g; if (!g || this.over) return; const lim = g.W - DEFENSE_V2.layout.rim, low = g.W + DEFENSE_V2.layout.clampBelow;
      const fix = (x: number, y: number, r: number, set: (y: number) => void) => { if (x >= g.WX0 - 10 && x <= g.WX1 + 10 && y > lim - r && y < low) { set(lim - r); this.v2Clamped++; } };
      fix(this.player.x, this.player.y, this.player.radius, y => this.player.sprite.setPosition(this.player.x, y));
      for (const u of this.legion.units) if (u.active) fix(u.x, u.y, u.radius, y => u.setPosition(u.x, y));
      for (const f of this.followers?.members ?? []) if (!f.downed) fix(f.x, f.y, 14, y => { f.sprite.setPosition(f.x, y); f.lastX = f.x; f.lastY = y; });
      for (const e of this.enemies) if (e.active && !e.isSupplySlot && !this.assault?.ghost(e)) fix(e.x, e.y, e.radius, y => e.sprite.setPosition(e.x, y));
    }
    /** 测试读：走道南沿夹回过几次。 */
    v2Clamped = 0;
    /** 守城 v2 城防：开局城防弓手（每段 perSeg × 4 段）、门楼守军各几个。 */
    private v2GarrisonMax = { archer: 0, gate: 0 };
    /** 招 n 个城防兵（免费、不算招募数，标 garrison：不占部曲、不进存档、不算战损）。 */
    private v2Garrison(n: number, kind: 'archer' | 'spearman'): Ally[] {
      if (n <= 0) return []; const before = new Set(this.legion.units.filter(u => u.active));
      if (!this.legion.recruit(kind, n, true)) return []; this.legion.recruited = Math.max(0, this.legion.recruited - n);
      const fresh = this.legion.units.filter(u => u.active && !before.has(u)); for (const u of fresh) u.garrison = true; return fresh;
    }
    /** 喘息：城防弓手补回阵亡数 × refill（从城里预备队那儿出来，走马道上垛口）。 */
    private v2GarrisonRefill() {
      const w = this.defV2, G = DEFENSE_V2.garrison; if (!w || this.over) return; const alive = (ranged: boolean) => this.legion.units.filter(u => u.active && u.garrison && !!u.def.ranged === ranged).length;
      const na = Math.ceil(Math.max(0, this.v2GarrisonMax.archer - alive(true)) * G.refill), ng = Math.ceil(Math.max(0, this.v2GarrisonMax.gate - alive(false)) * G.refill); if (na + ng <= 0) return;
      const fresh = [...this.v2Garrison(na, G.kind), ...this.v2Garrison(ng, G.gateKind)]; fresh.forEach((u, k) => { const r = w.g.reserve(k); u.setPosition(r.x, r.y); u.ai.x = r.x; u.ai.y = r.y; });
      w.addGarrison(fresh); this.v2GarrisonAdded += fresh.length;
      this.time.delayedCall(DEFENSE_V2.notice.firstMs + 300, () => { if (!this.over) this.showWaveBanner(`城防补上 ${fresh.length} 人`, false, '从城里走马道上城头'); }); // 等喘息的赏粮横幅出完
    }
    /** 测试读：城防弓手补过几个。 */
    v2GarrisonAdded = 0;
    /** 测试用：守城 v2 场地 / b 段攻防。 */
    get defenseV2() { return this.defV2; }
    get defenseAssault() { return this.assault; }
    /** 守城：关墙（借 2-1 汜水关那套，无箭楼 / 营帐）、城门耐久、府衙、城头弓手与设施、攻城器械（systems/DefenseBattle）。 */
    private setupDefense() {
      const start = {x: this.player.x, y: this.player.y}, lv = cityLevels(this.city.id);
      this.enemyCamps?.clear(); this.enemyCamps = undefined; this.legion.campTarget = () => null; // 守城不要野战布景里的敌营（会在城里出兵）
      const pass = this.sishuiPass = new SishuiPass(this.passHost(), {towers: false, tents: false, wenjiu: false, wallY: DEFENSE.wallY, tag: 'defense', ends: 'tower'});
      const old = this.sishuiObstacles?.footprints ?? []; pass.footprints.push(...old); this.sishuiObstacles = new SishuiObstacles(pass.footprints); // 关墙碰撞与原布景合在一起；城门破了从这里撤
      this.defend = new DefenseBattle({
        scene: this, player: () => this.player, now: () => this.combatNow, elapsed: () => this.elapsed, paused: () => this.mode !== 'none' || this.over,
        enemies: () => this.enemies, hit: (e, d) => this.hitEnemy(e, d, this.combatNow, 'arrow', true, false),
        spawn: (kind, x, y) => { this.defInside = true; try { return this.spawnEnemy(kind, x, y, undefined, true); } finally { this.defInside = false; } }, // 云梯爬上城头的兵：允许刷在城里
        spawnTarget: (x, y, hp, size, tex, frame) => { const e = this.supplies?.spawnGate(x, y, hp, size) ?? null; e?.sprite.setTexture(tex, frame).setOrigin(.5, 1).setDisplaySize(size, size).setAlpha(1); return e; },
        advance: (e, nx, ny, dt) => this.advanceEnemy(e, nx, ny, dt),
        food: () => this.legion.food, spend: n => { if (this.legion.food < n) return false; this.legion.food -= n; return true; },
        banner: (t, d, c) => this.showWaveBanner(t, d, c), sfx: k => this.sfx.play(k as never),
        openGate: () => pass.openGate(), block: b => { this.sishuiObstacles?.footprints.push(...b); }, skipTo: sec => { this.elapsed = Math.max(this.elapsed, sec); },
        hpScale: () => this.chapter.hpScale(this.elapsed),
        guardGate: p => { this.legion.formation.anchor = p; for (const u of this.legion.units) u.ai.nextThink = 0; },
        rampart: mul => { this.player.passive.rampartMul = mul; if (mul > 1) this.showWaveBanner('登城', false, `城头上武器范围 +${Math.round((mul - 1) * 100)}%`); },
        win: () => { if (this.over) return; this.bossKilled = true; this.finish(true, 'boss'); }, lose: () => { if (!this.over) this.finish(false, 'keep'); }, // 府衙失守（主将还活着）：不按阵亡结算
        guide: t => showBarkCard(this, { side: 'left', name: '守城 · 喘息布防', text: t }),
      }, {tier: this.city.tier, dtier: this.defTier, office: lv.office ?? 1, muster: lv.muster ?? 0, start, wallLine: start.y + DEFENSE.wallY, gateX: start.x, chapter: this.lootChapter()});
      this.events.once('shutdown', () => { this.defend?.clear(); this.defend = null; });
      this.defenseBrief();
    }
    /** 守城简报（剧情开着时开战前一张军情卷轴；剧情关闭只留横幅提示）。 */
    private defenseBrief() {
      let first = true; try { first = localStorage.getItem(DEFENSE_FIRST_KEY) !== '1'; localStorage.setItem(DEFENSE_FIRST_KEY, '1'); } catch { /* ignore */ }
      const lord = getCharacter(this.runConfig.character as never)?.name ?? '主公', general = this.chapter.bossName.replace(/^.*·\s*/, '');
      const lines = defenseBrief({ city: this.city.name, tier: this.city.tier, faction: FACTIONS[this.owner].name, general, lord, first });
      if (!storyWanted('stage')) { this.time.delayedCall(600, () => { if (!this.over) this.showWaveBanner(`守城 · ${this.city.name}`, true, '守住城门；府衙被破即失守'); }); return; }
      const show = () => { if (this.over) return; const was = this.mode; this.setMode('story');
        storyScroll(this, GAME_WIDTH, GAME_HEIGHT, IS_DESKTOP, { name: 'story-defense-brief', confirmName: 'story-defense-brief-confirm', kicker: '守城 · 军情', title: `${this.city.name}告急`, lines, reward: '', confirm: '上城守御', background: 'rest_camp',
          onDone: () => { this.children.getByName('story-defense-brief')?.destroy(); if (!this.over && this.mode === 'story') this.setMode(was === 'story' ? 'none' : was); } }); };
      this.time.delayedCall(60, show);
    }
    /** 守城军情 / 诊断仅采样当前场景，不读取或导出永久存档。 */
    private defenseBriefing(): DefenseBrief {
      const a = this.assault, v2 = a?.gateHelp(), old = this.defend?.snapshot();
      const snapshot = a?.snapshot() ?? old, waves = v2?.waves ?? old?.waves ?? 0;
      const wave = v2?.wave ?? old?.wave ?? 0, phase = v2?.phase ?? old?.phase ?? 'attack';
      const end = wave * (DEFENSE.attackSec + DEFENSE.restSec) + (phase === 'final' ? DEFENSE.finalSec : phase === 'rest' ? DEFENSE.attackSec + DEFENSE.restSec : DEFENSE.attackSec);
      const left = v2?.left ?? Math.max(0, Math.ceil(end - this.elapsed));
      const broken = snapshot?.gateOpen ?? false;
      const action = v2?.sortieOpen ? '砸毁器械，及时回城' : phase === 'rest' ? '补给修整' : broken ? '退守府衙' : phase === 'final' ? '抵挡末波' : '守住城头与府衙';
      const target = action + ' · ' + (wave + 1) + '/' + waves + '波';
      const phaseLine = (phase === 'rest' ? '喘息' : phase === 'final' ? '末波' : phase === 'done' ? '已结束' : '敌军攻城') + ' · 剩余 ' + left + ' 秒';
      const key = IS_DESKTOP ? hotkeyLabel('sortie') + ' 或点击互动提示' : '点击主将附近的互动提示';
      const gate = v2?.reason ?? (broken ? '城门已破 · 退守府衙，无需开门' : '此守城规则不支持主动开门');
      const details = [phase === 'rest' ? (v2 ? '补充滚木与热油；可修门或出城破坏器械。倒计时结束后进入下一波。' : '补充设施与守军；城门未破时可修门。倒计时结束后进入下一波。') : phase === 'final' ? '守到本波倒计时结束，或击败攻城主将即可获胜。' : '抵挡当前攻势，倒计时结束后休整；无需开门或清光所有敌兵才能推进。',
        '府衙被毁或主将阵亡会失守；城门被破不等于立即失败。'];
      if (v2) {
        details.push('每波出城一次：攻城开始 ' + DEFENSE_V2.sortie.afterSec + ' 秒后，或喘息期可用；开门后 ' + DEFENSE_V2.sortie.durationSec + ' 秒回城。');
        details.push('操作位置：门楼内侧互动点，' + key + '。城内楼梯处先上城头；' + (v2.atGate ? '你已到达门楼互动点。' : '请先靠近门楼内侧。'));
        if (v2.prompt && v2.prompt !== v2.reason) details.push('当前位置：' + v2.prompt.replace(/^F · /, key + ' · '));
        if (broken) details.push(phase === 'rest' ? '喘息期间在门楼内侧堵门，修到 ' + Math.round(DEFENSE_V2.assault.repair.reopenPct * 100) + '% 后关闭。' : '门楼内侧可下城守府衙；喘息时再堵门。');
      } else details.push('当前为旧版守城：门由敌军攻破；不用按键开门，守住全部波次即可。');
      const anomalies: string[] = [];
      if (!snapshot || waves < 1) anomalies.push('守城控制器或波次缺失');
      if (!this.over && this.mode === 'none') {
        if (v2 && (v2.expectedPhase !== phase || v2.expectedWave !== wave)) anomalies.push('波次状态与计时不一致');
        if (!v2 && phase === 'final' && this.elapsed > end + 1) anomalies.push('末波已到时但尚未结算');
        if ((v2?.keep ?? old?.keep ?? 1) <= 0) anomalies.push('府衙已毁但尚未结算');
      }
      if (v2 && this.defV2) { const expected = broken ? 'broken' : v2.sortieOpen ? 'sortie' : 'closed'; if (this.defV2.gateVisualState !== expected) anomalies.push('城门外观与状态不一致'); }
      return {target, phase: phaseLine, gate, details, anomalies, diagnostic: {
        scene: this.sys.settings.key, city: this.city.id, rules: v2 ? 'defense-v2' : 'defense-v1', test: this.test,
        mode: this.mode, over: this.over, elapsed: Math.round(this.elapsed * 10) / 10, combatMs: Math.round(this.combatNow),
        wave: wave + 1, waves, phase, left, player: {hero: this.runConfig.character, x: Math.round(this.player.x), y: Math.round(this.player.y), hp: Math.round(this.player.hp)},
        enemies: this.enemies.filter(e => e.active && !e.isSupplySlot).length, allies: this.legion.units.filter(u => u.active).length,
        boss: this.boss ? {active: this.boss.active, hp: Math.round(this.boss.hp)} : null,
        gateArt: this.defV2?.gateVisualState ?? (broken ? 'broken' : 'closed'), interactionKey: hotkeyLabel('sortie'), gateHelp: v2 ?? null, snapshot
      }};
    }
    /** 测试用：守城控制器。 */
    get defenseBattle() { return this.defend; }
    /** 守城：关墙北面是城外（敌营），不套「城门没破前墙内只刷远程」（那条规则是攻城时城里在北）。 */
    protected behindClosedWall(x: number, y: number) { return this.defend || this.defV2 ? null : super.behindClosedWall(x, y); }
    /** 守城 v2：宝箱 / 回血点 / 机缘这些要主将去捡的，落在墙面上或城外就挪到城头走道（墙面上捡不到；城外要等出城冲阵）。 */
    protected fieldPlace(x: number, y: number) { const p = super.fieldPlace(x, y), w = this.defV2?.g; if (!w || p.y < w.W - DEFENSE_V2.layout.rim - 8) return p; return { x: Math.max(w.X0 + 60, Math.min(w.X1 - 60, p.x)), y: (w.top + w.W) / 2 }; }
    /** 守城 v2：定宽场地（城墙铺满地图全宽，四边山崖 / 民居 / 营栅收边，镜头夹在场地里）；地形层只画边外那一圈。 */
    protected arenaDef() { return this.defV2 ? v2ArenaDef(this.defV2.g) : super.arenaDef(); }
    protected terrainDef() { return this.defV2 ? arenaTerrain(v2ArenaDef(this.defV2.g)) : super.terrainDef(); } // 左右边带山崖接在城墙端头外沿
    /** 守城 v2 低打高：主将在城头上挨城外射上来的箭（往上飞的）× height.arrowIn.hero。 */
    protected playerBulletMul(bullet: { vy: number; img: { x: number; y: number } }) { const g = this.defV2?.g; return g && bullet.vy < 0 && onWalk(g, this.player) ? DEFENSE_V2.height.arrowIn.hero : super.playerBulletMul(bullet); }
    /** 守城 v2：城外往城头射、瞄主将的箭从垛口后的兵头上抛过去（城防弓手站满前排后，主将原来一下都挨不着；低打高 ×height.arrowIn.hero 照算）。 */
    protected bulletArcs(bullet: { vy: number }) { const g = this.defV2?.g; return !!g && bullet.vy < 0 && onWalk(g, this.player); }
    /** 守城 v2：主将在城头时，城外弓手每 height.heroAimEvery 个里 1 个专瞄主将。 */
    protected aimHero(enemy: Enemy) { const g = this.defV2?.g; return !!g && enemy.y > g.F - 30 && onWalk(g, this.player) && enemy.spawnId % DEFENSE_V2.height.heroAimEvery === 0; }
    /** 守城打赢：结局写「守城成功」。 */
    protected victoryLabel() { return this.defense ? '守城成功' : super.victoryLabel(); }
    /** 守城 v2：舆图画整张场地（以场地中心为画心），标四段城头状态、城门 / 府衙血量、云梯车 / 冲车。 */
    protected mapCenter() { const b = this.defV2?.g.bounds; return b ? {x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2} : super.mapCenter(); }
    protected mapFort() { return this.assault?.fort() ?? super.mapFort(); }
    /** 守城 v2：泉眼 / 水井放城里（内侧女墙以北，走马道下城去喝；屏外有箭头），不立在城头走道上。 */
    protected healPlace(x: number, y: number) { const w = this.defV2?.g; if (!w || y < w.innerTop - 40) return super.healPlace(x, y); return super.healPlace(Math.max(w.X0 + 80, Math.min(w.X1 - 80, x)), w.stairTop - 60); } // 直梯梯顶以北（不压在直梯 / 门楼楼阁上）
    /**
     * 守城 v2：镜头夹在场地 + 边带以内。StageArena 设了镜头边界，但本项目的镜头原点是左上（main.ts），Phaser 的 clampX 按居中算，
     * 镜头放大时会多出 (宽 − 显示宽) / 2 一截（实测最左端多看到约 120 的空地）；这里按左上原点再夹一次。
     */
    protected updateCamera(dt: number) {
      super.updateCamera(dt); const g = this.defV2?.g; if (!g || this.cutscene?.active) return;
      const c = this.cameras.main, P = DEFENSE_V2.layout.edgeBand, B = g.bounds, vw = c.width / c.zoom, vh = c.height / c.zoom;
      // Phaser 自己的镜头边界（StageArena.setBounds）在渲染前才夹、晚于地面对齐（syncGround）——夹得多时地面会错开露出底色。守城 v2 关掉它，在这里（地面对齐之前）按左上原点夹一次（main.ts：相机都是左上原点）。
      c.useBounds = false;
      c.scrollX = Phaser.Math.Clamp(c.scrollX, B.left - P, Math.max(B.left - P, B.right + P - vw)); c.scrollY = Phaser.Math.Clamp(c.scrollY, B.top - P, Math.max(B.top - P, B.bottom + P - vh));
    }
    /** 守城 v2：主将在城头时镜头往城外让（墙面 + 墙脚在画面里）。 */
    protected cameraBiasY() { return this.defV2?.cameraBias(this.player, this.cameras.main.zoom / RENDER_SCALE, GAME_HEIGHT) ?? 0; }
    /** 守城 v2：F = 一键互动（推梯 / 滚木 / 泼油 / 修门），不再当「出击」。 */
    protected interactOverride() { if (!this.assault) return false; if (this.mode === 'none' && !this.over) this.assault.interact(); return true; }
    /** 守城 v2：E = 叫预备队来主将所在这段。 */
    protected legionOrderOverride() { if (!this.defV2 || this.mode !== 'none' || this.over) return false; if (this.assault?.sortieOpen) { this.showWaveBanner('出城中 · E 不可用', false); return true; } this.defV2.callReserve(this.player.x); return true; }
    /** 守城 v2 首次引导：每个 key 只出一次（存档），左下角军师卡。 */
    private v2Guide(key: string) {
      const text = DEFENSE_V2.guide[key]; if (!text || this.over) return; let seen: string[] = [];
      try { seen = JSON.parse(localStorage.getItem(DEFENSE_V2.guideKey) ?? '[]'); } catch { /* 存储不可用 */ }
      if (seen.includes(key)) return; seen.push(key); try { localStorage.setItem(DEFENSE_V2.guideKey, JSON.stringify(seen)); } catch { /* ignore */ }
      this.v2GuideShown.push(key); showBarkCard(this, { side: 'left', name: '简雍', text }); // 军师卡借简雍立绘（义军早期的谋士；没有立绘的名字会空一个圆框）
    }
    /** 测试读：这一场弹过的引导卡。 */ v2GuideShown: string[] = [];
    /** 守城喘息时不刷兵。 */
    protected updateSpawner(dt: number, time: number) { if (this.defend?.resting || this.assault?.resting) return; super.updateSpawner(dt, time); }
    protected customChapter() { return this.city ? this.battleDef() : null; }
    protected abandonRun() { if (!this.over) abandonExpedition(this.receipt, this.allies.filter(u => u.active && u.reserveSoldier).map(u => u.kind)); }
    protected handleBattlePointer(pointer: Phaser.Input.Pointer) { return this.mode === 'none' && !this.over ? (this.enemyCamps?.pointer(pointer) ?? false) : false; }
    /** 城门未破时，城门是武器的优先目标（在刺程内时）。 */
    protected priorityWeaponTarget(range: number, bodyRadius = true) {
      const camp = this.enemyCamps?.target(range, bodyRadius); if (camp) return camp;
      const t = this.mid?.priorityTarget(range); if (t) return t;
      if (this.gateAlive && this.bossTimeReached && Math.hypot(this.gate!.x - this.player.x, this.gate!.y - this.player.y) <= range + (bodyRadius ? this.gate!.radius : 0)) return this.gate;
      // 2026-11-16 修：原来营寨 / 城门不在射程时返回 null，首领 / 精锐优先被整个吃掉（黄忠宝雕弓对首领 0 伤害），改为退回基类的首领 > 精锐
      return super.priorityWeaponTarget(range, bodyRadius);
    }
    private get bossTimeReached() { return this.elapsed >= this.chapter.waves[this.chapter.waves.length - 1].start; }
    protected tryCustomBossSkill() { if (!this.controller || !this.boss?.active) return false; this.controller.forceSkill(this.combatNow); return true; }
    protected spawnBoss() {
      if (this.defV2) { super.spawnBoss(); const b = this.boss; if (b) { const bp = this.defV2.bossPoint(); b.sprite.setPosition(bp.x, bp.y); showBarkCard(this, { side: 'left', name: this.chapter.bossName.replace(/^.*·\s*/, ''), text: defenseBossLine('intro', this.city.name, b.spawnId) }); } return; }
      if (this.defend) { super.spawnBoss(); const b = this.boss; if (b) { const bp = this.defend.bossPoint(); b.sprite.setPosition(bp.x, bp.y); } if (b) showBarkCard(this, { side: 'left', name: this.chapter.bossName.replace(/^.*·\s*/, ''), text: defenseBossLine('intro', this.city.name, b.spawnId), intro: true }); return; } // 守城：攻城主将从墙外来（不走攻城的城门 / 中城规则）
      // 攻城：中小城不出守将（目标是拔旗 / 毁箭楼后占领府衙）；大城须城门已破
      if (this.mid) {
        if (this.mid.phase !== 'hall' || this.boss?.active) return;
        super.spawnBoss(); const b = this.boss as Enemy | null; if (!b) return;
        b.hp = b.maxHp = Math.round(b.maxHp * this.mid.prof.bossHpMul);
        // 大城：势力名将两阶段（第四章首领招式组：半血进二阶段，专属技能按城轮换）
        if (this.city.tier === 'large') { const kit = siegeLargeKit(this.city); this.controller = new GuanduBoss({scene: this, boss: b, player: this.player, army: this.legion, spawn: (kind, x, y) => this.scriptedSpawn(() => this.spawnEnemy(kind, x, y, 1, true))}, kit.stage, this.combatNow, {atlas: kit.atlas, name: this.chapter.bossName}); }
        return;
      }
      if (!this.defense && this.city?.tier !== 'large') return;
      // 大城：城门未破，大将不出城
      if (this.city?.tier === 'large' && this.gateAlive) { if (!this.gateWarned) { this.gateWarned = true; this.showWaveBanner('城门紧闭 · 先破城门！', true); } return; }
      super.spawnBoss();
      if (this.boss && this.city.tier === 'large') { const kit = siegeLargeKit(this.city); this.controller = new GuanduBoss({scene: this, boss: this.boss, player: this.player, army: this.legion, spawn: (kind, x, y) => this.scriptedSpawn(() => this.spawnEnemy(kind, x, y, 1, true))}, kit.stage, this.combatNow, {atlas: kit.atlas, name: this.chapter.bossName}); }
    }
    /** 中小城守将：近身追击，无特殊技能；大城大将走技能控制器。 */
    protected customBossStep(enemy: Enemy, dt: number, now: number) {
      if (enemy !== this.boss) return false;
      if (this.defend?.bossStep(enemy, dt)) return true; // 守城：攻城主将先砍门、穿门洞进城
      if (this.assault?.bossStep(enemy, dt)) return true; // 守城 v2：攻城主将先砍门
      if (this.mid?.stepBoss(enemy, dt, now)) return true;
      if (this.controller) { this.controller.update(dt, now); return true; }
      const dx = this.player.x - enemy.x, dy = this.player.y - enemy.y, d = Math.hypot(dx, dy) || 1, nx = d > 48 ? dx / d : 0, ny = d > 48 ? dy / d : 0;
      // crowdSteering 下 advanceEnemy 用 moveVx/moveVy，而 EnemyMovement 对首领一律置 0（首领通常由控制器驱动）——中小城守将没有控制器，须自己给速度，否则原地不动
      enemy.moveVx = nx * enemy.def.speed; enemy.moveVy = ny * enemy.def.speed;
      this.advanceEnemy(enemy, nx, ny, dt); return true;
    }
    protected hitEnemy(enemy: Enemy, raw: number, now: number, source: 'melee' | 'arrow' | 'fire' = 'melee', ally = false, weaponHit = true, ...context:VariantHitContext) { if (enemy === this.boss && this.controller) { raw *= this.controller.incoming(ally); this.controller.hit(now); } if (enemy === this.boss && this.mid) raw *= this.mid.bossDamageMul(); if (this.mid) raw *= this.mid.outgoingMul(); /* 城内武库已占：我军伤害 +8% */
      // 守城 v2：主将近战往下打墙面 / 墙脚 ×0.6（箭矢 / 投射不打折）；打中走道南沿的普通兵 → 推下城摔死
      const v2Melee = !!this.assault && !!this.defV2 && !ally && source === 'melee';
      if (v2Melee && enemy.y > this.defV2!.g.W && !enemy.isSupplySlot) raw *= DEFENSE_V2.assault.hero.belowMelee;
      else if (this.assault && this.defV2 && !ally && source !== 'melee' && !enemy.isSupplySlot && enemy.y > this.defV2.g.W - DEFENSE_V2.layout.rim && onWalk(this.defV2.g, this.player)) raw *= DEFENSE_V2.height.down.damage; // 居高临下
      const r = super.hitEnemy(enemy, raw, now, source, ally, weaponHit, ...context);
      if (v2Melee && enemy.active && enemy.hp > 0) this.assault!.tryPushOff(enemy, this.player);
      return r; }
    protected bossHasDeathArt() { return !!this.controller; }
    protected killEnemy(enemy: Enemy) {
      this.mid?.onKilled(enemy);
      if (this.flag && enemy === this.flag.e && enemy.spawnId === this.flag.life) { this.flag.art.destroy(); this.flag = null; this.showWaveBanner('帅旗已拔', true, '占领府衙！'); }
      const tower = this.towers.find(t => t.e === enemy && t.e.spawnId === t.life); if (tower) { tower.label.destroy(); this.towers.splice(this.towers.indexOf(tower), 1); this.showWaveBanner(this.towers.length ? '箭楼已毁 · 还剩 ' + this.towers.length + ' 座' : '箭楼尽毁', true); }
      if (enemy === this.gate && enemy.spawnId === this.gateLife) { this.gateLabel?.setText('城门已破！'); this.showWaveBanner('城门已破 · 大将出城！', true); this.time.delayedCall(2200, () => this.gateLabel?.setVisible(false)); }
      this.enemyCamps?.onDestroyed(enemy, this.combatNow); if (enemy === this.boss) this.controller?.defeat();
      if (this.defend && enemy === this.boss) showBarkCard(this, { side: 'left', name: this.chapter.bossName.replace(/^.*·\s*/, ''), text: defenseBossLine('fall', this.city.name, enemy.spawnId) });
      if (enemy.kind !== 'boss' && this.unpaid.delete(enemy.spawnId) && enemy.active && !enemy.isSupplySlot) {
        const drops = this.itemDrops, elite = enemy.kind === 'elite'; this.noLoot = true; this.itemDrops = null;
        const m0 = this.runMerit.elite; /* 首领阶段超额的精锐本来就没计战功（data/bossStall.ts），只扣真记上的 */
        try { super.killEnemy(enemy); } finally { this.noLoot = false; this.itemDrops = drops; } if (elite && this.runMerit.elite > m0) this.runMerit.elite -= 1; return;
      }
      super.killEnemy(enemy);
    }
    update(time: number, delta: number) {
      const before = this.combatNow; super.update(time, delta);
      if (this.defend && !this.over) this.defend.update(delta / 1000);
      if (this.defV2 && !this.over && this.mode === 'none') { this.defV2.update(this.combatNow, this.assault?.sortieOpen); this.assault?.update(delta / 1000); if (this.assault) this.defV2.autoReinforce(this.assault.threats(), this.combatNow, this.assault.sortieOpen);
        if (this.v2Buff && this.elapsed >= this.v2Buff.until) { this.legion.damageMul /= this.v2Buff.mul; this.v2Buff = null; }
        const on = onWalk(this.defV2.g, this.player); if (on !== this.v2Rampart) { this.v2Rampart = on; this.player.passive.rampartMul = on ? DEFENSE_V2.height.down.range : 1; } } // 登城：武器范围加成（居高临下，data height.down.range）
      if (this.assault) { this.edgeGuide ??= new EdgeGuide(this); this.edgeGuide.update(this.assault.guideTargets(), this.player, this.mode === 'none' && !this.over); } // 屏外：撞门的冲车、失守的段
      // 城门 / 吊桥一破（城外段结束）：援军跟进 SIEGE_ALLIES.gateWave 队（2026-11-20 用户「攻城战我方兵生成太快了」：平时少、破城后再加一波）
      const midPhase = this.mid?.phase; if (midPhase && midPhase !== this.lastMidPhase) { if (this.lastMidPhase === 'outside' && this.allyPush) { for (let i = 0; i < SIEGE_ALLIES.gateWave; i++) this.allyPush.spawn(); this.showWaveBanner('援军跟进', false, '城门已破 · 义军随后杀入'); } this.lastMidPhase = midPhase; }
      if (this.combatNow > before && !this.over && this.mode === 'none') { if (!this.awaitingChest) this.enemyCamps?.update(this.combatNow); if (!this.defense) this.updateGoals((this.combatNow - before) / 1000); }
      this.controller?.updateDeath(delta);
      // 屏边目标指示：冲车 / 箭楼 / 城门 / 要点在屏外时指方向（2026-11-21 总制作人：原地站了近三分钟不知道往哪走）
      if (!this.defense) { this.edgeGuide ??= new EdgeGuide(this); this.edgeGuide.update(this.siegeGuideTargets(), this.player, this.mode === 'none' && !this.over); }
      if (this.gateLabel && this.gateAlive) {
        const left = this.chapter.waves[this.chapter.waves.length - 1].start + 60 - this.elapsed;
        this.gateLabel.setText(`城门 ${Math.ceil(this.gate!.hp)}/${this.gate!.maxHp}` + (this.bossTimeReached ? ` · ${Math.max(0, Math.ceil(left))}秒内破门` : ''));
      }
      if (this.boss?.active && this.controller) this.hudTexts.bossEnergy.setText(this.controller.label);
      this.defenseObjective?.update(time);
    }
    /** 攻城没有关间招募休整：战中招兵照常。 */
    /** 攻城：大将倒下后不立即结算，进入占领府衙阶段。 */
    protected finish(victory: boolean, reason: RunEndReason = 'death') {
      if (this.over) return;
      this.defend?.closePrep(); // 结算时收掉喘息布防面板（主将阵亡 / 失守 / 守住）
      if (this.mid && victory && !this.captured) { if (this.mid.phase !== 'done') { this.setMode('none'); this.mid.plantFinalFlag(() => { this.captured = true; this.bossKilled = true; this.finish(true, 'boss'); }); } return; }
      if (!this.defense && victory && !this.captured) { this.setMode('none'); this.startCapture(); return; }
      super.finish(victory, reason);
      const T = SIEGE[this.city.tier];
      if (this.defense) { this.finishDefense(victory, T.reward); return; }
      // 速攻奖励：破城时剩余时间超过限时的一半，攻城奖励（军粮 / 战功）加成
      this.speedBonus = victory && this.elapsed <= this.limit * (1 - SIEGE_TIMER.speed.remainingShare); const k = this.speedBonus ? 1 + SIEGE_TIMER.speed.rewardBonus : 1;
      const reward = settleSiege(this.receipt, {victory, bossKilled: this.bossKilled, debug: this.test || this.debugModified || this.debugJumped || this.player.damageImmune, elapsed: this.elapsed, reward: {merits: Math.round(T.reward.merits * k), provisions: Math.round(T.reward.provisions * (k + (victory ? this.cityBonus.share : 0))) + (victory ? this.cityBonus.flat : 0)}, firstBonus: FIRST_CAPTURE_BONUS, returned: this.allies.filter(u => u.active && u.reserveSoldier).map(u => u.kind)});
      this.controller?.clear();
      // 回天下地图时播「XX 归入版图」（插旗、朱印、疆域染色）；地图读到后清掉
      if (reward.captured) this.registry.set('mapCaptured', this.city.id);
      this.resultTexts.subtitle.setText(victory ? `${this.city.name}归入义军版图${reward.first ? ' · 首次攻占' : ''}` : (reason === 'timeout' ? '久攻不下 · 撤军' : '攻城失利 · 整军再战'));
      const caught = victory && this.bossKilled && !this.capturesBlocked() ? tryCapture('siege', factionGeneral(this.owner) ?? '', this.owner) : null;
      this.resultTexts.body.setText(this.resultTexts.body.text + '\n永久奖励 · 钱币 +' + reward.provisions + cityIncomeLine(reward) + captureLine(caught) + (reward.captured && this.speedBonus ? `\n速攻破城 · 攻城奖励 +${Math.round(SIEGE_TIMER.speed.rewardBonus * 100)}%` : '') + (this.mid?.settleLines().length ? '\n' + this.mid.settleLines().join('\n') : '') + (reason === 'timeout' && !victory ? '\n撤军收场 · 存档不受损失，只收本季钱币' : '') + (reward.alert ? `\n${FACTIONS[reward.alert.attacker].name}不甘失地，${this.city.name}告急！` : ''));
      this.mapButtons(victory);
    }
    private finishDefense(victory: boolean, base: {merits: number; provisions: number}) {
      const reward = settleDefense(this.receipt, {victory, intercept: this.intercept, bossKilled: this.bossKilled, debug: this.test || this.debugModified || this.debugJumped || this.player.damageImmune, elapsed: this.elapsed, reward: base, returned: this.allies.filter(u => u.active && u.reserveSoldier).map(u => u.kind)});
      this.controller?.clear();
      this.resultTexts.subtitle.setText(this.intercept ? (victory ? `迎击告捷 · ${this.city.name}告急解除` : `迎击失利 · ${this.city.name}围城提前一战`) : victory ? `${this.city.name}守住了 · 告急解除` : `守城失利 · ${this.city.name}已被围`);
      this.resultTexts.body.setText(this.resultTexts.body.text + '\n永久奖励 · 钱币 +' + reward.provisions + cityIncomeLine(reward) + captureLine(victory && this.bossKilled && !this.capturesBlocked() ? tryCapture('defense', factionGeneral(this.owner) ?? '', this.owner) : null) + (victory ? (this.intercept ? '' : `\n民心安定 · ${this.city.name}接下来 ${DEFENSE_RULES.moraleBattles} 战钱币产出 +${Math.round(DEFENSE_RULES.moraleMul * 100)}%`) : '\n城池尚在；若改去别处出征，此城将失守'));
      this.mapButtons(victory);
    }
    /** 单场收益上限：守城 / 攻城各一档（data/battleLootCap.ts）。 */
    protected battleCapKind(): BattleCapKind { return this.defense ? 'defense' : 'siege'; }
    /** 测试 / 调试战斗不触发招降（?roster=1 时测试照常）。 */
    private capturesBlocked() { return (this.test && new URLSearchParams(location.search).get('roster') !== '1') || this.debugModified || this.debugJumped || this.player.damageImmune;
    }
    /** 城池建设跳转（留给主城会话接）：registry cityBuildTarget = 城 id；场景 CityBuildScene 存在则进入，否则回天下地图聚焦此城。 */
    private openCityBuild() {
      this.registry.set('cityBuildTarget', this.city.id); this.registry.set('mapFocusCity', this.city.id);
      this.scene.start(this.scene.manager.keys['CityBuildScene'] ? 'CityBuildScene' : 'WorldMapScene');
    }
    private mapButtons(victory: boolean) {
      const home = this.resultPanel.getByName('result-home') as Phaser.GameObjects.Text;
      home?.setText('返回天下地图').removeAllListeners('pointerdown').on('pointerdown', () => { this.registry.set('mapFocusCity', this.city.id); this.scene.start('WorldMapScene'); });
      // 中城占领后接城池建设（主城会话在做城池界面）：有 CityBuildScene 就直接进，没有先回天下地图并记下要建设的城
      if (victory && this.mid) home?.setText('建设城池').removeAllListeners('pointerdown').on('pointerdown', () => this.openCityBuild());
      const restart = this.resultPanel.getByName('result-restart') as Phaser.GameObjects.Image;
      restart?.removeAllListeners('pointerdown').on('pointerdown', () => { if (victory) { this.registry.set('mapFocusCity', this.city.id); this.scene.start('WorldMapScene'); } else this.scene.restart(); });
    }
  };
}
