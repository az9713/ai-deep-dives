import { THREE } from './kit.js';
/** Colour grading: one last step over the finished picture. Values work like the sliders in a photo app. */
export const PLAIN = { sat: 1, con: 1, bright: 0, warm: 0, tint: 0, lift: '#000000', high: '#ffffff', mono: 0, vig: 0 };
export function grade(s) {
  const rt = s.target(4, 4, { samples: 4 }), size = () => { const p = s.renderer.getPixelRatio(); rt.setSize(Math.round(s.w * p), Math.round(s.h * p)); }; size(); s.onresize = size;
  const u = { t: { value: rt.texture }, lift: { value: new THREE.Color() }, high: { value: new THREE.Color() } }; for (const k of ['sat', 'con', 'bright', 'warm', 'tint', 'mono', 'vig']) u[k] = { value: PLAIN[k] };
  const q = s.quad(`uniform sampler2D t; uniform vec3 lift,high; uniform float sat,con,bright,warm,tint,mono,vig; void main(){ gl_FragColor=vec4(texture2D(t,vUv).rgb,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\nvec3 c=gl_FragColor.rgb; c*=vec3(1.+warm*.28,1.+tint*.16+warm*.03,1.-warm*.32); c+=bright*.3; c=(c-.5)*con+.5; float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,sat); c=mix(c,vec3(l)*vec3(1.08,.93,.72),mono); float k=clamp(l,0.,1.); c+=lift*(1.-k)*(1.-k); c*=mix(vec3(1.),high,k); vec2 d=vUv-.5; c*=1.-vig*smoothstep(.12,.55,dot(d,d)*1.4); gl_FragColor.rgb=clamp(c,0.,1.); }`, u);
  const g = { u, set: o => { for (const [k, v] of Object.entries({ ...PLAIN, ...o })) if (v.length) u[k].value.set(v).convertLinearToSRGB(); else u[k].value = v; } };
  s.drawFn = () => { s.renderer.setRenderTarget(rt); s.renderer.render(s.scene, s.camera); s.renderer.setRenderTarget(null); q.draw(); }; return g;
}
