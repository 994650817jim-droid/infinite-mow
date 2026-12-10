import type {VariantHitContext} from '../systems/SchoolVariantCombat';
import Phaser from 'phaser';
import {BALANCE, IS_DESKTOP, pointerInJoystickArea} from '../config';
import {EnemyCamps} from '../systems/EnemyCamps';
import {YanjinRaid} from '../systems/YanjinRaid';
import {YanjinVolley} from '../systems/YanjinVolley';
import {BaimaFlankRoute} from '../systems/BaimaFlankRoute';
import {intelRandom} from '../data/campaignIntel';
import type {PhasePlan} from '../data/stagePhases';
import {GameScene} from './GameScene';
import { prepareWuchaoParty } from '../dev/WuchaoParty';
import {weaponUpgrade} from '../data/upgrades';
import {GuanduBoss} from '../systems/GuanduBoss';
import {HEBEI_PLAN} from '../data/dualBossPlans';
import {dualOff} from '../systems/DualBoss';
import {BossMount} from '../systems/BossMount';
import {BOSS_MOUNTS} from '../data/bossMoves';
import {BOSS_OLD} from '../systems/BossKit';
import {guanduBattle, GUANDU_STAGES, GUANDU_PLAYABLE, GUANDU_ATLAS_FILES, type GuanduStage} from '../data/guanduChapter';
import {isChapterTestRun} from '../systems/ChapterProgress';
import {abandonExpedition, arcStagePlayable, beginArcExpedition, settleArcExpedition, permanentEffects, takeExpeditionReserve} from '../world/WorldStore';
import {packCampaign, type CampaignTransfer} from '../systems/Campaign';
import {applyCitySpecialties} from '../systems/CityBonuses';
import {cityIncomeLine} from '../world/WorldStore';
import {guanduScenery} from '../systems/GuanduScenery';
import {wuchaoLineOpen, type WuchaoLayout} from '../data/wuchaoField';
import {ordersOf} from '../systems/BattleOrders';
import {SishuiObstacles} from '../systems/SishuiObstacles';
import {SishuiPass} from '../systems/SishuiPass';
import {FACTION_PROPS} from '../systems/PropsV2';
import type {EnemyKind} from '../types';

/** 4-1 白马 / 4-2 延津的袁军大营（统筹会话 2026-11-17 障碍物整改）。数值初值，交平衡会话。 */
export const YUAN_CAMP: {wallY: number; tents: ReadonlyArray<readonly [number, number]>} & Partial<Record<number, {rider: EnemyKind; gate: readonly [string, string]}>> = {
  wallY: -560, tents: [[-480, -430], [-760, -400], [480, -430], [760, -400]],
  1: {rider: 'infantry', gate: ['袁军辕门大开', '颜良率亲卫杀出']},
  2: {rider: 'cavalry', gate: ['袁军辕门大开', '文丑率河北骑杀出']},
};
import {GrainDepots} from '../systems/GrainDepots';
import {ensureYuanTextures} from '../systems/YuanPalette';
import {guanduYuanSourceKeys} from '../data/guanduChapter';
import type {Enemy} from '../entities/Enemy';
import type {RunEndReason} from '../types';
import type {RunConfig} from '../data/characters';
import { loadBossSheet } from '../systems/ArtStyle';

/** 第四章已开放的最后一关（P1 为 4-1）；打完它即返回天下地图。 */
const LAST_PLAYABLE = Math.min(3, GUANDU_PLAYABLE) as GuanduStage;

/**
 * 第四章 · 官渡之战 战斗场景。结构与第三章 ThirdGameScene 相同（出征 / 结算 / 休整 / 跨关继承 / 敌营），
 * 独立成类以保证第三章行为不受影响；进度写入 WorldStore 的 guandu 篇章。
 */
export function guanduGameSceneClass(Base: typeof GameScene) {
  return class GuanduGameScene extends Base {
    protected achievementArc() { return 'guandu'; }
    protected renderCards(): void {
      super.renderCards();
      if (!this.wuchaoActive) return;
      const subtitle = this.levelPanel.getByName('upgrade-subtitle') as Phaser.GameObjects.Text;
      if (this.bossKilled) { subtitle.setVisible(false); return; }
      const threat = this.wuchaoArchersActive() ? '弓营仍在供兵' :
        this.depots?.intact ? '留仓可破首领招式' : '粮仓已尽，集中攻将';
      const withTroops = this.allies.some(ally => ally.active);
      const advice = this.upgradeOptions.flatMap(card => {
        if (card.kind !== 'tactic' || card.desc.includes('精研')) return [];
        if (card.id === 'tactic_swift') return ['疾行印可助转翼'];
        if(card.variantId==='venom_quick'||card.variantId==='venom_pair')return ['伏毒可留到焚仓破绽'];
        if(card.variantId==='engine_line'||card.variantId==='engine_fan')return ['定向布弩可守住营道'];
        if (card.id === 'tactic_snare' && !this.player.growth.build.variantReplaces('snare')) return ['绊阵可拖慢追兵'];
        if (card.id === 'tactic_chain') return ['连环适合同一目标持续输出'];
        if (withTroops && card.id === 'tactic_watch') return ['守望可护接敌部曲'];
        if (withTroops && card.id === 'tactic_rally') return ['整军可医治接敌部曲'];
        if (withTroops && card.id === 'tactic_coordination' && !this.player.growth.build.variantReplaces('coordination')) return ['协击可让部曲集火守将'];
        return [];
      })[0];
      if (IS_DESKTOP) subtitle.setY(115);
      subtitle.setBackgroundColor('#221b16').setPadding(6, 0).setVisible(true)
        .setText(advice ? threat + ' · ' + advice : threat);
    }
    protected padTargets() { return [...(this.enemyCamps?.padTargets() ?? []), ...(this.depots?.padTargets() ?? []), ...(this.yanjinRaid?.padTargets() ?? []), ...(this.shieldVolley?.padTargets() ?? []), ...(this.flankRoute?.padTargets() ?? [])]; }
    protected padClearTargets() { this.enemyCamps?.cancel(); this.depots?.cancel(); this.yanjinRaid?.cancelFocus(); this.shieldVolley?.cancelFocus(); this.flankRoute?.field.cancel(); }
    private flankRoute?:BaimaFlankRoute;
    private shieldVolley?:YanjinVolley;
    private yanjinDrill=false;
    private yanjinRaid?: YanjinRaid;
    protected customPhases(plan: PhasePlan) {
      if (!this.yanjinRaid) return super.customPhases(plan);
      return {phases:plan.phases.map(p=>p.kind==='event'?{...p,name:'延津争粮',caption:'轻骑争夺辎重'}:p)};
    }
    protected redirectAmbush(slots: number) {
      const raid=this.yanjinRaid;
      if(!raid)return 0;
      const riders=raid.begin(slots,this.combatNow);
      if(!riders || raid.state!=='riding' || !raid.wagon)return riders;
      const cover=this.shieldVolley?.coverRaid(this.combatNow,raid.riders[0].enemy,raid.wagon,slots-riders,
        (kind,x,y)=>this.spawnEnemy(kind,x,y))??0;
      return riders+cover;
    }
    protected updateEnemies(dt:number,time:number):void {
      if(this.yanjinRaid?.state!=='riding')this.shieldVolley?.endCover();
      this.shieldVolley?.tick(this.combatNow);
      super.updateEnemies(dt,time);
    }
    protected customEnemyStep(enemy: Enemy,dt: number,now: number,target: {x:number;y:number}) {
      return this.shieldVolley?.step(enemy,dt,target,now) || this.yanjinRaid?.step(enemy,dt,now) || super.customEnemyStep(enemy,dt,now,target);
    }
    private enemyCamps?: EnemyCamps;
    /** 焚粮目标（粮垛 / 辎重车）。 */
    private depots?: GrainDepots;
    private wuchaoLayout?: WuchaoLayout;
    private firstFacility = '';
    private fieldOrder = '';
    private openedField = false;
    private bossEntryDepots: number | null = null;
    private breakHits = new Set<number>();
    private campsCut: string[] = [];
    private fieldLives = new WeakMap<Enemy, number>();
    private fieldVisible(from: {x: number; y: number}, enemy: Enemy) {
      if (this.fieldLives.get(enemy) !== enemy.spawnId) return true;
      return wuchaoLineOpen(from, enemy, this.sishuiObstacles?.footprints ?? []);
    }
    protected wuchaoArchersActive() { return this.enemyCamps?.hasSource('archer') ?? false; }
    protected wuchaoCourierOrder() { return this.enemyCamps?.courierOrder('archer') ?? null; }
    protected fieldCourier(accept:(p:{x:number;y:number})=>boolean){return this.enemyCamps?.courierOrder(undefined,accept)??null;}
    private fieldSlot(create: () => Enemy | null): Enemy | null {
      const e = create();
      return e ?? (this.wuchaoActive && this.supplies?.releaseDecorationSlot() ? create() : null);
    }
    private guanduStage: GuanduStage = 1; private controller?: GuanduBoss; private receipt = ''; private test = false;
    /** 马厩赠马键（见 data/mounts.ts HORSES.reward）。 */
    protected stableRewardKey(): string | null { return 'guandu-' + this.guanduStage; }
    /** 官渡：没打过的关从存档点开打先整军（同各篇章场景）。 */
    protected musterOnSortie() { return true; }
    /** 首领招降表的键：guandu-关:首领 id（颜良 / 文丑 / 淳于琼）。 */
    protected surrenderKey(): string | null { return 'guandu-' + this.guanduStage + ':' + this.chapter.bossStyle; }
    /** 乌巢（4-3）：三座粮仓全烧 → 劝淳于琼 +15%。 */
    protected parleyFlags(): Record<string, boolean> { return { depotsAllBurned: this.wuchaoActive ? this.depots?.burned === 3 : !!this.depots && this.depots.intact === 0 && (this.depots.burned ?? 0) > 0 }; }
    constructor() { super('GuanduGameScene'); }
    preload() { super.preload();  for (const [key, url] of Object.entries(GUANDU_ATLAS_FILES)) if (!this.textures.exists(key)) loadBossSheet(this.load, key, url); }
    create() {
      this.flankRoute=undefined;
      this.guanduStage = (this.registry.get('guanduStage') ?? 1) as GuanduStage; this.test = isChapterTestRun();
      // 袁军配色贴图须在任何敌兵生成前就绪
      const yuanKeys = ensureYuanTextures(this, guanduYuanSourceKeys());
      if (!GUANDU_STAGES[this.guanduStage - 1] || !this.test && (this.guanduStage > LAST_PLAYABLE || !arcStagePlayable('guandu', this.guanduStage))) { this.scene.start('WorldMapScene'); return; }
      const saved = this.registry.get('runConfig') as RunConfig | undefined, transfer = this.registry.get('guanduTransfer') as CampaignTransfer | undefined;
      this.registry.remove('guanduTransfer'); this.registry.remove('campaignTransfer');
      if (transfer && transfer.character === saved?.character) this.registry.set('campaignTransfer', transfer);
      // encounter 'qunxiong' 表示“群雄篇章式战斗”（由 customChapter 提供关卡），GameScene 据此走自定义章节路径。
      this.registry.set('runConfig', {...saved, character: saved?.character ?? 'zhaoyun', chapter: 'hulao', westStage: 3, encounter: 'qunxiong'});
      super.create();
      const flags=new URLSearchParams(location.search);
      this.yanjinDrill=import.meta.env.DEV && this.test && !transfer && this.guanduStage===2
        && this.registry.get('yanjinPreviewOpened')===true && flags.get('yanjinDrill')==='1';
      const canonicalStage=this.guanduStage===2||this.guanduStage===3;
      if(import.meta.env.DEV && flags.get('buildVariants')==='1' && canonicalStage && !this.hardMode && this.registry.get('hardChapter')!=='guandu' && !this.encounterPreview
        && (!this.test ? !this.campaignReplay :
          (this.wuchaoActive && this.registry.get('wuchaoPreviewOpened')) ||
          (this.registry.get('yanjinPreviewOpened') && (this.guanduStage === 2 || this.wuchaoActive))))this.enableBuildVariants();
      this.controller = undefined; this.chapter = guanduBattle(this.guanduStage); this.runConfig = {...this.runConfig, encounter: 'qunxiong'};
      this.receipt = this.test ? '' : beginArcExpedition('guandu', this.guanduStage, this.allies.filter(u => u.active && u.reserveSoldier).map(u => u.kind));
      const effect = permanentEffects(); this.legion.healingMultiplier = effect.healMultiplier; applyCitySpecialties(this.player, effect, !transfer, {legion: this.legion, supplies: this.supplies});
      if (!transfer) {
        for (let i = 0; i < effect.reinforcements; i++) this.legion.recruit(i === 0 ? 'swordsman' : 'spearman', 1, true);
        if (!this.test) for (const kind of takeExpeditionReserve(effect.reserveSlots)) { this.legion.recruit(kind, 1, true); this.allies[this.allies.length - 1].reserveSoldier = true; }
      }
      if (import.meta.env.DEV && this.test && !transfer && this.wuchaoActive && this.registry.get('wuchaoPreviewOpened')
        && new URLSearchParams(location.search).get('wuchaoParty') === '1') {
        prepareWuchaoParty(this.player, this.legion, this.player.growth.build.variantsEnabled);
      }
      this.battlefieldDetails.useStructuredLayout(); if (this.supplies) this.supplies.randomGeneration = false;
      const requested = import.meta.env.DEV && this.test ? new URLSearchParams(location.search).get('wuchaoLayout') : null;
      const layoutRandom = this.sortieIntel ? intelRandom(this.sortieIntel.seed,'wuchao-layout') : Math.random;
      this.wuchaoLayout = this.wuchaoActive ? (requested === 'A' || requested === 'B' ? requested : layoutRandom() < .5 ? 'A' : 'B') : undefined;
      this.firstFacility = ''; this.fieldOrder = ''; this.openedField = false;
      this.bossEntryDepots = null; this.breakHits.clear(); this.campsCut = [];
      const art = guanduScenery(this, this.guanduStage, (frame, x, y, size) => this.spawnSceneProp(frame, x, y, size), this.wuchaoLayout);
      this.ground.setTexture(art.key).setTileScale(1);
      this.sishuiObstacles = new SishuiObstacles(); this.sishuiObstacles.footprints.splice(0, this.sishuiObstacles.footprints.length, ...art.boxes);
      // 4-1 白马 / 4-2 延津：北面袁军大营——木栅横在北面、辕门居中、营帐在辕门两翼（第 2 波起出兵，可烧毁；全毁后刷兵变稀）；颜良 / 文丑出阵时从辕门杀出
      const yc = YUAN_CAMP[this.guanduStage];
      if (yc) { this.sishuiPass = new SishuiPass(this.passHost(), {towers: false, wenjiu: false, wallY: YUAN_CAMP.wallY, palisade: FACTION_PROPS[2].key, tentSpots: YUAN_CAMP.tents, tentRider: yc.rider, tentFaction: 2, tentName: '袁军营帐', campName: '袁军大营', gateText: yc.gate, tag: 'yuan'}); this.sishuiObstacles = new SishuiObstacles(this.sishuiPass.footprints); }
      this.enemyCamps = new EnemyCamps({scene: this, player: this.player, create: (x, y, hp) => this.fieldSlot(() => this.supplies?.spawnCamp(x, y, hp) ?? null), spawn: (kind, x, y) => this.spawnEnemy(kind, x, y, 1), support: () => this.legion.grid.query(this.player.x, this.player.y, 260), reward: n => { this.legion.food += n; }, tent: this.tentCtx()}, art.camps, this.combatNow);
      this.legion.campTarget = u => this.enemyCamps?.assist(u) ?? null;
      this.depots = new GrainDepots({scene: this, player: this.player, create: (x, y, hp, frame, size) => this.fieldSlot(() => this.supplies?.spawnDepot(x, y, hp, frame, size) ?? null), reward: n => { this.legion.food += n; }}, art.depots);
      if(this.guanduStage===1 && !this.hardMode && !this.encounterPreview){
        this.flankRoute=new BaimaFlankRoute(this,this.sishuiObstacles,this.player);
      }
      if(this.guanduStage===2 && !this.hardMode && !this.encounterPreview){
        this.shieldVolley=new YanjinVolley(this,this.player,this.legion.warnings,(e,nx,ny,dt)=>{
          e.moveVx=nx*e.def.speed;e.moveVy=ny*e.def.speed;this.advanceEnemy(e,nx,ny,dt);
        },(e,target,atHero)=>this.fireEnemyArrow(e,target,atHero),
          this.sortieIntel?.id==='yanjin' && !(import.meta.env.DEV && this.test && flags.get('yanjinTiming')==='split'));
        this.events.once('shutdown',()=>{this.shieldVolley?.destroy();this.shieldVolley=undefined;});
      }
      if (this.guanduStage===2 && this.sortieIntel?.id==='yanjin') {
        this.enemyCamps.canDeploy=()=>this.activeEnemyCount()<BALANCE.enemyCap-(this.bossSpawned?0:1);
        this.yanjinRaid=new YanjinRaid({scene:this,player:this.player,camps:this.enemyCamps,depots:this.depots,
          footprint:e=>this.supplies?.footprintOf(e),
          spawn:(x,y)=>this.spawnEnemy('cavalry',x,y),
          move:(e,nx,ny,dt)=>{e.moveVx=nx*e.def.speed;e.moveVy=ny*e.def.speed;this.advanceEnemy(e,nx,ny,dt);},
          banner:(title,detail)=>this.showWaveBanner(title,false,detail)});
        this.events.once('shutdown',()=>{this.yanjinRaid?.clear();this.yanjinRaid=undefined;});
      }
      if (this.wuchaoActive) {
        this.fieldLives = new WeakMap([...this.enemyCamps.camps, ...this.depots.depots].map(t => [t.enemy, t.life]));
        this.legion.projectileBlocker = this.friendlyShotBlocked = (fromX, fromY, toX, toY) => {
          const walls = this.sishuiObstacles?.footprints;
          return !!walls?.length && !wuchaoLineOpen({x: fromX, y: fromY}, {x: toX, y: toY}, walls);
        };
        this.legion.campTarget = u => {
          const target = this.enemyCamps?.assist(u);
          return target && this.fieldVisible(u, target) ? target : null;
        };
        this.depots.tacticalLabels = this.enemyCamps.tacticalLabels = true;
        this.enemyCamps.onBatchCancelled = (name, batch) => this.showWaveBanner('军令截断', false, name + '第' + batch + '批援兵未出营');
        if (!this.depots.total) this.wuchaoObjectiveFault('粮仓创建失败');
      }
      const keys = (this.registry.get('battleTextureKeys') ?? []) as string[];
      this.registry.set('battleTextureKeys', [...new Set([...keys, ...Object.keys(GUANDU_ATLAS_FILES), art.key, art.roadKey, ...yuanKeys])]);
      this.hudTexts.chapter.setText(this.chapter.name);
      this.setupStory('guandu', this.guanduStage); // 剧情第四章（基类按 encounter 没建）：关前过场 / 幕间 / 军情
      this.events.once('shutdown', () => { this.depots?.clear(); this.depots = undefined; this.enemyCamps?.clear(); this.enemyCamps = undefined; this.controller?.clear(); this.controller = undefined; });
    }
    protected abandonRun() { if (!this.over) abandonExpedition(this.receipt, this.allies.filter(u => u.active && u.reserveSoldier).map(u => u.kind)); }
    /** 点选敌营或粮草设为优先目标（两者互斥）。 */
    protected handleBattlePointer(pointer: Phaser.Input.Pointer):boolean|'hint' {
      if (this.mode !== 'none' || this.over) return false;
      const gate=this.flankRoute?.pointer(pointer);
      if(gate==='hint')return gate;
      if(gate){this.enemyCamps?.cancel();this.depots?.cancel();return true;}
      if (this.yanjinRaid?.pointer(pointer)) { this.depots?.cancel(); this.enemyCamps?.cancel(); this.shieldVolley?.cancelFocus(); return true; }
      if(this.shieldVolley && !pointerInJoystickArea(pointer) && !this.input.hitTestPointer(pointer).some(o=>(o as Phaser.GameObjects.Image).scrollFactorX===0)
        && this.shieldVolley.selectAt(this.cameras.main.getWorldPoint(pointer.x,pointer.y))){
        this.depots?.cancel();this.enemyCamps?.cancel();return true;
      }
      if (this.depots?.pointer(pointer)) { this.enemyCamps?.cancel(); this.yanjinRaid?.cancelFocus(); return true; }
      return this.enemyCamps?.pointer(pointer) ?? false;
    }
    // 2026-11-16 修：原来营寨 / 粮仓不在射程时返回 null，首领 / 精锐优先被整个吃掉（黄忠宝雕弓在 3-3、5-3 对首领 0 伤害），改为退回基类的首领 > 精锐
    protected priorityWeaponTarget(range: number, bodyRadius = true) {
      const target = this.enemyCamps?.target(range, bodyRadius) ?? this.depots?.target(range, bodyRadius) ?? this.yanjinRaid?.target(range,bodyRadius) ?? this.shieldVolley?.target(range,bodyRadius);
      if (target && (!this.wuchaoActive || this.fieldVisible(this.player, target))) return target;
      return super.priorityWeaponTarget(range, bodyRadius);
    }
    protected tryCustomBossSkill() { if (!this.controller || !this.boss?.active) return false; this.controller.forceSkill(this.combatNow); return true; }
    protected customChapter() { return guanduBattle(this.guanduStage); }
    protected spawnAroundPlayer(kind:EnemyKind,force=false,fieldWave=false):Enemy|null {
      if(!force && !this.bossSpawned && kind!=='elite' && this.shieldVolley){
        const member=this.shieldVolley.enlist(this.combatNow,(role,x,y)=>this.spawnEnemy(role,x,y));
        if(member)return member;
      }
      const flank=this.flankRoute?.field, guard=flank?.guards[flank.posted];
      if(flank && guard && !force && !this.bossSpawned && this.elapsed>=guard.after && this.elapsed<45){
        const distance=Math.hypot(this.player.x-guard.x,this.player.y-guard.y);
        if(distance>=110 && distance<=580){
          const enemy=this.spawnEnemy(guard.kind,guard.x,guard.y);
          if(enemy)flank.posted++;
          return enemy;
        }
      }
      return super.spawnAroundPlayer(kind,force,fieldWave);
    }
    protected spawnBoss() {
      const had = this.boss?.active;
      super.spawnBoss();
      if(this.boss?.active)this.shieldVolley?.stop();
      if (this.wuchaoActive) {
        if (had || !this.boss?.active) return;
        this.bossEntryDepots = this.depots?.intact ?? 0;
        this.events.emit('campaign-decision','乌巢 · 首领出阵时余仓'+this.bossEntryDepots+'座');
      }
      if (this.boss && !had) this.sishuiPass?.onBoss(this.boss);
      // 4-2 延津：颜良（步战）+ 文丑（骑马）双首领（dual-boss-spec 方案 A）
      const dual = !had && this.guanduStage === 2 && !BOSS_OLD && !dualOff() && !!this.boss;
      const host = (boss: Enemy) => ({scene: this, boss, campaignThreatEdges: true, frame:()=>this.buildVariants?.device,hurtFrame:(life:number,n:number)=>this.buildVariants?.damageFrame(life,n), player: this.player, army: this.legion, spawn: (kind: EnemyKind, x: number, y: number) => this.spawnEnemy(kind, x, y, 1, true),
        morale: () => ({multiplier: this.depots?.moraleMultiplier ?? 1, burned: this.depots?.burned ?? 0, intact: this.depots?.intact ?? 0}),
        depots: this.depots});
      if (this.boss) this.controller = new GuanduBoss(host(this.boss), this.guanduStage, this.combatNow, dual ? {kit: 'yanliang', atlas: GUANDU_STAGES[0].atlas, name: GUANDU_STAGES[0].boss} : {wuchaoBreaks: this.wuchaoActive});
      if (dual && this.boss && this.controller) {
        const yan = this.controller, b = this.boss; this.controller = undefined;
        b.def = {...b.def, texture: GUANDU_STAGES[0].atlas, speed: guanduBattle(1).enemies.boss.speed};
        this.startDual(HEBEI_PLAN, {id: 'yanliang', name: '颜良', enemy: b, ctrl: yan, ownKit: true, key: 'guandu-2:yanliang'},
          {id: 'wenchou', name: '文丑', at: {x: b.x + 220, y: b.y - 20}, def: {}, key: 'guandu-2:wenchou',
            make: e => { const c = new GuanduBoss(host(e), 2, this.combatNow, {kit: 'wenchou'}); return {ctrl: c, ownKit: true, mount: BOSS_MOUNTS.wenchou ? new BossMount(this, e, BOSS_MOUNTS.wenchou, () => c.busy()) : null}; }});
      }
    }
    protected customBossStep(enemy: Enemy, dt: number, now: number) { if (enemy !== this.boss || !this.controller) return false; this.controller.update(dt, now); return true; }
    protected hitEnemy(enemy: Enemy, raw: number, now: number, source: 'melee' | 'arrow' | 'fire' = 'melee', ally = false, weaponHit=true,...context:VariantHitContext) {
      if (this.wuchaoActive && enemy.isSupplySlot && !ally && !this.fieldVisible(this.player, enemy)) return false;
      const ctrl = enemy === this.boss ? this.controller : undefined;
      const hp = enemy.hp, opening = this.wuchaoActive && ctrl?.breakOpen(now) ? ctrl.metrics.shaken : 0;
      if (ctrl) { raw *= ctrl.incoming(ally); ctrl.hit(now); }
      const result = super.hitEnemy(enemy, raw, now, source, ally, weaponHit,...context);
      if (opening && enemy.hp < hp) this.breakHits.add(opening);
      return result;
    }
    /** 官渡首领控制器自己播倒地帧。 */
    protected bossHasDeathArt() { return !!this.controller; }
    protected killEnemy(enemy: Enemy) {
      this.yanjinRaid?.noteKill(enemy);
      if (enemy.isSupplySlot && this.depots?.onDestroyed(enemy, this.combatNow)) {
        if (this.wuchaoActive) {
          const depot = this.depots.depots.find(d => d.life === enemy.spawnId);
          this.firstFacility ||= depot?.point.name ?? '粮仓';
          this.wuchaoFacilityDown('depot');
        }
        if (this.boss?.active && this.guanduStage === 3) {
          const before=this.controller?.metrics.shaken??0;
          this.controller?.shaken(this.combatNow);
          if(this.wuchaoActive)this.events.emit('campaign-decision',(this.controller?.metrics.shaken??0)>before?'乌巢 · 焚仓打断守将，制造破绽':'乌巢 · 首领在场时焚仓，未出现破绽');
        } else if(this.wuchaoActive)this.events.emit('campaign-decision','乌巢 · 守将出阵前焚仓，削弱袁军士气');
      }
      if (enemy.isSupplySlot && this.enemyCamps?.onDestroyed(enemy, this.combatNow) && this.wuchaoActive) {
        const name = this.enemyCamps.camps.find(c => c.life === enemy.spawnId)?.point.name ?? '敌营';
        this.firstFacility ||= name; this.campsCut.push(name);
        this.wuchaoFacilityDown('camp');
        this.showWaveBanner(name + '已毁', false, '本营后续援兵停止集结');
      }
      if (enemy === this.boss) { if (this.bossRetreats(enemy)) this.controller?.clear(); else this.controller?.defeat(); }
      super.killEnemy(enemy);
    }
    protected updateHud() {
      super.updateHud();
      if (this.yanjinRaid?.state==='riding' && !this.over) this.hudTexts.chapter.setText(this.yanjinRaid.hint);
      if (!this.wuchaoActive || !this.depots || this.over) return;
      const burned = this.depots.burned, left = this.depots.intact;
      const main = this.bossSpawned ? (this.awaitingChest ? '收取战利品' : '迎战淳于琼') :
        this.wuchaoDeputyDown ? (burned || !left ? '整备迎敌' : '焚毁一仓') :
        this.waveIndex >= 1 ? '击败守将' : '拆营或焚仓';
      const hint = this.bossSpawned && left ? '余仓可破势' : this.wuchaoArchersActive() ? '弓营仍在供兵' :
        this.campsCut.includes('守粮弓营') ? '弓营支援已断' : '夜袭乌巢';
      const caption = main + ' · ' + hint;
      this.hudTexts.chapter.setText(caption);
      if (this.fieldOrder !== caption) {
        this.fieldOrder = caption;
        ordersOf(this)?.set('wuchao-main', {label: main, kind: 'main', detail: hint, order: -1});
      }
    }
    update(time: number, delta: number) {
      const before = this.combatNow; super.update(time, delta);
      if (this.combatNow > before && !this.over && this.mode === 'none') {
        if(this.yanjinDrill && this.yanjinRaid && this.phasePlan){
          this.yanjinDrill=false;
          const event=this.phasePlan.phases.find(p=>p.kind==='event');
          if(event){
            const weapon=this.player.weapons[0];
            for(let level=weapon.level;level<3;level++)weaponUpgrade(weapon,this.player).apply(this.player,this.player.weapons,this.player.growth);
            this.player.sprite.setPosition(-165,-110);
            const kinds = ['swordsman', 'spearman', 'archer'] as const;
            if (this.legion.squadsEnabled && new URLSearchParams(location.search).get('squadDrill') === '1') {
              // The same six starting units for both practice routes, independent of copied save bonuses.
              this.legion.clear();
              for (const team of ['A', 'B'] as const) {
                this.legion.recruitSquad = team;
                for (const kind of kinds) this.legion.recruit(kind, 1, true);
              }
              this.legion.recruitSquad = 'A';
            } else {
              for (const kind of kinds) this.legion.recruit(kind, 1, true);
            }
            // Enter the ambush on the next update; jumping into the preceding phase would
            // also dispatch its entire elite squad immediately before the practice encounter.
            this.elapsed=event.start;this.combatNow=this.elapsed*1000;
            this.openedField=true;
          }
        }
        this.flankRoute?.update(this.combatNow,this.combatNow-before);
        if(this.flankRoute && !this.openedField && this.elapsed>1){
          this.openedField=true;
          this.showWaveBanner('白马 · 河北弓营',false,'西口迎弓阵，东栅可近前拆开 · 缺口也通敌骑');
        }
        if(this.yanjinRaid && !this.openedField && this.elapsed>2){
          this.openedField=true;
          this.showWaveBanner('斥候报：河北轻骑备马',false,'两分钟后骑队劫粮 · 要削营请现在出发，要断援请留意辎重车');
        }
        this.yanjinRaid?.update(this.combatNow,this.bossSpawned);
        if (!this.awaitingChest) this.enemyCamps?.update(this.combatNow);
        this.depots?.update(this.combatNow);
      }
      if (this.wuchaoActive && !this.openedField && this.mode === 'none' && !this.over && this.elapsed > 1) {
        this.openedField = true;
        this.showWaveBanner('夜袭乌巢', false, '拆营断其援兵 · 首领在场时焚仓可制造破绽');
      }
      this.controller?.updateDeath(delta);
      if (this.boss?.active && this.controller) this.hudTexts.bossEnergy.setText(this.controller.label + (this.legion.count > 12 ? ' · 军势护阵' : ''));
    }
    protected renderRecruit() { if (this.resting) { this.campUI?.open('guandu-' + this.guanduStage, GUANDU_STAGES[this.guanduStage]?.name ?? '返回天下地图'); return; } super.renderRecruit(); }
    protected continueCampaign() {
      if (!this.resting || this.mode !== 'rest' || this.guanduStage >= LAST_PLAYABLE) return;
      const next = (this.guanduStage + 1) as GuanduStage; if (!this.test && !arcStagePlayable('guandu', next)) return;
      const transfer = packCampaign(this.runConfig.character, this.player, this.legion, this.followers); transfer.chapter = 'hulao';
      this.registry.set('guanduTransfer', transfer); this.registry.set('guanduStage', next); this.resting = false; this.scene.restart();
    }
    protected finish(victory: boolean, reason: RunEndReason = 'death') {
      if (this.over) return;
      if(this.yanjinRaid?.state==='riding')this.events.emit('campaign-decision','战斗结束时骑队仍在运粮途中');
      super.finish(victory, reason);
      this.yanjinRaid?.clear();
      const lastLeg = this.guanduStage >= LAST_PLAYABLE;
      const reward = settleArcExpedition('guandu', this.receipt, {victory, bossKilled: this.bossKilled, kills: this.kills, elapsed: this.elapsed, debug: this.test || this.debugModified || this.debugJumped || this.player.damageImmune, returned: !victory || lastLeg ? this.allies.filter(u => u.active && u.reserveSoldier).map(u => u.kind) : []});
      this.controller?.clear();
      this.resultTexts.subtitle.setText(victory ? this.chapter.victoryText : '率部退守，整军再战');
      this.resultTexts.body.setText(this.resultTexts.body.text + '\n永久奖励 · 钱币 +' + reward.provisions + cityIncomeLine(reward));
      if (this.wuchaoActive) {
        const camp = this.campsCut.includes('守粮弓营') ? '弓营断援' : this.wuchaoArchersActive() ? '弓营仍在' : '';
        const entry = this.bossEntryDepots === null ? '' : '入阵余仓' + this.bossEntryDepots;
        const openings = this.controller?.metrics.shaken ?? 0;
        const skipped = this.enemyCamps?.interceptedBatches ?? 0;
        const facts = [this.firstFacility ? '先破' + this.firstFacility : '设施未破', camp, entry,
          openings ? '焚仓破绽' + openings + '次（命中' + this.breakHits.size + '次）' : '',
          skipped ? '截停弓营' + skipped + '批' : ''].filter(Boolean);
        this.resultTexts.body.setText('乌巢战况  ' + facts.join(' · ') + '\n' + this.resultTexts.body.text);
      }
      const home = this.resultPanel.getByName('result-home') as Phaser.GameObjects.Text;
      home?.setText(victory ? '返回天下地图' : '返回主菜单').removeAllListeners('pointerdown').on('pointerdown', () => { this.registry.remove('campaignTransfer'); this.registry.remove('guanduTransfer'); this.scene.start(victory ? 'WorldMapScene' : 'MenuScene'); });
      const restart = this.resultPanel.getByName('result-restart') as Phaser.GameObjects.Image;
      restart?.removeAllListeners('pointerdown').on('pointerdown', () => { this.registry.remove('guanduTransfer'); this.registry.remove('campaignTransfer'); this.scene.restart(); });
      if (victory && !lastLeg) { this.pendingLevels = 0; this.pendingRecruit = false; this.freeRecruit = false; this.resting = true; this.renderRecruit(); /* 受伤跨关继承，休整不自动回满，改由军医治疗 */ this.setMode('rest'); }
    }
  };
}
