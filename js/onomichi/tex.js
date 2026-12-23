// 質感づくり：画像素材を使わず、すべてノイズから生成する
import * as THREE from 'three';

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const S = 512;
// 継ぎ目のない fbm（fx, fy は横・縦の細かさ）
function fbm(fx, fy, oct, seed) {
  const out = new Float32Array(S * S), r = rng(seed);
  let amp = 0.5, tot = 0;
  for (let o = 0; o < oct; o++) {
    const w = Math.min(S, fx << o), h = Math.min(S, fy << o), g = new Float32Array(w * h);
    for (let i = 0; i < g.length; i++) g[i] = r();
    for (let y = 0; y < S; y++) {
      const v = y / S * h, y0 = v | 0, y1 = (y0 + 1) % h; let ty = v - y0; ty = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < S; x++) {
        const u = x / S * w, x0 = u | 0, x1 = (x0 + 1) % w; let tx = u - x0; tx = tx * tx * (3 - 2 * tx);
        const a = g[y0 * w + x0], b = g[y0 * w + x1], c = g[y1 * w + x0], d = g[y1 * w + x1];
        out[y * S + x] += amp * (a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty);
      }
    }
    tot += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
function toTex(data, srgb) {
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
function normalFrom(h, k) {
  const d = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (h[y * S + (x + 1) % S] - h[y * S + (x + S - 1) % S]) * k, dy = (h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x]) * k;
    const l = 1 / Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
    d[i] = (-dx * l * .5 + .5) * 255; d[i + 1] = (-dy * l * .5 + .5) * 255; d[i + 2] = (l * .5 + .5) * 255; d[i + 3] = 255;
  }
  return toTex(d, false);
}
// f(x, y, i, o): o.h 高さ, o.r/g/b 色(0-255 sRGB), o.k 粗さ
function surface(f, bump) {
  const h = new Float32Array(S * S), c = new Uint8Array(S * S * 4), k = new Uint8Array(S * S * 4), o = { h: 0, r: 0, g: 0, b: 0, k: 1 };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x; f(x, y, i, o); h[i] = o.h;
    c[i * 4] = clamp(o.r, 0, 255); c[i * 4 + 1] = clamp(o.g, 0, 255); c[i * 4 + 2] = clamp(o.b, 0, 255); c[i * 4 + 3] = 255;
    k[i * 4] = 255; k[i * 4 + 1] = clamp(o.k) * 255; k[i * 4 + 2] = 0; k[i * 4 + 3] = 255;
  }
  return { map: toTex(c, true), normalMap: normalFrom(h, bump), roughnessMap: toTex(k, false) };
}
function worley(nx, ny, seed) {
  const r = rng(seed), px = [], py = [], id = [];
  for (let i = 0; i < nx * ny; i++) { px.push(.15 + r() * .7); py.push(.18 + r() * .64); id.push(r()); }
  const edge = new Float32Array(S * S), cell = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const v = y / S * ny, u0 = x / S * nx, cy = v | 0; let f1 = 9, f2 = 9, best = 0;
    for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const cx = (u0 | 0) + k, yy = cy + j, q = ((yy + ny) % ny) * nx + (cx + nx) % nx;
      const dx = cx + px[q] - u0, dy = yy + py[q] - v, d = Math.pow(Math.abs(dx), 2.6) + Math.pow(Math.abs(dy), 2.6);
      if (d < f1) { f2 = f1; f1 = d; best = q; } else if (d < f2) f2 = d;
    }
    edge[y * S + x] = Math.pow(f2, .385) - Math.pow(f1, .385); cell[y * S + x] = id[best];
  }
  return { edge, cell };
}

export async function makeTextures(tick) {
  const T = {};
  const big = fbm(3, 3, 5, 11), mid = fbm(12, 12, 5, 12), fine = fbm(96, 96, 3, 13), streakV = fbm(48, 2, 4, 14), streakH = fbm(2, 64, 3, 15), grain = fbm(256, 256, 1, 16);
  await tick();
  T.asphalt = surface((x, y, i, o) => { const c = 74 + (grain[i] - .5) * 52 + (big[i] - .5) * 36 + (mid[i] - .5) * 16; o.h = grain[i] * .6 + fine[i] * .5; o.r = c; o.g = c * .99; o.b = c * .97; o.k = .82 + (big[i] - .5) * .5; }, 1.1);
  T.granite = surface((x, y, i, o) => {
    const moss = smooth(.52, .72, big[i] * .7 + fine[i] * .3), c = 152 + (grain[i] - .5) * 66 + (mid[i] - .5) * 60 - smooth(.5, .8, mid[i]) * 24;
    o.h = grain[i] * .25 + mid[i] * 1.4 + fine[i] * .4; o.r = mix(c, 88, moss * .55); o.g = mix(c * .965, 92, moss * .5); o.b = mix(c * .9, 58, moss * .6); o.k = .8 + moss * .15;
  }, 1.6);
  await tick();
  const w = worley(6, 7, 21);
  T.stonewall = surface((x, y, i, o) => {
    const e = smooth(-.01, .11, w.edge[i]), id = w.cell[i], moss = smooth(.5, .68, big[i]) * .7, c = (96 + id * 74 + (mid[i] - .5) * 64 + (grain[i] - .5) * 34) * mix(.46, 1, e);
    o.h = e * 4 + id * 1.6 + mid[i] * 1.6 + fine[i] * .5; o.r = mix(c * (1 + id * .05), 74, moss * .5); o.g = mix(c * .955, 80, moss * .45); o.b = mix(c * (.84 + id * .08), 46, moss * .5); o.k = .88;
  }, 1.5);
  T.plaster = surface((x, y, i, o) => {
    const s = smooth(.5, .78, streakV[i]) * .5 + smooth(.5, .75, big[i]) * .32, c = 236 - s * 92 + (fine[i] - .5) * 18;
    o.h = fine[i] * .5 + mid[i] * .8; o.r = c; o.g = c * .972 - s * 4; o.b = c * .915 - s * 10; o.k = .9;
  }, .8);
  await tick();
  const pr = rng(5), plank = Array.from({ length: 12 }, () => pr());
  const planks = (n, dark) => surface((x, y, i, o) => {
    const u = x / S * n, p = u | 0, f = u - p, gap = smooth(0, .05, f) * smooth(1, .95, f), g = streakV[(y * S + (x * 3 + p * 71) % S) | 0], b = plank[p % 12];
    const c = dark ? 40 + b * 20 + (g - .5) * 58 + (big[i] - .5) * 26 : 128 + b * 34 + (g - .5) * 96 + (big[i] - .5) * 30, q = mix(.22, 1, gap);
    o.h = gap * 3.5 + g * 1.8 + b * .6; o.r = c * q * (dark ? 1.05 : 1.08); o.g = c * q * (dark ? .93 : .84); o.b = c * q * (dark ? .84 : .62); o.k = dark ? .78 : .7;
  }, 1.4);
  T.yakisugi = planks(12, true); T.wood = planks(6, false);
  await tick();
  // 桟瓦：横4枚 × 縦4段
  const kr = rng(8), ktone = Array.from({ length: 16 }, () => kr());
  T.kawara = surface((x, y, i, o) => {
    const v = y / S * 4, row = v | 0, fv = v - row, u = x / S * 4, col = u | 0, fu = u - col, id = ktone[(row * 4 + col) % 16];
    const wave = fu < .68 ? -Math.sin(fu / .68 * Math.PI) * .55 : Math.sin((fu - .68) / .32 * Math.PI) * 1.0, step = 1 - fv;
    const lip = smooth(0, .07, fv), seam = smooth(0, .035, fu) * smooth(1, .97, fu);
    o.h = wave * 9 + step * 9; const c = (92 + id * 34 + wave * 20 + (mid[i] - .5) * 44) * mix(.32, 1, lip) * mix(.6, 1, seam);
    o.r = c * .97; o.g = c; o.b = c * 1.045; o.k = .46 + (mid[i] - .5) * .5 + id * .12;
  }, .62);
  T.soil = surface((x, y, i, o) => {
    const g = smooth(.4, .6, mid[i] * .6 + big[i] * .4), n = (fine[i] - .5) * 60 + (grain[i] - .5) * 46;
    o.h = fine[i] * 2 + mid[i] * 2 + grain[i]; o.r = mix(104, 72, g) + n; o.g = mix(88, 88, g) + n; o.b = mix(62, 38, g) + n * .7; o.k = .97;
  }, 1.4);
  await tick();
  const fw = worley(22, 22, 31);
  T.forest = surface((x, y, i, o) => { const e = smooth(0, .5, fw.edge[i]), id = fw.cell[i], c = (.42 + e * .75) * (.7 + id * .55) * (.75 + fine[i] * .5); o.h = e * 8 + id * 4 + fine[i] * 3; o.r = 62 * c + id * 12; o.g = 80 * c; o.b = 40 * c; o.k = .95; }, 1.1);
  T.tin = surface((x, y, i, o) => {
    const rust = smooth(.54, .72, big[i] * .6 + streakV[i] * .4), sn = Math.sin(x / S * Math.PI * 32), c = 196 + sn * 14 + (mid[i] - .5) * 34;
    o.h = sn * 2.2 + rust * fine[i] * 1.5; o.r = mix(c, 122 + fine[i] * 40, rust); o.g = mix(c, 72 + fine[i] * 20, rust); o.b = mix(c * .98, 44, rust); o.k = mix(.45, .95, rust);
  }, 1);
  T.concrete = surface((x, y, i, o) => { const s = smooth(.52, .8, streakV[i]), line = smooth(0, .012, Math.abs(y / S - .5)) * smooth(0, .012, Math.min(y, S - y) / S), c = (164 + (mid[i] - .5) * 44 + (grain[i] - .5) * 18 - s * 44) * mix(.75, 1, line); o.h = line * 2 + fine[i] * .5 + mid[i] * .6; o.r = c; o.g = c * .98; o.b = c * .93; o.k = .88; }, 1);
  T.pave = surface((x, y, i, o) => {
    const v = y / S * 6, row = v | 0, u = x / S * 3 + (row % 2) * .5, col = u | 0, fu = u - col, fv = v - row, e = smooth(0, .03, fu) * smooth(1, .97, fu) * smooth(0, .06, fv) * smooth(1, .94, fv), id = ktone[(row * 5 + col * 3) % 16];
    const c = (138 + id * 34 + (mid[i] - .5) * 40 + (grain[i] - .5) * 24) * mix(.5, 1, e); o.h = e * 2.5 + fine[i] * .5; o.r = c * 1.02; o.g = c * .96; o.b = c * .88; o.k = .72 + (big[i] - .5) * .4;
  }, 1.1);
  await tick();
  // 水面の法線
  const wv = fbm(6, 6, 6, 41), wh = new Float32Array(S * S); for (let i = 0; i < wh.length; i++) wh[i] = 1 - Math.abs(wv[i] - .5) * 2.4;
  T.waterN = normalFrom(wh, 9);
  T.room = roomTexture();
  T.leaf = leafCard(0); T.needle = leafCard(1); T.tuft = tuftCard();
  return T;
}
function canvasTex(c, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
function roomTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d'), r = rng(91);
  g.fillStyle = '#7d6147'; g.fillRect(0, 0, 512, 512); g.fillStyle = '#c9ab7e'; g.fillRect(40, 40, 432, 330); g.fillStyle = '#5a4230'; g.beginPath(); g.moveTo(0, 512); g.lineTo(40, 370); g.lineTo(472, 370); g.lineTo(512, 512); g.fill();
  const cs = ['#a8452f', '#d8c08a', '#4e6b5a', '#2f4a63', '#e6dcc4', '#8a5a32', '#c58a3a', '#6d2f28'];
  for (let j = 0; j < 4; j++) { const y = 128 + j * 66; g.fillStyle = '#4a3322'; g.fillRect(52, y, 250, 7); let x = 58; while (x < 290) { const w = 9 + r() * 20, h = 18 + r() * 30; g.fillStyle = cs[r() * 8 | 0]; g.fillRect(x, y - h, w, h); x += w + 2 + r() * 6; } }
  g.fillStyle = '#6e4a2c'; g.fillRect(320, 280, 170, 110); g.fillStyle = '#8d6238'; g.fillRect(312, 270, 186, 14); g.fillStyle = '#3a2a20'; g.fillRect(350, 80, 90, 150); g.fillStyle = '#e8d9b4'; g.fillRect(358, 88, 74, 134);
  for (const x of [130, 380]) { const a = g.createRadialGradient(x, 70, 4, x, 90, 190); a.addColorStop(0, 'rgba(255,238,190,.95)'); a.addColorStop(.25, 'rgba(255,205,130,.42)'); a.addColorStop(1, 'rgba(255,180,90,0)'); g.fillStyle = a; g.fillRect(0, 0, 512, 512); g.fillStyle = '#2b211a'; g.fillRect(x - 1, 0, 2, 56); g.beginPath(); g.ellipse(x, 60, 20, 9, 0, Math.PI, 0); g.fill(); }
  const t = canvasTex(c); t.wrapS = THREE.RepeatWrapping; return t;
}
function leafCard(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), r = rng(60 + kind);
  g.fillStyle = kind ? 'rgba(44,62,34,0)' : 'rgba(62,82,34,0)'; g.fillRect(0, 0, 256, 256);
  const n = kind ? 620 : 520;
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 108, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d * .9, l = .55 + r() * .6 * (i / n + .4);
    g.save(); g.translate(x, y); g.rotate(kind ? a + (r() - .5) * 1.4 : r() * 6.283);
    if (kind) { g.strokeStyle = `rgb(${58 * l | 0},${88 * l | 0},${44 * l | 0})`; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(20 + r() * 12, (r() - .5) * 5); g.stroke(); }
    else { g.fillStyle = `rgb(${(88 + r() * 34) * l | 0},${(116 + r() * 22) * l | 0},${(44 + r() * 16) * l | 0})`; g.beginPath(); g.ellipse(0, 0, 7 + r() * 3.5, 3.4 + r() * 1.6, 0, 0, 6.3); g.fill(); }
    g.restore();
  }
  return canvasTex(c);
}
function tuftCard() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = rng(77);
  for (let i = 0; i < 70; i++) { const x = 20 + r() * 88, l = .6 + r() * .7; g.strokeStyle = `rgb(${96 * l | 0},${112 * l | 0},${48 * l | 0})`; g.lineWidth = 2 + r() * 1.6; g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x + (r() - .5) * 16, 80, x + (r() - .5) * 60, 14 + r() * 66); g.stroke(); }
  return canvasTex(c);
}

export const SIGNS = ['坂の茶屋', '尾道ラーメン', '珈琲 みなと', '古書 海風', 'いりこ 乾物', 'はっさく大福', '銭湯 しおさい', '理容 ひがし', '帆布 かばん', '鮮魚 となみ', '猫のひるね堂', '写真 夕凪館', 'お好み焼き', 'レモン氷', '自転車 島なみ', '渡船のりば'];
export function signAtlas() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const g = c.getContext('2d');
  const bg = ['#24312f', '#a3261c', '#e9e2cf', '#33435a', '#e8dcc0', '#d98a1e', '#1f5470', '#ece9e2', '#5a4632', '#1d4a63', '#e6d3ae', '#2b2623', '#8e2a20', '#e8cf3a', '#2d6a56', '#f3f1ea'];
  const fg = ['#efe6cf', '#fff3da', '#4a2c1a', '#f0ead8', '#7a1f16', '#fff8e4', '#f4f1e6', '#1e4d8c', '#f1e3c4', '#f5f2e8', '#3b2a1c', '#e9d9a8', '#ffe9c0', '#3a3410', '#f0eee0', '#17417a'];
  for (let i = 0; i < 16; i++) {
    const x = (i % 2) * 512, y = (i >> 1) * 128; g.fillStyle = bg[i]; g.fillRect(x, y, 512, 128);
    g.fillStyle = fg[i]; g.font = `700 78px "Shippori Mincho","Yu Mincho","Noto Serif CJK JP",serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(SIGNS[i], x + 256, y + 68, 470);
    for (let k = 0; k < 60; k++) { g.fillStyle = `rgba(40,25,10,${Math.random() * .1})`; g.fillRect(x + Math.random() * 512, y + Math.random() * 60, 1 + Math.random() * 3, 20 + Math.random() * 60); }
  }
  return canvasTex(c);
}
export function vendingTex() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#e9edf0'; g.fillRect(0, 0, 256, 512); g.fillStyle = '#fbfdff'; g.fillRect(16, 26, 224, 270);
  const cs = ['#b8322a', '#2c6e49', '#e0a526', '#2f5d8c', '#6b4a2e', '#dfe4e6', '#d66f2a'];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 8; i++) { const x = 24 + i * 27, y = 40 + j * 88; g.fillStyle = cs[(i * 3 + j * 2) % 7]; g.beginPath(); g.roundRect(x, y, 19, 54, 5); g.fill(); g.fillStyle = 'rgba(255,255,255,.6)'; g.fillRect(x + 3, y + 16, 5, 28); g.fillStyle = j == 1 ? '#c8352b' : '#2a66b0'; g.fillRect(x, y + 60, 19, 9); }
  g.fillStyle = '#c3cad0'; g.fillRect(16, 312, 224, 70); g.fillStyle = '#30363b'; g.fillRect(168, 326, 52, 8); g.fillRect(180, 344, 28, 28); g.fillStyle = '#22272b'; g.fillRect(36, 408, 184, 62);
  return canvasTex(c);
}
