import { translate } from '../i18n/language';
import { HERO_ACTIONS } from '../data/heroActions';
import { HERO_ACTION_SCALE } from '../data/heroActionFit';
import { companyHeroFit } from '../coop/heroPoseFit';
import { FIELD_PAINT, fieldPaintFor, loadFieldPaint } from '../ui/FieldPaint';
import {uiSfx} from '../systems/Sfx';
import {CINDERS,EMBER} from '../rules/burning';
import {CoopRetinueView,preloadCompany} from '../coop/CoopRetinueView';
import { drawMortalWarning } from '../systems/MythicTelegraph';
import { loadSurvivorBossFx, playSurvivorBossFx, updateSurvivorBossFx, clearSurvivorBossFx } from '../systems/SurvivorBossFx';
import Phaser from 'phaser';
import { SnapshotTimeline, type BattleSnapshot } from '../coop/SnapshotTimeline';
import { GAME_WIDTH, GAME_HEIGHT, IS_DESKTOP } from '../config';
import { Joystick } from '../ui/Joystick';
import { campaignHeader, campaignHonour, campaignPanel, campaignStages, campaignTrack, type CampaignReport } from '../ui/GauntletCampaignPanel';
import { coopSocketUrl, type Fighter, type Foe, type ServerMessage, type Side, type CoopMode, type BossWarning, type PartyMember } from '../coop/protocol';
import world from '../coop/arena.json';
import gauntlet from '../coop/gauntlet.json';
import { challengeWave, mythicArtKey, mythicBoss, tierTitle, type MythicWarning } from '../data/mythicGauntlet';
import { walkRow } from '../systems/GroundMotion';
import { preloadMythic, prepareMythicActions, mythicFacing, poseMythic, clearMythicSignature, clearMythicWarning, drawMythicWarning, paintMythicSignature } from '../systems/MythicArt';
import { GAUNTLET_NAME } from '../data/gauntlet';
import { CHARACTERS, getCharacter, type CharacterId } from '../data/characters';
import { WEAPON_HIT_TYPE } from '../data/hitFeel';
import { heroUnlocked } from '../systems/HeroUnlocks';
import roster from '../coop/roster.json';
import { buildRecolor } from '../systems/IffOverlay';
import { ART_V2_FILES } from '../systems/ArtStyle';
import { FIELD_STARS, MARK_STAR, COMPANY_STARS } from '../data/coopStars';
import { historyFigures, modeKey, saveModeBest, scoreRun } from '../systems/GauntletHistory';
import { isChapterTestRun } from '../systems/ChapterProgress';
import { activeSlot } from '../systems/SaveSlots';
const networkStars=[...FIELD_STARS,MARK_STAR,...COMPANY_STARS,CINDERS];

type ActorView = { body: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text; tx: number; ty: number; strike: number; walkFacing?: number; walkPhase?: number; walkStride?: number; hitAt?: number; hitDir?: number; lastSeen?: number };
const TROOPS: Record<string, {name:string;art:{walk:string;attack:string;cell:number}}> = roster.types;
const BOSS_SHEETS: Record<string, string[]> = gauntlet.bosses;
const ATTACK_SHEETS: Readonly<Record<string, string>> = {
  zhangliang: 'yellow_zhangliang_attack', zhangbao: 'yellow_zhangbao_cast', zhangjiao: 'zhangjiao_cast', huaxiong: 'huaxiong_attack', lubu: 'lubu_attack',
};
const REWARDS = new Map([...gauntlet.rewards, ...networkStars.map(s=>({...s,name:'将星 · '+s.name})), {id:EMBER.id,name:'火种',detail:'本命命中点燃敌军，每半秒结算一次。'}, { id: 'heal', name: '整备', detail: '回复 45% 最大生命' }].map(reward => [reward.id, reward]));

export class CoopScene extends Phaser.Scene {
  private recordSlot=0;
  private panel!: HTMLElement;
  private status!: HTMLElement;
  private socket?: WebSocket;
  private connectionTimer?: number;
  private retryTimer?: number;
  private retryUntil = 0;
  private resumeSession?: { code: string; token: string; graceMs: number };
  private connectionBlocked = false;
  private connectionNotice?: HTMLElement;
  private arena?: Phaser.GameObjects.TileSprite;
  private keyset?: Record<string, Phaser.Input.Keyboard.Key>;
  private stick?: Joystick;
  private hp?: Phaser.GameObjects.Text;
  private score?: Phaser.GameObjects.Text;
  private partyBars?: Phaser.GameObjects.Graphics;
  private movementAt = 0;
  private timeline = new SnapshotTimeline();
  private displayed?: BattleSnapshot;
  private slot: Side = 0;
  private phase: 'setup' | 'lobby' | 'battle' | 'draft' | 'result' = 'setup';
  private readonly companyView=new CoopRetinueView();
  private companyOrder?:HTMLButtonElement;
  private fighters = new Map<Side, ActorView>();
  private readonly bowSounds = new Map<Side, { sequence: number; seenAt: number }>();
  private foes = new Map<number, ActorView>();
  private marks: Phaser.GameObjects.Image[] = [];
  private troopFx?: Phaser.GameObjects.Graphics;
  private readonly troopTextures = new Set<string>();
  private warning?: Phaser.GameObjects.Graphics;
  private generalTexture?: string;
  private mythicSignature?: Phaser.GameObjects.Image;
  private mythicClock = 0;
  private preparedMythic = '';
  private mythicId = '';
  private mythicCue: MythicWarning | null = null;
  private generalTextures = new Set<string>();
  private readonly heroTextures = new Set<string>();
  private availableHeroes: CharacterId[] = [];

  constructor() { super('CoopScene'); }

  private lastBossFx = '';
  preload(): void {
    loadFieldPaint(this);
    preloadCompany(this);
    preloadMythic(this);
    loadSurvivorBossFx(this);
    // Small standalone bundle; the home scene may have skipped the main battle preload.
    if (!this.textures.exists('coop_foe')) {
      this.load.spritesheet('coop_foe', 'assets/processed/enemy_infantry_walk_sheet.png', { frameWidth: 96, frameHeight: 96 });
    }
    if (!this.textures.exists('coop_ground')) this.load.image('coop_ground', 'assets/processed/yellow/ground-1.png');
  }

  create(): void {
    uiSfx(); // Arm audio before either player's first lobby gesture.
    this.bowSounds.clear();
    this.lastBossFx = '';
    this.timeline.clear(); this.displayed=undefined;
    this.phase = 'setup';
    this.movementAt = 0;
    this.fighters.clear();
    this.troopTextures.clear();
    this.foes.clear();this.companyView.clear();this.companyOrder=undefined;
    this.generalTexture = undefined;
    this.mythicSignature = undefined; this.mythicCue = null; this.mythicId = ''; this.mythicClock = 0; this.preparedMythic = '';
    this.marks = [];
    this.cameras.main.setScroll(0, 0).setBackgroundColor('#1b170f');
    this.panel = document.createElement('section');
    this.panel.className = 'coop-layer';
    this.panel.style.setProperty('--coop-camp', 'url("' + new URL('assets/world/rest-camp.webp', document.baseURI).href + '")');
    this.panel.setAttribute('aria-label', translate('双人联机'));
    document.body.append(this.panel);
    this.renderSetup();
    this.events.once('shutdown', () => {
      this.disconnect();
      this.panel.remove();
      this.input.keyboard?.removeAllKeys(true);
      this.arena = undefined;
      this.stick = undefined;
      this.partyBars = undefined;
      this.hp = undefined;
      this.score = undefined;
      this.warning = undefined;
      for (const foe of this.foes.values()) foe.body.destroy();
      this.releaseGeneral();
      for (const fighter of this.fighters.values()) fighter.body.destroy();
      for (const key of this.heroTextures) if (this.textures.exists(key)) this.textures.remove(key);
      this.heroTextures.clear();
      this.fighters.clear();
      this.troopTextures.clear();
      this.foes.clear();this.companyView.clear();this.companyOrder=undefined;
      this.marks = [];
    });
  }

  private card(title: string, description: string, layout = 'summary'): HTMLElement {
    this.panel.classList.remove('coop-during-battle', 'coop-draft');
    this.panel.replaceChildren();
    const card = document.createElement('div');
    card.className = 'coop-card coop-' + layout;
    const heading = document.createElement('h1');
    heading.textContent = translate(title);
    const detail = document.createElement('p');
    detail.textContent = translate(description);
    this.status = document.createElement('p');
    this.status.className = 'coop-status';
    this.status.setAttribute('role', 'status');
    const header = document.createElement('header');
    header.append(heading);
    if (description) header.append(detail);
    card.append(header, this.status);
    this.panel.append(card);
    return card;
  }

  private button(label: string, action: () => void): HTMLButtonElement {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = translate(label);
    element.addEventListener('click', action);
    return element;
  }

  private back(): void { this.scene.start('MenuScene'); }

  private renderSetup(message = '', previousCode = ''): void {
    this.phase = 'setup';
    const card = this.card('双人联机', `与好友合力斩将，靠近倒地队友 ${gauntlet.rescueSeconds} 秒即可扶起。`, 'setup');
    this.status.textContent = translate(message);

    const actions = document.createElement('div');
    actions.className = 'coop-entries';
    const hostSection = document.createElement('section');
    const hostTitle = document.createElement('h2');
    hostTitle.textContent = translate('创建战局');
    const modes = document.createElement('div');
    modes.className = 'coop-feature';
    modes.style.setProperty('--coop-cover', 'url("' + new URL('assets/epic-home/dongzhuo-mobile.webp', document.baseURI).href + '")');
    const name = document.createElement('strong');
    name.textContent = translate(GAUNTLET_NAME);
    const detail = document.createElement('span');
    detail.textContent = translate('并肩闯十阵 · 告捷后可挑战鬼神名将');
    const portrait = new Image();
    portrait.alt = '';
    portrait.src = 'assets/ink-scroll/lvbu.webp';
    modes.append(portrait, name, detail);
    let extreme=new URLSearchParams(location.search).get('challenge')==='extreme';
    const route=this.button(extreme?'极限三十阵':'标准二十阵',()=>{
      extreme=!extreme;route.textContent=translate(extreme?'极限三十阵':'标准二十阵');route.setAttribute('aria-pressed',String(extreme));
    });
    route.title=translate('切换挑战阵数');route.setAttribute('aria-pressed',String(extreme));
    const host = this.button('创建房间', () => this.connect({ type: 'create', mode: 'gauntlet', extreme }));
    host.classList.add('coop-primary');
    hostSection.append(hostTitle, modes, route, host);

    const guestSection = document.createElement('section');
    const guestTitle = document.createElement('h2');
    guestTitle.textContent = translate('加入好友');
    const form = document.createElement('form');
    const code = document.createElement('input');
    code.placeholder = translate('六位房间码');
    code.setAttribute('aria-label', translate('六位房间码'));
    code.autocomplete = 'off';
    code.autocapitalize = 'characters';
    code.maxLength = 6;
    code.value = previousCode;
    const join = document.createElement('button');
    join.type = 'submit';
    join.textContent = translate('加入');
    form.append(code, join);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const value = code.value.trim().toUpperCase();
      if (!/^[A-Z2-9]{6}$/.test(value)) {
        this.status.textContent = translate('请输入六位房间码');
        code.focus();
        return;
      }
      this.connect({ type: 'join', code: value });
    });
    guestSection.append(guestTitle, form);
    actions.append(hostSection, guestSection);
    const back = this.button('返回主菜单', () => this.back());
    back.className = 'coop-back';
    card.insertBefore(actions, this.status);
    card.querySelector('header')!.append(back);
  }

  private showConnection(text: string): void {
    if (!text) { this.connectionNotice?.remove(); this.connectionNotice = undefined; return; }
    if (!this.connectionNotice) {
      this.connectionNotice = document.createElement('aside');
      this.connectionNotice.className = 'coop-reconnect';
      this.connectionNotice.setAttribute('role', 'status');
      document.body.append(this.connectionNotice);
    }
    this.connectionNotice.textContent = translate(text);
  }

  private disconnect(): void {
    window.clearTimeout(this.connectionTimer); window.clearTimeout(this.retryTimer);
    const socket = this.socket; this.socket = undefined;
    this.resumeSession = undefined; this.retryUntil = 0; this.connectionBlocked = false;
    this.showConnection('');
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'leave' }));
    socket?.close();
  }

  private connect(command: { type: 'create'; mode: CoopMode; extreme?:boolean } | { type: 'join'; code: string }): void {
    this.disconnect();
    this.availableHeroes = CHARACTERS.filter(hero => heroUnlocked(hero.id, false)).map(hero => hero.id);
    this.status.textContent = translate('正在连接…');
    this.openSocket(command);
  }

  private connectionFailed(message: string, terminal = false): void {
    window.clearTimeout(this.connectionTimer);
    const socket = this.socket; this.socket = undefined; socket?.close();
    if (!terminal && this.resumeSession) {
      this.retryUntil ||= Date.now() + this.resumeSession.graceMs;
      const left = Math.ceil((this.retryUntil - Date.now()) / 1000);
      if (left > 0) {
        this.connectionBlocked = true;
        this.timeline.clear();
        this.bowSounds.clear();
        this.displayed=undefined;
        this.stick?.reset();
        this.showConnection('连接中断 · 战局暂停 · 自动重连 ' + left + '秒');
        window.clearTimeout(this.retryTimer);
        this.retryTimer = window.setTimeout(() => {
          if (this.resumeSession) this.openSocket({ type: 'resume', code: this.resumeSession.code, token: this.resumeSession.token });
        }, 1000);
        return;
      }
      message = '重连超时，战局已结束，请重新创建房间';
    }
    this.disconnect();
    if (this.phase === 'battle' || this.phase === 'draft' || this.phase === 'result') this.renderResult('连接已断开', message);
    else this.renderSetup(message);
  }

  private openSocket(command: { type: 'create'; mode: CoopMode; extreme?:boolean } | { type: 'join'; code: string } | { type: 'resume'; code: string; token: string }): void {
    const url = coopSocketUrl();
    if (!url) { this.connectionFailed('联机服务未配置', true); return; }
    if (this.retryUntil && Date.now() >= this.retryUntil) { this.connectionFailed('重连超时，请重新创建房间', true); return; }
    const socket = new WebSocket(url); this.socket = socket;
    const fail = (text: string, terminal = false) => { if (this.socket === socket) this.connectionFailed(text, terminal); };
    this.connectionTimer = window.setTimeout(() => fail('连接超时，请重试'), Math.min(8000, this.retryUntil ? this.retryUntil - Date.now() : 8000));
    socket.onopen = () => { if (this.socket === socket) socket.send(JSON.stringify(command.type === 'resume' ? command : { ...command, heroes: this.availableHeroes, starDraft:4 })); };
    socket.onerror = () => fail('无法连接联机服务，请检查网络');
    socket.onclose = () => fail('连接中断，请重试');
    socket.onmessage = event => {
      if (this.socket !== socket || typeof event.data !== 'string') return;
      let message: ServerMessage;
      try { message = JSON.parse(event.data) as ServerMessage; } catch { return; }
      window.clearTimeout(this.connectionTimer);
      if (message.type === 'session') {
        if (!this.resumeSession) this.recordSlot=activeSlot();
        this.resumeSession = { code: message.code, token: message.token, graceMs: message.graceMs };
        this.slot = message.slot; this.retryUntil = 0; this.connectionBlocked = false; this.showConnection('');
      } else if (message.type === 'connection') {
        this.connectionBlocked = message.paused;
        if (message.paused) { this.timeline.clear(); this.bowSounds.clear(); this.displayed=undefined; }
        this.showConnection(message.paused ? '队友掉线 · 战局暂停 · 等待重连 ' + message.remaining + '秒' : '');
      } else if (message.type === 'error') fail(message.message, true);
      else if (message.type === 'closed') fail(message.reason === 'reconnect-timeout' ? '队友重连超时，战局已结束' : message.reason === 'expired' ? '房间已到期' : '好友已离开房间', true);
      else if (message.type === 'lobby') this.renderLobby(message);
      else if (message.type === 'state') {
        if (this.phase==='lobby') this.enterBattle();
        if (this.phase==='draft') this.showBattleControls();
        if (this.phase==='battle') this.timeline.push(message,performance.now());
      }
      else if (message.type === 'draft') {
        if(message.continuation?.length && message.mythicSize) {
          void saveModeBest(modeKey(true,message.mythicSize,false),{kills:message.wave,wave:message.wave,ms:(message.seconds??0)*1000},isChapterTestRun(),this.recordSlot)
            .catch(e=>console.warn('双人晋级战绩保存失败',e));
        }
        this.timeline.clear(); this.bowSounds.clear(); this.displayed=undefined; this.renderDraft(message); }
      else if (message.type === 'result') {
        if(message.mythicSize && message.tier && message.wave!=null) {
          void saveModeBest(modeKey(true,message.mythicSize,message.tier==='endless'),
            scoreRun(message.generals,message.wave,(message.seconds??0)*1000,message.mythicSize,message.milestones??0,message.tier==='endless'),isChapterTestRun(),this.recordSlot)
            .catch(e=>console.warn('双人战绩保存失败',e));
        }
        this.disconnect();
        const title = !message.victory ? '连战败退' : message.reason === 'withdrawn' ? '收兵归营' :
          message.milestones === 3 ? campaignHonour(message.mythicSize ?? 10) : '连战告捷';
        this.renderResult(title, '', message);
      }
    };
  }

  private member(label: string, hero: CharacterId | null | undefined, empty: string): HTMLElement {
    const member = document.createElement('div');
    member.className = 'coop-member';
    const role = document.createElement('span');
    role.textContent = translate(label);
    const name = document.createElement('strong');
    name.textContent = translate(hero ? getCharacter(hero).name : empty);
    member.append(role, name);
    if (hero) {
      member.classList.add('coop-picked');
      const portrait = new Image();
      portrait.src = 'assets/ink-scroll/' + hero + '.webp';
      portrait.alt = '';
      portrait.decoding = 'async';
      member.prepend(portrait);
    }
    return member;
  }

  private async copyCode(code: HTMLOutputElement, button: HTMLButtonElement): Promise<void> {
    let copied = false;
    if (navigator.clipboard?.writeText) {
      try { await navigator.clipboard.writeText(code.value); copied = true; } catch { /* Try selection on LAN HTTP. */ }
    }
    if (!copied) {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(code);
      selection?.removeAllRanges();
      selection?.addRange(range);
      try { copied = document.execCommand('copy'); } catch { /* Leave the code selected for manual copy. */ }
      if (copied) selection?.removeAllRanges();
    }
    button.textContent = translate(copied ? '已复制' : '请手动复制');
  }

  private renderLobby(message: Extract<ServerMessage, { type: 'lobby' }>): void {
    this.slot = message.slot;
    this.phase = 'lobby';
    const self = message.picks.find(pick => pick.slot === this.slot)?.hero;
    const partner = message.picks.find(pick => pick.slot !== this.slot)?.hero;
    if (self) this.loadHero(self);
    if (partner) this.loadHero(partner);
    const rosterScroll = this.panel.querySelector('.coop-hero-grid')?.scrollTop ?? 0;
    const focused = this.panel.contains(document.activeElement) && document.activeElement instanceof HTMLElement
      ? document.activeElement.dataset.focus : undefined;
    const card = this.card(GAUNTLET_NAME, '', 'lobby');
    const room = document.createElement('div');
    room.className = 'coop-room-code';
    const label = document.createElement('span');
    label.textContent = translate('房间码');
    const code = document.createElement('output');
    code.className = 'coop-code';
    code.value = message.code;
    code.setAttribute('aria-label', translate('房间码'));
    const copy = this.button('复制', () => { void this.copyCode(code, copy); });
    copy.dataset.focus = 'copy';
    room.append(label, code, copy);

    const lineup = document.createElement('div');
    lineup.className = 'coop-lineup';
    lineup.append(this.member('我方', self, '待选武将'),
      this.member('队友', partner, message.count === 2 ? '待选武将' : '等待加入'));
    const heading = document.createElement('h2');
    heading.textContent = translate('选择出战武将');
    const picker = document.createElement('div');
    picker.className = 'coop-hero-grid';
    picker.setAttribute('role', 'group');
    picker.setAttribute('aria-label', translate('选择出战武将'));
    for (const id of this.availableHeroes) {
      const hero = this.button(getCharacter(id).name, () => this.send({ type: 'pickHero', hero: id }));
      hero.setAttribute('aria-pressed', String(id === self));
      hero.dataset.focus = id;
      const portrait = new Image();
      portrait.alt = '';
      portrait.loading = 'lazy';
      portrait.decoding = 'async';
      portrait.src = 'assets/ink-scroll/' + id + '.webp';
      hero.prepend(portrait);
      picker.append(hero);
    }
    card.querySelector('header')!.append(room);
    card.insertBefore(lineup, this.status);
    card.insertBefore(heading, this.status);
    card.insertBefore(picker, this.status);
    picker.scrollTop = rosterScroll;
    this.status.textContent = translate(message.count !== 2 ? '把房间码发给好友。'
      : self && partner ? this.slot ? '等待房主出征。' : '双方已就绪。' : '双方选定武将后即可出征。');

    const actions = document.createElement('footer');
    const leave = this.button('离开房间', () => this.back());
    leave.dataset.focus = 'leave';
    actions.append(leave);
    if (!this.slot) {
      const start = this.button('并肩出征', () => this.send({ type: 'start' }));
      start.disabled = !self || !partner;
      start.classList.add('coop-primary');
      start.dataset.focus = 'start';
      actions.append(start);
    }
    card.append(actions);
    if (focused) Array.from(card.querySelectorAll('button')).find(button => button.dataset.focus === focused)?.focus({ preventScroll: true });
  }

  private send(message: object): boolean {
    if (this.connectionBlocked) return false;
    if (this.socket?.readyState === WebSocket.OPEN && this.socket.bufferedAmount < 16_384) {
      this.socket.send(JSON.stringify(message));
      return true;
    }
    return false;
  }

  private showBattleControls(): void {
    this.phase = 'battle';
    this.stick?.setEnabled(true);
    this.panel.replaceChildren(this.button('离开战斗', () => this.back()));
    this.panel.classList.remove('coop-draft');
    this.panel.classList.add('coop-during-battle');
  }

  private enterBattle(): void {
    this.showBattleControls();
    this.textures.get('coop_foe').setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.warning = this.add.graphics().setDepth(0.5);
    this.troopFx = this.add.graphics().setDepth(.6);
    const camera = this.cameras.main;
    camera.setRoundPixels(true);
    this.arena = this.add.tileSprite(0, 0, world.width, world.height, 'coop_ground').setOrigin(0).setTileScale(.5).setDepth(-1);
    this.add.rectangle(world.width / 2, world.height / 2, world.width - 4, world.height - 4).setStrokeStyle(3, 0x41321c, .8);
    const theme = { fontFamily: 'IMWarHeading, serif', fontSize: '20px', color: '#f3dfad', stroke: '#191411', strokeThickness: 5 };
    this.partyBars = this.add.graphics().setScrollFactor(0).setDepth(94);
    this.hp = this.add.text(22, 14, '', { ...theme, fontSize: '17px', lineSpacing: 9 }).setScrollFactor(0).setDepth(95);
    this.score = this.add.text(22, 78, '', theme).setScrollFactor(0).setDepth(95);
    this.keyset = this.input.keyboard?.addKeys('W,A,S,D,UP,LEFT,DOWN,RIGHT') as Record<string, Phaser.Input.Keyboard.Key> | undefined;
    if (!IS_DESKTOP) {
      this.stick = new Joystick(this);
      this.input.on('pointerdown', this.stick.handleDown, this.stick);
      this.input.on('pointermove', this.stick.handleMove, this.stick);
      this.input.on('pointerup', this.stick.handleUp, this.stick);
      this.input.on('pointerupoutside', this.stick.handleUp, this.stick);
      const blur = () => this.stick?.reset();
      const stick = this.stick;
      window.addEventListener('blur', blur);
      this.events.once('shutdown', () => {
        this.input.off('pointerdown', stick.handleDown, stick);
        this.input.off('pointermove', stick.handleMove, stick);
        this.input.off('pointerup', stick.handleUp, stick);
        this.input.off('pointerupoutside', stick.handleUp, stick);
        window.removeEventListener('blur', blur);
      });
    }
    for (const tint of [0xc0e7fe, 0xc9dfa2]) {
      this.marks.push(this.add.image(0, 0, FIELD_PAINT, 'impact').setDepth(88).setTint(tint).setAlpha(0));
    }
  }

  private makeView(key: string, x: number, y: number, size: number): ActorView {
    const body = this.add.image(x, y, key, 0).setOrigin(.5, .78).setDisplaySize(size, size);
    const label = this.add.text(x, y - 38, '', { fontSize: '14px', color: '#f7e6b5', stroke: '#171210', strokeThickness: 4 }).setOrigin(.5);
    return { body, label, tx: x, ty: y, strike: 0 };
  }

  private renderState(state: BattleSnapshot, immediate=true): void {
    if (this.phase === 'lobby') this.enterBattle();
    if (this.phase === 'draft') this.showBattleControls();
    if (this.phase !== 'battle') return;
    const fxNow=state.battleMs??state.seconds*1000;

    const cue=state.gauntlet?.warning, key=cue?.fx+':'+cue?.endsAt;
    if (cue?.resolved && cue.fx && this.lastBossFx!==key) {
      this.lastBossFx=key;const arrow=cue.fx==='arrow';
      playSurvivorBossFx(this,cue.fx,cue.x+(arrow?Math.cos(cue.angle)*cue.radius/2:0),cue.y+(arrow?Math.sin(cue.angle)*cue.radius/2:0),cue.radius*(arrow?1.1:cue.fx==='thunder'?3:2.2),fxNow,arrow?cue.angle:0);
    }
    this.mythicClock=(state.battleMs??state.seconds*1000)/1000;
    this.mythicId=state.gauntlet.general?.id??'';
    if(cue?.wei?.stance==='bow' && !cue.resolved && this.mythicCue?.startsAt!==cue.startsAt) uiSfx().play('amb_horn');
    this.mythicCue=cue?.mythic?cue as MythicWarning:null;
    if(mythicBoss(this.mythicId)&&!this.mythicSignature) this.mythicSignature=this.add.image(0,0,mythicArtKey(this.mythicId)).setDepth(75);
    this.companyView.sync(this,state.retainers??[],performance.now());
    if(state.players.some(p=>p.slot===this.slot) && state.retainers?.some(u=>u[1]===this.slot) && !this.panel.contains(this.companyOrder??null)){
      const button=this.button('部曲 · 出击',()=>{const order=button.dataset.next==='guard'?'guard':'sortie';this.send({type:'order',order});});
      button.classList.add('coop-order');this.companyOrder=button;this.panel.prepend(button);
    }
    const own=state.players.find(p=>p.slot===this.slot);
    if(this.companyOrder&&own?.order){this.companyOrder.dataset.next=own.order==='guard'?'sortie':'guard';this.companyOrder.textContent=translate(own.order==='guard'?'护阵中 · 出击':'出击中 · 归阵');}
    this.drawTroops(state);
    if(immediate){updateSurvivorBossFx(this,fxNow);this.presentCues(state);}
    const nextIds=roster.waves[state.gauntlet.wave<=10?state.gauntlet.wave-1:7+(state.gauntlet.wave-11)%3]??[];
    for(const id of nextIds)this.loadTroop(id);
    for (const fighter of state.players) this.updateFighter(fighter);
    if (immediate) this.positionFighterLabels();
    const liveIds = new Set<number>();
    for (const enemy of state.enemies) {
      liveIds.add(enemy.id);
      const attack = enemy.general && !mythicBoss(enemy.general.id)
        ? (state.gauntlet.warnings ?? (cue ? [cue] : [])).find(w => w.ownerId === enemy.id || (w.ownerId === undefined && !state.gauntlet.dual && enemy.general?.id === this.mythicId)) : undefined;
      this.updateFoe(enemy, attack);
    }
    for (const [id, view] of this.foes) {
      if (liveIds.has(id)) continue;
      view.body.destroy();
      view.label.destroy();
      this.foes.delete(id);
    }
    this.loadGeneral(state.gauntlet.upcoming.id);
    if(this.preparedMythic!==state.gauntlet.upcoming.id){
      this.preparedMythic=state.gauntlet.upcoming.id;
      prepareMythicActions(this,this.preparedMythic);
    }
    const needed=new Set([state.gauntlet.upcoming.id,...state.enemies.flatMap(e=>e.general?[e.general.id]:[])].flatMap(id => ['coop_general_'+id, 'coop_general_'+id+'_action']));
    for(const key of this.generalTextures)if(!needed.has(key)){if(this.textures.exists(key))this.textures.remove(key);this.generalTextures.delete(key);}
    const self = state.players.find(f => f.slot === this.slot);
    const partner = state.players.find(f => f.slot !== this.slot);
    if (self && partner) {
      const team = [self, partner];
      this.hp?.setText(team.map((p, i) => (i ? '队友 ' : '自己 ') + getCharacter(p.hero).name + '  ' + p.hp + '/' + p.maxHp));
      const bars = this.partyBars?.clear();
      team.forEach((p, i) => {
        const y = 36 + 29 * i;
        bars?.fillStyle(0x30261f, .92).fillRect(22, y, 148, 3);
        bars?.fillStyle(p.hp / p.maxHp < .3 ? 0xe48770 : i ? 0x86bba7 : 0xe4bd76).fillRect(22, y, 148 * p.hp / p.maxHp, 3);
      });
    }
    const run = state.gauntlet;
    if (run) {
      const cue = run.warning?.name ?? (run.general ? (run.dual?'河北双雄':run.general.name) + '在阵' : run.remaining === 0 ? '本阵已平定' : `名将 ${run.remaining} 秒后登场`);
      const tier = run.tier ?? (run.wave>run.total?'endless':'mortal');
      const wave = tier==='endless'?`无尽 · 第 ${run.wave} 阵`:
        `${tierTitle[tier]} · ${challengeWave(tier,run.wave,run.total,run.mythicSize)}/${tier==='mortal'?run.total:(run.mythicSize??run.total)}`;
      const lines = [wave + ' · 已破 ' + run.cleared + ' 阵', cue];
      if (self && partner && (!self.hp || !partner.hp)) {
        const fallen = self.hp ? partner : self;
        const angle = Math.atan2(partner.y - self.y, partner.x - self.x);
        const arrow = ['→','↘','↓','↙','←','↖','↑','↗'][(Math.round(angle / (Math.PI / 4)) + 8) % 8];
        lines.push(fallen.rescue > 0 ? '救援中 ' + Math.min(99, Math.floor(fallen.rescue / gauntlet.rescueSeconds * 100)) + '%'
          : self.hp ? arrow + ' 队友倒地 · 靠近救援' : '已倒地 · 等待队友救援');
      }
      this.score?.setText(lines);
    }
  }

  private updateFighter(fighter: Fighter): void {
    if (fighter.hero === 'huangzhong') {
      const now = performance.now();
      const previous = this.bowSounds.get(fighter.slot);
      const sequence = fighter.strike.n;
      // Both server paths (enemy or open star eye) commit contact on the shot tick.
      // An initial snapshot or a long gap establishes position without replaying old shots.
      if (previous && sequence > previous.sequence && now - previous.seenAt <= 550 && !document.hidden) {
        const channel = 'coop-' + fighter.slot + ':';
        uiSfx().play('atk_bow', 1, channel);
        uiSfx().play('hitLight', 1, channel);
      }
      this.bowSounds.set(fighter.slot, { sequence, seenAt: now });
    }
    const key = this.loadHero(fighter.hero);
    const loaded = this.textures.exists(key);
    let view = this.fighters.get(fighter.slot);
    if (!view) {
      view = this.makeView(loaded ? key : 'coop_foe', fighter.x, fighter.y, 78);
      this.fighters.set(fighter.slot, view);
    }
    view.tx = fighter.x;
    view.ty = fighter.y;
    const clock=this.time.now;
    const fresh=view.lastSeen!==undefined && clock-view.lastSeen<550 && fighter.strike.n>=view.strike;
    const struck=fresh && fighter.hp>0 && fighter.strike.n>view.strike;
    if(!fresh || !fighter.hp)view.hitAt=undefined;
    if(struck){
      const dx=fighter.strike.x-fighter.x,dy=fighter.strike.y-fighter.y;
      view.hitAt=clock;
      view.hitDir=Math.abs(dx)>Math.abs(dy)?(dx<0?1:2):(dy<0?3:0);
    }
    view.lastSeen=clock;
    const frame = fighter.moving ? Math.floor(clock / 105) % 4 : 0;
    const moves=HERO_ACTIONS[fighter.hero],fit=companyHeroFit[fighter.hero],actionKey=key+'_action';
    const elapsed=clock-(view.hitAt??-Infinity);
    const side=view.hitDir??fighter.dir;
    const row=moves && (side===1?(moves.attack.left??moves.attack.right):side===2?moves.attack.right:side===3?moves.attack.up:moves.attack.down);
    if(loaded && moves && fit && row && elapsed<230 && this.textures.exists(actionKey)){
      const index=Number(row[elapsed<110?2:3]);
      const scale=(78/176)*fit.heightRatio*(HERO_ACTION_SCALE[moves.texture]?.[index]??1);
      const footOffset=(fit.walkFoot-176*.89)*78/176;
      view.body.setTexture(actionKey,index).setScale(scale).setOrigin(.5,(fit.actionFoot-footOffset/scale)/232).setFlipX(side===1&&!moves.attack.left);
    }else if(loaded){
      view.body.setTexture(key,fighter.dir*4+frame).setDisplaySize(78,78).setOrigin(.5,.89).setFlipX(false);
    }
    view.body.setVisible(loaded).setAlpha(fighter.hp>0?1:.35);
    const hero = getCharacter(fighter.hero);
    view.label.setText((fighter.slot === this.slot ? '主将 ' : '队友 ') + hero.name + (fighter.hp ? '' : ' · 倒地'));
    view.strike=fighter.strike.n;
    if (struck) {
      const mark = this.marks[fighter.slot];
      const x = fighter.strike.x, y = fighter.strike.y - 12, a = Math.atan2(y - (fighter.y - 13), x - fighter.x);
      const hit = hero.startWeapon === 'huochuan_ling' || hero.startWeapon === 'huoyan_feiqiang' ? 'spell' : WEAPON_HIT_TYPE[hero.startWeapon];
      this.tweens.killTweensOf(mark);
      if (hit === 'arrow' || hit === 'pierce') {
        const arrow = hit === 'arrow';
        mark.setFrame(arrow ? 'arrow' : 'spear').setDisplaySize(arrow ? 34 : 49, arrow ? 7 : 15)
          .setPosition(fighter.x, fighter.y - 13).setRotation(a).setAlpha(.95);
        this.tweens.add({targets:mark, x, y, duration:100, onComplete:() => this.tweens.add({targets:mark, alpha:0, duration:60})});
      } else {
        const frame = hit === 'spell' ? 'fire' : hit === 'blunt' ? 'impact' : 'slash';
        mark.setFrame(frame).setPosition(x, y).setRotation(frame === 'slash' ? a : 0).setDisplaySize(38, 42).setAlpha(.9);
        this.tweens.add({targets:mark, alpha:0, duration:160});
      }
    }
  }

  private positionFighterLabels(): void {
    const players = [this.fighters.get(0), this.fighters.get(1)];
    for (const p of players) {
      if (p) p.label.setPosition(p.body.x, p.body.y - 78 * .78 - 8).setDepth(81);
    }
    const [a, b] = players;
    if (!a || !b) return;
    const dx = Math.abs(a.label.x - b.label.x);
    const gap = (a.label.displayHeight + b.label.displayHeight) / 2 + 2;
    if (dx >= (a.label.displayWidth + b.label.displayWidth) / 2 + 2 || Math.abs(a.label.y - b.label.y) >= gap) return;
    const [upper, lower] = a.label.y <= b.label.y ? [a.label, b.label] : [b.label, a.label];
    upper.y = lower.y - gap;
  }

  private updateFoe(enemy: Foe, attack?: BossWarning): void {
    if(enemy.general)this.loadGeneral(enemy.general.id);
    const challenge = enemy.general && mythicBoss(enemy.general.id);
    const bossKey = enemy.general && (challenge?mythicArtKey(challenge.id):'coop_general_'+enemy.general.id);
    const troop=enemy.troop?TROOPS[enemy.troop]:undefined;
    if(enemy.troop)this.loadTroop(enemy.troop);
    const walk=troop && 'coop_troop_'+troop.art.walk, action=troop && 'coop_troop_'+troop.art.attack;
    const source=walk && this.textures.exists(walk)?(enemy.cue&&action&&this.textures.exists(action)?action:walk):'coop_foe';
    const texture=enemy.boss?(bossKey&&this.textures.exists(bossKey)?bossKey:'coop_foe'):(buildRecolor(this.game,source,'enemy',false,true)??source);
    let view = this.foes.get(enemy.id);
    if (!view) {
      view = this.makeView(texture, enemy.x, enemy.y, enemy.boss ? 122 : 56);
      this.foes.set(enemy.id, view);
    }
    if ((!challenge || texture === 'coop_foe') && view.body.texture.key !== texture) {
      view.body.setTexture(texture, 0);
    }
    if(troop && !enemy.boss && source!=='coop_foe'){
      const cell=view.body.frame.height;
      view.body.setOrigin(.5,(cell-7)/cell).setScale(49/136);
    }else{
      const size=enemy.boss?122:56;
      view.body.setOrigin(.5,enemy.boss?.89:.78).setDisplaySize(size,size);
    }
    if (enemy.boss && texture === 'coop_foe') view.body.setTint(0xffba75);
    else view.body.clearTint();
    const dx = enemy.x - view.tx, dy = enemy.y - view.ty;
    const moving = Math.hypot(dx, dy) > .01;
    if (moving) view.walkFacing = walkRow(dx, dy, view.walkFacing ?? 0);
    const dir = view.walkFacing ?? 0;
    const frame = moving ? Math.floor(view.walkPhase ?? 0) % 4 : 0;
    view.tx = enemy.x;
    view.ty = enemy.y;
    const face=enemy.cue&&enemy.face!==undefined?(Math.abs(Math.cos(enemy.face))>Math.abs(Math.sin(enemy.face))?(Math.cos(enemy.face)<0?1:2):(Math.sin(enemy.face)<0?3:0)):dir;
    const cue = challenge && this.mythicId === challenge.id ? this.mythicCue : null;
    view.walkStride = moving && !cue && !attack && !enemy.cue ? (enemy.boss ? 10 : 9) : undefined;
    if (challenge && texture !== 'coop_foe') {
      if (cue) view.walkFacing = mythicFacing(cue.kind === 'line' || cue.kind === 'sweep' ? cue.angle : cue.face);
      poseMythic(view.body, challenge.id, this.mythicClock, view.walkFacing ?? 0, moving, cue, frame);
    } else if (attack && bossKey && texture === bossKey) {
      const dir = mythicFacing(attack.angle);
      view.walkFacing = dir;
      const wind = Math.max(.1, attack.endsAt - (attack.startsAt ?? attack.endsAt - .9));
      const progress = Phaser.Math.Clamp(1 - (attack.endsAt - this.mythicClock) / wind, 0, 1);
      const phase = attack.resolved ? (this.mythicClock - attack.endsAt < .16 ? 2 : 3) : (progress < .55 ? 0 : 1);
      const actionKey = bossKey + '_action';
      if (this.textures.exists(actionKey)) view.body.setTexture(actionKey, dir * 4 + phase).setFlipX(false);
      else if (view.body.texture.has('23')) {
        const cast = attack.kind === 'circle' || attack.kind === 'ring';
        view.body.setFrame(cast ? [24, 25, 26, 27][phase] : [16, 17, 19, 23][phase]).setFlipX(Math.cos(attack.angle) < 0);
      } else view.body.setFrame(dir * 4).setFlipX(false);
    } else view.body.setFlipX(false).setFrame(face * 4 + (enemy.cue ? Math.floor(this.time.now / 150) % 4 : frame));
    if(!enemy.boss)view.label.setText(enemy.cue?.kind==='heal'?'施药':enemy.cue?.kind==='signal'?'鸣号':'').setFontSize(11);
    if (enemy.boss) view.label.setText(`${translate(enemy.general?.name ?? '敌将')}${enemy.enraged ? ' · '+translate('奋威') : ''} ${Math.ceil(enemy.hp)}/${enemy.maxHp}`);
  }

  private loadTroop(id:string):void {
    const t=TROOPS[id];if(!t)return;
    let added=false;
    for(const source of [t.art.walk,t.art.attack]){
      const key='coop_troop_'+source;
      if(this.textures.exists(key)||this.troopTextures.has(key))continue;
      const file=ART_V2_FILES[source];if(!file)continue;
      this.troopTextures.add(key);
      this.load.once('filecomplete-image-'+key,()=>{
        const texture=this.textures.get(key), image=texture.getSourceImage() as HTMLImageElement;
        const cell=image.width/4;
        for(let i=0;i<16;i++)texture.add(i,0,i%4*cell,Math.floor(i/4)*cell,cell,cell);
        texture.firstFrame='0';
        texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
        buildRecolor(this.game,key,'enemy',false,true);
      });
      this.load.image(key,file);
      added=true;
    }
    if(added&&!this.load.isLoading())this.load.start();
  }
  private drawTroops(state:Extract<ServerMessage,{type:'state'}>):void {
    const g=this.troopFx?.clear();if(!g)return;
    const paint=fieldPaintFor(g);
    for(const e of state.enemies){
      if(state.burning?.includes(e.id)){
        const h=16+Math.sin(this.mythicClock*9+e.id)*2;
        paint.stamp('fire',e.x,e.y-h*.32,14,h,0,.9);
      }
      if(state.spellMarks?.includes(e.id))paint.stamp('star',e.x,e.y-38,10,10,0,.95,0xa4d9ed);
      const c=e.cue;
      if(c){
        if(['line','fan','net'].includes(c.kind)){
          for(const off of c.kind==='fan'?[-(c.spread??.3),0,c.spread??.3]:[0]){
            const a=c.angle+off;
            paint.arrowLane(c.x,c.y,a,c.range,c.width,.65);
          }
        }else paint.stamp(c.kind==='heal'?'herb':'standard',e.x,e.y-48,18,22);
      }
      if(e.boosted)paint.stamp('hoof',e.x,e.y+3,13,9,0,.75);
    }
    for(const shot of state.shots??[]){
      paint.stamp(shot.net?'net':'arrow',shot.x,shot.y,shot.net?18:23,shot.net?18:6,shot.angle);
    }
    for(const effect of state.troopEffects??[]){
      if(effect.kind==='spell-chain' && effect.fromX!==undefined && effect.fromY!==undefined){
        const dx=effect.x-effect.fromX,dy=effect.y-effect.fromY;
        paint.stamp('lightning',effect.fromX+dx/2,effect.fromY+dy/2-16,13,Math.hypot(dx,dy),Math.atan2(dy,dx)-Math.PI/2,.85);
      }else paint.stamp(effect.kind==='heal'?'herb':'shield',effect.x,effect.y-18,19,20,0,.94);
    }
  }

  private loadHero(id: CharacterId): string {
    const key = 'coop_hero_' + id;
    if (this.heroTextures.has(key)) return key;
    this.heroTextures.add(key);
    const walk = id === 'zhaoyun' ? 'hero_walk_sheet' : id + '_walk_sheet';
    const set=HERO_ACTIONS[id];
    const files:[string,string,number][]=[[key,ART_V2_FILES[walk],176]];
    if(set)files.push([key+'_action',ART_V2_FILES[set.texture],232]);
    for(const [texture,url,cell] of files){
      this.heroTextures.add(texture);
      if(this.textures.exists(texture))continue;
      this.load.once('filecomplete-spritesheet-'+texture,()=>{
        if(this.heroTextures.has(texture))this.textures.get(texture).setFilter(Phaser.Textures.FilterMode.NEAREST);
        else this.textures.remove(texture);
      });
      this.load.spritesheet(texture,url,{frameWidth:cell,frameHeight:cell});
    }
    if (!this.load.isLoading()) this.load.start();
    return key;
  }

  private releaseGeneral(): void {
    for(const key of this.generalTextures)if(this.textures.exists(key))this.textures.remove(key);
    this.generalTextures.clear();
    this.generalTexture = undefined;
  }

  private loadGeneral(id: string): void {
    const key = 'coop_general_' + id;
    const file = BOSS_SHEETS[id]?.[0];
    if (!file || this.generalTextures.has(key)) return;
    this.generalTexture = key;
    const sheets = [[key, file]];
    if (ATTACK_SHEETS[id]) sheets.push([key+'_action', ATTACK_SHEETS[id]]);
    for (const [texture, sheet] of sheets) {
      this.generalTextures.add(texture);
      if (this.textures.exists(texture)) continue;
      this.load.once('filecomplete-spritesheet-' + texture, () => {
        if (!this.generalTextures.has(texture)) this.textures.remove(texture);
        else this.textures.get(texture).setFilter(Phaser.Textures.FilterMode.NEAREST);
      });
      this.load.spritesheet(texture, 'assets/bosses-v2/' + sheet + '.png', { frameWidth: 288, frameHeight: 288 });
    }
    if (!this.load.isLoading()) this.load.start();
  }

  private drawWarning(cue: BossWarning | null, clear=true): void {
    const g = this.warning;
    if(clear&&g) clearMythicWarning(g);
    if (!g || !cue) return;
    const accentDepth = world.height / 10 + 1; // Actors sort by foot Y / 10. Only small edge marks go above them.
    if(cue.mythic) { drawMythicWarning(g,cue as MythicWarning,this.mythicId,this.mythicClock,accentDepth); return; }
    drawMortalWarning(g,cue,this.mythicClock,accentDepth);
  }

  private partyMember(p: PartyMember, checkpoint: boolean): HTMLElement {
    const row = document.createElement('div');
    row.className = 'coop-party-member';
    const portrait = new Image();
    portrait.src = 'assets/ink-scroll/' + p.hero + '.webp';
    portrait.alt = '';
    const title = document.createElement('strong');
    title.textContent = translate((p.slot === this.slot ? '自己 · ' : '队友 · ') + getCharacter(p.hero).name);
    const hp = document.createElement('span');
    hp.textContent = translate('生命 ' + p.hp + '/' + p.maxHp);
    const bar = document.createElement('progress');
    bar.max = p.maxHp;
    bar.value = p.hp;
    bar.setAttribute('aria-label', translate(title.textContent + '生命'));
    const status = document.createElement('small');
    status.textContent = translate(checkpoint ? '阶段告捷' : p.ready ? '已选定' : '选择中');
    row.append(portrait, title, hp, bar, status);
    if(p.stars?.length) {
      const stars=document.createElement('small');
      stars.className='coop-party-stars';
      stars.textContent=translate(p.stars.map(k=>networkStars.find(s=>s.id===k)?.name).filter(Boolean).join(' · '));
      row.append(stars);
    }
    return row;
  }

  private renderDraft(message: Extract<ServerMessage, { type: 'draft' }>): void {
    clearSurvivorBossFx(this);
    if(this.warning) clearMythicWarning(this.warning);
    this.phase = 'draft';
    this.stick?.reset();
    this.stick?.setEnabled(false);
    const tier = message.tier??'mortal';
    const card = this.card(message.checkpoint ? (tier==='mortal'?'鬼门已开':tier==='ghost'?'天门将启':'封神告捷') : '斩将强化',
      `第 ${challengeWave(tier,message.wave,message.total,message.mythicSize)} 阵 · 已击败${message.general}`);
    if (this.mythicSignature) clearMythicSignature(this.mythicSignature);
    this.panel.classList.add('coop-draft');
    const party = document.createElement('div');
    party.className = 'coop-party';
    party.setAttribute('aria-label', translate('队伍状态'));
    const members = [...message.party].sort((a, b) => Number(b.slot === this.slot) - Number(a.slot === this.slot));
    const company=members.find(m=>m.slot===this.slot)?.company;
    if(company&&!message.checkpoint){
      const label=document.createElement('small');label.textContent=translate('钱币 '+company.coins+' · 部曲 '+company.men+'/'+company.cap+' · 阵亡 '+company.deaths);
      party.append(label);const button=this.button('招募三人 · '+company.cost+'钱',()=>this.send({type:'recruit',receipt:company.receipt,wave:message.wave}));
      button.disabled=company.coins<company.cost||company.men+3>company.cap||!!members.find(m=>m.slot===this.slot)?.ready;party.append(button);
    }
    for (const member of members) party.append(this.partyMember(member, message.checkpoint));
    card.insertBefore(party, this.status);
    if (message.checkpoint) {
      const ghost = tier === 'mortal';
      const size = message.mythicSize ?? 10;
      const remaining = Math.max(0, message.total + 2 * size - message.wave);
      const header = card.querySelector('header')!;
      card.classList.add('campaign-gate', ghost ? 'ghost' : 'divine');
      campaignHeader(header, {
        title:header.querySelector('h1')!.textContent!,
        subtitle:tier === 'divine' ? '三关尽破，可收兵或再战无尽' : '下一阶段 · ' + (ghost ? '鬼将 ' : '神将 ') + size + ' 阵\n全程剩余 ' + remaining + ' 阵',
        caption:'双人连战 · ' + ((message.mythicSize ?? 10) === 5 ? '标准二十阵' : '极限三十阵'),
        chapterArt:ghost ? 'assets/epic-home/dongzhuo-desktop.webp' : 'assets/ending/ending_unify.webp',
        portrait:'assets/epic-home/' + (tier === 'divine' ? members[0]?.hero ?? 'liubei' : ghost ? 'lvbu' : 'liubei') + '.webp',
      }, 'h1');
      const body = document.createElement('section');
      body.className = 'report-body';
      campaignTrack(body, campaignStages(message.wave, size));
      body.append(party, this.status);
      card.append(body);
      const actions = document.createElement('footer');
      card.append(actions);
      const votes = message.votes ?? [];
      const mine = votes[this.slot], other = votes[1-this.slot];
      this.status.textContent = translate(mine && other && mine!==other ? '两人选择不同，可改选或收兵结算' :
        mine ? '已确认，等待战友' : other ? '战友已选择，请确认去向' : '两人选择相同后继续，一人收兵即可结算');
      {
        for (const choice of message.continuation??['endless']) {
          const label = choice==='ghost'?'挑战鬼将 · '+(message.mythicSize??10)+'阵':choice==='divine'?'挑战神将 · '+(message.mythicSize??10)+'阵':'进入无尽';
          const proceed=this.button(label,() => this.send(choice==='endless'?{type:'endless',wave:message.wave}:{type:'challenge',tier:choice,wave:message.wave}));
          if(choice!=='endless') proceed.classList.add('coop-primary');
          proceed.disabled = choice === mine;
          actions.append(proceed);
        }
        actions.append(this.button('结束并结算',() => this.send({type:'finish',wave:message.wave})));
      }
    } else {
      this.status.textContent = translate(message.choices.length ? '选择本阵奖励，两人选定后进入下一阵' : `已就绪 ${message.ready}/2 · 等待队友`);
      for (const id of message.choices) {
        const reward = REWARDS.get(id);
        if (!reward) continue;
        const choice = this.button('', () => {
          if (!this.send({ type: 'reward', id })) {
            this.status.textContent=translate('等待连接恢复后再选择奖励');
            return;
          }
          for (const option of card.querySelectorAll<HTMLButtonElement>('.coop-reward')) option.disabled = true;
        });
        const name = document.createElement('strong');
        name.textContent = translate(id===EMBER.id?'火种 · Lv.'+((members.find(m=>m.slot===this.slot)?.ember??0)+1):reward.name);
        const detail = document.createElement('span');
        detail.textContent = translate(reward.detail);
        choice.classList.add('coop-reward');
        choice.append(name, detail);
        card.append(choice);
      }
    }
    const leave = this.button('离开战斗', () => this.back());
    if (message.checkpoint) card.querySelector('.report-body')!.append(leave);
    else card.append(leave);
  }

  update(time: number, delta: number): void {
    if(this.phase==='battle'&&!this.connectionBlocked)this.companyView.draw(performance.now(),delta);
    if (this.phase !== 'battle') return;
    if (this.connectionBlocked) return;
    const frame=this.timeline.sample(performance.now());
    if (!frame) return;
    const state=frame.a.state;
    if (this.displayed!==state) { this.displayed=state; this.renderState(state,false); }
    this.mythicClock=frame.ms/1000;
    updateSurvivorBossFx(this,frame.ms);
    if (time >= this.movementAt) {
      this.movementAt = time + 65;
      const keys = this.keyset;
      const dx = Number(!!(keys?.D?.isDown || keys?.RIGHT?.isDown)) - Number(!!(keys?.A?.isDown || keys?.LEFT?.isDown));
      const dy = Number(!!(keys?.S?.isDown || keys?.DOWN?.isDown)) - Number(!!(keys?.W?.isDown || keys?.UP?.isDown));
      this.send({ type: 'input', dx: this.stick?.active ? this.stick.vector.x : dx, dy: this.stick?.active ? this.stick.vector.y : dy });
    }
    const t = 1 - Math.exp(-Math.min(delta, 90) / 65);
    const smooth = (view: ActorView, next?: {x:number;y:number}, local=false) => {
      const { body, label, tx, ty, walkStride } = view;
      const mix=next && Math.hypot(next.x-tx,next.y-ty)<320 ? frame.mix : 0;
      const x=next ? (local?next.x:tx+(next.x-tx)*mix) : tx;
      const y=next ? (local?next.y:ty+(next.y-ty)*mix) : ty;
      const dx=(x-body.x)*(local?t:1), dy=(y-body.y)*(local?t:1);
      body.x += dx;
      body.y += dy;
      if (walkStride) {
        view.walkPhase = ((view.walkPhase ?? 0) + Math.hypot(dx, dy) / walkStride) % 4;
        const frame = (view.walkFacing ?? 0) * 4 + Math.floor(view.walkPhase);
        if (Number(body.frame.name) !== frame && body.texture.has(String(frame))) body.setFrame(frame);
      }
      body.setDepth(body.y / 10);
      if (view.lastSeen===undefined) label.setPosition(body.x, body.y - body.displayHeight * .78 - 8).setDepth(81);
    };
    this.fighters.forEach((v,id)=>smooth(v,(id===this.slot?frame.latest:frame.b).party.get(id),id===this.slot));
    this.positionFighterLabels();
    this.foes.forEach((v,id)=>smooth(v,frame.b.foes.get(id)));
    this.presentCues(state);
    const self = this.fighters.get(this.slot)?.body;
    if (self) {
      this.cameras.main.setScroll(
        Math.max(0, Math.min(world.width - GAME_WIDTH, self.x - GAME_WIDTH / 2)),
        GAME_HEIGHT > world.height ? -(GAME_HEIGHT - world.height) / 2 : Math.max(0, Math.min(world.height - GAME_HEIGHT, self.y - GAME_HEIGHT / 2)),
      );
    }
  }

  private presentCues(state: BattleSnapshot): void {
    this.drawWarning(null);
    for(const cue of state.gauntlet.warnings??(state.gauntlet.warning?[state.gauntlet.warning]:[])) this.drawWarning(cue,false);
    if(this.mythicSignature){
      const enemy=state.enemies.find(e=>e.general?.id===this.mythicId);
      const body=enemy && this.foes.get(enemy.id)?.body;
      paintMythicSignature(this.mythicSignature,this.mythicId,body?this.mythicCue:null,this.mythicClock,body);
      if(body && this.mythicCue) poseMythic(body,this.mythicId,this.mythicClock,0,false,this.mythicCue);
    }
  }

  private renderResult(title: string, message: string, battle?: Extract<ServerMessage, {type:'result'}>): void {
    clearSurvivorBossFx(this);
    if(this.warning) clearMythicWarning(this.warning);
    if (this.mythicSignature) clearMythicSignature(this.mythicSignature);
    this.phase = 'result';
    this.stick?.setEnabled(false);
    if (battle) {
      this.panel.replaceChildren();
      this.panel.className = 'coop-layer coop-during-battle';
      const stats: CampaignReport['stats'] = [['合力斩将', battle.generals], ['击破敌军', battle.kills]];
      if (battle.seconds != null) stats.push(['战斗用时', Math.floor(battle.seconds / 60) + '分' + battle.seconds % 60 + '秒']);
      const size = battle.mythicSize ?? 10;
      const routeKills = battle.tier === 'endless' ? 10 + Math.max(0, (battle.milestones ?? 1) - 1) * size : battle.generals;
      const commander = battle.party?.find(unit => unit.slot === this.slot);
      const hero = CHARACTERS.find(h => h.id === commander?.hero);
      campaignPanel(this, {
        title, caption:'双人' + (size === 10 ? '极限三十阵' : '标准二十阵') + ' · 战报',
        subtitle: (hero ? hero.name + ' · ' : '') + '合力斩将 ' + battle.generals + ' 位',
        portrait:hero && 'assets/epic-home/' + hero.id + '.webp',
        stages:campaignStages(routeKills,size), history:() => historyFigures(isChapterTestRun()),
        theme:battle.victory ? 'divine' : 'defeat',
        chapterArt:battle.victory ? 'assets/ending/ending_unify.webp' : 'assets/ending/ending_three.webp',
        stats,
        party:(battle.party ?? []).map(unit => {
          const hero = CHARACTERS.find(h => h.id === unit.hero);
          const figures: CampaignReport['stats'] = [];
          if (unit.damage != null) figures.push(['有效伤害',unit.damage]);
          if (unit.defeats != null) figures.push(['击破',unit.defeats]);
          if (unit.revives != null) figures.push(['救援',unit.revives]);
          figures.push(['余部',unit.men], ['战损',unit.lost], ['钱币',unit.coins]);
          if (unit.atBossFall != null && unit.afterBossRecruits != null)
            figures.push(['斩将时部曲',unit.atBossFall], ['战后新募',unit.afterBossRecruits]);
          return {name:(unit.slot + 1) + 'P · ' + (hero?.name ?? unit.hero),
            portrait:hero && 'assets/ink-scroll/' + hero.id + '.webp', stats:figures,
            stars:unit.stars.map(k => networkStars.find(s => s.id === k)?.name ?? k).join('、')};
        }),
        bosses:battle.bosses?.map(name => ({name})),
        actions:[{label:'凯旋归营',run:() => this.back()}, {label:'再次挑战 · 组队',run:() => this.renderSetup()}],
      });
      return;
    }
    const card = this.card(title, message);
    card.append(this.button('凯旋归营', () => this.back()),this.button('再次挑战 · 组队',()=>this.renderSetup()));
  }
}
