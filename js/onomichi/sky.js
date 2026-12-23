// 空・光・画面の仕上げ（onomichi-look の sky.js。このゲーム向けの違い：雲の量と、うろこ雲の日を足した。
// 仕上げは bloom・rays を別々に切れ、奥行きを使わないときは奥行きテクスチャを作らない）
import * as THREE from 'three';
import { mix, clamp, smooth } from './tex.js';

const C = (r, g, b) => [r, g, b];
// 時刻ごとの光（色はリニア値）
const KEY = [
  { h: 5.6, zen: C(.10, .16, .32), hor: C(.62, .42, .36), sun: C(1, .5, .28), i: .6, fog: C(.42, .38, .42), e: 1.25, n: .55, cl: C(.75, .5, .45) },
  { h: 7.5, zen: C(.13, .28, .60), hor: C(.72, .72, .72), sun: C(1, .8, .58), i: 4.2, fog: C(.60, .66, .72), e: 1.1, n: 0, cl: C(1.05, .98, .92) },
  { h: 12, zen: C(.10, .27, .68), hor: C(.62, .76, .92), sun: C(1, .95, .87), i: 4.6, fog: C(.56, .69, .84), e: 1.2, n: 0, cl: C(1.25, 1.25, 1.25) },
  { h: 16, zen: C(.13, .28, .60), hor: C(.80, .74, .64), sun: C(1, .80, .55), i: 4.8, fog: C(.66, .66, .66), e: 1.05, n: 0, cl: C(1.15, 1.02, .88) },
  { h: 17.3, zen: C(.11, .25, .52), hor: C(1.25, .66, .32), sun: C(1, .56, .25), i: 5.6, fog: C(.80, .55, .40), e: 1.38, n: .18, cl: C(1.15, .68, .46) },
  { h: 18.1, zen: C(.075, .115, .27), hor: C(.86, .34, .20), sun: C(1, .34, .13), i: 1.1, fog: C(.36, .24, .27), e: 1.3, n: .72, cl: C(.80, .32, .27) },
  { h: 18.8, zen: C(.022, .04, .12), hor: C(.17, .13, .20), sun: C(.45, .55, .85), i: .16, fog: C(.075, .085, .15), e: 1.75, n: 1, cl: C(.12, .10, .16) },
  { h: 21, zen: C(.006, .011, .035), hor: C(.035, .045, .08), sun: C(.45, .58, .9), i: .30, fog: C(.022, .03, .058), e: 1.9, n: 1, cl: C(.035, .042, .065) }];
export function lightAt(h) {
  let a = KEY[0], b = KEY[0]; for (let i = 0; i < KEY.length; i++) { if (KEY[i].h <= h) { a = KEY[i]; b = KEY[i + 1] || a; } } const t = a === b ? 0 : clamp((h - a.h) / (b.h - a.h)), o = {};
  for (const k in a) o[k] = Array.isArray(a[k]) ? a[k].map((x, i) => mix(x, b[k][i], t)) : mix(a[k], b[k], t);
  const an = (h - 5.7) / 12.6 * Math.PI, sd = new THREE.Vector3(Math.cos(an), Math.sin(an) * .92, Math.sin(an) * .38 + .2).normalize(); o.sunDir = sd;
  o.moon = h > 18.35; o.dir = o.moon ? new THREE.Vector3(.45, .62, .64).normalize() : sd.clone(); if (!o.moon && o.dir.y < .045) { o.dir.y = .045; o.dir.normalize(); } o.dirI = o.moon ? o.i : o.i * smooth(-.06, .05, sd.y); return o;
}
export const skyU = { uSun: { value: new THREE.Vector3() }, uMoon: { value: new THREE.Vector3(.45, .62, .64).normalize() }, uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSC: { value: new THREE.Color() }, uCl: { value: new THREE.Color() }, uFog: { value: new THREE.Color() }, uN: { value: 0 }, uT: { value: 0 }, uDisk: { value: 1 }, uCover: { value: 0 }, uUroko: { value: 0 } };
export function skyMesh(disk = 1) {
  const u = { ...skyU, uDisk: { value: disk } };
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: u,
    vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
    fragmentShader: `varying vec3 d;uniform vec3 uSun,uMoon,uZen,uHor,uSC,uCl,uFog;uniform float uN,uT,uDisk,uCover,uUroko;
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
void main(){vec3 v=normalize(d);float y=max(v.y,0.),mu=max(dot(v,uSun),0.);
float side=.5+.5*dot(normalize(v.xz+1e-4),normalize(uSun.xz+1e-4));
vec3 hz=mix(mix(uHor*vec3(.62,.74,.98),uZen*2.2,.35),uHor,smoothstep(.1,1.,side)*(1.-uN*.35)+uN*.0);
vec3 c=mix(hz,uZen,1.-exp(-y*3.6));
float up=smoothstep(-.12,.02,uSun.y);
c+=uSC*(pow(mu,7.)*.22+pow(mu,48.)*.5+pow(mu,600.)*3.)*up;
if(v.y>.0){vec2 q=v.xz/(v.y+.11)*.62+vec2(uT*.0035,uT*.001);float w=fb(q*vec2(.8,1.5)+fb(q*1.3)*.7);float den=smoothstep(.47-uCover,.80-uCover,w)*smoothstep(.0,.16,v.y);
if(uUroko>0.){vec2 g=v.xz/(v.y+.12)*.55+vec2(uT*.006,uT*.002);vec2 s=g*vec2(15.,19.)+vec2(fb(g*1.3),fb(g*1.3+4.))*4.,ip=floor(s),fp=fract(s);float pf=0.;
for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 o=vec2(float(i),float(j)),h=vec2(h2(ip+o),h2(ip+o+17.3));float sz=.3+.35*h2(ip+o+5.1);pf=max(pf,(1.-smoothstep(sz*.15,sz,length((o+h-fp)*vec2(1.,1.3))+(ns(s*3.)-.5)*.15))*(.6+.4*h2(ip+o+9.7)));}
float bd=smoothstep(.5,.7,fb(g*1.6+vec2(3.,1.))+fb(g*4.)*.1);den=max(den,pf*smoothstep(0.,.5,bd+h2(ip)*.3)*bd*smoothstep(.08,.3,v.y)*uUroko*.8);}
float e=fb(q*vec2(.8,1.5)+normalize(uSun.xz+1e-4)*.10+fb(q*1.3)*.7);float lit=clamp(.62+(w-e)*3.6,0.,1.4);
vec3 cc=mix(uZen*1.1+uHor*.18,uCl,lit)+uSC*pow(mu,6.)*.7*up*(1.-den*.6);c=mix(c,cc,den*.86);
if(uN>.4){vec2 s=vec2(atan(v.z,v.x)*70.,asin(v.y)*70.);vec2 id=floor(s);float r=h2(id);vec2 o=fract(s)-.5-(vec2(h2(id+3.),h2(id+7.))-.5)*.6;c+=vec3(.9,.95,1.)*step(.93,r)*smoothstep(.09,.0,length(o))*(uN-.4)*(1.-den)*(.4+.6*h2(id+1.))*(.75+.25*sin(uT*3.+r*90.));}}
if(uDisk>.5){c+=uSC*smoothstep(.99985,.99993,dot(v,uSun))*30.*up;float md=dot(v,uMoon);c+=vec3(.85,.9,1.)*(smoothstep(.99990,.99993,md)*(1.1+.4*ns(v.xy*400.))+pow(max(md,0.),900.)*.12)*smoothstep(.75,1.,uN);}
c=mix(c,uFog,smoothstep(.06,-.01,v.y)*.55);if(v.y<0.)c=mix(c,uFog*.55,smoothstep(0.,-.25,v.y));
gl_FragColor=vec4(c,1.);}` }));
  m.frustumCulled = false; m.renderOrder = -10; return m;
}

// 描画の仕上げ：陰影(AO)・にじみ・光芒・トーン
export class Finish {
  constructor(r, { taps = 14, steps = 34, aoDiv = 1.5 } = {}) {
    this.aoDiv = aoDiv;
    this.r = r; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.q.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(this.q); this.ao = true; this.bloom = true; this.rays = true; this.msaa = 4; this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
    const V = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', mk = (f, un) => new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: f, uniforms: un, depthTest: false, depthWrite: false, toneMapped: false });
    const t = () => ({ value: null }), n = x => ({ value: x }), v2 = () => ({ value: new THREE.Vector2() });
    this.mAO = mk(`varying vec2 u;uniform sampler2D tD;uniform vec2 px,pr;uniform float nr,fr;
float Z(vec2 p){float d=texture2D(tD,p).x;return nr*fr/(fr-(fr-nr)*d);}
vec3 P(vec2 p){float z=Z(p);return vec3((p*2.-1.)*pr*z,-z);}
void main(){vec3 p=P(u);if(-p.z>130.){gl_FragColor=vec4(1.);return;}
vec3 a=P(u+vec2(px.x,0.))-p,b=p-P(u-vec2(px.x,0.)),c=P(u+vec2(0.,px.y))-p,e=p-P(u-vec2(0.,px.y));
vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(e.z)?c:e));
float an=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2832,o=0.;
for(int i=0;i<${taps};i++){float f=(float(i)+.5)/${taps}.;float R=mix(.12,1.5,f*f);float g=an+float(i)*2.39996;vec2 of=vec2(cos(g),sin(g))*R/(-p.z)/pr*.5;of=clamp(of,-.12,.12);vec3 s=P(u+of)-p;float l=length(s)+1e-4;o+=max(0.,dot(n,s/l)-.08-.002*(-p.z))*smoothstep(R*2.4,R*.4,l);}
float k=clamp(1.-o/${taps}.*2.7,0.,1.);gl_FragColor=vec4(vec3(mix(k,1.,smoothstep(60.,130.,-p.z))),1.);}`, { tD: t(), px: v2(), pr: v2(), nr: n(.1), fr: n(3000) });
    this.mBlur = mk('varying vec2 u;uniform sampler2D t;uniform vec2 px;void main(){float s=0.;for(int i=0;i<4;i++)for(int j=0;j<4;j++)s+=texture2D(t,u+(vec2(i,j)-1.5)*px).x;gl_FragColor=vec4(vec3(s/16.),1.);}', { t: t(), px: v2() });
    this.mDown = mk('varying vec2 u;uniform sampler2D t;uniform vec2 px;uniform float th;void main(){vec3 c=texture2D(t,u).rgb*.25;c+=(texture2D(t,u+px*vec2(1,1)).rgb+texture2D(t,u+px*vec2(-1,1)).rgb+texture2D(t,u+px*vec2(1,-1)).rgb+texture2D(t,u+px*vec2(-1,-1)).rgb)*.125+(texture2D(t,u+px*vec2(2,0)).rgb+texture2D(t,u-px*vec2(2,0)).rgb+texture2D(t,u+px*vec2(0,2)).rgb+texture2D(t,u-px*vec2(0,2)).rgb)*.0625;if(th>0.){c=min(c,vec3(14.));float l=max(c.r,max(c.g,c.b));c*=max(l-th,0.)/max(l,1e-3);}gl_FragColor=vec4(c,1.);}', { t: t(), px: v2(), th: n(0) });
    this.mUp = mk('varying vec2 u;uniform sampler2D t,b;uniform vec2 px;void main(){vec3 c=vec3(0.);for(int i=-1;i<2;i++)for(int j=-1;j<2;j++)c+=texture2D(t,u+vec2(i,j)*px).rgb*(2.-abs(float(i)))*(2.-abs(float(j)));gl_FragColor=vec4(c/16.*.9+texture2D(b,u).rgb,1.);}', { t: t(), b: t(), px: v2() });
    this.mRay = mk(`varying vec2 u;uniform sampler2D tC,tD;uniform vec2 s;uniform float k;void main(){vec3 c=vec3(0.);if(k>.001){vec2 d=(s-u)/${steps}.,p=u+d*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.067,.0058))));float w=1.;for(int i=0;i<${steps};i++){vec2 q=clamp(p,0.,1.);c+=min(texture2D(tC,q).rgb,vec3(4.))*step(.99999,texture2D(tD,q).x)*w;w*=${(0.955 ** (34 / steps)).toFixed(4)};p+=d;}c*=k/${steps}.*smoothstep(1.1,.0,distance(s,u));}gl_FragColor=vec4(c,1.);}`, { tC: t(), tD: t(), s: v2(), k: n(0) });
    this.mOut = mk(`varying vec2 u;uniform sampler2D tC,tA,tB,tR;uniform float ex,T,ao,nt;uniform vec2 res;
vec3 fit(vec3 v){vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.4329510)+.238081;return a/b;}
void main(){vec3 c=texture2D(tC,u).rgb;float a=mix(1.,texture2D(tA,u).x,ao);c=min(c,vec3(48.));float l0=dot(c,vec3(.3,.6,.1));c*=mix(a,1.,smoothstep(1.,3.,l0)*.7);c+=texture2D(tB,u).rgb*mix(.10,.20,nt)+texture2D(tR,u).rgb;
vec2 q=u-.5;c*=1.-dot(q,q)*.62;c*=ex;
c=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*c;c=fit(c);c=clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.);
c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.14);c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));
float g=fract(sin(dot(gl_FragCoord.xy+fract(T)*91.7,vec2(12.9898,78.233)))*43758.5453);c+=(g-.5)*.018;gl_FragColor=vec4(c,1.);}`, { tC: t(), tA: t(), tB: t(), tR: t(), ex: n(1), T: n(0), ao: n(1), nt: n(0), res: v2() });
  }
  size(w, h) {
    if (this.rt) { this.rt.depthTexture?.dispose(); [this.rt, this.a0, this.a1, this.ray, ...this.mip].forEach(x => x.dispose()); } this.w = w; this.h = h; const o = { type: THREE.HalfFloatType, depthBuffer: false }, s = d => [Math.max(2, w / d | 0), Math.max(2, h / d | 0)];
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.msaa }); if (this.ao || this.rays) this.rt.depthTexture = new THREE.DepthTexture(w, h, THREE.FloatType); this.a0 = new THREE.WebGLRenderTarget(...s(this.aoDiv), { depthBuffer: false }); this.a1 = this.a0.clone(); this.ray = new THREE.WebGLRenderTarget(...s(4), o); this.mip = [2, 4, 8, 16, 32].map(d => new THREE.WebGLRenderTarget(...s(d), o)).concat([2, 4, 8, 16].map(d => new THREE.WebGLRenderTarget(...s(d), o)));
  }
  pass(m, rt) { this.q.material = m; this.r.setRenderTarget(rt); this.r.render(this.sc, this.cam); }
  render(scene, cam, L, T) {
    const r = this.r; r.setRenderTarget(this.rt); r.render(scene, cam); const U = this.mAO.uniforms, th = Math.tan(cam.fov * Math.PI / 360), sh = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    if (this.ao) { U.tD.value = this.rt.depthTexture; U.px.value.set(1 / this.w, 1 / this.h); U.pr.value.set(th * cam.aspect, th); U.nr.value = cam.near; U.fr.value = cam.far; this.pass(this.mAO, this.a0); this.mBlur.uniforms.t.value = this.a0.texture; this.mBlur.uniforms.px.value.set(1 / this.a0.width, 1 / this.a0.height); this.pass(this.mBlur, this.a1); }
    let up = null; if (this.bloom) { let src = this.rt; const D = this.mDown.uniforms; for (let i = 0; i < 5; i++) { D.t.value = src.texture; D.px.value.set(1 / src.width, 1 / src.height); D.th.value = i ? 0 : .85 / L.e; this.pass(this.mDown, this.mip[i]); src = this.mip[i]; }
    up = this.mip[4]; for (let i = 3; i >= 0; i--) { this.mUp.uniforms.t.value = up.texture; this.mUp.uniforms.b.value = this.mip[i].texture; this.mUp.uniforms.px.value.set(1 / up.width, 1 / up.height); this.pass(this.mUp, this.mip[5 + i]); up = this.mip[5 + i]; } }
    const sp = L.sunDir.clone().multiplyScalar(1000).add(cam.position).project(cam), f = cam.getWorldDirection(new THREE.Vector3()).dot(L.sunDir), k = this.rays && f > .2 && !L.moon ? smooth(.2, .7, f) * .34 * smooth(-.03, .04, L.sunDir.y) * smooth(.75, .2, L.sunDir.y) : 0; const Y = this.mRay.uniforms; Y.tC.value = this.rt.texture; Y.tD.value = this.rt.depthTexture; Y.s.value.set(sp.x * .5 + .5, sp.y * .5 + .5); Y.k.value = k; if (this.rays) this.pass(this.mRay, this.ray);
    const O = this.mOut.uniforms; O.tC.value = this.rt.texture; O.tA.value = this.a1.texture; O.tB.value = up ? up.texture : this.black; O.tR.value = this.rays ? this.ray.texture : this.black; O.ex.value = L.e; O.T.value = T; O.ao.value = this.ao ? 1 : 0; O.nt.value = L.n; this.pass(this.mOut, null); r.shadowMap.autoUpdate = sh;
  }
}
