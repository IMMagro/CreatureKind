import * as THREE from 'three'
import { delta, H, rng, W, type Terrain } from '../engine/terrain.ts'

const SIZE = 400,
  STEP = 10
const color = (hex: number) => new THREE.Color(hex)
const palette = {
  abyss: color(0x173f63),
  deep: color(0x1f7698),
  shallow: color(0x68c4b0),
  sand: color(0xd0a878),
  moss: color(0x3f8a5c),
  meadow: color(0x2f7458),
  hill: color(0x6d9a5a),
}
const smooth = (a: number, b: number, v: number) => THREE.MathUtils.smoothstep(v, a, b)

/** Colore del suolo a una certa altezza; `grain` (−1…1) lo macchia un poco. */
function tint(h: number, grain: number, out: THREE.Color) {
  h += grain * 2.5
  if (h < 0) {
    out.copy(palette.sand).lerp(palette.shallow, smooth(0, 26, -h) * 0.75)
    out.lerp(palette.deep, smooth(30, 80, -h)).lerp(palette.abyss, smooth(80, 190, -h))
  } else {
    out.copy(palette.sand).lerp(palette.moss, smooth(11, 20, h))
    out.lerp(palette.meadow, smooth(22, 55, h)).lerp(palette.hill, smooth(60, 125, h))
  }
  return out.multiplyScalar(1 + grain * 0.07)
}

/** Il terreno a riquadri: ognuno si sposta dove la sua copia è più vicina, così il mondo non ha bordi. */
export class Ground {
  group = new THREE.Group()
  private tiles: { mesh: THREE.Mesh; x: number; y: number }[] = []

  constructor(map: Terrain) {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })
    const random = rng(map.seed ^ 0x3d3d)
    const cols = W / STEP,
      grain = Float32Array.from({ length: (cols * H) / STEP }, () => random() * 2 - 1)
    const n = SIZE / STEP + 1,
      c = new THREE.Color()
    const index: number[] = []
    for (let j = 0; j < n - 1; j++)
      for (let i = 0; i < n - 1; i++) {
        const a = j * n + i
        index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1)
      }
    for (let y = 0; y < H; y += SIZE)
      for (let x = 0; x < W; x += SIZE) {
        const at = new Float32Array(n * n * 3),
          normal = new Float32Array(n * n * 3),
          tone = new Float32Array(n * n * 3)
        for (let j = 0; j < n; j++)
          for (let i = 0; i < n; i++) {
            const k = (j * n + i) * 3,
              px = x + i * STEP,
              py = y + j * STEP,
              h = map.height(px, py)
            at.set([i * STEP - SIZE / 2, h, j * STEP - SIZE / 2], k)
            const v = new THREE.Vector3(
              map.height(px - STEP, py) - map.height(px + STEP, py),
              2 * STEP,
              map.height(px, py - STEP) - map.height(px, py + STEP),
            ).normalize()
            normal.set([v.x, v.y, v.z], k)
            tint(h, grain[((py % H) / STEP) * cols + (px % W) / STEP], c)
            tone.set([c.r, c.g, c.b], k)
          }
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.BufferAttribute(at, 3))
        geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
        geometry.setAttribute('color', new THREE.BufferAttribute(tone, 3))
        geometry.setIndex(index)
        const mesh = new THREE.Mesh(geometry, material)
        mesh.receiveShadow = true
        this.tiles.push({ mesh, x: x + SIZE / 2, y: y + SIZE / 2 })
        this.group.add(mesh)
      }
  }
  follow(focus: THREE.Vector3, far: number) {
    for (const { mesh, x, y } of this.tiles) {
      const dx = delta(x - focus.x, W),
        dy = delta(y - focus.z, H)
      mesh.position.set(focus.x + dx, 0, focus.z + dy)
      mesh.visible = Math.hypot(dx, dy) < far + SIZE
    }
  }
}

/** Il pelo dell'acqua: onde piccole, riflesso del cielo di taglio, trasparente dall'alto. */
export function sea() {
  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    { time: { value: 0 }, sky: { value: color(0xbfe6ee) }, sun: { value: new THREE.Vector3(0, 1, 0) }, day: { value: 1 } },
  ])
  const material = new THREE.ShaderMaterial({
    uniforms,
    fog: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec3 at;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        at = world.xyz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <fog_pars_fragment>
      varying vec3 at;
      uniform float time, day;
      uniform vec3 sky, sun;
      vec2 slope(vec2 p) {
        vec2 s = vec2(0.0);
        s += vec2(0.8, 0.6) * cos(dot(p, vec2(0.8, 0.6)) * 0.055 + time * 1.1);
        s += vec2(-0.5, 0.86) * cos(dot(p, vec2(-0.5, 0.86)) * 0.083 - time * 1.4);
        s += vec2(0.95, -0.3) * cos(dot(p, vec2(0.95, -0.3)) * 0.14 + time * 2.0) * 0.6;
        s += vec2(-0.2, -0.98) * cos(dot(p, vec2(-0.2, -0.98)) * 0.21 + time * 2.3) * 0.5;
        return s * 0.07;
      }
      void main() {
        vec2 s = slope(at.xz);
        vec3 n = normalize(vec3(-s.x, 1.0, -s.y));
        vec3 eye = normalize(cameraPosition - at);
        bool under = eye.y < 0.0;
        if (under) n = -n;
        float grazing = pow(1.0 - max(dot(n, eye), 0.0), 3.0);
        vec3 body = mix(vec3(0.02, 0.10, 0.18), vec3(0.16, 0.55, 0.60), day);
        vec3 c = mix(body, sky, under ? 0.35 : clamp(grazing, 0.0, 1.0) * 0.75);
        float glint = pow(max(dot(reflect(-sun, n), eye), 0.0), 120.0) * day;
        c += glint * vec3(1.0, 0.95, 0.8);
        gl_FragColor = vec4(c, clamp((under ? 0.35 : 0.24) + grazing * 0.55 + glint, 0.0, 0.95));
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), material)
  mesh.renderOrder = 2
  return mesh
}
