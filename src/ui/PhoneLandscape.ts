import type Phaser from 'phaser';

/** Keep the same Phaser instance and save slot through rotation. */
export function installPhoneLandscape(game: Phaser.Game): void {
  document.documentElement.classList.add('phone-wide');
  const sheet = document.getElementById('turn-phone')!;
  const full = sheet.querySelector<HTMLButtonElement>('#turn-full')!;
  const dismiss = sheet.querySelector<HTMLButtonElement>('.dismiss')!;
  const portrait = matchMedia('(orientation: portrait)');
  let dismissed = false;
  let pausedHere = false;

  function sync(): void {
    if (!portrait.matches) dismissed = false;
    sheet.hidden = !portrait.matches || dismissed;
    // A live co-op match runs on the server. Never suspend its client or obscure
    // the room when the software keyboard changes the viewport.
    if (!sheet.hidden && game.scene?.isActive('CoopScene')) sheet.hidden = true;
    if (!sheet.hidden && !game.isPaused && game.isRunning) {
      pausedHere = true;
      game.pause();
    } else if (sheet.hidden && pausedHere) {
      pausedHere = false;
      game.resume();
    }
    if (game.isRunning) game.scale.refresh();
  }

  dismiss.onclick = () => { dismissed = true; sync(); };
  const orientation = screen.orientation as ScreenOrientation & { lock?: (mode: 'landscape') => Promise<void> };
  full.hidden = !(document.fullscreenEnabled && orientation?.lock);
  full.onclick = async () => {
    try {
      await document.documentElement.requestFullscreen();
      await orientation.lock?.('landscape');
    } catch {
      // Manual rotation and the small-screen fallback remain usable.
      full.hidden = true;
    }
  };
  portrait.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  if (!game.isRunning) game.events.once('poststep', sync);
  game.events.once('destroy', () => {
    document.documentElement.classList.remove('phone-wide');
    portrait.removeEventListener('change', sync);
    document.removeEventListener('visibilitychange', sync);
    sheet.hidden = true;
    dismiss.onclick = full.onclick = null;
  });
  sync();
}
