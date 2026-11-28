type TelegramApp = {
  initData: string;
  platform?: string;
  isFullscreen?: boolean;
  isVersionAtLeast?: (version: string) => boolean;
  requestFullscreen?: () => void;
  ready: () => void;
  expand: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  onEvent?: (event: string, callback: () => void) => void;
  offEvent?: (event: string, callback: () => void) => void;
  openTelegramLink?: (url: string) => void;
  HapticFeedback?: { selectionChanged: () => void };
};

export const telegram = (window as Window & { Telegram?: { WebApp?: TelegramApp } }).Telegram?.WebApp;
export const isTelegram = Boolean(telegram?.initData);

export function startTelegram() {
  if (!isTelegram || !telegram) return;
  const app = telegram;
  try {
    app.setHeaderColor?.('#100e10');
    app.setBackgroundColor?.('#100e10');
  } catch {
    // Older Telegram clients still support the game without custom chrome.
  }
  app.expand();
  function enterFullscreen() {
    if (app.isFullscreen || app.isVersionAtLeast?.('8.0') === false) return;
    try {
      app.requestFullscreen?.();
    } catch {
      // The expanded view remains available if fullscreen is unsupported.
    }
  }
  enterFullscreen();
  app.ready();
  app.onEvent?.('activated', enterFullscreen);
  return () => app.offEvent?.('activated', enterFullscreen);
}

export function getInvite(value: string | null) {
  const match = value?.match(/^(?:room_)?([a-f0-9]{8})$/i);
  return match?.[1].toUpperCase() ?? null;
}

export function inviteUrl(code: string, botUsername?: string) {
  if (botUsername) return 'https://t.me/' + botUsername + '?startapp=room_' + code + '&mode=fullscreen';
  return window.location.origin + '/?room=' + code;
}

export function shareInvite(url: string) {
  const shareUrl = 'https://t.me/share/url?url=' + encodeURIComponent(url)
    + '&text=' + encodeURIComponent('Yarim Tun — Mafia o‘yiniga qo‘shiling!');
  if (isTelegram && telegram?.openTelegramLink) telegram.openTelegramLink(shareUrl);
  else window.open(shareUrl, '_blank', 'noopener,noreferrer');
}
