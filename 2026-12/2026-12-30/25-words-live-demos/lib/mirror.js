import { THREE } from './kit.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
/** Flat water that shows a true mirror image: the scene is drawn a second time from below the water. */
export function mirror(s, { size = 400, ripple, y = 0, tint = '#0a2036', bend = .03, scale = 60, mix = .82, res = 1024 } = {}) {
  const m = new Reflector(new THREE.PlaneGeometry(size, size), { textureWidth: res, textureHeight: res, clipBias: .003, multisample: 4, shader: { name: 'WaterMirror', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, rip: { value: null }, T: { value: 0 }, tint: { value: new THREE.Color(tint) }, bend: { value: bend }, sc: { value: scale }, mx: { value: mix } },
    vertexShader: 'uniform mat4 textureMatrix; varying vec4 q; varying vec2 u; varying vec3 w; void main(){ u=uv; q=textureMatrix*vec4(position,1.); vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
    fragmentShader: `uniform sampler2D tDiffuse,rip; uniform vec3 tint; uniform float T,bend,sc,mx; varying vec4 q; varying vec2 u; varying vec3 w; void main(){ vec2 n=texture2D(rip,u*sc+vec2(T*.011,T*.017)).xy-.5+texture2D(rip,u*sc*.43-vec2(T*.013,T*.007)).xy-.5; float d=length(cameraPosition-w); vec2 k=q.xy/q.w+n*bend*vec2(.6,1.6)*(4./(d*.35+3.)); vec3 r=texture2D(tDiffuse,k).rgb; float f=1.-max(dot(normalize(cameraPosition-w),vec3(0.,1.,0.)),0.); gl_FragColor=vec4(mix(tint,r,mx*mix(.45,1.,f*f)),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}` } });
  m.material.uniforms.rip.value = ripple; m.rotation.x = -Math.PI / 2; m.position.y = y; s.scene.add(m); m.getRenderTarget().texture.type = THREE.HalfFloatType; m.u = m.material.uniforms; return m;
}
