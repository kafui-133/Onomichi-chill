// 「尾道さんぽの質感」で使う材質の入口。
// 旧表示（やわらかい絵・アニメの絵・元の絵）では、これまでどおりの Lambert をそのまま返す。
// 新しい質感では、空の環境マップの光も受ける Standard（粗さ・金属感のある材質）にする
import * as THREE from 'three';
import { ONOMICHI } from './look.js';
import { makeTextures } from './onomichi/tex.js';

/** new THREE.MeshLambertMaterial(opts) の代わり */
export function litMaterial(opts = {}) {
  if (!ONOMICHI) return new THREE.MeshLambertMaterial(opts);
  return new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...opts });
}

/** 部屋の中：空の光は窓からしか入らないので、環境マップの光を弱める */
export function dimEnvironment(root, k = 0.25) {
  if (!ONOMICHI) return;
  root.traverse((o) => { for (const m of [].concat(o.material || [])) if (m.isMeshStandardMaterial) m.envMapIntensity = k; });
}

// ---------- 質感（onomichi/tex.js）を、いまの色の上に重ねる ----------
/** 質感のテクスチャ。ほかの絵では作らない（読みこみも重くならない） */
const TEX = ONOMICHI ? await makeTextures(async () => {}) : null;
/** テクスチャ1枚の幅（m） */
const WIDTH = { soil: 4, forest: 60, granite: 1.8, stonewall: 2.6, pave: 1.8, asphalt: 3.4, concrete: 3, plaster: 3.2, yakisugi: 2, wood: 1.2, kawara: 1.12, tin: 1.9 };
const WARM = new THREE.Color().setRGB(1.16, 1, 0.76, THREE.LinearSRGBColorSpace);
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

// どこを基準に貼るか（形や UV は変えず、シェーダーの中で決める）
const PROJECT = {
  xz: 'sUv = sPos.xz;',                                                                       // 地面：真上から
  uv: 'sUv = uv;',                                      // 道・石垣：いまの UV にそって
  face: 'sUv = abs(sNor.y) > 0.7 ? sPos.xz : (abs(sNor.x) > abs(sNor.z) ? sPos.zy : sPos.xy);', // 建てた面：面の向きごとに
  box: `vec3 sBox = vec3(length(sMat[0].xyz), length(sMat[1].xyz), length(sMat[2].xyz)) * position;
        sUv = (abs(normal.y) > 0.5 ? sBox.xz : (abs(normal.x) > 0.5 ? sBox.zy : sBox.xy)) + fract(sMat[3].xz * 0.37) * 7.0;`,  // 並べた箱：箱の寸法で
};
/** 帯の両わきの線（道の UV の u = 0〜1 が道の幅） */
const EDGES = {
  road: `float sE = min(sLocal.x, 1.0 - sLocal.x);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.7, 0.64) * (0.75 + 0.25 * sDet), smoothstep(0.021, 0.025, sE) * smoothstep(0.045, 0.041, sE) * 0.85);
    diffuseColor.rgb *= mix(0.6, 1.0, smoothstep(0.008, 0.02, sE));`,
  kerb: `float sE = min(sLocal.x, 1.0 - sLocal.x);
    diffuseColor.rgb = mix(vec3(0.27, 0.25, 0.21) * (0.7 + 0.3 * sFar), diffuseColor.rgb, smoothstep(0.074, 0.08, sE)) * (1.0 - 0.45 * smoothstep(0.008, 0.0, abs(sE - 0.078)));`,
};

/**
 * 質感つきの材質。kind は tex.js の名前（'terrain' は、草の色のところを soil、灰色のところを asphalt の粒にする）。
 * opts はこれまでの材質の指定（ほかの絵では、これだけがそのまま使われる）。
 * o.by 貼りかた（PROJECT）、o.tile 1枚の幅（m）。by: 'uv' では、いまの UV に掛ける数 [横, 縦]、o.keep 今の絵（map）を残すか、
 * o.tone 質感そのものの色合いへ寄せる割合、o.gain 明るさ、o.bump 凹凸の強さ、o.edge 両わきの線、o.sky 空の光の強さ（屋根の下は弱める）
 */
export function surf(kind, opts = {}, o = {}) {
  if (!ONOMICHI) return litMaterial(opts);
  const terrain = kind === 'terrain', name = terrain ? 'soil' : kind, T = TEX[name];
  const { by = 'face', keep = false, tone = 0, gain = 1, bump = 1, edge = '', sky = 1 } = o;
  const m = litMaterial({ ...opts, roughness: 1, normalMap: T.normalMap, roughnessMap: T.roughnessMap });
  m.normalScale.setScalar(bump);
  m.envMapIntensity = sky;
  if (m.map && !keep) { m.color.multiply(meanColor(m.map)); m.map = null; }
  m.color.multiplyScalar(gain);
  const tile = o.tile ?? WIDTH[name], [tu, tv] = Array.isArray(tile) ? tile : [tile, tile];
  // 石畳は、日かげで空の青を受けて冷たく見えるので、砂岩ふうの暖かい色へ寄せる
  const mean = meanColor(T.map).clone();
  const hue = kind === 'pave' ? mean.clone().multiply(WARM) : mean, lum = hue.r * 0.2126 + hue.g * 0.7152 + hue.b * 0.0722;
  const uniforms = {
    uDet: { value: T.map }, uTile: { value: new THREE.Vector2(tu, tv) },
    uInv: { value: new THREE.Vector3(1 / mean.r, 1 / mean.g, 1 / mean.b) },
    uHue: { value: new THREE.Vector4(hue.r / lum, hue.g / lum, hue.b / lum, tone) },
  };
  if (terrain) { uniforms.uDet2 = { value: TEX.asphalt.map }; const a = meanColor(TEX.asphalt.map); uniforms.uInv2 = { value: new THREE.Vector3(1 / a.r, 1 / a.g, 1 / a.b) }; }
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = 'uniform vec2 uTile;\nvarying vec2 sLocal;\n' + sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      mat4 sMat = modelMatrix;
      #ifdef USE_INSTANCING
        sMat = modelMatrix * instanceMatrix;
      #endif
      vec3 sPos = (sMat * vec4(position, 1.0)).xyz, sNor = normalize(mat3(sMat) * normal);
      vec2 sUv;
      ${PROJECT[by]}
      sLocal = uv;
      vNormalMapUv = vRoughnessMapUv = sUv ${by === 'uv' ? '* uTile' : '/ uTile'};`);
    // くり返しが目立たないよう、ずっと大きく引きのばした同じ絵を、うすく重ねる
    sh.fragmentShader = `uniform sampler2D uDet;\nuniform vec3 uInv;\nuniform vec4 uHue;\nvarying vec2 sLocal;\n${terrain ? 'uniform sampler2D uDet2;\nuniform vec3 uInv2;\nfloat sGreen;\n' : ''}` + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 sDet = texture2D(uDet, vNormalMapUv).rgb * uInv, sFar = texture2D(uDet, vNormalMapUv * 0.137 + 0.31).rgb * uInv;
      ${terrain ? `sGreen = smoothstep(0.02, 0.09, (diffuseColor.g - diffuseColor.b) / max(diffuseColor.g, 0.02) - 0.12);
      sDet = mix(texture2D(uDet2, vNormalMapUv * 1.18).rgb * uInv2, sDet, sGreen); sFar = mix(vec3(1.0), sFar, sGreen);
      float sTone = uHue.w * sGreen;` : 'float sTone = uHue.w;'}
      // 色のむらは弱めて（土が紫や桃色に転ばないように）、明るさのむらは残す
      sDet = mix(vec3(dot(sDet, vec3(0.3333))), sDet, 0.45); sFar = mix(vec3(dot(sFar, vec3(0.3333))), sFar, 0.45);
      diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * uHue.rgb, sTone) * sDet * mix(vec3(1.0), sFar, 0.45);
      ${EDGES[edge] || ''}`);
    if (terrain) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * mix(0.3, 1.0, sGreen);'));
  };
  m.customProgramCacheKey = () => `surf|${by}|${edge}|${terrain ? 1 : 0}`;
  return m;
}
