import { THREE } from './kit.js';
/** Light on the edge of a shape: strong where the surface turns away from you. */
export function rim(thing, { color = '#7dd3fc', power = 3, strength = 1.5, up = 0 } = {}) {
  const u = { rC: { value: new THREE.Color(color) }, rP: { value: power }, rS: { value: strength }, rU: { value: up } }, seen = new Set();
  const add = m => { if (seen.has(m)) return; seen.add(m); m.onBeforeCompile = sh => { Object.assign(sh.uniforms, u); sh.fragmentShader = 'uniform vec3 rC; uniform float rP,rS,rU;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat rf=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),rP); totalEmissiveRadiance+=rC*rf*rS*mix(1.,clamp(normal.y*.8+.45,0.,1.),rU);'); }; m.customProgramCacheKey = () => 'rim'; m.needsUpdate = true; };
  thing.isMaterial ? add(thing) : thing.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); add(o.material); } }); return u;
}
