export interface SaveData {
  v: 1;
  lit: number;
  pages: string[];
  braziers: number[];
  seconds: number;
  finished: boolean;
  /** Irish names of the places walked into. */
  places?: string[];
  /** Lobster pots lifted. */
  pots?: number[];
}

export interface Settings {
  music: number;
  effects: number;
  sensitivity: number;
  invertY: boolean;
  /** Larger subtitles, hints and instructions. */
  big: boolean;
  /** Less shaking, rocking and flashing. */
  calm: boolean;
  quality: 'auto' | 'low' | 'medium' | 'high';
}

const DEFAULTS: Settings = { music: 0.8, effects: 0.9, sensitivity: 1, invertY: false, big: false, calm: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches, quality: 'auto' };

// Storage can be missing or refuse, for example in private windows and embedded frames.
function read<T>(key: string): T | null {
  try {
    const text = localStorage.getItem(key);
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* the game plays on without saving */ }
}

export const loadSettings = (): Settings => ({ ...DEFAULTS, ...read<Settings>('skerrylight:settings') });
export const storeSettings = (s: Settings) => write('skerrylight:settings', s);
export const loadSave = (seed: string): SaveData | null => {
  const save = read<SaveData>(`skerrylight:save:${seed}`);
  return save?.v === 1 ? save : null;
};
export const storeSave = (seed: string, data: SaveData) => {
  write(`skerrylight:save:${seed}`, data);
  write('skerrylight:last', seed);
};
export const lastSeed = () => read<string>('skerrylight:last');
