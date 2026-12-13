import Phaser from 'phaser';
import { isEnglish, translate } from '../i18n/language';
import { FONT, GAME_HEIGHT as H, GAME_WIDTH as W, LOW_MEM, TITLE_FONT } from '../config';
import { IS_DESKTOP_APP } from '../platform/desktop';
import { markOpeningSeen } from '../systems/BattleSettings';

const SEAL = { x0: .886, y0: .672, x1: .996, y1: .904 };

/** 45 秒水墨开场。片名、转场和声音均在片内，以媒体时钟为准。 */
export class OpeningScene extends Phaser.Scene {
  private next = 'MenuScene';
  private done = false;
  private gate?: Phaser.GameObjects.Container;
  private layer?: HTMLDivElement;
  private film?: HTMLVideoElement;
  private padArmed = false;
  private startedAt = 0;
  private lastTime = 0;
  private stalledMs = 0;

  constructor() { super('OpeningScene'); }

  create(data?: { next?: string }): void {
    this.next = data?.next ?? 'MenuScene';
    this.done = this.padArmed = false;
    this.startedAt = performance.now();
    this.cameras.main.setBackgroundColor('#0d0a08').fadeIn(320);
    this.input.keyboard?.on('keydown', this.onKey, this);
    this.input.on('pointerdown', this.onInput, this);
    this.game.events.on(Phaser.Core.Events.PAUSE, this.pauseFilm, this);
    this.game.events.on(Phaser.Core.Events.RESUME, this.resumeFilm, this);
    document.addEventListener('visibilitychange', this.visibility);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      document.removeEventListener('visibilitychange', this.visibility);
      this.game.events.off(Phaser.Core.Events.PAUSE, this.pauseFilm, this);
      this.game.events.off(Phaser.Core.Events.RESUME, this.resumeFilm, this);
      this.input.keyboard?.off('keydown', this.onKey, this);
      this.input.off('pointerdown', this.onInput, this);
      this.release();
      this.gate = undefined;
    });
    const gate = new URLSearchParams(location.search).get('gate');
    if (!IS_DESKTOP_APP && gate !== '0' && (this.sound.locked || LOW_MEM || gate === '1')) this.showGate();
    else this.begin();
  }

  private sealTexture(): string {
    const KEY = 'opening_seal_tex';
    if (!this.textures.exists(KEY)) {
      const src = this.textures.get('title_wordmark').getSourceImage() as HTMLImageElement;
      // Give the seal its own pixels. Releasing an image shared with the home
      // screen would clear the original wordmark after the intro on Canvas.
      const seal = document.createElement('canvas');
      seal.width = Math.round(src.width * (SEAL.x1 - SEAL.x0));
      seal.height = Math.round(src.height * (SEAL.y1 - SEAL.y0));
      seal.getContext('2d')!.drawImage(src, -src.width * SEAL.x0, -src.height * SEAL.y0);
      this.textures.addCanvas(KEY, seal);
      this.textures.get(KEY).add('seal', 0, 0, 0, seal.width, seal.height);
      this.textures.get(KEY).setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
    return KEY;
  }
  private showGate(): void {
    const g = this.add.container(0, 0).setDepth(300).setName('opening-gate');
    if (this.textures.exists('ink_paper')) { const p = this.add.image(W / 2, H / 2, 'ink_paper'); p.setScale(Math.max(W / p.width, H / p.height)); g.add(p); }
    else g.add(this.add.rectangle(W / 2, H / 2, W, H, 0xe9dfc8));
    const t = this.add.text(W / 2, H * .46, '点击 · 入乱世', { fontFamily: TITLE_FONT, fontSize: '46px', color: '#1c1610', resolution: 2 }).setOrigin(.5).setLetterSpacing(10).setShadow(0, 0, '#f6eedb', 12, true, true).setName('opening-gate-title');
    g.add(t);
    if(isEnglish()){t.setLetterSpacing(1);t.setFontSize(Math.min(40,W/12));}
    if (this.textures.exists('title_wordmark')) g.add(this.add.image(t.x + t.width / 2 + 34, t.y + 8, this.sealTexture(), 'seal').setScale(.42));
    const hint = this.add.text(W / 2, H * .46 + 54, '点击画面或按任意键', { fontFamily: FONT, fontSize: '14px', color: '#5a4a36', resolution: 2 }).setOrigin(.5);
    g.add(hint); this.tweens.add({ targets: hint, alpha: .35, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    g.setAlpha(0); this.tweens.add({ targets: g, alpha: 1, duration: 500 });
    this.gate = g;
  }

  private onKey(event: KeyboardEvent): void {
    if (!event.repeat) this.onInput();
  }

  private onInput(): void {
    if (this.done) return;
    if (this.gate) {
      this.gate.destroy();
      this.gate = undefined;
      this.begin();
    } else if (this.film) this.finish();
  }

  private begin(): void {
    this.lastTime = this.stalledMs = 0;
    this.startedAt = performance.now();
    this.padArmed = false;
    // Native compositing avoids per-frame texture uploads on Canvas/WebView.
    const layer = this.layer = document.createElement('div');
    layer.id = 'opening-cg';
    layer.style.cssText = 'position:absolute;inset:0;display:grid;place-items:center;background:#0d0a08;overflow:hidden';
    const status = document.createElement('span');
    status.textContent = isEnglish() ? 'Loading…' : '画卷徐展…';
    status.style.cssText = 'color:#dacbad;font:16px serif;letter-spacing:3px';
    const film = this.film = document.createElement('video');
    film.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0;pointer-events:none';
    film.playsInline = true;
    film.disablePictureInPicture = true;
    film.setAttribute('webkit-playsinline', '');
    let volume = .4;
    try {
      const value = Number(localStorage.getItem('im_bgm_vol') ?? 40);
      if (Number.isFinite(value)) volume = value / 100;
      if (localStorage.getItem('im_music') === '0') volume = 0;
    } catch { /* 存储不可用时使用默认音量 */ }
    film.muted = volume <= 0;
    film.volume = Phaser.Math.Clamp(volume * .55, 0, 1);
    const skip = document.createElement('button');
    skip.id = 'opening-skip';
    skip.type = 'button';
    skip.textContent = translate('跳过 ›');
    skip.style.cssText = 'position:absolute;right:3%;bottom:4%;min-width:86px;min-height:40px;background:#19110cba;color:#f5e8c8;border:1px solid #b6a27799;border-radius:3px;font:16px serif;letter-spacing:2px;cursor:pointer';
    layer.append(status, film, skip);
    this.game.canvas.parentElement!.append(layer);
    layer.onclick = () => this.finish();
    film.onplaying = () => { status.remove(); film.style.opacity = '1'; };
    film.onended = () => this.finish();
    film.onerror = () => this.finish(false);
    // Choose from the game layout, not the device orientation during rotation.
    film.src = 'assets/epic-home/opening/ink-v5-' + (W > H ? 'wide' : 'tall') + '.mp4';
    this.resumeFilm();
  }

  private visibility = (): void => {
    if (document.hidden) this.pauseFilm(); else this.resumeFilm();
  };

  private pauseFilm(): void { this.film?.pause(); }

  private resumeFilm(): void {
    const film = this.film;
    if (!film || this.done || document.hidden || this.game.isPaused || !film.paused || film.ended) return;
    film.play().catch((err: DOMException) => {
      if (film !== this.film || this.done || err.name === 'AbortError') return;
      if (err.name === 'NotAllowedError') {
        this.release();
        this.showGate();
      } else this.finish(false);
    });
  }

  private release(): void {
    const film = this.film;
    this.film = undefined;
    if (film) {
      film.onplaying = film.onended = film.onerror = null;
      film.pause();
      film.removeAttribute('src');
      film.load();
    }
    this.layer?.remove();
    this.layer = undefined;
  }

  get clock(): number { return this.film?.currentTime ?? 0; }

  seekTo(seconds: number): void {
    if (this.film && Number.isFinite(this.film.duration))
      this.film.currentTime = Phaser.Math.Clamp(seconds, 0, this.film.duration);
  }

  update(_time: number, delta: number): void {
    if (this.done || document.hidden) return;
    if (performance.now() - this.startedAt > 600) {
      let pressed = false;
      try { for (const p of navigator.getGamepads?.() ?? []) if (p?.buttons.some(b => b.pressed)) pressed = true; } catch { /* 不支持手柄 */ }
      if (pressed && this.padArmed) this.onInput();
      this.padArmed = !pressed;
    }
    if (!this.film || this.done) return;
    // Count only visible playback stalls. Slow downloads must not cut off the finale.
    if (this.clock !== this.lastTime) {
      this.lastTime = this.clock;
      this.stalledMs = 0;
    } else if ((this.stalledMs += Math.min(delta, 250)) > 10000) this.finish(false);
  }

  finish(seen = true): void {
    if (this.done) return;
    this.done = true;
    if (seen) markOpeningSeen();
    const film = this.film;
    const volume = film?.volume ?? 0;
    this.tweens.addCounter({
      from: 1, to: 0, duration: 380,
      onUpdate: tween => {
        const level = Phaser.Math.Clamp(tween.getValue() ?? 0, 0, 1);
        if (this.layer) this.layer.style.opacity = String(level);
        if (film) film.volume = volume * level;
      },
      onComplete: () => this.scene.start(this.next),
    });
  }
}
