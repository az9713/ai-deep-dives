import { THREE } from './kit.js';
/** Small light tracer for boxes and balls. It follows real light paths, so bounced light is not faked. */
export function trace(s, { map, bounces = [5, 1], light = 'vec3 sky(vec3 d){ return vec3(0.); }', uniforms = {}, spp = 3, scale = .75, max = 500 }) {
  const mk = () => s.target(4, 4, { depthBuffer: false, type: THREE.HalfFloatType }), rt = [[mk(), mk()], [mk(), mk()]], c = [0, 0]; const acc = { n: [0, 0], size: () => { const p = Math.min(s.renderer.getPixelRatio(), 1) * scale, w = Math.round(s.w * p), h = Math.round(s.h * p); rt.flat().forEach(t => t.setSize(w, h)); u.res.value.set(w, h); } }; s.acc = acc;
  const u = { last: { value: null }, n: { value: 0 }, B: { value: 5 }, res: { value: new THREE.Vector2() }, cam: { value: new THREE.Matrix4() }, tanF: { value: 1 }, ...uniforms };
  const decl = Object.entries(uniforms).map(([k, v]) => `uniform ${typeof v.value === 'number' ? 'float' : v.value.isMatrix4 ? 'mat4' : 'vec3'} ${k};`).join('');
  const q = s.quad(`uniform sampler2D last; uniform float n,B,tanF; uniform vec2 res; uniform mat4 cam; ${decl}
    uint sd; float R(){ sd=sd*747796405u+2891336453u; uint w=((sd>>((sd>>28u)+4u))^sd)*277803737u; w=(w>>22u)^w; return float(w)*2.3283064e-10; }
    float T; vec3 N,A,E; void hit(float t,vec3 n,vec3 a,vec3 e){ T=t; N=n; A=a; E=e; }
    void box(vec3 o,vec3 d,vec3 a,vec3 b,vec3 col,vec3 e){ vec3 i=1./d,p=(a-o)*i,q=(b-o)*i,lo=min(p,q),hi=max(p,q); float x=max(lo.x,max(lo.y,lo.z)),y=min(hi.x,min(hi.y,hi.z)); if(y<max(x,0.)) return; if(x>1e-3&&x<T){ hit(x,-sign(d)*step(lo.yzx,lo)*step(lo.zxy,lo),col,e); } else if(x<=1e-3&&y>1e-3&&y<T){ hit(y,-sign(d)*step(hi,hi.yzx)*step(hi,hi.zxy),col,e); } }
    void ball(vec3 o,vec3 d,vec3 c,float r,vec3 col,vec3 e){ vec3 q=o-c; float b=dot(q,d),h=b*b-dot(q,q)+r*r; if(h<0.) return; float t=-b-sqrt(h); if(t>1e-3&&t<T) hit(t,(q+d*t)/r,col,e); }
    void obox(vec3 o,vec3 d,vec3 c,float an,vec3 a,vec3 b,vec3 col){ float k=cos(an),z=sin(an); mat2 m=mat2(k,-z,z,k); vec3 O=o-c,D=d; O.xz=m*O.xz; D.xz=m*D.xz; float t=T; box(O,D,a,b,col,vec3(0.)); if(T<t) N.xz=N.xz*m; }
    ${light}
    void map(vec3 o,vec3 d){ T=1e5; E=vec3(0.); const vec3 Z=vec3(0.); ${map} }
    vec3 hemi(vec3 n){ float a=6.28318*R(),z=2.*R()-1.; return normalize(n+vec3(sqrt(1.-z*z)*vec2(cos(a),sin(a)),z)*.999); }
    void main(){ sd=uint(gl_FragCoord.x)*1973u+uint(gl_FragCoord.y)*9277u+uint(n)*26699u+1u; R(); R(); vec3 sum=vec3(0.); for(int k=0;k<${spp};k++){ vec2 p=(gl_FragCoord.xy+vec2(R(),R()))/res*2.-1.; p*=tanF*vec2(res.x/res.y,1.); vec3 o=cam[3].xyz,d=normalize(mat3(cam)*vec3(p,-1.)),f=vec3(1.),L=vec3(0.);
      for(int b=0;b<8;b++){ map(o,d); if(T>9e4){ if(b==0) L+=f*sky(d); break; } vec3 P=o+d*T,n=N,al=A,em=E; if(dot(n,d)>0.) n=-n; if(b==0) L+=f*em; if(float(b)>=B) break; o=P+n*2e-3; f*=al; L+=f*direct(o,n); d=hemi(n); } sum+=min(L,vec3(12.)); }
      vec3 c=sum/${spp}.; vec3 l=texelFetch(last,ivec2(gl_FragCoord.xy),0).rgb; gl_FragColor=vec4(mix(l,c,1./(n+1.)),1.); }`, u, { toneMapped: false });
  const show = s.quad('uniform sampler2D t; void main(){ gl_FragColor=vec4(texture2D(t,vUv).rgb,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}', { t: { value: null } }); acc.size();
  s.drawFn = (on = 1) => { const st = s.renderer.getScissorTest(); s.camera.updateMatrixWorld(); u.cam.value.copy(s.camera.matrixWorld); u.tanF.value = Math.tan(s.camera.fov * Math.PI / 360); u.B.value = bounces[on ? 0 : 1]; const loops = s.forced ? 6 : 1; for (let k = 0; k < loops && acc.n[on] < max; k++) { u.n.value = acc.n[on]++; u.last.value = rt[on][c[on]].texture; c[on] = 1 - c[on]; q.draw(rt[on][c[on]]); } s.renderer.setScissorTest(st); show.u.t.value = rt[on][c[on]].texture; show.draw(); }; return { u, bounces, acc };
}
/** Straight light from a small square lamp, with soft shadow. */
export const LAMP = (x, y, z, w, e) => `const vec3 LP=vec3(${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}); const float LW=${w.toFixed(2)}; const vec3 LE=vec3(${e.map(v => v.toFixed(2)).join()}); void map(vec3 o,vec3 d); vec3 sky(vec3 d){ return vec3(0.); } vec3 direct(vec3 p,vec3 n){ vec3 q=LP+vec3(R()-.5,0.,R()-.5)*2.*LW-p; float D=length(q); q/=D; float c=dot(n,q)*q.y; if(c<=0.) return vec3(0.); map(p,q); if(T<D-.02) return vec3(0.); return LE*c*4.*LW*LW/(D*D*3.14159); }`;
/** Straight sunlight; the soft edge comes from the size of the sun. */
export const SUN = `void map(vec3 o,vec3 d); vec3 sky(vec3 d){ return mix(vec3(.75,.88,1.),vec3(.25,.5,.95),clamp(d.y*2.,0.,1.))*2.2; } vec3 direct(vec3 p,vec3 n){ vec3 q=normalize(sunD+(vec3(R(),R(),R())-.5)*.05); float c=dot(n,q); if(c<=0.) return vec3(0.); map(p,q); if(T<9e4) return vec3(0.); return vec3(1.,.86,.62)*c*9.; }`;
