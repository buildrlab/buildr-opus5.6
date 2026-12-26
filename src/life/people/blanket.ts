import * as THREE from 'three';
import { settle } from '../steady';

/**
 * The blanket round a boy who has fallen asleep on the ground with his head on his knees. It was let fall over him once, as
 * cloth, by notes/drape-blanket.mjs, and where it came to rest is kept here. The numbers in `half`, `deep`, `notch`, I and J
 * have to match that script, and the shape only fits the pose 'sleep'.
 */
const [I, J] = [60, 28];
const [half, deep, notch] = [0.74, 0.86, 0.15];
const FINE = 20000;

/** Where each point of the grid lies on the blanket when it is spread out flat, from the middle of its top edge. */
function flat(i: number, j: number): [number, number] {
  const a = (i / I) * Math.PI;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const edge = Math.min(half / Math.max(1e-6, Math.abs(c)), deep / Math.max(1e-6, s));
  const r = notch + (edge - notch) * (j / J);
  return [c * r, s * r];
}

export class Blanket {
  readonly mesh: THREE.Mesh;
  private readonly rest: Float32Array;
  private readonly breath = { value: 0 };
  private readonly lies = new THREE.Vector4(NaN, 0, 0, 0);

  constructor(shadows: boolean) {
    const bytes = Uint8Array.from(atob(DRAPED), (c) => c.charCodeAt(0));
    this.rest = Float32Array.from(new Int16Array(bytes.buffer), (v) => v / FINE);
    const uv: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= J; j++)
      for (let i = 0; i <= I; i++) {
        uv.push(...flat(i, j));
        if (!i || !j) continue;
        const k = j * (I + 1) + i;
        const o = k - I - 1;
        idx.push(o - 1, k - 1, o, o, k - 1, k);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.rest.slice(), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.mesh = new THREE.Mesh(g, this.wool());
    this.mesh.castShadow = this.mesh.receiveShadow = shadows;
  }

  /** Lays it round somebody at this place. The part on the ground follows the ground. */
  lay(at: THREE.Vector3, yaw: number, scale: number, floor: (x: number, z: number, y: number) => number): void {
    const l = this.lies;
    if (l.x === at.x && l.y === at.y && l.z === at.z && l.w === yaw) return;
    l.set(at.x, at.y, at.z, yaw);
    this.mesh.position.copy(at);
    this.mesh.rotation.y = yaw;
    this.mesh.scale.setScalar(scale);
    const [c, s] = [Math.cos(yaw) * scale, Math.sin(yaw) * scale];
    const g = this.mesh.geometry;
    const p = g.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      const [x, y, z] = [this.rest[k * 3]!, this.rest[k * 3 + 1]!, this.rest[k * 3 + 2]!];
      const low = 1 - THREE.MathUtils.smoothstep(y, 0.02, 0.3);
      const ground = low > 0 ? (floor(at.x + x * c + z * s, at.z + z * c - x * s, at.y) - at.y) / scale : 0;
      p.setY(k, y + ground * low);
    }
    p.needsUpdate = true;
    g.computeVertexNormals();
    g.computeBoundingSphere();
  }

  /** From -1, breathed out, to 1. */
  breathe(b: number): void {
    this.breath.value = b;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }

  private wool(): THREE.Material {
    const m = settle(new THREE.MeshStandardMaterial({ color: 0x9a958a, roughness: 1, side: THREE.DoubleSide }));
    const before = m.onBeforeCompile;
    m.defines = { USE_UV: '' };
    m.onBeforeCompile = (s, r) => {
      before.call(m, s, r);
      s.uniforms.uBreath = this.breath;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uBreath;').replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // His back and shoulders lift it; the part on the ground stays where it is.
        transformed += (normal * 0.007 + vec3(0.0, 0.006, 0.0)) * uBreath * smoothstep(0.16, 0.45, position.y);`,
      );
      s.fragmentShader = s.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec2 f = vUv;
          float hem = min(${half} - abs(f.x), ${deep} - f.y);
          // Two dull red bands across the foot of it, and blanket stitch round the edge.
          float d = ${deep} - f.y;
          float w = fwidth(d) + 0.002;
          float band = smoothstep(0.10 - w, 0.10, d) * (1.0 - smoothstep(0.15, 0.15 + w, d))
            + smoothstep(0.175 - w, 0.175, d) * (1.0 - smoothstep(0.19, 0.19 + w, d));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.19, 0.045, 0.04), band);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.37, 0.28), 0.6 * (1.0 - smoothstep(0.012, 0.016, hem)));
          // A loose twill, gone once it is too far off to be seen, and years of washing.
          float near = 1.0 - smoothstep(0.002, 0.005, fwidth(f.x) + fwidth(f.y));
          diffuseColor.rgb *= 1.0 + 0.13 * near * sin((f.x + f.y) * 900.0) * sin((f.x - f.y) * 420.0);
          diffuseColor.rgb *= 0.95 + 0.07 * sin(f.x * 13.0 + 2.0 * sin(f.y * 9.0)) * sin(f.y * 11.0 + 1.0);
          if (!gl_FrontFacing) diffuseColor.rgb *= 0.5;
        }`,
      );
    };
    m.customProgramCacheKey = () => 'life-blanket';
    return m;
  }
}

const DRAPED =
  '7P8sKpsMfwBaKkUMCgGSKuILjAHTKnQLAwIeK/sKbwJxK3gKzwLMK+0JIQMuLFoJZgOWLMEInQMFLSIIxQN4LX8H3gPuLdoG6ANoLjMG4wN9LowFzgN/LuYEqwODLkIEeQOKLqIDOQORLgcD6wKbLn' +
  'ICjwKmLuQBJwKzLl4BtAHBLuIANQHRLnAArQDhLgoAHADzLq//g/8GL2H/5P4ZLyH/QP4tL+7+l/1CL8n+7PxXL7P+QPxsL6z+lPtXL7P+6fpCL8n+QPotL+7+nPkZLyH//fgGL2H/ZPjzLq//0/fh' +
  'LgoAS/fRLnAAzPbBLuIAWfazLl4B8fWmLuQBlfWbLnICR/WRLgcDB/WKLqID1fSDLkIEsvR/LuYEnfR9LowFmPRoLjMGovTuLdoGu/R4LX8H4/QFLSIIGvWWLMEIX/UuLFoJsfXMK+0JEfZxK3gKff' +
  'YeK/sK9PbTKnQLdveSKuILAfhaKkUMlPgsKpsMuAHtKRINCwKVKgoNYgIuK8EMvQKvK1cMHAMhLN4LcQO9LJoLyANiLUQLGwQNLtoKYAS2LlkKuASuLh0J5QRAL3UIBwXBL7sHFQUqMPcGCgV6MCoG' +
  '5gSxMFkFrATQMIsEWwQKMcMD6wMjMQgDZQMfMVoC3wIWMbMBVAINMRYBxgEFMYEAMwH/MPb/nAD5MHb/AAD0MAP/Xf/xMJz+tv70MEP+Bv75MPz9Tf36MMz9kfz/MKz90fv9MJ/9EPvrMKX9UPrXML' +
  '79kfnCMOb90vitMB7+FviXMGP+XfeAMLT+p/ZmMBP/9fVJMH3/SPUnMPT/ovT/L3UAA/TPLwEBb/ORL5UB6PJBLy4CivLjLtgCX/KJLpcDRfJGLl0EQPIHLiQFUPK9LeYFdPJeLZ0GqvL1LEoH8PKJ' +
  'LPAHQvMhLJAInfO+Ky4J//NkK8sJaPQNK2IK2fS0Ku0KVfVVKmEL3fXyKbgLZ/aVKfIL8PYtKR4MQwNfKewMoAMZKv0MAQTVKu8MYASPK7YMvwQ9LFQMIwXfLNwLhwWPLWwL5gVJLvgKOgb9LnAKmw' +
  'YWL0sJ4QaUL3sIFwcfMKcHOQeSML0GQAfnMMIFKwcbMb0E+gZVMbcDsgaOMagCJgazMb4BZQXOMfMAowTZMTQA3wPbMYH/GgPWMdr+VALNMT7+iwG9Ma79wQCpMSz99P+OMbn8I/9vMVj8Tv5NMQv8' +
  'df0rMdP7mPwNMbH7t/v0MKX71frcMK778vnCMMn7D/mjMPb7Lfh/MDP8TfdWMID8cPYpMNr8lfX6L0P9vvTJL7r96vOXLz3+GvNhL87+UPIkL2r/i/HdLhAAzPCNLsIARPBRLp0BCfA+LqoC8e8RLr' +
  'AD+e/NLawEHPB1LZgFVvAKLXEGpPCSLDQHBfEPLOAHcfGVK4QI5PEmKycJXfK6KsQJ3fJHKlAKavPOKcEKBPRVKRULpPThKFILQ/VvKIQL3/X6J7cLwAStKBwNJgVzKfMMjAU9KscM9QUKK5gMYwbZ' +
  'K2IM1wanLBkMTwd0LbgLyQc6LjoLPAj4Lp4KlAgWL14J7QiWL28IOwkhMHQHcAmSMF0GhAniMC8FdgkMMfMDRAkOMa0C6QjhMGQBLQizMGgALwexMJP/OQayMMr+SAW3MAr+WwS+MFT9cAPGMKj8hw' +
  'LOMAb8nAHUMHP7rgDTMPD6vP/KMIL6xf63MCv6yv2dMO35zvx+MMn50ftVMMH52PoaMNX55PnVLwT68/iJL0n6Bfg6L6D6FvftLgT7I/akLnH7LPViLuX7MfQmLl/8MPPxLeD8KfLGLWf9G/GlLfT9' +
  'B/CLLYv+8e53LTb/L+5rLTIA4O1zLYIBwe1aLcgCy+0jLQAE+O3RLCIFQ+5rLCoGp+7zKxYHIe9vK+MHrO/jKpEIRfBSKiAJ6fC/KZAJlPEzKfAJRPKsKEIK9PIpKI4KofOoJ9cKTvQnJxgL9/SnJl' +
  '4LzAVmKFgOXAYdKQMO5gbcKakNbAedKkEN8QdfK8sMeQgoLFgMCwn6LOgLoQnDLVYLMwp+LqMKfwqmLkwJ6QocLzoITAudLxsHkQsBMNsFrgs8MIEEpAtPMBMDbgsvMJoBBgvWLx4AKwqxLwP/BQnW' +
  'LxT+5AfsLzj9yAb6L2v8sQUEMKr7ngQPMPT6jgMdMEj6gAIxMKf5cQFHMBf5XQBeMJv4Q/9uMDf4I/5pMPL3AP1PMMr33vshMMH3wfrfL9b3rPmLLwn4ovgkL1X4lvfGLrL4h/ZxLhr5dPUjLon5XP' +
  'TaLf/5QPORLXz6H/JFLQL7+/DyLJL71e+XLDH8ru4yLOT8e+3ZK6f9k+zIK7z+H+z8K0EA6usELL0B6uvnKyoDGOyoK34Ea+xPK7MF3+ziKscGbe1kKrgHD+7cKYQIwu5LKS0Jfu+1KLIJQvAdKBUK' +
  'C/GFJ1gK1vHvJoIKoPJdJp0KbPPSJa4KOPRNJcwKGgePJ+oOtwdCKG0OSQj9KOwN1gjCKWoNZAmKKuEM/QlYK2MMpQorLOYLUQvuLEQLAgyrLYkKTAzgLSMJzwxiLgIISA3aLsAGlw0nL1QFsw09L8' +
  'oDmQ0TLzQCQw2jLqIAvgwRLgz/zwv8LdX9lQpcLsT8YQmrLsn7LgjsLuH6+wYgLwv6yQVJL0X5mgRrL4v4bAONL9/3PgK3L0H3DAHjL7f2z//1L0v2jP7wL//1Rv3UL9T1AvyiL8n1xPpbL9/1jvkA' +
  'LxT2ZviQLmb2QvcfLsv2GPa7LTj37PRVLa/3wfPoLC/4lvJxLLv4bPHwK1T5RPBlK/75G+/RKrj67e02KoP7peylKVL8meuKKXL98Or0KRH/l+opKrAAgOowKkICouoOKr0D8erPKRkFbOtyKVAGB+' +
  'wAKV0HuuyCKEQIf+37JwIJQu5zJ60JFO/dJiAK8e8+Jk4KzvCjJXgKq/EHJYEKivJzJHcKbvPnI3IKGghPJoMOqAgJJ9kNJAnKJycN3wmYKNIMngpvKZcMVgtKKjcMFgwkK9QL1QzgKyULoQ2QLGAK' +
  '4Q2/LOAIeA4wLagH+g6JLUYGSA+yLbkEVQ+eLRMDHw9JLWoBsQ6xLMj/Dw7lKyv+FA3dK9r8wwtkLLf7gArcLKT6QwlKLaH5CAisLa74ywYDLsz3jQVQLvn2TQSXLjb2DgPlLoL1vgEXL+z0YgAuL3' +
  'f0//4rLyT0mf0OL/TzNvzZLufz2PqNLv3zhfkqLjX0QPixLY30DPcjLQP13/WTLIj1r/QCLBf2hPNoK7H2XPLFKlj3NvEZKg34EPBmKdH46O6pKKP5uu3iJ4L6fOwSJ2v7WOvqJon8buqMJx3+3On4' +
  'J8D/hek2KGABf+k/KPkCvukcKHkEN+rUJ9MF3upvJ/4Gq+v4JvYHeux+JtYIKe0RJswJ9e2eJZcK7+4NJfEKx+9VJJUKr/C0I0YKpPEdIxUKnfKKIv4JsQgEJa4NVAnKJfsMIgqZJokMBgtxJ2kM4w' +
  'tSKF0MqwxGKY8MhA0WKgwMKw6hKgcL6w4eKwUKIg9LK4EIsw+ZKykHMhDWK7EFfhDmKxUEkhC/K2ICahBZK6QAAhCrKur+WA+zKTv9QQ6pKeb73AxYKrj6iAvxKpb5Owp+K4L49QgDLHr3sQd/LH72' +
  'bQbzLJD1LgVqLa301wPELejzbQL+LUXz9wAbLsbyeP8bLmvy9v3/LTfydvzILSfy/Pp3LT7yjvkNLXnyL/iMLNjy4/bzK1fzrvVCK/Xzj/R9Kqr0bfO5KWT1S/LwKCj2KvEgKPf2B/BKJ9L34O5qJr' +
  'j4tu16Jar5iuxzJLD6des8JOv7WuoRJWb9fOmyJfH+/OgTJpUA1eg8JjsC/eg2Js0DaOkIJj0FC+q3JYIG3OpNJZUH0uvZJHIIlexwJHYJIO0UJJsKAe6zI3gLJO8wI6MLFvCAIjsL3fDDIaIKy/Ef' +
  'ISwKbQm5I/YMUgqOJHwMTwttJWsMOgxVJrYM+wxRJzIN+Q05KA4NzA7WKCQMRQ8vKdwKxQ93KYwJFhCkKQ0IrRDhKaAGRRETKhwFphEXKm8DyxHiKaYBrhFpKc7/ShGgKPv9mBB5J0L8Qw9PJxP7zg' +
  '0nKN/5dwzoKKf4JAuYKYD31Qk8KmX2igjWKlb1RwdsK030+gX1K1bzkQRbLIDyFAOgLM/xhwHDLEXx8f/HLOLwVv6sLKjwvvxzLJbwLfseLK3wp/muK+zwMvglK1Px0faCKt7xi/XCKYnyY/TnKFHz' +
  'VPP5Jy70PvILJw71I/EbJvb1APAkJeX21O4jJNv3pu0OI9z4jOzPIfn5fOuIIVD7OOqTIrn8JOlnIy7+gujrI9n/OugzJI4BOehPJDgDeOhEJMsEKekAJCQGGOqcIz0HHeswIzMIQOzGIvMI4+xrIi' +
  'QKWe0aImULYO7IITkMn+9RIU8MqfCoINYLXfHVHxoLZApuIpUMdAtXI4IMYgxHJPsMGQ1EJa4NHw48JugNMQ/3JkUNzA9ZJ/8L9g+JJ4gKdxDCJx8J4hDqJ5MHoBElKB4GVBJOKIsEzhJIKMgCAxMG' +
  'KOQA7RJ6J+3+hRKSJvv8yBE+JS37JBDeJFX6Tw61JXb5Aw2bJhv4uwttJ9T2dgo1KJz1MwnwKHH0/QeoKUfzqQZCKjzyNgW1KlTxqwMEK5TwDgIvK/3vZQA4K5Lvt/4fK1LvC/3kKj7vZvuLKlbvzv' +
  'kWKprvSPiGKQnw2fbbKKHwiPUQKFvxXPQiJzLyUPMaJiDzNfIUJQ70D/EMJAH13e/9Ivn1ou7fIff2Zu2nIAT4k+wnH1P5i+vOHtH6EeoQIB38q+grIVT97efQIRP/qecoIugAhOdhIq0CjOd8ImIE' +
  'J+hVIucFSOnvIfUGZ+qIIfEHo+sfIbkIw+zDIJoJKe1yIPgKze0sIDoM/u7lH/MMVfB0H+0MavHHHl0MeAsoIZcMfgwnIgUNJg0iI+gNDQ4mJIkORw8DJVIOMhCCJTINYRCxJaoLRBDMJRYKFREGJr' +
  'kInhErJhoHjRJkJqEFYROIJv0D8xN7JiECORQtJhwAJxSKJQH+tROAJO773hL6Ig36DhGHIk/50Q4+Ix75Lw0vJPf38AsaJY32xgoBJin1rwnhJszziAiyJ4XyNQdeKGTxvwXeKGvwLAQ2KZvvhQJp' +
  'KfjuzwB2KYTuE/9fKT/uV/0kKSnupPvHKEPu/vlNKI3ubPi5Jwfv8vYKJ67vZvVYJjvw7vOLJenwpfKQJMnxi/FpI8TyfvAxIs7zcO/vIOr0Su6hHw32+uxGHin3mOyCHKT4iusYHEf67OmIHZj7Qe' +
  'jsHn78T+e+H0T+FecjID8A7+ZsICQCweaoIPMDK+elIKoFU+hQIN4GsOngH60H/up7H4kIYOwbHy0JMe3OHnQKlu2EHuYLeu5LHhkN1+8JHqkNP/GZHYANkQztH94MVg31IMUN5g33IdYOFw/0Ii8P' +
  'VhCgI20O1BDiI+YMghD1I0sLihANJJwJpBFGJFEIWBJqJKUGcxOiJCcFahTBJHEDFxWuJHoBbRVUJFH/XBWdIw/92RRtItn63hOtIOv43xEjIFH4cg/WIJj4ag3EIdH3+Au+InH28ArAI930+gm6JF' +
  'fz1gicJf7xrAdoJrPwOgb1JqnvkwREJ+ru5gJ8JzruKgGPJ77tZv97J3Ttov1AJ17t4/veJnvtM/pfJs3tlvjMJUjuHPcZJQzvc/VsJHvvxvOsI+7vGfLhIorwm/DiIXPxau+cIIzyje4VH7zzw+13' +
  'HQj1jezmG1D2hOznGdn3eOtqGaX5vekDGxD76OenHLP7t+atHXD9c+YnHo7/aOZ1HpcBHubHHoEDSebpHl8FVueyHtUG4OhAHosHVOrYHVUI2Ot1HegIA+0nHQEKqe3iHHQLO+6iHOsMZu90HPkN5/' +
  'A1HFIOoQ28HmEN6w24H60Ouw7EIK4PJhCmIZIPJBEVIkQODREuIo8MexA4IukK5hBOIi0JKRKFIuEHFhOrIjcGUhTeIqwEbhX7IuYCORbjItUAoBZ+Ioj+jxaxIR789hVZIMb5yxRXHs73mhKvHWf3' +
  'DhBzHvr3uQ1eH6H3GQxjID72QguHIXj0QAqVIuHyLQmRI1/xYAiXJNTvyQYYJc7u5gQ9JX7uLQN5JcLthAGvJfDst/+rJYPs5f1bJZ3sJfzhJPvsXfpkJDntj/jlI27tSfcYI5Puy/VmIpbvNvSzIY' +
  '7wavK+IHfwh/DRH57wvO7CHl7xeu1KHZry5+xvG/PzI+yLGWz1WOxWF/X2WevEFu74hOmBGHr6lOdfGvH6J+adG5z8yOUzHNf+2+WFHAMBmeXgHA0Dh+UhHQgFZOYNHcAG+eepHKMHpek3HB8IPevS' +
  'G74Ioux/G7QJq+0/GwYLQO7+GpQMI+/MGvoNlPCmGsMOkQ6JHRQOgg53Ho0PpA+FH2EQHBE2IK4PkBFpIPgN4hB5IFAMiRB6IH8KYhGSINEIzBLKIIYH2RPuINIFKhUZITEEbhYzIV8CWRcXITQA1B' +
  'eoIMb9xBfHHzX7FRdCHrr4oBXGGwf3OxMSG732ixAJHFv3Bg73HIH3YQwMHvL1kgtQHw/0gwpwIFry6AmwIaLwFgnDIvruQgcpIxLuOwU3IxfuawN3I07t3wHQIyPsAgDcI43rG/6AI8PrZ/zmIoDs' +
  'hvpjIsbslfjuIb3sCvcyIcrt1vVeIDLvavScH4rwr/LgHpDx5vCvHRrx5+6MHMzw6+xDG3/x7OtnGfDywus0F3L0HOzQFAH2MeslFCX4Q+kEFtb5PucYGDT6nuWMGcj7F+VEGh3+V+WVGmsAI+X5Gp' +
  'YC5uRQG6kEheVeG5kGEucRG8IH4uiaGhYIneoyGpgIGOzdGZUJcO2YGbsKce5gGSsMEe8jGckNXvABGesOKA81HOgOFw84HXIQmhAyHt4Q0xGjHosPmBGzHrANlxDEHhQMzRC/HiQKBRLdHpUIjhMV' +
  'H0MHjxQtH2gF+hVTH7UDZxdqH9oBdhhJH5v/CRnQHg797hjHHWP65hfbGy74ORYRGR73xRNbGC33+hCKGYD3Sw6LGnX30wzAG4/1CAwiHY/zYguFHqjxCAsEIN/vvAnfIDnusgctIXrtjwUyIbHtpQ' +
  'N2IdnsNwLqIWrrTAAIIqbqSv6nIenqqvzwIPfrs/pjIFzspvjtHzfs4PY6Hyrt2PVTHtXuXfSKHUbwBvPCHPnx4vDXG2DyQe9gGmHxHu0IGcXwX+s8F+XxQevfFHrz4OtQEgT1BuuLEVD3++iMEyL5' +
  '4ubSFXn5F+V8F/b6Y+RaGF79yeStGMv/r+QUGRoCYOR5GUcEu+SnGWIGL+Z1GdcHGOgDGTgI+OmSGHsIhOtAGIoJ6Oz9F8IKX+67F9sLHu9+F4MNSPBWF+cOXw/UGtMPvA/8G1YRfxG+HBURMhL1HE' +
  'kPUhEBHY8NcRANHcMLVRETHfEJvhIwHW0ITxRdHfgGMxVrHfAEwhaMHTUDXxihHVgBlhl7HQn/LhrqHFz88xmzG5v5qBh8GYr3yhZnFh73SBTEFdz3bBEkF2L4wg4kGEH30w2rGQj1Xg1fGwHz9gwT' +
  'HRrxAgw+HiLvUwrrHpjtHwgtH/Ls4gUuH0rt4AN3H2TsigL/H7/qlwAwIMzpef7PHw7q5fwEH1Lr4/pmHurrvPjpHcjrwfY9HZjspPVRHFjuTfR2GwjwB/OZGuHxFPG8GSXz6+5zGKDysu3HFurwYe' +
  'sFFdnw1eqEEnfys+vUDwT02Or2Dm/2regaEV34gOaPE774keRsFSX6r+NzFpz8NOTKFij/JuQ5F5YB+eOeF+UDCOTnFyAGVOXSF90HT+dtF3EITOn1Fm0I4OqpFpsJduxbFrYKH+4WFqoLLu/aFToN' +
  'PfCpFcwOMQ+XGfUQeBCvGg8SJhIoGwsRQRJAGwUP8hBRG3YNiBBZG2gL+RFrG9sJdxOCG0UIARWfG6EGyhWpG2sEhRfHG7ACYhndG+IAuRquG3v+ThsDG6r75BqWGdb4TRkRFwP3VhfDEyj3zxQiE0' +
  '/4zRGfFOf4rQ/qFcj2aw/5F6P0MA8HGqvySQ5rG3nwxwxTHIru4wryHAntjAgtHXDsNgYrHeTsGwR5HfHr2QISHh3q4wBVHvrop/75HTHpGf0fHZ3qFPtuHHHr1fjjG2vrrfY6GxbsTvVUGtHtP/Rg' +
  'Gcrv9fJ1GL7xTPGKF43z6O5HFmfz8+2EFHXx2OvQEvTvquooEF3xqOtbDQPzqeplDH/1WeiyDoP3FuZPEQH4CORdE1j5+uKOFNj7n+PqFIL+luNjFRABruO/FYADceMfFtEFiOQnFtEHiObWFa4Im+' +
  'hZFXMIaOoFFXEJMey3FGUK7O1yFGgLJO81FPkMNfD/E6MOOQ95GDESLBE8GXkShBJ9GeIQLRKNGc4OvxCcGTgNxBCqGRcLSRK0GX0J2RPFGdgHexXWGSAGWhbqGdYDOhgCGhYCZhoYGnIA1RvcGfD9' +
  'XhwUGfr6vBtuFxv45RmkFI/26RcjERf3WRV9EH74EhIAEvr4IREBFF32YhGjFpT0nRBIGCvyBg9eGQ3wXw1QGhjueAsBG2Ds+QgtG+zriwYpG3/sVwR8G37rJQMkHIPpLgF4HDHo1P4jHFToP/0+G9' +
  'vpSPt4Gvfq9PjdGSHrpPY0GabrE/VOGGHtMfRJF43v4/JRFqDxevFQFcTz7+4MFAv0Lu1oEk3y0uykELHv9erZDTHw0+vkCgXyc+reCXf0AuhVDI/2p+UUDz73f+NPEY/4SOKmEhr76eIVE+L9VeN8' +
  'E4gAc+PiExUD+OJSFHYFzuN2FLEHw+U9FOcI7+fAE6oIEOpkEwgJ7OsWEwoKrO3PEi4LC++PErwML/BVEnUOpQ8xFysTthGqF6ISsRLOF7EQCxLcF5oOpRDrF9wMxxACGJoKRBIMGNUIHBQJGFYHnh' +
  'UbGGIFuhYxGA0D9Bg/GIoBYRtOGAUA5RwGGGb9Xh0fF0v6gxxAFWj3exo5Eh72jRiGDgL3yBXTDUz4cxKTDw74ShPVEsz2lRKcFA30ghD5FQ/yNA6QFwXx1gxLGKDu9wv0GBnsaAkrGWvr4gYpGRns' +
  'lQSBGQvrbwM2Gu3oeAGZGnDnAP9NGnvnT/1kGQrpfvuCGH3qHPnXF+jqqPYsF0Lr5vRFFvnsC/Q0FUXv0/ItFIbxofEXE+nz/+7HEXv0RO0LEJHy1e1vDrzvuOunCxbvHexyCAfxMepsB0XzpucHCo' +
  'D1M+XdDHj28+JDD8r3n+G6EGf6EOJIEVv9POOXEfP/SuMFEp8Cn+KCEhIFLOO+En0HAeWfEg0JTOc0EigJh+nDEQIJnetzEb8Jbu0rEfIK7e7qEIAMKfCsEEQOLBDDFdYTFxIJFqsSwBIdFoEQ3REt' +
  'FmgOkBA+FnsM0RBVFiMKWBJdFkYIUxRPFsUGthVmFpsERhdzFmgC1Bl+FjoBVxyCFpv/7B0tFtz8UR4nFZ35Ph0NE7z2DBvOD7D1NxnrC/T2LRY5Cxn44RJKDdH2lRTGEF72JRJGEnn00Q93FJrzlQ' +
  '2LFbDx3gwrFt3udAzjFhns4AkiFxjrOAcpF7fr1ASGF5nquQNJGFnowAG5GLXmLP90GKnmTf2PFzTotfuOFgHqR/nSFarqtPYlFefqw/Q7FJTs0fMjE/fuxfIKEmvxw/HdEAH0EO9/D9n0de2pDazy' +
  's+4jDNbvuOyFCSPuaOwFBv7v3ukfBdfxQ+fNB1L0vOSnCrT1ZeI5DQT3+ODQDrX5VeFvD8384eK8D1v/JeMqECQCXOKxEKsEn+ICETsHS+T7EBsJqOakEJIJ8+gpEDQJN+vQD5cJMu2ID7QKz+5FD0' +
  'QMJPAFDxAOqRA7FEQUVxJjFKQSuRJuFFIQpBGAFDgOfhCSFBkM3BCoFK0JdBKtFL4HfxScFCUG5hWyFNsD8xe1FO0BvBq9FPwASB21FDD/7B5SFFH8Oh8tE+/48B3UEBv2mxtoDTX13xlKCbH2pRau' +
  'CKD3OhSOC7b1RBTBDs73tBEEEXj2Jg+nEsX0nw1aE/Tx1w1FFP7u9QzTFDHsXAoWFfDqjgcrFVjrFAWNFSfqAwRdFsfnBwLYFgDmWP+aFt7lT/23FWPn3vuhFGnpb/nQE1fqwPYfE4rqpvQxEjPskP' +
  'MTEafuu/LpD07x2PGhDgz0HO82DSn1t+1GC7Tyau/ACervz+1jB1rtieyqA8TudukTAxzw1OarBQPzReR0CO/01+EvC0H2T+DqDAH5o+CTDTz8deLkDcP+/eJTDqMBKuLgDkQEJOJFD/EGnuNUDxgJ' +
  'AOYPD+YJY+iUDoYJxeouDo8J7+zkDX4Ksu6hDQYMIfBeDdsNEhGmEowUfxK6EpUSoxLBEiUQaBHVEgcOcRDmErgL6hD7EjcJkRL9EjQHpRTsEn4FQBb6EjMDsRj3EpgBoxv8Er8ANx7nEsT+5h94Es' +
  'P7HyA1ET/4mR6UDor1IhwFC6v0KxqyBvj1yhYrBuj2qRM4CWb2lBN3DLP4FhFKD/f3zA6KEHH1Hg46ETLykA5DEivvcw3CEk/s1AoLE9nq5QcvE/jqVAWVE7bpTgRxFDbnTwL4FE3lhv/AFBblWP3e' +
  'E5jmA/y3EsvokvnTEe/pyfYZESfqiPQoEMnrdvP/Dl7utPLODSvx1/FkDAn0Fu/rCnv1DO7oCLny9O9HB+Pv3+41BbLsYOyWAR/t8uh1AQPuWOauA4bxzeNMBhD0SeEmCYX1nd8KC0j4+N+0C6b7Ae' +
  'IPDC3+0eJ9DB0BC+IODeADuOGFDaAG++KqDQUJV+V4DSoK2OcEDfMJSuqQDKUJouxADFYKlO79C8kLIPC4C6INZxEIEbsUlBIQEYIShBIWEfsPMhEqEc8NaRA7EVcL/RBNEcMIsBJOEaoGyBRAEdIE' +
  'uRZBEacCehk6EWQBixw6EYIAIh8aEVb+2SCdEDD7BSFCD4r3PB9NDBf1nxyiCBf0QxoqBAv1kBYCBGr1ghPNBiD36xIqCof5dxBUDSD51g5dDuf10g4sD33yUg9DEFXv7A2uEHTsRQv/ENLqPAg1EZ' +
  'nqlAWeEUbpmgSHEqjmlwIYE57ktP/nEk/kZf0EEtLlJ/zOECvosfnaD3vp0PYTD7vpfPQXDnLrCvT6DE3utvK0C/bwYvE3CrbzEu+WCNH1au6VBq/yNvC8BK7vp+/fAhHs6Ot4ANzqTuiBAJHrvuUG' +
  'ArXvT+NHBOryyuASB+b03t40CYf3WN/SCQj7iOE6Cpn9neKqCpQABOI+C4ADX+HEC0oGZOL+C+YIseTeC1wKTud1C2IKy+n2CtgJS+yeCkIKcO5ZCpELIfATCmcNqhFmD9oUmxJnD24SYBJsD9MPBB' +
  'GBD5ENZRCRD/YKFRGgD1AI1xKgDyEG8BSWDyQETheHD0YCTRp/D1IBbx13D0EACiBOD+j9xiHFDpj67CFTDcX2zB/1Cen0Hh06BrvzChq+AdfzqhZeAan1dRSrBDv4PRLJBx/6zg9CCwP6fQ9FDDf2' +
  'UxCkDfryBRA8Do7vTw6ZDrPsqAvxDtzqlAg+Dzzq1gWmD9no6ASdEBzm3wI4EfTj5f8PEYvjdP0qEA7lSfzlDonn1PnjDQjp3/YIDWTpd/QHDDDrD/TZCjDuufH+CVzwaO9RCRXzo+3mBlH1iu4rBM' +
  '3ynO9iAibvOu94AB7rg+t4AFLow+d4APLoD+UMAXntnOKzAkXxdODoBGb0Jt5iB7f2zd7tB1r6EuFnCAb9X+LaCAwACuJuCSADGOEBCu8F2eFPCrsIDeRCCn8KwebkCcUKTulfCR8K6+v9CEIKQ+62' +
  'CGELI/BwCCgN3hHBDe8UmBK+DVkSORLDDawP3RDYDVANYxDnDZUKMhH0Dd8HBRPyDZ0FQRXkDZ0D9xfODRACIhvGDUkBUh6zDQIAACGFDYz9SSLYDN75wSJUC/P1LCCUB/30Vh2sA5rzIBmEALLxhx' +
  'V4AHXzkBNnAoP3YRFkBQL6Gg8VCVH6uBCUCvv2ZBHCC2PzghAqDOrvnQ6DDAft9wvhDPzq4QhBDf/pHgawDWvoOgW1DpLlKANXD0/jFgA2D8vigv1RDkvkXfz+DOPmCfrnC7ro/vb7CjTpbvT3Cf3q' +
  'vfPDCBXu5fHmB+fwou5rB1Dy7uubBXD06+zUApbx7u2wAnftme6+Af7oPOt4ALXlUed4AFnmcOSSABHr2uHoASjvzd95BFnylN2QBcT1fN4KBoX5ouCTBnH8G+ILB4X/BuKhB7sC4eA/CJMFW+GfCI' +
  'YIbeOkCJUKMeZTCCAL1ejLB3cKh+teB1UKD+4SBzwLJfDNBucMBhIbDP0UjRIWDEQSERIcDIYPuhAwDAwNYxA/DDQKURFJDG8HPBNDDB8FrhUvDDYDqhgYDPoB9xsNDEUBKh/oC7f/cSGyC7H8BSGl' +
  'C6P4cyGLCl70WyD1BUTz+BxoAnTxAhh4AETvUxR4ABTxZBIFAbn1VBA0A1b5Hg4AB4f6oA+fCOr26BGuCd7zAxEUCkTw3g5wCmbtLgzUCjXrCQk7CwXqeAa/C/vnkwXQDAjlcQN2Da/iSQBdDQ/ijv' +
  '16DIbjYPwbCzPmP/rtCWHoKvfvCCHpaPTiB9Lq5/LaBsftgPHIBenwg+5cBU7ziepxBEnzWuv9AervP+zjArzrgO0ZAx/n5OowAS7j4OZ4AL7j3+N4AJ7oM+GMAebs3t6yA4bwfd26A6n0bd40BI74' +
  'MeDABN370uE+BQD/AOLVBVQCteB8BjcF6eDuBkoI0uIFB58KnuXBBnMLYOg8BuMKIOvBBX0K0e1vBSYLJPAsBaMMJBJ2CgYVfBJwCjAS5hF1CmAPnBCJCsUMZRCXCtMJchGeCv8GfxOUCqsELxZ6Cu' +
  '0CYhlmCgUCxxxTCi8Bzh8gChD/oyH7CZ/7mSDSCYz37R+GCRPz+x/vBDTxOByaASnv1RZ4AN7sCxN4AMHuIRF4AJbzSw9gAfL3Dw0LBf/5ZBDnBir4JBKcB4r0PxH9B83wEg9eCM7tXgzICHXrOgk1' +
  'Cfbp5gbUCYbn8AXsCn3kuwOWCxLifACEC1jhmf2mCr7iS/w+CXjlbfr0B/nnYPfnBh7pfvTRBc7q+vLBBOXt2vC3A8jwZu2IA6fyv+m7BD/xxOmfASzux+pYAszp+utIBHnlSepeAtrgeOZ4AB/hRO' +
  'N4ADDm1OA4AqfqNd5RAuju+N0KAmjzs95xAoP3wt/xAjz7YuF4A4T+++ELBOkBlOC5BNwEguA7BQgIPeJlBZ4KC+UuBboL7uexBF4LuOopBLwKi+3NAygLIfCNA1cMPBLQCAwVZhLKCBwSuRHQCDoP' +
  'ghDiCH4MaBDwCHMJlRH1CJEGzxPmCEUEwRbICMICJBq5CC8Cgx2WCOYANCBjCDD+ySFLCHj6xiGuCCX2FyFpCITxhh82BAnvThtGAdTsohV4AH3qtRF4AHXsug94AHbxCQ54ABf24gzEAjP6rRDbBC' +
  'H5QBKNBUf1ZhHqBWTxOA9OBkDuhwy+BrvrhQk0B8bpYgfuBw3nTwYKCfDjBAS4CXXhrwCrCaXgo/3RCPfhCPxvB6vkf/oABnPnqvfjBD7pnPTBA87qqvKsAs7tvO/wAT/wC+zuAeXxI+gnA+LwD+ja' +
  'AZTsF+k+Az7oWOpkBdnjb+m/A7neAOb2AIveuuJ5AMHj+9/qAXvowd7CAGLtC9/AAA/yit/2AFv2FeAyAVv6zOC4AQr+6+FDAnUBfOD3AoEEJ+CIA8EHruHEA5IKeOSaA/ULeeckA80LUOqUAggLPe' +
  '0uAkcLAfDoAUEMTBIrBxAVShIlBwgSiBEsBxUPaxA9BzUMbRBJBxIJvBFMByUGLxQ3B+8DWhcYB64C3hoHBy0CJx7bBm0AbyCwBjn9kyGxBjP5fSIkB9j03yHsBgHw1B4RBM7sUxpAAYnqcxR5ABvo' +
  'ZBB4ACfqRQ54AGPvewx4AFn0iAylAEH5oxCoAsr5jxJ/A/r1jhHZA/rxTg9DBLzupwyyBP7r9gk9BXjp7gcPBo7mrQYpB2LjTgTcB9bg4gDUB/Lfsv37BjbhyfufBd7jZ/oYBM/my/fdAgzpw/SvAe' +
  'rq6fHEAFLtgO54AFLvsup4AALxs+a9AcjvVebTAlXrf+eXBPbmquhoBjfibOgtBbjcduXHAQ7cF+J4AF/hu994AK/maOB4AN7ro+B4AKnwEOF4ABf1hOF4AD353OF4ACz9u+GEAOcAcOA2ASME4N/U' +
  'AXMHJuEjAnwK5OMGAicM/uaWAS0M5ekAAVAL6eyWAI8Lmu94APMM';
