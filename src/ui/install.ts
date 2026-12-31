/** The game on the home screen: opened like an app, on the whole of the screen, and with no signal. Only at its own address, never inside another page. */
interface Asking extends Event { prompt(): Promise<unknown> }

const alone = typeof window !== 'undefined' && window.self === window.top && (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost') && 'serviceWorker' in navigator;
/** Where there is a sw.js beside the page. Anywhere else, one file is all there is of the game. */
const housed = alone && /(^|\.)github\.io$|^127\.0\.0\.1$|^localhost$/.test(location.hostname);
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const onHomeScreen = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || !!(navigator as { standalone?: boolean }).standalone;

let offer: Asking | null = null;

export function settleIn(): void {
  if (!housed) return;
  const add = (rel: string, href: string) => {
    const l = document.createElement('link');
    l.rel = rel;
    l.href = href;
    document.head.append(l);
  };
  add('apple-touch-icon', 'icon-180.png');
  add('icon', 'icon-192.png');
  // An iPhone given one of these forgets the address, and with it the week that is carried in it.
  if (!apple) add('manifest', 'app.webmanifest');
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    offer = e as Asking;
  });
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then((r) => r.active?.postMessage('keep')).catch(() => { /* it plays on with a signal */ });
}

/** How this phone or computer does it, if it does. */
export const installer = (): 'ask' | 'apple' | null => (!housed || onHomeScreen ? null : offer ? 'ask' : apple ? 'apple' : null);

export async function install(): Promise<void> {
  const o = offer;
  offer = null;
  await o?.prompt();
}
