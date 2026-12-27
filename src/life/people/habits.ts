/**
 * What each of the eight does with their hands when nothing is asked of them. Everybody has a few ways of their
 * own, goes from one to the next in their own time, and keeps to them whether they are talking, listening or
 * only standing there.
 */
import { BREEZE } from '../breeze';
import type { PersonId } from '../../story/people';
import { clamp, smooth } from '../rig';
import type { Posture } from './body';

const HANDS = [1, -1] as const;
type Side = 1 | -1;

/** `t` seconds into it, `n` tells people apart, and `S` is the hand they favour this time. */
type Way = (W: Posture, t: number, n: number, S: Side) => void;

/** Two numbers to one between 0 and 1, the same every time. */
const chance = (a: number, b: number) => {
  const r = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return r - Math.floor(r);
};
/** 1 for the middle of every `every` seconds, a `part` of them, coming and going gently. */
const now = (t: number, every: number, part: number) => {
  const u = (t / every) % 1;
  return smooth(0, 0.08, u) * smooth(part, part - 0.08, u);
};

/** The back of the hand looks out and the fingers run across the body, at waist height or so. */
function across(W: Posture, S: Side, x: number, y: number, z: number, up = 0, open = 0.55): void {
  const h = W.hand(S);
  h.at.set(x * S, y, z);
  h.fingers.set(-0.9 * S, up, 0.22);
  h.palm.set(0, -0.1, -1);
  h.pole.set(0.7, -0.75, -0.35);
  h.spread(open);
}
/** On the hip, the thumb behind. */
function onHip(W: Posture, S: Side): void {
  const h = W.hand(S);
  h.at.set(0.185 * S, 0.985, 0.045);
  h.fingers.set(-0.45 * S, -0.55, 0.62);
  h.palm.set(-S, 0, -0.3);
  h.pole.set(1, 0, -0.5);
  h.spread(0.5);
}
/** Arms folded, `S` on top. */
function folded(W: Posture, S: Side): void {
  const over = W.hand(S);
  const under = W.hand(S > 0 ? -1 : 1);
  over.at.set(-0.105 * S, 1.12, 0.208);
  over.fingers.set(-0.95 * S, 0.22, -0.18);
  over.palm.set(0, -0.15, -1);
  under.at.set(0.12 * S, 1.095, 0.135);
  under.fingers.set(0.85 * S, 0.12, -0.55);
  under.palm.set(0, 0, -1);
  for (const H of HANDS) {
    W.hand(H).pole.set(0.75, -0.8, 0.05);
    W.hand(H).spread(0.55);
  }
}

/** One wrist held in the other hand, low down in front. */
const holdsWrist: Way = (W, t, _n, S) => {
  const other = S > 0 ? -1 : 1;
  across(W, other, -0.005, 0.89, 0.215, -0.55, 0.5);
  across(W, S, -0.035, 0.915, 0.245, -0.4, 0.25);
  W.hand(S).at.y += 0.004 * Math.sin(t * 0.8);
};
const hangs: Way = () => {};

const WAYS = {
  /* ---- Nóra ---- */
  /** The needle through the mesh, drawn out, and the knot snugged down, without a look at it. See `Ways` for how it gets there. */
  net(W, t) {
    const c = (t * 0.46) % 1;
    const pull = smooth(0.3, 0.55, c) * smooth(0.95, 0.74, c);
    const poke = smooth(0, 0.12, c) * smooth(0.3, 0.17, c);
    const { L, R } = W;
    L.at.set(0.055, 1.0 + 0.012 * pull, 0.25);
    L.fingers.set(-0.8, 0.15, 0.5);
    L.palm.set(0.1, 0.45, -0.9);
    L.pole.set(0.6, -1, -0.3);
    L.spread(0.12);
    R.at.set(-0.055 - 0.13 * pull + 0.05 * poke, 1.015 + 0.12 * pull, 0.27 - 0.03 * pull);
    R.fingers.set(0.65, 0.15, 0.65);
    R.palm.set(0.3, -0.8, -0.35);
    R.pole.set(0.7, -0.9, -0.3);
    R.spread(0, 0.25);
  },
  holdsWrist,
  /** Hugging herself, a hand round each arm: there is always a wind. */
  hugs(W, t) {
    for (const S of HANDS) {
      const h = W.hand(S);
      h.at.set(-0.125 * S, S > 0 ? 1.2 : 1.125, S > 0 ? 0.185 : 0.215);
      h.fingers.set(-0.9 * S, 0.3, -0.35);
      h.palm.set(-0.35 * S, 0, -1);
      h.pole.set(0.45, -1, 0);
      h.spread(0.5);
    }
    // And a rub at the one on top.
    W.L.at.y += 0.022 * Math.sin(t * 5) * now(t, 6, 0.3);
  },

  /* ---- Packie ---- */
  /** Finger and thumb on the peak: up it goes, and down it comes a bit further over the eyes. */
  cap(W, t, _n, S) {
    const h = W.hand(S);
    onHip(W, S > 0 ? -1 : 1);
    // It is only up there for as long as it takes.
    const up = smooth(0.1, 0.8, t) * smooth(3.4, 2.9, t);
    if (up > 0.15) {
      const push = Math.sin(t * 5) * smooth(0.9, 1.2, t) * smooth(2.8, 2.4, t);
      h.at.set(0.078 * S, 1.635 + 0.009 * push, 0.195);
      h.fingers.set(-0.42 * S, 0.8, -0.25);
      h.palm.set(-0.6 * S, -0.1, -0.7);
      h.pole.set(0.7, -0.9, 0.1);
      h.spread(0.3, 0.45);
      W.nod += 0.05;
    }
  },
  /** Thumbs in his belt. */
  belt(W, t) {
    for (const S of HANDS) {
      const h = W.hand(S);
      h.at.set(0.148 * S, 0.99, 0.122);
      h.fingers.set(-0.75 * S, -0.62, 0.2);
      h.palm.set(-0.3 * S, 0, -1);
      h.pole.set(1, -0.25, -0.7);
      h.spread(0.35 + 0.15 * now(t + S, 3, 0.5));
    }
    W.chest.x -= 0.03;
  },
  /** An elbow in one hand, and the other going over two days of beard. */
  jaw(W, t, _n, S) {
    across(W, S > 0 ? -1 : 1, -0.04, 1.075, 0.2, 0.05, 0.6);
    const h = W.hand(S);
    const rub = Math.sin(t * 4.2) * now(t, 3.4, 0.55);
    h.at.set(0.052 * S, 1.392 + 0.016 * rub, 0.175);
    h.fingers.set(-0.4 * S, 0.9, 0.05);
    h.palm.set(-0.45 * S, 0.1, -0.9);
    h.pole.set(0.35, -1, 0.12);
    h.spread(0.35, 0.55);
  },

  /* ---- Sorcha ---- */
  /** Tar never comes off, but she always tries: both palms down the front of her thighs, and a look for a clean bit. */
  wipes(W, t) {
    const u = (t / 1.5) % 1;
    const on = smooth(5.6, 5, t);
    const down = smooth(0.05, 0.6, u) * on;
    for (const S of HANDS) {
      const h = W.hand(S);
      if (t > 5.4) {
        // One look at them. No better.
        h.at.set(0.085 * S, 1.02, 0.29);
        h.fingers.set(-0.3 * S, 0.2, 0.9);
        h.palm.set(-0.15 * S, 0.95, -0.25);
        h.pole.set(0.6, -1, -0.3);
        h.spread(0.75);
        continue;
      }
      h.at.set(0.125 * S, 0.935 - 0.15 * down, 0.165 + 0.012 * (1 - down));
      h.fingers.set(-0.1 * S, -1, 0.14);
      h.palm.set(-0.12 * S, -0.1, -1);
      h.pole.set(0.8, -0.2, -0.8);
      h.spread(0.9);
    }
    W.spine.x += 0.05 * down;
  },
  /** Thumbs up behind the straps of her bib. */
  straps(W, t) {
    for (const S of HANDS) {
      const h = W.hand(S);
      h.at.set(0.088 * S, 1.2 - 0.02 * now(t, 5, 0.3), 0.175);
      h.fingers.set(-0.62 * S, 0.45, -0.3);
      h.palm.set(-0.3 * S, 0, -1);
      h.pole.set(0.75, -0.8, -0.1);
      h.spread(0.12);
    }
  },
  /** One fist on the hip, and all her weight on the other side. */
  fist(W, _t, _n, S) {
    onHip(W, S);
    W.hips.x -= 0.02 * S;
    W.pelvis.z += 0.05 * S;
    W.spine.z -= 0.045 * S;
    W.hand(S).spread(0.1);
  },

  /* ---- Tadhg ---- */
  /** Up and down on his toes with his arms going. */
  bounces(W, t) {
    const k = Math.abs(Math.sin(t * 4.4));
    W.hips.y += 0.028 * k - 0.012;
    W.chest.y += 0.22 * Math.sin(t * 2.2);
    for (const S of HANDS) {
      const h = W.hand(S);
      const swing = Math.sin(t * 2.2) * S;
      h.at.set(0.24 * S, 0.84 + 0.03 * Math.abs(swing), 0.05 + 0.17 * swing);
      h.fingers.set(-0.1 * S, -1, 0.35 * swing);
    }
  },
  /** Pulling one sleeve down over his hand, and then the other. */
  sleeves(W, t, _n, S) {
    const H: Side = Math.floor(t / 1.9) % 2 ? S : S > 0 ? -1 : 1;
    const u = (t / 1.9) % 1;
    const tug = smooth(0.2, 0.5, u) * smooth(0.95, 0.7, u);
    const pulled = W.hand(H);
    pulled.at.set(0.07 * H, 1.0 - 0.02 * tug, 0.27);
    pulled.fingers.set(-0.6 * H, -0.35, 0.65);
    pulled.palm.set(-0.4 * H, -0.7, -0.4);
    pulled.pole.set(0.8, -0.8, -0.4);
    pulled.spread(0.1);
    const other = W.hand(H > 0 ? -1 : 1);
    other.at.set(0.05 * H - 0.05 * H * tug, 1.045 - 0.02 * tug, 0.265 + 0.03 * tug);
    other.fingers.set(0.75 * H, -0.35, 0.3);
    other.palm.set(0, -0.75, -0.55);
    other.pole.set(0.8, -0.8, -0.3);
    other.spread(0.08);
    W.hips.x += 0.025 * Math.sin(t * 2.7);
  },
  /** Hands behind him, twisting from side to side. */
  twists(W, t) {
    const a = Math.sin(t * 2.5);
    W.pelvis.y += 0.14 * a;
    W.spine.y += 0.13 * a;
    W.chest.y += 0.12 * a;
    W.hips.y += 0.008 * Math.sin(t * 5);
    for (const S of HANDS) {
      const h = W.hand(S);
      h.at.set(0.03 * S, 0.92, -0.165 - 0.02 * S);
      h.fingers.set(-0.8 * S, -0.5, -0.1);
      h.palm.set(0, 0, -1);
      h.pole.set(1, -0.1, -0.7);
      h.spread(0.4);
    }
  },

  /* ---- Gráinne ---- */
  hips(W, t) {
    onHip(W, 1);
    onHip(W, -1);
    W.chest.x -= 0.04;
    W.hips.x += 0.012 * Math.sin(t * 0.9);
  },
  /** One arm pulled across her by the other, as before a match. */
  stretches(W, t, _n, S0) {
    const S: Side = Math.floor(t / 4) % 2 ? S0 : S0 > 0 ? -1 : 1;
    const k = 0.012 * Math.sin(t * 3);
    const h = W.hand(S);
    h.at.set(-0.27 * S, 1.27 + k, 0.27);
    h.fingers.set(-1 * S, 0, 0.1);
    h.palm.set(0, -0.6, -0.8);
    h.pole.set(0.3, -0.35, 1);
    h.spread(0.6);
    const o = W.hand(S > 0 ? -1 : 1);
    o.at.set(-0.02 * S, 1.25 + k, 0.335);
    o.fingers.set(0.5 * S, 0.75, 0.15);
    o.palm.set(0.1 * S, 0.1, -1);
    o.pole.set(0.7, -0.9, 0);
    o.spread(0.35);
    W.chest.y -= 0.12 * S;
  },
  folds(W, _t, _n, S) {
    folded(W, S);
  },

  /* ---- Colm ---- */
  /** A thumb behind the strap of his bag, up and down it. */
  strap(W, t) {
    const h = W.R;
    const slide = 0.035 * Math.sin(t * 0.9) * now(t, 7, 0.6);
    // It comes over his right shoulder and down across to the left.
    h.at.set(-0.03 + 0.55 * slide, 1.275 - slide, 0.178);
    h.fingers.set(0.62, 0.5, -0.1);
    h.palm.set(0.25, 0, -1);
    h.pole.set(0.5, -1, 0);
    h.spread(0.14);
    W.spine.z += 0.02;
  },
  /** The knot of his tie: he is on duty. */
  tie(W, t) {
    const k = smooth(0.1, 0.7, t) * smooth(3.4, 2.8, t);
    if (k < 0.15) return;
    const h = W.R;
    h.at.set(0, 1.372 + 0.006 * Math.sin(t * 7), 0.15);
    h.fingers.set(0.55, 0.7, -0.05);
    h.palm.set(0.45, 0, -0.85);
    h.pole.set(0.6, -1, 0.1);
    h.spread(0.15, 0.3);
    W.nod -= 0.09;
  },

  /* ---- Ingrid ---- */
  /** A hand on the glasses that hang round her neck, in case of a bird. */
  glasses(W, t, _n, S) {
    const h = W.hand(S);
    h.at.set(0.062 * S, 1.18 + 0.004 * Math.sin(t), 0.225);
    h.fingers.set(-0.55 * S, 0.5, 0.2);
    h.palm.set(-0.85 * S, 0, -0.5);
    h.pole.set(0.6, -1, -0.1);
    h.spread(0.25);
  },
  /** Both hands down in the big pockets of her oilskin, thumbs out. */
  pockets(W, t) {
    for (const S of HANDS) {
      const h = W.hand(S);
      h.at.set(0.158 * S, 0.885, 0.04);
      h.fingers.set(-0.35 * S, -0.9, 0.15);
      h.palm.set(-0.45 * S, 0, -1);
      h.pole.set(0.9, -0.3, -0.8);
      h.spread(0.1);
    }
    W.chest.x += 0.012 * Math.sin(t * 0.7);
  },
  /** Arms folded, and the fingers counting something. */
  counts(W, t) {
    folded(W, -1);
    const on = now(t, 5, 0.55);
    for (let i = 0; i < 4; i++) W.R.open[i] = 0.5 + 0.4 * on * Math.max(0, Math.sin(t * 6 - i * 1.3));
  },

  /* ---- Delia ---- */
  /** Hands dried in her apron, though they were dry already. */
  apron(W, t) {
    const a = t * 3.1;
    const on = now(t, 8, 0.72);
    const [s, c] = [Math.sin(a) * on, Math.cos(a) * on];
    W.L.at.set(0.035 + 0.014 * c, 0.975 + 0.014 * s, 0.232);
    W.L.fingers.set(-0.8, -0.35 + 0.25 * s, 0.25);
    W.L.palm.set(-0.1, 0.25 * c, -1);
    W.R.at.set(-0.03 - 0.014 * c, 0.985 - 0.014 * s, 0.268);
    W.R.fingers.set(0.8, -0.3 - 0.25 * s, 0.25);
    W.R.palm.set(0.1, -0.25 * c, -1);
    for (const S of HANDS) {
      W.hand(S).pole.set(0.75, -0.7, -0.35);
      W.hand(S).spread(0.4 + 0.15 * s * S);
    }
  },
  /** Smoothed down over her front with both palms. */
  smooths(W, t) {
    const u = (t / 2.1) % 1;
    const down = smooth(0.05, 0.6, u);
    for (const S of HANDS) {
      const h = W.hand(S);
      h.at.set(0.085 * S + 0.045 * S * down, 1.06 - 0.17 * down, 0.215);
      h.fingers.set(-0.45 * S, -0.85, 0.1);
      h.palm.set(-0.1 * S, -0.05, -1);
      h.pole.set(0.9, -0.3, -0.6);
      h.spread(0.85);
    }
  },
  /** A hand to her cheek, and that elbow in the other. */
  cheek(W, t, _n, S) {
    across(W, S > 0 ? -1 : 1, -0.045, 1.09, 0.225, 0.08, 0.55);
    const h = W.hand(S);
    h.at.set(0.074 * S, 1.42, 0.145);
    h.fingers.set(-0.12 * S, 0.95, 0.02);
    h.palm.set(-0.85 * S, 0.1, -0.5);
    h.pole.set(0.3, -1, 0.15);
    h.spread(0.65);
    W.tip += 0.08 * S + 0.01 * Math.sin(t);
  },
  hangs,
} satisfies Record<string, Way>;
type Name = keyof typeof WAYS;

/** Which each of them has, how long at a time, and how often, against the others. */
const OWN: Record<PersonId, readonly (readonly [Name, number, number])[]> = {
  nora: [
    ['net', 13, 3],
    ['holdsWrist', 8, 2],
    ['hugs', 9, 1.5],
  ],
  packie: [
    ['cap', 3.6, 2.2],
    ['belt', 10, 3],
    ['jaw', 7, 1.5],
  ],
  sorcha: [
    ['wipes', 7.2, 2.5],
    ['straps', 9, 2],
    ['fist', 8, 2],
  ],
  tadhg: [
    ['bounces', 3.6, 2],
    ['sleeves', 5.7, 2],
    ['twists', 5, 2],
  ],
  grainne: [
    ['hips', 8, 2],
    ['stretches', 8, 1],
    ['folds', 9, 2],
  ],
  colm: [
    ['strap', 11, 3],
    ['tie', 3.6, 1.2],
    ['hangs', 5, 1],
  ],
  ingrid: [
    ['glasses', 9, 2],
    ['pockets', 10, 2],
    ['counts', 9, 1.6],
  ],
  delia: [
    ['apron', 9, 3],
    ['smooths', 4.2, 1],
    ['cheek', 7, 1.5],
  ],
};
/** Those that take only one hand leave the other for whatever is being said. */
const ONE: Partial<Record<Name, Side | 0>> = { fist: 0, glasses: 0, strap: -1, tie: -1, hangs: 0 };

/** In and out of the pocket, seconds. */
const REACH = 0.75;

/** Who has a cap to lose. */
const CAPPED: ReadonlySet<PersonId> = new Set<PersonId>(['packie', 'colm']);
/** In a gale arms are kept in and nobody takes out their work. */
const suits = (k: Name): number =>
  BREEZE.force < 0.8 ? 1 : k === 'net' ? 0.05 : k === 'hugs' || k === 'folds' || k === 'pockets' || k === 'holdsWrist' ? 3 : 0.7;

/** Which of their ways somebody is in. */
export class Ways {
  private name: Name | null = null;
  private t = 0;
  private long = 0;
  private side: Side = 1;
  private turn = 0;
  /** What they work at is in their hands rather than in a pocket. */
  out = false;
  private gusty = false;
  private gusts = 0;
  /** Seconds left of putting it back. */
  private back = 0;

  constructor(
    private id: PersonId,
    private n: number,
  ) {}

  /** Something else has been asked of them: they begin again from nothing. */
  reset(): void {
    this.name = null;
    this.out = false;
    this.back = 0;
    this.turn++;
  }
  /** True when the way they are in needs the hand on that side. */
  uses(S: Side): boolean {
    if (this.out) return true;
    const one = this.name === null ? undefined : ONE[this.name];
    return one === undefined || (one || this.side) === S;
  }
  private choose(id: PersonId, n: number): void {
    const all = OWN[id];
    const last = this.name;
    this.turn++;
    let sum = 0;
    for (const [k, , often] of all) if (k !== last) sum += often * suits(k);
    let at = chance(n + 1, this.turn) * sum;
    let to = all[0];
    for (const w of all) {
      if (w[0] === last) continue;
      to = w;
      if ((at -= w[2] * suits(w[0])) < 0) break;
    }
    this.name = to[0];
    this.long = to[1] * (0.75 + 0.5 * chance(this.turn, n + 7));
    // These have a beginning and an end.
    if (to[0] === 'cap' || to[0] === 'tie' || to[0] === 'wipes' || to[0] === 'smooths') this.long = to[1];
    this.side = chance(this.turn, n + 3) < 0.5 ? 1 : -1;
    this.t = 0;
  }
  /** Whatever they have out goes away now: there is something else to feel. */
  finish(): void {
    if (this.out) this.t = this.long + 1;
  }
  /** `busy` while they are saying something: nobody takes out their work in the middle of a sentence. */
  pose(W: Posture, dt: number, busy: boolean): void {
    const { id, n } = this;
    this.t += dt;
    if (this.name === null || this.t > this.long) {
      if (this.out) {
        // First it goes back where it came from.
        this.back += dt;
        if (this.back < REACH) return pocket(W);
        this.out = false;
      }
      this.back = 0;
      this.choose(id, n);
      if (busy && this.name === 'net') this.choose(id, n);
    }
    if (this.name === 'net') {
      if (this.t < REACH) return pocket(W);
      this.out = true;
    }
    // A gust that would have it off his head.
    const struck = BREEZE.gust > 0.55 && !this.gusty;
    this.gusty = BREEZE.gust > (this.gusty ? 0.3 : 0.55);
    if (struck && this.name !== 'cap' && !busy && CAPPED.has(id) && chance(++this.gusts, n + 11) < 0.6) {
      this.name = 'cap';
      this.long = 3.6;
      this.side = -1;
      this.t = 0;
    }
    WAYS[this.name!](W, this.name === 'net' && busy ? 0.35 : this.t, n, this.side);
  }
}
/** Both hands to the pocket of her cardigan. */
function pocket(W: Posture): void {
  for (const S of HANDS) {
    const h = W.hand(S);
    h.at.set(S > 0 ? 0.02 : -0.13, S > 0 ? 0.97 : 0.93, S > 0 ? 0.24 : 0.19);
    h.fingers.set(-0.4 * S, -0.85, 0.1);
    h.palm.set(-0.2 * S, 0, -1);
    h.pole.set(0.9, -0.4, -0.6);
    h.spread(0.2);
  }
}

/** Where the weight goes while they listen, a little at a time and never in step. */
export function hears(W: Posture, t: number, n: number): void {
  const turn = t * (0.13 + 0.05 * chance(n, 2)) + n * 0.37;
  const spell = Math.floor(turn);
  const k = smooth(0, 0.12, turn - spell);
  const to = (i: number, what: number) => (chance(i, n + what) - 0.5) * 2;
  const ease = (what: number) => to(spell - 1, what) + (to(spell, what) - to(spell - 1, what)) * k;
  W.hips.x += 0.016 * ease(1);
  W.pelvis.z += 0.03 * ease(1);
  W.spine.z -= 0.03 * ease(1);
  W.spine.x += 0.035 * clamp(ease(2));
  W.chest.y += 0.07 * ease(3);
  W.tip += 0.075 * ease(4);
}
