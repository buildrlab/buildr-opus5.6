/**
 * Fur drawn as a stack of thin shells around the skin. Every strand is a cell
 * of a 3D pattern fixed to the resting body, so it stays put while the animal
 * moves. The coat leans with the wind and with the animal's own momentum, and
 * flattens and darkens when it is wet.
 */
import * as THREE from 'three';
import { steady } from './steady';

export interface FurUniforms {
  uLean: { value: THREE.Vector3 };
  uWet: { value: number };
  /** How many shells are drawn; fewer when he is far away. */
  uLayers: { value: number };
  /** A small lamp the animal carries: where it is, and how bright. */
  uLamp: { value: THREE.Vector4 };
}

/** The lamp's light on the coat around it. Goes before the pixel is written. */
export const lampLight = `
  if (uLamp.w > 0.0) {
    vec3 toLamp = (viewMatrix * vec4(uLamp.xyz, 1.0)).xyz + vViewPosition;
    float lampFar = dot(toLamp, toLamp);
    float lampEdge = 1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);
    outgoingLight += (diffuseColor.rgb + 0.035 + 0.12 * lampEdge * lampEdge) * vec3(1.0, 0.56, 0.22) * uLamp.w * 1.1 / (1.0 + lampFar * 26.0);
  }
  #include <opaque_fragment>`;

export function furUniforms(): FurUniforms {
  return { uLean: { value: new THREE.Vector3() }, uWet: { value: 0 }, uLayers: { value: 1 }, uLamp: { value: new THREE.Vector4() } };
}

export function furMaterial(u: FurUniforms, strand = 0.0036, rough = 0.78): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: 0 });
  m.customProgramCacheKey = () => 'life-fur' + strand;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aFur; // comb direction and length
        uniform float uLayers;
        uniform vec3 uLean;
        uniform float uWet;
        varying vec3 vRest;
        varying float vShell;
        varying float vLen;`,
      )
      .replace(
        '#include <begin_vertex>',
        `vRest = position;
        float aShell = float(gl_InstanceID) / uLayers;
        vShell = aShell;
        float len = aFur.w;
        // With few shells they stand so far apart on a deep chest that its edge is all holes. The locks over it make up the depth.
        if (uLayers < 4.5) len = min(len, mix(len, 0.032, smoothstep(0.08, 0.16, position.z)));
        len *= mix(1.0, 0.5, uWet);
        vLen = len;
        float h2 = aShell * aShell;
        vec3 bend = aFur.xyz * mix(0.75, 1.1, uWet) + uLean;
        vec3 dirn = normalize(objectNormal * (1.15 - 0.45 * h2) + bend * (0.35 + aShell));
        vec3 transformed = position + dirn * len * aShell;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWet;
        uniform vec4 uLamp;
        varying vec3 vRest;
        varying float vShell;
        varying float vLen;
        float furHash(vec3 p){ p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
        vec2 strands(vec3 p){
          // nearest strand on a jittered grid: x = distance, y = random height
          vec3 c = floor(p); vec3 f = p - c; float best = 9.0; float h = 0.0;
          for(int i=0;i<8;i++){
            vec3 o = vec3(float(i&1), float((i>>1)&1), float(i>>2));
            vec3 g = o * sign(f - 0.5);
            vec3 id = c + g;
            float r = furHash(id);
            vec3 j = g + 0.5 + (vec3(r, fract(r*57.3), fract(r*113.7)) - 0.5) * 0.6 - f;
            float d = dot(j, j);
            if(d < best){ best = d; h = fract(r * 317.1); }
          }
          return vec2(sqrt(best), h);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `diffuseColor.rgb *= clamp(vColor.rgb, 0.0, 1.0);
        vec2 st = strands(vRest / ${strand.toFixed(5)});
        float px = length(fwidth(vRest)) / ${strand.toFixed(5)};
        float fine = clamp(1.3 - px * 0.9, 0.0, 1.0);
        float tuft = furHash(floor(vRest * 46.0) + 7.0);
        if (vShell > 0.001) {
          float reachH = mix(0.55, 1.0, st.y) * mix(1.0, 0.8 + 0.3 * tuft, 0.5);
          float thick = mix(0.72, 0.16, smoothstep(0.0, 1.0, vShell / reachH));
          float keep = mix(1.0 - vShell * 0.95 - st.y * 0.12, thick + 0.35 - st.x * 0.95, fine);
          if (vShell > reachH * mix(1.15, 1.0, fine) || keep < mix(0.22, 0.0, fine)) discard;
        }
        // Light goes on bouncing about in white hair, so its roots are never the dark specks that black ones are.
        float pale = smoothstep(0.25, 0.7, dot(vColor.rgb, vec3(0.33)));
        float shade = mix(mix(0.42, 0.86, pale), mix(1.12, 1.04, pale), smoothstep(0.0, 0.9, vShell + (1.0 - smoothstep(0.0, 0.012, vLen)) * 0.8));
        shade *= mix(1.0, 0.82 + 0.36 * st.y, fine);
        diffuseColor.rgb *= shade * mix(1.0, 0.55, uWet);
        // sun catching the tips of the coat at the edges of the figure
        float edge = 1.0 - clamp(dot(normalize(vNormal + 1e-5), normalize(vViewPosition)), 0.0, 1.0);
        diffuseColor.rgb += vec3(0.085, 0.082, 0.095) * edge * edge * (0.25 + vShell) * (1.0 - 0.6 * uWet);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.38, uWet);`,
      );
    s.fragmentShader = steady(s.fragmentShader).replace('#include <opaque_fragment>', lampLight);
  };
  return m;
}

/** Turn a plain geometry into `layers` instanced shells. */
export function shellGeometry(base: THREE.BufferGeometry, layers: number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  for (const k of Object.keys(base.attributes)) g.setAttribute(k, base.attributes[k] as THREE.BufferAttribute);
  g.setIndex(base.index);
  g.instanceCount = layers + 1;
  return g;
}
