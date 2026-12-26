/** Yarn off Delia's shelf. The names are what the colours were called after, and most of them can be seen from the door. */
export interface Yarn {
  name: string;
  hex: number;
}
export const YARNS: readonly Yarn[] = [
  { name: 'Turf', hex: 0x3b2c22 },
  { name: 'Bog cotton', hex: 0xd9cfb8 },
  { name: 'Slate', hex: 0x4a5560 },
  { name: 'Sea', hex: 0x2f6a70 },
  { name: 'Whin', hex: 0xc9952b },
  { name: 'Heather', hex: 0x7d5578 },
  { name: 'Crotal', hex: 0x9a4f2a },
  { name: 'Moss', hex: 0x5a6a34 },
];
/** What she is asked for, in this order: the threads on the loom, the thread in the shuttle, and the flecks in both. */
export const ASKS = [
  { title: 'Pick the long threads', say: 'They are on the loom already. Everything else crosses them.' },
  { title: 'Pick the thread for the shuttle', say: 'The two together make the colour.' },
  { title: 'Pick the flecks', say: 'A Donegal cloth has little knots of colour all through it.' },
] as const;

/** The three she picked, as they were kept when she sat in at the loom. Null if she never did. */
export function woven(): number[] | null {
  try {
    const kept = JSON.parse(localStorage.getItem('skerrylight:loom:yarns') ?? 'null') as unknown;
    if (Array.isArray(kept) && kept.length === 3 && kept.every((k) => Number.isInteger(k) && YARNS[k as number])) return (kept as number[]).map((k) => YARNS[k].hex);
  } catch {
    /* Private windows keep nothing. */
  }
  return null;
}
