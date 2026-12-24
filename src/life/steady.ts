import * as THREE from 'three';

/**
 * Smoothed edges shade a pixel a little outside its triangle, where colours carried from
 * the corners can run below zero and normals can cancel out. On an animal only a few
 * pixels tall that is most of it, and bloom turns each bad pixel into a black dot in a
 * halo. This keeps the numbers inside sensible limits.
 */
export function steady(fragmentShader: string): string {
  return fragmentShader
    .replace(
      '#include <color_fragment>',
      `#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
        diffuseColor.rgb *= clamp(vColor.rgb, 0.0, 1.0);
      #endif`,
    )
    .replace(
      '#include <normal_fragment_begin>',
      `#include <normal_fragment_begin>
      if (!(dot(vNormal, vNormal) > 1e-4) || !(dot(normal, normal) > 0.5)) { normal = normalize(vViewPosition); nonPerturbedNormal = normal; }`,
    )
    .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 500.0);');
}

/** The moon along the edges of people, black until somebody rides at night. */
export const MOONLIT = { value: new THREE.Color(0, 0, 0) };
/** Call after `steady`, on the same shader. */
export function moonlit(s: { uniforms: Record<string, THREE.IUniform>; fragmentShader: string }, much = 1): void {
  s.uniforms.uMoonlit = MOONLIT;
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uMoonlit;').replace(
    '#include <opaque_fragment>',
    `#include <opaque_fragment>
    {
      float edge = 1.0 - abs(dot(normal, normalize(vViewPosition)));
      float above = 0.3 + 0.7 * clamp(inverseTransformDirection(normal, viewMatrix).y * 0.6 + 0.5, 0.0, 1.0);
      gl_FragColor.rgb += uMoonlit * ${much.toFixed(2)} * edge * edge * edge * above;
    }`,
  );
}

/** The same for a material that needs no other changes. */
export function settle<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (s) => {
    s.fragmentShader = steady(s.fragmentShader);
    moonlit(s);
  };
  m.customProgramCacheKey = () => 'life-steady';
  return m;
}
