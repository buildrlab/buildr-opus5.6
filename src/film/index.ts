/** Moving pictures: a few seconds of the game kept as a video, with its sound, to send to somebody. */
import type { EventBus } from '../core/events';
import { keep } from '../game/postcard';

/** What browsers can write, the most widely playable first. */
const KINDS = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];
/** The longer side of it, in pixels. */
const SIZE = 1280;

export class Reel {
  private sheet = document.createElement('canvas');
  private pen = this.sheet.getContext('2d')!;
  private recorder: MediaRecorder | null = null;
  private bits: Blob[] = [];
  private kind: string | undefined;
  private began = 0;

  constructor(private view: HTMLCanvasElement, private seed: string, private sound: () => MediaStream | null) {
    if (typeof MediaRecorder !== 'undefined' && 'captureStream' in this.sheet) this.kind = KINDS.find((k) => MediaRecorder.isTypeSupported(k));
  }

  get possible(): boolean {
    return !!this.kind;
  }
  get rolling(): boolean {
    return !!this.recorder;
  }
  get seconds(): number {
    return this.recorder ? (performance.now() - this.began) / 1000 : 0;
  }

  roll(): boolean {
    if (!this.kind || this.recorder) return false;
    const { view, sheet } = this;
    const k = SIZE / Math.max(view.width, view.height);
    // Encoders want even sizes.
    sheet.width = Math.round((view.width * k) / 2) * 2;
    sheet.height = Math.round((view.height * k) / 2) * 2;
    try {
      const stream = sheet.captureStream(30);
      for (const track of this.sound()?.getAudioTracks() ?? []) stream.addTrack(track);
      this.recorder = new MediaRecorder(stream, { mimeType: this.kind, videoBitsPerSecond: 9e6, audioBitsPerSecond: 160e3 });
      this.bits = [];
      this.recorder.ondataavailable = (e) => e.data.size && this.bits.push(e.data);
      this.recorder.start();
      this.began = performance.now();
      return true;
    } catch {
      this.recorder = null;
      return false;
    }
  }

  /** Straight after the view is drawn, while its pixels are still there to be read. */
  frame(): void {
    if (!this.recorder) return;
    const { pen, sheet } = this;
    const [w, h] = [sheet.width, sheet.height];
    pen.drawImage(this.view, 0, 0, w, h);
    pen.font = "italic 30px 'Fell', Georgia, serif";
    pen.textAlign = 'right';
    pen.shadowColor = 'rgb(0 0 0 / 0.7)';
    pen.shadowBlur = 8;
    pen.fillStyle = 'rgb(255 248 228 / 0.92)';
    pen.fillText('Skerrylight', w - 26, h - 26);
    pen.shadowBlur = 0;
  }

  /** Stops, and gives back what there is, or null for nothing worth having. */
  cut(): Promise<Blob | null> {
    const { recorder } = this;
    if (!recorder) return Promise.resolve(null);
    return new Promise((done) => {
      const finish = () => {
        // The sound belongs to the game, and goes on.
        for (const t of recorder.stream.getVideoTracks()) t.stop();
        const blob = new Blob(this.bits, { type: recorder.mimeType.split(';')[0] });
        this.bits = [];
        if (this.recorder === recorder) this.recorder = null;
        done(blob.size > 2000 ? blob : null);
      };
      recorder.onstop = finish;
      recorder.onerror = finish;
      try {
        recorder.stop();
      } catch {
        finish();
      }
    });
  }

  keep(blob: Blob, what = 'film'): Promise<string> {
    return keep(blob, `skerrylight-${what}-${this.seed}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`);
  }
}

/** After something was filmed without being asked, such as the replay of a goal: a small button, for a while, that keeps it. */
export class Keepsake {
  private button = document.createElement('button');
  private left = 0;
  private take: { blob: Blob; what: string } | null = null;

  constructor(screen: HTMLElement, events: EventBus, private reel: Reel) {
    this.button.className = 'dare';
    this.button.hidden = true;
    screen.append(this.button);
    this.button.addEventListener('click', async () => {
      if (!this.take) return;
      events.emit('ui:click', {});
      this.left = 8;
      this.button.textContent = await reel.keep(this.take.blob, this.take.what);
    });
    events.on('film:roll', () => {
      this.left = 0;
      reel.roll();
    });
    events.on('film:cut', async ({ what, label }) => {
      const { seconds } = reel;
      const blob = await reel.cut();
      // Skipped before anything happened in it.
      if (!blob || seconds < 1.5) return;
      this.take = { blob, what };
      this.button.textContent = label;
      this.left = 14;
    });
  }

  update(dt: number): void {
    if (this.left > 0 && (this.left -= dt) <= 0) this.take = null;
    this.button.hidden = this.left <= 0;
  }
}
