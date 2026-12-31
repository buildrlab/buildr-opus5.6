const FIRST = [
  'wild', 'salt', 'grey', 'quiet', 'silver', 'long', 'lost', 'high', 'deep', 'cold', 'bright', 'far', 'old', 'green',
  'amber', 'white', 'low', 'kind', 'thin', 'stray', 'small', 'late', 'blue', 'round', 'loud', 'slow', 'half', 'true',
];
const SECOND = [
  'gannet', 'wrack', 'harbour', 'swell', 'puffin', 'lantern', 'heather', 'curlew', 'skerry', 'tide', 'squall', 'plover',
  'anchor', 'ember', 'seal', 'fulmar', 'oar', 'kelp', 'gorse', 'slipway', 'petrel', 'beacon', 'thrift', 'mooring',
];

export const FIRST_ISLAND = 'wild-gannet-7';

/** A new island's name is the one thing in the game that is truly random. */
export function newSeed(): string {
  const n = new Uint32Array(3);
  crypto.getRandomValues(n);
  return `${FIRST[n[0] % FIRST.length]}-${SECOND[n[1] % SECOND.length]}-${1 + (n[2] % 99)}`;
}

export function seedFromAddress(): string | null {
  const text = decodeURIComponent(location.hash.slice(1)).toLowerCase().trim();
  return /^[a-z0-9][a-z0-9-]{1,40}$/.test(text) ? text : null;
}

/** The same, with a week in it to be carried on with. */
export const carryLink = (seed: string, code: string): string => shareLink(seed).replace('#', `?carry=${code}#`);

const HOME = 'https://buildrlab.github.io/buildr-opus5.6/';

/** The address to share. Inside an embedding page the frame's own address is no use to anyone. */
export function shareLink(seed: string): string {
  const framed = window.self !== window.top;
  const base = framed || !location.protocol.startsWith('http') ? HOME : location.origin + location.pathname;
  return `${base}#${seed}`;
}
