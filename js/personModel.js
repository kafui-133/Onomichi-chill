// 町の人の体の形と、顔・服の絵。まるみのある頭に髪のふくらみ、肩のある胴、ひざの曲がる脚、ミトンのような手。
// 形はみんなで使いまわし、顔（肌・髪・目）と服の柄だけを、人ごとに塗り分ける。組み立てと動きは people.js
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp } from './util.js';
import { lam } from './townKit.js';
import { blob, ell, once, smin, step, warpU } from './catModel.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lathe = (pts, seg = 14) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y)), seg);
const curve = (stops, x) => { let i = 1; while (i < stops.length - 1 && x > stops[i][0]) i++; const [a, b] = [stops[i - 1], stops[i]]; return lerp(a[1], b[1], step(a[0], b[0], x)); };
const merge = (list) => mergeGeometries(list.map((g) => { const n = g.index ? g.toNonIndexed() : g; return n; }));

// ---------- 髪型：生えぎわの高さ（仰角）を、正面からの角度ごとに決める ----------
// 目は仰角 0 のあたり、まゆが 0.2。man=短い髪、part=横分け、bob=おかっぱ、long=長い髪、tail=うしろで結ぶ、thin=年配の薄い髪
const LINES = {
  man: [[0, 0.6], [0.75, 0.56], [1.12, -0.02], [1.32, 0.1], [1.75, 0.14], [2.05, -0.5], [3.2, -0.6]],
  thin: [[0, 0.86], [0.7, 0.74], [1.15, 0.1], [1.35, 0.12], [1.75, 0.14], [2.05, -0.42], [3.2, -0.5]],
  bob: [[0, 0.36], [0.62, 0.32], [0.95, -0.78], [3.2, -0.95]],
  tail: [[0, 0.5], [0.6, 0.4], [1.05, 0.02], [1.35, 0.06], [1.8, 0.05], [2.1, -0.45], [3.2, -0.55]],
};
LINES.part = LINES.man; LINES.long = LINES.bob; LINES.bun = LINES.tail;
const COVER = new Set(['bob', 'long']);
export function hairline(style, a) {
  const skew = style === 'part' || style === 'tail' ? 0.16 * Math.sin(clamp(a + 0.35, -1, 1) * 1.57) * step(1.1, 0.7, Math.abs(a)) : 0;
  return curve(LINES[style], Math.abs(a)) + skew + (0.05 * Math.sin(a * 15 + 1) + 0.03 * Math.sin(a * 29)) * (style === 'thin' ? 0.5 : 1);
}
function faceSdf(p) {
  let d = ell(p, [0, 0.014, -0.008], [0.105, 0.108, 0.108]);
  const q = V(Math.abs(p.x), p.y, p.z);
  d = smin(d, ell(p, [0, -0.044, 0.022], [0.074, 0.068, 0.076]), 0.035);          // あごまわり
  d = smin(d, ell(q, [0.046, -0.044, 0.05], [0.036, 0.034, 0.038]), 0.03);        // ほお
  return smin(d, ell(p, [0, -0.026, 0.107], [0.0105, 0.0115, 0.0135]), 0.012);     // 鼻
}
const headGeo = (style) => once('p-head-' + style, () => {
  const sdf = (p) => {
    const a = Math.atan2(p.x, p.z), e = Math.atan2(p.y, Math.hypot(p.x, p.z)), k = e - hairline(style, a);
    if (k < -0.06) return faceSdf(p);
    const side = COVER.has(style) ? 0.012 * step(0.35, -0.2, e) * step(0.7, 1.1, Math.abs(a)) : 0;
    return faceSdf(p) - (style === 'thin' ? 0.5 : 1) * (0.007 * step(-0.06, 0.03, k) + 0.009 * step(0, 0.4, k) + 0.007 * step(0.5, 1.2, e) * (1 + 0.5 * Math.sin(a * 5)) + side);
  };
  const g = blob(sdf, V(0, 0, 0), 0.2, 44, 30), list = [g];
  if (!COVER.has(style)) for (const s of [-1, 1]) {
    const ear = new THREE.SphereGeometry(1, 8, 6).scale(0.014, 0.027, 0.02).rotateY(s * -0.35).translate(s * 0.106, -0.012, -0.004), uv = ear.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.42);   // 肌の色のところ
    list.push(ear);
  }
  return mergeGeometries(list);
});

// ---------- 顔の絵 ----------
const css = (c, m = 1) => { const k = parseInt(c.slice(1), 16); return `rgb(${[k >> 16, (k >> 8) & 255, k & 255].map((v) => Math.min(255, v * m) | 0)})`; };
function canvasMat(key, w, h, draw) {
  return once(key, () => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return lam(0xffffff, { map: t, plain: true });
  });
}
/** eyes: 'round' | 'smile'（細めた目） */
export function faceMat(skin, hair, style, eyes, woman) {
  return canvasMat(['p-face', skin, hair, style, eyes, woman].join('|'), 512, 384, (g, w, h) => {
    const X = (a) => warpU(a) * w, Y = (e) => (0.5 - e / Math.PI) * h, rx = 0.318 * w, ry = h / Math.PI;
    g.fillStyle = skin; g.fillRect(0, 0, w, h);
    const glow = (a, e, r, color) => { const gr = g.createRadialGradient(X(a), Y(e), 0, X(a), Y(e), r * rx); gr.addColorStop(0, color); gr.addColorStop(1, color.replace(/[\d.]+\)$/, '0)')); g.fillStyle = gr; g.fillRect(X(a) - r * rx, Y(e) - r * rx, r * rx * 2, r * rx * 2); };
    // あごの下の陰、ほおの赤み、鼻先
    const under = g.createLinearGradient(0, Y(-0.75), 0, Y(-1.2)); under.addColorStop(0, 'rgba(120,60,40,0)'); under.addColorStop(1, 'rgba(120,60,40,0.35)');
    g.fillStyle = under; g.fillRect(0, Y(-0.75), w, h);
    for (const s of [-1, 1]) glow(s * 0.56, -0.3, 0.24, 'rgba(232,112,92,0.38)');
    glow(0, -0.24, 0.1, 'rgba(225,110,90,0.3)');
    g.lineCap = 'round';
    for (const s of [-1, 1]) {
      const x = X(s * 0.37), y = Y(-0.03);
      if (eyes === 'smile') {
        g.strokeStyle = '#3a2822'; g.lineWidth = 0.028 * rx;
        g.beginPath(); g.moveTo(x - 0.095 * rx, y + 0.035 * ry); g.quadraticCurveTo(x, y - 0.1 * ry, x + 0.095 * rx, y + 0.035 * ry); g.stroke();
      } else {
        g.fillStyle = '#fffaf4'; g.beginPath(); g.ellipse(x, y, 0.094 * rx, 0.128 * ry, 0, 0, 7); g.fill();
        const ir = g.createLinearGradient(0, y - 0.11 * ry, 0, y + 0.12 * ry); ir.addColorStop(0, '#1c1210'); ir.addColorStop(0.55, '#2c1c16'); ir.addColorStop(1, '#5e3822');
        g.fillStyle = ir; g.beginPath(); g.ellipse(x, y + 0.004 * ry, 0.078 * rx, 0.122 * ry, 0, 0, 7); g.fill();
        g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(x - 0.02 * rx, y - 0.045 * ry, 0.02 * rx, 0.028 * ry, 0, 0, 7); g.fill();
        g.beginPath(); g.ellipse(x + 0.024 * rx, y + 0.05 * ry, 0.009 * rx, 0.012 * ry, 0, 0, 7); g.fill();
        // 上まぶたの線
        g.strokeStyle = '#2a1a16'; g.lineWidth = (woman ? 0.027 : 0.02) * rx;
        g.beginPath(); g.moveTo(x - 0.1 * rx, y - 0.055 * ry); g.quadraticCurveTo(x, y - 0.19 * ry, x + 0.1 * rx, y - 0.055 * ry); g.stroke();
        if (woman) { g.lineWidth = 0.016 * rx; g.beginPath(); g.moveTo(x + s * 0.095 * rx, y - 0.06 * ry); g.lineTo(x + s * 0.128 * rx, y - 0.092 * ry); g.stroke(); }
      }
      // まゆ
      g.strokeStyle = css(hair, 0.85); g.globalAlpha = 0.85; g.lineWidth = (woman ? 0.018 : 0.03) * rx;
      g.beginPath(); g.moveTo(X(s * 0.27), Y(0.2)); g.quadraticCurveTo(X(s * 0.38), Y(0.26), X(s * 0.5), Y(0.19)); g.stroke(); g.globalAlpha = 1;
    }
    // 口：やさしく上がった口角
    g.strokeStyle = woman ? '#b8504a' : '#9a5444'; g.lineWidth = 0.022 * rx;
    g.beginPath(); g.moveTo(X(-0.15), Y(-0.5)); g.quadraticCurveTo(X(0), Y(-0.63), X(0.15), Y(-0.5)); g.stroke();
    // 髪：生えぎわから上。毛の流れと、つや
    const path = () => { g.beginPath(); g.moveTo(0, 0); for (let i = 0; i <= 160; i++) { const a = (i / 160 - 0.5) * Math.PI * 2; g.lineTo(X(a), Y(hairline(style, a))); } g.lineTo(w, 0); g.closePath(); };
    g.save(); g.shadowColor = 'rgba(70,35,20,0.5)'; g.shadowBlur = 7; g.shadowOffsetY = 3; g.fillStyle = hair; path(); g.fill(); g.restore();
    g.save(); path(); g.clip();
    for (let i = 0; i < 150; i++) {
      const a = (i / 150 - 0.5) * Math.PI * 2, k = Math.sin(i * 12.9898) * 43758.5453, q = k - Math.floor(k);
      g.strokeStyle = css(hair, q < 0.5 ? 0.6 : 1.45); g.globalAlpha = 0.4; g.lineWidth = 1 + q * 2.4;
      g.beginPath(); g.moveTo(X(a * 0.96), 0); g.lineTo(X(a), Y(hairline(style, a) - 0.05)); g.stroke();
    }
    g.globalAlpha = 0.16; g.fillStyle = '#ffffff'; g.fillRect(0, Y(0.98), w, 0.14 * ry);
    g.restore();
  });
}

// ---------- 服の絵（胴の、正面からの角度 × 仰角） ----------
export function clothMat(kind, color, inner = '#f2f0ea') {
  return canvasMat(['p-cloth', kind, color, inner].join('|'), 256, 256, (g, w, h) => {
    const X = (a) => warpU(a) * w, Y = (y) => (0.5 - Math.atan2(y, 0.13) / Math.PI) * h;   // y：胴の中心からの高さ(m)
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    const line = (x0, y0, x1, y1, c, lw, al = 1) => { g.globalAlpha = al; g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.globalAlpha = 1; };
    if (kind === 'stripe') for (let y = -0.29; y < 0.2; y += 0.05) {
      g.strokeStyle = inner; g.lineWidth = 4.5; g.beginPath();
      for (let i = 0; i <= 60; i++) { const a = (i / 30 - 1) * Math.PI, R = 1 / Math.hypot(Math.sin(a) / (0.16 + 0.03 * step(0.05, 0.2, y)), Math.cos(a) / 0.112); g.lineTo(X(a), (0.5 - Math.atan2(y, R) / Math.PI) * h); }
      g.stroke();
    }
    // しわと、脇の陰
    for (let i = 0; i < 16; i++) { const a = -3 + i * 0.4, y = -0.05 - (i % 5) * 0.05; line(X(a), Y(y), X(a + 0.35), Y(y - 0.03), '#000000', 2, 0.07); line(X(a), Y(y) + 3, X(a + 0.35), Y(y - 0.03) + 3, '#ffffff', 2, 0.09); }
    for (const s of [-1, 1]) { const x = X(s * 1.57), gr = g.createLinearGradient(x - 16, 0, x + 16, 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.22)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - 16, 0, 32, h); }
    if (kind === 'jacket') {   // 前をあけた上着：中のシャツと、えりの折り返し
      g.fillStyle = inner; g.beginPath(); g.moveTo(X(-0.62), 0); g.lineTo(X(-0.5), Y(0.26)); g.lineTo(X(-0.16), Y(0.02)); g.lineTo(X(-0.24), h); g.lineTo(X(0.24), h); g.lineTo(X(0.16), Y(0.02)); g.lineTo(X(0.5), Y(0.26)); g.lineTo(X(0.62), 0); g.closePath(); g.fill();
      for (const s of [-1, 1]) { line(X(s * 0.5), Y(0.26), X(s * 0.16), Y(0.02), '#000000', 3, 0.4); line(X(s * 0.16), Y(0.02), X(s * 0.24), h, '#000000', 3, 0.4); line(X(s * 0.72), Y(0.2), X(s * 0.3), Y(0.03), '#000000', 1.6, 0.25); }
    }
    if (kind === 'shirt') {
      line(X(0) - 5, 0, X(0) - 5, h, '#000000', 1.4, 0.25); line(X(0) + 5, 0, X(0) + 5, h, '#000000', 1.4, 0.18);
      for (let y = 0.22; y > -0.34; y -= 0.085) { g.fillStyle = '#ffffff'; g.beginPath(); g.arc(X(0), Y(y), 2.4, 0, 7); g.fill(); line(X(0) - 2, Y(y) + 2.4, X(0) + 2, Y(y) + 2.4, '#000000', 1, 0.35); }
      g.globalAlpha = 0.3; g.strokeStyle = '#000000'; g.lineWidth = 1.5; g.strokeRect(X(0.36), Y(0.15), X(0.78) - X(0.36), Y(0.04) - Y(0.15)); g.globalAlpha = 1;
    }
    if (kind === 'zip') { line(X(0), 0, X(0), h, '#d8d8d4', 3); line(X(0) - 3, 0, X(0) - 3, h, '#000000', 1.4, 0.4); for (const s of [-1, 1]) line(X(s * 0.42), Y(-0.08), X(s * 0.72), Y(-0.24), '#000000', 3, 0.35); line(0, Y(0.12), w, Y(0.12), '#000000', 2, 0.2); }
    // すその折り返し
    line(0, Y(-0.31), w, Y(-0.31), '#000000', 2, 0.28);
  });
}
/** くつ：下のふちだけ、白い底 */
export const shoeMat = (color, sole) => canvasMat(['p-shoe', color, sole].join('|'), 32, 64, (g, w, h) => { g.fillStyle = color; g.fillRect(0, 0, w, h); g.fillStyle = sole; g.fillRect(0, h * 0.62, w, h); g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(w * 0.46, h * 0.2, w * 0.08, h * 0.16); });

// ---------- かたち（共有のジオメトリ） ----------
const bend = (g, k) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = Math.min(0, p.getY(i)); p.setZ(i, p.getZ(i) + k * y * y); } g.computeVertexNormals(); return g; };
const rod = (a, b, r, seg = 6) => { const d = V().subVectors(b, a); return new THREE.CylinderGeometry(r, r, d.length(), seg).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); };
const rbox = (x, y, z, r) => (p) => { const a = Math.max(Math.abs(p.x) - x + r, 0), b = Math.max(Math.abs(p.y) - y + r, 0), c = Math.max(Math.abs(p.z) - z + r, 0); return Math.hypot(a, b, c) - r + Math.min(0, Math.max(Math.abs(p.x) - x, Math.abs(p.y) - y, Math.abs(p.z) - z)); };

export const KNEE = 0.41, SHIN = 0.45;   // ももの長さ、ひざから靴底まで
let G = null;
export function geos() {
  if (G) return G;
  const torso = (wide) => {
    const sdf = (p) => {
      const q = V(Math.abs(p.x), p.y, p.z);
      let d = ell(p, [0, 0.12, -0.004], [0.158 * wide, 0.19, 0.112]);
      d = smin(d, ell(p, [0, -0.2, 0], [0.152, 0.26, 0.112]), 0.09);
      d = smin(d, ell(q, [0.128 * wide, 0.215, -0.004], [0.07, 0.068, 0.066]), 0.06);
      d = smin(d, ell(p, [0, 0.262, -0.008], [0.07, 0.05, 0.06]), 0.05);
      return Math.max(d, -0.37 - p.y, p.y - 0.294);
    };
    return blob(sdf, V(0, 0, 0), 0.5, 30, 26);
  };
  const hand = blob((p) => smin(smin(ell(p, [0, -0.03, 0], [0.026, 0.045, 0.034]), ell(p, [0, -0.074, 0.006], [0.0185, 0.032, 0.028]), 0.012), ell(p, [0, -0.04, 0.034], [0.012, 0.026, 0.013]), 0.008), V(0, -0.045, 0.004), 0.1, 14, 10);
  const shoe = blob((p) => Math.max(smin(smin(ell(p, [0, 0, 0.07], [0.047, 0.046, 0.075]), ell(p, [0, 0.008, -0.02], [0.04, 0.055, 0.052]), 0.03), ell(p, [0, 0.05, -0.01], [0.038, 0.04, 0.042]), 0.02), -0.04 - p.y), V(0, 0, 0.03), 0.2, 18, 12);
  const pack = merge([blob(rbox(0.145, 0.19, 0.075, 0.05), V(0, 0, 0), 0.3, 20, 14), blob(rbox(0.1, 0.075, 0.03, 0.025), V(0, 0, 0), 0.2, 14, 10).translate(0, -0.08, -0.085),
    ...[-1, 1].map((s) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(s * 0.09, 0.15, 0.06), V(s * 0.1, 0.245, 0.12), V(s * 0.1, 0.262, 0.19), V(s * 0.1, 0.2, 0.268), V(s * 0.105, 0.05, 0.296), V(s * 0.13, -0.1, 0.275), V(s * 0.16, -0.16, 0.17), V(s * 0.12, -0.15, 0.05)]), 20, 0.0125, 5))]);
  // 帽子：つばの広い帽子、ひさしのある帽子
  const sunhat = lathe([[0.232, 0.03], [0.236, 0.036], [0.15, 0.062], [0.134, 0.07], [0.13, 0.12], [0.112, 0.158], [0.06, 0.17], [0, 0.166]], 22);
  const ribbon = lathe([[0.136, 0.068], [0.139, 0.072], [0.137, 0.094], [0.132, 0.096]], 22);
  const cap = merge([lathe([[0.134, 0.036], [0.137, 0.05], [0.132, 0.1], [0.105, 0.142], [0.055, 0.162], [0, 0.166]], 20), new THREE.SphereGeometry(1, 14, 8).scale(0.088, 0.009, 0.075).rotateX(0.14).translate(0, 0.046, 0.158), new THREE.SphereGeometry(0.01, 6, 4).translate(0, 0.166, 0)]);
  const helmet = merge([lathe([[0.142, 0.03], [0.148, 0.05], [0.142, 0.105], [0.112, 0.152], [0.05, 0.176], [0, 0.178]], 18), ...[-0.055, 0, 0.055].map((x) => rbox3(0.02, 0.014, 0.17).translate(x, 0.172 - Math.abs(x) * 0.35, -0.01))]).scale(1, 1, 1.12);
  // スカート：すそへ向かって波うつ
  const skirt = lathe([[0.135, 0.1], [0.152, 0], [0.172, -0.12], [0.222, -0.44], [0.216, -0.445], [0.14, -0.1]], 40);
  { const p = skirt.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), k = 1 + 0.06 * Math.sin(Math.atan2(x, z) * 10) * clamp(-p.getY(i) / 0.3, 0, 1); p.setX(i, x * k * 1.04); p.setZ(i, z * k * 0.84); } skirt.computeVertexNormals(); }
  const robe = lathe([[0.13, 0.12], [0.15, 0], [0.158, -0.3], [0.165, -0.72], [0.16, -0.73], [0.14, -0.3]], 20).scale(1, 1, 0.84);
  const wheels = [];
  for (const z of [-0.52, 0.52]) {
    wheels.push(new THREE.TorusGeometry(0.33, 0.02, 7, 26).rotateY(Math.PI / 2).translate(0, 0.34, z), rod(V(-0.04, 0.34, z), V(0.04, 0.34, z), 0.022));
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; wheels.push(rod(V(0, 0.34, z), V(0, 0.34 + Math.sin(a) * 0.32, z + Math.cos(a) * 0.32), 0.0028, 3)); }
  }
  const seat = blob((p) => smin(ell(p, [0, 0, -0.05], [0.085, 0.03, 0.08]), ell(p, [0, 0, 0.07], [0.03, 0.025, 0.09]), 0.04), V(0, 0, 0), 0.2, 12, 8).translate(0, 0.86, -0.22);
  const blackParts = (drop) => merge([...wheels, seat, rod(V(-0.24, 0.98, 0.42), V(0.24, 0.98, 0.42), 0.012), ...[-1, 1].map((s) => rod(V(s * 0.24, 0.98, 0.42), V(s * 0.24, 0.98 - (drop ? 0.13 : 0), drop ? 0.5 : 0.3), 0.017)), new THREE.TorusGeometry(0.085, 0.01, 5, 18).rotateY(Math.PI / 2).translate(0.03, 0.34, -0.1)]);
  const frame = merge([[[0, 0.34, -0.52], [0, 0.82, -0.2]], [[0, 0.34, 0.52], [0, 0.98, 0.42]], [[0, 0.8, -0.2], [0, 0.9, 0.43]], [[0, 0.34, -0.1], [0, 0.84, -0.21]], [[0, 0.34, -0.1], [0, 0.34, -0.52]], [[0, 0.34, -0.1], [0, 0.82, 0.44]]].map(([a, b], i) => rod(V(...a), V(...b), i === 5 ? 0.021 : 0.016)));
  // 前かご：細い針金
  const wire = [];
  for (const y of [0.78, 0.86, 0.93, 1.0]) { const k = 0.8 + (y - 0.78) * 0.9, x = 0.17 * k, z = 0.13 * k; for (const [a, b] of [[[-x, -z], [x, -z]], [[x, -z], [x, z]], [[x, z], [-x, z]], [[-x, z], [-x, -z]]]) wire.push(rod(V(a[0], y, 0.64 + a[1]), V(b[0], y, 0.64 + b[1]), y === 1.0 ? 0.007 : 0.0035, 4)); }
  for (let i = 0; i < 20; i++) { const s = i % 5 / 5 * 2 - 1, f = Math.floor(i / 5), q = f === 0 ? [s, -1] : f === 1 ? [1, s] : f === 2 ? [-s, 1] : [-1, -s]; wire.push(rod(V(q[0] * 0.136, 0.78, 0.64 + q[1] * 0.104), V(q[0] * 0.17, 1.0, 0.64 + q[1] * 0.13), 0.0035, 4)); }
  wire.push(new THREE.BoxGeometry(0.27, 0.006, 0.2).translate(0, 0.78, 0.64));
  G = {
    head: headGeo, torso: torso(1), torsoW: torso(0.88),
    arm: bend(lathe([[0, 0.052], [0.035, 0.045], [0.054, 0.02], [0.06, -0.03], [0.054, -0.2], [0.047, -0.3], [0.042, -0.43], [0.045, -0.445], [0.044, -0.468], [0.02, -0.466]], 12), 0.16),
    hand,
    thigh: lathe([[0, 0.1], [0.06, 0.09], [0.09, 0.02], [0.086, -0.18], [0.07, -0.36], [0.064, -0.41], [0.045, -0.45], [0, -0.465]], 12),
    shin: lathe([[0, 0.055], [0.045, 0.045], [0.064, 0], [0.064, -0.1], [0.055, -0.3], [0.056, -0.375], [0.052, -0.38], [0.02, -0.37]], 12),
    shoe, pack, sunhat, ribbon, cap, helmet, skirt, robe,
    neck: new THREE.CylinderGeometry(0.043, 0.05, 0.14, 12),
    collar: lathe([[0.056, 0.024], [0.062, 0.03], [0.072, 0.008], [0.08, -0.014], [0.066, -0.016]], 16),
    longHair: blob((p) => smin(ell(p, [0, 0.02, 0], [0.108, 0.1, 0.05]), ell(p, [0, -0.13, 0.012], [0.09, 0.12, 0.036]), 0.05), V(0, -0.03, 0), 0.4, 18, 14),
    tailHair: blob((p) => smin(ell(p, [0, 0, 0], [0.03, 0.03, 0.03]), ell(p, [0, -0.09, -0.02], [0.03, 0.09, 0.028]), 0.03), V(0, -0.05, -0.01), 0.25, 12, 10),
    bun: new THREE.SphereGeometry(0.052, 12, 9),
    rod: new THREE.CylinderGeometry(0.005, 0.014, 3.2, 6), item: blob(rbox(0.042, 0.034, 0.062, 0.022), V(0, 0, 0), 0.12, 12, 8),
    tote: merge([blob(rbox(0.05, 0.13, 0.15, 0.02), V(0, 0, 0), 0.3, 14, 10).translate(0, -0.33, 0), new THREE.TorusGeometry(0.075, 0.008, 5, 14, Math.PI).scale(1, 2.4, 1).rotateY(Math.PI / 2).translate(0.03, -0.2, 0)]),
    frame, basket: merge(wire), blackCity: blackParts(false), blackRoad: blackParts(true),
  };
  return G;
}
function rbox3(x, y, z) { return new THREE.SphereGeometry(1, 8, 6).scale(x / 2, y / 2, z / 2); }

/** もも・すねの角度を、股関節から見た足首の位置（dy 下向き負、dz 前向き正）に合わせる */
export function reach(L, dy, dz, scale = 1) {
  const a = KNEE * scale, b = (SHIN - 0.04) * scale, d = clamp(Math.hypot(dy, dz), 0.05, (a + b) * 0.999);
  const hip = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)), knee = Math.PI - Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
  L.rotation.x = -Math.atan2(dz, -dy) - hip;
  L.userData.knee.rotation.x = knee;
  L.userData.foot.rotation.x = -(L.rotation.x + knee);
}
/** 歩くときの脚：前へ振り出すあいだだけ、ひざを曲げる。phase は歩みの位相、amount は大きさ（0=立ちどまる） */
export function stride(parts, phase, amount = 1) {
  const s = Math.sin(phase), c = Math.cos(phase);
  for (const [L, k] of [[parts.legL, 1], [parts.legR, -1]]) {
    const hip = (s * k * 0.5 - 0.06) * amount, knee = (0.1 + 0.85 * Math.max(0, -c * k)) * amount;
    L.rotation.x = hip;
    L.userData.knee.rotation.x = knee;
    L.userData.foot.rotation.x = -(hip + knee) * 0.55;
  }
}
