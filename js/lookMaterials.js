// 「尾道さんぽの質感」で使う材質の入口。
// 旧表示（やわらかい絵・アニメの絵・元の絵）では、これまでどおりの Lambert をそのまま返す。
// 新しい質感では、空の環境マップの光も受ける Standard（粗さ・金属感のある材質）にする
import * as THREE from 'three';
import { ONOMICHI } from './look.js';
import { makeTextures } from './onomichi/tex.js';

/**
 * new THREE.MeshLambertMaterial(opts) の代わり。新しい質感では、絵のない無地の材質に、色から選んだ質感
 * （茶色は木、灰色は石やコンクリート、白や色つきはうすい塗りむら）をつける。plain: true は無地のまま（人の肌や服）
 */
export function litMaterial({ plain = false, ...opts } = {}) {
  if (!ONOMICHI) return new THREE.MeshLambertMaterial(opts);
  if (!plain && !opts.map && !opts.transparent && opts.emissive === undefined) return skin('auto', opts);
  return new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...opts });
}

/** 部屋の中：空の光は窓からしか入らないので弱め、畳や木に照り返した、暖かい色の光にする */
export function dimEnvironment(root, k = 0.62) {
  if (!ONOMICHI) return;
  const sum = 'iblIrradiance += getIBLIrradiance( geometryNormal );', all = '#include <lights_fragment_maps>', done = new Set();
  const warm = sum + ' iblIrradiance = dot(iblIrradiance, vec3(0.3, 0.5, 0.2)) * vec3(1.2, 1.0, 0.76);';
  root.traverse((o) => {
    for (const m of [].concat(o.material || [])) {
      if (!m.isMeshStandardMaterial || done.has(m)) continue;
      done.add(m);
      m.envMapIntensity = k;
      const before = m.onBeforeCompile, key = m.customProgramCacheKey();
      m.onBeforeCompile = function (sh, r) {
        before.call(this, sh, r);
        sh.fragmentShader = sh.fragmentShader.replace(all, THREE.ShaderChunk.lights_fragment_maps).replace(sum, warm);
      };
      m.customProgramCacheKey = () => 'room|' + key;
    }
  });
}

// ---------- 質感（onomichi/tex.js）を、いまの色の上に重ねる ----------
/** テクスチャ1枚の幅（m）。並びは、下の束（配列テクスチャ）の層の番号 */
const WIDTH = { soil: 4, forest: 60, granite: 1.8, stonewall: 2.6, pave: 1.8, asphalt: 3.4, concrete: 3, plaster: 3.2, yakisugi: 2, wood: 1.2, kawara: 1.12, tin: 1.9, bark: 0.9 };
const KINDS = Object.keys(WIDTH), LAYER = Object.fromEntries(KINDS.map((k, i) => [k, i]));
const means = new Map();
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** 絵の平均の色（リニア）。平均で割って重ねると、もとの明るさと色を保ったまま、むらと凹凸だけが足される */
function meanColor(tex) {
  if (means.has(tex)) return means.get(tex);
  const img = tex.image;
  const d = img.data || img.getContext('2d').getImageData(0, 0, img.width, img.height).data;
  const s = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < d.length; i += 28, n++) for (let k = 0; k < 3; k++) s[k] += toLinear(d[i + k] / 255);
  const m = new THREE.Color().setRGB(s[0] / n, s[1] / n, s[2] / n, THREE.LinearSRGBColorSpace);
  means.set(tex, m);
  return m;
}

/** 樹皮：縦に走る厚い皮の筋と、ところどころの横の割れ目（上下左右につながる） */
function barkTexture(S) {
  const H = new Float32Array(S * S), color = new Uint8Array(S * S * 4), n = new Uint8Array(S * S * 4), k = new Uint8Array(S * S * 4), P = Math.PI * 2;
  const rnd = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5; return v - Math.floor(v); };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    const w = u * 12 + 0.5 * Math.sin(P * (2 * v + u)) + 0.28 * Math.sin(P * (5 * v - 2 * u)) + 0.12 * Math.sin(P * (13 * v + 3 * u));
    const c = ((Math.floor(w) % 12) + 12) % 12, f = w - Math.floor(w), q = v * 5 + rnd(c, 1) + 0.25 * f, qi = Math.floor(q) % 5, t = q - Math.floor(q);
    const ridge = Math.min(1, Math.min(f, 1 - f) * 4.5), crack = Math.min(1, Math.min(t, 1 - t) * 14 + 0.25), grain = rnd(x, y), fiber = rnd(x, y >> 4);
    const h = Math.sqrt(ridge) * crack, i = y * S + x, l = (46 + 96 * h) * (0.86 + 0.24 * rnd(c, qi + 7)) + (grain - 0.5) * 16 + (fiber - 0.5) * 18;
    H[i] = h * 7 + fiber * 0.8 + grain * 0.4;
    color[i * 4] = Math.max(0, l * 1.06); color[i * 4 + 1] = Math.max(0, l * 0.97); color[i * 4 + 2] = Math.max(0, l * 0.86); color[i * 4 + 3] = 255;
    k[i * 4 + 1] = 240;
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (H[y * S + (x + 1) % S] - H[y * S + (x + S - 1) % S]) * 0.55, dy = (H[((y + 1) % S) * S + x] - H[((y + S - 1) % S) * S + x]) * 0.55, l = 1 / Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
    n[i] = (0.5 - dx * l * 0.5) * 255; n[i + 1] = (0.5 - dy * l * 0.5) * 255;
  }
  const im = (data) => ({ image: { data, width: S, height: S } });
  return { map: im(color), normalMap: im(n), roughnessMap: im(k) };
}

/**
 * 13種類の質感を、2枚の配列テクスチャ（色／凹凸と粗さ）に束ねる。材質ごとにテクスチャを切りかえずにすみ、
 * 1つの材質の中で、木・しっくい・トタンなどを選べる。ほかの絵では作らない（読みこみも重くならない）
 */
const PACK = ONOMICHI ? await (async () => {
  const T = await makeTextures(async () => {});
  T.bark = barkTexture(T.soil.map.image.width);
  const S = T.soil.map.image.width, N = S * S * 4, color = new Uint8Array(N * KINDS.length), relief = new Uint8Array(N * KINDS.length);
  const inv = [];
  KINDS.forEach((k, l) => {
    const n = T[k].normalMap.image.data, q = T[k].roughnessMap.image.data;
    color.set(T[k].map.image.data, l * N);
    for (let i = 0; i < N; i += 4) { const o = l * N + i; relief[o] = n[i]; relief[o + 1] = n[i + 1]; relief[o + 2] = q[i + 1]; relief[o + 3] = 255; }
    const m = meanColor(T[k].map);
    inv.push(new THREE.Vector3(1 / m.r, 1 / m.g, 1 / m.b));
  });
  const array = (data, srgb) => {
    const t = new THREE.DataArrayTexture(data, S, S, KINDS.length);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = matchMedia('(pointer: coarse)').matches ? 1 : 4;   // スマホでは、重いわりに見分けがつきにくいので使わない
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { cards: { leaf: T.leaf, needle: T.needle, tuft: T.tuft }, waterN: T.waterN, mean: Object.fromEntries(KINDS.map((k) => [k, meanColor(T[k].map).clone()])), uniforms: {
    sColor: { value: array(color, true) }, sRelief: { value: array(relief, false) },
    sInv: { value: inv }, sWide: { value: KINDS.map((k) => WIDTH[k]) },
  } };
})() : null;

// 空の映りこみ：ざらざらした面では、陰の空の光とほぼ同じになるので、そちらで代えて、環境マップを読む回数を減らす
const IBL = THREE.ShaderChunk.lights_fragment_maps.replace('radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );',
  'if (material.roughness < 0.7) radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ); else radiance += iblIrradiance * RECIPROCAL_PI;');
const VERT = 'varying vec2 sLocal;\nvarying vec3 sP, sN;\nflat varying vec3 sSize;\nflat varying vec4 sPick;\n';
/** どちらの材質でも使う、フラグメント側の道具。sUV・sGX・sGY は、いま貼っている場所と、その変わりかた */
const FRAG = `uniform mediump sampler2DArray sColor, sRelief;
uniform vec3 sInv[${KINDS.length}];
uniform float sWide[${KINDS.length}];
varying vec2 sLocal;
varying vec3 sP, sN;
flat varying vec3 sSize;
flat varying vec4 sPick;
vec2 sUV, sGX, sGY;
float sL, sBump, sMixK, sNear;
vec3 sMean1(vec3 c, float k) { return mix(vec3(dot(c, vec3(0.3333))), c, k); }
vec3 sTex(float l, float sat) { return sMean1(textureGrad(sColor, vec3(sUV, l), sGX, sGY).rgb * sInv[int(l)], sat); }
vec3 sWave(vec3 eye, vec3 N, float side) {
  vec3 m = textureGrad(sRelief, vec3(sUV, sL), sGX, sGY).xyz;
  vec2 w = (m.xy * 2.0 - 1.0) * sBump;
  vec3 q0 = dFdx(eye), q1 = dFdy(eye), a = cross(q1, N), b = cross(N, q0);
  vec3 T = a * sGX.x + b * sGY.x, B = a * sGX.y + b * sGY.y;
  float d = max(dot(T, T), dot(B, B)), k = d == 0.0 ? 0.0 : inversesqrt(d) * side;
  return normalize((T * w.x + B * w.y) * k + N * sqrt(max(0.05, 1.0 - min(0.95, dot(w, w)))));
}
`;
const ROUGH = `float roughnessFactor = roughness;
  if (sNear > 0.0) roughnessFactor = mix(roughness, mix(0.88, textureGrad(sRelief, vec3(sUV, sL), sGX, sGY).z, sNear), sMixK);`;
const NORMAL = `#include <normal_fragment_maps>
  if (sNear > 0.0 && sBump > 0.0) normal = sWave(-vViewPosition, normal, faceDirection);`;

function inject(m, key, uniforms, vert, frag) {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, PACK.uniforms, uniforms);
    sh.vertexShader = VERT + (vert.head || '') + sh.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
      mat4 sMat = modelMatrix;
      #ifdef USE_INSTANCING
        sMat = modelMatrix * instanceMatrix;
      #endif
      sLocal = uv; sSize = vec3(0.0, 1.0, 0.0); sPick = vec4(0.0);
      sP = (sMat * vec4(position, 1.0)).xyz; sN = normalize(mat3(sMat) * normal);
      ${vert.main}`);
    sh.fragmentShader = FRAG + (frag.head || '') + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
      // 凹凸と粗さは、近くだけ（遠くは見分けがつかないので、計算を省く）
      sNear = 1.0 - smoothstep(35.0, 60.0, length(vViewPosition));
{\n${frag.main}\n  sBump *= sNear;\n}`)
      .replace('#include <roughnessmap_fragment>', ROUGH)
      .replace('#include <normal_fragment_maps>', NORMAL)
      .replace('#include <lights_fragment_maps>', IBL);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

// ---------- 地面・道・石段・石垣などの大きな面 ----------
// どこを基準に貼るか（形や UV は変えず、シェーダーの中で決める）
const PROJECT = {
  xz: 'sUV = sP.xz / uTile;',                                                                                   // 地面：真上から
  uv: 'sUV = sLocal * uTile;',                                                                                  // 道・石垣：いまの UV にそって
  face: 'vec3 sA = abs(sN); sUV = (sA.y > 0.7 ? sP.xz : (sA.x > sA.z ? sP.zy : sP.xy)) / uTile;',               // 建てた面：面の向きごとに
};
/** 帯の両わきの線（道の UV の u = 0〜1 が道の幅） */
const EDGES = {
  road: `float sE = min(sLocal.x, 1.0 - sLocal.x);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.7, 0.64) * (0.75 + 0.25 * sDet), smoothstep(0.021, 0.025, sE) * smoothstep(0.045, 0.041, sE) * 0.85);
    diffuseColor.rgb *= mix(0.6, 1.0, smoothstep(0.008, 0.02, sE));`,
  kerb: `float sE = min(sLocal.x, 1.0 - sLocal.x);
    diffuseColor.rgb = mix(vec3(0.27, 0.25, 0.21) * (0.7 + 0.3 * sFar), diffuseColor.rgb, smoothstep(0.074, 0.08, sE)) * (1.0 - 0.45 * smoothstep(0.008, 0.0, abs(sE - 0.078)));`,
};
const WARM = new THREE.Color().setRGB(1.16, 1, 0.76, THREE.LinearSRGBColorSpace);

/** 今の絵（map）をやめて、その平均の色を材質の色に写す */
function dropMap(m) {
  if (m.map) { m.color.multiply(meanColor(m.map)); m.map = null; }
}

/**
 * 質感つきの材質。kind は tex.js の名前（'terrain' は、草の色のところを soil、灰色のところを asphalt の粒にする）。
 * opts はこれまでの材質の指定（ほかの絵では、これだけがそのまま使われる）。
 * o.by 貼りかた（PROJECT）、o.tile 1枚の幅（m）。by: 'uv' では、いまの UV に掛ける数 [横, 縦]、o.keep 今の絵（map）を残すか、
 * o.tone 質感そのものの色合いへ寄せる割合、o.gain 明るさ、o.bump 凹凸の強さ、o.edge 両わきの線、o.sky 空の光の強さ（屋根の下は弱める）
 */
export function surf(kind, opts = {}, o = {}) {
  if (!ONOMICHI) return litMaterial(opts);
  const terrain = kind === 'terrain', name = terrain ? 'soil' : kind;
  const { by = 'face', keep = false, tone = 0, gain = 1, bump = 1, edge = '', sky = 1 } = o;
  const m = litMaterial({ ...opts, plain: true, roughness: 1 });
  m.envMapIntensity = sky;
  if (!keep) dropMap(m);
  m.color.multiplyScalar(gain);
  const tile = o.tile ?? WIDTH[name], [tu, tv] = Array.isArray(tile) ? tile : [tile, tile];
  // 石畳は、日かげで空の青を受けて冷たく見えるので、砂岩ふうの暖かい色へ寄せる
  const hue = PACK.mean[name].clone();
  if (kind === 'pave') hue.multiply(WARM);
  const lum = hue.r * 0.2126 + hue.g * 0.7152 + hue.b * 0.0722;
  const uniforms = { uTile: { value: new THREE.Vector2(tu, tv) }, uHue: { value: new THREE.Vector4(hue.r / lum, hue.g / lum, hue.b / lum, tone) }, uLay: { value: new THREE.Vector2(LAYER[name], bump) } };
  // くり返しが目立たないよう、ずっと大きく引きのばした同じ絵を、うすく重ねる
  return inject(m, `surf|${by}|${edge}|${terrain ? 1 : 0}|${['asphalt', 'granite', 'stonewall'].includes(name) ? 1 : 0}`, uniforms, { main: '' }, { head: 'uniform vec2 uTile, uLay;\nuniform vec4 uHue;\n', main: `
      ${PROJECT[by]}
      sGX = dFdx(sUV); sGY = dFdy(sUV); sL = uLay.x; sBump = uLay.y; sMixK = 1.0;
      float sTone = uHue.w;
      ${terrain ? `float sGreen = smoothstep(0.02, 0.09, (diffuseColor.g - diffuseColor.b) / max(diffuseColor.g, 0.02) - 0.12);
      if (sGreen < 0.5) sL = ${LAYER.asphalt}.0;
      sBump *= mix(0.3, 1.0, sGreen); sTone *= sGreen;` : ''}
      vec3 sDet = sTex(sL, 0.45), sFar = sMean1(textureGrad(sColor, vec3(sUV * 0.137 + 0.31, sL), sGX * 0.137, sGY * 0.137).rgb * sInv[int(sL)], 0.45);
      ${terrain ? 'sFar = mix(vec3(1.0), sFar, sGreen);' : ''}
      diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * uHue.rgb, sTone) * sDet * mix(vec3(1.0), sFar, 0.45);
      ${['asphalt', 'granite', 'stonewall'].includes(name) ? 'diffuseColor.rgb *= vec3(1.1, 1.0, 0.82);' : terrain ? 'diffuseColor.rgb *= mix(vec3(1.1, 1.0, 0.82), vec3(1.0), sGreen);' : ''}   // 灰色の地面は、空の青を受けて冷たく見えるので少し暖かく
      ${EDGES[edge] || ''}` });
}

// ---------- 建物と小物 ----------
// 頂点側で、面の色から質感の層を選ぶ（sPick = 層の番号, 色むらの強さ, 凹凸の強さ, 色味の残し具合）
const PICK_HEAD = 'uniform vec3 diffuse;\n';
const BROWN = `vec3 sC = diffuse;
      #if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
        sC *= vColor.rgb;
      #endif
      float sHi = max(sC.r, max(sC.g, sC.b)), sLo = min(sC.r, min(sC.g, sC.b)), sGray = (sHi - sLo) / max(sHi, 0.001);
      bool sBrown = sC.r > sC.g * 1.12 && sC.g > sC.b * 1.08 && sC.g > sC.r * 0.3 && sC.g < sC.r * 0.8 && sC.b < sC.r * 0.72;
      float sHash = fract(sin(dot(floor(sC * 97.0) + floor(sSeed * 3.0), vec3(12.98, 78.23, 37.71))) * 43758.5);`;
const L = (k) => LAYER[k] + '.0';
const PICKS = {
  // 小物：茶色は木、灰色は石（明るいもの）かコンクリート、黒や色つきは、うすい塗りむら
  auto: `${BROWN}
      sPick = sBrown ? vec4(${L('wood')}, 0.85, 0.8, 0.5) : sGray < 0.3 ? (sHi > 0.6 ? vec4(${L('plaster')}, 0.3, 0.3, 0.5) : sHi > 0.09 ? vec4(${L('granite')}, 0.6, 0.6, 0.4) : vec4(${L('concrete')}, 0.25, 0.2, 0.5)) : vec4(${L('concrete')}, 0.3, 0.25, 0.5);`,
  // 家の壁：茶色は焼杉、明るい色はしっくい（家によってトタン）、暗い灰色はコンクリート
  wall: `${BROWN}
      sPick = sBrown && sHi < 0.4 ? vec4(${L('yakisugi')}, 1.0, 1.0, 0.7) : sHash < 0.2 ? vec4(${L('tin')}, 0.95, 1.0, 1.0) : sHi < 0.35 && sGray < 0.3 ? vec4(${L('concrete')}, 0.9, 0.8, 0.7) : vec4(${L('plaster')}, 0.9, 0.9, 0.9);`,
  // ビルや学校など、鉄筋コンクリートの大きな建物：塗り壁か、打ち放し。板張りやトタンにはしない
  block: `${BROWN}
      sPick = sHash < 0.35 || sHi < 0.35 ? vec4(${L('concrete')}, 0.75, 0.7, 0.8) : vec4(${L('plaster')}, 0.7, 0.7, 0.85);`,
  roof: `sPick = vec4(${L('kawara')}, 1.0, 1.0, 0.6);`,
  tin: `sPick = vec4(${L('tin')}, 0.95, 1.0, 1.0);`,
};
/** 模型の材質（形にそった UV を metreUV で作ってある） */
const MODEL = { kawara: [1, 1, 0.6], plaster: [0.8, 0.8, 0.8], yakisugi: [1, 1, 0.7], wood: [0.8, 0.8, 0.5], granite: [0.8, 0.9, 0.6], concrete: [0.8, 0.7, 0.6], bark: [1, 1.2, 0.6] };

/**
 * 建物・小物の質感。kind は 'auto' | 'wall' | 'roof' | 'tin'、模型用の質感の名前（MODEL）、'metal'（絵なしの金属）。
 * opts はこれまでの材質の指定（ほかの絵では、これだけがそのまま使われる）
 */
export function skin(kind, opts = {}) {
  if (!ONOMICHI) return litMaterial(opts);
  if (kind === 'metal') return litMaterial({ ...opts, plain: true, roughness: 0.42, metalness: 0.65 });
  const m = litMaterial({ ...opts, plain: true });
  dropMap(m);
  m.userData.skin = kind;   // 同じ質感・同じ色どうしは、まとめて描ける（town.js の _mergeStatic）
  const model = MODEL[kind], roof = kind === 'roof';
  const main = `vec3 sSeed = vec3(0.0);
      #ifdef USE_INSTANCING
        sSize = vec3(length(sMat[0].xyz), length(sMat[1].xyz), length(sMat[2].xyz));
        sSeed = sMat[3].xyz;
        ${roof ? '' : 'sP = position * sSize + fract(sSeed.zxz * 0.37) * vec3(7.0, 0.0, 7.0); sN = normal;'}
      #endif
      ${kind === 'bark' ? `#ifdef USE_INSTANCING
        sLocal = uv * vec2(3.0 * sSize.x, sSize.y) + fract(sSeed.xz * 0.37);   // 円柱を1周 → 幹まわりの長さ
      #endif` : ''}
      ${model ? `sPick = vec4(${LAYER[kind]}.0, ${model.map((v) => v.toFixed(2)).join(', ')});` : PICKS[kind]}`;
  // 屋根は、流れの向き（下りる方向）にそって瓦を並べる。ほかは面の向きごとに貼り、木目は長いほうへ流す
  const place = model ? 'sUV = sLocal; sGX = dFdx(sUV); sGY = dFdy(sUV);' : roof ? `
      vec2 sD = length(sN.xz) > 0.05 ? normalize(sN.xz) : vec2(0.0, 1.0);
      vec2 sO = floor(sP.xz / 64.0) * 64.0;
      mat3x2 sM = mat3x2(-sD.y, -sD.x / max(sN.y, 0.35), 0.0, 0.0, sD.x, -sD.y / max(sN.y, 0.35));
      sUV = sM * (sP - vec3(sO.x, 0.0, sO.y)); sGX = sM * dFdx(sP); sGY = sM * dFdy(sP);` : `
      vec3 sA = abs(sN);
      int sF = sA.y > max(sA.x, sA.z) ? 1 : sA.x > sA.z ? 0 : 2;
      vec3 sX = dFdx(sP), sY = dFdy(sP);
      sUV = sF == 1 ? sP.xz : sF == 0 ? sP.zy : sP.xy; sGX = sF == 1 ? sX.xz : sF == 0 ? sX.zy : sX.xy; sGY = sF == 1 ? sY.xz : sF == 0 ? sY.zy : sY.xy;
      vec2 sS = sF == 1 ? sSize.xz : sF == 0 ? sSize.zy : sSize.xy;
      if (sL == ${L('wood')} && sS.x > sS.y) { sUV = sUV.yx; sGX = sGX.yx; sGY = sGY.yx; }`;
  return inject(m, `skin|${kind}`, {}, { head: PICK_HEAD, main }, { main: `
      sL = floor(sPick.x + 0.5); sBump = sPick.z; sMixK = sPick.y;
      ${place}
      float sW = 1.0 / sWide[int(sL)];
      sUV *= sW; sGX *= sW; sGY *= sW;
      diffuseColor.rgb *= mix(vec3(1.0), sTex(sL, sPick.w), sPick.y);` });
}

/**
 * 模型の形に、1 = 1m の UV をつける（頂点の位置は変えない）。三角形ごとに、面の向きから貼る面を決め、
 * 板や柱は長いほうへ木目が流れるよう、いちばん長い辺の向きを縦（v）にする。瓦は、流れの向きを縦にする
 */
export function metreUV(geo, kind) {
  if (!ONOMICHI || !MODEL[kind]) return geo;
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, uv = new Float32Array(p.count * 2);
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], n = new THREE.Vector3(), e = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(p, i + k);
    n.copy(v[1]).sub(v[0]).cross(e.copy(v[2]).sub(v[0])).normalize();
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    let f;
    if (kind === 'kawara') {
      const down = ax > az, s = 1 / Math.max(0.35, Math.hypot(down ? n.x : n.z, n.y) ? Math.min(1, ay / Math.hypot(down ? n.x : n.z, n.y)) : 1);
      f = down ? (q) => [q.z, -q.x * Math.sign(n.x || 1) * s] : (q) => [q.x, -q.z * Math.sign(n.z || 1) * s];
    } else {
      f = ay > Math.max(ax, az) ? (q) => [q.x, q.z] : ax > az ? (q) => [q.z, q.y] : (q) => [q.x, q.y];
      if (kind === 'wood') {
        const [a, b, c] = v.map(f), w = Math.max(a[0], b[0], c[0]) - Math.min(a[0], b[0], c[0]), h = Math.max(a[1], b[1], c[1]) - Math.min(a[1], b[1], c[1]);
        if (w > h) { const h0 = f; f = (q) => h0(q).reverse(); }
      }
    }
    for (let k = 0; k < 3; k++) { const [a, b] = f(v[k]); uv[(i + k) * 2] = a; uv[(i + k) * 2 + 1] = b; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

// ---------- 葉・松葉・草と、水面 ----------
/** 風の時刻（town.update が進める）。草や葉が、株ごとに少しずれてゆれる */
export const wind = { value: 0 };
/** 水面の細かな波（法線）。ほかの絵では null */
export const WATER_N = PACK?.waterN ?? null;
/**
 * 葉の絵を、平均の明るさにそろえた無彩色に近い絵にする（色は、木ごとの色を掛けてつける）。
 * 'leaf'・'needle' は 512×256 で、左半分がすき間のない葉、右半分が葉の房（まわりは透明）。'tuft' は 1024×256 で、草の株の絵が2つ
 */
/** 短い芝：横に長い帯に、細い葉をまばらに。両端はだんだん低く、少なくして、地面にとけこませる */
function drawTurf(g, w, h) {
  let n = 77;
  const r = () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
  for (let i = 0; i < 330; i++) {
    const u = (r() + r()) - 1, env = Math.pow(1 - Math.abs(u), 0.4), x = w * (0.5 + u * 0.48), len = h * (0.25 + 0.7 * r() * r() + 0.1 * r()) * env, tx = x + (r() - 0.5) * 60, W0 = 6 + r() * 5;
    const l = (0.72 + 0.5 * r()) * (0.8 + 0.3 * i / 330), warm = r() < 0.35 ? 1 : 0, c = (m) => `rgb(${(96 + warm * 62) * l * m | 0},${(120 + warm * 18) * l * m | 0},${(52 + warm * 22) * l * m | 0})`;
    const gr = g.createLinearGradient(0, h, 0, h - len); gr.addColorStop(0, c(0.75)); gr.addColorStop(1, c(1.2));
    g.fillStyle = gr; g.beginPath(); g.moveTo(x - W0 / 2, h + 1); g.quadraticCurveTo(x - W0 / 2, h - len * 0.5, tx, h - len); g.quadraticCurveTo(x + W0 / 2, h - len * 0.5, x + W0 / 2, h + 1); g.fill();
  }
}
/** 草の株：根もとから扇のように広がる細い葉。まん中は高く、端は低く垂れる。kind=0 は葉だけ、1 は穂がまじる */
function drawTuft(g, x0, w, h, kind) {
  let n = 7 + kind * 31;
  const r = () => { n = (n * 16807) % 2147483647; return n / 2147483647; }, N = 150;
  g.save(); g.beginPath(); g.rect(x0, 0, w, h); g.clip(); g.lineCap = 'round';
  for (let i = 0; i < N; i++) {
    const f = i / N, u = (r() + r() + r()) / 1.5 - 1;                     // 葉のかたむき（-1〜1、まん中に多い）
    const bx = x0 + w * (0.5 + u * 0.17 + (r() - 0.5) * 0.12), len = h * (0.96 - 0.5 * u * u) * (0.42 + 0.56 * r()) * (1 - 0.18 * f);
    const tx = Math.min(x0 + w - 6, Math.max(x0 + 6, bx + u * w * (0.16 + 0.24 * r()))), ty = h - len + Math.abs(u) * h * 0.1 * r(), droop = Math.abs(u) * h * 0.08;
    const l = (0.5 + 0.6 * f) * (0.8 + 0.4 * r()), warm = r() < 0.16 ? 1 : 0, W0 = 5 + r() * 4.5;
    const gr = g.createLinearGradient(0, h, 0, ty), c = (m) => `rgb(${(84 + warm * 70) * l * m | 0},${(112 + warm * 24) * l * m | 0},${(46 + warm * 14) * l * m | 0})`;
    gr.addColorStop(0, c(0.42)); gr.addColorStop(0.4, c(0.85)); gr.addColorStop(1, c(1.3));
    g.fillStyle = gr;
    const mx = (bx + tx) / 2 - (tx - bx) * 0.22, my = (h + ty) / 2 - droop;
    g.beginPath(); g.moveTo(bx - W0 / 2, h + 2); g.quadraticCurveTo(mx - W0 / 2, my, tx, ty); g.quadraticCurveTo(mx + W0 / 2, my, bx + W0 / 2, h + 2); g.fill();
  }
  if (kind) for (let i = 0; i < 7; i++) {   // 穂
    const u = i / 3 - 1, bx = x0 + w * (0.5 + u * 0.1), tx = bx + u * w * 0.17 + (r() - 0.5) * 20, ty = h * (0.06 + 0.16 * Math.abs(u) + r() * 0.08);
    g.strokeStyle = '#a09a58'; g.lineWidth = 3.2; g.beginPath(); g.moveTo(bx, h); g.quadraticCurveTo(bx + (tx - bx) * 0.3, h * 0.5, tx, ty + 24); g.stroke();
    g.fillStyle = '#c4b676'; g.beginPath(); g.ellipse(tx + u * 2, ty + 16, 5, 17, u * 0.3, 0, 7); g.fill();
  }
  g.restore();
}
const leafMaps = new Map();
export function leafMap(kind) {
  if (leafMaps.has(kind)) return leafMaps.get(kind);
  const two = kind === 'leaf' || kind === 'needle', src = two ? PACK.cards[kind].image : null, h = two ? src.height : kind === 'turf' ? 128 : 256, w = two ? src.width : 512, W = w * 2;
  const c = document.createElement('canvas'); c.width = W; c.height = h;
  const g = c.getContext('2d');
  if (two) {
    g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip();
    g.fillStyle = kind === 'leaf' ? '#3a4a1e' : '#26361e'; g.fillRect(0, 0, w, h);
    // 小さくした葉の房を、すき間なく散らす
    for (let k = 0; k < 90; k++) { const u = (k * 0.618034) % 1, v = (k * 0.754878) % 1; g.drawImage(src, u * w * 1.2 - w * 0.4, v * h * 1.2 - h * 0.4, w * 0.6, h * 0.6); }
    g.restore();
  }
  if (two) g.drawImage(src, w, 0); else if (kind === 'turf') drawTurf(g, W, h); else for (const k of [0, 1]) drawTuft(g, k * W / 2, W / 2, h, k);
  const d = g.getImageData(0, 0, W, h).data, out = new Uint8Array(d.length), m = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { n++; for (let k = 0; k < 3; k++) m[k] += toLinear(d[i + k] / 255); }
  const lin = [0, 0, 0], enc = (v) => 255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, o = ((h - 1 - y) * W + x) * 4, a = d[i + 3];
    // 透明なところも葉の色で埋める（ふちが黒くならないように）
    for (let k = 0; k < 3; k++) lin[k] = a > 40 ? toLinear(d[i + k] / 255) * n / m[k] : 0.8;
    const av = (lin[0] + lin[1] + lin[2]) / 3;
    for (let k = 0; k < 3; k++) out[o + k] = enc(0.42 * (av + (lin[k] - av) * 0.8));
    out[o + 3] = a;
  }
  const t = new THREE.DataTexture(out, W, h, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  leafMaps.set(kind, t);
  return t;
}
/** 葉・草の材質。板の裏から見ても、表と同じ向きの光を受ける（裏だけ暗くならない）。sway はゆれの大きさ（m） */
export function leafMaterial(kind, sway, opts = {}) {
  const m = litMaterial({ ...opts, map: leafMap(kind), alphaTest: kind === 'turf' ? 0.3 : 0.42, side: THREE.DoubleSide, roughness: 0.82 });
  if (kind === 'tuft' || kind === 'turf') m.color.setRGB(0.86, 0.9, 0.5, THREE.LinearSRGBColorSpace); else m.color.multiplyScalar(1.7);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = wind;
    sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 lw = instanceMatrix[3].xyz + position * 2.0;
        float lk = ${sway.toFixed(3)} * max(0.0, position.y + ${kind === 'tuft' || kind === 'turf' ? '0.0' : '0.5'}) / max(0.2, length(instanceMatrix[0].xyz));
        transformed.x += sin(uWind * 1.3 + lw.x * 0.35 + lw.z * 0.2) * lk; transformed.z += cos(uWind * 1.7 + lw.x * 0.6 + lw.y) * lk * 0.7;
      #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')).replace('#include <lights_fragment_maps>', IBL);
  };
  m.customProgramCacheKey = () => `leaf|${kind}|${sway}`;
  return m;
}
/** 円柱や管の UV を、幹まわり・長さの m に直す（skin('bark') 用）。along: 長さが u の形（TubeGeometry） */
export function barkUV(geo, around, length, along = false) {
  if (!ONOMICHI) return geo;
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) { const u = uv.getX(i), v = uv.getY(i); if (along) uv.setXY(i, v * around, u * length); else uv.setXY(i, u * around, v * length); }
  return geo;
}

// ---------- 猫の毛並み ----------
const FUR = { layers: 10, near: 3.2 };
/**
 * 毛並み：体の形のまま、うすい層を10枚重ねて、毛先ほどまばらにする（柄と色は、もとの材質のまま）。
 * 重いので、近くの猫だけに出す（furNear）。parts = [[mesh, 毛の長さ m, 顔か], …]
 */
export function addFur(parts) {
  if (!ONOMICHI) return null;
  const mats = new Map(), shells = [], one = new THREE.Matrix4();
  for (const [mesh, size, face = false, unit = 1] of parts) {   // unit：単位球で作って縮めている部品の、1 の大きさ（m）
    const len = size / unit, key = mesh.material.uuid + len + face;
    if (!mats.has(key)) {
      const m = mesh.material.clone();
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uLen = { value: len };
        sh.vertexShader = 'uniform float uLen;\nvarying float vH;\nvarying vec3 vQ;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          vH = (float(gl_InstanceID) + 1.0) / ${FUR.layers}.0; vQ = position;
          float fLen = uLen;
          ${face === 'kitten' ? 'fLen *= smoothstep(0.0155, 0.025, length(vec3(abs(position.x) - 0.0315, position.y + 0.0035, (position.z - 0.05) * 0.4))) * (0.08 + 0.92 * smoothstep(0.02, 0.042, length(position - vec3(0.0, -0.033, 0.066))));' : face ? 'fLen *= smoothstep(0.017, 0.032, length(vec3(abs(position.x) - 0.03, position.y - 0.005, (position.z - 0.05) * 0.5))) * smoothstep(0.014, 0.03, length(position - vec3(0.0, -0.022, 0.066)));' : ''}
          transformed += normalize(normal + vec3(0.0, -0.45, -0.35) * vH) * vH * fLen;`);
        sh.fragmentShader = `varying float vH;\nvarying vec3 vQ;
          float fHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\n` + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
          if (fHash(floor(vQ * ${(620 * unit).toFixed(1)})) < vH * 0.93 + 0.04) discard;
          diffuseColor.rgb *= mix(0.82, 1.1, vH) * (0.88 + 0.24 * fHash(floor(vQ * ${(160 * unit).toFixed(1)})));`);
      };
      m.customProgramCacheKey = () => 'fur' + (face || 0) + unit + (m.map ? 'm' : '');
      mats.set(key, m);
    }
    const shell = new THREE.InstancedMesh(mesh.geometry, mats.get(key), FUR.layers);
    for (let i = 0; i < FUR.layers; i++) shell.setMatrixAt(i, one);
    shell.frustumCulled = false;
    shell.receiveShadow = mesh.receiveShadow;   // 影の受けかたは体に合わせる（違うと、毛だけ暗くなって地肌が点々と光る）
    shell.visible = false;
    shell.raycast = () => {};
    mesh.add(shell);
    shells.push(shell);
  }
  return shells;
}
const furAt = new THREE.Vector3();
/** 毛並みを出すか（カメラから近い猫だけ） */
export function furNear(shells, root, camera) {
  if (!shells) return;
  const on = root.getWorldPosition(furAt).distanceTo(camera.position) < FUR.near;
  if (shells.on !== on) { shells.on = on; for (const s of shells) s.visible = on; }
}
