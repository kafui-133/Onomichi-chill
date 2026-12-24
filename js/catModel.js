// 猫の体。子猫らしい大きな頭と丸い目、ほおとひげ袋のつながった顔、もこもこの胸、丸い手先。
// 動かし方（姿勢・視線・まばたき）は cat.js。ここでは形と模様だけを作る。形と模様の下絵は、すべての猫で使いまわす
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp } from './util.js';
import { addFur } from './lookMaterials.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const step = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = x - i, g = y - j, h = z - k;
  const u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), w = h * h * (3 - 2 * h);
  const m = (a) => lerp(lerp(hash(i, j, k + a), hash(i + 1, j, k + a), u), lerp(hash(i, j + 1, k + a), hash(i + 1, j + 1, k + a), u), v);
  return lerp(m(0), m(1), w) * 2 - 1;
}

// ---------- 毛色 ----------
// base=地、light=明るい毛先、dark=縞、white=口もと・腹・靴下（白のない猫は、少し明るい地の色）、ring=目のまわりの明るさ
// socks=[前足, 後ろ足] の白い靴下がはじまる所（0=つけね、1=先、2=なし）、tip=シッポの先と手先に白が入るか
const WHITE = [252, 243, 229], PINK = 0xe59c94, INK = 0x4a2c22;
const PAL = {
  chatora:   { base: [226, 158, 92], light: [243, 203, 152], dark: [178, 100, 44], stripe: 1, ring: 0.62, socks: [0.42, 0.75] },
  chashiro:  { base: [232, 172, 112], light: [247, 214, 168], dark: [196, 122, 64], stripe: 0.75, ring: 0.7, socks: [0.05, 0.3], wide: true },
  sabatora:  { base: [160, 158, 154], light: [204, 202, 197], dark: [58, 57, 62], stripe: 1.05, ring: 0.62, socks: [0.42, 0.75] },
  kijitora:  { base: [150, 120, 86], light: [190, 160, 122], dark: [52, 38, 27], white: [226, 204, 172], stripe: 1.1, ring: 0.6, socks: [2, 2], nose: 0xc47a68 },
  hachiware: { base: [50, 46, 45], light: [72, 66, 64], dark: [38, 34, 34], stripe: 0, ring: 0.05, socks: [0.4, 0.5], wide: true, lineOnLid: 0xb09a90 },
  mike:      { base: [250, 242, 230], light: [255, 250, 242], dark: [250, 242, 230], stripe: 0, ring: 0.5, socks: [2, 2], patch: [[226, 150, 78], [58, 50, 48]], pale: true },
  shiro:     { base: [248, 243, 235], light: [255, 252, 247], dark: [240, 232, 222], stripe: 0, ring: 0.3, socks: [2, 2], pale: true },
  kuro:      { base: [44, 40, 40], light: [68, 62, 61], dark: [34, 30, 30], white: [62, 56, 55], stripe: 0, ring: 0.25, socks: [2, 2], nose: 0x6a5450, line: 0xa08a80, lineOnLid: 0xb09a90, bean: 0x7a5c58 },
};
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rgb = (c) => new THREE.Color(`rgb(${c.map(Math.round)})`);

const cache = new Map();
/** 一度作ったものを使いまわす */
export const once = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
/** 画素ごとに色を決めて、テクスチャを作る。f(u, v, i) → [r, g, b] */
function paint(w, h, f) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d'), img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = f((x + 0.5) / w, 1 - (y + 0.5) / h, y * w + x), o = (y * w + x) * 4;
    img.data[o] = p[0]; img.data[o + 1] = p[1]; img.data[o + 2] = p[2]; img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/**
 * 毛皮の模様。下絵 f(u, v) → { L:明るさ, S:縞, E:目のまわり, W:白, W2:白の多い猫の白, P:ぶち1, Q:ぶち2, D:点 }（0〜1）は
 * 一度だけ計算して、毛色ごとに塗り分ける
 */
const CH = ['L', 'S', 'E', 'W', 'W2', 'P', 'Q', 'D'];
function pelt(name, w, h, f, coat) {
  return once(`pelt-${name}-${coat.key}`, () => {
    const m = once('mask-' + name, () => {
      const a = new Uint8Array(w * h * CH.length);
      for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = f((x + 0.5) / w, 1 - (y + 0.5) / h); for (const k of CH) a[o++] = clamp(q[k] || 0, 0, 1) * 255; }
      return a;
    });
    const W = coat.wide ? 4 : 3, S = coat.stripe / 255, E = coat.ring / 255;
    return paint(w, h, (u, v, i) => {
      const o = i * CH.length;
      let c = mix(coat.base, coat.light, m[o] / 255);
      if (S) c = mix(c, coat.dark, Math.min(1, m[o + 1] * S));
      if (coat.patch) c = mix(mix(c, coat.patch[0], m[o + 5] / 255), coat.patch[1], m[o + 6] / 255);
      c = mix(c, coat.white, m[o + 2] * E);
      c = mix(c, coat.white, m[o + W] / 255);
      return m[o + 7] ? mix(c, DOT, m[o + 7] / 255 * (coat.stripe ? 1 : 0.4)) : c;
    });
  });
}
const DOT = [150, 96, 60];

// ---------- 球面を、いくつかの楕円球をなめらかにつないだ形まで、ふくらませる ----------
export const ell = (p, c, r) => { const x = (p.x - c[0]) / r[0], y = (p.y - c[1]) / r[1], z = (p.z - c[2]) / r[2]; return (Math.hypot(x, y, z) - 1) * Math.min(r[0], r[1], r[2]); };
export const smin = (a, b, k) => { const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h); };
/** 中心 o から向き d へ、形の表面までの点 */
function surface(sdf, o, d, far) {
  let a = far;
  const p = new THREE.Vector3(), at = (t) => sdf(p.copy(d).multiplyScalar(t).add(o));
  while (a > 0 && at(a) > 0) a -= far / 90;
  let b = a + far / 90;
  for (let i = 0; i < 8; i++) { const m = (a + b) / 2; if (at(m) > 0) b = m; else a = m; }
  return d.clone().multiplyScalar(a).add(o);
}
// 顔の正面に画素を多く使う UV（u=0.5 が正面）
export const warpU = (a) => { const t = a / Math.PI; return 0.5 + 0.5 * t * (2 - Math.abs(t)); };
const unwarpU = (u) => { const s = (u - 0.5) * 2, t = 1 - Math.sqrt(1 - Math.min(1, Math.abs(s))); return Math.sign(s) * t * Math.PI; };
/** 経線 nu × 緯線 nv の球を、sdf の表面へ */
export function blob(sdf, o, far, nu, nv) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv, a = unwarpU(u), e = (v - 0.5) * Math.PI;
    const s = surface(sdf, o, V(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)), far);
    pos.push(s.x, s.y, s.z); uv.push(u, v);
    if (i < nu && j < nv) { const k = j * (nu + 1) + i, m = k + nu + 1; idx.push(k, k + 1, m, k + 1, m + 1, m); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // つなぎめ（後頭部の線と、上下の点）の法線をそろえる
  const n = g.attributes.normal;
  for (let j = 0; j <= nv; j++) {
    const p = j * (nu + 1), q = p + nu, m = V(n.getX(p) + n.getX(q), n.getY(p) + n.getY(q), n.getZ(p) + n.getZ(q)).normalize();
    n.setXYZ(p, m.x, m.y, m.z); n.setXYZ(q, m.x, m.y, m.z);
  }
  for (const [j, y] of [[0, -1], [nv, 1]]) for (let i = 0; i <= nu; i++) n.setXYZ(j * (nu + 1) + i, 0, y, 0);
  return g;
}

// 頭
const EYE = { x: 0.0315, y: -0.0035, r: 0.0178 };
function headSdf(p) {
  let d = ell(p, [0, 0.008, -0.009], [0.077, 0.064, 0.069]);
  d = smin(d, ell(p, [0, -0.014, 0.012], [0.07, 0.05, 0.052]), 0.016);
  const q = V(Math.abs(p.x), p.y, p.z);
  d = smin(d, ell(q, [0.045, -0.026, 0.006], [0.037, 0.031, 0.036]), 0.016);      // ほお
  d = smin(d, ell(q, [0, -0.012, 0.055], [0.0105, 0.015, 0.0095]), 0.012);        // 鼻すじ
  d = smin(d, ell(q, [0.0112, -0.0325, 0.0565], [0.0165, 0.0122, 0.0125]), 0.006); // ひげ袋
  d = smin(d, ell(q, [0, -0.0455, 0.049], [0.0125, 0.0085, 0.0105]), 0.007);      // あご
  return d;
}
const ORIGIN = V(0, -0.008, 0);

function headMask(u, v) {
  const a = unwarpU(u), e = (v - 0.5) * Math.PI, x = Math.sin(a) * Math.cos(e), y = Math.sin(e), z = Math.cos(a) * Math.cos(e), ax = Math.abs(x);
  const n = noise(x * 7 + 3, y * 7, z * 7) * 0.5 + noise(x * 19, y * 19 + 5, z * 19) * 0.25;
  const L = 0.32 + n * 0.35 - y * 0.3;
  const front = step(0.1, 0.45, z);
  // ひたいの「M」と、後ろへ流れるすじ
  let s = 0;
  if (y > 0.12) {
    const w = x + n * 0.02;
    for (const [px, wd] of [[0.055, 0.03], [0.2, 0.036], [0.37, 0.04], [0.57, 0.045]]) s = Math.max(s, 1 - step(wd * 0.5, wd * 1.25, Math.abs(Math.abs(w) - px * (0.72 + y * 0.5))));
    s *= step(0.2, 0.4, y + (0.3 - Math.abs(ax - 0.22)) * 0.12);
  }
  // 目じりから、ほおへの2本
  if (ax > 0.42 && z > -0.5) for (const [y0, sl] of [[0.02, 0.32], [-0.2, 0.16]]) s = Math.max(s, (1 - step(0.02, 0.06, Math.abs(y - y0 + (ax - 0.45) * sl + n * 0.03))) * step(0.44, 0.58, ax) * 0.85);
  // 後頭部
  if (z < 0.1) s = Math.max(s, (1 - step(0.25, 0.6, Math.abs(Math.sin(a * 6 + n)))) * 0.6 * step(0.1, -0.3, z));
  // 目のまわりは、明るい毛
  const ex = Math.hypot((ax - 0.44) / 0.33, (y - 0.06) / 0.33);
  const E = (1 - step(0.72, 1.12, ex + n * 0.12)) * front;
  // 口もと・ほおの下・あごは白。鼻すじへ細く上がる
  const m = Math.hypot(x / 0.56, (y + 0.42) / 0.36) + n * 0.1, bz = ax / (0.075 + step(0.5, -0.3, y) * 0.12) + step(0.02, 0.5, y) * 1.6 + n * 0.2;
  const W = Math.max((1 - step(0.82, 1.06, m)) * front, (1 - step(0.7, 1.15, bz)) * front, step(-0.52, -0.72, y + n * 0.06) * step(-0.5, 0, z));
  // 白の多い猫：眉間から「八」の字にひらく
  const W2 = Math.max(W, (1 - step(-0.035, 0.035, ax - 0.03 - Math.max(0, 0.42 - y) * 0.5 - Math.max(0, -0.05 - y) * 0.9 + n * 0.04)) * step(0.5, 0.36, y) * front);
  // 三毛のぶち：片目のまわりと耳にかけて茶、反対の耳のあたりに黒
  const P = step(-0.05, 0.05, x - 0.13 + (y - 0.1) * 0.35 + n * 0.16) * step(-0.12, 0.02, y + n * 0.12) * step(-0.75, -0.6, z), Q = step(-0.05, 0.05, -x - 0.12 + (y - 0.35) * 0.9 + n * 0.2) * step(0.1, 0.24, y + n * 0.1);
  // ひげの生えぎわの、小さな点
  let D = 0;
  for (const [dx, dy] of [[0.2, -0.36], [0.25, -0.42], [0.19, -0.44], [0.3, -0.37], [0.24, -0.31]]) D = Math.max(D, (1 - step(0.007, 0.016, Math.hypot(ax - dx, y - dy))) * 0.5 * front);
  return { L, S: clamp(s, 0, 1) * 0.66, E, W, W2, P, Q, D };
}

/** 茶トラの体の縞：t=前後、around=背から腹への角度（0=背、1=腹） */
function tabby(t, around, n, freq) {
  const spine = 1 - step(0.06, 0.15, around + n * 0.03);
  const wave = Math.sin((t + around * 0.22 + n * 0.05) * freq), side = step(0.35, 0.8, wave) * (1 - step(0.5, 0.78, around + n * 0.08));
  return clamp(Math.max(spine * 0.9, side), 0, 1);
}

// 胴（単位球。ポーズごとの大きさを掛ける）。おしりが丸く、胸はすっきり
function bodyGeometry() {
  const sdf = (p) => {
    let d = ell(p, [0, -0.02, -0.28], [0.98, 0.98, 0.72]);
    d = smin(d, ell(p, [0, 0, 0.1], [0.88, 0.9, 0.72]), 0.3);
    return smin(d, ell(p, [0, 0.06, 0.52], [0.8, 0.86, 0.5]), 0.3);
  };
  return blob(sdf, V(0, 0, 0), 1.7, 26, 18);
}
function bodyMask(u, v) {
  const a = unwarpU(u), e = (v - 0.5) * Math.PI, x = Math.sin(a) * Math.cos(e), y = Math.sin(e), z = Math.cos(a) * Math.cos(e);
  const n = noise(x * 5, y * 5 + 9, z * 5) * 0.6 + noise(x * 15, y * 15, z * 15) * 0.25;
  const around = Math.acos(clamp(y / (Math.hypot(x, y) || 1), -1, 1)) / Math.PI;
  // 腹と、胸の前は白。白の多い猫は、わき腹まで
  const W = Math.max(step(0.66, 0.8, around + n * 0.05), step(0.7, 0.9, z - y * 0.35 + n * 0.06)), W2 = Math.max(step(0.52, 0.62, around + n * 0.08), step(0.5, 0.66, z - y * 0.35 + n * 0.08));
  const b = noise(x * 1.9 + 4.3, y * 1.9 + 1.7, z * 2.3 + 8.1) + n * 0.16, d = noise(x * 2 + 11.2, y * 2 + 6.4, z * 2.4 + 2.9) + n * 0.16;
  return { L: 0.25 + n * 0.3 + around * 0.45, S: tabby(z, around, n, 17) * 0.72 * step(0, 0.35, Math.hypot(x, y)), W, W2, P: step(0.1, 0.17, b), Q: step(0.2, 0.27, d) };
}

// 足と首：回転体。v=0 が下
function limbGeometry(len, rad, seg = 11, rows = 6) {
  const pts = [V(1e-4, -len - rad(1) * 0.9, 0)];
  for (let i = 1; i <= 4; i++) { const a = (i / 4) * Math.PI / 2; pts.push(V(rad(1) * Math.sin(a), -len - rad(1) * 0.9 * Math.cos(a), 0)); }
  for (let i = 1; i < rows; i++) { const t = 1 - i / rows; pts.push(V(rad(t), -len * t, 0)); }
  for (let i = 0; i <= 4; i++) { const a = (i / 4) * Math.PI / 2; pts.push(V(Math.max(1e-4, rad(0) * Math.cos(a)), rad(0) * 0.85 * Math.sin(a), 0)); }
  return new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p.x, p.y)), seg);
}
/** 足の色：whiteFrom より先（0=つけね、1=先）は白い靴下。ほかは輪の縞 */
const limbMask = (whiteFrom, rings, faint = 0.55) => (u, v) => {
  const a = u * Math.PI * 2, t = 1 - v, n = noise(Math.cos(a) * 2, t * 6, Math.sin(a) * 2);
  const W = step(whiteFrom - 0.05, whiteFrom + 0.05, t + n * 0.05);
  return { L: 0.35 + n * 0.3, S: step(0.35, 0.8, Math.sin(t * rings * Math.PI * 2 + n * 0.7)) * faint, W, W2: W, P: step(0.55, 0.4, t + n * 0.16) };
};
const limbPelt = (coat, w, whiteFrom, rings, faint) => pelt(`limb${w}-${whiteFrom}-${rings}-${faint}`, w, w, limbMask(whiteFrom, rings, faint), coat);

/** 手先：丸いクリームパンの形に、指のくぼみ。原点は手首の下、+Z が前 */
function pawGeometry() {
  const sdf = (p) => {
    let d = ell(p, [0, 0.001, -0.002], [0.025, 0.019, 0.027]);
    for (const [x, z] of [[-0.0165, 0.016], [-0.0058, 0.0225], [0.0058, 0.0225], [0.0165, 0.016]]) d = smin(d, ell(p, [x, -0.004, z], [0.0082, 0.0118, 0.0125]), 0.0035);
    return d;
  };
  const g = blob(sdf, V(0, 0, 0.003), 0.055, 18, 10), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < -0.0135) p.setY(i, -0.0135 + (p.getY(i) + 0.0135) * 0.3);   // 裏は平ら
  g.computeVertexNormals();
  return g;
}
/** 肉球 */
function beansGeometry() {
  const part = (x, z, sx, sz) => new THREE.SphereGeometry(1, 10, 8).scale(sx, 0.0035, sz).translate(x, -0.0148, z);
  return mergeGeometries([part(0, 0, 0.0115, 0.0092), ...[[-0.0155, 0.0165], [-0.0056, 0.023], [0.0056, 0.023], [0.0155, 0.0165]].map(([x, z]) => part(x, z, 0.0042, 0.0055))]);
}

/** 耳：前がくぼんだ、丸みのある三角。inner=内側の桃色の面だけ */
function earGeometry(inner) {
  const W = inner ? 0.0215 : 0.029, H = inner ? 0.043 : 0.054, D = 0.017, NU = 6, NT = 7, pos = [], idx = [];
  const w = (t) => W * Math.sqrt(1 - t) * (1.06 - 0.3 * t) * (1 - 0.12 * t);
  const sheet = (off, flip) => {
    const b = pos.length / 3;
    for (let j = 0; j <= NT; j++) for (let i = 0; i <= NU; i++) {
      const t = j / NT, s = (i / NU) * 2 - 1, k = 1 - s * s;
      pos.push(s * w(t), t * H + (inner ? 0.003 : 0), -D * k * Math.pow(1 - t, 0.7) - off * k * (0.35 + 0.65 * (1 - t)) + (inner ? 0.0022 : 0));
      if (i < NU && j < NT) { const q = b + j * (NU + 1) + i, m = q + NU + 1; if (flip) idx.push(q, m, q + 1, q + 1, m, m + 1); else idx.push(q, q + 1, m, q + 1, m + 1, m); }
    }
  };
  sheet(0, false);
  if (!inner) sheet(0.011, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const uv = [];
  for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] / W * 0.5 + 0.5, pos[i + 1] / H);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 目：ふちの濃い、うるんだ虹彩と大きな瞳 */
function eyeTexture(color) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d'), k = new THREE.Color(color), css = (m, a = 1) => { const q = k.clone().multiplyScalar(m); return `rgba(${Math.min(255, q.r * 255) | 0},${Math.min(255, q.g * 255) | 0},${Math.min(255, q.b * 255) | 0},${a})`; };
  k.convertLinearToSRGB();
  const bg = g.createRadialGradient(128, 150, 20, 128, 128, 128);
  bg.addColorStop(0, css(1.35)); bg.addColorStop(0.55, css(1.05)); bg.addColorStop(0.82, css(0.62)); bg.addColorStop(0.95, css(0.2)); bg.addColorStop(1, '#140c08');
  g.fillStyle = bg; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) { const a = i / 90 * Math.PI * 2; g.strokeStyle = i % 2 ? 'rgba(255,240,170,0.16)' : 'rgba(60,40,10,0.14)'; g.lineWidth = 2; g.beginPath(); g.moveTo(128 + Math.cos(a) * 50, 128 + Math.sin(a) * 50); g.lineTo(128 + Math.cos(a) * 104, 128 + Math.sin(a) * 104); g.stroke(); }
  // 上まぶたの影（目に深さが出る）
  const sh = g.createLinearGradient(0, 0, 0, 120); sh.addColorStop(0, 'rgba(20,8,0,0.75)'); sh.addColorStop(1, 'rgba(20,8,0,0)');
  g.fillStyle = sh; g.fillRect(0, 0, 256, 256);
  const pu = g.createRadialGradient(128, 128, 60, 128, 128, 80); pu.addColorStop(0, '#0c0706'); pu.addColorStop(0.72, '#0c0706'); pu.addColorStop(1, 'rgba(12,7,6,0)');
  g.save(); g.translate(128, 128); g.scale(0.9, 1.06); g.translate(-128, -128); g.fillStyle = pu; g.beginPath(); g.arc(128, 128, 80, 0, Math.PI * 2); g.fill(); g.restore();
  // 下のほうの、やわらかい照り返し
  const lo = g.createRadialGradient(128, 196, 4, 128, 190, 62); lo.addColorStop(0, 'rgba(255,236,170,0.5)'); lo.addColorStop(1, 'rgba(255,236,170,0)');
  g.fillStyle = lo; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const tube = (pts, r0, r1, n = 10) => {
  const curve = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeGeometry(curve, n, 1, 5), p = g.attributes.position, c = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) { const t = Math.floor(i / 6) / n, r = lerp(r0, r1, t); curve.getPointAt(t, c); p.setXYZ(i, c.x + (p.getX(i) - c.x) * r, c.y + (p.getY(i) - c.y) * r, c.z + (p.getZ(i) - c.z) * r); }
  return g;
};

/** cat の部品（body, head, legs, tail…）を作る。traits=目の色・大きさ・頭の大きさ・シッポの先（cat.js の catTraits） */
export function buildCat(cat, { FRONT, HIND, traits, coat: coatKey }) {
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.95, ...o });
  const mesh = (geo, mat, parent, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; m.receiveShadow = true; parent.add(m); return m; };
  const T = cat.eyeTraits = traits, coat = { white: WHITE, ...(PAL[coatKey] || PAL.chatora), key: coatKey };
  const plain = (c) => std({ map: once('plain-' + c, () => paint(4, 4, () => c)) });
  const footC = coat.socks[1] <= 1 ? coat.white : mix(coat.base, coat.light, 0.35);
  const bodyMat = std({ map: pelt('body', 320, 208, bodyMask, coat) }), headMat = std({ map: pelt('head', 640, 320, headMask, coat) });
  const sock = plain(footC), tuftMat = plain(mix(coat.white, coat.light, 0.2)), furry = [];
  const pink = std({ color: coat.nose || PINK, roughness: 0.55 }), beanMat = std({ color: coat.bean || PINK, roughness: 0.55 });
  const ink = std({ color: INK, roughness: 0.8 }), lineMat = coat.line ? std({ color: coat.line, roughness: 0.8 }) : ink, lidLine = coat.lineOnLid ? std({ color: coat.lineOnLid, roughness: 0.8 }) : ink;
  cat.fine = [];   // 近くでだけ見えるもの（ひげ・肉球など）
  const fine = (m) => { cat.fine.push(m); return m; };

  // 胴と、首から胸のもこもこ（頭と胴のあいだを、いつもつなぐ）
  cat.body = mesh(once('body', bodyGeometry), bodyMat, cat.root);
  furry.push([cat.body, 0.013, false, 0.11]);
  const neckSdf = (p) => smin(ell(p, [0, -0.35, 0.05], [1, 0.75, 0.95]), ell(p, [0, 0.35, -0.05], [0.8, 0.7, 0.78]), 0.4);
  cat.neck = mesh(once('neck', () => blob(neckSdf, V(0, 0, 0), 1.8, 20, 12)), std({ map: pelt('neck', 192, 128, (u, v) => {
    const a = unwarpU(u), n = noise(Math.sin(a) * 4, v * 7, Math.cos(a) * 4), t = Math.abs(a) / Math.PI, W = 1 - step(0.36, 0.48, t + n * 0.05);
    return { L: 0.35 + n * 0.3, S: step(0.4, 0.85, Math.sin(v * 26 + n)) * 0.55 * step(0.4, 0.6, t), W, W2: 1 - step(0.55, 0.67, t + n * 0.05), P: step(0.45, 0.55, a / Math.PI + n * 0.1), Q: step(0.5, 0.6, -a / Math.PI + n * 0.1) };
  }, coat) }), cat.root);
  furry.push([cat.neck, 0.018, false, 0.07]);

  // 頭
  cat.head = new THREE.Group();
  const skull = mesh(once('skull', () => blob(headSdf, ORIGIN, 0.13, 40, 30)), headMat, cat.head);
  furry.push([skull, 0.0075, 'kitten']);
  const on = (x, y, lift = 0) => { let z = 0.1; while (z > 0 && headSdf(V(x, y, z)) > 0) z -= 0.0004; return V(x, y, z + lift); };
  // 鼻：丸みのある逆三角
  const nose = mesh(once('nose', () => {
    const g = new THREE.SphereGeometry(1, 16, 12), np = g.attributes.position;
    for (let i = 0; i < np.count; i++) np.setX(i, np.getX(i) * (0.62 + 0.42 * step(-0.9, 0.5, np.getY(i))));
    g.computeVertexNormals();
    return g;
  }), pink, cat.head, false);
  nose.scale.set(0.0068, 0.0046, 0.0042);
  nose.position.copy(on(0, -0.0205, -0.0008));
  nose.rotation.x = -0.25;
  // 口：鼻の下のみぞから、左右へ「ω」
  const lift = 0.0004;
  mesh(once('mouth', () => {
    const mouth = [tube([on(0, -0.0245, lift), on(0, -0.0285, lift), on(0, -0.032, lift)], 0.0006, 0.0007, 6)];
    for (const s of [-1, 1]) mouth.push(tube([[0, -0.032], [0.0035, -0.0368], [0.0088, -0.0385], [0.0142, -0.0362], [0.0172, -0.0322]].map(([x, y]) => on(s * x, y, lift)), 0.00075, 0.0004, 12));
    return mergeGeometries(mouth);
  }), lineMat, cat.head, false);
  // ひげ
  fine(mesh(once('whisker', () => {
    const wh = [];
    for (const s of [-1, 1]) {
      for (const [x, y, dy, L] of [[0.0185, -0.027, 0.013, 0.062], [0.0205, -0.0305, 0.001, 0.068], [0.0185, -0.0345, -0.012, 0.06]]) {
        const o = on(s * x, y, -0.001);
        wh.push(tube([o, V(o.x + s * L * 0.45, o.y + dy * 0.55 + 0.003, o.z - 0.004), V(o.x + s * L, o.y + dy - 0.006, o.z - 0.022)], 0.00042, 0.00012, 10));
      }
      for (const [x, dx] of [[0.026, 0.008], [0.031, 0.016]]) { const o = on(s * x, 0.022, -0.001); wh.push(tube([o, V(o.x + s * dx * 0.4, o.y + 0.014, o.z + 0.008), V(o.x + s * dx, o.y + 0.028, o.z + 0.006)], 0.0003, 0.0001, 8)); }
    }
    return mergeGeometries(wh);
  }), std({ color: 0xfffaf0, roughness: 0.5, emissive: 0x3a3630 }), cat.head, false));

  // 目
  cat.eyes = []; cat.lids = []; cat.ears = []; cat.open = []; cat.closed = [];   // open：目をあけているときだけ見えるもの（ふちと光）、closed：閉じているときだけの線
  const dome = once('dome', () => {
    const g = new THREE.SphereGeometry(1, 22, 14), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * 0.5 + 0.5, p.getY(i) * 0.5 + 0.5);
    return g;
  });
  const lidGeo = once('lid', () => new THREE.SphereGeometry(1.05, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2)), lash = once('lash', () => new THREE.TorusGeometry(1.06, 0.075, 6, 28, Math.PI).rotateX(Math.PI / 2));
  // まぶたは、まわりの毛になじむ色（三毛は、片目のまわりが茶）
  const lidC = (s) => mix(coat.patch && s > 0 ? coat.patch[0] : mix(coat.base, coat.light, 0.4), coat.white, coat.ring * 0.8), glint = once('glint', () => new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const eyeMat = (c) => { const t = once('eye-' + c, () => eyeTexture(c)); return std({ map: t, roughness: 0.12, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.12 }); };
  for (const s of [-1, 1]) {
    const eye = new THREE.Group(), R = EYE.r * T.size, q = on(s * EYE.x, EYE.y);
    eye.position.set(q.x, q.y, q.z - 0.0052);
    eye.rotation.set(0.04, s * 0.36, s * 0.03);
    eye.scale.set(R * 1.03, R, R * 0.56);
    const rim = mesh(dome, ink, eye, false);
    rim.scale.set(1.08, 1.05, 0.72); rim.position.set(s * 0.015, 0.02, -0.02);
    cat.open.push(rim);
    mesh(dome, eyeMat(s < 0 ? T.irisL : T.irisR), eye, false);
    for (const [x, y, r] of [[-0.3, 0.36, 0.2], [0.3, -0.34, 0.09]]) { const m = mesh(dome, glint, eye, false); m.position.set(x, y, Math.sqrt(1 - x * x - y * y) + 0.005); m.scale.set(r, r * 1.05, 0.05); cat.open.push(m); }
    const lid = new THREE.Group(), lidMat = std({ color: rgb(lidC(s)) });
    furry.push([mesh(lidGeo, lidMat, lid, false), 0.0042, false, R]); cat.open.push(mesh(lash, lidLine, lid, false));
    eye.add(lid);
    // 閉じた目の、にっこりした線（毛の上に出す）
    const line = mesh(once('smile', () => {
      const smile = [];
      for (let k = 0; k <= 8; k++) { const a = (k / 8 - 0.5) * 2, x = a * 0.98, y = -0.62 + 0.52 * a * a; smile.push(V(x, y, Math.sqrt(1.36 * 1.36 - x * x - y * y))); }
      return tube(smile, 0.085, 0.085, 16);
    }), lidLine, eye, false);
    line.visible = false;
    cat.closed.push(line);
    cat.lids.push(lid);
    cat.eyes.push(eye);
    cat.head.add(eye);
    // 耳
    const ear = new THREE.Group();
    ear.position.set(s * 0.0425, 0.045, -0.006);
    ear.rotation.set(-0.15, s * 0.42, s * -0.3);
    ear.userData.side = s;
    const earC = coat.patch ? coat.patch[s > 0 ? 0 : 1] : mix(coat.base, coat.light, 0.2), tipC = coat.patch ? earC : coat.dark, inC = [232, 160, 150];
    const outer = mesh(once('ear', () => earGeometry(false)), std({ map: once(`ear-${coat.key}-${s}`, () => paint(48, 64, (u, v) => mix(earC, tipC, step(0.6, 1, v) * 0.45))), side: THREE.DoubleSide }), ear);
    furry.push([outer, 0.004]);
    mesh(once('earIn', () => earGeometry(true)), std({ map: once('earIn-' + coat.key, () => paint(48, 64, (u, v) => mix(mix(inC, coat.white, 0.25), coat.white, clamp(step(0.72, 1, Math.abs(u - 0.5) * 2) * 0.7 + step(0.35, 0, v) * 0.8, 0, 1)))), side: THREE.DoubleSide }), ear, false);
    // 耳の中の、ふわふわの毛
    fine(mesh(once('tuft' + s, () => {
      const tuft = [];
      for (let k = 0; k < 7; k++) { const x = -s * (0.004 + k * 0.0022), b = V(x, 0.004 + k * 0.001, -0.004); tuft.push(tube([b, V(x + s * 0.004, 0.014 + k * 0.0012, 0.001), V(x + s * (0.009 + k * 0.0008), 0.024 + (k % 3) * 0.003, 0.0005)], 0.0011, 0.0001, 6)); }
      return mergeGeometries(tuft);
    }), tuftMat, ear, false));
    cat.ears.push(ear);
    cat.head.add(ear);
  }
  cat.head.scale.setScalar(1.27 * T.head);
  cat.root.add(cat.head);

  // 足
  cat.legs = {}; cat.hind = {}; cat.fore = {};
  const paw = once('paw', pawGeometry), beans = once('beans', beansGeometry), limb = (name, ...a) => once(name, () => limbGeometry(...a));
  const armG = limb('arm', FRONT.arm, (t) => lerp(0.038, 0.027, Math.sqrt(t))), foreG = limb('fore', FRONT.fore, (t) => lerp(0.027, 0.0225, t));
  const thighG = once('thigh', () => limbGeometry(HIND.thigh, (t) => lerp(0.056, 0.03, t) * (1 + 0.16 * Math.sin(t * Math.PI))).scale(0.74, 1, 1)), shinG = limb('shin', HIND.shin, (t) => lerp(0.034, 0.021, t)), metaG = limb('meta', HIND.meta, () => 0.0195);
  const [sf, sh] = coat.socks, armM = std({ map: limbPelt(coat, 96, 2, 2.2, 0.55) }), foreM = std({ map: limbPelt({ ...coat, patch: null }, 96, sf, 1.6, 0.55) }), thighM = std({ map: limbPelt(coat, 128, 2, 2.6, 0.6) }), shinM = std({ map: limbPelt({ ...coat, patch: null }, 96, sh, 1.5, 0.55) });
  const foot = (parent) => { const g = new THREE.Group(), m = mesh(paw, sock, g); fine(mesh(beans, beanMat, g, false)); furry.push([m, 0.004]); parent.add(g); return g; };
  for (const k of ['fl', 'fr', 'bl', 'br']) {
    const g = new THREE.Group();
    if (k[0] === 'f') {
      const elb = new THREE.Group(), wrist = new THREE.Group();
      elb.position.y = -FRONT.arm; wrist.position.y = -FRONT.fore;
      furry.push([mesh(armG, armM, g), 0.009], [mesh(foreG, foreM, elb), 0.007]);
      elb.add(wrist); g.add(elb);
      foot(wrist).position.set(0, -0.001, 0.004);
      cat.fore[k] = { elb, wrist };
    } else {
      const thigh = new THREE.Group(), knee = new THREE.Group(), hock = new THREE.Group();
      furry.push([mesh(thighG, thighM, thigh), 0.009], [mesh(shinG, shinM, knee), 0.006], [mesh(metaG, sock, hock), 0.005]);
      knee.position.y = -HIND.thigh; hock.position.y = -HIND.shin;
      thigh.add(knee); knee.add(hock); g.add(thigh);
      const p = foot(hock);
      p.position.set(0, -HIND.meta - 0.002, 0.012);
      cat.hind[k] = { thigh, knee, hock, paw: p };
    }
    cat.root.add(g);
    cat.legs[k] = g;
  }

  // シッポ：先まで太く、丸い。輪の縞と、白い先っぽ
  cat.tail = new THREE.Group();
  cat.tailSegs = [];
  let parent = cat.tail;
  // 三毛のシッポは茶で先が黒、縞の猫は輪の縞、白い靴下の猫は先も白
  const tailCoat = coat.patch ? { ...coat, key: 'mike-tail', base: coat.patch[0], light: coat.light, patch: null } : coat;
  const tailM = std({ map: limbPelt(tailCoat, 64, 2, 1, 0.75) }), tipM = plain(coat.patch ? coat.patch[1] : T.whiteTip && coat.socks[1] <= 1 ? coat.white : coat.stripe ? mix(coat.base, coat.dark, 0.75) : coat.base);
  const L = 0.045, rad = (t) => 0.0225 + 0.003 * Math.sin(t * Math.PI) - 0.002 * t;
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Group(), r0 = rad(i / 6), r1 = rad((i + 1) / 6);
    const geo = once('tail' + i, () => limbGeometry(i === 5 ? L * 0.95 : L, (t) => lerp(r0, r1, t) * (i === 5 ? 1 - 0.25 * t * t : 1), 10, 3).rotateX(Math.PI / 2));
    const m = mesh(geo, i === 5 ? tipM : tailM, seg);
    furry.push([m, 0.012]);
    if (i > 0) seg.position.z = -L;
    parent.add(seg);
    cat.tailSegs.push(seg);
    parent = seg;
  }
  cat.root.add(cat.tail);

  cat.fur = addFur(furry);
  cat.hitbox = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
  cat.hitbox.position.y = 0.18;
  cat.root.add(cat.hitbox);
}

const A = new THREE.Vector3(), B = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4();
/** 首から胸のもこもこを、胴の肩と頭のあいだに置く（毎フレーム） */
export function placeNeck(cat, camera) {
  const b = cat.body, h = cat.head, open = cat.lidClose < 0.72;
  for (const o of cat.open) o.visible = open;
  for (const o of cat.closed) o.visible = !open;
  for (const l of cat.lids) l.visible = cat.lidClose > 0.2;   // ぱっちり開いているときは、まぶたをしまう
  const near = cat.root.position.distanceTo(camera.position) < 7;
  for (const m of cat.fine) m.visible = near;
  // 閉じた目は、ひらたく
  for (const e of cat.eyes) e.scale.z = e.scale.y * lerp(0.56, 0.4, step(0.6, 0.95, cat.lidClose));
  A.set(0, 0.12, 0.6).multiply(b.scale).applyQuaternion(b.quaternion).add(b.position);
  B.set(0, -0.022, -0.02).applyQuaternion(h.quaternion).add(h.position);
  Y.subVectors(B, A);
  const d = Y.length() || 1e-3;
  Y.multiplyScalar(1 / d);
  // 前（白い胸の側）：頭の向きに近い、Y に直角な向き
  Z.set(0, 0, 1).applyQuaternion(b.quaternion).lerp(X.set(0, 0, 1), 0.5);
  if (Math.abs(b.rotation.z) > 0.8) Z.set(0, -1, 0).applyQuaternion(b.quaternion);   // 寝転んでいるときは、腹の側
  Z.addScaledVector(Y, -Z.dot(Y));
  if (Z.lengthSq() < 1e-4) Z.set(0, -1, 0).addScaledVector(Y, Y.y);
  Z.normalize();
  X.crossVectors(Y, Z);
  cat.neck.quaternion.setFromRotationMatrix(M.makeBasis(X, Y, Z));
  cat.neck.position.lerpVectors(A, B, 0.45);
  cat.neck.scale.set(0.071, clamp(d * 0.62, 0.05, 0.1), 0.068);
}
