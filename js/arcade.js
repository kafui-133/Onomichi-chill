// 尾道本通り商店街の、通りごとの見た目（天井・柱・灯り・入口の門・そろいの看板・2階の表がまえ・敷石）と、
// 大和湯・吉備津彦神社の御旅所の正面。形と色は、公開されている写真を見て描きおこしたもの（写真そのものは使わない）
import * as THREE from 'three';
import { canvasTexture, seededRandom } from './util.js';
import { litMaterial, skin } from './lookMaterials.js';
import { lam, labelTexture } from './townKit.js';

const SANS = '"Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif';
const MINCHO = '"Shippori Mincho", "Hiragino Mincho ProN", "Yu Mincho", serif';

/**
 * 通りごとの見た目。ceil 天井、sky 明かり取り、frame その桟、post 柱の色と太さ、lamp 灯りの形、decor 柱の飾り、
 * face 2階の表がまえの番号（facadeAtlas）、pave 敷石の色、gate 入口の門 [始まり, 終わり]
 */
export const ARCADE_LOOK = {
  '駅前商店街': { roof: 'lean', ceil: '#b9aca0', sky: '#f4f6f2', frame: '#a89a90', post: ['#d8c0b4', 1.0], lamp: 'tube', face: [0, 6, 3, 4], pave: '#b3aea4', gate: ['ekimae', null], tactile: true },
  '一番街': { label: '芙美子通り', ceil: '#e9e6d8', sky: '#e3efb4', frame: '#a9ba74', post: ['#1f6146', 1.5], lamp: 'tube', decor: 'pennant', face: [1, 0, 5, 3, 2, 7], pave: '#b9b1a0', gate: ['hondori', null], board: true },
  '中商店街': { ceil: '#e2e2dc', sky: '#f3f5f1', frame: '#8f9694', post: ['#9aa09e', 1.5], lamp: 'globe', tie: true, face: [6, 5, 0, 3, 1, 4], pave: '#8f8f8c', gate: [null, null], short: 3 },
  '本町センター街': { ceil: '#f3e6c6', sky: '#f9efd2', frame: '#d6cbb0', post: ['#a3cdb8', 1.7], lamp: 'cone', center: true, face: [3, 0, 2, 6, 4, 7, 3], pave: '#aaa496', gate: ['center', 'center'], otabisho: 0.66 },
  '絵のまち通り': { ceil: '#e4e4de', sky: '#f4f4ee', frame: '#b9b7ab', post: ['#a29a8a', 1.7], lamp: 'cone', decor: 'enomachi', face: [6, 0, 4, 7, 3, 5], pave: '#aca79c', gate: ['enomachi', null] },
  '尾道通り': { ceil: '#eeeeea', sky: '#f6f8f6', frame: '#33393c', post: ['#8c9294', 2.0], lamp: 'lantern', decor: 'onomichi', face: [6, 5, 3, 1, 0], pave: '#9b9d9c', gate: ['onomichi', 'onomichi'] },
  '荒神堂通り': { ceil: '#c9c0ae', sky: '#f2f0e6', frame: '#8a8478', post: ['#9a9284', 1.0], lamp: 'cone', face: [7, 0, 5], gate: [null, null], roofOnly: true, eave: 5.6 },
};
/** 天井の断面（中心からの割合, 軒からの高さ）：両わきが丸く立ちあがり、まん中は明かり取り */
const COVE = [[1, 0], [0.985, 0.34], [0.91, 0.66], [0.78, 0.9], [0.62, 1.02], [0.42, 1.06]];
const CURB = 1.34, RIDGE = 1.86, SKY = 0.42;

/** なめらかな面（頂点の法線を自分で決める）をためる */
export class SoftBatch {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; }
  quad(P, N, color, uv) {
    // 表（法線の側）から見て左まわりになるようにそろえる
    const [a, b, , d] = P, e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const k = (e[1] * f[2] - e[2] * f[1]) * N[0][0] + (e[2] * f[0] - e[0] * f[2]) * N[0][1] + (e[0] * f[1] - e[1] * f[0]) * N[0][2];
    for (const i of k >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { this.p.push(...P[i]); this.n.push(...N[i]); this.c.push(color.r, color.g, color.b); this.u.push(uv[i * 2], uv[i * 2 + 1]); }
  }
  build() {
    const g = new THREE.BufferGeometry();
    for (const [k, v, s] of [['position', this.p, 3], ['normal', this.n, 3], ['color', this.c, 3], ['uv', this.u, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, s));
    return g;
  }
}

/** 天井の板：細い継ぎ目と、うすい雨じみ */
export function ceilingTexture() {
  const r = seededRandom('arcade-ceiling');
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#f2f0ea'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 26; k++) { const x = r() * w; g.fillStyle = `rgba(110,92,66,${0.03 + r() * 0.06})`; g.fillRect(x, 0, 3 + r() * 16, h); }
    g.fillStyle = 'rgba(70,66,58,0.32)';
    for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 2, h);
    g.fillRect(0, 0, w, 2); g.fillRect(0, h / 2, w, 1);
  });
}
/** 明かり取り：すりガラスの板と、細い桟 */
export function skylightTexture() {
  const r = seededRandom('arcade-sky');
  return canvasTexture(256, 128, (g, w, h) => {
    for (let x = 0; x < 4; x++) for (let y = 0; y < 2; y++) { const v = 222 + r() * 33; g.fillStyle = `rgb(${v},${v},${v - 5})`; g.fillRect(x * 64, y * 64, 64, 64); }
    for (let k = 0; k < 8; k++) { g.fillStyle = 'rgba(120,110,86,0.1)'; g.fillRect(r() * w, 0, 5 + r() * 18, h); }
    g.fillStyle = '#7d7d72';
    for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 4, h);
    g.fillRect(0, 0, w, 4); g.fillRect(0, 62, w, 3);
  });
}
/** 商店街の敷石：大きめの石板を、半分ずつずらして（1枚の絵 = 2m） */
export function slabTexture() {
  const r = seededRandom('arcade-slab');
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#77746d'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 4; y++) for (let x = -1; x < 3; x++) {
      const v = 214 + r() * 34, x0 = x * 96 + (y % 2) * 48;
      g.fillStyle = `rgb(${v},${v - 2},${v - 5})`; g.fillRect(x0 + 1.5, y * 64 + 1.5, 93, 61);
    }
    for (let k = 0; k < 1500; k++) { g.fillStyle = r() < 0.5 ? 'rgba(60,58,54,0.12)' : 'rgba(255,255,255,0.12)'; g.fillRect(r() * w, r() * h, 1.6, 1.6); }
  });
}
/** 点字ブロック（黄色い線の列）。1枚 = 0.3m */
export function tactileTexture() {
  return canvasTexture(64, 64, (g) => {
    g.fillStyle = '#d9a21c'; g.fillRect(0, 0, 64, 64);
    for (let k = 0; k < 4; k++) { g.fillStyle = '#f0bf38'; g.fillRect(5 + k * 15, 3, 8, 58); g.fillStyle = 'rgba(90,60,0,0.4)'; g.fillRect(13 + k * 15, 3, 2, 58); }
    g.fillStyle = 'rgba(80,56,10,0.6)'; g.fillRect(0, 0, 64, 1.5);
  });
}

/** 店の2階の表がまえ 8種（4段×2列、1枚 = 横6.4m × 縦3.1m） */
export function facadeAtlas() {
  const W = 512, H = 256, r = seededRandom('arcade-facades');
  const tex = canvasTexture(W * 2, H * 4, (g) => {
    const grime = (a) => { for (let k = 0; k < 30; k++) { const x = r() * W, l = 30 + r() * 170; const s = g.createLinearGradient(0, 0, 0, l); s.addColorStop(0, `rgba(50,42,32,${a * (0.4 + r() * 0.6)})`); s.addColorStop(1, 'rgba(50,42,32,0)'); g.fillStyle = s; g.fillRect(x, 0, 2 + r() * 12, l); } };
    // 窓：奥の暗いガラス、空の映りこみ、桟、上の影と下の水切り
    const win = (x, y, w, h, nx, ny, frame, curtain) => {
      g.fillStyle = 'rgba(20,16,12,0.4)'; g.fillRect(x - 5, y - 5, w + 10, h + 12);
      g.fillStyle = frame; g.fillRect(x - 4, y - 4, w + 8, h + 8);
      const s = g.createLinearGradient(0, y, 0, y + h); s.addColorStop(0, '#6f8088'); s.addColorStop(0.5, '#46535a'); s.addColorStop(1, '#2d363b');
      g.fillStyle = s; g.fillRect(x, y, w, h);
      if (curtain) { g.fillStyle = curtain; for (let k = 0; k < 2; k++) g.fillRect(x + k * w * 0.72, y, w * 0.28, h); g.fillStyle = 'rgba(40,34,26,0.25)'; for (let k = 0; k < w; k += 9) if (k < w * 0.28 || k > w * 0.72) g.fillRect(x + k, y, 3, h); }
      g.fillStyle = 'rgba(0,0,0,0.38)'; g.fillRect(x, y, w, 8);
      g.fillStyle = frame;
      for (let k = 1; k < nx; k++) g.fillRect(x + (w * k) / nx - 2, y, 4, h);
      for (let k = 1; k < ny; k++) g.fillRect(x, y + (h * k) / ny - 1.5, w, 3);
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x - 8, y + h + 5, w + 16, 4); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x - 8, y + h + 9, w + 16, 4);
    };
    const draw = [
      () => {   // モルタル塗り。古い木の窓
        g.fillStyle = '#8f8573'; g.fillRect(0, 0, W, H);
        for (let k = 0; k < 900; k++) { g.fillStyle = r() < 0.5 ? 'rgba(255,240,210,0.06)' : 'rgba(40,30,20,0.08)'; g.fillRect(r() * W, r() * H, 3, 3); }
        win(56, 62, 156, 112, 4, 3, '#a9a58c', '#c9c0a4'); win(300, 62, 156, 112, 4, 3, '#a9a58c');
        g.fillStyle = '#7a7060'; g.fillRect(0, 214, W, 12); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, 226, W, 4); grime(0.4);
      },
      () => {   // 看板建築：クリームの壁に、よろい戸の入ったアーチ窓
        g.fillStyle = '#ddd4b0'; g.fillRect(0, 0, W, H);
        g.fillStyle = 'rgba(120,108,72,0.16)'; for (let y = 0; y < H; y += 32) g.fillRect(0, y, W, 2);
        for (const cx of [140, 372]) {
          g.fillStyle = '#5b4a30'; g.beginPath(); g.arc(cx, 92, 74, Math.PI, 0); g.rect(cx - 74, 91, 148, 110); g.fill();
          g.fillStyle = '#e4dcba'; g.beginPath(); g.arc(cx, 94, 62, Math.PI, 0); g.rect(cx - 62, 93, 124, 106); g.fill();
          g.fillStyle = '#7d5532'; g.beginPath(); g.arc(cx, 112, 40, Math.PI, 0); g.rect(cx - 40, 111, 80, 74); g.fill();
          g.fillStyle = 'rgba(40,20,8,0.4)'; for (let y = 82; y < 184; y += 7) g.fillRect(cx - 36, y, 72, 2.5); g.fillRect(cx - 2, 74, 4, 112);
          g.fillStyle = '#efe8cc'; for (let k = -60; k <= 56; k += 15) g.fillRect(cx + k, 186, 8, 22); g.fillRect(cx - 74, 206, 148, 8); g.fillRect(cx - 74, 182, 148, 5);
        }
        grime(0.2);
      },
      () => {   // れんがタイル
        g.fillStyle = '#8a5a42'; g.fillRect(0, 0, W, H);
        for (let y = 0, k = 0; y < H; y += 11, k++) for (let x = -(k % 2) * 13; x < W; x += 26) { const v = r() * 34; g.fillStyle = `rgb(${168 + v},${84 + v * 0.6},${54 + v * 0.4})`; g.fillRect(x + 1, y + 1, 24, 9); }
        win(170, 60, 172, 104, 3, 1, '#4a3a2c', '#d8c8a0'); grime(0.22);
      },
      () => {   // 白っぽい横張りのパネルと、黒いサッシ
        g.fillStyle = '#cfccc2'; g.fillRect(0, 0, W, H);
        for (let y = 0; y < H; y += 30) { g.fillStyle = 'rgba(60,58,50,0.4)'; g.fillRect(0, y, W, 2); g.fillStyle = `rgba(90,84,70,${r() * 0.12})`; g.fillRect(0, y + 2, W, 28); }
        for (let x = 0; x < W; x += 128) { g.fillStyle = 'rgba(60,58,50,0.25)'; g.fillRect(x, 0, 2, H); }
        win(84, 96, 150, 100, 2, 1, '#4d463c'); win(278, 96, 150, 100, 2, 1, '#4d463c', '#b9b3a2'); grime(0.3);
      },
      () => {   // アルミの縦ルーバーと、色のあせた看板の帯
        g.fillStyle = '#7f8482'; g.fillRect(0, 0, W, H);
        for (let x = 0; x < W; x += 12) { g.fillStyle = '#b2b7b4'; g.fillRect(x, 0, 7, H); g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x, 0, 2, H); }
        g.fillStyle = '#9fae9f'; g.fillRect(0, 150, W, 70); g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(0, 150, W, 3); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, 220, W, 5); grime(0.24);
      },
      () => {   // 町家：漆喰と木の格子、下は瓦の小屋根
        g.fillStyle = '#d6cdb8'; g.fillRect(0, 0, W, H);
        g.fillStyle = '#4a3626'; g.fillRect(0, 0, W, 20); for (const x of [0, 250, 500]) g.fillRect(x, 0, 12, H);
        for (const x0 of [34, 284]) { g.fillStyle = '#241a12'; g.fillRect(x0, 56, 194, 112); g.fillStyle = '#6a4c32'; for (let x = x0; x < x0 + 194; x += 13) g.fillRect(x, 56, 7, 112); g.fillRect(x0 - 5, 50, 204, 8); g.fillRect(x0 - 5, 166, 204, 9); }
        g.fillStyle = '#4b5056'; g.fillRect(0, 200, W, 56); for (let x = 0; x < W; x += 16) { g.fillStyle = '#6c737a'; g.fillRect(x, 200, 7, 56); } for (let y = 212; y < H; y += 15) { g.fillStyle = 'rgba(16,18,22,0.5)'; g.fillRect(0, y, W, 2.5); }
        grime(0.2);
      },
      () => {   // ベージュの小口タイルと、横長の連窓
        g.fillStyle = '#9d9078'; g.fillRect(0, 0, W, H);
        for (let y = 0; y < H; y += 9) for (let x = 0; x < W; x += 18) { const v = r() * 22; g.fillStyle = `rgb(${182 + v},${168 + v},${140 + v})`; g.fillRect(x + 1, y + 1, 16, 7); }
        win(30, 70, 452, 96, 6, 1, '#c3c5c0', '#ddd6c2'); grime(0.2);
      },
      () => {   // さびの出たトタンと、小さな窓
        g.fillStyle = '#bfb8a6'; g.fillRect(0, 0, W, H);
        for (let x = 0; x < W; x += 10) { g.fillStyle = 'rgba(255,255,255,0.2)'; g.fillRect(x, 0, 4, H); g.fillStyle = 'rgba(40,30,20,0.2)'; g.fillRect(x + 6, 0, 3, H); }
        for (let k = 0; k < 46; k++) { g.fillStyle = `rgba(122,68,34,${0.12 + r() * 0.24})`; g.fillRect(Math.floor(r() * 51) * 10 + 5, r() * H, 4, 14 + r() * 66); }
        win(176, 74, 150, 100, 2, 1, '#8b8472'); grime(0.36);
      },
    ];
    draw.forEach((f, k) => { g.save(); g.translate((k % 2) * W, Math.floor(k / 2) * H); g.beginPath(); g.rect(0, 0, W, H); g.clip(); f(); g.restore(); });
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return { tex, uv: (k) => { const u = (k % 2) / 2, v = 1 - Math.floor(k / 2) / 4; return [u + 0.002, v - 0.25 + 0.003, u + 0.498, v - 0.003]; } };
}

/** 字の上に、青い丸と赤い丸（「尾道通り」の字の飾り）をつけて書く */
function dotted(g, text, x, y, size, color, vertical = false) {
  g.font = `900 ${size}px ${SANS}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  [...text].forEach((ch, i, a) => {
    const o = (i - (a.length - 1) / 2) * size * (vertical ? 1.12 : 1.02), cx = vertical ? x : x + o, cy = vertical ? y + o : y;
    g.fillStyle = color; g.fillText(ch, cx, cy);
    if (ch === '道' || ch === '通') { g.fillStyle = ch === '道' ? '#2458b8' : '#d8262c'; g.beginPath(); g.arc(cx - size * 0.3, cy - size * 0.36, size * 0.12, 0, 7); g.fill(); }
  });
}
const CENTER_NAMES = ['洋品 みなと', '帆布 いかり屋', '靴 ヤマト', '茶舗 まるやま', '時計 二葉', '文具 はっさく', '薬局 しおかぜ', '呉服 ふじ波', '食堂 汐見', '金物 岡田', '菓子 すずめ', '理容 かもめ', '写真 灯', '乾物 いりこ屋', '花 せとか', '手芸 ことり'];
/** そろいの吊り看板（16枚）と、柱の旗。まわりは透明 */
export function hangingAtlas() {
  const S = 1024;
  const tex = canvasTexture(S, S, (g) => {
    g.clearRect(0, 0, S, S);
    const round = (x, y, w, h, q) => { g.beginPath(); g.moveTo(x + q, y); g.arcTo(x + w, y, x + w, y + h, q); g.arcTo(x + w, y + h, x, y + h, q); g.arcTo(x, y + h, x, y, q); g.arcTo(x, y, x + w, y, q); g.closePath(); };
    CENTER_NAMES.forEach((name, i) => {
      const x = (i % 4) * 256, y = Math.floor(i / 4) * 160;
      g.save(); round(x + 3, y + 3, 250, 154, 26); g.clip();
      g.fillStyle = '#f7f6f0'; g.fillRect(x, y, 256, 160);
      // 上半分に、青い波のしま
      for (let k = 0; k < 4; k++) { g.strokeStyle = '#26427e'; g.lineWidth = 12 - k * 1.6; g.beginPath(); g.moveTo(x - 6, y + 8 + k * 17); g.quadraticCurveTo(x + 128, y + 40 + k * 17, x + 262, y + 8 + k * 17); g.stroke(); }
      g.restore();
      g.strokeStyle = '#c9c9c2'; g.lineWidth = 4; round(x + 4, y + 4, 248, 152, 25); g.stroke();
      const [small, big] = name.split(' ');
      g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#1d7a52'; g.font = `700 21px ${SANS}`; g.fillText(small, x + 18, y + 116, 46);
      g.font = `900 38px ${SANS}`; g.textAlign = 'center'; g.fillText(big, x + 138, y + 114, 142);
      g.fillStyle = '#d0342c'; g.font = `700 13px ${SANS}`; g.textAlign = 'right'; g.fillText('センター街', x + 240, y + 144);
    });
    // 旗：4枚（128×384）
    const Y = 640, H = 384;
    g.fillStyle = '#e4672a'; g.fillRect(4, Y + 4, 120, H - 8); g.fillStyle = '#fff6e4'; g.font = `600 58px ${MINCHO}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    [...'絵のまち通り'].forEach((c, i) => g.fillText(c, 64, Y + 40 + i * 60));
    for (let k = 0; k < 2; k++) {
      const x = 128 + k * 128;
      g.fillStyle = '#17181c'; g.fillRect(x + 4, Y + 4, 120, H - 8);
      if (k) { for (let q = 0; q < 26; q++) { const a = q * 0.7, d = 8 + q * 1.6; g.fillStyle = ['#e8a0b0', '#f0d8a0', '#d86a7a'][q % 3]; g.beginPath(); g.arc(x + 64 + Math.cos(a) * d * 0.8, Y + 150 + Math.sin(a) * d * 1.6, 7, 0, 7); g.fill(); } } else {   // 尾道水道の夕景
        const s = g.createLinearGradient(0, Y + 14, 0, Y + 290); s.addColorStop(0, '#5e86b4'); s.addColorStop(0.5, '#e2b98a'); s.addColorStop(0.56, '#3f6076'); s.addColorStop(1, '#1f3442'); g.fillStyle = s; g.fillRect(x + 12, Y + 14, 104, 276);
        g.fillStyle = '#2a3b3a'; g.beginPath(); g.moveTo(x + 12, Y + 172); g.quadraticCurveTo(x + 40, Y + 130, x + 74, Y + 158); g.quadraticCurveTo(x + 100, Y + 142, x + 116, Y + 172); g.fill();
      }
      dotted(g, '尾道通り', x + 64, Y + 334, 27, '#f2efe6');
    }
    g.save(); g.beginPath(); g.moveTo(388, Y + 4); g.lineTo(508, Y + 4); g.lineTo(508, Y + 250); g.lineTo(388, Y + 300); g.closePath(); g.clip();
    g.fillStyle = '#2f86a8'; g.fillRect(384, Y, 128, H); g.fillStyle = '#e8c23c'; g.beginPath(); g.moveTo(384, Y + 200); g.quadraticCurveTo(440, Y + 90, 512, Y + 150); g.lineTo(512, Y + 310); g.lineTo(384, Y + 310); g.fill();
    g.fillStyle = '#7fb45a'; g.beginPath(); g.moveTo(384, Y + 250); g.quadraticCurveTo(450, Y + 180, 512, Y + 240); g.lineTo(512, Y + 310); g.lineTo(384, Y + 310); g.fill(); g.restore();
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const e = 2 / S;
  return {
    tex,
    sign: (i) => { const k = i % 16, u = (k % 4) / 4, v = 1 - Math.floor(k / 4) * 160 / S; return [u + e, v - 160 / S + e, u + 0.25 - e, v - e]; },
    flag: (k) => [k / 8 + e, k === 3 ? (S - 640 - 306) / S : e, (k + 1) / 8 - e, 384 / S - e],
  };
}

/** 天井を1本の通りにかける。W は中心から軒まで、s は 2m ごとの点 */
export function arcadeRoof(out, s, W, L, terrainY, lean = 0) {
  const { roof, sky, ribs, tubes, cones, globes, lampAt } = out, eave = L.eave ?? 7;
  const C = new THREE.Color(L.ceil), S = new THREE.Color(L.sky), UP = [0, 1, 0];
  const beam = '#' + C.clone().multiplyScalar(0.62).getHexString();
  let run = 0;
  for (let i = 0; i < s.length - 1; i++) {
    const a = s[i], b = s[i + 1], ya = terrainY(a.x, a.z) + eave, yb = terrainY(b.x, b.z) + eave, ym = (ya + yb) / 2;
    const na = [-Math.sin(a.angle), Math.cos(a.angle)], nb = [-Math.sin(b.angle), Math.cos(b.angle)];
    const len = Math.hypot(b.x - a.x, b.z - a.z), mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, u0 = run / 2, u1 = (run + len) / 2, slope = Math.atan2(yb - ya, len);
    run += len;
    const long = (o, y, sy, sz, color) => ribs.push({ x: mx + na[0] * o, y: ym + y, z: mz + na[1] * o, sx: len + 0.06, sy, sz, ry: -a.angle, rz: slope, color });
    if (lean) {
      // 駅前：歩道にかかる片屋根。店の側が高く、車道の側へ少し下がる
      const P = (q, n, y, t) => [q.x + n[0] * W * t * lean, y + 0.18 * t, q.z + n[1] * W * t * lean];
      roof.quad([P(a, na, ya, -1), P(a, na, ya, 1), P(b, nb, yb, 1), P(b, nb, yb, -1)], [[0, -1, 0], [0, -1, 0], [0, -1, 0], [0, -1, 0]], C, [u0, 0, u0, 3, u1, 3, u1, 0]);
      for (const t of [-1, -0.33, 0.33, 1]) long(W * t * lean, 0.18 * t - 0.07, 0.12, 0.07, L.frame);
      long(-W * lean, -0.12, 0.34, 0.05, '#dcc6ba');
      ribs.push({ x: a.x, y: ya - 0.1, z: a.z, sx: 0.09, sy: 0.16, sz: W * 2, ry: -a.angle, color: L.frame });
      if (i % 3 === 1) tubes.push({ x: mx, y: ym - 0.2, z: mz, sx: 1.2, sy: 0.05, sz: 0.09, ry: -a.angle });
      continue;
    }
    const P = (q, n, y, t, h, sd) => [q.x + n[0] * W * t * sd, y + h, q.z + n[1] * W * t * sd];
    for (const sd of [-1, 1]) {
      for (let k = 0; k < COVE.length - 1; k++) {
        const [t0, h0] = COVE[k], [t1, h1] = COVE[k + 1];
        // 内がわ（下）を向くなめらかな法線：前後の点の傾きから
        const nrm = (j, n) => { const p = COVE[Math.max(0, j - 1)], q = COVE[Math.min(COVE.length - 1, j + 1)], dt = (q[0] - p[0]) * W, dh = q[1] - p[1], l = Math.hypot(dt, dh); return [-n[0] * sd * dh / l, dt / l, -n[1] * sd * dh / l]; };
        roof.quad([P(a, na, ya, t0, h0, sd), P(a, na, ya, t1, h1, sd), P(b, nb, yb, t1, h1, sd), P(b, nb, yb, t0, h0, sd)], [nrm(k, na), nrm(k + 1, na), nrm(k + 1, nb), nrm(k, nb)], C, [u0, k * 0.4, u0, k * 0.4 + 0.4, u1, k * 0.4 + 0.4, u1, k * 0.4]);
      }
      const inward = [-na[0] * sd, 0, -na[1] * sd];
      roof.quad([P(a, na, ya, SKY, 1.06, sd), P(a, na, ya, SKY, CURB, sd), P(b, nb, yb, SKY, CURB, sd), P(b, nb, yb, SKY, 1.06, sd)], [inward, inward, inward, inward], C, [u0, 0, u0, 0.2, u1, 0.2, u1, 0]);
      sky.quad([P(a, na, ya, SKY, CURB, sd), P(a, na, ya, 0, RIDGE, sd), P(b, nb, yb, 0, RIDGE, sd), P(b, nb, yb, SKY, CURB, sd)], [UP, UP, UP, UP], S, [u0, 0, u0, 1, u1, 1, u1, 0]);
      const half = W * SKY, rise = RIDGE - CURB, tilt = Math.atan2(rise, half);
      ribs.push({ x: a.x + na[0] * half / 2 * sd, y: ya + (CURB + RIDGE) / 2 - 0.05, z: a.z + na[1] * half / 2 * sd, sx: 0.07, sy: 0.1, sz: Math.hypot(half, rise), ry: -a.angle, rx: sd * tilt, color: L.frame });
      long(half * sd, CURB - 0.02, 0.1, 0.08, L.frame);
      long(half * 0.5 * sd, (CURB + RIDGE) / 2 - 0.05, 0.05, 0.05, L.frame);
      long(W * sd, -0.05, 0.2, 0.14, beam);
      if (L.lamp === 'tube' && i % 2 === 0) tubes.push({ x: mx + na[0] * W * 0.5 * sd, y: ym + 0.98, z: mz + na[1] * W * 0.5 * sd, sx: 1.4, sy: 0.05, sz: 0.1, ry: -a.angle });
    }
    long(0, RIDGE - 0.05, 0.08, 0.06, L.frame);
    if (L.tie && i % 2 === 0) {   // 中商店街：明かり取りの下の、細い弓形のはり
      for (let k = 0; k < 6; k++) { const t0 = -1 + k / 3, t1 = t0 + 1 / 3, f = (t) => 0.42 * (1 - t * t), dz = SKY * W / 3, dh = f(t1) - f(t0); ribs.push({ x: a.x + na[0] * SKY * W * (t0 + t1) / 2, y: ya + 0.98 + (f(t0) + f(t1)) / 2, z: a.z + na[1] * SKY * W * (t0 + t1) / 2, sx: 0.05, sy: 0.05, sz: Math.hypot(dz, dh) + 0.02, ry: -a.angle, rx: -Math.atan2(dh, dz), color: L.frame }); }
    }
    if (i % 4 === 1) {
      lampAt.push([a.x, ya + { cone: 0.65, globe: 0.45, tube: 0.8, lantern: 0.9 }[L.lamp], a.z]);
      const hang = (o, y) => ribs.push({ x: a.x + na[0] * o, y: ya + (y + CURB) / 2 + 0.1, z: a.z + na[1] * o, sx: 0.025, sy: CURB - y + 0.1, sz: 0.025, color: '#55524c' });
      if (L.lamp === 'cone') { cones.push({ x: a.x, y: ya + 0.72, z: a.z }); hang(0, 0.85); }
      if (L.lamp === 'globe') for (const o of [-0.55, 0.55]) { globes.push({ x: a.x + na[0] * o, y: ya + 0.45, z: a.z + na[1] * o, sx: 0.34, sy: 0.34, sz: 0.34 }); hang(o, 0.6); }
    }
  }
}

/** 門のふち（横 -1〜1 → 高さの割合）と、描く中身 */
const GATES = {
  ekimae: { w: 6.6, h: 1.5, y: 4.5, side: '#e6bfb4', top: () => 1, draw(g, w, h) {
    g.fillStyle = '#efcdc2'; g.fillRect(0, 0, w, h);
    g.save(); g.beginPath(); g.moveTo(70, h * 0.56); g.quadraticCurveTo(w * 0.5, -h * 0.36, w - 40, h * 0.5); g.quadraticCurveTo(w * 0.5, h * 1.42, 70, h * 0.56); g.clip();
    g.fillStyle = '#fbf6ec'; g.fillRect(0, 0, w, h); g.fillStyle = '#eec25a'; g.beginPath(); g.ellipse(190, 190, 150, 70, 0, 0, 7); g.fill();
    g.fillStyle = '#f0a23c'; g.beginPath(); g.arc(790, 150, 46, Math.PI, 0); g.fill(); g.fillStyle = '#7f97c4'; for (let k = 0; k < 4; k++) g.fillRect(690, 156 + k * 14, 330, 5);
    g.fillStyle = '#e98f86'; g.beginPath(); g.arc(560, 262, 62, 0, 7); g.fill(); g.restore();
    // 三重塔の影絵
    g.fillStyle = '#1e7a4c'; for (let k = 0; k < 3; k++) { const y = 64 + k * 52, s = 40 + k * 13; g.beginPath(); g.moveTo(214 - s - 16, y + 26); g.quadraticCurveTo(214 - s * 0.4, y + 16, 214 - 14, y); g.lineTo(214 + 14, y); g.quadraticCurveTo(214 + s * 0.4, y + 16, 214 + s + 16, y + 26); g.fill(); g.fillRect(214 - s * 0.55, y + 24, s * 1.1, 28); } g.fillRect(211, 14, 6, 54);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#c23a3a'; g.font = `700 27px ${SANS}`; [...'ようきんさったのお'].forEach((c, i) => { const x = 318 + i * 40; g.beginPath(); g.arc(x, 66 - Math.sin(i / 8 * Math.PI) * 16, 18, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillText(c, x, 67 - Math.sin(i / 8 * Math.PI) * 16); g.fillStyle = '#c23a3a'; });
    g.fillStyle = '#a2262e'; g.font = `900 86px ${SANS}`; g.fillText('おのみち', 480, 142); g.font = `700 30px ${SANS}`; g.fillText('駅前商店街', 380, 212);
  } },
  hondori: { w: 8.6, h: 2.3, y: 6.75, side: '#d9dcd8', top: (t) => 0.72 + 0.28 * (1 - Math.abs(t)), draw(g, w, h) { panels(g, w, h, '#f1f2ee'); g.fillStyle = '#8fb8a4'; g.fillRect(0, h - 9, w, 9); dotted(g, '尾道本通り', w / 2, h * 0.6, 118, '#23262a'); } },
  center: { w: 8.8, h: 2.35, y: 6.7, side: '#e4d9d2', top: (t) => 0.62 + 0.38 * Math.max(0, Math.cos(Math.min(1, Math.abs(t) / 0.86) * Math.PI) * 0.5 + 0.5), draw(g, w, h, top) {
    g.fillStyle = '#f4f3ee'; g.fillRect(0, 0, w, h);
    ['#e39aa6', '#e2713a', '#edbd3a'].forEach((c, k) => { g.strokeStyle = c; g.lineWidth = 21; g.beginPath(); for (let i = 0; i <= 60; i++) { const y = h * (1 - top(i / 30 - 1)) + 12 + k * 21; i ? g.lineTo(i / 60 * w, y) : g.moveTo(0, y); } g.stroke(); });
    g.fillStyle = '#8d8f94'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 25px ${SANS}`; g.fillText('ほほえみのショッピング', w / 2, h * 0.44);
    g.fillStyle = '#3d357c'; g.font = `900 92px ${SANS}`; g.fillText('センター街', w / 2, h * 0.71); g.fillStyle = 'rgba(110,70,30,0.35)'; g.fillRect(0, h - 5, w, 5);
  } },
  enomachi: { w: 8.8, h: 2.35, y: 6.75, side: '#dcdcd6', top: (t) => 0.58 + 0.42 * (1 - Math.abs(t)), draw(g, w, h) {
    panels(g, w, h, '#f3f3ee');
    for (const x of [30, w - 300]) { g.fillStyle = '#e58a3c'; g.fillRect(x, h * 0.66, 270, 10); g.fillStyle = '#58b3a4'; g.fillRect(x, h * 0.74, 270, 10); }
    g.fillStyle = '#e2a03a'; g.beginPath(); g.arc(w / 2 - 74, h * 0.36, 30, 0, 7); g.fill(); g.fillRect(w / 2 - 96, h * 0.44, 44, 16); g.fillStyle = '#58b3a4'; g.beginPath(); g.moveTo(w / 2, h * 0.2); g.lineTo(w / 2 + 38, h * 0.5); g.lineTo(w / 2 - 38, h * 0.5); g.fill(); g.fillStyle = '#e2a03a'; g.fillRect(w / 2 + 46, h * 0.25, 26, 64); g.fillRect(w / 2 + 78, h * 0.25, 20, 64); g.fillRect(w / 2 + 46, h * 0.36, 50, 14);
    g.fillStyle = '#3c8f86'; g.font = `600 62px ${SANS}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('尾道絵のまち通り', w / 2, h * 0.73, 400);
  } },
  onomichi: { w: 8.6, h: 2.1, y: 6.8, side: '#caccca', top: () => 1, draw(g, w, h) { panels(g, w, h, '#eceeed'); g.fillStyle = '#33393c'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 12, w, 12); dotted(g, '尾道通り', w / 2, h * 0.47, 128, '#17191b'); g.fillStyle = '#3a3e40'; g.font = `700 26px ${SANS}`; g.fillText('旧 本 陣 ・ 石 畳 地 区', w / 2, h * 0.84); } },
};
function panels(g, w, h, bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(70,74,72,0.16)'; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 2, h); }
const gateMats = {};

/** 通りの入口の門。外（face の向き）から読める。裏は無地 */
export function arcadeGate(town, kind, x, y, z, face) {
  const G = GATES[kind], pts = [];
  for (let i = 0; i <= 28; i++) pts.push(new THREE.Vector2((i / 28 - 0.5) * G.w, (G.top(i / 14 - 1) - 0.5) * G.h));
  const shape = new THREE.Shape([new THREE.Vector2(-G.w / 2, -G.h / 2), new THREE.Vector2(G.w / 2, -G.h / 2), ...pts.reverse()]);
  if (!gateMats[kind]) {
    const map = canvasTexture(1024, Math.round(1024 * G.h / G.w / 8) * 8, (g, w, h) => { g.save(); g.scale(1, h / 256); G.draw(g, w, 256, G.top); g.restore(); });
    map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
    gateMats[kind] = litMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12 });
  }
  town.specialSignMats.push(gateMats[kind]);
  const front = new THREE.ShapeGeometry(shape), p = front.attributes.position, uv = front.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / G.w + 0.5, p.getY(i) / G.h + 0.5);
  const g = new THREE.Group(), m = new THREE.Mesh(front, gateMats[kind]), body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.34, bevelEnabled: false }), lam(new THREE.Color(G.side).getHex()));
  m.position.z = 0.36; body.castShadow = true;
  g.add(m, body);
  g.position.set(x, y + G.y + G.h / 2, z); g.rotation.y = face;
  town.group.add(g);
}

/** 芙美子通りの入口に下がる、「古寺めぐり入口」の案内板と時計 */
export function templeBoard(town, x, y, z, ry) {
  const map = canvasTexture(1024, 200, (g, w, h) => {
    g.fillStyle = '#23262e'; g.fillRect(0, 0, w, h); g.strokeStyle = '#8a8578'; g.lineWidth = 6; g.strokeRect(5, 5, w - 10, h - 10);
    g.fillStyle = '#f2ede0'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 62px ${MINCHO}`; g.fillText('古寺めぐり入口', 218, 74, 360); g.fillText('千光寺公園登山口', 806, 74, 380);
    g.font = `600 24px ${SANS}`; g.fillText('OLD TEMPLES', 218, 144); g.fillText('SENKOJI PARK', 806, 144);
    g.beginPath(); g.arc(w / 2, h / 2, 84, 0, 7); g.fillStyle = '#f7f6f0'; g.fill(); g.strokeStyle = '#2a2a2a'; g.lineWidth = 8; g.stroke();
    for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; g.lineWidth = k % 3 ? 3 : 7; g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * 64, h / 2 + Math.sin(a) * 64); g.lineTo(w / 2 + Math.cos(a) * 76, h / 2 + Math.sin(a) * 76); g.stroke(); }
    g.lineWidth = 9; g.beginPath(); g.moveTo(w / 2 - 34, h / 2 - 20); g.lineTo(w / 2, h / 2); g.stroke(); g.lineWidth = 6; g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(w / 2 + 34, h / 2 - 48); g.stroke();
  });
  const mat = litMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.2 }), dark = lam(0x2a2c30);
  town.specialSignMats.push(mat);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.9, 0.14), [dark, dark, dark, dark, mat, mat]));
  for (const u of [-1.9, 1.9]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.7, 0.04), dark); r.position.set(u, 1.25, 0); g.add(r); }
  g.position.set(x, y, z); g.rotation.y = ry;
  town.group.add(g);
}

const part = (g, mat, w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
/** 大和湯：もと銭湯のカフェ。灰茶のモルタルの2階建て、入口の上の半円アーチに白い札の「大和湯」、水色の窓と、男・女の扉 */
export function bathFront(town, g) {
  const wall = skin('plaster', { color: 0xab9c84 }), trim = lam(0xb5a690), dark = lam(0x7e7162), blue = lam(0xa9c8cc), pale = lam(0xc3dcdc);
  const glass = litMaterial({ color: 0x3c484c, emissive: 0x6a4a26, emissiveIntensity: 0.12 });
  town.specialSignMats.push(glass);
  part(g, wall, 6.36, 7.0, 0.16, 0, 3.5, 0.05);
  part(g, dark, 6.4, 0.5, 0.26, 0, 0.25, 0.08); part(g, trim, 6.4, 0.12, 0.3, 0, 3.92, 0.08); part(g, trim, 6.4, 0.16, 0.36, 0, 6.85, 0.08);
  for (const x of [-3.05, 3.05]) part(g, trim, 0.26, 6.9, 0.24, x, 3.45, 0.1);
  const win = (x, y, w, h, nx, ny) => {
    part(g, glass, w, h, 0.05, x, y, 0.14); part(g, trim, w + 0.24, 0.1, 0.2, x, y - h / 2 - 0.07, 0.16);
    for (let k = 0; k <= nx; k++) part(g, blue, 0.05, h, 0.06, x - w / 2 + (w * k) / nx, y, 0.17);
    for (let k = 0; k <= ny; k++) part(g, blue, w + 0.05, 0.05, 0.06, x, y - h / 2 + (h * k) / ny, 0.17);
  };
  for (const x of [-2.3, 2.3]) win(x, 1.95, 1.12, 1.9, 4, 5);
  for (const x of [-2.4, -1.2, 0, 1.2, 2.4]) win(x, 5.35, 0.78, 1.5, 2, 4);
  // 入口：両わきの柱と、半円のアーチ
  for (const x of [-1.42, 1.42]) part(g, trim, 0.22, 2.75, 0.3, x, 1.38, 0.14);
  const arch = new THREE.Shape(); arch.absarc(0, 0, 1.6, 0, Math.PI, false); arch.absarc(0, 0, 1.36, Math.PI, 0, true);
  const am = new THREE.Mesh(new THREE.ExtrudeGeometry(arch, { depth: 0.24, bevelEnabled: false, curveSegments: 20 }), trim); am.position.set(0, 2.72, 0.08); am.scale.y = 0.72; g.add(am);
  part(g, trim, 3.2, 0.14, 0.32, 0, 2.72, 0.14);
  for (const [i, c] of [...'大和湯'].entries()) {
    const f = litMaterial({ map: labelTexture(c, { w: 128, h: 128, size: 104, bg: '#f2f0e8', fg: '#1c1a18' }) }), side = lam(0xdedbd0);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.06), [side, side, side, side, f, side]); m.position.set((i - 1) * 0.6, 3.14, 0.17); g.add(m);
  }
  part(g, dark, 2.6, 2.6, 0.05, 0, 1.3, 0.12);
  for (const [x, c] of [[-0.78, '女'], [0.78, '男']]) {
    part(g, pale, 1.0, 2.1, 0.07, x, 1.05, 0.17);
    for (const q of [-0.23, 0.23]) { part(g, glass, 0.36, 0.62, 0.02, x + q, 1.42, 0.21); part(g, blue, 0.16, 0.7, 0.02, x + q - 0.1, 0.5, 0.21); part(g, blue, 0.16, 0.7, 0.02, x + q + 0.1, 0.5, 0.21); }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.28), litMaterial({ map: labelTexture(c, { w: 192, h: 60, size: 48, bg: '#4a4038', fg: '#c8302a' }) })); m.position.set(x, 1.885, 0.272); g.add(m); part(g, dark, 0.9, 0.28, 0.07, x, 1.885, 0.235);
    win(x, 2.37, 0.96, 0.44, 5, 2);
  }
  part(g, lam(0x8e7656), 0.5, 2.1, 0.06, 0, 1.05, 0.16);
  part(g, trim, 3.4, 0.14, 0.5, 0, 0.07, 0.36);
  // 店先：水色の台と、古いドラム缶
  for (const sd of [-1, 1]) {
    part(g, blue, 1.05, 0.06, 0.42, sd * 2.35, 0.72, 0.5); part(g, blue, 1.0, 0.05, 0.36, sd * 2.35, 0.3, 0.5);
    for (const q of [-0.46, 0.46]) part(g, blue, 0.07, 0.72, 0.38, sd * 2.35 + q, 0.36, 0.5);
    const can = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.62, 16), lam(0x6f684f)); can.position.set(sd * 1.6, 0.31, 0.5); g.add(can);
    for (const y of [0.2, 0.42]) { const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.014, 5, 18), lam(0x57513e)); hoop.rotation.x = Math.PI / 2; hoop.position.set(sd * 1.6, y, 0.5); g.add(hoop); }
  }
}

/** 吉備津彦神社（一宮神社）の御旅所：木の格子戸に、しめ縄と紙垂。奥に金の神輿 */
export function otabisho(town, g) {
  const wood = lam(0xa9763f), old = lam(0x6e4a2a), back = litMaterial({ color: 0x2a1c12, emissive: 0x5a3414, emissiveIntensity: 0.25 }), gold = litMaterial({ color: 0xc99a3a, emissive: 0x6a4410, emissiveIntensity: 0.25 }), straw = lam(0xc9ab62), white = lam(0xf6f4ec);
  town.specialSignMats.push(back, gold);
  part(g, back, 5.6, 2.9, 0.04, 0, 1.5, 0.03);
  // 神輿：黒い台、かつぎ棒、金の胴、そりのある屋根、てっぺんの鳳凰、赤い房
  const black = lam(0x1c1a1c), red = lam(0xb8242a);
  part(g, old, 2.0, 0.42, 0.1, 0, 0.36, 0.1); part(g, black, 1.2, 0.2, 0.12, 0, 0.72, 0.12); for (const y of [0.66, 0.78]) part(g, black, 2.0, 0.05, 0.05, 0, y, 0.17);
  part(g, gold, 0.72, 0.52, 0.1, 0, 1.08, 0.11); part(g, black, 0.5, 0.36, 0.02, 0, 1.08, 0.165); for (const x of [-0.12, 0.12]) part(g, gold, 0.2, 0.32, 0.02, x, 1.08, 0.175);
  for (const x of [-0.44, 0.44]) { part(g, gold, 0.05, 0.56, 0.06, x, 1.08, 0.14); part(g, red, 0.06, 0.3, 0.04, x * 1.42, 1.18, 0.16); }
  const rf = new THREE.Shape(); rf.moveTo(-0.8, 0); rf.quadraticCurveTo(-0.3, 0.1, -0.12, 0.42); rf.lineTo(0.12, 0.42); rf.quadraticCurveTo(0.3, 0.1, 0.8, 0); rf.lineTo(0.72, -0.07); rf.lineTo(-0.72, -0.07);
  const rm = new THREE.Mesh(new THREE.ExtrudeGeometry(rf, { depth: 0.1, bevelEnabled: false, curveSegments: 10 }), black); rm.position.set(0, 1.44, 0.08); g.add(rm);
  part(g, gold, 1.5, 0.05, 0.13, 0, 1.4, 0.12); part(g, gold, 0.3, 0.06, 0.12, 0, 1.88, 0.13); part(g, gold, 0.05, 0.2, 0.05, 0, 1.99, 0.13);
  for (const sd of [-1, 1]) { const w = part(g, gold, 0.26, 0.05, 0.03, sd * 0.11, 2.12, 0.13); w.rotation.z = sd * 0.7; }
  for (const x of [-2.75, -1.1, 1.1, 2.75]) part(g, wood, 0.18, 3.0, 0.2, x, 1.5, 0.16);
  part(g, wood, 5.9, 0.24, 0.3, 0, 2.92, 0.18); part(g, old, 5.8, 0.16, 0.26, 0, 0.08, 0.18);
  for (const sd of [-1, 1]) { for (let k = 1; k < 8; k++) part(g, wood, 0.045, 2.6, 0.05, sd * (1.1 + k * 0.206), 1.45, 0.14); for (const y of [0.75, 1.5, 2.25]) part(g, wood, 1.6, 0.05, 0.05, sd * 1.92, y, 0.14); }
  // 小さな屋根
  for (const sd of [-1, 1]) { const m = part(g, old, 3.3, 0.12, 0.9, sd * 1.55, 3.62, 0.4); m.rotation.z = -sd * 0.3; }
  const curve = new THREE.CatmullRomCurve3([-2.7, -1.35, 0, 1.35, 2.7].map((x, i) => new THREE.Vector3(x, 2.72 - [0, 0.12, 0.16, 0.12, 0][i], 0.36)));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.07, 7), straw));
  for (const x of [-1.9, -0.65, 0.65, 1.9]) for (let k = 0; k < 3; k++) part(g, white, 0.11, 0.17, 0.012, x + (k % 2 ? 0.05 : -0.02), 2.44 - k * 0.14, 0.37);
  for (const x of [-1.3, 0, 1.3]) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.36, 10), straw); t.position.set(x, 2.36, 0.37); g.add(t); }
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.34), litMaterial({ map: labelTexture('一宮神社 御旅所', { w: 512, h: 104, size: 58, bg: '#8a5a2c', fg: '#1c120a' }) })); plate.position.set(0, 2.93, 0.34); g.add(plate);
}
