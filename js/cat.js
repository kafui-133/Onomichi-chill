// 猫：プリミティブで組んだ茶トラ。親密度に応じて4段階でふるまいが変わる。
//   Lv.1 警戒：窓辺から遠く（海）を見ている。触れると耳を伏せてそっぽを向く
//   Lv.2 関心：窓辺から降りて、少し近くに来て座る
//   Lv.3 慣れ：足もとで香箱座り。シッポをペシペシ、ゴロゴロ
//   Lv.4 信頼：となりの座布団の上で丸くなって眠る
import * as THREE from 'three';
import { clamp, damp, lerp, seededRandom } from './util.js';
import { SILL_Y } from './room.js';
import { furNear } from './lookMaterials.js';
import { buildCat, placeNeck } from './catModel.js';

export const LEVEL_THRESHOLDS = [0, 4, 10, 18];
const STORAGE_KEY = 'onomichi-cat-affection';
const STRAY_KEY = 'onomichi-stray-affection';
function loadStrays() {
  try { return JSON.parse(localStorage.getItem(STRAY_KEY)) || {}; } catch { return {}; }
}

const LEVEL_TEXT = {
  2: '猫がこちらを気にしている。少しだけ近づいてきた',
  3: '足もとでシッポがぺしぺし。ゴロゴロ…',
  4: '座布団の上で丸くなった。ここで眠るらしい',
};
// 町の猫（その場から動かない）が懐いたとき
const STRAY_LEVEL_TEXT = {
  2: 'こちらを気にしている。少し、気を許したらしい',
  3: 'シッポがぴんと立った。もう逃げない',
  4: 'すっかり懐いた。地図に、この猫の居場所が記された',
};

// 各レベルの居場所（y は足もとの高さ）と向き
const SPOTS = {
  1: { pos: new THREE.Vector3(1.5, SILL_Y, -1.45), face: 'sea', pose: 'sit' },
  2: { pos: new THREE.Vector3(1.0, 0, -0.75), face: 'camera', pose: 'sit' },
  3: { pos: new THREE.Vector3(0.36, 0, -0.05), face: 'camera', pose: 'loaf' },
  4: { pos: new THREE.Vector3(0.62, 0.08, 0.38), face: 'side', pose: 'curl' },
};

// 毛色。base=地の色、stripe=縞、plain=耳・脚など、tip=シッポの先、belly=お腹の白、patches=三毛のぶち
export const COATS = {
  chatora:   { label: '茶トラ',   base: '#d98e4a', stripe: '150,75,30',  plain: 0xd38a47, tip: 0x9a5528, belly: true },
  sabatora:  { label: 'サバトラ', base: '#9c9b97', stripe: '38,38,40',   plain: 0x8e8d89, tip: 0x34343a, belly: true },
  kijitora:  { label: 'キジトラ', base: '#8c7052', stripe: '45,32,20',   plain: 0x7d6449, tip: 0x3a2a1e, belly: false },
  hachiware: { label: 'ハチワレ', base: '#2b2724', stripe: null,         plain: 0x2b2724, tip: 0x2b2724, belly: true, whiteLegs: true, blaze: 'wide' },
  mike:      { label: '三毛',     base: '#efe7da', stripe: null,         plain: 0xe9e0d2, tip: 0x2a2420, belly: true, patches: ['#d0843e', '#2e2925'] },
  shiro:     { label: '白',       base: '#eee8de', stripe: null,         plain: 0xece5da, tip: 0xe2dacd, belly: false },
  chashiro:  { label: '茶白',     base: '#dc9550', stripe: '160,85,35',  plain: 0xd8924e, tip: 0xa25c2c, belly: true, whiteLegs: true, blaze: 'narrow' },
  kuro:      { label: '黒',       base: '#23201e', stripe: null,         plain: 0x23201e, tip: 0x1c1a18, belly: false, eye: 0xc9a23a },
};

// 目の個性。毛色ごとに出やすい目の色があり、そのうえで猫ごとにばらつく
const EYE_COLORS = {
  default: [0xb8a040, 0x9fb04a, 0xc99a3a, 0x86a648, 0xc4a84a, 0xa8903a],
  kuro: [0xc9a23a, 0xd4ae3c, 0xb88a2c, 0x9fae44],
  shiro: [0x6a9cc8, 0x7aaed6, 0xb8a040, 0x9fb04a],
};
const ITOME = new Set(['bench', 'ishidan']);
function catTraits(coat, id) {
  const r = seededRandom('eye-' + id + coat.label);
  const key = coat.label === '黒' ? 'kuro' : coat.label === '白' ? 'shiro' : 'default';
  const pal = EYE_COLORS[key];
  const irisL = pal[Math.floor(r() * pal.length)];
  // 白猫は、ときどきオッドアイ
  const odd = key === 'shiro' && r() < 0.5;
  // 糸目の猫：ふだんは目がほとんど閉じていて、細い線のように見える
  const itome = ITOME.has(id) || r() < 0.15;
  if (id === 'home') return { itome: false, irisL: 0xc2a044, irisR: 0xc2a044, size: 1, head: 1, whiteTip: true };
  return {
    itome,
    irisL, irisR: odd ? (irisL === 0x6a9cc8 || irisL === 0x7aaed6 ? 0xc4a84a : 0x6a9cc8) : irisL,
    size: 0.95 + r() * 0.1,         // 目の大きさ
    head: 0.97 + r() * 0.06,        // 頭の大きさ
    whiteTip: r() < 0.5,            // シッポの先が白いか（白い靴下の猫だけ）
  };
}

// ポーズ：各パーツの位置・回転・拡大
// prettier-ignore
const POSES = {
  stand: {
    body: { p: [0, 0.2, 0], r: [0.04, 0, 0], s: [0.105, 0.1, 0.185] },
    head: { p: [0, 0.285, 0.185], r: [0, 0, 0] },
    fl: { p: [0.048, 0.19, 0.11], r: [0, 0, 0], s: [1, 1, 1] },
    fr: { p: [-0.048, 0.19, 0.11], r: [0, 0, 0], s: [1, 1, 1] },
    bl: { p: [0.056, 0.205, -0.11], r: [0, 0, 0], s: [1, 1, 1], j: [-0.65, 0.95, -0.45] },
    br: { p: [-0.056, 0.205, -0.11], r: [0, 0, 0], s: [1, 1, 1], j: [-0.65, 0.95, -0.45] },
    tail: { p: [0, 0.225, -0.17], r: [-0.2, 0, 0] },
  },
  sit: {
    body: { p: [0, 0.155, -0.02], r: [-0.95, 0, 0], s: [0.108, 0.105, 0.16] },
    head: { p: [0, 0.33, 0.06], r: [0, 0, 0] },
    fl: { p: [0.032, 0.18, 0.05], r: [-0.12, 0, 0], s: [1.12, 0.93, 1.12] },
    fr: { p: [-0.032, 0.18, 0.05], r: [-0.12, 0, 0], s: [1.12, 0.93, 1.12] },
    bl: { p: [0.062, 0.06, -0.075], r: [0, 0.12, 0], s: [1, 1, 1], j: [-1.35, 2.7, -2.65] },
    br: { p: [-0.062, 0.06, -0.075], r: [0, -0.12, 0], s: [1, 1, 1], j: [-1.35, 2.7, -2.65] },
    tail: { p: [0, 0.03, -0.15], r: [0.02, 0.9, 0] },
  },
  loaf: {
    body: { p: [0, 0.1, 0], r: [0, 0, 0], s: [0.11, 0.09, 0.19] },
    head: { p: [0, 0.2, 0.17], r: [0, 0, 0] },
    fl: { p: [0.04, 0.05, 0.12], r: [1.4, 0, 0], s: [1.2, 0.5, 1.2] },
    fr: { p: [-0.04, 0.05, 0.12], r: [1.4, 0, 0], s: [1.2, 0.5, 1.2] },
    bl: { p: [0.062, 0.05, -0.08], r: [0, 0.1, 0], s: [1, 1, 1], j: [-1.4, 2.75, -2.65] },
    br: { p: [-0.062, 0.05, -0.08], r: [0, -0.1, 0], s: [1, 1, 1], j: [-1.4, 2.75, -2.65] },
    tail: { p: [0.03, 0.03, -0.17], r: [0.0, 0.5, 0] },
  },
  curl: {   // 丸くなって、シッポを顔のほうへまわし、手をあごの下へ
    body: { p: [0, 0.078, -0.01], r: [0, 0, 0], s: [0.14, 0.082, 0.155] },
    head: { p: [0.052, 0.092, 0.125], r: [0.22, 0.55, 0.32] },
    fl: { p: [0.085, 0.035, 0.09], r: [-1.35, 0.35, 0], s: [0.85, 0.85, 0.85], e: [2.2, 0.3, 0] },
    fr: { p: [-0.02, 0.035, 0.1], r: [-1.4, 0.7, 0], s: [0.85, 0.85, 0.85], e: [1.6, 0.3, 0] },
    bl: { p: [0.085, 0.045, -0.06], r: [0, 0.35, 0], s: [0.9, 0.9, 0.9], j: [-1.4, 2.75, -2.65] },
    br: { p: [-0.075, 0.045, -0.06], r: [0, -0.2, 0], s: [0.9, 0.9, 0.9], j: [-1.4, 2.75, -2.65] },
    tail: { p: [-0.02, 0.034, -0.165], r: [0, -1.4, 0] },
  },
  // おなかを見せてごろん（信頼のしるし）
  belly: {   // 体を横へたおして、おなかを上へ。頭も体と一緒に横たえる。前足は胸の上で「おいで」の形に
    body: { p: [0, 0.092, 0], r: [0, 0, 2.25], s: [0.105, 0.09, 0.2] },
    head: { p: [0.015, 0.1, 0.2], r: [0, 0, 1.85] },
    fl: { p: [0.008, 0.155, 0.1], r: [-0.5, 0, 2.65], s: [0.82, 0.82, 0.82], e: [-1.5, 1.3, 0] },
    fr: { p: [0.065, 0.085, 0.1], r: [-0.45, 0, 1.85], s: [0.82, 0.82, 0.82], e: [-1.6, 1.4, 0] },
    bl: { p: [0.0, 0.15, -0.12], r: [-0.3, 0, 2.7], s: [1, 1, 1], j: [-1.6, 2.4, -0.8] },
    br: { p: [0.06, 0.075, -0.12], r: [-0.35, 0, 1.8], s: [1, 1, 1], j: [-1.5, 2.3, -0.8] },
    tail: { p: [0, 0.05, -0.19], r: [0.0, 0.4, 0] },
  },
  // のび（前足をぐーっと前に、お尻を上げる）
  stretch: {
    body: { p: [0, 0.15, -0.02], r: [0.38, 0, 0], s: [0.095, 0.085, 0.21] },
    head: { p: [0, 0.16, 0.25], r: [-0.25, 0, 0] },
    fl: { p: [0.045, 0.1, 0.13], r: [-1.25, 0, 0], s: [1, 1.05, 1] },
    fr: { p: [-0.045, 0.1, 0.13], r: [-1.25, 0, 0], s: [1, 1.05, 1] },
    bl: { p: [0.055, 0.215, -0.13], r: [0, 0, 0], s: [1, 1, 1], j: [-0.4, 0.85, -0.7] },
    br: { p: [-0.055, 0.215, -0.13], r: [0, 0, 0], s: [1, 1, 1], j: [-0.4, 0.85, -0.7] },
    tail: { p: [0, 0.25, -0.19], r: [0.6, 0, 0] },
  },
};

// 前足のひじ・手首（e: [ひじ, 手首, 0]）。書いていないポーズは、まっすぐ
for (const pose of Object.values(POSES)) for (const k of ['fl', 'fr']) pose[k].e ||= [0, 0, 0];

// シッポの各節の曲がり（ポーズ別）
const TAIL_CURVES = {
  stand: [[-0.35, 0], [-0.1, 0], [0.12, 0], [0.25, 0.04], [0.3, 0.06], [0.3, 0.08]],
  sit: [[0, 0.35], [0, 0.4], [0, 0.4], [0, 0.35], [0.05, 0.3], [0.15, 0.2]],
  loaf: [[0, 0.15], [0, 0.2], [0, 0.25], [0, 0.3], [0, 0.3], [0.1, 0.3]],
  curl: [[0, -0.1], [0, -0.3], [0, -0.32], [0, -0.34], [0, -0.34], [0, -0.3]],
  belly: [[0, 0.2], [0, 0.2], [0, 0.15], [0, 0.1], [0, 0.1], [0, 0.1]],
  stretch: [[-0.1, 0], [-0.2, 0], [-0.25, 0], [-0.3, 0], [-0.25, 0.05], [-0.2, 0.1]],
};
// 寝転んでいるポーズ（シッポで床をペシペシたたく）
const LYING = new Set(['loaf', 'belly', 'curl']);

// 足の長さ（関節の位置）
const FRONT = { arm: 0.09, fore: 0.1 };
const HIND = { thigh: 0.08, shin: 0.075, meta: 0.058 };

const ROLL = new THREE.Quaternion(), AXIS_Z = new THREE.Vector3(0, 0, 1);

export class Cat {
  /**
   * @param opts.fixed 町の野良猫用。{ pos, pose: 'sit'|'loaf'|'curl', heading, level } で、
   *                   その場所から動かず、親密度も保存しない。
   */
  constructor(scene, opts = {}) {
    this.root = new THREE.Group();
    scene.add(this.root);
    this.listeners = {};
    this.fixed = opts.fixed || null;
    this.id = opts.id || 'home';
    this.coat = COATS[opts.coat] || COATS.chatora;
    this.affection = this._load();
    this.level = this.levelFor(this.affection);

    this._build();
    this.parts = { body: this.body, head: this.head, fl: this.legs.fl, fr: this.legs.fr, bl: this.legs.bl, br: this.legs.br, tail: this.tail };
    const spot = this._spot();
    this.poses = POSES;
    this.tails = TAIL_CURVES;
    this.cur = JSON.parse(JSON.stringify(this.poses[spot.pose]));
    this.tailCur = this.tails[spot.pose].map((a) => a.slice());
    this.poseName = spot.pose;
    this.root.position.copy(spot.pos);
    this.heading = this.fixed ? this.fixed.heading : Math.PI;
    this.path = [];
    this.walkPhase = 0;
    this.moving = false;
    this.hop = null;

    // 表情・反応
    this.lookTarget = new THREE.Vector3();
    this.lookWeight = 0;      // 0=前/遠く 1=カメラを見る
    this.glance = 0;          // 振り向く残り時間
    this.earsBack = 0;
    this.blink = 0;
    this.nextBlink = 2;
    this.slowBlink = 0;
    this.clickCooldown = 0;
    this.holdTime = 0;
    this.purr = 0;            // 0..1 ゴロゴロの強さ
    this.slapTimer = 1.5;
    this.slap = 0;
    this.bunt = 0;
    this.idleThought = 8;
    this.pendingLevel = null;
    // ひとりあそび：近づいてくる・寝転ぶ・ごろんとおなかを見せる・のびをする
    this.act = null;
    this.actTimer = 12 + Math.random() * 15;
    this.home = null;          // 近づいてきたあと、戻る場所
  }

  // ---------- ひとりあそび ----------
  /** 何をするか決める。player: 町の猫のときの、こちらの位置 */
  _chooseAct(camera, player) {
    const lv = this.level;
    const r = Math.random();
    if (this.fixed) {
      // 町の猫：そばでしゃがんでいると、懐いた猫は寄ってきて、寝転んだり、おなかを見せたりする
      if (!player || lv < 2) return null;
      const d = Math.hypot(player.x - this.root.position.x, player.z - this.root.position.z);
      if (d > 0.8 && d < 3.2 && r < 0.6) return { kind: 'approach', to: player };
      if (lv >= 3 && d < 1.4) return r < 0.6 ? { kind: 'belly', dur: 6 + Math.random() * 5 } : { kind: 'loaf', dur: 7 + Math.random() * 6 };
      return lv >= 3 && r < 0.8 ? { kind: 'stretch', dur: 2.4 } : null;
    }
    // 家の猫
    if (lv === 1) return null;
    if (lv === 4) return r < 0.25 ? { kind: 'stretch', dur: 2.6 } : null;   // ときどき起きてのび、また眠る
    if (r < (lv === 2 ? 0.55 : 0.35)) {
      const c = camera.position;
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      const to = new THREE.Vector3(clamp(c.x + fwd.x * 0.75, -1.2, 1.5), 0, clamp(c.z + fwd.z * 0.75, -1.0, 0.45));
      return { kind: 'approach', to };
    }
    if (lv >= 3) return r < 0.75 ? { kind: 'belly', dur: 6 + Math.random() * 5 } : { kind: 'stretch', dur: 2.6 };
    return { kind: 'stretch', dur: 2.4 };
  }

  _startAct(act) {
    this.act = { ...act, t: 0 };
    if (act.kind === 'approach') {
      if (!this.home) this.home = this.root.position.clone();
      const p = this.root.position, to = act.to;
      // 相手の手前（40〜50cm）で止まる
      const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz) || 1;
      const stop = this.fixed ? 0.5 : 0.08;
      const k = Math.max(0, d - stop) / d;
      this.path = [{ pos: new THREE.Vector3(p.x + dx * k, this.fixed ? p.y : 0, p.z + dz * k), mode: 'walk' }];
      this.act.dur = 6 + Math.random() * 6;   // 着いてから、そばにいる時間
      if (Math.random() < 0.6) this.emit('meow', this.level);
    }
    if (act.kind === 'belly') this.purr = Math.max(this.purr, 0.5);
  }

  /** あそびの最中のポーズ（null なら定位置のポーズ） */
  _actPose(dt, camera) {
    const a = this.act;
    if (!a) return null;
    if (a.kind === 'approach') {
      if (this.moving) return null;   // 歩いているあいだは stand
      a.t += dt;
      this.glance = Math.max(this.glance, 0.5);
      if (a.t < 1.2) this.bunt = Math.min(1, this.bunt + dt);   // 着いたら、すりすり
      if (a.t > a.dur) this._endAct();
      return this.level >= 3 && a.t > 3 ? 'loaf' : 'sit';
    }
    a.t += dt;
    if (a.t > a.dur) { this._endAct(); return null; }
    return a.kind;
  }

  _endAct() {
    const a = this.act;
    this.act = null;
    this.actTimer = (this.fixed ? 6 : 25) + Math.random() * (this.fixed ? 8 : 30);
    // 寄ってきた猫は、しばらくしたら元の場所へ（町の猫は、こちらが離れたら戻る）
    if (a?.kind === 'approach' && this.home && !this.fixed) {
      this.path = [{ pos: this.home.clone(), mode: 'walk' }];
      this.home = null;
    }
  }

  /** 町の猫：こちらが離れたら、元の場所へもどる */
  _returnHome() {
    if (!this.home || this.moving) return;
    this.act = null;
    this.path = [{ pos: this.home.clone(), mode: 'walk' }];
    this.home = null;
  }

  on(name, fn) { (this.listeners[name] ||= []).push(fn); }
  emit(name, ...a) { (this.listeners[name] || []).forEach((fn) => fn(...a)); }

  _spot() {
    if (this.fixed) return { pos: this.fixed.pos, face: 'fixed', pose: this.fixed.pose };
    return SPOTS[this.level];
  }

  levelFor(a) {
    let lv = 1;
    LEVEL_THRESHOLDS.forEach((t, i) => { if (a >= t) lv = i + 1; });
    return lv;
  }

  _load() {
    // 町の猫は猫ごとに、はじめは出会ったときの懐き具合（fixed.level）から
    if (this.fixed) {
      const v = loadStrays()[this.id];
      return typeof v === 'number' ? v : LEVEL_THRESHOLDS[(this.fixed.level || 1) - 1];
    }
    try { return parseFloat(localStorage.getItem(STORAGE_KEY)) || 0; } catch { return 0; }
  }
  _save() {
    if (this.fixed) {
      const all = loadStrays();
      all[this.id] = +this.affection.toFixed(2);
      try { localStorage.setItem(STRAY_KEY, JSON.stringify(all)); } catch { /* ignore */ }
      return;
    }
    try { localStorage.setItem(STORAGE_KEY, this.affection.toFixed(2)); } catch { /* ignore */ }
  }
  reset() {
    this.affection = 0;
    this._save();
    this.level = 1;
    this.path = [];
    this.root.position.copy(SPOTS[1].pos);
    this.heading = Math.PI;
    this.poseName = 'sit';
  }

  /** 開発用：移動を省略して目的地へ */
  skipPath() {
    if (!this.path.length) return;
    this.root.position.copy(this.path[this.path.length - 1].pos);
    this.path = [];
    this.hop = null;
  }

  _build() {
    buildCat(this, { FRONT, HIND, traits: catTraits(this.coat, this.id), coat: Object.keys(COATS).find((k) => COATS[k] === this.coat) });
  }

  // ---------- 親密度 ----------
  addAffection(v) {
    this.affection = Math.max(0, this.affection + v);
    this._saveSoon();
    const lv = this.levelFor(this.affection);
    if (lv <= this.level) return;
    if (this.fixed) {
      this.level = lv;
      this.emit('levelup', lv, STRAY_LEVEL_TEXT[lv]);
      if (lv >= 2) this.emit('meow', lv);
    } else this._levelUp(lv);
  }
  // なでているあいだ毎フレーム保存しないよう、まとめて書く
  _saveSoon() {
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => { this._saveTimer = null; this._save(); }, 800);
  }

  _levelUp(lv) {
    const prev = this.level;
    this.level = lv;
    const target = SPOTS[lv];
    this.path = [];
    const p = this.root.position;
    if (prev === 1) {
      // 窓辺の内側の縁まで歩いて、ひょいと降りる
      this.path.push({ pos: new THREE.Vector3(p.x - 0.05, SILL_Y, -1.32), mode: 'walk' });
      this.path.push({ pos: new THREE.Vector3(p.x - 0.15, 0, -0.95), mode: 'hop' });
    }
    if (lv === 4) {
      this.path.push({ pos: new THREE.Vector3(target.pos.x, 0, target.pos.z - 0.32), mode: 'walk' });
      this.path.push({ pos: target.pos.clone(), mode: 'hop' });
    } else {
      this.path.push({ pos: target.pos.clone(), mode: 'walk' });
    }
    this.emit('levelup', lv, LEVEL_TEXT[lv]);
    if (lv >= 2) this.emit('meow', lv);
  }

  /** クリック（短く触れる） */
  poke() {
    this.idleThought = 10;
    if (this.clickCooldown > 0) {
      // 構いすぎ。警戒中は少し引かれる
      if (this.level === 1) {
        this.addAffection(-0.3);
        this.earsBack = 1.5;
        this.glance = 0;
        this.emit('flinch');
      }
      return;
    }
    this.clickCooldown = 1.1;
    this.addAffection(1);
    if (this.level === 1) {
      this.glance = 1.4;
      this.earsBack = 0.8;
      this.emit('notice', '……（ちらりと見て、また海を見ている）');
    } else if (this.level === 2) {
      this.glance = 3;
      this.emit('meow', 2);
    } else {
      this.slowBlink = 1.2;
      this.purr = Math.max(this.purr, 0.7);
      this.bunt = 1;
      if (Math.random() < 0.4) this.emit('meow', this.level);
    }
  }

  /** 長押し（なでる）。dt ごとに呼ばれる */
  stroke(dt) {
    this.idleThought = 10;
    this.holdTime += dt;
    if (this.moving) return;
    if (this.level === 1) {
      if (this.holdTime < 1.2) this.addAffection(dt * 0.35);
      else this.earsBack = Math.max(this.earsBack, 0.5);
      this.glance = Math.max(this.glance, 0.3);
    } else {
      this.addAffection(dt * 0.75);
      this.glance = Math.max(this.glance, 0.5);
      if (this.level >= 3) this.purr = Math.min(1, this.purr + dt * 0.8);
      if (this.level >= 2) this.bunt = Math.min(1, this.bunt + dt);
      // 長くなでていると、ごろんとおなかを見せる
      if (this.level >= 3 && this.holdTime > 2.5 && !this.act && !this.moving && this.level < 4) this._startAct({ kind: 'belly', dur: 5 + Math.random() * 3 });
    }
  }
  release() { this.holdTime = 0; }

  /** 町で、すぐそばにしゃがんでいるとき（idle: 操作していない秒数） */
  crouchedNear(dt, idle, player) {
    this.player = player;
    this.playerSeen = 0;
    this.glance = Math.max(this.glance, 0.4);          // こちらを見る
    this.addAffection(dt * (idle > 3 ? 0.18 : 0.08));  // 目線を合わせて待つと、少しずつ懐く
    if (idle > 3) {
      this.bunt = Math.min(0.6, this.bunt + dt * 0.3); // 鼻先を寄せる
      if (this.level >= 3) this.purr = Math.min(0.6, this.purr + dt * 0.2);
      if (this.slowBlink <= 0 && Math.random() < dt * 0.15) this.slowBlink = 1.2;
    }
  }

  /** 何もしないで、ただ眺めている時間も親密度になる */
  patience(dt, inView) {
    if (inView && !this.moving) this.addAffection(dt * 0.12);
  }

  // ---------- 毎フレーム ----------
  update(dt, elapsed, camera) {
    furNear(this.fur, this.root, camera);
    this.clickCooldown = Math.max(0, this.clickCooldown - dt);
    this.glance = Math.max(0, this.glance - dt);
    this.earsBack = Math.max(0, this.earsBack - dt);
    this.slowBlink = Math.max(0, this.slowBlink - dt);
    this.bunt = Math.max(0, this.bunt - dt * 0.6);

    // ひとりあそび
    if (this.fixed) {
      this.playerSeen = (this.playerSeen ?? 99) + dt;
      if (this.playerSeen > 2.5) { this.player = null; if (this.home) this._returnHome(); }
    }
    this.actTimer -= dt;
    if (!this.act && !this.path.length && this.actTimer <= 0 && this.holdTime === 0) {
      const act = this._chooseAct(camera, this.player);
      if (act) this._startAct(act);
      else this.actTimer = (this.fixed ? 3 : 15) + Math.random() * 10;
    }

    // 移動
    this.moving = this.path.length > 0;
    let poseName = this._spot().pose;
    const actPose = this._actPose(dt, camera);
    if (actPose) poseName = actPose;
    if (this.moving) {
      poseName = 'stand';
      this._followPath(dt);
    } else {
      // 定位置での向き
      const spot = this._spot();
      let targetHeading = this.heading;
      if (this.act?.kind === 'approach' || this.home) targetHeading = Math.atan2(camera.position.x - this.root.position.x, camera.position.z - this.root.position.z);
      else if (spot.face === 'fixed') targetHeading = this.fixed.heading;
      else if (spot.face === 'sea') targetHeading = Math.PI + 0.25;
      else if (spot.face === 'camera') targetHeading = Math.atan2(camera.position.x - this.root.position.x, camera.position.z - this.root.position.z);
      else targetHeading = -2.3;
      this.heading = this._dampAngle(this.heading, targetHeading, 2, dt);
    }
    this.root.rotation.y = this.heading;
    this.poseName = poseName;

    // ポーズのブレンド
    const target = this.poses[poseName];
    const k = this.moving ? 8 : 3;
    for (const name in this.parts) {
      const c = this.cur[name], t = target[name];
      for (const key of ['p', 'r', 's', 'j', 'e']) {
        if (!t[key]) continue;
        for (let i = 0; i < 3; i++) c[key][i] = damp(c[key][i], t[key][i], k, dt);
      }
    }
    const tc = this.tails[poseName];
    this.tailCur.forEach((seg, i) => { seg[0] = damp(seg[0], tc[i][0], 3, dt); seg[1] = damp(seg[1], tc[i][1], 3, dt); });

    this._applyPose();
    this._animate(dt, elapsed, camera);
    placeNeck(this, camera);

    // ゴロゴロは時間とともにおさまる。Lv4 は寝息のような小さいゴロゴロ
    const basePurr = this.level === 4 && !this.moving ? 0.35 : 0;
    this.purr = Math.max(basePurr, this.purr - dt * 0.15);
    this.emit('purr', this.purr);

    // ときどき、ひとりごと
    this.idleThought -= dt;
    if (this.idleThought <= 0) {
      this.idleThought = 25 + Math.random() * 30;
      if (!this.moving && this.level >= 2 && this.level < 4 && Math.random() < 0.5) this.emit('meow', this.level);
    }
  }

  _dampAngle(a, b, lambda, dt) {
    let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (d < -Math.PI) d += Math.PI * 2;
    return a + d * (1 - Math.exp(-lambda * dt));
  }

  _followPath(dt) {
    const wp = this.path[0];
    const p = this.root.position;
    if (wp.mode === 'hop') {
      if (!this.hop) this.hop = { from: p.clone(), t: 0 };
      this.hop.t += dt / 0.55;
      const t = clamp(this.hop.t, 0, 1);
      p.lerpVectors(this.hop.from, wp.pos, t);
      p.y = lerp(this.hop.from.y, wp.pos.y, t) + Math.sin(t * Math.PI) * 0.25;
      const dir = new THREE.Vector3().subVectors(wp.pos, this.hop.from);
      this.heading = this._dampAngle(this.heading, Math.atan2(dir.x, dir.z), 10, dt);
      if (t >= 1) { this.hop = null; this.path.shift(); this.emit('land'); }
      return;
    }
    const to = new THREE.Vector3().subVectors(wp.pos, p);
    to.y = 0;
    const dist = to.length();
    const speed = 0.4;
    if (dist < 0.02) {
      p.x = wp.pos.x; p.z = wp.pos.z;
      this.path.shift();
      return;
    }
    this.heading = this._dampAngle(this.heading, Math.atan2(to.x, to.z), 6, dt);
    const step = Math.min(dist, speed * dt);
    p.addScaledVector(to.normalize(), step);
    p.y = damp(p.y, wp.pos.y, 8, dt);
    this.walkPhase += dt * 9;
  }

  _applyPose() {
    const c = this.cur;
    for (const name in this.parts) {
      const obj = this.parts[name];
      const s = c[name];
      obj.position.set(s.p[0], s.p[1], s.p[2]);
      obj.rotation.set(s.r[0], s.r[1], s.r[2]);
      if (s.s) obj.scale.set(s.s[0], s.s[1], s.s[2]);
    }
    this.tailSegs.forEach((seg, i) => { seg.rotation.set(this.tailCur[i][0], this.tailCur[i][1], 0); });
    for (const k in this.hind) this._bendHind(k, 0);
    for (const k in this.fore) { const e = this.cur[k].e; this.fore[k].elb.rotation.x = e[0]; this.fore[k].wrist.rotation.x = e[1]; }
  }

  /** 後ろ足の関節を曲げる。flex: 歩くときの、ひざ・かかとの追加の曲がり */
  _bendHind(k, flex) {
    const h = this.hind[k], j = this.cur[k].j;
    h.thigh.rotation.x = j[0] - flex * 0.35;
    h.knee.rotation.x = j[1] + flex * 0.7;
    h.hock.rotation.x = j[2] - flex * 0.35;
    // 足先は、いつも地面と平らに
    h.paw.rotation.x = -(this.legs[k].rotation.x + j[0] + j[1] + j[2]);
  }

  _animate(dt, elapsed, camera) {
    const breathe = Math.sin(elapsed * (this.level === 4 ? 1.6 : 2.4)) * 0.5 + 0.5;
    this.body.scale.y *= 1 + breathe * 0.04;
    this.body.scale.x *= 1 + breathe * 0.025;

    // 歩行
    if (this.moving && !this.hop) {
      const a = Math.sin(this.walkPhase) * 0.5;
      this.legs.fl.rotation.x = a; this.legs.br.rotation.x = a;
      this.legs.fr.rotation.x = -a; this.legs.bl.rotation.x = -a;
      // 後ろ足は、前へ振り出すときに、ひざとかかとを曲げる
      this._bendHind('bl', Math.max(0, Math.cos(this.walkPhase)));
      this._bendHind('br', Math.max(0, -Math.cos(this.walkPhase)));
      this.body.position.y += Math.abs(Math.cos(this.walkPhase)) * 0.008;
      this.head.position.y += Math.abs(Math.cos(this.walkPhase)) * 0.006;
    }

    // おなかを見せているときは、前足をくいくい
    if (this.poseName === 'belly') {
      this.legs.fl.rotation.x += Math.sin(elapsed * 3.1) * 0.25;
      this.legs.fr.rotation.x += Math.sin(elapsed * 2.7 + 1) * 0.25;
    }
    // 視線：Lv1 は基本的に遠くを見る。振り向き(glance)のときだけカメラを見る
    const wantsCamera = this.level === 4 ? 0 : (this.level === 1 ? (this.glance > 0 ? 1 : 0) : (this.moving ? 0.2 : 0.85));
    this.lookWeight = damp(this.lookWeight, wantsCamera, this.level === 1 ? 6 : 2.5, dt);
    if (this.poseName !== 'curl') {
      const local = this.root.worldToLocal(camera.position.clone());
      const headPos = this.head.position;
      // 寝転んでいるときは、頭も体と一緒に傾けたまま、首の動く範囲でだけこちらを見る
      const roll = this.cur.head.r[2], lie = clamp(Math.abs(roll), 0, 1), cr = Math.cos(roll), sr = Math.sin(roll);
      const wx = local.x - headPos.x, wy = local.y - headPos.y, dx = wx * cr + wy * sr, dy = wy * cr - wx * sr, dz = local.z - headPos.z;
      let yaw = Math.atan2(dx, dz);
      yaw = clamp(yaw, -lerp(1.3, 0.6, lie), lerp(1.3, 0.6, lie));
      const pitch = clamp(-Math.atan2(dy, Math.hypot(dx, dz)), -0.6, 0.4);
      // 遠くを見るときのぼんやりした首振り
      const idleYaw = Math.sin(elapsed * 0.23) * 0.35;
      const idlePitch = -0.1 + Math.sin(elapsed * 0.17) * 0.05;
      this.head.rotation.y = lerp(idleYaw, yaw, this.lookWeight);
      this.head.rotation.x = lerp(idlePitch, pitch, this.lookWeight);
      // 首をかしげる・すりすり
      this.head.rotation.z = Math.sin(elapsed * 0.5) * 0.08 * (this.level >= 2 ? 1 : 0) + this.bunt * Math.sin(elapsed * 3) * 0.25;
      if (lie > 0.001) this.head.quaternion.premultiply(ROLL.setFromAxisAngle(AXIS_Z, roll));
      if (this.bunt > 0) this.head.position.z += this.bunt * 0.02;
    } else {
      this.head.rotation.x += Math.sin(elapsed * 1.6) * 0.03;
    }

    // 耳
    this.ears.forEach((ear) => {
      const side = ear.userData.side;
      const back = Math.min(1, this.earsBack);
      ear.rotation.z = side * (-0.3 - back * 0.9);
      ear.rotation.x = -0.15 - back * 0.5 + (Math.sin(elapsed * 7 + side) > 0.995 ? 0.3 : 0);
    });

    // まばたき（Lv3 以上はゆっくりまばたき＝信頼のサイン、Lv4 は眠っている）
    this.nextBlink -= dt;
    if (this.nextBlink <= 0) { this.blink = 0.15; this.nextBlink = 2 + Math.random() * 4; }
    this.blink = Math.max(0, this.blink - dt);
    let eyeOpen = this.blink > 0 ? 0.1 : 1;
    if (this.slowBlink > 0) eyeOpen = 0.15 + 0.85 * Math.abs(Math.cos((1 - this.slowBlink / 1.2) * Math.PI));
    if (this.level === 3 && this.purr > 0.5) eyeOpen = 0.04;   // 目を細めて笑う
    if (this.poseName === 'curl') eyeOpen = 0.08;
    // ふだんは少しまぶたが下りている（猫ごとの重さ）。懐くほど、とろんとする
    const T = this.eyeTraits;
    const rest = T.itome ? 0.86 - (this.earsBack > 0 ? 0.25 : 0)
      : 0.08 + Math.max(0, this.level - 2) * 0.05;
    const closed = 1 - eyeOpen * (1 - rest);
    this.lidClose = damp(this.lidClose ?? closed, closed, 25, dt);
    // まぶたの縁の高さ（目の中心から上を +1）から、まぶたの回転へ
    const phi = -Math.asin(clamp(1 - 2 * this.lidClose, -1, 1));
    this.lids.forEach((l) => { l.rotation.x = phi; });

    // シッポ
    if (this.moving) {
      this.tailSegs.forEach((seg, i) => { seg.rotation.y += Math.sin(elapsed * 2 - i * 0.5) * 0.08; });
    } else if (this.level === 1) {
      // 警戒中：先っぽだけピクッ
      const flick = Math.max(0, Math.sin(elapsed * 1.3)) ** 8;
      this.tailSegs[4].rotation.x += flick * 0.6;
      this.tailSegs[5].rotation.x += flick * 0.8;
      if (this.earsBack > 0) this.tailSegs.forEach((seg, i) => { seg.rotation.y += Math.sin(elapsed * 14) * 0.1 * (i / 5); });
    } else if (LYING.has(this.poseName) && this.poseName !== 'curl' && this.level >= 2) {
      // 寝転んで、シッポで床をペシペシ（ためて、ぱしっ）
      this.slapTimer -= dt;
      if (this.slapTimer <= 0) {
        this.slap = 1;
        this.slapTimer = 0.6 + Math.random() * 1.4;
        this.emit('slap', this.root.position);
      }
      this.slap = Math.max(0, this.slap - dt * 4);
      const swing = Math.sin(this.slap * Math.PI);
      this.tailSegs.forEach((seg, i) => {
        seg.rotation.y += swing * (0.16 + i * 0.07);
        seg.rotation.x += swing * 0.14 * (i > 1 ? 1 : 0.3);
      });
    } else if (this.level === 2) {
      this.tailSegs.forEach((seg, i) => { seg.rotation.y += Math.sin(elapsed * 1.5 - i * 0.6) * 0.1; });
    } else if (this.level === 3) {
      // ペシペシ：ためて、ぱしっ
      this.slapTimer -= dt;
      if (this.slapTimer <= 0) {
        this.slap = 1;
        this.slapTimer = 0.9 + Math.random() * 1.8;
        this.emit('slap', this.root.position);
      }
      this.slap = Math.max(0, this.slap - dt * 3.5);
      const swing = Math.sin(this.slap * Math.PI) * 1.0;
      this.tailSegs.forEach((seg, i) => {
        seg.rotation.y += swing * (0.12 + i * 0.05) - 0.05;
        seg.rotation.x += swing * 0.08 * (i > 2 ? 1 : 0);
      });
    } else {
      const tip = Math.max(0, Math.sin(elapsed * 0.6)) ** 12;
      this.tailSegs[5].rotation.y += tip * 0.5;
    }
  }

  /** カメラから見えているか（「眺めている」判定用） */
  inView(camera) {
    const v = this.root.position.clone();
    v.y += 0.15;
    v.project(camera);
    return Math.abs(v.x) < 0.6 && Math.abs(v.y) < 0.7 && v.z < 1;
  }
}
