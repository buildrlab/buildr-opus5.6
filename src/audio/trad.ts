/*
 * The session: thirty-three old tunes, and four new ones, written as musicians write them down and played as they play them,
 * which is not the same thing. Everybody has the tune at once, each with their own cuts and rolls, and nobody plays it
 * straight.
 *
 * The Five Pots is ours too, and is for rowing: one pull of the oars to a bar.
 *
 * The old ones are traditional, or by Turlough O'Carolan (1670-1738). docs/TUNES.md says where each comes from.
 */
import type { Rng } from '../core/rng';
import type { Instrument, Note, Piece } from './score';

export type Kind = 'air' | 'jig' | 'reel' | 'hornpipe' | 'polka' | 'highland' | 'barndance' | 'row';

interface Tune {
  name: string;
  kind: Kind;
  /** Notes sharpened by the key. */
  sharps: string;
  /** Where it comes to rest. */
  home: Chord;
  /** Bars, with `|` between. Capital C to B are the octave from middle C, small letters the one above, ' another, and a comma one below. A number is a length, / is half of it, and = _ ^ are natural, flat and sharp. */
  parts: { bars: string; chords: string; twice: boolean }[];
  /** A few notes before the first bar. */
  pickup?: string;
  /** A fiddle has it, and in an air nobody else does. */
  fiddle?: true;
  /** Only heard in its season, and then only when asked for by name. */
  kept?: true;
}

export type Chord = 'D' | 'G' | 'A' | 'Em' | 'Am' | 'C' | 'Bm' | 'F' | 'Dm' | 'Gm';
/** Bass, and the notes above it. */
export const CHORDS: Record<Chord, readonly [bass: number, ...tones: number[]]> = {
  D: [38, 57, 62, 66], G: [43, 59, 62, 67], A: [45, 57, 61, 64], Em: [40, 55, 59, 64], Am: [45, 57, 60, 64], C: [48, 55, 60, 64], Bm: [47, 59, 62, 66],
  F: [41, 57, 60, 65], Dm: [38, 57, 62, 65], Gm: [43, 58, 62, 67],
};

export const TUNES: readonly Tune[] = [
  {
    name: 'She Moved Through the Fair', kind: 'air', sharps: 'FC', home: 'A', pickup: 'ABc',
    parts: [{ twice: false, chords: 'D A A G A A G D D A A G D D A A D A A G A',
      bars: 'd2c2d2|e2e4|e4dB|G3AA2|A6|A4ef|g2a3e|f2e3c|d2c2d2|e6|e4ef|g2a3e|f2e3c|d2c2d2|e6|e3ABc|d2c2d2|e2e4|e4dB|G4A2|A6' }],
  },
  {
    name: 'The Maids of Mourne Shore', kind: 'air', sharps: 'FC', home: 'D', pickup: 'D2E2',
    parts: [
      { twice: true, chords: 'D A G D G A D D', bars: 'F4E2D2|E4F2A2|B8|A4d2A2|B4A2F2|E6D2|D8|D4D2E2' },
      { twice: false, chords: 'D G A D G G/A D D', bars: 'd4c2A2|B4d4|c6B2|A6A2|B4A2F2|B2c2d2e2|d8|d4D2E2' },
      { twice: false, chords: 'D A G D G A D D', bars: 'F4E2D2|E4F2A2|B8|A4d2A2|B4A2F2|E6D2|D8|D8' },
    ],
  },
  {
    name: 'Sí Bheag, Sí Mhór', kind: 'air', sharps: 'FC', home: 'D', pickup: 'de',
    parts: [
      { twice: false, chords: 'D D G D G A D D G D D D G A D D', bars: 'f3ed2|d3ed2|B4A2|F4A2|BABcd2|e4de|f4e2|d4f2|B4e2|A4d2|F4E2|D4f2|B4e2|A4dc|d6|d4de' },
      { twice: false, chords: 'D A G D A D Bm D D D G D G A D D', bars: 'f3ed2|edefa2|b4a2|f4ed|e4a2|f4e2|d4B2|A4BA|F4E2|D4f2|B4e2|A4a2|bagfed|e4dc|d6|d6' },
    ],
  },
  {
    name: "Una's Boat", kind: 'air', sharps: 'FC', home: 'Em', pickup: 'B2',
    parts: [
      { twice: false, chords: 'Em Em G D Em A Em Em', bars: 'e4f2|g3fe2|d4B2|A4Bd|e4dB|A2G2F2|E6|E4B2' },
      { twice: false, chords: 'Em G A D Em Bm Em Em', bars: 'e4f2|g2a2b2|a3ge2|d4Bd|e3fg2|f2d2B2|e6|e6' },
    ],
  },
  {
    name: 'The Five Pots', kind: 'row', sharps: 'FC', home: 'D',
    parts: [
      { twice: true, chords: 'D D G D D D A D', bars: 'd3A2F|A3F2A|B2cd2B|A6|d3A2F|A3F2D|E2FG2E|D4FA' },
      { twice: true, chords: 'D Bm G A D G D/A D', bars: 'f3e2d|f3e2d|g2fe2d|e4Bc|f3e2d|B2cd2B|A2FG2E|D6' },
    ],
  },
  {
    name: 'The Swallowtail', kind: 'jig', sharps: 'FC', home: 'Em',
    parts: [
      { twice: true, chords: 'Em Em D D Em Em D Em', bars: 'GEEBEE|GEEBAG|FDDADD|dcdAGF|GEEBEE|GEEB2c|dcdAGF|GEEE3' },
      { twice: true, chords: 'Em Em Em D Em Em D Em', bars: 'Bcde2f|e2fedB|Bcde2f|edBd2B|Bcde2f|e2fedB|dcdAGF|GEEE3' },
    ],
  },
  {
    name: 'The Kesh', kind: 'jig', sharps: 'F', home: 'G',
    parts: [
      { twice: true, chords: 'G D G Em/D G D G D/G', bars: 'G3GAB|A3ABd|eddgdd|edBdBA|G3GAB|A3ABd|eddgdB|AGFG2D' },
      { twice: true, chords: 'G C/G G D G C/G C/D G', bars: 'B3dBd|egedBG|B3dBG|A3AGA|B3dBd|egedBd|g3aga|bgfg2A' },
    ],
  },
  {
    name: 'The Irish Washerwoman', kind: 'jig', sharps: 'F', home: 'G',
    parts: [
      { twice: true, chords: 'G G Am Am G G Am/D G', bars: 'BGGDGG|BGBdcB|cAAEAA|cAcedc|BGGDGG|BGBdcB|cBcAdc|BGGG2d' },
      { twice: true, chords: 'G G D D C/G C/G Am/D G', bars: 'bggdgg|bgbbag|affdff|afaagf|eggdgg|cggB3|cBcAdc|BGGG2d' },
    ],
  },
  {
    name: 'The Lamp on the Strand', kind: 'jig', sharps: 'FC', home: 'D',
    parts: [
      { twice: true, chords: 'D G/D G/D A D G/D G/A D', bars: 'dAFDFA|BdBAFD|GBdFAd|edcBcA|dAFDFA|BdBAFA|BcdABc|d3d2A' },
      { twice: true, chords: 'D Em D A D Em D/A D', bars: 'f3fed|gfgefg|abaafd|edce2A|f3fed|gfgefg|afdBec|d3d2A' },
    ],
  },
  {
    name: 'Drowsy Maggie', kind: 'reel', sharps: 'FC', home: 'Em',
    parts: [
      { twice: true, chords: 'Em Em/D Em G/D Em Em/D Em G/D', bars: 'E2BEdEBE|E2BEAFDF|E2BEdEBE|BABcdAFD|E2BEdEBE|E2BEAFDF|E2BEdEBE|BABcdAFA' },
      { twice: true, chords: 'D/A D D/A G/D D/A D D/A G/D', bars: 'd2fdc2ec|defgafge|d2fdc2ec|BABcdAFA|d2fdc2ec|defgafge|afgefdec|BABcdAFD' },
    ],
  },
  {
    name: 'The Wind that Shakes the Barley', kind: 'reel', sharps: 'FC', home: 'D',
    parts: [
      { twice: true, chords: 'D G D Em/G D G D Em/G', bars: 'A2ABAFED|B2BAB2d2|A2ABAFED|gfedB2d2|A2ABAFED|B2BAB2d2|A2ABAFED|gfedBcde' },
      { twice: true, chords: 'D/G D/A D/G D/G D/G D/A D/G D/G', bars: 'f2fdg2ge|f2fdecBA|f2fdg2ge|afedBcde|f2fdg2ge|f2fdecBA|f2fdg2ge|afedB2d2' },
    ],
  },
  {
    name: 'Bosun Gone Ahead', kind: 'reel', sharps: 'FC', home: 'Bm',
    parts: [
      { twice: true, chords: 'Bm D Bm A Bm D G/A Bm', bars: 'B2FBdBFB|A2FAdAFA|B2FBdBcd|ecAcecAc|B2FBdBFB|A2FAdAFA|GBdBAcec|dBcAB2Bc' },
      { twice: true, chords: 'Bm D/A Bm A Bm D/A G/A Bm', bars: 'd2fdbdfd|dfafecAc|d2fdbdfd|e2cecAce|d2fdbdfd|dfafecAc|GBdBAcec|dBcAB2Bc' },
    ],
  },
  {
    name: 'The Harvest Home', kind: 'hornpipe', sharps: 'FC', home: 'D', pickup: 'FE',
    parts: [
      { twice: true, chords: 'D D A A D D A D', bars: 'DAFADAFA|dfeddcBA|eAfAgAfA|edcBAGFE|DAFADAFA|dfeddcBA|Acegfedc|d2d2d2FE' },
      { twice: true, chords: 'A A A A D D A D', bars: 'eAAAfAAA|gAAAfAAA|eAfAgAfA|edcBAGFE|DAFADAFA|dfeddcBA|Acegfedc|d2d2d2cd' },
    ],
  },
  {
    name: 'The Breeches Full of Stitches', kind: 'polka', sharps: 'F', home: 'G',
    parts: [
      { twice: true, chords: 'G D G Em G D G/Em D', bars: 'G3AB3G|A3GAB3|G3AB3G|A3GE3D|G3A(3B2A2G2|A3d(3d2B2A2|G3G(3G2E2D2|E3DD4' },
      { twice: false, chords: 'G Am G Em G C G Am/Em', bars: 'd3dd2B2|A3GAB3|d3dd3B|A3GE4|d3dd2B2|g3gg2e2|d3ed2B2|A3GGE3' },
      { twice: false, chords: 'G Am G Em G C G/D G', bars: 'd3dd2B2|A3GAB3|d3dd3B|A3GE4|d3dd2B2|g3gg2e2|d3d(3d2B2A2|G3EG4' },
    ],
  },
  {
    name: 'The South Wind', kind: 'air', sharps: 'F', home: 'G', pickup: 'dc',
    parts: [
      { twice: false, chords: 'G G D D G C G G G G D D G C G G', bars: 'B3AG2|B3cd2|A3BA2|A4dc|B3AG2|E3DE2|G3AG2|G4dc|B3AG2|B3cd2|A3BA2|A4dc|B3AG2|E3DE2|G3AG2|G4ef' },
      { twice: false, chords: 'C C G G G G D D C C G G G D G G', bars: 'g3ag2|g3fe2|d3ed2|d4c2|B3AG2|B3cd2|A3BA2|A4ef|g3ag2|g3fe2|d3ed2|d4c2|B3AG2|Ac3F2|G3AG2|G6' },
    ],
  },
  {
    name: 'Planxty Irwin', kind: 'air', sharps: 'F', home: 'G', pickup: 'GBB',
    parts: [
      { twice: false, chords: 'Am G G G Am G C/D G', bars: 'ABcdee|dBGABd|d2BGAG|G3GBB|ABcdee|dBGABd|edBGAG|G3dde' },
      { twice: false, chords: 'C G G D Am G C/D G', bars: 'e2g2ed|Bdd2ef|B2cBAG|A3BcB|ABcdee|dBGABd|edBGAG|G6' },
    ],
  },
  {
    name: "The Connaughtman's Rambles", kind: 'jig', sharps: 'FC', home: 'D',
    parts: [
      { twice: true, chords: 'D D/G D Bm D D/G G/A Bm', bars: 'FAAdAA|BAAdAG|FAAdfe|dBBBAG|FAAdAA|BAAdef|gfedfe|dBBB3' },
      { twice: true, chords: 'Bm A Bm A Bm D G/A Bm', bars: 'fbbfaf|fedede|fbbfaf|fede3|fbbfaf|feddef|gfedfe|dBBB3' },
    ],
  },
  {
    name: 'Saddle the Pony', kind: 'jig', sharps: 'F', home: 'G',
    parts: [
      { twice: true, chords: 'G D/G G D G D/G Em/D G', bars: 'GBAG2B|defgdB|GBAG2B|AFDAFD|GBAG2B|defgfg|egedBA|BGGG2D' },
      { twice: true, chords: 'Em D/G Em D Em D/G Em/D G', bars: 'efeedB|defgfg|efeedB|dBAABd|efeedB|defgfg|egedBA|BGGG2d' },
    ],
  },
  {
    name: 'Haste to the Wedding', kind: 'jig', sharps: 'FC', home: 'D',
    parts: [
      { twice: true, chords: 'D G D A D G D/A D', bars: 'AFAAgf|edefdB|AFAAGF|GFGEFG|AFAAgf|edefdB|AFAfaf|dedd2B' },
      { twice: true, chords: 'D G D A D G D/A D', bars: 'afaafa|bgbbgb|afaagf|gfgefg|a3f3|edefdB|AFAfaf|dedd2B' },
    ],
  },
  {
    name: 'The Top of Cork Road', kind: 'jig', sharps: 'FC', home: 'D',
    parts: [
      { twice: true, chords: 'D G/A D D/A D G/A D/A D', bars: 'dAFDFA|BedcBA|dcdefg|fdfece|dAFDFA|BedcBA|dcdefg|fddd2A' },
      { twice: true, chords: 'D A D/G A G D D/A D', bars: 'fdffga|ecdefg|dcdfed|cAAA2c|BGBBcd|AFAABc|dcdefg|fddd2e' },
    ],
  },
  {
    name: 'The Rakes of Kildare', kind: 'jig', sharps: 'F', home: 'Am',
    parts: [
      { twice: true, chords: 'Am G Am G Am G Em G/Am', bars: 'eAAeAA|BABGBd|eAAeAA|defgfg|eAAeAA|BABGBd|e3gdB|BAGA2d' },
      { twice: true, chords: 'Am G Am G Am G Em G/Am', bars: 'eaaaga|babged|eaaaga|bgfg3|eaaaga|babged|e3gdB|BAGA2d' },
    ],
  },
  {
    name: 'Garryowen', kind: 'jig', sharps: 'F', home: 'G',
    parts: [
      { twice: true, chords: 'G D/G C G G D/G C/D G', bars: 'gfedcB|d2cA2B|cBce2d|B3GBd|gfedcB|d2cA2B|cBce2F|G3G2D' },
      { twice: true, chords: 'G G C G G G Am/D G', bars: 'G2AB2c|d3B2d|e2dc2d|B3G2D|G2AB2c|d3g2g|fedcBA|G3G2D' },
    ],
  },
  {
    name: 'The Merry Blacksmith', kind: 'reel', sharps: 'FC', home: 'D',
    parts: [
      { twice: true, chords: 'D D D/G A D D D/A G/D', bars: 'd2dABAFA|ABdABAFA|ABdefded|Beedegfe|d2dABAFA|ABdABAFA|ABdefdec|dBAFD2FA' },
      { twice: true, chords: 'D D D/G A D D D/A G/D', bars: 'a2agf2fe|d2dABAFA|ABdefded|Beedegfe|a2agf2fe|d2dABAFA|ABdefdec|dBAFD2FA' },
    ],
  },
  {
    name: 'The Star of Munster', kind: 'reel', sharps: 'F', home: 'Am', pickup: 'ed',
    parts: [
      { twice: true, chords: 'Am/G Am/G Am Am/G Am/G Am/G Am G/Am', bars: 'c2AcB2GB|AGEFGEDF|EAABcBcd|eaafgfed|c2AcBAGB|AGEFGEDF|EAABcded|cABGA2ed' },
      { twice: true, chords: 'Am Am G Em/G Am Am G/Am Em/G', bars: 'eaabageg|agbgagef|gfgagfef|geafgfed|eaabageg|agbgagef|g2gea2af|b2bagfed' },
    ],
  },
  {
    name: "Miss McLeod's", kind: 'reel', sharps: 'F', home: 'G',
    parts: [
      { twice: true, chords: 'G G G Am/D G G C/G G/D', bars: 'G2BGdGBG|B2BABcBA|G2BGdGBG|A2AGAcBA|G2BGdGBG|B2BAB2d2|efedBdef|gedBAcBA' },
      { twice: true, chords: 'G G G D G G C/G G/D', bars: 'G2gfedeg|B2BABcBA|G2gfedeg|agfedcBA|G2gfedeg|B2BAB2d2|efedBdef|gedBAcBA' },
    ],
  },
  {
    name: 'The Boys of Bluehill', kind: 'hornpipe', sharps: 'FC', home: 'D', pickup: 'dB',
    parts: [
      { twice: true, chords: 'G/D G/A D/A G/D G/D G/A D/A D', bars: 'BAFADAFA|BA(3Bcde2de|fagfegfe|dfedB2dB|BAFADAFA|BA(3Bcde2de|faafegfe|d2d2d2dB' },
      { twice: true, chords: 'D G D/A G/D G/D G/A D/A D', bars: 'afdfa2gf|efgab2ag|fagfegfe|dfedB2dB|BAFADAFA|BA(3Bcde2de|faafegfe|d2d2d2fg' },
    ],
  },
  {
    name: 'Off to California', kind: 'hornpipe', sharps: 'F', home: 'G', pickup: '(3DEF',
    parts: [
      { twice: true, chords: 'G/D G/C G/Em Am/C G/D G/C G/Em D/G', bars: 'GFGBAGED|GBdge2(3def|gfgdedBG|ABAGE2(3DEF|GFGBAGED|GBdge2(3def|gfgdedBG|(3ABAGFG2(3DEF' },
      { twice: true, chords: 'Em/D C/G G/Em Am/C G/D G/C G/Em D/G', bars: 'gfegfedf|edefedBd|gfgdedBG|ABAGE2(3DEF|GFGBAGED|GBdge2(3def|gfgdedBG|(3ABAGFG2(3def' },
    ],
  },
  {
    name: 'The Rakes of Mallow', kind: 'polka', sharps: 'F', home: 'G',
    parts: [
      { twice: true, chords: 'G G D D G G Am/D G', bars: 'G2B2G2B2|G2B2cBAG|F2A2F2A2|F2A2dcBA|G2B2G2B2|G2B2d4|cBAGFGAc|B2G2G4' },
      { twice: true, chords: 'G G G D G G Am/D G', bars: 'g2fed2c2|B2c2d4|g2fed2c2|B2c2A4|g2fed2c2|B2c2d4|cBAGFGAc|B2G2G4' },
    ],
  },
  {
    name: 'The Rose Tree', kind: 'polka', sharps: 'FC', home: 'D',
    parts: [
      { twice: true, chords: 'D D/A D A/D D D/A D A/D', bars: 'dBAFA2AB|d2(3efgfeef|dBAFA2AB|d2(3edefdd2|dBAFA2AB|d2(3efgfeef|dBAFA2AB|d2(3edefdd2' },
      { twice: true, chords: 'D G/A D A/D D G/A D A/D', bars: 'fddfa2gf|gabageef|dBAFA2AB|d2(3edefdd2|fddfa2gf|gabageef|dBAFA2AB|d2(3edefdd2' },
    ],
  },
  {
    name: 'The Wexford Carol', kind: 'air', sharps: 'F', home: 'G', pickup: 'D', kept: true,
    parts: [
      { twice: false, chords: 'G G C/G F G G C/G G', bars: 'GG/F/G3A|Bcd3d|cBGD2E|=FG=F3D|GG/F/G3A|Bcd3B|cdBG2A|GFG3G' },
      { twice: false, chords: 'Dm Gm Gm F G G C/G G', bars: 'G=fdc2A|_Bc_B3d/c/|_BAGD2E|=FG=F3D|GG/F/G3A|Bcd3B|cdBG2A|GFG4' },
    ],
  },
  {
    name: 'Christmas Eve', kind: 'hornpipe', sharps: 'F', home: 'G', pickup: 'BA', kept: true,
    parts: [
      { twice: false, chords: 'G D G Em G G/C G/D G', bars: 'G3ED2EG|A2A2Bdge|d3cBAGA|B2E2E2BA|GEDEG2GA|B2d2efge|d2B2A2GA|B2G2G2BA' },
      { twice: false, chords: 'G D G Em G G/C G/D G', bars: 'G3ED2EG|A2A2Bdge|d3cBAGA|B2E2E2BA|GEDEG2GA|B2d2efge|d2B2A2GA|B2G2G2Bc' },
      { twice: false, chords: 'G G/D G/Bm Am G D G/D G', bars: 'd3cBAGA|B2d2egfa|g3ed3B|A2E2EcBA|G3ED2EG|A2A2Bdge|d3cBAGA|B2G2G2Bc' },
      { twice: false, chords: 'G G/D G/Bm Am G D G/D G', bars: 'd3cBAGA|B2d2egfa|g3ed3B|A2E2EcBA|G3ED2EG|A2A2Bdge|d3cBAGA|B2G2G2BA' },
    ],
  },
  {
    name: 'Apples in Winter', kind: 'jig', sharps: 'F', home: 'Em', pickup: 'd/c/',
    parts: [
      { twice: false, chords: 'Em Em/D D G/D Em G D Em', bars: 'BEEdEE|BAGFEF|DEDFDF|ABcded|BEEBAB|defgfe|fdBAdF|FEEE2d/c/' },
      { twice: false, chords: 'Em Em/D D G/D Em G D Em', bars: 'BEEdEE|BAGFEF|DEDFDF|ABcded|BEEBAB|defgfe|fdBAdF|FEEE2B' },
      { twice: false, chords: 'Em G/D D D Em Em G/D Em', bars: 'efeedB|e/f/gefdB|deddAF|DFAdef|efeedB|edeg2a|bgbafa|geee2B' },
      { twice: false, chords: 'Em G/D D D Em G D Em', bars: 'efeedB|e/f/gefdB|deddAF|DFAdef|edBdef|gbagfe|fdBAdF|FEEE2d/c/' },
    ],
  },
  {
    // It goes round for ever, as it would from door to door. The last line, which lets it stop, is ours.
    name: 'Hunt the Wren', kind: 'jig', sharps: 'FC', home: 'D', pickup: 'A', kept: true,
    parts: [
      { twice: true, chords: 'D D D/A D/A D D G D/A', bars: 'd2dd2d|AFDDFA|d2deee|f3/e/dcBA|d2dd2d|AFDFGA|B2BB2B|AGFE2A' },
      { twice: true, chords: 'A A/D G D/A A D G D/A', bars: 'e2ee2e|gfefga|b2bb2b|agfe3|e2ee2e|gfafga|b2bb2b|agfe2A' },
      { twice: false, chords: 'D D D/A D/A D D G D', bars: 'd2dd2d|AFDDFA|d2deee|f3/e/dcBA|d2dd2d|AFDFGA|B2BB2B|d6' },
    ],
  },
  // ---- The fiddle's own, as they have it in Donegal ----
  {
    name: 'Moneymusk', kind: 'highland', sharps: 'F', home: 'G', pickup: 'e', fiddle: true,
    parts: [
      { twice: true, chords: 'G/C G/Am G D/G', bars: 'd/G3/B3/G/d3/G/c3/e/|d/G3/B3/G/(3ABAce|d/G3/B3/G/(3Bcdd3/g/|e3/c/A3/d/B/G3/Ge' },
      { twice: true, chords: 'G G/D C/G D/G', bars: 'g2d3/g/B3/g/d3/f/|g3/d/c3/g/B3/g/A3/f/|g3/d/e3/g/d3/g/B3/g/|e3/c/A3/d/B/G3/Gf' },
    ],
  },
  {
    name: 'Green Grow the Rushes O', kind: 'highland', sharps: 'F', home: 'G', fiddle: true,
    parts: [
      { twice: true, chords: 'G Am C/G D/G', bars: 'G3/G/G3/A/B3/G/G2|A3/B/c3/d/e3/A/A3/B/|c2e3/c/B2d3/B/|A3/c/B3/A/G3/E/D2' },
      { twice: true, chords: 'G Am/D G D/G', bars: 'g3/f/g3/a/g3/e/d2|e/a3/a3/b/a3/g/e3/f/|g3/f/g3/a/g3/e/d3/B/|A3/c/B3/A/G3/E/D2' },
    ],
  },
  {
    name: 'The Keel Row', kind: 'barndance', sharps: 'F', home: 'G', pickup: 'dc', fiddle: true,
    parts: [
      { twice: true, chords: 'G/C G/D G/C D/G', bars: 'B2GBc2Ac|B2GBAFD2|B2GBc2Ac|BGAFG2dc' },
      { twice: true, chords: 'G/C G/D G/C D/G', bars: 'Bddge2dc|BAGBAFD2|Bddge2dc|BGAFG2dc' },
    ],
  },
  {
    name: "Niel Gow's Lament for the Death of His Second Wife", kind: 'air', sharps: 'FC', home: 'D', pickup: 'D/B,/', fiddle: true,
    parts: [
      { twice: true, chords: 'D/Bm A/G D/A Bm/G D/Bm A/G D/G A/D', bars: 'A,3/B,/DD3/E/D|EFAB2d|A3/F/DE3/D/E|FDB,B,2D/B,/|A,3/B,/DD3/E/D|EFAd2c/B/|A3/F/DB,2A,|B,/D3/DD2D/B,/' },
      { twice: false, chords: 'D/A G/D A/Bm Bm/G D/A G/D A/Bm A/D', bars: 'd3/f/decA|B/A/B/c/dB/A/G/F/E/D/|E3/D/EF3/E/D|FDB,B,2(3A/B/c/|d3/f/decA|B/A/B/c/dB/A/G/F/E/D/|E3/D/EFDB,|A,/D3/DD2(3A/B/c/' },
      { twice: false, chords: 'D/A G/D D/Bm Em/A D/Bm A/G D/G A/D', bars: 'd3/f/decA|B/A/B/c/dB/A/G/F/E/D/|F/D/A/F/d/A/B/A/G/F/E/D/|FEEE2D/B,/|A,B,DD3/E/D|EFAd2c/B/|A3/F/DB,2A,|B,D3/D/D3' },
    ],
  },
];

interface Step { at: number; midi: number; length: number }

/** Read one stretch of notation. Lengths are in the tune's smallest written unit. */
export function read(text: string, sharps: string): Step[] {
  const out: Step[] = [];
  let at = 0, inThree = 0;
  for (const m of text.matchAll(/\(3|([=_^]?)([A-Ga-gz])([',]?)(\d*)(\/?)/g)) {
    if (m[0] === '(3') { inThree = 3; continue; }
    const letter = m[2]!, sign = m[1], upper = letter.toUpperCase();
    const length = Number(m[4] || 1) * (m[5] ? 0.5 : 1) * (inThree-- > 0 ? 2 / 3 : 1);
    if (letter !== 'z') out.push({ at, length, midi: { C: 60, D: 62, E: 64, F: 65, G: 67, A: 69, B: 71 }[upper]! + (sign ? { '=': 0, _: -1, '^': 1 }[sign]! : sharps.includes(upper) ? 1 : 0) + (letter === upper ? 0 : 12) + (m[3] === ',' ? -12 : m[3] ? 12 : 0) });
    at += length;
  }
  return out;
}

/** Units in a bar, units in a beat, and units a minute at an easy pace. */
export const TIME: Record<Kind, { bar: number; beat: number; pace: number }> = {
  air: { bar: 6, beat: 2, pace: 132 }, jig: { bar: 6, beat: 3, pace: 324 }, reel: { bar: 8, beat: 4, pace: 376 }, hornpipe: { bar: 8, beat: 2, pace: 296 }, polka: { bar: 8, beat: 4, pace: 500 },
  // Danced on the spot, so neither is in any hurry.
  highland: { bar: 8, beat: 2, pace: 268 }, barndance: { bar: 8, beat: 2, pace: 290 },
  // A pull every 1.9 seconds.
  row: { bar: 6, beat: 3, pace: 189 },
};

/** The lilt: where a moment written on the grid really falls. */
export function lilt(kind: Kind, u: number) {
  const k = Math.floor(u + 1e-6), f = u - k;
  const place = (n: number) => {
    if (kind === 'jig') { const g = Math.floor(n / 3) * 3; return g + [0, 1.17, 1.96][n - g]!; }
    if (kind === 'reel') return n + (n % 2 ? 0.1 : 0);
    // The long and the short of a highland are written down. This is only the bow leaning on them.
    if (kind === 'highland') return n + (n % 2 ? 0.12 : 0);
    if (kind === 'barndance') return n + (n % 2 ? 0.3 : 0);
    if (kind === 'hornpipe') return n + (n % 2 ? 0.27 : 0);
    return n;
  };
  return place(k) + (place(k + 1) - place(k)) * f;
}

/** The note a finger up, or a finger down, in this key. */
const neighbour = (midi: number, sharps: string, by: 1 | -1) => {
  const scale = [sharps.includes('C') ? 1 : 0, 2, 4, 6, 7, 9, 11];
  let n = midi + by;
  while (!scale.includes(((n % 12) + 12) % 12)) n += by;
  return n;
};

export interface Band {
  /** Who has the tune, in the order they come in. */
  melody: readonly Instrument[];
  strings: boolean;
  drum: boolean;
  drones: boolean;
  harp: boolean;
  reeds: boolean;
}

const OCTAVE: Partial<Record<Instrument, number>> = { tin: 12 };
const VOICE: Partial<Record<Instrument, number>> = { tin: 0.72, flute: 0.8, fiddle: 0.82, pipes: 0.74, concertina: 0.7, harp: 0.9 };

/** The notes of a beat, counted from it, that start a new bow or a new tongue. Everything else is slurred. */
const STROKES: Partial<Record<Instrument, readonly (readonly number[])[]>> = {
  fiddle: [[0], [0, 2], [0, 1], [1], [0, 1, 2], [0, 1, 3], [2]],
  flute: [[], [0], [], [2]],
  tin: [[0], [0, 2], [], [1], [0, 1]],
  pipes: [[], [], [], [0], [1, 2]],
  concertina: [[0], [0, 2], [1]],
};

/** Second time round, a step where there was a jump. Everybody at the table hears it coming. */
function varied(steps: Step[], sharps: string, rng: Rng) {
  return steps.flatMap((s, i) => {
    const next = steps[i + 1];
    if (!next || s.length !== 2 || rng() > 0.3) return [s];
    const by = next.midi > s.midi ? 1 : -1, between = neighbour(s.midi, sharps, by);
    if (next.midi === s.midi || neighbour(between, sharps, by) !== next.midi) return [s];
    return [{ ...s, length: 1 }, { at: s.at + 1, length: 1, midi: between }];
  });
}

/** The open string of a fiddle that lies next to this note, if it is one of the chord's. */
function beside(midi: number, chord?: readonly number[]) {
  if (!chord) return undefined;
  for (const string of [55, 62, 69, 76]) {
    const gap = Math.abs(midi - string);
    if (gap >= 3 && gap <= 9 && gap !== 6 && chord.some((c) => (c - string) % 12 === 0)) return string;
  }
  return undefined;
}

type Hit = readonly [unit: number, stick: number, loud: number];
/** What the drum settles into. 1 is down on the skin, 2 is up near the rim. The plain ones come first. */
const GROOVES: Record<Kind, readonly (readonly Hit[])[]> = {
  air: [[]],
  row: [[[0, 1, 0.85], [3, 2, 0.4], [5, 2, 0.24]]],
  jig: [
    [[0, 1, 0.8], [1, 2, 0.24], [2, 2, 0.42], [3, 1, 0.6], [4, 2, 0.22], [5, 2, 0.44]],
    [[0, 1, 0.8], [2, 2, 0.46], [3, 2, 0.5], [4, 2, 0.2], [5, 1, 0.45]],
    [[0, 1, 0.84], [1, 2, 0.3], [1.5, 2, 0.2], [2, 2, 0.44], [3, 1, 0.6], [4, 2, 0.32], [4.5, 2, 0.22], [5, 2, 0.46]],
    [[0, 1, 0.84], [1, 1, 0.34], [2, 2, 0.5], [4, 2, 0.42], [5, 2, 0.5]],
  ],
  reel: [
    [[0, 1, 0.8], [2, 2, 0.5], [3, 2, 0.24], [4, 1, 0.52], [5, 2, 0.2], [6, 2, 0.56], [7, 2, 0.26]],
    [[0, 1, 0.82], [2, 2, 0.32], [3, 1, 0.46], [4, 2, 0.5], [6, 1, 0.5], [7, 2, 0.3]],
    [[0, 1, 0.84], [1, 2, 0.24], [2, 2, 0.5], [2.5, 2, 0.2], [3, 2, 0.28], [4, 1, 0.54], [5, 2, 0.26], [6, 2, 0.56], [6.5, 2, 0.24], [7, 2, 0.32]],
    [[0, 1, 0.84], [3, 1, 0.5], [6, 1, 0.56], [7, 2, 0.34]],
  ],
  hornpipe: [
    [[0, 1, 0.78], [2, 2, 0.5], [3, 2, 0.26], [4, 1, 0.54], [6, 2, 0.52], [7, 2, 0.28]],
    [[0, 1, 0.78], [1, 2, 0.24], [2, 2, 0.5], [4, 1, 0.54], [5, 2, 0.26], [6, 1, 0.42]],
  ],
  highland: [
    [[0, 1, 0.8], [2, 2, 0.42], [3.5, 2, 0.24], [4, 1, 0.6], [6, 2, 0.46], [7.5, 2, 0.26]],
    [[0, 1, 0.8], [1.5, 2, 0.24], [2, 1, 0.44], [4, 1, 0.6], [5.5, 2, 0.26], [6, 2, 0.5]],
  ],
  barndance: [
    [[0, 1, 0.78], [2, 2, 0.46], [3, 2, 0.24], [4, 1, 0.56], [5, 1, 0.4], [6, 1, 0.5]],
    [[0, 1, 0.78], [1, 2, 0.24], [2, 2, 0.46], [4, 1, 0.56], [6, 2, 0.5], [7, 2, 0.26]],
  ],
  polka: [
    [[0, 1, 0.72], [2, 2, 0.5], [3, 2, 0.22], [4, 1, 0.6], [6, 2, 0.54], [7, 2, 0.24]],
    [[0, 1, 0.74], [2, 2, 0.54], [4, 1, 0.56], [5, 2, 0.24], [6, 2, 0.56], [7, 2, 0.28]],
  ],
};

export interface SetPlan { band: Band; times: number; /** 1 is an easy pace. */ pace?: number; plain?: boolean; /** Everybody in within the first tune's first turn, for somebody who has only just sat down. */ quick?: boolean; /** Somebody else has the drum: everyone else plays all through, and whoever listens decides who is heard. */ guest?: boolean }

/** One tune into another, the way a set goes. `plain` leaves out every ornament, for checking the notes. */
export function playSet(tunes: readonly Tune[], plan: SetPlan, rng: Rng): Piece {
  const { band, times, plain = false, guest = false, quick = false } = plan;
  const { kind } = tunes[0]!;
  const time = TIME[kind];
  const air = kind === 'air';
  // One written unit is one beat of the piece. A polka is written in sixteenths, everything else in eighths.
  const bpm = time.pace * (plan.pace ?? 1);
  const second = bpm / 60;
  const notes: Note[] = [];
  const titles: { at: number; name: string; home: number }[] = [];
  const put = (part: Instrument, midi: number, at: number, length: number, force: number, more?: Partial<Note>) => { notes.push({ part, midi, at, length, force, ...more }); };

  const pulses: { at: number; bar: number; beat: number; strength: number; playing: Instrument[] }[] = [];
  let bar = 0;
  /** Bars of tune gone by. */
  let sung = 0;
  let now = 0;
  if (!air && band.drum && !plain) { for (let k = 0; k < 4; k++) put('bodhran', k ? 2 : 1, k * (time.beat / 2), 1, 0.3 + 0.1 * k); now = time.beat * 2; for (const beat of [0, 1]) pulses.push({ at: beat * time.beat, bar: 0, beat, strength: beat ? 0.5 : 0.8, playing: [] }); bar = 1; }

  if (guest) {
    // The stick on the rim, two bars of it, so that she knows when.
    for (let k = 0; k < 4; k++) { const at = (k * time.bar) / 2; put('bodhran', 3, at, 1, 0.75); pulses.push({ at, bar: 0, beat: k % 2, strength: k % 2 ? 0.6 : 0.9, playing: [] }); }
    now = time.bar * 2; bar = 1;
  }

  /** How each of them leans, early or late, all evening. Nobody is exactly together. */
  const leans = new Map<Instrument, number>();
  /** What each of them played last. */
  const lastly = new Map<Instrument, { midi: number; end: number }>();

  interface Saying { steps: readonly Step[]; start: number; stretch: number; sharps: string; force: number; chord?: (u: number) => readonly number[]; /** Semitones below where it is written. */ down?: number; /** The end of a line, where whoever is blowing fills their lungs. */ breath?: boolean }
  /** A player's own way through a stretch of tune. */
  const say = (part: Instrument, { steps, start, stretch, sharps, force, chord, breath, down = 0 }: Saying) => {
    const up = (OCTAVE[part] ?? 0) - down;
    if (!leans.has(part)) leans.set(part, plain ? 0 : (rng() * 0.02 - 0.006) * second);
    const lag = leans.get(part)!;
    const grace = Math.min(0.32, 0.036 * second), voice = (VOICE[part] ?? 0.8) * force;
    const line = part !== 'harp';
    const strokes = STROKES[part];
    // Which notes of each beat start a new bow, or a new tongue. It changes from beat to beat, as it does in anybody's hands.
    let beat = -1, stroke: readonly number[] = [];
    steps.forEach((s, i) => {
      const at = start + lilt(kind, s.at) * stretch + lag + (plain || s.at === 0 ? 0 : (rng() - 0.5) * 0.007 * second);
      let end = start + lilt(kind, s.at + s.length) * stretch + lag;
      const strong = s.at % time.beat === 0;
      const back = kind === 'reel' && s.at % 4 === 2;
      const f = voice * (s.at === 0 ? 1.06 : strong ? 1 : back ? 0.97 : 0.85);
      const m = s.midi + up;
      const cut = neighbour(m, sharps, 1), tap = neighbour(m, sharps, -1);
      const before = lastly.get(part);
      const follows = !!before && Math.abs(before.end - at) < 0.12 * second;
      const same = follows && before.midi === m;
      if (breath && !plain && i === steps.length - 1 && (part === 'flute' || part === 'tin')) end -= Math.min((end - at) * 0.45, 0.17 * second);
      lastly.set(part, { midi: m, end });
      const length = end - at;
      if (!line) { put(part, m, at, plain ? length : length + 1.5, f); return; }
      if (plain) { put(part, m, at, length, f, { line }); return; }

      const group = Math.floor(s.at / time.beat + 1e-6);
      if (group !== beat) { beat = group; stroke = strokes ? strokes[Math.floor(rng() * strokes.length)]! : []; }
      const place = Math.round(s.at - group * time.beat);
      const join = follows && !(stroke.includes(place) || (air && s.at === 0 && part !== 'pipes'));
      const sing = (midi: number, from: number, len: number, loud: number, more?: Partial<Note>) => { put(part, midi, from, len, loud, { line, ...more }); };

      const long = air ? s.length >= 4 : s.length >= 3;
      if (long && !air && rng() < 0.85) {
        // A roll: the note, a flick above, the note, a flick below, the note. All in the time of the one, and all in one breath.
        const third = length / 3;
        sing(m, at, third, f, { join });
        sing(cut, at + third, grace, f * 0.8, { join: true });
        sing(m, at + third + grace, third - grace, f * 0.94, { join: true });
        sing(tap, at + 2 * third, grace, f * 0.72, { join: true });
        sing(m, at + 2 * third + grace, third - grace, f * 0.98, { join: true });
      } else if (long && !air && part === 'fiddle' && s.length < 3.5) {
        // Or the bow shivers instead.
        sing(m, at, length * 0.5, f, { join }); sing(m, at + length * 0.5, length * 0.24, f * 0.8); sing(m, at + length * 0.75, length * 0.25, f * 0.88);
      } else if (kind !== 'air' && kind !== 'polka' && s.length === 2 && strong && (part === 'fiddle' || part === 'pipes') && rng() < (kind === 'highland' && part === 'fiddle' ? 0.55 : 0.3)) {
        for (let k = 0; k < 3; k++) sing(m, at + (length * k) / 3, length / 3, f * (k ? 0.82 : 1), { join: !k && join });
      } else if (same || (strong && s.length >= (air ? 2 : 1) && rng() < (air ? 0.3 : 0.26))) {
        // A cut, which is how you say the same note twice without stopping.
        const flick = grace * (air ? 1.3 : 1);
        sing(cut, at, flick, f * 0.78, { join });
        sing(m, at + flick, length - flick, f, { join: true });
      } else {
        const slides = part !== 'concertina' && (air ? s.length >= 3 && rng() < 0.55 : strong && s.length >= 2 && rng() < 0.3);
        // The string beside it, where it belongs to the chord.
        const open = part === 'fiddle' && !join && (strong || back) && rng() < (air ? 0.3 : 0.36) ? beside(m, chord?.(s.at)) : undefined;
        sing(m, at, length, f, { join, slide: slides ? -1.1 : undefined, open });
      }
      if (air && s.length >= 6 && part !== 'concertina' && rng() < 0.6) { const from = at + length * 0.55; sing(cut, from, grace, f * 0.75, { join: true }); sing(m, from + grace, length * 0.45 - grace, f * 0.92, { join: true }); }
    });
  };

  /** Everybody who hasn't got the tune. They settle into something for four bars, then into something else. */
  const back = (chords: string, sharps: string, bars: number, start: (bar: number) => number, stretch: (bar: number) => number, full: number) => {
    const names = chords.split(' ');
    const width = time.bar;
    const pick = <T>(list: readonly T[]) => list[Math.min(list.length - 1, Math.floor(rng() * (full > 0.6 ? list.length : 2)))]!;
    let hand = 0, groove: readonly Hit[] = [];
    for (let b = 0; b < bars; b++) {
      const [one, two = one] = names[b]!.split('/') as [Chord, Chord?];
      const x = start(b), k = stretch(b);
      const spot = (u: number) => x + lilt(kind, u) * k;
      const half = width / 2;
      const halves = [CHORDS[one], CHORDS[two]] as const;
      if (b % 4 === 0) { hand = pick([0, 0, 1, 2]); groove = pick(GROOVES[kind]); }
      const turning = b % 4 === 3;
      if (band.strings && full > 0.2) {
        // Bass on the beat, the rest of the chord brushed after it.
        const brush = (u: number, c: (typeof halves)[number], force: number) => c.slice(1).forEach((n, i) => put('bouzouki', n - (i === 2 ? 12 : 0), spot(u) + i * 0.012 * second, 1.7, force * full * (0.9 + 0.2 * rng())));
        const [p, q] = halves;
        if (air) { put('bouzouki', p[0], x, 5, 0.5 * full); put('bouzouki', p[2]!, spot(2), 4, 0.34 * full); put('bouzouki', p[3]!, spot(4), 3, 0.32 * full); }
        else if (hand === 2 && !turning) {
          // Let it ring.
          put('bouzouki', p[0], x, width * 0.95, 0.7 * full); p.slice(1).forEach((n, i) => put('bouzouki', n, x + (0.02 + i * 0.016) * second, width * 0.9, 0.42 * full));
          if (two !== one) { put('bouzouki', q[0], spot(half), half, 0.6 * full); brush(half + 0.05, q, 0.36); }
        } else if (width === 6) {
          put('bouzouki', p[0], x, 2.6, 0.72 * full); if (hand && rng() < 0.7) brush(1, p, 0.24); brush(2, p, 0.4);
          put('bouzouki', q[0] + (two === one ? 7 : 0), spot(3), 2.4, 0.6 * full); if (hand && rng() < 0.7) brush(4, q, 0.24); if (!turning) brush(5, q, 0.42);
        } else if (hand) {
          // Against the beat, the way they do in Clare.
          put('bouzouki', p[0], x, 2.6, 0.72 * full); brush(3, p, 0.44); if (rng() < 0.5) brush(5, q, 0.26); if (two !== one) put('bouzouki', q[0], spot(4), 2, 0.56 * full); if (!turning) brush(6, q, 0.5);
        } else { put('bouzouki', p[0], x, 2, 0.72 * full); brush(2, p, 0.46); if (kind === 'reel' && rng() < 0.6) brush(3, p, 0.28); put('bouzouki', q[0] + (two === one ? 7 : 0), spot(4), 2, 0.6 * full); if (!turning) brush(6, q, 0.48); if (!turning && rng() < 0.4) brush(7, q, 0.28); }
        const to = names[b + 1]?.split('/')[0] as Chord | undefined;
        // The end of a line walks into the next one.
        if (turning && !air) { const aim = to ? CHORDS[to][0] : q[0]; const from = neighbour(aim, sharps, rng() < 0.6 ? -1 : 1); if (from >= 38) put('bouzouki', from, spot(width === 6 ? 5 : 6), 1.6, 0.56 * full); else brush(width === 6 ? 5 : 6, q, 0.44); }
      }
      if (band.harp && (air || full > 0.55)) {
        const steps = air ? [0, 1, 2, 3, 4, 5] : width === 6 ? [0, 2, 3, 5] : [0, 3, 4, 6];
        steps.forEach((u, i) => { const c = u < half ? halves[0] : halves[1]; const ladder = [c[0], c[1]!, c[2]!, c[3]!, c[1]! + 12, c[2]! + 12]; if (i === 0 || rng() < 0.85) put('harp', ladder[air ? i : [0, 3, 2, 4][i]!]!, spot((u * width) / (air ? 6 : width)), air ? 5 : 2.4, (i ? 0.36 : 0.5) * (air ? 1 : full)); });
      }
      if (band.reeds && b % 2 === 0) { const c = halves[0]; put('concertina', c[2]!, x, width * k * 1.9, 0.2 + 0.08 * full); if (names[b]!.split('/')[0] === names[b + 1]?.split('/')[0]) put('concertina', c[1]!, x, width * k * 1.9, 0.18 + 0.06 * full); }
      if (band.drum && !air && full > 0.2) {
        // The hand behind the skin pushes in as the second line climbs, and lets go at the top.
        const push = b % 8 === 6 ? 2 : b % 8 === 7 ? 4 : 0;
        for (const [u, stick, loud] of groove) if (loud > 0.4 || rng() < 0.45 + 0.5 * full) put('bodhran', b % 8 > 5 && stick === 2 && rng() < 0.22 ? 3 : stick, spot(u), 1, loud * (0.55 + 0.45 * full) * (0.88 + 0.24 * rng()), push ? { slide: push + u / width } : undefined);
        if (b === bars - 1) for (let i = 0; i < 6; i++) put('bodhran', 2, spot(width - 3 + i / 2), 1, 0.2 + 0.06 * i, { slide: 2 + i * 0.5 });
      }
    }
  };

  tunes.forEach((tune, which) => {
    titles.push({ at: now, name: tune.name, home: CHORDS[tune.home][0] });
    if (tune.pickup) {
      const steps = read(tune.pickup, tune.sharps);
      const long = steps[steps.length - 1]!.at + steps[steps.length - 1]!.length;
      if (which === 0) { say(band.melody[0]!, { steps, start: guest ? now - long : now, stretch: 1, sharps: tune.sharps, force: 0.86 }); if (!guest) now += long; }
    }
    // A drone belongs to one note, so it only sounds under tunes that live there.
    const droning = band.drones && tune.home === 'D';
    for (let pass = 0; pass < times; pass++) {
      tune.parts.forEach((part, p) => {
        for (let again = 0; again < (part.twice ? 2 : 1); again++) {
          const bars = part.bars.split('|');
          // An air is not in a hurry: it waits at the end of every line.
          const width = air ? widthOf(part.bars, tune.sharps) : time.bar;
          const starts: number[] = [], stretches: number[] = [];
          bars.forEach((_, b) => { const k = plain || !air ? 1 : b % 4 === 3 ? 1.16 : b % 4 === 2 ? 1.04 : 0.98; starts.push(now); stretches.push(k); now += width * k; });
          bars.forEach((_, b) => {
            const beats = Math.round(width / time.beat);
            for (let beat = 0; beat < beats; beat++) pulses.push({ at: starts[b]! + beat * time.beat * stretches[b]!, bar, beat, strength: beat === 0 ? 1 : beats === 4 && beat === 2 ? 0.75 : 0.55, playing: [] });
            bar++;
          });
          // How many have joined: it only ever grows, and thins out when a tune is new.
          const far = (which * times + pass + (p + again * 0.5) / tune.parts.length) / (tunes.length * times);
          const players = plain ? 1 : guest ? band.melody.length : Math.min(band.melody.length, 1 + Math.floor(far * 1.35 * band.melody.length));
          const full = plain ? 0 : guest ? 1 : quick ? Math.max(0.55, 0.5 + 0.5 * far) : air ? 0.3 + 0.5 * far : which === 0 && pass === 0 && p === 0 && again === 0 ? 0.25 : 0.5 + 0.5 * far;
          const lastTime = pass === times - 1 && p === tune.parts.length - 1 && again === (part.twice ? 1 : 0);
          // Under somebody else's tune, a fiddler will often go down to the thick strings with it.
          const under = band.melody.indexOf('fiddle');
          const low = !plain && under > 0 && under < players && rng() < 0.4 && bars.every((bar) => read(bar, tune.sharps).every((s) => s.midi >= 67)) ? under : -1;
          bars.forEach((bar, b) => {
            const steps = !plain && !air && (again || pass) ? varied(read(bar, tune.sharps), tune.sharps, rng) : read(bar, tune.sharps);
            // The very last bar lands and stays.
            if (lastTime && which === tunes.length - 1 && b === bars.length - 1 && !plain) return;
            // One bow, then a flute over it four bars later, and so on until the second part, which has everybody.
            const since = quick && which === 0 ? sung + b : Infinity;
            const here = quick ? Math.min(band.melody.length, since < 4 ? 1 : since < 8 ? 2 : since < 16 ? 3 : 4) : players;
            const [one, two = one] = part.chords.split(' ')[b]!.split('/') as [Chord, Chord?];
            const chord = (u: number) => CHORDS[u < width / 2 ? one : two];
            // They breathe at the ends of lines, and not all at the same one.
            for (let k = 0; k < here; k++) say(band.melody[k]!, { steps, start: starts[b]!, stretch: stretches[b]!, sharps: tune.sharps, force: k ? 0.8 : 1, down: k === low ? 12 : 0, chord, breath: b % 4 === (k % 2 ? 1 : 3) });
          });
          sung += bars.length;
          if (!plain) {
            back(part.chords, tune.sharps, bars.length - (lastTime && which === tunes.length - 1 ? 1 : 0), (b) => starts[b]!, (b) => stretches[b]! * (width / time.bar), full);
            if (droning && (air || full > 0.4)) for (let b = 0; b < bars.length; b += 2) put('drones', 38, starts[b]!, width * 2.15 * stretches[b]!, air ? 0.5 : 0.42);
            if (air && !droning) for (let b = 0; b < bars.length; b += 2) { const root = CHORDS[tune.home][0]; put('cello', root < 45 ? root + 12 : root, starts[b]!, width * 2.1 * stretches[b]!, 0.36); }
          }
        }
      });
    }
  });

  if (!plain) {
    // Everybody lands together.
    const last = tunes[tunes.length - 1]!;
    const landing = now - (air ? widthOf(last.parts[last.parts.length - 1]!.bars, last.sharps) * 1.16 : time.bar);
    const [bass, ...tones] = CHORDS[last.home];
    const bars = last.parts[last.parts.length - 1]!.bars.split('|');
    const end = read(bars[bars.length - 1]!, last.sharps);
    // These two run down to the last note in the middle of the bar.
    const run = kind === 'highland' || kind === 'barndance' ? end.findIndex((s) => s.at >= 4 && s.length >= 1 && (s.midi - bass) % 12 === 0) : -1;
    const rest = run > 0 ? end[run]! : end[0]!.midi === end[end.length - 1]!.midi || kind === 'polka' || end[0]!.length >= 3 ? end[0]! : end[Math.min(1, end.length - 1)]!;
    const long = 1.5 * second;
    for (const part of band.melody) {
      if (run > 1) say(part, { steps: end.slice(0, run), start: landing, stretch: 1, sharps: last.sharps, force: 0.95 });
      else if (rest !== end[0]) put(part, end[0]!.midi + (OCTAVE[part] ?? 0), landing, rest.at, (VOICE[part] ?? 0.8) * 0.9, { line: part !== 'harp' });
      put(part, rest.midi + (OCTAVE[part] ?? 0), landing + lilt(kind, rest.at), long, (VOICE[part] ?? 0.8) * 0.9, { line: part !== 'harp' });
    }
    const down = run > 0 ? landing + 4 : landing;
    put(band.strings ? 'bouzouki' : 'harp', bass, down, long * 1.5, 0.6);
    tones.forEach((n, i) => { if (band.strings || band.harp) put(band.strings ? 'bouzouki' : 'harp', n, down + (0.02 + i * 0.025) * second, long * 1.5, 0.42); });
    if (band.drum && !air) { put('bodhran', 1, down, 1, 0.8); }
    now = Math.max(now, down + long);
  }
  // One finger at a time: a note stops where the next begins.
  const ends = new Map<Instrument, Note>();
  notes.sort((a, b) => a.at - b.at);
  for (const n of notes) {
    if (!n.line) continue;
    const last = ends.get(n.part);
    if (last) last.length = Math.min(last.length, n.at - last.at);
    ends.set(n.part, n);
  }
  // Who is sounding in each bar.
  const sounding = Array.from({ length: bar }, () => new Set<Instrument>());
  const firsts = pulses.filter((p) => p.beat === 0);
  for (const n of notes) {
    let k = 0, top = firsts.length - 1;
    while (k < top) { const m = (k + top + 1) >> 1; if (firsts[m]!.at <= n.at + 0.3) k = m; else top = m - 1; }
    for (; k < firsts.length && firsts[k]!.at < n.at + Math.max(0.1, n.length - 0.5); k++) sounding[firsts[k]!.bar]!.add(n.part === 'drones' ? 'pipes' : n.part);
  }
  const names = sounding.map((s) => [...s]);
  for (const p of pulses) p.playing = names[p.bar]!;
  return { notes, length: now + 1.5 * second, bpm, session: kind, titles, pulses, melody: band.melody };
}

/** Units in a bar of this tune: airs come in threes and in fours. */
function widthOf(bars: string, sharps: string) {
  const steps = read(bars.split('|')[0]!, sharps), end = steps[steps.length - 1]!;
  return end.at + end.length;
}
