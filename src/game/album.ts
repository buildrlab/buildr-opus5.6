import * as THREE from 'three';
import type { Life, SightKind, World } from '../core/types';
import { keep } from './postcard';

interface Page {
  irish: string;
  english: string;
  /** Said on the empty page. */
  where: string;
}

export const PAGES: Record<SightKind, Page> = {
  dog: { irish: 'Madra', english: 'Bosun', where: 'Never far off. Whistle.' },
  pony: { irish: 'Capaillín', english: 'pony', where: 'Beside the first path' },
  donkey: { irish: 'Asal', english: 'donkey', where: 'Keeping its own company, not far from the first path' },
  sheep: { irish: 'Caora', english: 'sheep', where: 'Wherever the grass is short' },
  hare: { irish: 'Giorria', english: 'hare', where: 'Out in the open grass, for a moment' },
  fox: { irish: 'Sionnach', english: 'fox', where: 'Along the walls and the gorse' },
  deer: { irish: 'Fia rua', english: 'red deer', where: 'Up on the moor' },
  goat: { irish: 'Gabhar', english: 'wild goat', where: 'On ground too steep for you' },
  seal: { irish: 'Rón', english: 'seal', where: 'Hauled out on the rocks at the shore' },
  otter: { irish: 'Dobharchú', english: 'otter', where: 'On the shore near the landing, once the first lamp is lit' },
  crab: { irish: 'Portán', english: 'crab', where: 'On the seabed, while the tide is out' },
  gull: { irish: 'Faoileán', english: 'gull', where: 'Look up' },
  swallow: { irish: 'Fáinleog', english: 'swallow', where: 'Low over the moor road and round the pub, while it’s fine' },
  swan: { irish: 'Eala', english: 'swan', where: 'On the lough under the crag, up on the mountain' },
  gannet: { irish: 'Gainéad', english: 'gannet', where: 'Off the cliffs, after the third light' },
  puffin: { irish: 'Puifín', english: 'puffin', where: 'At the cliff edge, after the third light' },
  eagle: { irish: 'Iolar', english: 'eagle', where: 'Circling, high over your head' },
  owl: { irish: 'Ulchabhán', english: 'owl', where: 'At dusk, on the way to the summit' },
  dolphin: { irish: 'Deilf', english: 'dolphin', where: 'Beside the currach, once you are out a bit' },
  shark: { irish: 'Liamhán gréine', english: 'basking shark', where: 'In deep water. Give it a minute, and don’t mind the size' },
  whale: { irish: 'Míol mór', english: 'whale', where: 'Far out, once all five are lit' },
};
export const KINDS = Object.keys(PAGES) as SightKind[];

export interface Shot {
  picture: string;
  seed: string;
}

export interface Focus {
  kind: SightKind;
  /** Set when it is in the frame but too small to make a picture. */
  far: boolean;
}

const KEY = 'skerrylight:album';
const WIDTH = 480;
const HEIGHT = 320;
/** The animal must fill at least this much of the picture's height. */
const LARGE_ENOUGH = 0.075;

/** Photographs of the island's animals. One book, kept across every island. */
export class Album {
  /** Where the last subject was. */
  readonly subject = new THREE.Vector3();
  /** The same, across the picture (0..1 from the top left), and how much of its height it takes up. */
  private frame = { x: 0.5, y: 0.5, share: 1 };
  readonly shots: Partial<Record<SightKind, Shot>>;
  private at = new THREE.Vector3();
  private middle = new THREE.Vector3();
  private lens!: THREE.PerspectiveCamera;
  private best: SightKind | null = null;
  private bestScore = 0;
  private bestFar = false;
  private result: Focus = { kind: 'dog', far: false };

  constructor(private life: Life, private world: World, private tide: () => number) {
    let shots: Partial<Record<SightKind, Shot>> = {};
    try {
      shots = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
    } catch { /* an empty book */ }
    this.shots = shots;
  }

  get count(): number {
    return KINDS.filter((k) => this.shots[k]).length;
  }

  /** The animal the picture would be of. */
  focus(lens: THREE.PerspectiveCamera): Focus | null {
    this.lens = lens;
    this.best = null;
    this.bestScore = 0;
    this.life.sights?.(this.weigh);
    if (!this.best) return null;
    this.result.kind = this.best;
    this.result.far = this.bestFar;
    return this.result;
  }

  private weigh = (kind: SightKind, middle: THREE.Vector3, size: number): void => {
    const { lens, at } = this;
    const away = at.copy(middle).distanceTo(lens.position);
    at.project(lens);
    if (at.z > 1 || Math.abs(at.x) > 0.7 || Math.abs(at.y) > 0.75) return;
    const share = size / (2 * Math.tan((lens.fov * Math.PI) / 360) * Math.max(0.5, away));
    if (share < 0.012) return;
    const far = share < LARGE_ENOUGH;
    // The middle of the picture and new animals count for more.
    const score = Math.min(share, 0.5) * (1.2 - Math.hypot(at.x, at.y)) * (this.shots[kind] ? 1 : 2.5) * (far ? 0.2 : 1);
    if (score <= this.bestScore || this.hidden(middle)) return;
    this.subject.copy(middle);
    this.frame.x = at.x / 2 + 0.5;
    this.frame.y = 0.5 - at.y / 2;
    this.frame.share = share;
    this.best = kind;
    this.bestScore = score;
    this.bestFar = far;
  };

  /** Is there a hill in the way? */
  private hidden(middle: THREE.Vector3): boolean {
    const from = this.lens.position;
    for (let i = 1; i < 12; i++) {
      this.middle.lerpVectors(from, middle, i / 12);
      if (this.world.heightAt(this.middle.x, this.middle.z) > this.middle.y + 0.3) return true;
    }
    return middle.y < this.tide() - 0.6;
  }

  /** Sticks the picture in the book. */
  add(kind: SightKind, view: HTMLCanvasElement, seed: string): boolean {
    const first = !this.shots[kind];
    const c = document.createElement('canvas');
    c.width = WIDTH;
    c.height = HEIGHT;
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    // Trimmed round the animal, with room to breathe.
    const { x, y, share } = this.frame;
    let h = view.height * Math.min(1, Math.max(0.3, share * 1.9));
    let w = (h * WIDTH) / HEIGHT;
    if (w > view.width) [w, h] = [view.width, (view.width * HEIGHT) / WIDTH];
    const left = Math.min(view.width - w, Math.max(0, x * view.width - w / 2));
    const top = Math.min(view.height - h, Math.max(0, y * view.height - h * 0.55));
    g.drawImage(view, left, top, w, h, 0, 0, WIDTH, HEIGHT);
    this.shots[kind] = { picture: c.toDataURL('image/jpeg', 0.82), seed };
    try {
      localStorage.setItem(KEY, JSON.stringify(this.shots));
    } catch { /* it stays until the page is closed */ }
    return first;
  }

  /** The whole book as one picture to share. */
  async save(): Promise<string> {
    const cols = 4;
    const w = 420;
    const h = 370;
    const edge = 60;
    const c = document.createElement('canvas');
    c.width = edge * 2 + cols * w;
    c.height = edge * 2 + 110 + Math.ceil(KINDS.length / cols) * h;
    const g = c.getContext('2d')!;
    g.fillStyle = '#e9dcbc';
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#2a2118';
    g.textAlign = 'center';
    g.font = "76px 'Fell', Georgia, serif";
    g.fillText('The animals of Inishfan', c.width / 2, edge + 62);
    await Promise.all(KINDS.map(async (kind, i) => {
      const x = edge + (i % cols) * w + 20;
      const y = edge + 110 + Math.floor(i / cols) * h;
      const shot = this.shots[kind];
      g.fillStyle = shot ? '#fbf6e8' : 'rgb(42 33 24 / 0.08)';
      g.fillRect(x, y, w - 40, h - 34);
      if (!shot) return;
      const picture = new Image();
      picture.src = shot.picture;
      await picture.decode().catch(() => {});
      g.drawImage(picture, x + 14, y + 14, w - 68, ((w - 68) * HEIGHT) / WIDTH);
      g.fillStyle = '#2a2118';
      g.font = "italic 36px 'Fell', Georgia, serif";
      g.fillText(`${PAGES[kind].irish}, ${PAGES[kind].english}`, x + (w - 40) / 2, y + h - 58);
    }));
    const blob = await new Promise<Blob | null>((done) => c.toBlob(done, 'image/jpeg', 0.9));
    return blob ? keep(blob, 'skerrylight-album.jpg') : 'That one did not come out. Try again.';
  }
}
