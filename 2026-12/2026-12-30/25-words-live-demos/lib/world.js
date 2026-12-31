import { THREE, V, C, rng, lerp, clamp, smooth, NOISE } from './kit.js';
const M = 'kaykit/medieval/', H = 'kaykit/halloween/', D = 'kaykit/dungeon/';
/** Shape of the island. Water is at y = 0. */
export const ground = (x, z) => 3.1 * (1 - smooth(Math.hypot(x * .85, z), 5, 25)) - 1.1 + .12 * Math.sin(x * .7) * Math.cos(z * .6);
const SPOTS = [ // things that grass must avoid: x, z, radius
  [-7, -5, 3], [2, -7.5, 3.4], [9.5, -4, 3.2], [-1.5, -1.5, 1.8], [5.5, 3.8, 1.8], [-14, -9, 2.6]];
export function groundMesh(s, { flat = false, mat } = {}) {
  const g = new THREE.PlaneGeometry(110, 110, 180, 180).rotateX(-Math.PI / 2), p = g.attributes.position, col = [], a = C('#5fae3c'), b = C('#e8cf94'), c = C('#4d9fa6');
  for (let i = 0; i < p.count; i++) { const y = ground(p.getX(i), p.getZ(i)); p.setY(i, Math.max(y, -3)); const k = b.clone().lerp(a, smooth(y, .62, .82)).lerp(c, smooth(-y, .1, 1.4)); col.push(k.r, k.g, k.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  const m = s.mesh(g, mat || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95 })); m.castShadow = false; return m;
}
/** Smooth seamless bump picture made from noise, used for water and sand. */
export function rippleMap(size = 256, power = 2.2) {
  const h = new Float32Array(size * size), r = rng(4), w = Array.from({ length: 26 }, () => { const n = 2 + Math.floor(r() * 9), a = r() * 6.28; return [Math.round(Math.cos(a) * n), Math.round(Math.sin(a) * n), r() * 6.28, 1 / n]; });
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { let v = 0; for (const [i, j, f, a] of w) v += a * Math.sin(6.2832 * (i * x + j * y) / size + f); h[y * size + x] = v; }
  const d = new Uint8Array(size * size * 4), at = (x, y) => h[((y + size) % size) * size + (x + size) % size];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const n = V((at(x - 1, y) - at(x + 1, y)) * power, (at(x, y - 1) - at(x, y + 1)) * power, 1).normalize(), i = (y * size + x) * 4; d[i] = n.x * 127 + 128; d[i + 1] = n.y * 127 + 128; d[i + 2] = n.z * 127 + 128; d[i + 3] = 255; }
  const t = new THREE.DataTexture(d, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
export function lighthouse(s, x, z, { h = 9, lit = false } = {}) {
  const g = new THREE.Group(), y = ground(x, z); g.position.set(x, y - .2, z); s.scene.add(g);
  const n = 6; for (let i = 0; i < n; i++) { const r = k => lerp(1.55, 1, k / n); s.mesh(new THREE.CylinderGeometry(r(i + 1), r(i), h / n, 28), { color: i % 2 ? '#f1ece2' : '#c33d33', roughness: .75 }, 0, h / n * (i + .5), 0, g); }
  s.mesh(new THREE.CylinderGeometry(1.45, 1.3, .25, 28), '#30384a', 0, h + .1, 0, g); s.mesh(new THREE.ConeGeometry(1.2, 1.1, 28), '#c33d33', 0, h + 2, 0, g);
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; s.mesh(new THREE.BoxGeometry(.08, 1.3, .08), '#30384a', Math.cos(a) * .85, h + .85, Math.sin(a) * .85, g); s.mesh(new THREE.BoxGeometry(.05, .55, .05), '#30384a', Math.cos(a) * 1.35, h + .5, Math.sin(a) * 1.35, g); }
  const rail = s.mesh(new THREE.TorusGeometry(1.35, .035, 6, 40), '#30384a', 0, h + .78, 0, g); rail.rotation.x = Math.PI / 2;
  g.lamp = s.mesh(new THREE.SphereGeometry(.5, 20, 14), new THREE.MeshStandardMaterial({ color: '#fff2c8', emissive: '#ffd27a', emissiveIntensity: lit ? 9 : .3 }), 0, h + .8, 0, g); g.lamp.castShadow = false; g.top = V(x, y - .2 + h + .8, z);
  g.windows = [1.6, 4.4, 7].map((yy, i) => { const a = [.5, 1.1, .7][i], r = lerp(1.55, 1, yy / h) + .02, w = s.mesh(new THREE.PlaneGeometry(.42, .7), new THREE.MeshStandardMaterial({ color: '#2b2f3a', emissive: '#ffb54a', emissiveIntensity: lit ? 5 : 0 }), Math.sin(a) * r, yy, Math.cos(a) * r, g); w.rotation.y = a; w.castShadow = false; return w; });
  return g;
}
/** Lit window panes for the ready-made houses. list = [side, along, height, scale] with side f(ront), r(ight), l(eft). */
const ARCH = (() => { const h = new THREE.Shape(); h.moveTo(-.17, -.3); h.lineTo(.17, -.3); h.lineTo(.17, .12); h.quadraticCurveTo(.15, .3, 0, .32); h.quadraticCurveTo(-.15, .3, -.17, .12); return new THREE.ShapeGeometry(h, 6); })();
function panes(s, g, list, lit) {
  g.updateWorldMatrix(true, true); const ray = new THREE.Raycaster(), inv = g.matrixWorld.clone().invert();
  return list.map(([side, u, y, k = 1]) => { const from = { f: V(u, y, 9), r: V(9, y, u), l: V(-9, y, u) }[side], dir = { f: V(0, 0, -1), r: V(-1, 0, 0), l: V(1, 0, 0) }[side]; ray.set(from.applyMatrix4(g.matrixWorld), dir.transformDirection(g.matrixWorld));
    const p = ray.intersectObject(g.inner, true)[0]?.point.applyMatrix4(inv) || V(); const m = s.mesh(ARCH, new THREE.MeshStandardMaterial({ color: '#59422e', emissive: '#ffa63d', emissiveIntensity: lit ? 5 : 0 }), p.x, p.y, p.z, g); m.scale.setScalar(k); m.rotation.y = { f: 0, r: Math.PI / 2, l: -Math.PI / 2 }[side]; m.translateZ(.03); m.castShadow = false; return m; });
}
export const PANES = { home: [['f', 0, 2.58], ['r', .73, 1], ['r', -.25, 1], ['l', -.27, 1], ['l', .72, 1]], red: [['f', -.6, 1.83], ['f', 0, 4.3], ['l', -.35, 1.83]], mill: [['r', -.12, 4.02], ['l', .12, 4.02]] };
/** Night sky made by formula: deep blue, purple clouds, stars, a moon glow. */
export function nightSky(s, { bg = true, power = 1 } = {}) {
  const W = 2048, H = 1024, rt = s.target(W, H, { depthBuffer: false }); rt.texture.mapping = THREE.EquirectangularReflectionMapping; rt.texture.wrapS = THREE.RepeatWrapping;
  s.quad(NOISE + `void main(){ float y=vUv.y*2.-1.; vec2 a=vec2(vUv.x*6.2832,0.); vec2 p=vec2(cos(a.x),sin(a.x))*cos(y*1.57)*2.3+y*1.7;
    vec3 c=mix(vec3(.035,.06,.16),vec3(.008,.016,.06),smoothstep(-.02,.75,y)); float n=smoothstep(.45,.85,fbm(p*1.7+3.)); c+=vec3(.16,.07,.26)*n*smoothstep(-.1,.4,y)*(1.-.6*y); c+=vec3(.02,.05,.1)*exp(-abs(y)*9.);
    vec2 g=vUv*vec2(420.*max(.12,cos(y*1.57)),210.); g.x=floor(vUv.x*floor(420.*max(.12,cos(floor(g.y)/210.*3.1416-1.5708))))+fract(vUv.x*floor(420.*max(.12,cos(floor(g.y)/210.*3.1416-1.5708)))); float h=hash21(floor(g)+7.); float d=length(fract(g)-.5); c+=step(.985,h)*smoothstep(.22,.0,d)*vec3(.8,.9,1.)*(h-.985)*130.*step(.0,y);
    if(y<0.) c=mix(c,vec3(.01,.02,.05),.6); gl_FragColor=vec4(c,1.); }`, {}, { toneMapped: false }).draw(rt);
  s.pm ??= new THREE.PMREMGenerator(s.renderer); s.scene.environment = s.pm.fromEquirectangular(rt.texture).texture; s.scene.environmentIntensity = power; if (bg) s.scene.background = rt.texture; return rt.texture;
}
/** The little harbour village used by many demos. time: day | sunset | night */
export async function village(s, { time = 'day', water = true, hero = true, env = true, shadow = true, lamps = true, wind = false } = {}) {
  const w = { ground: groundMesh(s), lamps: [], glow: [] }, night = time === 'night';
  const put = (p, x, z, size, ry = 0, dy = 0) => s.model(p, { x, z, y: ground(x, z) + dy, size, ry });
  const jobs = {
    home: put(M + 'building_home_A_blue.gltf', -7, -5, 4.6, .5, -.15), red: put(M + 'building_home_B_red.gltf', 2, -7.5, 5.6, -.05, -.15), mill: put(M + 'building_windmill_red.gltf', 9.5, -4, 6.4, -.5, -.2), well: put(M + 'building_well_blue.gltf', -1.5, -1.5, 2.3, .4, -.05),
    crates: put(D + 'crates_stacked.gltf.glb', 5.5, 3.8, 1.7, -.4), barrel: put(D + 'barrel_large.gltf.glb', 7.3, 4.6, 1.15), barrel2: put(D + 'barrel_large.gltf.glb', 3.9, 4.9, 1.05, 1) };
  if (lamps) { jobs.l1 = put(H + 'post_lantern.gltf', -3.6, 3.6, 3.3, 1.2); jobs.l2 = put(H + 'post_lantern.gltf', 7.8, .8, 3.3, -.4); }
  const T = [[-12, 1, 4.6, 'A'], [-10.5, 3.5, 3.6, 'B'], [-2.5, -11, 5, 'B'], [6.2, -9.5, 5.2, 'A'], [13, 1.5, 4.2, 'B'], [14.5, -4, 5, 'A'], [-11, -4.5, 5, 'B'], [6.5, -12.5, 5.6, 'B'], [-6, -11, 4.8, 'A']];
  w.trees = Promise.all(T.map(([x, z, h, k], i) => put(M + `tree_single_${k}.gltf`, x, z, h, i * 1.7, -.1)));
  w.lighthouse = lighthouse(s, -14, -9, { lit: night });
  const keys = Object.keys(jobs), vals = await Promise.all(Object.values(jobs)); keys.forEach((k, i) => w[k] = vals[i]); w.trees = await w.trees;
  if (hero) { w.hero = await s.hero('Mage', { x: 2.2, z: 7.4, y: ground(2.2, 7.4), ry: .35, size: 1.9 }); }
  // dock
  const wood = new THREE.MeshStandardMaterial({ color: '#8b6442', roughness: .9 }); w.dock = new THREE.Group(); s.scene.add(w.dock); w.dock.position.set(-9.5, .55, 12); w.dock.rotation.y = .25; const r = rng(8);
  for (let i = 0; i < 18; i++) { const p = s.mesh(new THREE.BoxGeometry(2.4, .12, .46), wood, (r() - .5) * .12, r() * .03, i * .52, w.dock); p.rotation.y = (r() - .5) * .05; }
  for (const x of [-1.1, 1.1]) for (let i = 0; i < 4; i++) s.mesh(new THREE.CylinderGeometry(.12, .14, 3.4, 9), wood, x, -1, i * 2.8 + .4, w.dock);
  if (water) { w.waterMat = new THREE.MeshStandardMaterial({ color: '#1f86a8', roughness: .12, metalness: .1, transparent: true, opacity: .86, normalMap: rippleMap(), normalScale: new THREE.Vector2(.35, .35) }); w.waterMat.normalMap.repeat.set(16, 16); w.water = s.mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), w.waterMat, 0, 0, 0); w.waterMat.normalMap.repeat.set(60, 60); w.water.castShadow = false; w.move = t => w.waterMat.normalMap.offset.set(t * .012, t * .02); }
  w.panes = { home: panes(s, w.home, PANES.home, night), red: panes(s, w.red, PANES.red, night), mill: panes(s, w.mill, PANES.mill, night) };
  if (env) { if (night) nightSky(s, { power: 1.6 }); else await s.env({ day: 'kloofendal_48d_partly_cloudy_puresky', sunset: 'the_sky_is_on_fire' }[time], { power: { day: .75, sunset: 1.1 }[time], turn: { day: 0, sunset: 2.2 }[time] }); }
  const L = { day: { dir: [6, 8, 5], power: 3.2, color: '#fff1d8' }, sunset: { dir: [9, 3.4, -4], power: 3.6, color: '#ff9c5a' }, night: { dir: [-5, 7, 6], power: .75, color: '#9db8ff' } }[time];
  w.sun = s.sun({ ...L, size: 19, shadow });
  if (night) {
    for (const l of [w.l1, w.l2].filter(Boolean)) { const p = V(0, 2.32, .8).applyAxisAngle(V(0, 1, 0), l.rotation.y).add(l.position), pl = new THREE.PointLight('#ffb35c', 26, 13, 1.8); pl.position.copy(p); s.scene.add(pl); const bulb = s.mesh(new THREE.SphereGeometry(.16, 14, 10), new THREE.MeshStandardMaterial({ color: '#ffdf9e', emissive: '#ffb14d', emissiveIntensity: 9 }), p.x, p.y, p.z); bulb.castShadow = false; w.lamps.push(pl); w.glow.push(bulb); }
    w.glow.push(w.lighthouse.lamp, ...w.lighthouse.windows, ...Object.values(w.panes).flat()); }
  return w;
}
const BLADE = (() => { const g = new THREE.BufferGeometry(), v = [], ix = []; const n = 4; for (let i = 0; i <= n; i++) { const y = i / n, w = .5 * (1 - y * y * .96); v.push(-w, y, y * y * .25, w, y, y * y * .25); if (i < n) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } } g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(v.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(ix); return g; })();
/** Field of grass drawn from one blade. place(r) gives [x, y, z] or null. */
export function grass(s, { count = 40000, height = .5, width = .055, colors = ['#3f8f2b', '#8bc34a'], place, seed = 5, wind = 1, tip = '#a9cf52' }) {
  const u = { uT: { value: 0 }, uWind: { value: wind }, uPush: { value: V(0, -99, 0) }, uPushR: { value: 2 }, uTip: { value: C(tip) } };
  const m = new THREE.MeshStandardMaterial({ roughness: .85, side: THREE.DoubleSide }); m.onBeforeCompile = sh => { Object.assign(sh.uniforms, u);
    sh.vertexShader = 'uniform float uT,uWind,uPushR; uniform vec3 uPush; varying float vH;\n' + sh.vertexShader.replace('#include <project_vertex>', `vH=position.y; vec4 wp=modelMatrix*instanceMatrix*vec4(transformed,1.); vec3 root=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz; float b=vH*vH*length(instanceMatrix[1].xyz);
      float gust=sin(root.x*.35+root.z*.22-uT*1.7)*.5+.5; float sway=(.25+gust*.85)+.18*sin(uT*5.+root.x*3.+root.z*5.);
      wp.xz+=vec2(.85,.42)*sway*b*uWind; wp.y-=sway*sway*b*.28*uWind; vec2 d=root.xz-uPush.xz; float k=smoothstep(uPushR,0.,length(d)); wp.xz+=normalize(d+1e-4)*k*b*1.3; wp.y-=k*b*.75;
      vec4 mvPosition=viewMatrix*wp; gl_Position=projectionMatrix*mvPosition;`);
    sh.fragmentShader = 'varying float vH; uniform vec3 uTip;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=mix(.42,1.,vH); diffuseColor.rgb=mix(diffuseColor.rgb,uTip,vH*vH*.22);').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);'); };
  const im = new THREE.InstancedMesh(BLADE, m, count), r = rng(seed), o = new THREE.Object3D(), a = C(colors[0]), b = C(colors[1]); let n = 0, tries = 0;
  while (n < count && tries++ < count * 6) { const p = place(r); if (!p) continue; o.position.set(...p); o.rotation.set((r() - .5) * .5, r() * 6.283, (r() - .5) * .5); const h = height * (.55 + r() * .8); o.scale.set(width, h, h); o.updateMatrix(); im.setMatrixAt(n, o.matrix); im.setColorAt(n, a.clone().lerp(b, r())); n++; }
  im.count = n; im.receiveShadow = true; im.castShadow = false; im.frustumCulled = false; im.u = u; im.full = n; s.scene.add(im); return im;
}
export const onMeadow = (R = 17) => r => { const a = r() * 6.283, d = Math.sqrt(r()) * R, x = Math.cos(a) * d / .85, z = Math.sin(a) * d, y = ground(x, z); if (y < .72 + r() * .12) return null; for (const [X, Z, q] of SPOTS) if (Math.hypot(x - X, z - Z) < q) return null; if (Math.abs(x - 1.2 - Math.sin(z * .5) * .8) < .75 + r() * .3 && z > -5) return null; return [x, y - .02, z]; };
