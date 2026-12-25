import { KEEP } from './keep';
import type { Sport, Strike } from './play';

/** Metres to the left of the goal's middle, and metres out from the goal line. A sideline ball's x is -1 or 1: which line. */
type Spot = [number, number];

export interface Drill {
  id: string;
  name: string;
  /** What it is, on the card of games. */
  brief: string;
  /** Said once when it is chosen. */
  tip: string;
  strike: Strike;
  /** Where each ball goes. None: run where you like. */
  spots: Spot[];
  /** Height the kick starts at, degrees. */
  loft: number;
  /** Power that would do from an ordinary spot. */
  par: number;
  /** Ball speed at no power and at full power, metres a second. */
  speed: [number, number];
  /** Bosun may guess wrong. */
  penalty?: boolean;
}

/** Balls in a round where there are no spots. */
export const ROAMING = 8;
export const SHOOT_OUT = 'duel';
export const THREES = 'threes';
/** The whole thing: three a side with goalkeepers, both goals, two halves. */
export const MATCH = 'match';

export const DRILLS: Record<Sport, Drill[]> = {
  football: [
    {
      id: 'frees', name: 'Frees', brief: 'Off the grass and between the posts', strike: 'kick', loft: 34, par: 0.62, speed: [9, 29],
      tip: 'Kick it between the tall posts. Over the bar is 1 point, under it is a goal, worth 3.',
      spots: [[0, 21], [7, 22], [-10, 23], [13, 27], [-16, 29], [0, 35], [19, 31], [-22, 33], [9, 38], [-12, 41]],
    },
    { id: 'hands', name: 'From the hands', brief: 'Eight kicks from wherever you like', strike: 'punt', loft: 32, par: 0.6, speed: [9, 29], tip: 'Run anywhere and kick. Over the bar from outside the big arc is 2 points.', spots: [] },
    { id: 'pens', name: 'Penalties', brief: 'Five kicks, and only Bosun to beat', strike: 'kick', loft: 7, par: 0.72, speed: [15, 28], tip: 'Only Bosun to beat. Pick a corner: the ball goes to the ring.', spots: [[0, 11], [0, 11], [0, 11], [0, 11], [0, 11]], penalty: true },
    {
      id: 'twos', name: 'Two-pointers', brief: 'Long ones, from outside the big arc', strike: 'kick', loft: 38, par: 0.9, speed: [9, 30.5],
      tip: 'You are outside the big arc, so over the bar is 2 points.',
      spots: [[0, 40.6], [-9, 40], [12, 39], [-17, 37], [20, 36]],
    },
    { id: SHOOT_OUT, name: 'Shoot-out', brief: 'Five kicks each, and you keep goal too', strike: 'kick', loft: 7, par: 0.72, speed: [15, 28], tip: 'Five kicks each against the islanders. You take one, then you keep goal for one.', spots: [[0, 11], [0, 11], [0, 11], [0, 11], [0, 11]], penalty: true },
    { id: KEEP, name: 'Keep goal', brief: 'Stop five of theirs', strike: 'kick', loft: 7, par: 0.72, speed: [15, 28], tip: '', spots: [[0, 11], [0, 11], [0, 11], [0, 11], [0, 11]], penalty: true },
    { id: THREES, name: 'Three-a-side', brief: 'A real game, three minutes long', strike: 'punt', loft: 32, par: 0.6, speed: [13, 28], tip: '', spots: [] },
    { id: MATCH, name: 'The match', brief: 'Against the next island: both goals, two short halves', strike: 'punt', loft: 32, par: 0.6, speed: [13, 28], tip: '', spots: [] },
  ],
  hurling: [
    {
      id: 'h-frees', name: 'Frees', brief: 'Lift it, strike it, over the bar', strike: 'lift', loft: 33, par: 0.6, speed: [12, 39],
      tip: 'Lift the ball and strike it. Over the bar is 1 point, under it is a goal, worth 3.',
      spots: [[0, 25], [9, 28], [-13, 31], [17, 36], [-19, 39], [0, 48], [15, 50], [-18, 53], [8, 60], [0, 65]],
    },
    { id: 'h-hands', name: 'From the hand', brief: 'Eight strikes from wherever you like', strike: 'swing', loft: 30, par: 0.6, speed: [12, 39], tip: 'Run with it on the hurley, and strike from anywhere.', spots: [] },
    { id: 'h-pens', name: 'Penalties', brief: 'Five strikes, and only Bosun to beat', strike: 'lift', loft: 4, par: 0.85, speed: [21, 40], tip: 'From the 20 metre line, against Bosun. Pick a corner: the ball goes to the ring.', spots: [[0, 20.5], [0, 20.5], [0, 20.5], [0, 20.5], [0, 20.5]], penalty: true },
    {
      id: 'h-cuts', name: 'Sideline cuts', brief: 'Off the grass from the edge of the field', strike: 'cut', loft: 34, par: 0.75, speed: [12, 36],
      tip: 'Cut it off the grass from the edge of the field. The hardest shot in hurling.',
      spots: [[1, 20], [-1, 22], [1, 27], [-1, 31], [1, 36]],
    },
    { id: `h-${KEEP}`, name: 'Keep goal', brief: 'Stop five of theirs', strike: 'lift', loft: 4, par: 0.85, speed: [21, 40], tip: '', spots: [[0, 20.5], [0, 20.5], [0, 20.5], [0, 20.5], [0, 20.5]], penalty: true },
    { id: `h-${THREES}`, name: 'Three-a-side', brief: 'A real game, three minutes long', strike: 'swing', loft: 30, par: 0.6, speed: [17, 36], tip: '', spots: [] },
  ],
};
