// おまかせ散策：道の網の上で行き先をでたらめに選び、ひたすら歩きつづける。
// 動かすのは walker（当たり判定・足音・石段はふだんの歩きと同じ）。ここでは「どちらへ歩くか」と「どちらを見るか」だけを決める。
// 場所を飛ぶこと（ファストトラベル・ロープウェイ・エレベーター）はしない。
import { ROADS, nearestRoad, walkable, surfaceY, upperAt, inBuilding, inSolid, terrainY } from './townMap.js';
import { clamp } from './util.js';

const NODE_STEP = 14;      // 道の点の、いちばん長いあいだ（m）
const LOOK_FREE = 4;       // 手で見回したあと、行く手に向きなおるまで（秒）
const rand = (a, b) => a + Math.random() * (b - a);
const wrap = (a) => ((((a + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);

/** 歩ける道の網。点を共有しない道の端（路地・つなぎの小径など）は、触れている道の途中につなぐ */
function buildGraph() {
  const nodes = new Map();
  const node = (x, z) => {
    const k = `${Math.round(x * 10)},${Math.round(z * 10)}`;
    let n = nodes.get(k);
    if (!n) nodes.set(k, n = { x, z, edges: [], id: nodes.size });
    return n;
  };
  const use = new Map();
  for (const r of ROADS) for (const p of r.pts) { const n = node(p[0], p[1]); use.set(n, (use.get(n) || 0) + 1); }
  // 道の端が、ほかの道の途中に触れているところ
  const cuts = new Map();
  for (const r of ROADS) for (const p of [r.pts[0], r.pts[r.pts.length - 1]]) {
    if (use.get(node(p[0], p[1])) > 1) continue;
    let best = null;
    for (const o of ROADS) {
      if (o === r) continue;
      for (let i = 0; i < o.pts.length - 1; i++) {
        const [ax, az] = o.pts[i], dx = o.pts[i + 1][0] - ax, dz = o.pts[i + 1][1] - az, l2 = dx * dx + dz * dz;
        if (l2 < 1e-4) continue;
        const t = clamp(((p[0] - ax) * dx + (p[1] - az) * dz) / l2, 0, 1), d = Math.hypot(ax + dx * t - p[0], az + dz * t - p[1]);
        if (d < o.width / 2 + r.width / 2 && (!best || d < best.d)) best = { d, o, i, t };
      }
    }
    if (!best) continue;
    const k = `${best.o.id}:${best.i}`;
    if (!cuts.has(k)) cuts.set(k, []);
    cuts.get(k).push({ t: best.t, p });
  }
  const blocked = (a, b) => {   // 上の階への階段が道をふさいでいるところ
    const L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L / 0.7));
    for (let i = 0; i <= n; i++) { const x = a.x + (b.x - a.x) * i / n, z = a.z + (b.z - a.z) * i / n; if (onStair(x, z)) return true; }
    return false;
  };
  const link = (a, b, road) => {
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (a === b || len < 0.01 || blocked(a, b)) return;
    const e = { a, b, len, road, walked: 0, inside: inBuilding((a.x + b.x) / 2, (a.z + b.z) / 2) };
    a.edges.push(e); b.edges.push(e);
  };
  for (const r of ROADS) for (let i = 0; i < r.pts.length - 1; i++) {
    const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1], len = Math.hypot(bx - ax, bz - az);
    const at = (cuts.get(`${r.id}:${i}`) || []).slice();
    const n = Math.ceil(len / NODE_STEP);
    for (let k = 1; k < n; k++) at.push({ t: k / n });
    at.sort((p, q) => p.t - q.t);
    let prev = node(ax, az);
    for (const c of at) {
      const m = node(ax + (bx - ax) * c.t, az + (bz - az) * c.t);
      if (c.p) link(node(c.p[0], c.p[1]), m, r);
      link(prev, m, r);
      prev = m;
    }
    link(prev, node(bx, bz), r);
  }
  // それでも離れている島（千光寺山の頂上の石段など）は、まっすぐ歩ける近さなら、つなぐ
  const all = [...nodes.values()].filter((n) => n.edges.length), group = new Map(), groups = [];
  for (const n of all) {
    if (group.has(n)) continue;
    const g = [n];
    group.set(n, g);
    for (let i = 0; i < g.length; i++) for (const e of g[i].edges) { const v = e.a === g[i] ? e.b : e.a; if (!group.has(v)) { group.set(v, g); g.push(v); } }
    groups.push(g);
  }
  const main = groups.reduce((a, b) => (b.length > a.length ? b : a));
  for (const g of groups) {
    if (g === main) continue;
    const pairs = [];
    for (const a of g) for (const b of main) { const d = Math.hypot(a.x - b.x, a.z - b.z); if (d < 9) pairs.push({ a, b, d }); }
    const p = pairs.sort((q, w) => q.d - w.d).find((q) => clearLine(q.a.x, q.a.z, q.b.x, q.b.z));
    if (p) link(p.a, p.b, p.a.edges[0].road);
  }
  return all;
}

export class Stroll {
  /** crossings：踏切（down が遮断機の下りぐあい）、spots：地図の名所、onStop(理由)：自分から止まったとき */
  constructor({ walker, controls, crossings, spots, onStop }) {
    Object.assign(this, { walker, controls, crossings, spots, onStop });
    this.on = false;
    this.path = [];
    this.seen = [];     // 最近行った名所
  }

  start() {
    this.nodes ??= buildGraph();
    this.on = true;
    this.fails = 0;
    this._reset();
  }

  stop() {
    this.on = false;
    this.path = [];
    this.walker.auto = null;
  }

  _reset() {
    this.path = [];
    this.i = 0;
    this.rest = 0;
    this.goal = null;
    this.watch = { t: 0, x: this.walker.x, z: this.walker.z };
    this.breather = rand(70, 150);
    this.last = { x: this.walker.x, z: this.walker.z };
  }

  /** 道の外や上の階から、近くの道まで（歩けるところを、道に近いほうから順に広げて探す。かける時間には上限をつける） */
  _toRoad(S = 0.5, until = performance.now() + 150) {
    const w = this.walker, key = (i, j, u) => `${i},${j},${u == null ? '' : Math.round(u)}`;
    const heap = new Heap(), seen = new Set([key(0, 0, w.upper)]);
    heap.push(0, { i: 0, j: 0, n: 0, upper: w.upper, from: null });
    while (heap.size && performance.now() < until) {
      const c = heap.pop()[1], x = w.x + c.i * S, z = w.z + c.j * S;
      if (c.upper == null && nearestRoad(x, z).inside < (S < 0.5 ? -0.02 : -0.25)) {
        const out = [];
        for (let p = c; p; p = p.from) out.push({ x: w.x + p.i * S, z: w.z + p.j * S });
        return out.reverse();
      }
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const i = c.i + di, j = c.j + dj, qx = w.x + i * S, qz = w.z + j * S;
        let st = { upper: c.upper };
        for (let f = 0.25; st && f <= 1; f += 0.25) st = w._step(x + di * S * f, z + dj * S * f, st.upper);   // 点と点のあいだの、うすい壁や手すりも
        if (!st) continue;
        const k = key(i, j, st.upper);
        if (seen.has(k)) continue;
        seen.add(k);
        const n = c.n + S;
        heap.push(n + (st.upper == null ? Math.max(0, nearestRoad(qx, qz).inside) : 0), { i, j, n, upper: st.upper, from: c });
      }
    }
    return S > 0.25 ? this._toRoad(0.25, performance.now() + 150) : null;   // 細いすき間は、目を細かくしてもう一度
  }

  /** (x, z) からまっすぐ行ける、近くの網の点 */
  _nodeNear(x, z) {
    const near = this.nodes.map((n) => [Math.hypot(n.x - x, n.z - z), n]).filter((q) => q[0] < 45).sort((a, b) => a[0] - b[0]).slice(0, 24);
    return near.find(([d, n]) => clearLine(x, z, n.x, n.z, d))?.[1] ?? null;
  }

  /** つぎの行き先と道すじ。歩いていない道・知らない名所を選びやすくして、同じところを回らないように */
  _plan() {
    const w = this.walker;
    let lead = [];
    if (w.upper != null || nearestRoad(w.x, w.z).inside > 0) {
      lead = this._toRoad();
      if (!lead) return false;
    }
    const at = lead[lead.length - 1] ?? w, src = this._nodeNear(at.x, at.z);
    if (!src) return false;
    // 道ごとに、気まぐれな重みをつけて（最短の道ばかりにならないように）道すじをひろげる
    const whim = new Map(), dir = [-Math.sin(this.controls.yaw), -Math.cos(this.controls.yaw)];
    const cost = (e) => {
      if (!whim.has(e.road)) whim.set(e.road, rand(0.6, 2) * (e.road.kind === 'trunk' ? 2 : 1));
      return e.len * whim.get(e.road) * (1 + Math.min(4, e.walked) * 0.9) * (e.inside ? 6 : 1);
    };
    const best = new Map([[src, { c: 0, len: 0, e: null, from: null }]]), heap = new Heap();
    heap.push(0, src);
    const done = [];
    while (heap.size && done.length < 2600) {
      const [c, u] = heap.pop(), b = best.get(u);
      if (c > b.c || b.done) continue;
      b.done = true;
      done.push(u);
      if (b.len > 900) continue;
      for (const e of u.edges) {
        const v = e.a === u ? e.b : e.a;
        // 出だしで、来た道をすぐ引き返さない
        const back = !b.e && (v.x - u.x) * dir[0] + (v.z - u.z) * dir[1] < -0.5 * e.len ? 60 : 0;
        const nc = c + cost(e) + back, o = best.get(v);
        if (!o || nc < o.c) { best.set(v, { c: nc, len: b.len + e.len, e, from: u }); heap.push(nc, v); }
      }
    }
    // 行き先の候補：でたらめな点と、近くの名所
    const far = done.filter((n) => best.get(n).len > 120);
    const pool = far.length ? far : done.filter((n) => n !== src);
    if (!pool.length) return false;
    let pick = null;
    if (Math.random() < 0.5) {
      const list = this.spots().filter((s) => s.upper === undefined && !this.seen.includes(s.name)).map((s) => {
        let n = null, d = 12;
        for (const q of far) { const k = Math.hypot(q.x - s.x, q.z - s.z); if (k < d) { d = k; n = q; } }
        return n && { n, s };
      }).filter(Boolean);
      if (list.length) pick = list[Math.floor(Math.random() * list.length)];
    }
    if (!pick) {
      for (let k = 0; k < 8; k++) {
        const n = pool[Math.floor(Math.random() * pool.length)], fresh = Math.random() / (1 + n.edges.reduce((s, e) => s + e.walked, 0) / n.edges.length);
        if (!pick || fresh > pick.fresh) pick = { n, fresh };
      }
    }
    if (pick.s) { this.seen.push(pick.s.name); if (this.seen.length > 24) this.seen.shift(); }
    const chain = [];
    for (let u = pick.n; u; u = best.get(u).from) chain.push([u, best.get(u).e]);
    chain.reverse();
    const pts = [{ x: w.x, z: w.z, half: 0 }, ...lead.map((p) => ({ ...p, half: 0, tight: true }))];
    for (const [n, e] of chain) { if (e) { pts[pts.length - 1].half ||= e.road.width / 2; pts[pts.length - 1].covered ||= e.road.covered; } pts.push({ x: n.x, z: n.z, half: e ? e.road.width / 2 : 0, covered: e?.road.covered, e }); }
    if (pick.s && clearLine(pick.n.x, pick.n.z, pick.s.x, pick.s.z)) pts.push({ x: pick.s.x, z: pick.s.z, half: 0 });
    this.goal = pick.s ?? null;
    this.path = lanes(pts);
    this.i = 0;
    return true;
  }

  /** busy：地図・お店などの画面を開いている、話している、なでているあいだは立ち止まる */
  update(dt, busy = false) {
    const w = this.walker, c = this.controls;
    if (!this.on) return;
    w.auto = null;
    if (!w.enabled || w.seat || w.crouching || w.paused || busy) { this.watch.t = 0; return; }
    // 地図で飛んだ・自分で歩いたなど、道すじから離れていたら考えなおす
    if (Math.hypot(w.x - this.last.x, w.z - this.last.z) > 5) this._reset();
    this.last = { x: w.x, z: w.z };
    if (w.manual) { this.path = []; this.hold = 1.5; this.watch = { t: 0, x: w.x, z: w.z }; return; }
    if (this.hold > 0) { this.hold -= dt; return; }
    const free = (performance.now() - c.lastLook) / 1000 < LOOK_FREE || c.dragging;   // 手で見回しているあいだは、視線にさわらない
    const face = (yaw, pitch, rate) => {
      if (free) return;
      c.targetYaw += clamp(wrap(yaw - c.targetYaw) * 1.7, -rate, rate) * dt;
      c.targetPitch += clamp((pitch - c.targetPitch) * 1.2, -0.35, 0.35) * dt;
    };
    if (this.rest > 0) { this.rest -= dt; face(this.restYaw, this.restPitch, 0.7); this.watch.t = 0; return; }
    if (this.i >= this.path.length) {
      if (this.path.length) { this._arrive(); return; }
      if (!this._plan()) { this.stop(); this.onStop?.(w.upper != null ? 'upper' : 'lost'); return; }
    }
    const P = this.path;
    // 目あての点を先へ送る（曲がり角で、少し内側を回るくらいに）
    while (this.i < P.length && Math.hypot(P[this.i].x - w.x, P[this.i].z - w.z) < (P[this.i].tight ? 0.3 : 1.2)) { if (P[this.i].e) P[this.i].e.walked++; this.i++; }
    if (this.i >= P.length) return;
    const t = P[this.i], dx = t.x - w.x, dz = t.z - w.z, d = Math.hypot(dx, dz) || 1;
    // 遮断機が下りている踏切の手前では待つ
    const gate = this.crossings().find((q) => {
      const r = Math.hypot(q.x - w.x, q.z - w.z);
      return q.down > 0.1 && r > 5 && r < 8 && (q.x - w.x) * dx + (q.z - w.z) * dz > 0.5 * r * d;
    });
    const ahead = P[Math.min(P.length - 1, this.i + 3)], ax = ahead.x - w.x, az = ahead.z - w.z, ad = Math.hypot(ax, az);
    const slope = ad > 1 ? Math.atan2(surfaceY(ahead.x, ahead.z) - surfaceY(w.x, w.z), ad) : 0;
    const yaw = ad > 0.8 ? yawTo(ax, az) : yawTo(dx, dz);
    this.sway = (this.sway || 0) + dt;
    face(yaw + Math.sin(this.sway * 0.31) * 0.13, clamp(slope * 0.55 - 0.03, -0.3, 0.26), 1.5);
    if (gate) { this.watch.t = 0; return; }
    // 大きく曲がるときは、向きなおりながらゆっくり
    const off = free ? 0 : Math.abs(wrap(yaw - c.yaw)), v = clamp(1.35 - off * 0.75, 0.12, 1);
    w.auto = { x: dx / d * v, z: dz / d * v };
    // ときどき立ち止まって、低いほう（海の見えるほう）をながめる
    this.breather -= dt;
    if (this.breather < 0) {
      this.breather = rand(80, 170);
      const side = [-1, 1].map((s) => ({ s, y: terrainY(w.x - Math.sin(yaw + s * 1.3) * 25, w.z - Math.cos(yaw + s * 1.3) * 25) })).sort((a, b) => a.y - b.y)[0].s;
      this._rest(yaw + side * rand(0.5, 1.1), -0.05, rand(3, 5));
    }
    // 進めていないなら、考えなおす
    this.watch.t += dt;
    if (this.watch.t > 3) {
      if (Math.hypot(w.x - this.watch.x, w.z - this.watch.z) < 0.5) {
        for (let k = this.i; k < Math.min(P.length, this.i + 12); k++) if (P[k].e) P[k].e.walked += 6;
        this.path = [];
        if (++this.fails > 6) { this.stop(); this.onStop?.('lost'); return; }
      } else this.fails = 0;
      this.watch = { t: 0, x: w.x, z: w.z };
    }
  }

  _rest(yaw, pitch, sec) { this.rest = sec; this.restYaw = yaw; this.restPitch = pitch; }

  /** 着いたら、ひと息ついて次へ。名所なら、そちらを見る */
  _arrive() {
    const g = this.goal;
    this.path = [];
    if (g) this._rest(g.yaw, g.pitch ?? -0.04, rand(4, 6.5));
    else this._rest(this.controls.targetYaw + rand(-0.7, 0.7), -0.04, rand(1, 2.5));
  }
}

/** 上の階への階段の上か（上の階のないところがほとんどなので、先にそれだけ見る） */
const onStair = (x, z) => !!upperAt(x, z) && !!upperAt(x, z, surfaceY(x, z))?.stair;

function clearLine(ax, az, bx, bz, d = Math.hypot(bx - ax, bz - az)) {
  const n = Math.ceil(d / 0.5);
  for (let i = 1; i <= n; i++) {
    const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n;
    if (!walkable(x, z) || onStair(x, z)) return false;
  }
  return true;
}

/** 点の列を約1mおきにして、広い道では右の端に寄せる（車道のまん中を歩かないように） */
function lanes(pts) {
  const out = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.round(L));
    if (L < 0.01) { if (b.e && out.length) out[out.length - 1].e = b.e; continue; }
    const half = b.half, lane = b.covered ? 0.5 : half > 1.6 ? half - 0.9 : 0;
    for (let k = 1; k <= n; k++) out.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n, dx: (b.x - a.x) / L, dz: (b.z - a.z) / L, lane, tight: b.tight, e: k === n ? b.e : null });
  }
  const at = (i) => out[clamp(i, 0, out.length - 1)];
  const moved = out.map((p, i) => {
    if (p.tight) return p;
    let lane = 0, dx = 0, dz = 0;
    for (let k = -3; k <= 3; k++) { const q = at(i + k); lane += q.lane / 7; dx += q.dx; dz += q.dz; }
    if (i > out.length - 4) lane *= (out.length - 1 - i) / 4;
    const l = Math.hypot(dx, dz);
    if (l < 1) return p;
    for (const f of [1, 0.5, 0]) {
      const x = p.x - dz / l * lane * f, z = p.z + dx / l * lane * f;
      if (f === 0 || (nearestRoad(x, z).inside < -0.3 && !inSolid(x, z))) return { x, z, e: p.e };
    }
    return p;
  });
  return moved;
}

class Heap {
  constructor() { this.h = []; }
  get size() { return this.h.length; }
  push(c, v) { const h = this.h; let i = h.push([c, v]) - 1; while (i > 0) { const j = (i - 1) >> 1; if (h[j][0] <= h[i][0]) break; [h[i], h[j]] = [h[j], h[i]]; i = j; } }
  pop() {
    const h = this.h, top = h[0], last = h.pop();
    if (h.length) {
      h[0] = last;
      for (let i = 0; ;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < h.length && h[l][0] < h[m][0]) m = l; if (r < h.length && h[r][0] < h[m][0]) m = r; if (m === i) break; [h[i], h[m]] = [h[m], h[i]]; i = m; }
    }
    return top;
  }
}
