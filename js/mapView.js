// 手帳の地図：実データ（OpenStreetMap＋国土地理院の標高）から、海・陸・道・線路・名所を描く。
// 名所の印か名前を押すと、その場所へ移動できる。地図の道を押すと、そこへ行くか、お気に入りに登録できる。
import { drawCatFace } from './zukan.js';
import { DATA, SEA_Y, ROADS, OTHER_ROADS, RAILS, ARCADE_ROADS, EAST_ARCADES, FERRY_PIERS, ATTRIBUTION, KOJI } from './townMap.js';

import { spots, roadSpot, Favorites, CATEGORIES, FAV_MAX, FAV_NAME } from './spots.js';

// 表示する範囲（U2 のある西の町〜浄土寺・海龍寺、北の坂から尾道水道まで）。西を左に描く
const X_WEST = 1010, X_EAST = -1160;
const Z_NORTH = 560, Z_SOUTH = -930;
const ZOOMS = [0.55, 0.8, 1.15, 1.7];   // 1m が何 px か（CSS px）

const STYLE = {
  stone: { color: '#8a6a4a', dash: [3, 2], min: 1.2 },
  tile: { color: '#b07038', dash: [], min: 2 },
  asphalt: { color: '#8d8f94', dash: [], min: 1.4 },
};

/** 標高から陸と海の下絵を1回だけ作る */
function baseImage() {
  const { nx, nz, b64 } = DATA.dem;
  const c = document.createElement('canvas');
  c.width = nx;
  c.height = nz;
  const g = c.getContext('2d');
  const img = g.createImageData(nx, nz);
  const bin = atob(b64);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const v = ((bin.charCodeAt(k * 2) | (bin.charCodeAt(k * 2 + 1) << 8)) << 16 >> 16) / 10;
      const above = v - SEA_Y;
      // 画像は左が西（x が大きい）、上が北（z が大きい）
      const px = (nx - 1 - i), py = (nz - 1 - j);
      const o = (py * nx + px) * 4;
      if (above < 0.3) { img.data[o] = 201; img.data[o + 1] = 219; img.data[o + 2] = 224; }
      else {
        const t = Math.min(1, above / 140);
        img.data[o] = 241 - t * 60; img.data[o + 1] = 234 - t * 40; img.data[o + 2] = 219 - t * 80;
      }
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

export class MapView {
  constructor({ canvas, list, tabs, pick, scroll, zoomIn, zoomOut, here, onTravel, cats, onVisitCat, koji, lamps = () => [] }) {
    Object.assign(this, { canvas, list, tabs, pick, scroll, here, koji, onTravel, onVisitCat, lamps });
    this.cats = cats || (() => []);
    this.faces = new Map();
    this.player = { x: 0, z: 0, yaw: 0 };
    this.markers = [];
    this.base = null;
    this.fav = new Favorites();
    this.tab = null;
    this.zoom = 1;
    this.pin = null;
    canvas.addEventListener('click', (e) => {
      const r = canvas.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      // いちばん近い印（指でも押せる広さ）
      let hit = null;
      for (const m of this.markers) { const d = Math.hypot(m.sx - mx, m.sy - my); if (d < (m.r || 13) && (!hit || d < hit.d)) hit = { ...m, d }; }
      if (hit?.cat) return this.onVisitCat(hit.cat);
      const spot = hit ? hit.place : roadSpot(X_WEST - mx / this.k, Z_NORTH - my / this.k);
      if (!spot) { this.setPin(null); this.say('近くに、歩ける道がありません', 2500); return; }
      this.setPin(spot);
    });
    zoomIn.addEventListener('click', () => this.setZoom(this.zoom + 1));
    zoomOut.addEventListener('click', () => this.setZoom(this.zoom - 1));
    this.zoomBtns = [zoomIn, zoomOut];
    here.addEventListener('click', () => { if (this.player.spot) this.register(this.player.spot); });
    for (const c of CATEGORIES) {
      const b = document.createElement('button');
      b.textContent = c.label;
      b.dataset.cat = c.id;
      b.setAttribute('role', 'tab');
      b.addEventListener('click', () => { this.tab = c.id; this.fillList(); });
      tabs.appendChild(b);
    }
  }

  /** お気に入りに足す */
  register(spot) {
    if (this.fav.full) { this.say(`お気に入りは ${FAV_MAX} か所までです。どれかを消してから、登録してください`, 4000); return; }
    // 名前のない路地は、近くの場所の名をつける（あとで変えられる）
    let name = spot.name;
    if (!/のあたり|　|場|駅|の道/.test(name) && !spots(this.lamps()).some((p) => p.name === name) && ![...ARCADE_ROADS, ...EAST_ARCADES].some((a) => a.name === name)) {
      let near = null;
      for (const p of spots(this.lamps())) { const d = Math.hypot(p.x - spot.x, p.z - spot.z); if (d < 160 && (!near || d < near.d)) near = { d, name: p.name.replace(/（.*）/, '') }; }
      if (near) name = `${near.name}の近く`;
    }
    const f = this.fav.add({ ...spot, name });
    this.tab = 'fav';
    this.setPin(null);
    this.fillList();
    this.say(f.saved ? `「${f.name}」を、お気に入りに登録しました` : `「${f.name}」を登録しました（このブラウザでは保存できないため、ページを閉じると消えます）`, 3500);
  }

  /** 地図の上に、ひとことお知らせ */
  say(text, ms = 3000) {
    clearTimeout(this.sayTimer);
    this.pick.replaceChildren(text);
    this.pick.classList.add('on');
    this.sayTimer = setTimeout(() => { if (!this.pin) this.pick.classList.remove('on'); }, ms);
  }

  /** 地図で選んだ場所：行く／お気に入りに登録 */
  setPin(spot) {
    this.pin = spot;
    clearTimeout(this.sayTimer);
    this.pick.replaceChildren();
    if (spot) {
      const name = document.createElement('span');
      name.textContent = spot.name;
      const go = document.createElement('button');
      go.textContent = 'ここへ行く';
      go.className = 'go';
      go.addEventListener('click', () => this.onTravel(spot));
      this.pick.append(name, go);
      if (!this.fav.list.includes(spot)) {
        const add = document.createElement('button');
        add.textContent = '★ 登録';
        add.addEventListener('click', () => this.register(spot));
        this.pick.append(add);
      }
    }
    this.pick.classList.toggle('on', !!spot);
    this.draw();
  }

  setZoom(z) {
    z = Math.max(0, Math.min(ZOOMS.length - 1, z));
    if (z === this.zoom) return;
    // 見ている真ん中を保つ
    const sc = this.scroll, wx = (sc.scrollLeft + sc.clientWidth / 2) / this.k, wy = (sc.scrollTop + sc.clientHeight / 2) / this.k;
    this.zoom = z;
    this.draw();
    sc.scrollLeft = wx * this.k - sc.clientWidth / 2;
    sc.scrollTop = wy * this.k - sc.clientHeight / 2;
  }

  /** 地図を開く：いまいる場所を真ん中に。player.spot は、お気に入りに登録できる「いまいる場所」（部屋の中では null） */
  open(player) {
    this.player = player;
    this.tab ||= this.fav.list.length ? 'fav' : 'sight';
    this.here.disabled = !player.spot;
    this.setPin(null);
    this.fillList();
    const sc = this.scroll;
    sc.scrollLeft = (X_WEST - player.x) * this.k - sc.clientWidth / 2;
    sc.scrollTop = (Z_NORTH - player.z) * this.k - sc.clientHeight / 2;
  }

  /** 選んだ分類の、場所の一覧 */
  fillList() {
    this.tabs.querySelectorAll('button').forEach((b) => { const on = b.dataset.cat === this.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    const button = (text, fn, cls = '') => { const b = document.createElement('button'); b.textContent = text; b.className = cls; b.addEventListener('click', fn); return b; };
    const note = (text) => { const p = document.createElement('p'); p.className = 'map-note'; p.textContent = text; return p; };
    let items;
    if (this.tab === 'fav') {
      items = this.fav.list.map((f) => {
        const row = document.createElement('span');
        row.className = 'fav';
        const go = button(`★ ${f.name}`, () => this.onTravel(f), 'fav-go');
        const edit = button('✎', () => {
          const input = document.createElement('input');
          input.value = f.name; input.maxLength = FAV_NAME; input.setAttribute('aria-label', 'お気に入りの名前');
          let done = false;
          const finish = (ok) => { if (done) return; done = true; if (ok) this.fav.rename(f, input.value); this.fillList(); this.draw(); };
          input.addEventListener('keydown', (e) => { if (e.isComposing) return; if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); e.stopPropagation(); });
          input.addEventListener('blur', () => finish(true));
          go.replaceWith(input);
          input.focus(); input.select();
        }, 'fav-sub');
        edit.setAttribute('aria-label', `${f.name} の名前を変える`);
        // 消すのは、2回押してから（まちがえて消さないように）
        const del = button('×', () => {
          if (del.dataset.sure) { this.fav.remove(f); if (this.pin === f) this.setPin(null); this.fillList(); this.draw(); return; }
          del.dataset.sure = '1'; del.textContent = '消す？'; del.classList.add('sure');
          setTimeout(() => { delete del.dataset.sure; del.textContent = '×'; del.classList.remove('sure'); }, 3000);
        }, 'fav-sub');
        del.setAttribute('aria-label', `${f.name} を消す`);
        row.append(go, edit, del);
        return row;
      });
      items.push(note(this.fav.list.length ? `${this.fav.list.length} / ${FAV_MAX} か所` : `好きな場所を ${FAV_MAX} か所まで登録できます。「いまいる場所を登録」を押すか、地図の道を押して「★ 登録」を選んでください。`));
    } else if (this.tab === 'cat') {
      const friends = this.cats();
      items = friends.map((e) => button(`🐾 ${e.name}`, () => this.onVisitCat(e)));
      if (!friends.length) items.push(note('すっかり仲良くなった猫がいると、ここから会いにいけます。'));
    } else items = spots(this.lamps()).filter((p) => p.cat === this.tab).map((p) => button(p.name, () => this.onTravel(p)));
    this.list.replaceChildren(...items);
  }

  draw() {
    if (!this.base) this.base = baseImage();
    const spanX = X_WEST - X_EAST, spanZ = Z_NORTH - Z_SOUTH;
    // 画面より広く描いて、たてよこにスクロール
    const k = (this.k = ZOOMS[this.zoom]), cssW = spanX * k;
    this.zoomBtns[0].disabled = this.zoom === ZOOMS.length - 1;
    this.zoomBtns[1].disabled = this.zoom === 0;
    const cssH = spanZ * k;
    const dpr = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(9e6 / (cssW * cssH)));   // 大きくしすぎない（スマホの記憶に収める）
    const c = this.canvas;
    c.width = cssW * dpr;
    c.height = cssH * dpr;
    c.style.width = cssW + 'px';
    c.style.height = cssH + 'px';
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sx = (x) => (X_WEST - x) * k;
    const sy = (z) => (Z_NORTH - z) * k;

    // 下絵（DEM のグリッドを地図の範囲に合わせて貼る）
    const { x0, z0, step, nx, nz } = DATA.dem;
    const xw = x0 + (nx - 1) * step, zn = z0 + (nz - 1) * step;
    g.imageSmoothingEnabled = true;
    g.drawImage(this.base, sx(xw), sy(zn), (xw - x0) * k, (zn - z0) * k);

    // 道（見えるだけの道は細く薄く）
    const drawRoad = (road, alpha) => {
      const st = STYLE[road.surface];
      g.globalAlpha = alpha;
      g.strokeStyle = road.covered ? '#c0602a' : st.color;
      g.lineWidth = Math.max(st.min, road.width * k * 1.1);
      g.setLineDash(st.dash);
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.beginPath();
      road.pts.forEach(([x, z], i) => (i ? g.lineTo(sx(x), sy(z)) : g.moveTo(sx(x), sy(z))));
      g.stroke();
    };
    OTHER_ROADS.forEach((r) => drawRoad(r, 0.35));
    ROADS.forEach((r) => drawRoad(r, 1));
    EAST_ARCADES.forEach((r) => drawRoad({ ...r, surface: 'tile', covered: true }, 1));
    g.globalAlpha = 1;
    g.setLineDash([]);

    // 線路
    for (const rail of RAILS) {
      for (const [w, col, dash] of [[3, '#3a3a3a', []], [1.6, '#f1eadb', [5, 5]]]) {
        g.strokeStyle = col;
        g.lineWidth = w;
        g.setLineDash(dash);
        g.beginPath();
        rail.pts.forEach(([x, z], i) => (i ? g.lineTo(sx(x), sy(z)) : g.moveTo(sx(x), sy(z))));
        g.stroke();
      }
    }
    g.setLineDash([]);

    // 名前
    g.font = '11px "Shippori Mincho", serif';
    g.textAlign = 'center';
    g.fillStyle = '#6a3a1a';
    for (const r of [...ARCADE_ROADS, ...EAST_ARCADES]) {
      if (!r.name) continue;
      const m = r.pts[Math.floor(r.pts.length / 2)];
      g.fillText(r.name, sx(m[0]), sy(m[1]) + 14);
    }
    g.fillStyle = '#4a6a76';
    g.font = '13px "Shippori Mincho", serif';
    g.fillText('尾道水道', sx(-60), sy(-500));
    g.font = '11px "Shippori Mincho", serif';
    g.fillText('向島', sx(150), sy(-735));
    FERRY_PIERS.forEach((p) => g.fillText('渡船', sx(p.x), sy(p.z) + 14));

    // 古寺めぐりの道（点線）と、お寺の印（お参りしたお寺は朱の印）
    g.save();
    g.strokeStyle = 'rgba(168,58,40,0.75)';
    g.lineWidth = 2;
    g.setLineDash([4, 4]);
    for (const t of KOJI) {
      if (t.route.length < 2) continue;
      g.beginPath();
      t.route.forEach(([x, z], i) => (i ? g.lineTo(sx(x), sy(z)) : g.moveTo(sx(x), sy(z))));
      g.stroke();
    }
    g.restore();
    for (const t of KOJI) {
      const x = sx(t.x), y = sy(t.z), done = this.koji?.has(t.name);
      g.fillStyle = done ? '#b83a2a' : '#f6f0e4';
      g.strokeStyle = '#8a2a1e';
      g.lineWidth = 1.5;
      g.beginPath(); g.rect(x - 4, y - 4, 8, 8); g.fill(); g.stroke();
    }
    if (this.koji) {
      g.fillStyle = '#8a2a1e';
      g.font = '12px "Shippori Mincho", serif';
      g.textAlign = 'left';
      g.fillText(`古寺めぐり　${this.koji.count} / ${this.koji.total}`, 12, 22);
    }

    // 名所の印
    this.markers = [];
    g.textAlign = 'left';
    const DOT = { sight: '#f1eadb', temple: '#e8c0a8', shop: '#f0d890', town: '#b8d4dc' };
    g.font = '11px "Shippori Mincho", serif';
    const used = [];   // 名前どうしが重ならないように（入らない名前は、拡大すると出る）
    const label = (text, x, y, color) => {
      const w = g.measureText(text).width, tries = [[8, 4], [-w - 8, 4], [-w / 2, -9], [-w / 2, 17]];
      for (const [ox, oy] of tries) {
        const b = [x + ox - 1, y + oy - 10, x + ox + w + 1, y + oy + 3];
        if (b[0] < 0 || b[2] > cssW || used.some((u) => b[0] < u[2] && b[2] > u[0] && b[1] < u[3] && b[3] > u[1])) continue;
        used.push(b);
        g.lineWidth = 3; g.strokeStyle = 'rgba(246,240,228,0.85)'; g.strokeText(text, x + ox, y + oy);
        g.fillStyle = color; g.fillText(text, x + ox, y + oy);
        return;
      }
    };
    const all = spots(this.lamps());
    for (const p of [...all, ...this.fav.list]) used.push([sx(p.x) - 5, sy(p.z) - 5, sx(p.x) + 5, sy(p.z) + 5]);
    for (const p of all) {
      const x = sx(p.x), y = sy(p.z);
      g.fillStyle = DOT[p.cat];
      g.strokeStyle = '#2a2420';
      g.lineWidth = 1.5;
      g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill(); g.stroke();
      this.markers.push({ sx: x, sy: y, place: p });
    }
    const star = (x, y, R) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? R * 0.45 : R; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); };
    for (const f of this.fav.list) {
      const x = sx(f.x), y = sy(f.z);
      g.fillStyle = '#e8a020'; g.strokeStyle = '#5a3208'; g.lineWidth = 1.5;
      star(x, y, 10); g.fill(); g.stroke();
      this.markers.push({ sx: x, sy: y, place: f, r: 15 });
      label(f.name, x + 3, y, '#7a4206');
    }
    for (const p of [...all].sort((a, b) => (b.id === 'house') - (a.id === 'house') || (b.cat === 'sight') - (a.cat === 'sight'))) label(p.id === 'house' ? '空き家' : p.name, sx(p.x), sy(p.z), '#2a2420');

    // すっかり懐いた猫の居場所（押すと会いにいける）
    const friends = this.cats();
    g.font = '11px "Shippori Mincho", serif';
    for (const e of friends) {
      const p = e.cat.root.position;
      const x = sx(p.x), y = sy(p.z);
      if (!this.faces.has(e.coat)) {
        const fc = document.createElement('canvas');
        fc.width = fc.height = 64;
        drawCatFace(fc, e.coat);
        this.faces.set(e.coat, fc);
      }
      g.fillStyle = 'rgba(244,239,230,0.92)';
      g.strokeStyle = '#c0602a';
      g.lineWidth = 1.5;
      g.beginPath(); g.arc(x, y, 12, 0, Math.PI * 2); g.fill(); g.stroke();
      g.drawImage(this.faces.get(e.coat), x - 11, y - 12, 22, 22);
      g.fillStyle = '#7a3a1a';
      g.fillText(e.name, x + 15, y + 4);
      this.markers.push({ sx: x, sy: y, cat: e });
    }
    // 選んだ場所のしるし
    if (this.pin) {
      const x = sx(this.pin.x), y = sy(this.pin.z);
      g.fillStyle = '#c23a2a'; g.strokeStyle = '#fff'; g.lineWidth = 1.5;
      g.beginPath(); g.arc(x, y - 16, 7, Math.PI * 0.85, Math.PI * 0.15); g.lineTo(x, y); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y - 16, 2.6, 0, Math.PI * 2); g.fill();
    }

    // 出典
    g.font = '9px sans-serif';
    g.fillStyle = 'rgba(40,40,40,0.75)';
    g.textAlign = 'right';
    g.fillText(ATTRIBUTION, cssW - 6, cssH - 6);

    // 現在地（yaw=0 は南、yaw が増えると東を向く）
    const px = sx(this.player.x), py = sy(this.player.z);
    g.save();
    g.translate(px, py);
    g.rotate(Math.PI - this.player.yaw);
    g.fillStyle = '#c23a2a';
    g.beginPath(); g.moveTo(0, -10); g.lineTo(6, 6); g.lineTo(0, 3); g.lineTo(-6, 6); g.closePath(); g.fill();
    g.restore();
  }
}
