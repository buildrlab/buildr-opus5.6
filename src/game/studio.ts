/** What the camera in her bag can do: films to print on, weather to wait for, and a card for the day that is in it. */
import * as THREE from 'three';
import type { Post } from '../core/post';

export type Sky = 'as' | 'mist' | 'shower' | 'snow' | 'aurora';
export type Film = 'as' | 'card' | 'silver' | 'dusk';

export const SKIES: [Sky, string][] = [['as', 'As it comes'], ['mist', 'Sea mist'], ['shower', 'Sun shower'], ['snow', 'Snow'], ['aurora', 'Northern lights']];
export const FILMS: [Film, string][] = [['as', 'As it is'], ['card', '1960s postcard'], ['silver', 'Black and white'], ['dusk', 'Blue hour']];

interface Print { saturation: number; contrast: number; exposure: number; shadows: [number, number, number]; highlights: [number, number, number] }
const PRINTS: Record<Exclude<Film, 'as'>, Print> = {
  // Skies bluer than the sky, grass greener than the grass.
  card: { saturation: 1.55, contrast: 0.2, exposure: 1.26, shadows: [0.54, 0.49, 0.46], highlights: [0.56, 0.5, 0.42] },
  silver: { saturation: 0, contrast: 0.62, exposure: 1.2, shadows: [0.5, 0.5, 0.5], highlights: [0.505, 0.5, 0.485] },
  dusk: { saturation: 0.82, contrast: 0.24, exposure: 1.02, shadows: [0.4, 0.49, 0.62], highlights: [0.48, 0.5, 0.55] },
};

/** Prints on another film. The function it returns puts back what was there. */
export function filmFor(post: Post): (film: Film) => void {
  const { grade } = post;
  const was = { ...grade, shadows: grade.shadows.clone(), highlights: grade.highlights.clone() };
  return (film) => {
    const print = film === 'as' ? null : PRINTS[film];
    const { saturation, contrast, exposure } = print ?? was;
    Object.assign(grade, { saturation, contrast, exposure });
    if (print) {
      grade.shadows.setRGB(...print.shadows);
      grade.highlights.setRGB(...print.highlights);
    } else {
      grade.shadows.copy(was.shadows);
      grade.highlights.copy(was.highlights);
    }
  };
}

const at = new THREE.Vector3();
/** How far off the thing in the middle of the picture is: whoever stands there, or else the ground. */
export function distanceAhead(from: THREE.Vector3, ahead: THREE.Vector3, bodies: readonly THREE.Vector3[], heightAt: (x: number, z: number) => number, sea: number): number {
  let best = Infinity;
  for (const body of bodies) {
    at.copy(body).setY(body.y + 1).sub(from);
    const along = at.dot(ahead);
    if (along > 0.4 && along < best && at.addScaledVector(ahead, -along).length() < 0.5 + along * 0.1) best = along;
  }
  for (let d = 0.6; d < Math.min(best, 400); d *= 1.12) {
    at.copy(from).addScaledVector(ahead, d);
    if (at.y < Math.max(sea, heightAt(at.x, at.z))) return d;
  }
  return Math.min(best, 400);
}
