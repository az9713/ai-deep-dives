import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { WORDS } from './words.js';

export { THREE };
export const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep;
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const C = c => new THREE.Color(c);
/** Repeatable random numbers, so a scene looks the same on every visit. */
export const rng = (s = 1) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** Halton sequence: evenly spread sample points. */
export const halton = (i, b) => { let f = 1, r = 0; i++; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
export const NOISE = /* glsl */`
float hash21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+1.),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
`;

const el = (tag, cls, parent, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; parent?.append(e); return e; };
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One live demo: a canvas, its scene and its controls. */
class Stage {
  constructor(def, i, host) {
    this.def = def; this.i = i; this.NOISE = NOISE; this.t = 0; this.set = () => {}; this.sliders = []; this.kind = 'free'; this.touched = false; this.frame = 0;
    const card = this.card = el('section', 'demo', host); card.id = 'demo-' + (i + 1);
    el('h2', '', card, `<b>${'ABC'[i]}</b> ${def.title} <span>${def.hint}</span>`);
    this.box = el('div', 'stage', card); this.bar = el('div', 'bar', card); this.bar.addEventListener('pointerup', () => setTimeout(() => document.activeElement?.blur())); // after a mouse or finger, Space must jump, not press the last button again
    this.canvas = el('canvas', '', this.box); this.canvas.setAttribute('role', 'img'); this.canvas.setAttribute('aria-label', `${def.title}. ${def.hint}`);
    this.wait = el('div', 'wait', this.box, 'Loading…');
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(40, 16 / 9, .05, 400); this.fov = 40;
    this.drawFn = () => this.renderer.render(this.scene, this.camera);
    this.pointer = { x: 0, y: 0, down: false, over: false }; this.ray = new THREE.Raycaster();
  }
  async start() {
    if (this.started) return this.ready; this.started = true;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    r.toneMapping = THREE.ACESFilmicToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
    this.resize(); new ResizeObserver(() => this.resize()).observe(this.box);
    const move = e => { const b = this.canvas.getBoundingClientRect(); this.pointer.x = (e.clientX - b.left) / b.width * 2 - 1; this.pointer.y = 1 - (e.clientY - b.top) / b.height * 2; this.pointer.over = e.type !== 'pointerleave'; };
    for (const ev of ['pointermove', 'pointerdown', 'pointerup', 'pointerleave', 'pointercancel']) this.canvas.addEventListener(ev, e => {
      move(e); if (ev === 'pointerdown') { this.pointer.down = true; this.touch(); } if (ev !== 'pointermove' && ev !== 'pointerdown') this.pointer.down = false;
      this['on' + ev.slice(7)]?.(this.pointer, e);
    });
    return this.ready = (async () => {
      try { await this.def.make(this); this.resize(); this.wait.remove(); this.ok = true; }
      catch (err) { console.error(err); this.wait.textContent = 'This demo did not start: ' + err.message; }
    })();
  }
  touch() { this.touched = true; this.card.classList.add('touched'); }
  resize() {
    if (!this.renderer) return;
    const w = this.box.clientWidth, h = this.box.clientHeight; if (!w || (w === this.w && h === this.h && this.ok === this._ok)) return;
    this.w = w; this.h = h; this._ok = this.ok; this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); this.renderer.setSize(w, h, false);
    this.aspect(w / h); this.composer?.setPixelRatio(this.renderer.getPixelRatio()); this.composer?.setSize(w, h); this.acc?.size(); this.dirty(); this.onresize?.();
  }
  /** Keep the same width of view on narrow screens. */
  aspect(a) { const c = this.camera; if (!c.isPerspectiveCamera) return; c.aspect = a; const base = 16 / 9; c.fov = a >= base || this.split_ ? this.fov : 2 * THREE.MathUtils.RAD2DEG * Math.atan(Math.tan(this.fov * Math.PI / 360) * Math.min(base / a, 1.5)); c.updateProjectionMatrix(); }
  look(px, py, pz, tx = 0, ty = 0, tz = 0, fov) { if (fov) this.fov = fov; this.camera.position.set(px, py, pz); this.camera.lookAt(tx, ty, tz); this.aim = V(tx, ty, tz); this.aspect(this.w / this.h || 16 / 9); }

  // ---------- drawing ----------
  render(dt) {
    if (!this.ok) return; this.frame++; this.t += dt;
    if (!this.touched && !reduced) for (const s of this.sliders) if (s.auto) s.sweep(this.t);
    this.controls?.update(); this.tick?.(dt, this.t); this.renderer.info.reset();
    const r = this.renderer;
    if (this.kind === 'wipe') {
      const W = this.w, H = this.h;
      if (!this.touched && !reduced && !this.forced && !this.near) this.setWipe(.5 + .34 * Math.sin(this.t * .7 + 1.2));
      const x = Math.round(this.pos * W); r.setScissorTest(true);
      if (x > 0) { r.setScissor(0, 0, x, H); this.side = 1; this.set(true); this.drawFn(1); }
      if (x < W) { r.setScissor(x, 0, W - x, H); this.side = 0; this.set(false); this.drawFn(0); }
      r.setScissorTest(false);
    } else if (this.kind === 'twins') {
      const W = this.w, H = this.h, v = this.vertical; r.setScissorTest(true); this.split_ = true;
      this.twinFns.forEach((f, k) => { const a = v ? [0, k ? 0 : H / 2, W, H / 2] : [k ? W / 2 : 0, 0, W / 2, H]; r.setViewport(...a); r.setScissor(...a); this.aspect(a[2] / a[3]); f(k); });
      r.setScissorTest(false); r.setViewport(0, 0, W, H);
    } else this.drawFn(1);
    this.after?.();
  }
  /** Drag a line across the picture. Left: with the word. Right: without. */
  wipe(set, { a = 'With', b = 'Without' } = {}) {
    this.kind = 'wipe'; this.set = set; this.box.addEventListener('pointerenter', () => this.near = true); this.box.addEventListener('pointerleave', () => this.near = false); // the line waits for your hand
    const l = this.line = el('div', 'line', this.box, `<i class="with">${a}</i><button aria-label="Drag to compare with and without">◂▸</button><i class="without">${b}</i>`);
    const btn = l.querySelector('button'); this.setWipe = p => { this.pos = clamp(p, 0, 1); l.style.left = this.pos * 100 + '%'; }; this.setWipe(.5);
    btn.addEventListener('pointerdown', e => { btn.setPointerCapture(e.pointerId); this.touch(); e.preventDefault(); });
    btn.addEventListener('pointermove', e => { if (btn.hasPointerCapture(e.pointerId)) { const q = this.box.getBoundingClientRect(); this.setWipe((e.clientX - q.left) / q.width); } });
    btn.addEventListener('keydown', e => { const d = { ArrowLeft: -.05, ArrowRight: .05 }[e.key]; if (d) { e.preventDefault(); this.touch(); this.setWipe(this.pos + d); } });
  }
  /** Two pictures side by side. fns = [draw left, draw right]. */
  twins(fns, [a, b] = ['With', 'Without'], vertical = false) {
    this.kind = 'twins'; this.twinFns = fns; this.vertical = vertical;
    el('i', 'tag with ' + (vertical ? 'top' : 'left'), this.box, a); el('i', 'tag without ' + (vertical ? 'low' : 'right'), this.box, b); el('div', 'mid' + (vertical ? ' v' : ''), this.box);
  }
  label(html, cls = '') { return el('div', 'label ' + cls, this.box, html); }

  // ---------- controls ----------
  slider({ a = '', b = '', min = 0, max = 1, value = min, step = 'any', auto = false, on = () => {}, name = '' }) {
    const w = el('label', 'slider', this.bar, `<em>${a}</em><input type="range" min="${min}" max="${max}" step="${step}" aria-label="${name || a + ' to ' + b}"><em>${b}</em>`), inp = w.querySelector('input');
    const s = { auto, min, max, value, put: v => { s.value = v; inp.value = v; w.style.setProperty('--p', (v - min) / (max - min) * 100 + '%'); on(v); this.dirty(); }, sweep: t => s.put(lerp(min, max, .5 - .5 * Math.cos(t * (auto === true ? .7 : auto)))) };
    inp.addEventListener('input', () => { this.touch(); s.put(+inp.value); }); inp.addEventListener('pointerdown', () => this.touch());
    this.sliders.push(s); s.put(value); return s;
  }
  choices(list, on, k = 0) {
    const w = el('div', 'choices', this.bar); const bs = list.map((l, i) => { const b = el('button', '', w, l); b.onclick = () => { this.touch(); pick(i); }; return b; });
    const pick = i => { bs.forEach((b, j) => b.setAttribute('aria-pressed', i === j)); o.value = i; on(i); this.dirty(); }; const o = { pick, value: k, n: list.length }; this.picker = o; pick(k); return o;
  }
  toggle(label, on, value = true) {
    const b = el('button', 'toggle', this.bar, label); const put = v => { o.value = v; b.setAttribute('aria-pressed', v); on(v); this.dirty(); }, o = { put, value }; b.onclick = () => { this.touch(); put(!o.value); }; this.switch ??= o; put(value); return o;
  }
  /** Big action button. Also fires on a key, only for the demo in view. */
  button(label, down, { key, up } = {}) {
    const b = el('button', 'act', this.bar, label); const d = e => { e.preventDefault(); this.touch(); b.classList.add('on'); down(); }, u = () => { if (b.classList.contains('on')) { b.classList.remove('on'); up?.(); } };
    b.addEventListener('pointerdown', d); b.addEventListener('pointerup', u); b.addEventListener('pointerleave', u); b.addEventListener('pointercancel', u);
    b.addEventListener('click', e => { if (e.detail === 0) { this.touch(); down(); up?.(); } });
    if (key) { const ks = [].concat(key);
      addEventListener('keydown', e => { if (ks.includes(e.code) && this.focused && !e.repeat && !/INPUT|BUTTON/.test(e.target.tagName)) d(e); else if (ks.includes(e.code) && this.focused && e.repeat) e.preventDefault(); });
      addEventListener('keyup', e => { if (ks.includes(e.code)) u(); }); }
    return b;
  }
  orbit({ target = this.aim || V(), az = 1, up = 1.45, low = .5, spin = 0 } = {}) {
    const c = this.controls = new OrbitControls(this.camera, this.canvas); c.target.copy(target); c.enableZoom = c.enablePan = false; c.enableDamping = true;
    c.update(); const a = c.getAzimuthalAngle(); if (az < 3) { c.minAzimuthAngle = a - az; c.maxAzimuthAngle = a + az; } c.minPolarAngle = low; c.maxPolarAngle = up;
    if (spin && !reduced) { c.autoRotate = true; c.autoRotateSpeed = spin; c.addEventListener('start', () => c.autoRotate = false); }
    this.canvas.style.touchAction = 'pan-y'; this.canvas.style.cursor = 'grab'; c.addEventListener('change', () => this.dirty()); return c;
  }
  /** Where the pointer meets a plane or a list of objects. */
  hit(what) { this.ray.setFromCamera(this.pointer, this.camera); if (what.isPlane) return this.ray.ray.intersectPlane(what, V()); return this.ray.intersectObjects([].concat(what), true)[0]; }

  // ---------- loading ----------
  async tex(name, map = 'Diffuse', rep = 1) { const t = await new THREE.TextureLoader().loadAsync(name.includes('/') ? name : `assets/tex/${name}/${map}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); if (map === 'Diffuse') t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
  /** A full surface from Poly Haven pictures. */
  async mat(name, rep = 1, extra = {}) { const [map, normalMap, roughnessMap] = await Promise.all(['Diffuse', 'nor_gl', 'Rough'].map(m => this.tex(name, m, rep))); return new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap, ...extra }); }
  async hdr(name) { this.hdrs ??= {}; return this.hdrs[name] ??= new HDRLoader().loadAsync(`assets/hdri/${name}.hdr`).then(t => { t.mapping = THREE.EquirectangularReflectionMapping; return t; }); }
  async env(name, { bg = true, blur = 0, power = 1, turn = 0 } = {}) { const t = await this.hdr(name); this.pm ??= new THREE.PMREMGenerator(this.renderer); t.pm ??= this.pm.fromEquirectangular(t).texture; this.scene.environment = t.pm; this.scene.environmentIntensity = power; this.scene.environmentRotation.y = this.scene.backgroundRotation.y = turn; if (bg) { this.scene.background = t; this.scene.backgroundBlurriness = blur; } this.dirty(); return t; }
  /** Model by path or short name. size = wanted height, foot on the ground. */
  async model(path, { size, y = 0, x = 0, z = 0, ry = 0, add = true, center = true } = {}) {
    const url = path.includes('/') ? 'assets/' + path : `assets/models/${path}/${path}.gltf`;
    this.gl ??= new GLTFLoader(); this.cache ??= {}; const g = await (this.cache[url] ??= this.gl.loadAsync(url));
    const o = SkeletonUtils.clone(g.scene); o.animations = g.animations;
    o.traverse(m => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; m.frustumCulled = !m.isSkinnedMesh; } });
    const box = new THREE.Box3().setFromObject(o), s = box.getSize(V()), k = size ? size / s.y : 1, c = box.getCenter(V()), w = new THREE.Group();
    o.scale.multiplyScalar(k); if (center) o.position.set(-c.x * k, -box.min.y * k, -c.z * k); w.add(o); w.position.set(x, y, z); w.rotation.y = ry; w.inner = o; w.size = s.multiplyScalar(k); if (add) this.scene.add(w); return w;
  }
  /** Animated character. hold = names of the hand objects to keep visible. */
  async hero(name = 'Mage', { size = 1.7, hold = [], ...at } = {}) {
    const w = await this.model(`kaykit/character/${name}.glb`, { ...at, center: false }); w.scale.setScalar(size / 2.4);
    const kit = /Shield|Sword|book|Wand|Staff|Knife|Crossbow|Throwable|Axe|Mug/; w.traverse(m => { if (kit.test(m.name)) m.visible = hold.includes(m.name); });
    const mx = w.mixer = new THREE.AnimationMixer(w.inner); let cur;
    w.play = (n, { fade = .15, once = false, speed = 1, at: t0 } = {}) => { const a = mx.clipAction(THREE.AnimationClip.findByName(w.inner.animations, n)); if (a === cur && !once) { a.timeScale = speed; return a; } a.reset(); a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat); a.clampWhenFinished = once; a.timeScale = speed; if (t0) a.time = t0; if (cur && cur !== a) { cur.fadeOut(fade); a.fadeIn(fade); } a.play(); return cur = a; };
    w.bone = n => w.inner.getObjectByName(n) || w.inner.getObjectByName(n.replace('.', '')); w.play('Idle'); mx.update(.3); return w;
  }
  sun({ dir = [4, 7, 5], power = 3, color = '#fff2dd', size = 12, map = 2048, shadow = true, at = [0, 0, 0] } = {}) {
    const l = new THREE.DirectionalLight(color, power), n = V(...dir).normalize().multiplyScalar(30); l.position.set(at[0] + n.x, at[1] + n.y, at[2] + n.z); l.target.position.set(...at); l.castShadow = shadow; const c = l.shadow.camera; c.left = c.bottom = -size; c.right = c.top = size; c.near = 1; c.far = 80; l.shadow.mapSize.set(map, map); l.shadow.bias = -.0004; l.shadow.normalBias = .03; this.scene.add(l, l.target); return l;
  }
  mesh(geo, mat, x = 0, y = 0, z = 0, parent = this.scene) { const m = new THREE.Mesh(geo, mat?.isMaterial ? mat : new THREE.MeshStandardMaterial(typeof mat === 'object' ? mat : { color: mat, roughness: .7 })); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent?.add(m); return m; }

  // ---------- finishing ----------
  bloom({ strength = .6, radius = .6, threshold = 1 } = {}) {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    const c = this.composer = new EffectComposer(this.renderer, rt); c.setPixelRatio(this.renderer.getPixelRatio()); c.setSize(this.w, this.h); const rp = new RenderPass(this.scene, this.camera); const b = this.bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), strength, radius, threshold);
    c.addPass(rp); c.addPass(b); c.addPass(new OutputPass()); this.drawFn = () => c.render(); return b;
  }
  /** Fullscreen shader drawn over the picture. */
  quad(fragmentShader, uniforms = {}, opt = {}) {
    const m = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'varying vec2 vUv;\n' + fragmentShader, uniforms, depthTest: false, depthWrite: false, ...opt });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); q.frustumCulled = false; sc.add(q);
    return { m, u: uniforms, draw: (target = null) => { const r = this.renderer, a = r.autoClear; r.autoClear = false; r.setRenderTarget(target); r.render(sc, cam); r.setRenderTarget(null); r.autoClear = a; } };
  }
  target(w = 4, h = 4, o = {}) { return new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, ...o }); }
  dirty() { if (!this.acc) return; if (this.acc.smooth && !this.forced) this.acc.hold = 10; else this.acc.n = [0, 0]; }
  /**
   * Average many slightly different pictures into one. This gives real soft shadows, real
   * ambient occlusion and real lens blur, depending on what `jitter(i, on)` moves.
   */
  average({ max = 160, per = 8, jitter = () => {}, live = false, smooth = false }) {
    const mk = () => this.target(4, 4, { depthBuffer: false }); const one = this.target(4, 4), sum = [mk(), mk()];
    const blend = this.quad('uniform sampler2D t; uniform float k; void main(){ gl_FragColor=vec4(texture2D(t,vUv).rgb,k); }', { t: { value: one.texture }, k: { value: 1 } }, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, toneMapped: false });
    const show = this.quad('uniform sampler2D t; void main(){ gl_FragColor=vec4(texture2D(t,vUv).rgb,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}', { t: { value: null } });
    const acc = this.acc = { n: [0, 0], per, max, smooth, hold: 0, size: () => { const p = this.renderer.getPixelRatio(), w = Math.round(this.w * p), h = Math.round(this.h * p); for (const t of [one, ...sum]) t.setSize(w, h); } }; acc.size();
    let slow = 0;
    this.drawFn = (on = 1) => {
      const r = this.renderer, st = r.getScissorTest(), cam = this.camera, run = live || acc.hold > 0; if (run && !(on && this.kind === 'wipe')) acc.hold--; if (run && acc.n[on] > 4000) acc.n[on] = 100;
      for (let k = 0; k < acc.per && (run || acc.n[on] < max); k++) {
        const i = acc.n[on]; cam.setViewOffset(one.width, one.height, halton(i, 2) - .5, halton(i, 3) - .5, one.width, one.height); jitter(i, on);
        r.setRenderTarget(one); r.render(this.scene, cam); blend.u.k.value = Math.max(1 / (i + 1), run ? 1 / 64 : 0); blend.draw(sum[on]); acc.n[on]++;
      }
      if (run) acc.n[on] = Math.min(acc.n[on], 4001); else if (smooth && acc.n[on] >= max && acc.was) acc.n[on] = 48; acc.was = run;
      cam.clearViewOffset(); r.setRenderTarget(null); r.setScissorTest(st); show.u.t.value = sum[on].texture; show.draw();
      // fewer samples on slow machines, more on fast ones
      slow = lerp(slow, frameMs, .05); if (!this.forced && this.frame % 30 === 0) { if (slow > 30) acc.per = Math.max(3, acc.per - 2); else if (slow < 18) acc.per = Math.min(per, acc.per + 1); }
    };
    return acc;
  }

  /** Soft light from the whole sky: use inside average(). Returns move(i) that turns the lamp to the i-th part of the sky. */
  skyLight({ power = 6.28, size = 8, color = '#fff', at = [0, 0, 0], map = 1024, top = 0 } = {}) {
    const l = this.sun({ power, size, color, at, map }); l.shadow.bias = -.002; l.shadow.normalBias = .02;
    l.aim = i => { const u = top + (1 - top) * halton(i, 5), a = halton(i, 7) * 6.2832, q = Math.sqrt(1 - u * u); l.position.set(at[0] + Math.cos(a) * q * 30, at[1] + Math.max(u, .03) * 30, at[2] + Math.sin(a) * q * 30); }; return l;
  }

  // ---------- used by the check script ----------
  /** Show the demo fully on or fully off, with time standing still. */
  force(on) { this.forced = true; this.touched = true; if (this.test) this.test(on); else if (this.kind === 'wipe') this.setWipe(on ? 1 : 0); else if (this.switch) this.switch.put(on); else if (this.sliders[0]) { const s = this.sliders[0]; s.put(on ? s.max : s.min); } else if (this.picker) this.picker.pick(on ? this.picker.n - 1 : 0); }
}

let frameMs = 16; export const stages = [], fps = () => Math.round(1000 / frameMs);
export function page(n, demos) {
  const w = WORDS[n - 1], prev = WORDS[(n + 24) % 26], next = WORDS[n % 26]; document.title = w.word + ' · see it, touch it, use it';
  const main = el('main', '', document.body); main.innerHTML = `<header><a class="home" href="index.html">All words</a><h1><b>${w.n}</b>${w.word}</h1></header>`;
  demos.forEach((d, i) => stages.push(new Stage(d, i, main)));
  el('section', 'ask', main, `<p>Say it to your AI</p><blockquote>${w.ask}</blockquote><button>Copy</button>`).querySelector('button').onclick = async e => { await navigator.clipboard.writeText(w.ask); e.target.textContent = 'Copied'; setTimeout(() => e.target.textContent = 'Copy', 1500); };
  el('nav', '', main, `<a href="${prev.file}">← ${prev.word}</a><a href="${next.file}">${next.word} →</a>`);
  const seen = new Map(), io = new IntersectionObserver(es => es.forEach(e => { const s = stages.find(x => x.box === e.target); seen.set(s, e.intersectionRatio); s.visible = e.isIntersecting; if (e.isIntersecting) s.start(); const best = stages.reduce((a, b) => (seen.get(b) || 0) > (seen.get(a) || 0) ? b : a); stages.forEach(x => x.focused = x === best); }), { threshold: [0, .25, .5, .75, 1], rootMargin: '150px 0px' });
  stages.forEach(s => io.observe(s.box));
  let last = performance.now(); window.stages = stages; window.paused = false;
  const loop = now => { requestAnimationFrame(loop); const ms = now - last; last = now; frameMs = lerp(frameMs, Math.min(ms, 200), .1); if (window.paused) return; const dt = Math.min(ms / 1000, .05); for (const s of stages) if (s.visible) s.render(dt); };
  requestAnimationFrame(loop);
}
