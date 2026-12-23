// 空（グラデーション＋雲＋太陽）と尾道水道の海面シェーダー
import { WATER_N } from './lookMaterials.js';
import * as THREE from 'three';
import { glowTexture, clamp, lerp, smoothstep } from './util.js';
import { ONOMICHI } from './look.js';
import { lightAt, skyMesh, skyU } from './onomichi/sky.js';

const setLinear = (c, a) => c.setRGB(a[0], a[1], a[2], THREE.LinearSRGBColorSpace);

// ---------- 尾道さんぽの質感：時刻の光 ----------
// 町の灯りがともる時刻（timeOfDay.js の night）と、空の暗くなる時刻をそろえる：[ゲームの時刻, 光の表の時刻]
const HOURS = [[5.6, 5.6], [17.3, 17.3], [18.2, 18.05], [18.8, 18.4], [19.6, 18.85], [21, 21], [24, 21]];
const tableHour = (h) => {
  let i = 0;
  while (i < HOURS.length - 2 && HOURS[i + 1][0] <= h) i++;
  const [a, b] = [HOURS[i], HOURS[i + 1]];
  return lerp(a[1], b[1], clamp((h - a[0]) / (b[0] - a[0]), 0, 1));
};
const mixLight = (a, b, t) => {
  const o = {};
  for (const k of ['zen', 'hor', 'sun', 'fog', 'cl']) o[k] = a[k].map((x, i) => lerp(x, b[k][i], t));
  for (const k of ['i', 'e', 'n']) o[k] = lerp(a[k], b[k], t);
  return o;
};
const tint = new THREE.Color();
/** その日の夕暮れの性格（茜空・藤色の宵など）を、光の表の色に重ねる。1をこえる明るさは保つ */
function moodTint(a, hue, sat) {
  const m = Math.max(...a, 1e-4);
  tint.setRGB(a[0] / m, a[1] / m, a[2] / m, THREE.LinearSRGBColorSpace).offsetHSL(hue, sat, 0);
  return [tint.r * m, tint.g * m, tint.b * m];
}

/**
 * いまの時刻の光。色・強さ・露出は onomichi/sky.js の lightAt、太陽と月の向きは、このゲームのもの（time）を使う。
 * lightAt の表は 5.6〜21時なので、真夜中から明け方は、夜の値から夜明けの値へつなぐ
 */
export function lightNow(time) {
  const h = time.hour;
  const o = h < 5.6 ? mixLight(lightAt(21), lightAt(5.6), smoothstep(4.2, 5.6, h)) : mixLight(lightAt(tableHour(h)), lightAt(tableHour(h)), 0);
  const dusk = smoothstep(16.8, 17.9, h) * (1 - smoothstep(19, 19.8, h));
  if (dusk > 0) {
    const { hue, sat, purple } = time.mood;
    for (const k of ['hor', 'sun', 'cl', 'fog']) o[k] = moodTint(o[k], hue * dusk, sat * 0.6 * dusk);
    if (purple > 0) o.cl = o.cl.map((x, i) => lerp(x, x * [0.95, 0.72, 1.7][i], purple * 0.6 * dusk));
  }
  o.sunDir = time.sunDir;
  o.moonDir = time.moonDir;
  o.dir = time.lightDir;
  o.moon = !time.sunUp;
  o.dirI = time.sunUp ? o.i * smoothstep(-0.06, 0.05, time.sunDir.y)
    : 0.3 * (h > 12 ? smoothstep(19, 20.2, h) : 1 - smoothstep(4.6, 5.9, h));
  return o;
}

/** 空の色を光に合わせ、ときどき空を環境マップ（まわりからの光）に焼きなおす */
export class SkyLight {
  constructor(renderer, scene) {
    this.scene = scene;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    this.envScene.add(skyMesh(0));
    this.envHour = null;
    this.wait = 0;
  }

  update(time, L, elapsed, dt, sun, hemi) {
    setLinear(skyU.uZen.value, L.zen); setLinear(skyU.uHor.value, L.hor); setLinear(skyU.uSC.value, L.sun);
    setLinear(skyU.uCl.value, L.cl); setLinear(skyU.uFog.value, L.fog);
    skyU.uSun.value.copy(L.sunDir); skyU.uMoon.value.copy(L.moonDir);
    skyU.uN.value = L.n; skyU.uT.value = elapsed;
    skyU.uCover.value = (time.p.cloud - 0.35) * 0.22;
    skyU.uUroko.value = time.uroko || 0;
    setLinear(this.scene.fog.color, L.fog);
    setLinear(sun.color, L.sun); sun.intensity = L.dirI;
    setLinear(hemi.color, L.zen.map((z, i) => z * 0.6 + L.hor[i] * 0.4)); hemi.groundColor.set(0x8a7a66); hemi.intensity = 0.5;
    // 焼きなおしは、時刻が少し進んだときだけ（スマホで引っかからないよう、続けては行わない）
    this.wait -= dt;
    const gap = Math.abs(time.hour - this.envHour), moved = Math.min(gap, 24 - gap);
    if (this.envHour === null || moved > 1 || (moved > 0.1 && this.wait <= 0)) {
      const old = this.env;
      this.env = this.pmrem.fromScene(this.envScene, 0, 0.1, 10);
      this.scene.environment = this.env.texture;
      old?.dispose();
      this.envHour = time.hour;
      this.wait = 1;
    }
  }
}

const NOISE_GLSL = /* glsl */ `
  float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    float a = hash(i), b = hash(i+vec2(1.,0.)), c = hash(i+vec2(0.,1.)), d = hash(i+vec2(1.,1.));
    vec2 u = f*f*(3.-2.*f);
    return mix(a,b,u.x) + (c-a)*u.y*(1.-u.x) + (d-b)*u.x*u.y;
  }
  float fbm(vec2 p){
    float v = 0., a = .5;
    for(int i=0;i<5;i++){ v += a*noise(p); p = p*2.03 + vec2(17.1, 9.2); a *= .5; }
    return v;
  }
`;

// 空と海で共有するグラデーション関数
const SKY_GRAD_GLSL = /* glsl */ `
  uniform vec3 uZenith, uMid, uHorizon, uSunColor, uSunDir;
  uniform float uGlow;
  vec3 skyGradient(vec3 d){
    float t = clamp(d.y, 0., 1.);
    vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.22, t));
    col = mix(col, uZenith, smoothstep(0.16, 0.75, t));
    // 太陽方向の水平線だけが強く焼ける
    vec2 dh = normalize(d.xz + 1e-5), sh = normalize(uSunDir.xz + 1e-5);
    float az = pow(max(dot(dh, sh), 0.), 3.);
    float low = 1. - smoothstep(0., 0.32, t);
    col += uSunColor * az * low * uGlow * 0.35;
    float sd = max(dot(d, uSunDir), 0.);
    col += uSunColor * (pow(sd, 6.) * 0.22 + pow(sd, 48.) * 0.45) * uGlow;
    return col;
  }
`;

export class Sky {
  constructor(scene) {
    this.uniforms = {
      uZenith: { value: new THREE.Color() },
      uMid: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uSunColor: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uGlow: { value: 1 },
      uCloud: { value: 0.3 },
      uUroko: { value: 0 },
      uCloudBase: { value: new THREE.Color() },
      uCloudLit: { value: new THREE.Color() },
      uSunVis: { value: 1 },
      uTime: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main(){
          vDir = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.);
          gl_Position = p.xyww;
        }`,
      fragmentShader: /* glsl */ `
        ${NOISE_GLSL}
        ${SKY_GRAD_GLSL}
        uniform float uCloud, uSunVis, uTime, uUroko;
        uniform vec3 uCloudBase, uCloudLit;
        varying vec3 vDir;
        void main(){
          vec3 d = normalize(vDir);
          vec3 col = skyGradient(d);
          float sd = max(dot(d, uSunDir), 0.);
          // 太陽の円盤（水平線の下に沈むと消える）
          float disc = smoothstep(0.99955, 0.99975, sd) * uSunVis * smoothstep(-0.01, 0.01, d.y);
          col = mix(col, uSunColor * 1.6 + vec3(0.25), disc);
          // 雲：天球を平面に投影した fbm。夕方は下から照らされる
          if (d.y > 0.0) {
            vec2 uv = d.xz / (d.y + 0.12) * 0.55 + vec2(uTime * 0.006, uTime * 0.002);
            float n = fbm(uv * 1.3 + fbm(uv * 0.6) * 0.6);
            float thr = 1. - uCloud;
            float c = smoothstep(thr * 0.82, thr * 0.82 + 0.28, n);
            // うろこ雲：ばらばらの大きさの雲のつぶ（セルごとに位置と大きさをずらす）が、
            // ゆるく流れる大きな帯の中にだけ、びっしり集まる
            if (uUroko > 0.0) {
              vec2 q = uv * vec2(15.0, 19.0);
              q += vec2(fbm(uv * 1.3), fbm(uv * 1.3 + 4.0)) * 4.0;
              vec2 ip = floor(q), fp = fract(q);
              float puff = 0.0;
              for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
                vec2 o = vec2(float(i), float(j));
                vec2 h = vec2(hash(ip + o), hash(ip + o + 17.3));
                float size = 0.3 + 0.35 * hash(ip + o + 5.1);
                float dd = length((o + h - fp) * vec2(1.0, 1.3));
                puff = max(puff, (1.0 - smoothstep(size * 0.15, size, dd + (noise(q * 3.0) - 0.5) * 0.15)) * (0.6 + 0.4 * hash(ip + o + 9.7)));
              }
              // 帯は空の一部だけ（ところどころに、うろこの群れ）。帯のふちほど、つぶは小さくまばらに
              float band = smoothstep(0.5, 0.7, fbm(uv * 1.6 + vec2(3.0, 1.0)) + fbm(uv * 4.0) * 0.1);
              puff *= smoothstep(0.0, 0.5, band + hash(ip) * 0.3);
              float sky = smoothstep(0.08, 0.3, d.y);
              c = max(c, puff * band * sky * uUroko * 0.8);
            }
            c *= smoothstep(0.0, 0.1, d.y) * (1. - smoothstep(0.55, 0.95, d.y) * 0.5);
            float lit = 0.35 + 0.65 * pow(sd, 3.0) + 0.25 * (1. - smoothstep(0.0, 0.3, d.y));
            vec3 cc = mix(uCloudBase, uCloudLit, clamp(lit, 0., 1.));
            // 雲の縁の明るさ
            float edge = smoothstep(thr * 0.82, thr * 0.82 + 0.1, n) - smoothstep(thr * 0.82 + 0.1, thr * 0.82 + 0.3, n);
            cc += uCloudLit * edge * 0.25 * pow(sd, 2.);
            col = mix(col, cc, c * 0.92);
          }
          gl_FragColor = vec4(col, 1.);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(4500, 48, 24), mat);
    this.mesh.renderOrder = -10;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);

    // 星
    const starGeo = new THREE.BufferGeometry();
    const pos = [];
    for (let i = 0; i < 1400; i++) {
      const u = Math.random() * Math.PI * 2;
      const v = Math.acos(1 - Math.random() * 0.95);
      const r = 4200;
      pos.push(Math.sin(v) * Math.cos(u) * r, Math.cos(v) * r, Math.sin(v) * Math.sin(u) * r);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xfff8ee, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false });
    this.stars = new THREE.Points(starGeo, this.starMat);
    this.stars.renderOrder = -9;
    scene.add(this.stars);

    // 月
    this.moonMat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xfff2d8, transparent: true, depthWrite: false, fog: false });
    this.moon = new THREE.Sprite(this.moonMat);
    this.moon.scale.setScalar(150);
    this.moon.renderOrder = -8;
    scene.add(this.moon);
    const discMat = new THREE.MeshBasicMaterial({ color: 0xfff6e2, transparent: true, fog: false, depthWrite: false });
    this.moonDisc = new THREE.Mesh(new THREE.CircleGeometry(26, 32), discMat);
    this.moonDisc.renderOrder = -7;
    scene.add(this.moonDisc);
    if (ONOMICHI) {
      // 空・雲・星・月を、1つのシェーダーでまとめて描く
      this.mesh.visible = this.stars.visible = this.moon.visible = this.moonDisc.visible = false;
      this.dome = skyMesh(1);
      this.dome.renderOrder = 10;   // 空は最後に、何も描かれていない所だけ塗る
      scene.add(this.dome);
    }
  }

  update(time, camera, elapsed) {
    if (this.dome) return;   // 色は SkyLight が合わせる
    const p = time.p;
    const u = this.uniforms;
    u.uZenith.value.copy(p.zenith);
    u.uMid.value.copy(p.mid);
    u.uHorizon.value.copy(p.horizon);
    u.uSunColor.value.copy(p.sun);
    u.uSunDir.value.copy(time.sunDir);
    u.uGlow.value = p.glow;
    u.uCloud.value = p.cloud;
    u.uUroko.value = time.uroko || 0;
    u.uCloudBase.value.copy(p.cloudBase);
    u.uCloudLit.value.copy(p.cloudLit);
    u.uSunVis.value = time.sunDir.y > -0.05 ? 1 : 0;
    u.uTime.value = elapsed;

    this.mesh.position.copy(camera.position);
    this.stars.position.copy(camera.position);
    this.stars.rotation.y = elapsed * 0.002;
    this.starMat.opacity = Math.max(0, p.night - 0.25) * 1.2;

    const mp = time.moonDir.clone().multiplyScalar(3600).add(camera.position);
    this.moon.position.copy(mp);
    this.moonDisc.position.copy(mp);
    this.moonDisc.lookAt(camera.position);
    this.moonMat.opacity = p.night * 0.55;
    this.moonDisc.material.opacity = Math.min(1, p.night * 1.3);
  }
}

export class Sea {
  constructor(scene, seaLevel) {
    this.uniforms = {
      uZenith: { value: new THREE.Color() },
      uMid: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uSunColor: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3() },
      uGlow: { value: 1 },
      uDeep: { value: new THREE.Color() },
      uFogColor: { value: new THREE.Color() },
      uFogNear: { value: 200 },
      uFogFar: { value: 3000 },
      uFogDensity: { value: 0 },
      uTime: { value: 0 },
      uSpec: { value: 1 },
      uMoonDir: { value: new THREE.Vector3() },
      uNight: { value: 0 },
      tWaves: { value: WATER_N },
      uWakes: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0)) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main(){
          vec4 w = modelMatrix * vec4(position, 1.);
          vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${WATER_N ? '#define FINE_WAVES' : ''}
        ${NOISE_GLSL}
        ${SKY_GRAD_GLSL}
        #ifdef FINE_WAVES
        uniform sampler2D tWaves;
        #endif
        uniform vec3 uDeep, uFogColor, uMoonDir;
        uniform float uFogNear, uFogFar, uFogDensity, uTime, uSpec, uNight;
        uniform vec4 uWakes[6]; // xy=位置(xz), z=強さ, w=進行方向の角度
        varying vec3 vWorld;

        float waveH(vec2 p){
          float t = uTime;
          float h = 0.;
          h += sin(dot(p, vec2(0.021, 0.034)) + t*0.9) * 0.6;
          h += sin(dot(p, vec2(-0.043, 0.027)) + t*1.3) * 0.35;
          h += sin(dot(p, vec2(0.08, -0.05)) + t*1.9) * 0.18;
          h += (noise(p*0.09 + t*0.12) - .5) * 0.9;
          h += (noise(p*0.31 - t*0.2) - .5) * 0.35;
          return h;
        }
        void main(){
          vec3 toCam = cameraPosition - vWorld;
          float dist = length(toCam);
          vec3 V = toCam / dist;
          vec2 p = vWorld.xz;
          // 遠いほど波を細かく見せない
          float e = 0.6 + dist * 0.004;
          float hC = waveH(p);
          float dx = (waveH(p + vec2(e, 0.)) - hC) / e;
          float dz = (waveH(p + vec2(0., e)) - hC) / e;
          float amp = 0.35 / (1. + dist * 0.0025);
          vec3 N = normalize(vec3(-dx * amp, 1., -dz * amp));

          #ifdef FINE_WAVES
          // 細かな波：向きと速さのちがう4枚の波の絵を重ねる。遠くはなだらかに
          vec2 q = p * 1.6;
          vec3 fine = (texture2D(tWaves, q / 27. + vec2(uTime / 34., uTime / 58.)) + texture2D(tWaves, q / 103. + vec2(uTime / 17., 0.) * .4)
            + texture2D(tWaves, q.yx / 107. - vec2(-uTime / 19., uTime / 29.) * .4) + texture2D(tWaves, q / vec2(1091., 1027.) - vec2(uTime / 109., -uTime / 113.))).xyz * .5 - 1.;
          float rough = 1. / (1. + dist * .0012);
          N = normalize(vec3(N.x * .6 + fine.x * .34 * rough, 1., N.z * .6 + fine.y * .34 * rough));
          #endif
          vec3 R = reflect(-V, N);
          R.y = abs(R.y);
          vec3 Rs = R;   // 太陽・月のきらめき用
          #ifdef FINE_WAVES
          // 波立った海は、水平線ぎわでも鏡にはならず、少し上の空を映す（白っぽくならない）
          R = normalize(R + vec3(0., .16, 0.));
          vec3 sky = skyGradient(R);
          float fres = 0.02 + 0.98 * pow(1. - max(dot(V, N), 0.), 4.) / 1.75;
          #else
          vec3 sky = skyGradient(R);
          float fres = 0.04 + 0.96 * pow(1. - max(dot(V, N), 0.), 5.);
          #endif
          vec3 col = mix(uDeep, sky, clamp(fres * 1.1, 0., 1.));

          // 太陽・月のきらめき（光の道）
          float sp = pow(max(dot(Rs, uSunDir), 0.), 260.) * 3.0 + pow(max(dot(Rs, uSunDir), 0.), 30.) * 0.25;
          #ifdef FINE_WAVES
          sp = sp * 1.5 + pow(max(dot(Rs, uSunDir), 0.), 70.) * .9;   // 波にくだけて散る光の道
          #endif
          col += uSunColor * sp * uSpec;
          float mp = pow(max(dot(Rs, uMoonDir), 0.), 220.) * 1.6;
          col += vec3(1.0, 0.93, 0.8) * mp * uNight;

          // 船の引き波（白い筋）
          for (int i = 0; i < 6; i++) {
            vec4 w = uWakes[i];
            if (w.z <= 0.) continue;
            vec2 d = p - w.xy;
            vec2 dv = vec2(cos(w.w), sin(w.w));
            float behind = -dot(d, dv);         // 進行方向の後ろ側
            if (behind < -2.) continue;
            behind = max(behind, 0.);
            float spread = 2.0 + behind * 0.22;  // V字に広がる
            float lat = abs(d.x * dv.y - d.y * dv.x);
            float ridge = exp(-pow((lat - spread * 0.55) / (1.2 + behind * 0.04), 2.));
            float core = exp(-pow(lat / (1.5 + behind * 0.03), 2.));
            float fade = exp(-behind / 140.);
            float foam = (ridge * 0.7 + core * 0.5) * fade * w.z;
            foam *= 0.55 + 0.45 * noise(p * 0.6 + uTime);
            col = mix(col, mix(sky, vec3(1.), 0.6), clamp(foam, 0., 0.85));
          }

          float f = uFogDensity > 0. ? 1. - exp(-uFogDensity * uFogDensity * dist * dist) : smoothstep(uFogNear, uFogFar, dist);
          col = mix(col, uFogColor, f);
          gl_FragColor = vec4(col, 1.);
          #include <colorspace_fragment>
        }`,
    });
    const geo = new THREE.PlaneGeometry(14000, 14000, 1, 1);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.set(0, seaLevel, -3000);
    if (WATER_N) this.mesh.renderOrder = 9;   // 海も、町や山に隠れない所だけ塗る
    scene.add(this.mesh);
  }

  update(time, fog, elapsed, wakes, L) {
    const u = this.uniforms;
    const p = time.p;
    u.uZenith.value.copy(p.zenith);
    u.uMid.value.copy(p.mid);
    u.uHorizon.value.copy(p.horizon);
    u.uSunColor.value.copy(p.sun);
    u.uSunDir.value.copy(time.sunDir);
    u.uGlow.value = p.glow;
    u.uDeep.value.copy(p.sea);
    u.uFogColor.value.copy(fog.color);
    if (L) {
      setLinear(u.uZenith.value, L.zen); setLinear(u.uHorizon.value, L.hor); setLinear(u.uSunColor.value, L.sun);
      u.uMid.value.copy(u.uHorizon.value).lerp(u.uZenith.value, 0.55);
      setLinear(u.uDeep.value, [0.012 + L.zen[0] * 0.12, 0.05 * (1 - L.n * 0.8) + L.zen[1] * 0.16, 0.05 * (1 - L.n * 0.75) + L.zen[2] * 0.13]);
      u.uFogDensity.value = fog.density;
    } else {
      u.uFogNear.value = fog.near;
      u.uFogFar.value = fog.far;
    }
    u.uTime.value = elapsed;
    u.uSpec.value = time.sunDir.y > -0.03 ? 1 : 0;
    u.uMoonDir.value.copy(time.moonDir);
    u.uNight.value = p.night;
    for (let i = 0; i < 6; i++) {
      const w = wakes[i];
      if (w) u.uWakes.value[i].set(w.x, w.z, w.strength, w.angle);
      else u.uWakes.value[i].set(0, 0, 0, 0);
    }
  }
}
