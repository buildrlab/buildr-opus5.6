/** What she can wear: the oilskin she came in, or any county's colours. */
import { cupWon, ENOUGH_SHELLS, landedSalmon, seen, shellCoat } from './ledger';
import { wear } from '../life/player/dress';

export interface Colours { id: string; name: string; main: number; trim: number }

const GREEN = 0x0f7a35;
const GOLD = 0xf2b705;
const RED = 0xc8161d;
const WHITE = 0xe9e7df;
const BLUE = 0x1c4fa8;
const MAROON = 0x6d1530;

export const COUNTIES: readonly Colours[] = ([
  ['Antrim', 0xf0a018, WHITE], ['Armagh', 0xee6a12, WHITE], ['Carlow', RED, GREEN], ['Cavan', BLUE, WHITE],
  ['Clare', 0xf2b41a, 0x1b3f8f], ['Cork', RED, WHITE], ['Derry', WHITE, RED], ['Donegal', GOLD, GREEN],
  ['Down', RED, 0x17181a], ['Dublin', 0x5aaee0, 0x14284f], ['Fermanagh', GREEN, WHITE], ['Galway', MAROON, WHITE],
  ['Kerry', GREEN, GOLD], ['Kildare', WHITE, 0xcfcdc4], ['Kilkenny', 0x1b1b1d, 0xf0a418], ['Laois', 0x2459b8, WHITE],
  ['Leitrim', GREEN, 0xe8c020], ['Limerick', 0x12693a, WHITE], ['Longford', 0x2350a8, GOLD], ['Louth', RED, WHITE],
  ['Mayo', GREEN, RED], ['Meath', 0x12803a, GOLD], ['Monaghan', WHITE, BLUE], ['Offaly', GREEN, GOLD],
  ['Roscommon', 0xf0cf3a, 0x1d4a9c], ['Sligo', 0x1a1a1c, WHITE], ['Tipperary', 0x1c50b0, GOLD], ['Tyrone', WHITE, RED],
  ['Waterford', WHITE, 0x2a62b8], ['Westmeath', MAROON, WHITE], ['Wexford', 0x5a2a86, GOLD], ['Wicklow', 0x1d55a8, GOLD],
] as const).map(([name, main, trim]) => ({ id: name.toLowerCase(), name, main, trim }));

/** Earned, not chosen. */
export const PRIZES: readonly (Colours & { how: string; won(share: number): boolean })[] = [
  { id: 'silver', name: 'Salmon skin', main: 0xaab7bb, trim: 0x3c5158, how: 'Land the Old Bailiff', won: () => landedSalmon() },
  { id: 'spiral', name: 'The spiral', main: 0xb8502c, trim: 0xf0c25a, how: 'See the sun come into the tomb', won: () => seen('dawn') },
  { id: 'swan', name: 'Swan', main: 0xe6e8e6, trim: 0x20242a, how: 'Wait for the evening at the lough', won: () => seen('lir') },
  { id: 'seafire', name: 'Sea fire', main: 0x10355c, trim: 0x35b6f2, how: 'Find the carving in the sea cave', won: () => seen('cave') },
  { id: 'eve', name: 'Christmas jumper', main: 0xb3171c, trim: 0xf1ece0, how: 'Light the candles in the village at Christmas', won: () => seen('eve') },
  { id: 'shell', name: 'Mother of pearl', main: 0xe9b7ae, trim: 0xf6efe6, how: `Win ${ENOUGH_SHELLS} shells at the games`, won: shellCoat },
  { id: 'cup', name: 'The cup', main: 0x23262b, trim: 0xd8d4c4, how: 'Beat every mark on the slate', won: cupWon },
  { id: 'gold', name: "Keeper's gold", main: 0xd99a1c, trim: 0x6d1530, how: 'Do everything there is to do', won: (share) => share >= 100 },
];

const KEY = 'skerrylight:colours';

export function worn(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Null is the yellow oilskin. */
export function putOn(id: string | null, keep = true): void {
  const c = COUNTIES.find((x) => x.id === id) ?? PRIZES.find((x) => x.id === id);
  wear(c ?? null);
  if (!keep) return;
  try {
    if (c) localStorage.setItem(KEY, c.id);
    else localStorage.removeItem(KEY);
  } catch { /* storage is off: it lasts for this visit */ }
}
