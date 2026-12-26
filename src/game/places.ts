import { LIGHT_NAMES } from '../core/names';
import type { LightId, World } from '../core/types';

interface Place { irish: string; english: string; x: number; z: number; reach: number; /** Only this low down or lower */ below?: number }

const OTHERS: Record<string, [irish: string, english: string]> = {
  pub: ['Tigh Uí Bhaoill', "O'Boyle's pub"],
  croft: ['An Teach Ceann Tuí', 'The thatched cottage'],
  ringfort: ['An Lios', 'The ring fort'],
  well: ['An Tobar Beannaithe', 'The holy well'],
  stones: ['An Ciorcal Cloch', 'The stone circle'],
  towerhouse: ['An Caisleán', 'The old castle'],
  village: ['An Seanbhaile', 'The old village'],
  graveyard: ['An Reilig', 'The graveyard'],
  dolmen: ['Leaba Dhiarmada', "Diarmuid's bed"],
  bog: ['An Portach', 'The turf bog'],
};

/** Shows a place's Irish name, once, the first time the player walks into it. */
export class Places {
  private left: Place[] = [];
  /** On the mainland there are others. */
  private there: Place[] | null = null;
  private island: Place[] = [];
  cross(sites: World['mainland'] | null): void {
    this.wait = 9;
    if (!sites) {
      if (this.there) this.left = this.island;
      return;
    }
    this.island = this.left;
    const at = (name: keyof typeof sites.sites, irish: string, english: string, reach: number): Place => {
      const { x, z } = sites.sites[name].position;
      return { irish, english, x, z, reach };
    };
    this.left = this.there ??= [
      at('bunglass', 'Sliabh Liag', 'Slieve League', 45), at('glenTop', 'Gleann Gheis', 'Glengesh Pass', 45),
      at('strand', 'An Machaire', 'Maghera strand', 40), at('caves', 'Uaimheanna an Mhachaire', 'The Maghera caves', 28),
    ];
  }

  /** Told already, over the first look at it. */
  told(english: string): void {
    this.left = this.left.filter((p) => p.english !== english);
    if (this.there) this.there = this.there.filter((p) => p.english !== english);
  }

  private wait = 0;
  /** How many there are to find, lighthouses aside. */
  readonly total: number;
  /** Those walked into, for the chart. Lighthouses are drawn there anyway. */
  readonly named: { irish: string; x: number; z: number }[] = [];

  constructor(world: World, names: Record<LightId, string>, private show: (irish: string, english: string) => void) {
    const { lighthouses, chimes, pitch, causeway, tomb, lough, cave } = world.sites;
    for (const { id, base } of lighthouses) this.left.push({ irish: LIGHT_NAMES[id], english: names[id], x: base.x, z: base.z, reach: 30 });
    const middle = { x: 0, z: 0 };
    for (const c of chimes) {
      middle.x += c.position.x / chimes.length;
      middle.z += c.position.z / chimes.length;
    }
    this.left.push({ irish: 'Na Clocha Ceoil', english: 'The Singing Stones', ...middle, reach: 24 });
    const ruins = world.object?.userData.ruins as { kind: string; position: { x: number; z: number }; radius: number }[] | undefined;
    for (const { kind, position, radius } of ruins ?? []) {
      const name = OTHERS[kind];
      if (name) this.left.push({ irish: name[0], english: name[1], x: position.x, z: position.z, reach: radius + 7 });
    }
    if (pitch) {
      const { x, z } = pitch.position;
      this.left.push({ irish: 'Páirc an Phobail', english: 'The island pitch', x, z, reach: pitch.length * 0.62 });
    }
    if (causeway) this.left.push({ irish: 'An Clochán', english: 'The causeway', x: causeway.position.x, z: causeway.position.z, reach: 20 });
    if (tomb) this.left.push({ irish: 'An Tuama Pasáiste', english: 'The passage tomb', x: tomb.position.x, z: tomb.position.z, reach: 13 });
    if (lough) this.left.push({ irish: 'Loch na nEalaí', english: 'The lough of the swans', x: lough.centre.x, z: lough.centre.z, reach: lough.radius + 16 });
    if (cave) this.left.push({ irish: 'Uaimh na Lóchrann', english: 'The cave of the lamps', x: cave.middle.x, z: cave.middle.z, reach: 34, below: 6 });
    this.total = this.left.length - lighthouses.length;
  }

  /** From a saved voyage. */
  recall(names: string[]): void {
    for (const name of names) {
      const i = this.left.findIndex((p) => p.irish === name);
      if (i >= 0) this.meet(i);
    }
  }

  private meet(i: number): Place {
    const [place] = this.left.splice(i, 1);
    if (this.left !== this.there && !Object.values(LIGHT_NAMES).includes(place.irish)) this.named.push(place);
    return place;
  }

  update(dt: number, at: { x: number; y: number; z: number }, free: boolean): void {
    this.wait -= dt;
    if (!free || this.wait > 0) return;
    const i = this.left.findIndex((p) => Math.hypot(p.x - at.x, p.z - at.z) < p.reach && at.y < (p.below ?? Infinity));
    if (i < 0) return;
    const place = this.meet(i);
    this.wait = 14;
    this.show(place.irish, place.english);
  }
}
