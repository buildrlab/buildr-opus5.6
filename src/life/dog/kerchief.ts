/** The red cotton of his neckerchief: creased where it is rolled, woven close to, and turned over along its hem. */
import * as THREE from 'three';
import { fabric } from '../player/fabric';
import { moonlit, steady } from '../steady';

/** Every shape it is put on needs `aCut`: metres round his neck and metres down the cloth, so that creases stay where they are as it swings. */
export function kerchief(plain: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: 0xc22a1c,
    roughness: 0.88,
    side: THREE.DoubleSide,
  });
  m.customProgramCacheKey = () => 'dog-kerchief' + (plain ? '-plain' : '');
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aCut;\nvarying vec3 vCut;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCut = vec3(aCut, 0.0);');
    s.fragmentShader = steady(s.fragmentShader).replace('#include <common>', '#include <common>\nvarying vec3 vCut;');
    if (!plain)
      fabric(s, {
        height: `
          float pulled = cNoise(vec3(p.x * 26.0 + p.y * 34.0, p.y * 9.0, 3.0)), small = cNoise(vec3(p.x * 70.0 - p.y * 40.0, p.y * 38.0, 9.0));
          return 0.0032 * pulled * pulled + 0.0012 * small;`,
        deep: 0.0022,
        look: `
          float seen = 1.0 - smoothstep(0.0003, 0.0009, cPx);
          diffuseColor.rgb *= 1.0 + 0.16 * seen * (sin(p.x * 5200.0) * sin(p.y * 5200.0));
          diffuseColor.rgb *= 0.88 + 0.24 * cNoise(p * 31.0);
          cRough = 0.9;`,
        thirst: '0.9',
      });
    moonlit(s);
  };
  return m;
}
