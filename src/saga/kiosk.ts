import * as THREE from 'three';

/** Where it is built: nowhere near anything. */
const AT = new THREE.Vector3(0, 1500, 0);

/**
 * The telephone kiosk on the mainland, in the dark, with somebody in it. The sergeant tells of the call, and this is the picture for it.
 * It carries its own night, so it can be shown in the middle of a morning. Who it is must never be told from it: a back, a cap and an arm.
 */
export class Kiosk {
  readonly object = new THREE.Group();
  private man = new THREE.Group();
  private arm = new THREE.Group();
  private kept: { dispose(): void }[] = [];
  private lit: THREE.ShaderMaterial[] = [];

  constructor() {
    const { object, man, arm } = this;
    object.position.copy(AT);
    const plain = (color: number, more: THREE.MeshBasicMaterialParameters = {}) => this.keep(new THREE.MeshBasicMaterial({ color, fog: false, ...more }));
    const put = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, to: THREE.Object3D = object) => {
      const m = new THREE.Mesh(this.keep(geometry), material);
      m.position.set(x, y, z);
      to.add(m);
      return m;
    };
    const drawn = (fragment: string, more: THREE.ShaderMaterialParameters = {}) => {
      const m = this.keep(new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uLit: { value: 1 } },
        vertexShader: 'varying vec3 vAt; varying vec2 vUv; void main() { vAt = position; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec3 vAt; varying vec2 vUv; uniform float uTime, uLit;
          float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
          float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
          void main() { ${fragment} }`,
        ...more,
      }));
      this.lit.push(m);
      return m;
    };

    // The night, with a hill in it.
    put(new THREE.SphereGeometry(60, 40, 24), drawn(`
      vec3 d = normalize(vAt);
      float a = atan(d.x, d.z);
      float hill = 0.07 + 0.05 * sin(a * 2.0 + 1.0) + 0.025 * sin(a * 5.0) + 0.006 * sin(a * 23.0);
      vec3 sky = mix(vec3(0.050, 0.068, 0.098), vec3(0.008, 0.012, 0.022), smoothstep(0.0, 0.7, d.y)) * (0.75 + 0.5 * soft(vec2(a * 3.0 + uTime * 0.02, d.y * 9.0)));
      gl_FragColor = vec4(mix(vec3(0.004, 0.006, 0.009), sky, smoothstep(hill - 0.004, hill + 0.004, d.y)), 1.0);
      #include <colorspace_fragment>`, { side: THREE.BackSide }));
    // A wet road, and the light of the one bulb on it.
    put(new THREE.CircleGeometry(40, 64), drawn(`
      vec2 p = vAt.xy;
      float d = length(p);
      float road = smoothstep(2.9, 2.6, abs(p.y + 3.2));
      float grit = soft(p * 26.0) * 0.5 + soft(p * 7.0) * 0.5;
      float bars = 0.55 + 0.45 * smoothstep(0.1, 0.35, abs(fract(atan(p.x, -p.y) * 2.6) - 0.5));
      float fall = uLit * 1.9 / (1.0 + d * d * 0.55) * bars;
      float pool = smoothstep(0.52, 0.66, soft(p * 1.3 + 4.0)) * road;
      vec3 c = vec3(1.0, 0.70, 0.38) * fall * (0.10 + 0.16 * grit) * mix(0.55, 1.0, road);
      c += vec3(1.0, 0.76, 0.46) * pool * uLit * 0.26 * smoothstep(1.3, 0.0, abs(p.x + 0.03 * sin(p.y * 9.0 + uTime))) * smoothstep(7.0, 0.5, d);
      c += vec3(0.008, 0.011, 0.016) * (0.6 + grit);
      gl_FragColor = vec4(c * smoothstep(40.0, 12.0, d) + vec3(0.004, 0.006, 0.009), 1.0);
      #include <colorspace_fragment>`)).rotation.x = -Math.PI / 2;

    // Concrete, and glass on three sides from the knee up.
    const wall = plain(0x33332b);
    const edge = plain(0x57523f);
    const green = plain(0x12261b);
    const [W, H] = [0.46, 2.35];
    for (const [x, z] of [[-W, -W], [W, -W], [-W, W], [W, W]]) put(new THREE.BoxGeometry(0.09, H, 0.09), wall, x, H / 2, z);
    put(new THREE.BoxGeometry(1.14, 0.1, 1.14), edge, 0, H + 0.05, 0);
    put(new THREE.BoxGeometry(0.98, 0.1, 0.98), wall, 0, H + 0.15, 0);
    put(new THREE.BoxGeometry(1.2, 0.08, 1.2), wall, 0, 0.04, 0);
    const glass = drawn(`
      float mist = 0.5 + 0.5 * soft(vUv * vec2(5.0, 9.0) + 3.0);
      float low = smoothstep(0.25, 0.75, vUv.y + 0.18 * soft(vUv * 6.0));
      float run = smoothstep(0.93, 1.0, soft(vec2(vUv.x * 46.0, vUv.y * 1.3 - uTime * 0.03)));
      gl_FragColor = vec4(vec3(1.0, 0.80, 0.52) * (0.62 + 0.38 * vUv.y), uLit * (mix(0.24, 0.045, low) * mist + 0.10 * run));
      #include <colorspace_fragment>`, { transparent: true, depthWrite: false, side: THREE.DoubleSide });
    for (const [x, z, turn] of [[0, W, 0], [0, -W, 0], [W, 0, 1], [-W, 0, 1]]) {
      const side = new THREE.Group();
      side.position.set(x, 0, z);
      side.rotation.y = (turn * Math.PI) / 2;
      object.add(side);
      put(new THREE.BoxGeometry(0.86, 0.46, 0.04), green, 0, 0.3, 0, side);
      put(new THREE.PlaneGeometry(0.84, 1.5), glass, 0, 1.28, 0, side).renderOrder = 6;
      for (const y of [0.78, 1.03, 1.28, 1.53, 1.78]) put(new THREE.BoxGeometry(0.84, 0.022, 0.03), green, 0, y, 0, side);
      put(new THREE.BoxGeometry(0.86, 0.05, 0.06), green, 0, 2.03, 0, side);
      put(new THREE.PlaneGeometry(0.84, 0.2), this.sign(), 0, 2.17, x + z > 0 ? 0.03 : -0.03, side).rotation.y = x + z > 0 ? 0 : Math.PI;
    }
    // The box on the back wall of it, and the bulb.
    put(new THREE.BoxGeometry(0.3, 0.44, 0.14), plain(0x15171a), 0.12, 1.4, -W + 0.12);
    put(new THREE.SphereGeometry(0.032, 12, 8), plain(0xffd89a), 0, 2.02, 0);
    const halo = put(new THREE.PlaneGeometry(5.2, 5.2), drawn(`
      float d = length(vUv - 0.5) * 2.0;
      gl_FragColor = vec4(vec3(1.0, 0.72, 0.40) * uLit * (0.13 * exp(-d * 6.0) + 0.035 * exp(-d * 2.0)) * smoothstep(1.0, 0.6, d), 1.0);
      #include <colorspace_fragment>`, { transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }), 0, 1.7, 0);
    halo.renderOrder = 9;
    halo.name = 'halo';

    // Him. Nothing but the shape of a coat and a cap.
    const cloth = plain(0x070809);
    const back = new THREE.LatheGeometry([[0.2, 0], [0.225, 0.3], [0.21, 0.62], [0.235, 0.92], [0.2, 1.06], [0.085, 1.13], [0.06, 1.2]].map(([x, y]) => new THREE.Vector2(x, y)), 24);
    put(back, cloth, 0, 0.42, 0, man).scale.z = 0.66;
    for (const x of [-0.09, 0.09]) put(new THREE.CapsuleGeometry(0.07, 0.42, 4, 10), cloth, x, 0.28, 0, man);
    put(new THREE.SphereGeometry(0.105, 20, 14), cloth, 0.015, 1.68, -0.03, man).scale.set(0.92, 1.12, 1);
    put(new THREE.SphereGeometry(0.135, 20, 12), cloth, 0.015, 1.755, -0.04, man).scale.set(1, 0.42, 1.12);
    // The arm that holds it to his ear.
    arm.position.set(0.215, 1.43, 0);
    put(new THREE.CapsuleGeometry(0.058, 0.24, 4, 10), cloth, 0.06, -0.11, -0.03, arm).rotation.z = 0.42;
    put(new THREE.CapsuleGeometry(0.05, 0.24, 4, 10), cloth, 0.035, 0.03, -0.09, arm).rotation.set(-0.35, 0, 0.42);
    put(new THREE.CapsuleGeometry(0.026, 0.15, 4, 8), plain(0x020202), -0.09, 0.24, -0.07, arm).rotation.x = 0.2;
    man.add(arm);
    man.position.set(-0.02, 0.06, 0.04);
    object.add(man);
    // A pole, and the wire going off to the barracks.
    const pole = plain(0x020303);
    put(new THREE.CylinderGeometry(0.07, 0.1, 7, 10), pole, 4.2, 3.5, -4.5);
    put(new THREE.BoxGeometry(1.1, 0.08, 0.08), pole, 4.2, 6.5, -4.5);
    for (const x of [-0.45, 0.45]) {
      const wire = new THREE.CatmullRomCurve3([[4.2 + x, 6.6, -4.5], [10 + x, 5.6, -12], [17 + x, 6.4, -21]].map(([a, b, c]) => new THREE.Vector3(a, b, c)));
      put(new THREE.TubeGeometry(wire, 30, 0.012, 4), pole);
    }
    object.traverse((o) => (o.castShadow = o.receiveShadow = false));
  }

  private keep<T extends { dispose(): void }>(x: T): T {
    this.kept.push(x);
    return x;
  }

  private board: THREE.MeshBasicMaterial | null = null;
  private sign(): THREE.MeshBasicMaterial {
    if (this.board) return this.board;
    const c = Object.assign(document.createElement('canvas'), { width: 512, height: 122 });
    const g = c.getContext('2d')!;
    g.fillStyle = '#cdb67c';
    g.fillRect(0, 0, 512, 122);
    g.fillStyle = '#17301f';
    g.font = "78px 'Uncial', Georgia, serif";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('TELEFÓN', 256, 68);
    const map = this.keep(new THREE.CanvasTexture(c));
    map.colorSpace = THREE.SRGBColorSpace;
    return (this.board = this.keep(new THREE.MeshBasicMaterial({ map, fog: false })));
  }

  /** `t` seconds into it. He talks low, and he hangs up. */
  frame(t: number, position: THREE.Vector3, target: THREE.Vector3, upright: boolean): number {
    const flick = 0.94 + 0.06 * Math.sin(t * 31) * Math.sin(t * 3.7);
    for (const m of this.lit) {
      m.uniforms.uTime.value = t;
      m.uniforms.uLit.value = flick;
    }
    const down = THREE.MathUtils.smoothstep(t, 5.2, 5.7);
    this.man.rotation.set(0.05 + 0.02 * Math.sin(t * 1.9) + 0.06 * down, 0.35 * Math.sin(t * 0.7) - 0.25, 0.015 * Math.sin(t * 1.3));
    this.arm.position.y = 1.43 - 0.16 * down;
    this.arm.rotation.x = -0.9 * down;
    const far = (upright ? 7.6 : 7) - 0.2 * t;
    const a = 0.62 - 0.012 * t;
    position.set(AT.x + Math.sin(a) * far, AT.y + 1.05, AT.z + Math.cos(a) * far);
    target.set(AT.x + (upright ? 0.1 : 0.9), AT.y + 1.45, AT.z);
    this.object.getObjectByName('halo')!.lookAt(position);
    return upright ? 44 : 36;
  }

  dispose(): void {
    this.object.removeFromParent();
    for (const k of this.kept) k.dispose();
  }
}
