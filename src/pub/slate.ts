/** The slate in O'Malley's: old marks, one for each keeper and a few more, and the cup for beating them all. */
import * as THREE from 'three';
import { best as pitchBest } from '../gaa/score';
import { best as trialBest } from '../trial/score';
import type { Ctx, StoryLine } from '../core/types';

interface Mark {
  id: string;
  what: string;
  keeper: string;
  mark: string;
  /** Her best, as it is chalked up, and whether it beats the mark. */
  mine(): { text: string; beaten: boolean } | null;
}

const KEY = 'skerrylight:slate';
const FOOTBALL = 7;
const HURLING = 6;
const EWES = 85;
const DRUM = 90;
const DANCE = 88;
const RALLY = 24;
/** Kept apart from the marks, so that a new one on the slate never takes the cup back. */
const CUP = 'skerrylight:cup';

const read = <T>(key: string, other: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? other;
  } catch {
    return other;
  }
};
const clock = (s: number): string => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

export const SLATE_WORDS = {
  none: [
    [{ text: 'Nine marks on a slate.', hold: 3.2 }, { text: "Five keepers, a postman, Nell, Packie, and Sorcha.", hold: 3.8 }],
    [{ text: "They've written the prize at the bottom.", hold: 3.2 }, { text: "It's a cup. It's always a cup.", hold: 3.2 }],
  ],
  some: [
    [{ text: "One of them is rubbed out, and mine is chalked over it.", hold: 4.2 }, { text: 'I never told anybody my score.', hold: 3.6 }],
    [{ text: "It's neat writing. It has been waiting to write that.", hold: 4.4 }],
  ],
  all: [
    [{ text: 'Nine marks, and every one of them mine.', hold: 3.6 }, { text: 'They let me keep the cup here, where I can visit it.', hold: 4.2 }],
    [{ text: "Bosun drank out of the cup. It's his now, really.", hold: 4.2 }],
  ],
} satisfies Record<string, StoryLine[][]>;

export class Slate {
  readonly object = new THREE.Group();
  private won: Set<string>;
  private marks: Mark[];
  private canvas = document.createElement('canvas');
  private texture: THREE.CanvasTexture;
  private ribbon = new THREE.Group();
  private trash: { dispose(): void }[] = [];
  private wait = 0;
  private news: string[] = [];

  /** `at` is the middle of the slate, against a wall that it faces away from along `yaw`. */
  constructor(ctx: Ctx, at: THREE.Vector3, yaw: number, par: { bowls: number; pocfada: number }, private toast: (text: string) => void) {
    this.won = new Set(read<string[]>(KEY, []));
    const points = (drill: string, mark: number) => () => {
      const n = pitchBest(drill);
      return n ? { text: String(n), beaten: n > mark } : null;
    };
    this.marks = [
      { id: 'football', what: 'Frees, football', keeper: 'Fintan Moy', mark: String(FOOTBALL), mine: points('frees', FOOTBALL) },
      { id: 'hurling', what: 'Frees, hurling', keeper: 'Bríd Lacey', mark: String(HURLING), mine: points('h-frees', HURLING) },
      { id: 'race', what: 'The strand race', keeper: 'Josie Breen', mark: 'first', mine: () => {
        const time = Number(read<number>(`skerrylight:race:${ctx.seed}`, 0));
        const beaten = this.won.has('race');
        return time ? { text: clock(time), beaten } : beaten ? { text: 'first', beaten } : null;
      } },
      { id: 'trial', what: 'The sheepdog trial', keeper: 'Matthias Holm', mark: String(EWES), mine: () => {
        const n = trialBest();
        return n ? { text: String(n), beaten: n > EWES } : null;
      } },
      { id: 'drum', what: 'The bodhrán', keeper: 'Peg Gannon', mark: `${DRUM}%`, mine: () => {
        const n = Math.max(0, ...Object.values(read<Record<string, number>>('skerrylight:bodhran', {})));
        return n ? { text: `${n}%`, beaten: n > DRUM } : null;
      } },
      { id: 'dance', what: 'The half-door', keeper: 'Nell, the postman’s wife', mark: `${DANCE}%`, mine: () => {
        const n = Math.max(0, ...Object.values(read<Record<string, number>>('skerrylight:dance', {})));
        return n ? { text: `${n}%`, beaten: n > DANCE } : null;
      } },
      { id: 'bowls', what: 'Bowling the road', keeper: 'the postman', mark: String(par.bowls), mine: () => {
        const n = Number(read<number>(`skerrylight:bowls:${ctx.seed}`, 0));
        return n ? { text: String(n), beaten: n < par.bowls } : null;
      } },
      { id: 'pocfada', what: 'The long puck', keeper: 'Packie Gannon', mark: String(par.pocfada), mine: () => {
        const n = Number(read<number>(`skerrylight:pocfada:${ctx.seed}`, 0));
        return n ? { text: String(n), beaten: n < par.pocfada } : null;
      } },
      { id: 'alley', what: 'Handball, longest rally', keeper: 'Sorcha', mark: String(RALLY), mine: () => {
        const n = read<{ rally?: number }>('skerrylight:alley', {}).rally ?? 0;
        return n ? { text: String(n), beaten: n > RALLY } : null;
      } },
    ];
    // There were eight marks before there was handball.
    if (read<boolean | null>(CUP, null) === null) this.keepCup(this.won.size >= 8);
    this.check(true);
    ctx.events.on('race:finish', ({ won }) => won && this.beat('race'));

    this.canvas.width = 1024;
    this.canvas.height = 768;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.build();
    this.object.position.copy(at);
    this.object.rotation.y = yaw;
    this.draw();
  }

  get count(): number {
    return this.won.size;
  }

  get champion(): boolean {
    return this.won.size === this.marks.length || read(CUP, false);
  }
  private keepCup(hers: boolean): void {
    try {
      localStorage.setItem(CUP, String(hers));
    } catch { /* storage is off: it holds for this visit */ }
  }

  private beat(id: string): void {
    if (this.won.has(id)) return;
    this.won.add(id);
    try {
      localStorage.setItem(KEY, JSON.stringify([...this.won]));
    } catch { /* storage is off: it holds for this visit */ }
    const { keeper } = this.marks.find((m) => m.id === id)!;
    const last = this.won.size === this.marks.length;
    if (last) this.keepCup(true);
    this.news.push(last ? "All nine marks beaten. The cup in O'Malley's is yours" : `${keeper}'s mark is beaten. It's on the slate in O'Malley's`);
    this.wait = 5;
  }

  private check(quiet = false): void {
    for (const m of this.marks) if (!this.won.has(m.id) && m.mine()?.beaten) this.beat(m.id);
    if (quiet) this.news.length = 0;
  }

  /** Looks now and then for a mark that has gone. The news waits until the game in hand has had its own say. */
  update(dt: number): void {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = 1.5;
    const text = this.news.shift();
    if (text) this.toast(text);
    else this.check();
  }

  private build(): void {
    const { object, ribbon, trash } = this;
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, to: THREE.Object3D = object): THREE.Mesh => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      trash.push(g);
      to.add(mesh);
      return mesh;
    };
    const wood = new THREE.MeshLambertMaterial({ color: 0x5a3a20 });
    // Chalk catches what light there is.
    const face = new THREE.MeshLambertMaterial({ map: this.texture, emissive: 0xffffff, emissiveMap: this.texture, emissiveIntensity: 0.32 });
    const silver = new THREE.MeshPhongMaterial({ color: 0xb4b0a4, specular: 0xfff0d0, shininess: 60, emissive: 0x2a2620, side: THREE.DoubleSide });
    trash.push(this.texture, wood, face, silver);
    const W = 1.04;
    const H = 0.78;
    add(new THREE.PlaneGeometry(W, H), face, 0, 0, 0.022);
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(0.05, H + 0.1, 0.045), wood, s * (W / 2 + 0.02), 0, 0.022);
      add(new THREE.BoxGeometry(W + 0.09, 0.05, 0.045), wood, 0, s * (H / 2 + 0.02), 0.022);
    }
    // A shelf below for the cup, the chalk and the rag.
    add(new THREE.BoxGeometry(W + 0.09, 0.03, 0.17), wood, 0, -0.76, 0.085);
    const chalk = new THREE.MeshLambertMaterial({ color: 0xf2efe4 });
    trash.push(chalk);
    add(new THREE.CylinderGeometry(0.008, 0.008, 0.07, 6), chalk, 0.36, -0.737, 0.11).rotation.z = Math.PI / 2;
    const cup = new THREE.Group();
    cup.position.set(-0.12, -0.745, 0.09);
    const side = [[0, 0], [0.062, 0], [0.058, 0.018], [0.018, 0.034], [0.014, 0.07], [0.03, 0.084], [0.062, 0.12], [0.074, 0.17], [0.078, 0.215], [0.072, 0.213], [0.055, 0.13], [0, 0.1]].map(([x, y]) => new THREE.Vector2(x, y));
    add(new THREE.LatheGeometry(side, 28), silver, 0, 0, 0, cup);
    for (const s of [-1, 1]) add(new THREE.TorusGeometry(0.036, 0.006, 6, 18), silver, s * 0.088, 0.155, 0, cup);
    // Ribbons in her colours, once it is hers.
    [0xf0b41e, 0x1f8f96].forEach((color, i) => {
      const cloth = new THREE.MeshLambertMaterial({ color });
      trash.push(cloth);
      for (const s of [-1, 1]) {
        const tail = add(new THREE.BoxGeometry(0.014, 0.13, 0.004), cloth, s * (0.088 + i * 0.012), 0.075, 0.012 + i * 0.006, ribbon);
        tail.rotation.z = s * (0.1 + i * 0.16);
      }
    });
    cup.add(ribbon);
    object.add(cup);
  }

  /** Chalks it up afresh. */
  draw(): void {
    const g = this.canvas.getContext('2d')!;
    const { width: w, height: h } = this.canvas;
    g.fillStyle = '#26302f';
    g.fillRect(0, 0, w, h);
    // Years of rubbing out.
    let n = 7;
    const r = () => (n = (n * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 26; i++) {
      g.fillStyle = `rgba(205,215,205,${0.012 + r() * 0.02})`;
      g.beginPath();
      g.ellipse(r() * w, r() * h, 60 + r() * 190, 18 + r() * 46, r() * 0.8 - 0.4, 0, 7);
      g.fill();
    }
    const white = '#ece9dc';
    const gold = '#ffd36a';
    const write = (text: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', most = 460) => {
      g.font = `italic ${size}px Fell, Georgia, serif`;
      g.textAlign = align;
      g.fillStyle = color;
      g.fillText(text, x, y, most);
    };
    const line = (x0: number, y0: number, x1: number, y1: number, color: string, t: number) => {
      g.strokeStyle = color;
      g.lineWidth = t;
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + 4, x1, y1);
      g.stroke();
    };
    g.textBaseline = 'alphabetic';
    write('Marks to beat', w / 2, 86, 74, white, 'center', 900);
    line(270, 108, w - 270, 105, 'rgba(236,233,220,.7)', 4);
    write('mark', 700, 160, 34, 'rgba(236,233,220,.65)', 'center');
    write('me', 896, 160, 34, 'rgba(236,233,220,.65)', 'center');
    this.marks.forEach((m, i) => {
      const y = 194 + i * 57;
      const beaten = this.won.has(m.id);
      const mine = m.mine();
      write(m.what, 56, y, 40, white);
      write(m.keeper, 58, y + 22, 23, 'rgba(236,233,220,.6)');
      write(m.mark, 700, y + 10, 52, beaten ? 'rgba(236,233,220,.45)' : white, 'center', 170);
      if (beaten) line(640, y - 2, 762, y - 14, 'rgba(236,233,220,.8)', 5);
      if (mine) write(mine.text, 896, y + 10, beaten ? 60 : 52, beaten ? gold : white, 'center', 200);
      else line(872, y - 4, 920, y - 6, 'rgba(236,233,220,.35)', 4);
    });
    write(this.champion ? 'The cup is hers. Fair is fair.' : 'Beat them all and the cup is yours', w / 2, 734, 42, this.champion ? gold : 'rgba(236,233,220,.85)', 'center', 900);
    // The tooth of the chalk.
    g.fillStyle = '#26302f';
    for (let i = 0; i < 9000; i++) g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r());
    this.texture.needsUpdate = true;
    this.ribbon.visible = this.champion;
  }

  dispose(): void {
    for (const t of this.trash) t.dispose();
  }
}
