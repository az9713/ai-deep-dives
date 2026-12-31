import { THREE, V, C, rng } from './kit.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
/** Side-view jumping body. plats = [[x0, x1, top], ...] */
export class Body {
  constructor(o = {}) { Object.assign(this, { x: 0, y: 0, vx: 0, vy: 0, speed: 5, jump: 9.4, g: 25, coyote: .1, buffer: .1, ground: true, since: 0, want: 9, jumped: false }, o); }
  press() { this.want = 0; }
  step(dt, dir, plats) {
    this.vx = dir * this.speed; this.x += this.vx * dt; const was = this.y; this.vy -= this.g * dt; this.y += this.vy * dt; let on = null;
    for (const p of plats) if (this.x > p[0] - .12 && this.x < p[1] + .12 && was >= p[2] - .02 && this.y <= p[2] && this.vy <= 0) on = p;
    const landed = on && !this.ground; if (on) { this.y = on[2]; this.vy = 0; this.since = 0; this.jumped = false; } else this.since += dt; this.ground = !!on; this.want += dt;
    if (landed) this.onland?.();
    if (this.want <= Math.max(this.buffer, dt * 1.01) && !this.jumped && (this.ground || this.since <= this.coyote)) { this.late = this.since; this.vy = this.jump; this.jumped = true; this.ground = false; this.want = 9; this.onjump?.(this.late); }
  }
  /** Put a hero model on the body and pick its movement. */
  pose(h, dt) { h.position.set(this.x, this.y, h.position.z); if (this.vx) h.rotation.y = this.vx > 0 ? Math.PI / 2 : -Math.PI / 2; h.play(this.ground ? (this.vx ? 'Running_A' : 'Idle') : 'Jump_Idle', { fade: .08 }); h.mixer.update(dt); }
}
const top = new THREE.MeshStandardMaterial({ color: '#6cb545', roughness: .9 }), soil = new THREE.MeshStandardMaterial({ color: '#8d6748', roughness: .95 });
export function blocks(s, plats, { z = 0, depth = 3, down = 5, parent } = {}) {
  for (const [a, b, y] of plats) { const w = b - a, m = (a + b) / 2; s.mesh(new RoundedBoxGeometry(w, .5, depth, 3, .16), top, m, y - .25, z, parent); s.mesh(new RoundedBoxGeometry(w - .16, down, depth - .16, 3, .12), soil, m, y - .3 - down / 2, z, parent); }
}
/** Sky, sun and a few far hills for the side-view demos. */
export async function backdrop(s, { shadow = 14 } = {}) {
  s.scene.background = C('#9fd3ee'); s.scene.fog = new THREE.Fog('#9fd3ee', 24, 90); s.scene.add(new THREE.HemisphereLight('#dff1ff', '#7a8a5a', 2)); const r = rng(3);
  for (let i = 0; i < 16; i++) { const k = 5 + r() * 9, m = s.mesh(new THREE.SphereGeometry(k, 24, 14), new THREE.MeshStandardMaterial({ color: C('#79b96a').lerp(C('#5f9fae'), r()), roughness: 1 }), (i - 8) * 9 + r() * 5, -8 - r() * 2, -26 - r() * 22); m.castShadow = false; }
  s.renderer.toneMappingExposure = .95; return s.sun({ dir: [5, 9, 7], power: 2.6, size: shadow });
}
