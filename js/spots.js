// 地図から飛べる場所の一覧（分類つき）と、お気に入りの場所。
// townMap.js の PLACES は、家の置き場所などを決めるのにも使うので、増やす分はここに分けておく
import { PLACES, ROADS, KOJI, POIS, nearestRoad, samplePath, terrainY, inBuilding, inSolid, placeName } from './townMap.js';
import { TEMPLE_FRONTS, TEMPLE_GATES, TEMPLE_SIGNS } from './town.js';
import { LANDMARKS } from './landmarks.js';

export const CATEGORIES = [
  { id: 'fav', label: '★ お気に入り' },
  { id: 'sight', label: '名所' },
  { id: 'temple', label: 'お寺・神社' },
  { id: 'shop', label: 'お店' },
  { id: 'town', label: '町と海' },
  { id: 'cat', label: '猫' },
];

const TEMPLES = new Set(['千光寺', '天寧寺 三重塔', '艮神社']);
const TOWN = new Set(['猫の細道', '本町センター街', '中商店街', '一番街', '尾道駅前', '渡船のりば（尾道渡船）', '海沿いのベンチ']);
const SIGHTS = new Set(['house', '竹田の像の広場', '土堂小学校', 'ロープウェイ山頂駅', 'summit', 'ロープウェイ山麓駅']);

/**
 * 名所のまわりの道の上から、名所がよく見える場所をさがす。
 * dist：名所からの距離のめやす　r：名所の大きさ（ここまで視線が通ればよい）　front：正面の向き { nx, nz }（あれば、正面から見る）
 */
function viewSpot(name, tx, tz, dist, r, front = null) {
  let best = null;
  const block = (x, z) => inBuilding(x, z) || inSolid(x, z) || lampNear(x, z);
  for (const road of ROADS) {
    if (road.covered) continue;
    for (const p of samplePath(road.pts, 1.5)) {
      const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
      if (d < r + 2.5 || d > dist * 2.2 || inBuilding(p.x, p.z) || inSolid(p.x, p.z)) continue;
      // 目の前に壁・柱・街灯がないこと。建物は、名所の手前まで。左右に少しずらした線でも調べる
      let bad = 0, n = 0;
      for (const off of [-0.07, 0, 0.07]) for (let s = 1; s < d - r; s += 1) { n++; if (block(p.x + dx / d * s - dz / d * off * s, p.z + dz / d * s + dx / d * off * s)) bad += s < 6 ? 3 : 1; }
      const up = terrainY(tx, tz) - terrainY(p.x, p.z);
      const face = front ? 1 + (front.nx * dx + front.nz * dz) / d : 0;   // 0＝真正面、2＝真うしろ
      const score = Math.abs(d - dist) / dist + (n ? bad / n * 5 : 0) + Math.max(0, Math.abs(up) - d * 0.35) * 0.08 + face * 2.4;
      if (!best || score < best.score) best = { x: p.x, z: p.z, d, up, score, hidden: n ? bad / n : 0 };
    }
  }
  if (!best) return null;
  return { id: name, name, x: best.x, z: best.z, yaw: Math.atan2(-(tx - best.x), -(tz - best.z)), pitch: Math.max(-0.3, Math.min(0.24, Math.atan2(best.up + 2.5, best.d) * 0.8)), hidden: best.hidden, score: best.score };
}
let lamps = null;
const lampNear = (x, z) => !!lamps?.get(Math.floor(x / 4) * 100003 + Math.floor(z / 4))?.some((l) => Math.hypot(l[0] - x, l[2] - z) < 0.5);
/** 町なかの道に立って、道にそって見る（海の見えるほう、または toward のほう） */
function streetSpot(name, x, z, toward) {
  const n = nearestRoad(x, z);
  if (!n) return null;
  let dx = n.seg.dx, dz = n.seg.dz;
  if (toward ? dx * (toward[0] - n.px) + dz * (toward[1] - n.pz) < 0 : dz > 0) { dx = -dx; dz = -dz; }
  return { id: name, name, x: n.px, z: n.pz, yaw: Math.atan2(-dx, -dz) };
}

let cache = null;
/** 地図から飛べる場所（分類つき）。町ができてから呼ぶ（壁や木をよけて立つ場所を決めるため） */
export function spots(lampPositions = []) {
  if (cache) return cache;
  lamps = new Map();
  for (const l of lampPositions) { const k = Math.floor(l[0] / 4) * 100003 + Math.floor(l[2] / 4); if (!lamps.has(k)) lamps.set(k, []); lamps.get(k).push(l); }
  const out = [];
  for (const p of PLACES) out.push({ ...p, cat: SIGHTS.has(p.id) ? 'sight' : TEMPLES.has(p.id) ? 'temple' : TOWN.has(p.id) ? 'town' : 'shop', main: true });
  const poi = (n) => POIS.find((p) => p.n === n);
  const add = (cat, s) => { if (s && !out.some((o) => o.name === s.name)) out.push({ ...s, cat }); };
  const view = (cat, label, n, dist, r) => { const p = poi(n); if (p) add(cat, viewSpot(label, p.x, p.z, dist, r)); };
  const frontView = (n) => { const f = TEMPLE_FRONTS.get(n); if (f) add('sight', viewSpot(n, f.x, f.z, 12, 1.5, f)); else view('sight', n, n, 20, 8); };
  view('sight', '尾道城', '尾道城', 46, 15);
  // 美術館：北の道から見る、入口のある新館
  { const f = LANDMARKS.museum; if (f) { add('sight', viewSpot('尾道市立美術館', f.north.x, f.north.z, 13, 1.5, f.north)); } }
  { const f = LANDMARKS.chamber; if (f) add('sight', viewSpot('尾道商業会議所記念館', f.x, f.z, 14, 1.5, f)); }
  // 市役所：西の広場ごしの正面と、屋上の展望デッキ（上の階に着く）
  { const c = LANDMARKS.city; if (c) { add('sight', { id: '尾道市役所', name: '尾道市役所', ...c.view }); add('sight', { id: '尾道市役所 屋上展望デッキ', name: '尾道市役所 屋上展望デッキ', ...c.deck }); } }
  { const f = TEMPLE_FRONTS.get('ONOMICHI U2'); if (f) add('sight', viewSpot('ONOMICHI U2', f.x, f.z, 17, 3, f)); }
  frontView('おのみち歴史博物館');
  frontView('おのみち映画資料館');
  // 古寺めぐりの寺：本堂の正面が見える道に立つ
  for (const t of KOJI) {
    if (t.name === '千光寺' || t.name === '天寧寺') continue;
    const f = TEMPLE_FRONTS.get(t.name), g = TEMPLE_GATES.get(t.name), sg = TEMPLE_SIGNS.get(t.name);
    // 御袖天満宮は、長い石段の下から見上げる
    if (g?.rise) { add('temple', { id: t.name, name: t.name, x: g.x + g.nx * 0.6, z: g.z + g.nz * 0.6, yaw: Math.atan2(g.nx, g.nz), pitch: 0.2 }); continue; }
    // 本堂の正面、見えなければ山門の前、それも無理なら寺の名の石標の前
    const tries = [g && viewSpot(t.name, g.x, g.z, 8, 1, g), f && viewSpot(t.name, f.x, f.z, 13, 1.5, f), !f && !g && viewSpot(t.name, t.x, t.z, 20, 8)].filter(Boolean);
    const v = tries.sort((a, b) => a.score - b.score)[0];
    add('temple', (!v || v.hidden > 0.25) && sg ? { ...viewSpot(t.name, sg.x, sg.z, 4.5, 0.6), pitch: -0.08 } : v);
  }
  { const g = TEMPLE_GATES.get('住吉神社'); if (g) add('temple', viewSpot('住吉神社', g.x, g.z, 9, 0.5, g)); }
  view('temple', '吉備津彦神社', '吉備津彦神社', 13, 4);
  // 商店街：東のアーケードの2つの通りと、大和湯・御旅所の正面
  add('town', streetSpot('駅前商店街', 418, -500, [371, -453]));
  add('town', streetSpot('絵のまち通り', -150, -173, [-244, -58]));
  add('town', streetSpot('尾道通り', -324, 60, [-408, 122]));
  if (LANDMARKS.bath) add('sight', { id: '大和湯', name: '大和湯', ...LANDMARKS.bath });
  if (LANDMARKS.shrine) add('temple', { id: '一宮神社 御旅所', name: '一宮神社 御旅所', ...LANDMARKS.shrine });
  add('town', streetSpot('窓の下の坂道', 60, -90));
  add('town', streetSpot('北の坂の家並み', -144, 297));
  add('town', streetSpot('東の町（浄土寺のふもと）', -850, 83));
  add('town', streetSpot('西の町（駅の先）', 850, -315, [820, -420]));
  view('town', '尾道駅前桟橋', '尾道駅前桟橋', 26, 6);
  view('town', '中央桟橋', '中央桟橋', 20, 5);
  view('town', '住吉浜（十四日元町桟橋）', '十四日元町桟橋', 20, 5);
  return (cache = out);
}

/** 地図で押したところに近い、歩ける道の上。道から遠いところ（海や森）なら null */
export function roadSpot(x, z, max = 45) {
  const n = nearestRoad(x, z);
  if (!n || n.inside > max) return null;
  const s = streetSpot('', n.px, n.pz);
  return { ...s, name: placeName(n.px, n.pz) };
}

// ---------- お気に入り ----------
const KEY = 'onomichi-favorites';
export const FAV_MAX = 12, FAV_NAME = 16;
const num = (v) => typeof v === 'number' && Number.isFinite(v);

export class Favorites {
  constructor() {
    this.list = [];
    try {
      const a = JSON.parse(localStorage.getItem(KEY) || '[]');
      if (Array.isArray(a)) this.list = a.filter((f) => f && num(f.x) && num(f.z) && num(f.yaw) && typeof f.name === 'string').slice(0, FAV_MAX)
        .map((f, i) => ({ id: `fav-${i}`, name: f.name.slice(0, FAV_NAME) || 'お気に入り', x: f.x, z: f.z, yaw: f.yaw, pitch: num(f.pitch) ? f.pitch : undefined, upper: num(f.upper) ? f.upper : undefined }));
    } catch { /* こわれた記録は、読まない */ }
    this.next = this.list.length;
  }

  get full() { return this.list.length >= FAV_MAX; }

  /** 保存できたら true（できない環境でも、このページを開いているあいだは使える） */
  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.list.map(({ name, x, z, yaw, pitch, upper }) => ({ name, x, z, yaw, pitch, upper })))); return true; } catch { return false; }
  }

  /** 足す。同じ名前があれば、番号をつける */
  add(spot) {
    if (this.full) return null;
    const base = (spot.name || 'お気に入り').replace(/\s+/g, ' ').trim();
    let name = base.slice(0, FAV_NAME);
    for (let k = 2; this.list.some((f) => f.name === name); k++) name = base.slice(0, FAV_NAME - String(k).length - 1) + ' ' + k;
    const f = { id: `fav-${this.next++}`, name, x: +spot.x.toFixed(2), z: +spot.z.toFixed(2), yaw: +spot.yaw.toFixed(3), pitch: spot.pitch === undefined ? undefined : +spot.pitch.toFixed(3), upper: spot.upper ?? undefined };
    this.list.push(f);
    f.saved = this.save();
    return f;
  }

  rename(f, name) {
    const n = name.replace(/\s+/g, ' ').trim().slice(0, FAV_NAME);
    if (n) { f.name = n; this.save(); }
    return f.name;
  }

  remove(f) {
    this.list = this.list.filter((o) => o !== f);
    this.save();
  }
}
