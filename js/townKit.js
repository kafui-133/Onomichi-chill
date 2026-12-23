// 町づくりの小道具：看板の文字テクスチャ、四角形のまとめ描き、箱の InstancedMesh
import * as THREE from 'three';
import { litMaterial, skin } from './lookMaterials.js';
import { canvasTexture } from './util.js';
import { ONOMICHI } from './look.js';

export const lam = (color, opts = {}) => litMaterial({ color, ...opts });

// 架空の屋号（実在の店名は使わない）
// 屋号は店の中の絵（buildShopInteriorAtlas の番号）ごとにまとめ、看板と棚の品物が食いちがわないようにする
const SHOP_BY_KIND = [
  ['八百屋 みかん', '青果 はっさく', '果物 せとか', '青果 浜通り', '八百屋 ねぎ坊'],
  ['雑貨 しまなみ', '手ぬぐい 凪', 'みやげ 坂の町', '贈りもの 灯', '雑貨 ことり'],
  ['古本 坂道書房', '文具 とんぼ', '本と栞 波止場', '古書 石段堂', '絵本 ねこのみみ'],
  ['洋品店', '呉服 ふじ波', '婦人服 みなと', '洋装 すみれ', '仕立て 浜風'],
  ['茶舗 一服', '乾物 いりこ屋', '海苔と茶 瀬戸', '茶と昆布 まる福'],
  ['帆布 いかり', '帆布かばん', 'かばん 帆柱', '鞄 舟大工町'],
  ['甘味処 猫の手', '駄菓子 ぽんせん', '飴屋 からころ', '菓子 ひなた', '駄菓子 すずめ'],
  ['金物 かなめ', '荒物 川口', '鍋と包丁 鉄平', '金物 やまと'],
  ['パン 潮風', 'ベーカリー こむぎ', 'パン屋 あさなぎ', 'パン工房 麦の穂'],
  ['中華そば 坂の上', '尾道ラーメン 汐', '食堂 渡し場', 'お好み焼き てっぱん', 'うどん しおさい'],
  ['珈琲 汽笛', '喫茶 渡し舟', '喫茶 ロープウェイ', '珈琲 三日月'],
  ['練り物 ちくわ', '干物 浜田', '鮮魚 大漁', '蒲鉾 なみのはな'],
  // 閉まっている店だけに出す屋号
  ['時計店', '写真館 灯', '銭湯 波の湯', 'レコード 灯台', '薬局', '花屋 はっさく', '酒店 灘', '理髪 さざなみ', '畳店 中川', '電器 ひかり'],
];
const SHOP_NAMES = SHOP_BY_KIND.flat();
const SHOP_FIRST = SHOP_BY_KIND.map((_, k) => SHOP_BY_KIND.slice(0, k).flat().length);
const SIGN_STYLES = [
  ['#2b2420', '#f2e6cc'], ['#f4efe4', '#2a2a2a'], ['#1f3b5a', '#f4efe4'], ['#7a2a22', '#f6ead8'],
  ['#e8dcc0', '#5a2a1a'], ['#2f4a3a', '#efe6cf'], ['#c9a050', '#2a1a10'], ['#ffffff', '#b02a20'],
];

/** 看板の文字を1枚のテクスチャにまとめる（1回の描画で全部の看板を描ける） */
export function buildSignAtlas() {
  const cols = 4, rows = 16, cw = 256, ch = 64;
  const tex = canvasTexture(cols * cw, rows * ch, (g) => {
    for (let i = 0; i < cols * rows; i++) {
      const name = SHOP_NAMES[i % SHOP_NAMES.length];
      const [bg, fg] = SIGN_STYLES[(i * 7 + Math.floor(i / SHOP_NAMES.length)) % SIGN_STYLES.length];
      const x = (i % cols) * cw, y = Math.floor(i / cols) * ch;
      g.fillStyle = bg;
      g.fillRect(x, y, cw, ch);
      g.strokeStyle = fg;
      g.globalAlpha = 0.35;
      g.strokeRect(x + 4, y + 4, cw - 8, ch - 8);
      g.globalAlpha = 1;
      g.fillStyle = fg;
      g.font = '600 30px "Shippori Mincho", "Hiragino Mincho ProN", "Yu Mincho", serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(name, x + cw / 2, y + ch / 2 + 2, cw - 20);
    }
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const uv = (i) => {
    const c = i % (cols * rows);
    const u0 = (c % cols) / cols, v1 = 1 - Math.floor(c / cols) / rows;
    return [u0 + 0.002, v1 - 1 / rows + 0.004, u0 + 1 / cols - 0.002, v1 - 0.004];
  };
  // of(店の中の絵の番号, 何番め)：その店に合う屋号。-1（閉まっている店）は、どの屋号でも
  return { tex, uv, of: (kind, i) => uv(kind < 0 ? i % SHOP_NAMES.length : SHOP_FIRST[kind] + (i % SHOP_BY_KIND[kind].length)) };
}

// 昭和の商店街の看板（架空の屋号）。横長の吊り看板と、縦長の電飾看板・のぼり
const RETRO_PLATES = [
  '婦人服 みなと洋品店', '青果 みかんや', '駄菓子 マルミ玩具', 'ふじ屋呉服店', '雑貨 しまなみ堂', '肉の大和',
  'かもめ理容', '帆布 いかり屋', '潮風薬局', 'たちばな履物店', '汐見食堂', '岡田金物店', 'まるやま茶舗',
  '二葉写真館', 'はっさく文具', '浜田鮮魚店',
];
const PLATE_STYLES = [
  ['#f2cf2a', '#1e1a16', '#1e1a16'], ['#2f7a48', '#f6f2e6', '#f6f2e6'], ['#f6f2e8', '#c8262a', '#c8262a'],
  ['#b8282a', '#f6f0e2', '#f6f0e2'], ['#efe6c8', '#2a5a3a', '#2a5a3a'], ['#1f3f6a', '#f4efe4', '#f4efe4'],
];
const RETRO_VERTICAL = ['ヤマト靴', '麻雀', '雑貨', '理容', 'たばこ', 'くすり', '時計', '青果', '古本', '洋品', 'パーマ', '呉服', '甘味', '金物', '帆布', '茶'];
// 店の中の絵の番号 → 合う看板の番号（横長・縦長）
const PLATE_OF = [[1], [4], [14], [0, 3], [12], [7], [2], [11], null, [10], null, [15]];
const VERTICAL_OF = [[7], [2], [8], [9, 11], [15], [14], [12], [13]];
const suited = (map, kind, i) => { const a = map[kind]; return a ? a[i % a.length] : i % 16; };
const VERTICAL_STYLES = [['#efe0aa', '#c8202a'], ['#f6f4ee', '#2a7a42'], ['#f2cf2a', '#c8202a'], ['#f6f4ee', '#1f3f6a'], ['#e8a8b0', '#7a1a2a'], ['#2a5a8a', '#f6f2e6']];

/** 横長の吊り看板（16種）と縦長の看板（16種）を1枚にまとめる。上半分が横長、下半分が縦長 */
export function buildRetroSignAtlas() {
  const W = 1024, H = 1024;
  const tex = canvasTexture(W, H, (g) => {
    const font = (px) => `700 ${px}px "Hiragino Sans", "Noto Sans JP", "Yu Gothic", sans-serif`;
    // 横長：4列×8段（256×64）
    RETRO_PLATES.forEach((name, i) => {
      const x = (i % 4) * 256, y = Math.floor(i / 4) * 64;
      const [bg, fg, edge] = PLATE_STYLES[i % PLATE_STYLES.length];
      g.fillStyle = bg; g.fillRect(x, y, 256, 64);
      g.strokeStyle = edge; g.lineWidth = 3; g.strokeRect(x + 4, y + 4, 248, 56);
      const [small, big] = name.includes(' ') ? name.split(' ') : ['', name];
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      if (small) { g.font = font(13); g.fillText(small, x + 128, y + 17, 230); }
      g.font = font(small ? 28 : 32); g.fillText(big, x + 128, y + (small ? 40 : 33), 232);
      // 古びた汚れ
      g.fillStyle = 'rgba(90,60,30,0.12)'; g.fillRect(x, y + 50, 256, 14);
    });
    // 縦長：16列（64×512）を下半分に
    RETRO_VERTICAL.forEach((name, i) => {
      const x = i * 64, y = 512;
      const [bg, fg] = VERTICAL_STYLES[i % VERTICAL_STYLES.length];
      g.fillStyle = bg; g.fillRect(x, y, 64, 512);
      g.strokeStyle = 'rgba(40,30,20,0.6)'; g.lineWidth = 3; g.strokeRect(x + 3, y + 3, 58, 506);
      const n = [...name].length;
      const size = Math.min(52, 440 / n);
      g.font = font(size); g.textAlign = 'center'; g.textBaseline = 'middle';
      [...name].forEach((ch, k) => {
        const cy = y + 256 + (k - (n - 1) / 2) * size * 1.12;
        g.lineWidth = 4; g.strokeStyle = '#1e1a16'; g.strokeText(ch, x + 32, cy);
        g.fillStyle = fg; g.fillText(ch, x + 32, cy);
      });
    });
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return {
    tex,
    plate: (kind, i) => { const c = suited(PLATE_OF, kind, i); const u0 = (c % 4) / 4, v1 = 1 - Math.floor(c / 4) * 64 / 1024; return [u0 + 0.002, v1 - 64 / 1024 + 0.002, u0 + 0.25 - 0.002, v1 - 0.002]; },
    vertical: (kind, i) => { const c = suited(VERTICAL_OF, kind, i); const u0 = c / 16; return [u0 + 0.002, 0.002, u0 + 1 / 16 - 0.002, 0.5 - 0.002]; },
  };
}

/** 1枚の看板・掲示用テクスチャ（大きな文字） */
export function labelTexture(text, { w = 512, h = 128, bg = '#2a2420', fg = '#f2e8d2', size = 64, vertical = false } = {}) {
  const tex = canvasTexture(w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = fg;
    g.font = `600 ${size}px "Shippori Mincho", "Hiragino Mincho ProN", "Yu Mincho", serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (vertical) {
      [...text].forEach((ch, i, arr) => g.fillText(ch, w / 2, h / 2 + (i - (arr.length - 1) / 2) * size * 1.05));
    } else {
      g.fillText(text, w / 2, h / 2 + size * 0.05, w - 24);
    }
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/** たくさんの四角形を1つのジオメトリにまとめる */
export class QuadBatch {
  constructor() { this.pos = []; this.uv = []; this.col = []; this.idx = []; }
  /** 法線が ±z または ±x を向く縦の四角形 */
  add(cx, cy, cz, w, h, facing, uv = [0, 0, 1, 1], color = [1, 1, 1]) {
    const n = this.pos.length / 3;
    const hw = w / 2, hh = h / 2;
    let corners;
    if (facing === 'z+') corners = [[cx - hw, cy - hh, cz], [cx + hw, cy - hh, cz], [cx + hw, cy + hh, cz], [cx - hw, cy + hh, cz]];
    else if (facing === 'z-') corners = [[cx + hw, cy - hh, cz], [cx - hw, cy - hh, cz], [cx - hw, cy + hh, cz], [cx + hw, cy + hh, cz]];
    else if (facing === 'x+') corners = [[cx, cy - hh, cz + hw], [cx, cy - hh, cz - hw], [cx, cy + hh, cz - hw], [cx, cy + hh, cz + hw]];
    else corners = [[cx, cy - hh, cz - hw], [cx, cy - hh, cz + hw], [cx, cy + hh, cz + hw], [cx, cy + hh, cz - hw]];
    corners.forEach((p) => { this.pos.push(...p); this.col.push(...color); });
    const [u0, v0, u1, v1] = uv;
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    this.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  /** 任意の向きの縦の四角形。r=(rx,rz) は横方向の単位ベクトル（法線は r×上） */
  addOriented(cx, cy, cz, rx, rz, w, h, uv = [0, 0, 1, 1], color = [1, 1, 1]) {
    const n = this.pos.length / 3;
    const hw = w / 2, hh = h / 2;
    [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].forEach(([a, b]) => {
      this.pos.push(cx + rx * a, cy + b, cz + rz * a);
      this.col.push(...color);
    });
    const [u0, v0, u1, v1] = uv;
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    this.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

/** 箱をまとめて InstancedMesh にする */
export function instancedBoxes(list, mat, { cast = true, receive = true, geo } = {}) {
  const mesh = new THREE.InstancedMesh(geo || new THREE.BoxGeometry(1, 1, 1), mat, Math.max(1, list.length));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  list.forEach((b, i) => {
    e.set(b.rx || 0, b.ry || 0, b.rz || 0, 'YXZ');
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(b.x, b.y, b.z), q, new THREE.Vector3(b.sx, b.sy, b.sz));
    mesh.setMatrixAt(i, m);
    if (b.color !== undefined) mesh.setColorAt(i, c.set(b.color));
  });
  mesh.count = list.length;
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}


/**
 * 箱を 160m 四方のタイルごとの InstancedMesh に分けて並べる。
 * タイルごとに視野外を描かずに済むので、町全体に散らばるもの（石段・石垣・木・家）に使う。
 */
export function instancedChunks(list, mat, opts = {}, tile = opts.detail ? 100 : 320) {
  const group = new THREE.Group();
  const bins = new Map();
  for (const b of list) {
    const k = Math.floor(b.x / tile) * 100003 + Math.floor(b.z / tile);
    if (!bins.has(k)) bins.set(k, []);
    bins.get(k).push(b);
  }
  for (const items of bins.values()) {
    const mesh = instancedBoxes(items, mat, opts);
    // 小物（opts.detail = 見える距離 m）：まとまりの中心と半径を覚えておき、遠いときは描かない
    if (opts.detail) {
      let cx = 0, cz = 0;
      for (const b of items) { cx += b.x; cz += b.z; }
      cx /= items.length; cz /= items.length;
      let rad = 0;
      for (const b of items) rad = Math.max(rad, Math.hypot(b.x - cx, b.z - cz));
      mesh.userData.detail = { x: cx, z: cz, r: rad, d: opts.detail };
    }
    group.add(mesh);
  }
  return group;
}

// ---------- 窓・壁・店の中の素材 ----------
/**
 * 窓の素材：アルミサッシの引き違い窓を8種類（ガラスに映る空、カーテン、障子、ブラインドなど）描いた1枚の絵を、
 * 窓ごとに位置から選んで貼る。どの窓も板1枚（三角形2つ）のまま。InstancedMesh で使う
 */
let windowMatCache = null;
export function windowMaterial() {
  if (windowMatCache) return windowMatCache;
  const cw = 128, ch = 128;
  const tex = canvasTexture(cw * 4, ch * 2, (g) => {
    let seed = 11;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 8; i++) {
      const x0 = (i % 4) * cw, y0 = Math.floor(i / 4) * ch;
      g.save(); g.beginPath(); g.rect(x0, y0, cw, ch); g.clip(); g.translate(x0, y0);
      // ガラス：上は空の映りこみで明るく、下は部屋の暗さ
      const gr = g.createLinearGradient(0, 0, 0, ch);
      gr.addColorStop(0, '#7f95a6'); gr.addColorStop(0.45, '#4d5d69'); gr.addColorStop(1, '#2c363e');
      g.fillStyle = gr; g.fillRect(0, 0, cw, ch);
      const folds = (x, w, base, dark) => {
        g.fillStyle = base; g.fillRect(x, 8, w, ch - 16);
        for (let k = 0; k < w; k += 7) { g.fillStyle = dark; g.fillRect(x + k, 8, 2.5, ch - 16); }
        const s = g.createLinearGradient(0, 0, 0, 40); s.addColorStop(0, 'rgba(20,24,30,0.5)'); s.addColorStop(1, 'rgba(20,24,30,0)');
        g.fillStyle = s; g.fillRect(x, 8, w, 40);
      };
      if (i === 1) { folds(8, 26, '#b9b19e', 'rgba(60,50,40,0.28)'); folds(94, 26, '#b9b19e', 'rgba(60,50,40,0.28)'); }        // 両わきにまとめたカーテン
      else if (i === 2) folds(8, 54, '#c4c8c6', 'rgba(70,80,90,0.22)');                                                        // 半分だけ引いたレース
      else if (i === 3) { for (let y = 10; y < 78; y += 5) { g.fillStyle = '#b4b6b0'; g.fillRect(8, y, cw - 16, 3.4); } }        // ブラインド
      else if (i === 4) {                                                                                                     // 障子
        g.fillStyle = '#d5cdb6'; g.fillRect(8, 8, cw - 16, ch - 16);
        g.fillStyle = '#8a745a'; for (let x = 8; x < cw; x += 19) g.fillRect(x, 8, 2, ch - 16); for (let y = 8; y < ch; y += 23) g.fillRect(8, y, cw - 16, 2);
        g.fillStyle = 'rgba(60,72,84,0.35)'; g.fillRect(8, 8, cw - 16, ch - 16);
      } else if (i === 5) folds(8, cw - 16, '#8e9c94', 'rgba(40,50,46,0.3)');                                                   // 閉めたカーテン
      else if (i === 6) {                                                                                                     // 窓辺の鉢と、奥の棚
        g.fillStyle = '#39424a'; g.fillRect(70, 40, 44, 78); g.fillStyle = '#566069'; for (let y = 52; y < 112; y += 18) g.fillRect(72, y, 40, 3);
        g.fillStyle = '#8a5236'; g.fillRect(26, 100, 18, 16);
        g.fillStyle = '#4c6b42'; for (let k = 0; k < 14; k++) { g.beginPath(); g.ellipse(35 + (rnd() - 0.5) * 26, 90 + (rnd() - 0.5) * 20, 6, 3, rnd() * 3, 0, 7); g.fill(); }
      }
      // ガラスのななめの映りこみ
      g.fillStyle = 'rgba(214,230,242,0.16)';
      for (const [a, w] of [[14 + rnd() * 20, 16], [74 + rnd() * 14, 9]]) { g.beginPath(); g.moveTo(a + 26, 8); g.lineTo(a + 26 + w, 8); g.lineTo(a + w - 10, ch - 8); g.lineTo(a - 10, ch - 8); g.fill(); }
      // サッシの枠と、まん中の重なり。上の枠の影
      g.fillStyle = 'rgba(10,14,20,0.45)'; g.fillRect(8, 8, cw - 16, 6);
      g.strokeStyle = i % 3 === 1 ? '#6f665a' : '#c9ccca'; g.lineWidth = 8; g.strokeRect(4, 4, cw - 8, ch - 8);
      g.fillStyle = g.strokeStyle; g.fillRect(cw / 2 - 3.5, 6, 7, ch - 12);
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(cw / 2 + 3.5, 8, 2, ch - 16);
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0, ch - 7, cw, 2);
      g.restore();
    }
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const m = lam(0xffffff, { map: tex });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_INSTANCING
        float wh = fract(sin(dot(floor(instanceMatrix[3].xyz * 4.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        vMapUv = (vec2(floor(wh * 4.0), floor(fract(wh * 17.0) * 2.0)) + uv * 0.98 + 0.01) / vec2(4.0, 2.0);
      #endif`);
  };
  windowMatCache = m;
  return m;
}

/** 箱の壁に、実際の大きさ（3m ごと）で壁の絵をくり返す素材。箱を引きのばしても、絵が間のびしない。上の面は無地 */
export function boxWallMaterial(map) {
  if (ONOMICHI) return skin('wall', { color: 0xffffff, map });
  const m = lam(0xffffff, { map });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_INSTANCING
        vec3 bs = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vec2 bj = fract(instanceMatrix[3].xz * 0.37);
        vMapUv = abs(normal.y) > 0.5 ? vec2(0.004) : (abs(normal.x) > 0.5 ? vec2(position.z * bs.z, position.y * bs.y) : vec2(position.x * bs.x, position.y * bs.y)) / 3.0 + bj;
      #endif`);
  };
  return m;
}

/** 草のかたまりの絵（細い葉の束。まわりは透明）。根もとは暗く、葉先は明るい */
export function grassTexture() {
  const t = canvasTexture(256, 128, (g, w, h) => {
    let seed = 5;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    g.clearRect(0, 0, w, h);
    for (let k = 0; k < 90; k++) {
      const x = w * (0.12 + rnd() * 0.76), lean = (x / w - 0.5) * 70 + (rnd() - 0.5) * 46;
      const top = h * (0.04 + rnd() * 0.5 + Math.abs(x / w - 0.5) * 0.5), bw = 2.2 + rnd() * 2.6, v = 150 + rnd() * 95;
      const gr = g.createLinearGradient(0, h, 0, top);
      gr.addColorStop(0, `rgb(${v * 0.5},${v * 0.52},${v * 0.46})`); gr.addColorStop(1, `rgb(${v},${v},${v * 0.86})`);
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(x - bw, h); g.quadraticCurveTo(x - bw * 0.6 + lean * 0.2, h * 0.55, x + lean, top); g.quadraticCurveTo(x + bw * 0.9 + lean * 0.2, h * 0.55, x + bw, h); g.fill();
    }
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/**
 * 商店街の店の中の絵。奥の棚（back）と、ガラスのすぐ内側に並べた品物（front、まわりは透明）の2枚。
 * shopGlass() の素材が、見る角度に合わせて2枚をずらして重ねるので、板1枚のまま奥行きが出る。
 * 0 八百屋 1 雑貨 2 本屋 3 洋品店 4 お茶・乾物 5 帆布 6 駄菓子 7 金物
 * 8 パン 9 食堂 10 喫茶 11 蒲鉾・干物（4列×3段。8〜11 は、決まったお店と、町なかの店先に使う）
 */
export const SHOP_INTERIOR_KINDS = 8;
export function buildShopInteriorAtlas() {
  const cols = 4, rows = 3, cw = 448, ch = 224;
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  let g;
  // 品物の描き方：どれも左上から光、右と下に陰
  const shade = (x, y, w, h) => {
    const s = g.createLinearGradient(x, 0, x + w, 0);
    s.addColorStop(0, 'rgba(255,255,255,0.28)'); s.addColorStop(0.35, 'rgba(255,255,255,0)'); s.addColorStop(1, 'rgba(0,0,0,0.34)');
    g.fillStyle = s; g.fillRect(x, y, w, h);
  };
  const boxy = (x, base, w, h, c, label = true) => {
    g.fillStyle = c; g.fillRect(x, base - h, w, h); shade(x, base - h, w, h);
    if (label && h > 12) { g.fillStyle = 'rgba(250,244,226,0.85)'; g.fillRect(x + w * 0.24, base - h * 0.66, w * 0.52, h * 0.22); g.fillStyle = 'rgba(60,40,30,0.6)'; g.fillRect(x + w * 0.32, base - h * 0.57, w * 0.36, 1.5); g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(x, base - h * 0.2, w, h * 0.08); g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(x, base - h, w, 2); }
  };
  const ball = (x, y, rad, c, leaf) => {
    g.fillStyle = c; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
    const s = g.createRadialGradient(x - rad * 0.4, y - rad * 0.45, rad * 0.1, x, y, rad);
    s.addColorStop(0, 'rgba(255,255,255,0.5)'); s.addColorStop(0.45, 'rgba(255,255,255,0)'); s.addColorStop(1, 'rgba(40,10,0,0.42)');
    g.fillStyle = s; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
    if (leaf) { g.fillStyle = '#4a7a34'; g.beginPath(); g.ellipse(x + rad * 0.2, y - rad * 0.95, rad * 0.4, rad * 0.18, -0.4, 0, 7); g.fill(); }
  };
  const jar = (x, base, w, h, c, cap = '#b8322a') => {
    g.fillStyle = 'rgba(214,228,232,0.75)'; g.fillRect(x, base - h, w, h);
    g.save(); g.beginPath(); g.rect(x + 2, base - h * 0.78, w - 4, h * 0.76); g.clip(); g.fillStyle = c; g.fillRect(x, base - h, w, h);
    for (let k = 0; k < 14; k++) ball(x + rnd() * w, base - rnd() * h * 0.75, w * 0.12, pick([c, '#f6e6c0', c]));
    g.restore(); shade(x, base - h, w, h);
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(x + w * 0.14, base - h * 0.9, 2, h * 0.7);
    g.fillStyle = cap; g.fillRect(x - 1, base - h - 6, w + 2, 8);
  };
  const shirt = (x, y, w, h, c) => {
    g.strokeStyle = '#6a6a68'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + w / 2, y - 9); g.lineTo(x + w / 2, y); g.stroke();
    g.fillStyle = c; g.beginPath(); g.moveTo(x + w * 0.34, y); g.lineTo(x + w * 0.66, y); g.lineTo(x + w, y + h * 0.16); g.lineTo(x + w * 0.88, y + h * 0.4); g.lineTo(x + w * 0.8, y + h * 0.34); g.lineTo(x + w * 0.84, y + h); g.lineTo(x + w * 0.16, y + h); g.lineTo(x + w * 0.2, y + h * 0.34); g.lineTo(x + w * 0.12, y + h * 0.4); g.lineTo(x, y + h * 0.16); g.closePath(); g.fill();
    g.save(); g.clip(); shade(x, y, w, h); g.fillStyle = 'rgba(0,0,0,0.12)'; for (let k = 0.32; k < 0.8; k += 0.17) g.fillRect(x + w * k, y + h * 0.4, 2, h * 0.6); g.restore();
  };
  const bag = (x, base, w, h, c) => {
    g.strokeStyle = '#5a4430'; g.lineWidth = 3; g.beginPath(); g.ellipse(x + w / 2, base - h, w * 0.26, h * 0.42, 0, Math.PI, 0); g.stroke();
    g.fillStyle = c; g.beginPath(); g.moveTo(x + w * 0.06, base - h); g.lineTo(x + w * 0.94, base - h); g.lineTo(x + w, base); g.lineTo(x, base); g.closePath(); g.fill();
    shade(x, base - h, w, h); g.fillStyle = 'rgba(60,40,24,0.35)'; g.fillRect(x + w * 0.02, base - h * 0.2, w * 0.96, 2);
  };
  const pot = (x, base, w, c) => {
    const h = w * 0.55; g.fillStyle = c; g.beginPath(); if (g.roundRect) g.roundRect(x, base - h, w, h, 5); else g.rect(x, base - h, w, h); g.fill(); shade(x, base - h, w, h);
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x, base - h, w, 3); g.fillStyle = '#2a2a2a'; g.fillRect(x + w, base - h * 0.8, w * 0.4, 4); g.fillRect(x + w * 0.42, base - h - 6, w * 0.16, 6);
  };
  const card = (x, base, text) => {
    g.fillStyle = '#fbf6e4'; g.fillRect(x, base - 20, 40, 20); g.strokeStyle = '#c8302a'; g.lineWidth = 2; g.strokeRect(x + 1, base - 19, 38, 18);
    g.fillStyle = '#3a2a22'; g.font = '11px "Hiragino Mincho ProN","Noto Serif JP",serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x + 20, base - 9.5, 34);
  };
  const board = (y, c = '#7a5c40') => { g.fillStyle = c; g.fillRect(4, y, cw - 8, 6); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(4, y + 6, cw - 8, 5); };
  const fruits = [['#ee8a22', 1], ['#c62f26', 1], ['#e9b820', 0], ['#5f9a3c', 0], ['#7a4a86', 0], ['#e2662c', 0]];
  const bookC = ['#a83a2a', '#2a4a7a', '#e2dac2', '#3a6a4a', '#c8a050', '#6a4a7a', '#d8d0b8', '#26344a', '#b86a50'];
  const clothC = ['#b8485a', '#41608c', '#e6e0d2', '#6c8a5e', '#cfa056', '#4c4c5c', '#b3a0c0', '#7c3c34'];
  const bagC = ['#e6dabe', '#32405e', '#c4983e', '#6e7040', '#a43c2e', '#d2c6aa'];
  const candyC = ['#e04a6a', '#f0c020', '#5ab0e0', '#70c050', '#f08a30'];
  const teaC = ['#2e5a3a', '#6a8a4a', '#c8b07a', '#4a4436', '#b0482c', '#e2d6ba'];
  const giftC = ['#c4503e', '#dcb850', '#5478a4', '#e2dac8', '#7c9a54', '#9c7cb4', '#e08e64'];
  const loaf = (x, base, w, tray = true) => {
    if (tray) { g.fillStyle = '#b98f58'; g.fillRect(x - 3, base - 4, w + 6, 4); base -= 4; }
    const h = w * (0.4 + rnd() * 0.2), q = g.createRadialGradient(x + w * 0.4, base - h * 0.8, 1, x + w / 2, base - h * 0.3, w * 0.62);
    q.addColorStop(0, '#f6d79a'); q.addColorStop(0.45, pick(['#c98a42', '#b8742e', '#dba75c', '#a8642a'])); q.addColorStop(1, '#6e3e18');
    g.fillStyle = q; g.beginPath(); g.ellipse(x + w / 2, base, w / 2, h, 0, Math.PI, 0); g.fill();
    g.strokeStyle = 'rgba(90,50,20,0.45)'; g.lineWidth = 1.5; for (const k of [0.32, 0.5, 0.68]) { g.beginPath(); g.moveTo(x + w * k - 2, base - h * 0.8); g.lineTo(x + w * k + 2, base - h * 0.35); g.stroke(); }
  };
  const cup = (x, base, w) => { const c = pick(['#f2ead8', '#8a3a2c', '#3e5a74', '#d8c49a', '#f4f2ec']); g.strokeStyle = c; g.lineWidth = 3; g.beginPath(); g.arc(x + w, base - w * 0.42, w * 0.22, 0, 7); g.stroke(); g.fillStyle = c; g.fillRect(x, base - w * 0.8, w, w * 0.8); shade(x, base - w * 0.8, w, w * 0.8); };
  const bottle = (x, base, w) => { const h = w * 3; g.fillStyle = pick(['#4a6a4a', '#6a3a22', '#c89a4a', '#2e4a5c']); g.fillRect(x, base - h * 0.7, w, h * 0.7); g.fillRect(x + w * 0.3, base - h, w * 0.4, h * 0.35); shade(x, base - h * 0.7, w, h * 0.7); g.fillStyle = 'rgba(248,240,220,0.85)'; g.fillRect(x + 1, base - h * 0.45, w - 2, h * 0.22); };
  const fishcake = (x, base, w) => {
    const c = pick(['#f6efe6', '#f0a8a8', '#c98a4a', '#e8c48a']), h = w * 0.42;
    g.fillStyle = '#b89464'; g.fillRect(x, base - 3, w, 3);
    if (c === '#c98a4a') for (let k = 0; k < 3; k++) { g.fillStyle = c; g.fillRect(x + 1, base - 3 - h * 0.34 * (k + 1), w - 2, h * 0.3); g.fillStyle = '#f0e0c4'; g.fillRect(x + w - 4, base - 3 - h * 0.34 * (k + 1), 3, h * 0.3); }
    else { g.fillStyle = c; g.beginPath(); g.ellipse(x + w / 2, base - 3, w / 2, h, 0, Math.PI, 0); g.fill(); g.fillStyle = 'rgba(255,255,255,0.45)'; g.beginPath(); g.ellipse(x + w * 0.42, base - 3 - h * 0.62, w * 0.2, h * 0.14, 0, 0, 7); g.fill(); }
  };
  // 食堂：短冊の品書き、のれんの奥の厨房、どんぶりを並べたカウンター
  const eatery = () => {
    g.fillStyle = '#3a2c24'; g.fillRect(150, 44, 150, 92); g.fillStyle = '#c8ccca'; g.fillRect(162, 104, 126, 32); g.fillStyle = '#8a8e90'; g.fillRect(180, 86, 34, 20); g.fillRect(232, 80, 40, 26);
    g.fillStyle = '#23406a'; for (let k = 0; k < 4; k++) g.fillRect(150 + k * 38, 40, 35, 34);
    g.fillStyle = '#f4efe0'; g.font = 'bold 20px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; ['お', '食', '事', '処'].forEach((c, k) => g.fillText(c, 167 + k * 38, 58));
    ['中華そば', '餃子', 'めし', 'おでん', '天ぷら', '定食', '冷や奴', 'ビール'].forEach((t, k) => {
      const x = (k < 4 ? 14 : 312) + (k % 4) * 32; g.fillStyle = '#f8f0d8'; g.fillRect(x, 24, 24, 84); g.strokeStyle = '#b8322a'; g.lineWidth = 1.5; g.strokeRect(x + 1.5, 25.5, 21, 81);
      g.fillStyle = '#2a201a'; g.font = 'bold 17px serif'; [...t].forEach((c, q) => g.fillText(c, x + 12, 38 + q * 19));
    });
    g.fillStyle = '#8a5a34'; g.fillRect(0, 140, cw, 12); g.fillStyle = '#5a3822'; g.fillRect(0, 152, cw, ch - 152);
    for (let x = 14; x < cw; x += 30) { g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(x, 154, 2, ch); }
    row(140, 20, cw - 20, 34, 26, 6, (x, b, w) => { g.fillStyle = pick(['#f2ede0', '#b8322a', '#2f4f7a']); g.beginPath(); g.ellipse(x + w / 2, b - w * 0.42, w / 2, w * 0.42, 0, 0, Math.PI); g.fill(); g.fillStyle = '#e8c070'; g.beginPath(); g.ellipse(x + w / 2, b - w * 0.42, w * 0.46, 3, 0, 0, 7); g.fill(); });
  };
  const row = (base, x0, x1, gap, wmin, wvar, fn) => { for (let x = x0; x < x1;) { const w = wmin + rnd() * wvar; if (x + w > x1) break; fn(x, base, w); x += w + gap; } };
  const cells = (draw) => (ctx) => { g = ctx; for (let i = 0; i < cols * rows; i++) { g.save(); g.translate((i % cols) * cw, Math.floor(i / cols) * ch); g.beginPath(); g.rect(0, 0, cw, ch); g.clip(); draw(i); g.restore(); } };

  const back = canvasTexture(cols * cw, rows * ch, cells((i) => {
    const wall = ['#d9c39a', '#cdb894', '#cbb48c', '#d6c6a8', '#c4ae86', '#cbb796', '#e2c99c', '#bfb5a2', '#e0c79c', '#d8c8a4', '#a98a64', '#d2d0c4'][i];
    const s = g.createLinearGradient(0, 0, 0, ch); s.addColorStop(0, wall); s.addColorStop(0.7, '#8f785a'); s.addColorStop(1, '#4c3d30');
    g.fillStyle = s; g.fillRect(0, 0, cw, ch);
    const B = [70, 122, 174];
    if (i === 3) { for (const y of [22, 116]) { g.fillStyle = '#70706c'; g.fillRect(4, y, cw - 8, 4); row(0, 10, cw - 6, -10, 44, 10, (x, _, w) => shirt(x, y + 11, w, 74, pick(clothC))); } }
    else if (i === 5) { for (const y of [88, 176]) { board(y); row(y, 14, cw - 8, 12, 44, 16, (x, b, w) => bag(x, b, w, w * 0.95, pick(bagC))); } }
    else if (i === 9) eatery();
    else for (const y of B) {
      board(y, i === 2 ? '#5c4232' : '#7a5c40');
      if (i === 0) row(y, 8, cw - 6, 6, 46, 10, (x, b, w) => { const f = pick(fruits); g.fillStyle = '#b58f58'; g.fillRect(x, b - 12, w, 12); for (let q = 0; q < 2; q++) for (let k = 0; k < 4 - q; k++) ball(x + 7 + q * 5 + k * 11, b - 14 - q * 9, 7, f[0], f[1]); });
      else if (i === 2) row(y, 8, cw - 8, 1, 6, 7, (x, b, w) => { const h = 30 + rnd() * 11; g.fillStyle = pick(bookC); g.fillRect(x, b - h, w, h); g.fillStyle = 'rgba(255,240,200,0.55)'; g.fillRect(x + 1, b - h * 0.8, w - 2, 2); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x + w - 1.5, b - h, 1.5, h); });
      else if (i === 6) row(y, 10, cw - 8, 8, 28, 6, (x, b, w) => jar(x, b, w, 34, pick(candyC)));
      else if (i === 7) row(y, 10, cw - 20, 24, 30, 14, (x, b, w) => pot(x, b, w, pick(['#a8acb0', '#8a8e92', '#b8432e', '#c08850', '#5c6a74'])));
      else if (i === 8) row(y, 10, cw - 8, 7, 30, 16, (x, b, w) => loaf(x, b, w));
      else if (i === 10) row(y, 12, cw - 12, 9, 18, 8, (x, b, w) => (rnd() < 0.6 ? cup(x, b, w) : bottle(x, b, w * 0.6)));
      else if (i === 11) row(y, 10, cw - 8, 8, 40, 14, (x, b, w) => fishcake(x, b, w));
      else row(y, 8, cw - 8, 4, i === 4 ? 24 : 18, 12, (x, b, w) => boxy(x, b, w, 24 + rnd() * 16, pick(i === 4 ? teaC : giftC)));
    }
    // 電灯の明るさと、奥の暗がり
    for (const x of [0.25, 0.75]) { const l = g.createRadialGradient(cw * x, 6, 2, cw * x, 6, 110); l.addColorStop(0, 'rgba(255,238,196,0.75)'); l.addColorStop(1, 'rgba(255,238,196,0)'); g.fillStyle = l; g.fillRect(0, 0, cw, ch); }
    const d = g.createLinearGradient(0, ch * 0.55, 0, ch); d.addColorStop(0, 'rgba(28,20,14,0)'); d.addColorStop(1, 'rgba(28,20,14,0.62)'); g.fillStyle = d; g.fillRect(0, 0, cw, ch);
  }));

  const front = canvasTexture(cols * cw, rows * ch, cells((i) => {
    g.clearRect(0, 0, cw, ch);
    // 手前の台（布をかけた段）
    const top = i === 3 ? 206 : 178, c = ['#7a5a36', '#8c3a34', '#5c4232', '#6c6256', '#39503c', '#7c6a4c', '#a8443a', '#55595a', '#8a6238', '#6a3a26', '#5a3a26', '#e4e4de'][i];
    g.fillStyle = c; g.fillRect(0, top, cw, ch - top);
    const s = g.createLinearGradient(0, top, 0, ch); s.addColorStop(0, 'rgba(255,255,255,0.22)'); s.addColorStop(0.2, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,0.45)'); g.fillStyle = s; g.fillRect(0, top, cw, ch - top);
    if (i === 8) row(top, 10, cw - 8, 12, 58, 20, (x, b, w) => { g.fillStyle = '#b98f58'; g.fillRect(x, b - 9, w, 10); for (let k = 0; k < 3; k++) loaf(x + 3 + k * (w - 6) / 3, b - 8, (w - 10) / 3, false); if (rnd() < 0.5) card(x + 6, b + 24, pick(['食パン', 'あんぱん', 'メロン', 'クリーム'])); });
    else if (i === 9) { for (let x = 26; x < cw - 40; x += 74) { g.fillStyle = '#2e2420'; g.fillRect(x + 18, top - 8, 5, ch); g.fillStyle = '#a8322a'; g.beginPath(); g.ellipse(x + 20, top - 10, 21, 7, 0, 0, 7); g.fill(); } }
    else if (i === 10) for (const x of [40, 190, 340]) { g.fillStyle = '#7a5236'; g.fillRect(x - 8, top - 6, 76, 8); cup(x + 6, top - 6, 20); cup(x + 38, top - 6, 18); g.fillStyle = '#4a6b3c'; g.beginPath(); g.arc(x + 32, top - 26, 9, 0, 7); g.fill(); g.fillStyle = '#e8e2d4'; g.fillRect(x + 28, top - 18, 9, 12); }
    else if (i === 11) row(top, 10, cw - 10, 10, 66, 16, (x, b, w) => { g.fillStyle = '#eef2f4'; g.fillRect(x, b - 8, w, 9); for (let k = 0; k < 3; k++) fishcake(x + 3 + k * (w - 6) / 3, b - 7, (w - 10) / 3); if (rnd() < 0.6) card(x + 8, b + 24, pick(['ちくわ', '板かまぼこ', 'じゃこ天', '干物'])); });
    else if (i === 0) row(top, 6, cw - 6, 8, 62, 14, (x, b, w) => { const f = pick(fruits); g.fillStyle = '#c49a5e'; g.fillRect(x, b - 14, w, 16); g.fillStyle = 'rgba(70,40,16,0.4)'; g.fillRect(x, b - 6, w, 2); for (let q = 0; q < 3; q++) for (let k = 0; k < Math.floor((w - q * 12) / 14); k++) ball(x + 9 + q * 7 + k * 14, b - 18 - q * 11, 8.5, f[0], f[1]); if (rnd() < 0.5) card(x + 8, b + 8, pick(['みかん', 'りんご', '柿', '大根', 'レモン'])); });
    else if (i === 1) row(top, 14, cw - 14, 26, 32, 22, (x, b, w) => { const k = rnd(); if (k < 0.4) boxy(x, b, w, 34 + rnd() * 22, pick(giftC)); else if (k < 0.7) { ball(x + w / 2, b - w * 0.42, w * 0.42, pick(['#3e6a94', '#d8cfb8', '#8a4a38'])); g.fillStyle = '#d8cfb8'; g.fillRect(x + w * 0.36, b - w * 0.98, w * 0.28, 8); } else pot(x, b, w, pick(['#e8e2d2', '#54789a', '#8c5a3c'])); });
    else if (i === 2) row(top, 12, cw - 12, 16, 38, 12, (x, b, w) => { if (rnd() < 0.6) { boxy(x, b, w, w * 1.35, pick(bookC)); g.strokeStyle = 'rgba(255,240,200,0.5)'; g.lineWidth = 1.5; g.strokeRect(x + 4, b - w * 1.35 + 4, w - 8, w * 1.35 - 8); } else for (let k = 0; k < 5; k++) { g.fillStyle = pick(bookC); g.fillRect(x + rnd() * 4, b - 8 - k * 8, w, 7); g.fillStyle = 'rgba(255,250,235,0.7)'; g.fillRect(x + w - 6, b - 7 - k * 8, 5, 5); } });
    else if (i === 3) for (const x of [28, 170, 318]) { g.fillStyle = '#5a4a3c'; g.fillRect(x + 43, 170, 5, 38); g.fillRect(x + 26, 204, 40, 4); ball(x + 46, 40, 8, '#d8c4a4'); shirt(x, 52, 92, 124, pick(clothC)); }
    else if (i === 4) row(top, 12, cw - 12, 14, 30, 14, (x, b, w) => { const h = 40 + rnd() * 22; boxy(x, b, w, h, pick(teaC)); g.fillStyle = 'rgba(230,220,190,0.8)'; g.fillRect(x, b - h - 4, w, 5); });
    else if (i === 5) row(top, 16, cw - 12, 22, 66, 26, (x, b, w) => bag(x, b, w, w * 0.8, pick(bagC)));
    else if (i === 6) row(top, 10, cw - 10, 14, 40, 10, (x, b, w) => jar(x, b, w, 54, pick(candyC), pick(['#b8322a', '#2f6aa0', '#d8a028'])));
    else row(top, 12, cw - 30, 34, 44, 20, (x, b, w) => pot(x, b, w, pick(['#b0b4b8', '#b8432e', '#c08850', '#44525c'])));
  }));
  for (const t of [back, front]) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return {
    tex: back, front,
    uv: (k) => {
      const c = k % (cols * rows);
      const u0 = (c % cols) / cols, v1 = 1 - Math.floor(c / cols) / rows;
      return [u0 + 0.0005, v1 - 1 / rows + 0.0005, u0 + 1 / cols - 0.0005, v1 - 0.0005];
    },
  };
}

/**
 * 店のガラスの素材に、奥行きのある見え方を足す（mat は map に back をもつ Lambert か Basic）。
 * 見る向きに合わせて、奥の棚は 1m、手前の品物は 0.3m 奥にあるようにずらす。横にはみ出たところは折り返して、棚が続いて見える
 */
export function shopGlass(mat, atlas, w = 5.2, h = 2.3) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uFront = { value: atlas.front };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRoom;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec3 rN = normalize(mat3(modelMatrix) * normal), rV = (modelMatrix * vec4(transformed, 1.0)).xyz - cameraPosition;
        vRoom = vec3(dot(rV, normalize(cross(vec3(0.0, 1.0, 0.0), rN))), rV.y, -dot(rV, rN));`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRoom; uniform sampler2D uFront; vec4 roomTexel;
      vec2 roomAt(vec2 p, vec2 cell) { p.x = 1.0 - abs(1.0 - mod(p.x, 2.0)); return (cell + clamp(p, 0.004, 0.996)) / vec2(4.0, 3.0); }`)
      .replace('#include <map_fragment>', `
      vec2 rq = vMapUv * vec2(4.0, 3.0), cell = floor(rq), rp = rq - cell;
      vec2 rs = clamp(vRoom.xy / max(vRoom.z, 0.05), vec2(-6.0), vec2(6.0)) / vec2(${w.toFixed(2)}, ${h.toFixed(2)});
      vec2 gx = dFdx(rq) / vec2(4.0, 3.0), gy = dFdy(rq) / vec2(4.0, 3.0);
      vec2 pb = rp + rs * 1.0, pf = rp + rs * 0.3;
      vec4 bk = textureGrad(map, roomAt(pb, cell), gx, gy), fr = textureGrad(uFront, roomAt(pf, cell), gx, gy);
      bk.rgb *= mix(1.0, 0.3, smoothstep(0.0, -0.25, pb.y)) * mix(1.0, 0.55, smoothstep(1.0, 1.3, pb.y));
      fr.a *= step(pf.y, 0.99);
      roomTexel = vec4(mix(bk.rgb * 0.82, fr.rgb, fr.a), 1.0);
      diffuseColor *= roomTexel;`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= roomTexel.rgb;');
  };
  return mat;
}

/** ひとつ建ちの店や喫茶店の、窓の絵（木の桟、あたたかい店の中）。kind: 'cafe' | 'bread' | 'pudding'。aspect は横÷縦 */
export function shopWindowTexture(kind, aspect) {
  const h = 320, w = Math.round(h * aspect);
  return canvasTexture(w, h, (g) => {
    let seed = 23;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const s = g.createLinearGradient(0, 0, 0, h);
    s.addColorStop(0, '#d8b888'); s.addColorStop(0.6, '#9a744e'); s.addColorStop(1, '#4a3324');
    g.fillStyle = s; g.fillRect(0, 0, w, h);
    const glow = (x, y, rad) => { const l = g.createRadialGradient(x, y, 2, x, y, rad); l.addColorStop(0, 'rgba(255,240,200,0.95)'); l.addColorStop(0.15, 'rgba(255,226,170,0.6)'); l.addColorStop(1, 'rgba(255,220,160,0)'); g.fillStyle = l; g.fillRect(0, 0, w, h); };
    const shade = (x, y, ww, hh) => { const q = g.createLinearGradient(x, 0, x + ww, 0); q.addColorStop(0, 'rgba(255,255,255,0.25)'); q.addColorStop(0.4, 'rgba(255,255,255,0)'); q.addColorStop(1, 'rgba(0,0,0,0.35)'); g.fillStyle = q; g.fillRect(x, y, ww, hh); };
    const board = (y) => { g.fillStyle = '#6a4a30'; g.fillRect(0, y, w, 8); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, y + 8, w, 6); };
    if (kind === 'cafe') {
      // 奥の棚にカップと瓶、カウンター、吊りランプ、窓辺の席
      for (const y of [92, 142]) {
        board(y);
        for (let x = 20; x < w - 30; x += 30 + rnd() * 8) {
          if (rnd() < 0.55) { g.fillStyle = ['#f2ead8', '#8a3a2c', '#3e5a74', '#d8c49a'][Math.floor(rnd() * 4)]; g.fillRect(x, y - 18, 20, 18); g.beginPath(); g.arc(x + 21, y - 10, 5, 0, 7); g.lineWidth = 3; g.strokeStyle = g.fillStyle; g.stroke(); shade(x, y - 18, 20, 18); }
          else { g.fillStyle = ['#4a6a4a', '#6a3a22', '#c89a4a'][Math.floor(rnd() * 3)]; g.fillRect(x + 3, y - 34, 13, 34); g.fillRect(x + 7, y - 42, 5, 10); shade(x + 3, y - 34, 13, 34); }
        }
      }
      g.fillStyle = '#5a3a26'; g.fillRect(0, 210, w, h - 210); g.fillStyle = '#7c5438'; g.fillRect(0, 204, w, 10);
      for (let x = 16; x < w; x += 44) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, 220, 3, h); }
      for (const x of [w * 0.22, w * 0.5, w * 0.78]) { g.fillStyle = '#2a1c14'; g.fillRect(x - 1, 0, 3, 34); g.beginPath(); g.moveTo(x - 20, 52); g.lineTo(x - 8, 32); g.lineTo(x + 8, 32); g.lineTo(x + 20, 52); g.fill(); glow(x, 56, 80); }
      // 白いカフェカーテン
      for (let x = 0; x < w; x += 9) { g.fillStyle = x % 18 ? 'rgba(244,236,218,0.94)' : 'rgba(214,202,180,0.94)'; g.fillRect(x, 226, 9, h - 226); }
      g.fillStyle = '#b08a4a'; g.fillRect(0, 222, w, 5);
    } else {
      const base = [104, 178, 252];
      for (const y of base) {
        board(y);
        for (let x = 14; x < w - 40;) {
          if (kind === 'bread') {
            const ww = 34 + rnd() * 18, hh = 15 + rnd() * 11, c = ['#c98a42', '#b8742e', '#dba75c', '#a8642a'][Math.floor(rnd() * 4)];
            g.fillStyle = '#d8b67c'; g.fillRect(x - 3, y - 6, ww + 6, 6);
            const q = g.createRadialGradient(x + ww * 0.4, y - 6 - hh * 0.8, 2, x + ww / 2, y - 6 - hh * 0.3, ww * 0.62); q.addColorStop(0, '#f6d79a'); q.addColorStop(0.45, c); q.addColorStop(1, '#6e3e18');
            g.fillStyle = q; g.beginPath(); g.ellipse(x + ww / 2, y - 6, ww / 2, hh, 0, Math.PI, 0); g.fill();
            g.strokeStyle = 'rgba(90,50,20,0.5)'; g.lineWidth = 2; for (const k of [0.32, 0.5, 0.68]) { g.beginPath(); g.moveTo(x + ww * k - 3, y - 6 - hh * 0.8); g.lineTo(x + ww * k + 3, y - 8 - hh * 0.3); g.stroke(); }
            x += ww + 12;
          } else {
            g.fillStyle = '#f0d48c'; g.fillRect(x, y - 34, 22, 34); g.fillStyle = '#c8302a'; g.fillRect(x, y - 22, 22, 8); g.fillStyle = '#6a3f22'; g.fillRect(x - 2, y - 42, 26, 10); shade(x, y - 42, 22, 42); x += 36;
          }
        }
      }
      glow(w * 0.28, 12, 120); glow(w * 0.75, 12, 120);
    }
    // 木の桟、映りこみ
    g.fillStyle = 'rgba(225,236,244,0.13)'; g.beginPath(); g.moveTo(w * 0.3, 0); g.lineTo(w * 0.48, 0); g.lineTo(w * 0.24, h); g.lineTo(w * 0.06, h); g.fill();
    g.fillStyle = '#3e2a1c';
    const n = Math.max(2, Math.round(aspect * 1.6));
    for (let k = 0; k <= n; k++) g.fillRect(Math.min(w - 9, Math.max(0, (k / n) * w - 4.5)), 0, 9, h);
    for (const y of [0, kind === 'cafe' ? 70 : 34, h - 9]) g.fillRect(0, y, w, 9);
  });
}
