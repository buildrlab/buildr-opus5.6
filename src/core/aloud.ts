/** What newer iPhones let a page say about its sound. TypeScript doesn't know it yet. */
type Session = { type: 'auto' | 'ambient' | 'playback' };

let under: HTMLAudioElement | null = null;

/** Half a second of nothing, as a sound file. */
function silence(): string {
  const n = 4000, b = new DataView(new ArrayBuffer(44 + n));
  const word = (at: number, w: string) => [...w].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
  word(0, 'RIFF'); b.setUint32(4, 36 + n, true); word(8, 'WAVEfmt ');
  b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, 8000, true); b.setUint32(28, 8000, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true);
  word(36, 'data'); b.setUint32(40, n, true);
  for (let i = 0; i < n; i++) b.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' }));
}

/**
 * An iPhone on silent mutes a page's sound as it would a ringtone, unless the page says it is there to be listened to, as a film is.
 * Older ones can't be told. They count a page as that while an ordinary sound file is playing, even one with nothing in it.
 * Call it from a press, before the sound begins.
 */
export function aloud(): void {
  const { audioSession } = navigator as Navigator & { audioSession?: Session };
  if (audioSession) {
    audioSession.type = 'playback';
    return;
  }
  if (under || !/iPhone|iPad|iPod/.test(navigator.userAgent)) return;
  under = new Audio(silence());
  under.loop = true;
  under.play().catch(() => (under = null));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) under?.pause(); else void under?.play().catch(() => {});
  });
}

let early: AudioContext | null = null;
const tapped = () => {
  if (early) return void early.resume();
  aloud();
  early = new AudioContext({ latencyHint: 'interactive' });
  void early.resume();
};
const TAPS = ['pointerup', 'touchend', 'click', 'keydown'];

/** Somebody may tap while the island is still being made. Safari lets the sound begin only inside a tap, so that one is not wasted. */
export function listenEarly(): void {
  for (const kind of TAPS) addEventListener(kind, tapped, { capture: true, passive: true });
}
/** Hands over what an early tap began, if there was one. */
export function takeEarly(): AudioContext | null {
  for (const kind of TAPS) removeEventListener(kind, tapped, { capture: true });
  const ac = early;
  early = null;
  return ac;
}
