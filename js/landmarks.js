// 名所の建物を、地図の輪郭に合わせて組む：尾道市役所（歩いて屋上まで上がれる）と、尾道市立美術館
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTexture, seededRandom } from './util.js';
import { litMaterial, skin, surf } from './lookMaterials.js';
import { lam, labelTexture, instancedBoxes } from './townKit.js';
import { addUpper, addSolid, groundY, surfaceY, nearestRoad, CITY } from './townMap.js';

/** 地図から飛ぶときに立つ場所（建てたときに決まる） */
export const LANDMARKS = {};

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const join = (list) => mergeGeometries(list.map((g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n; }));
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const bar = (a, b, r, seg = 6) => { const d = V().subVectors(b, a); return new THREE.CylinderGeometry(r, r, d.length(), seg).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); };

/** 角の丸い長方形 R=[x0,x1,z0,z1] のふち。点と、外向きの向き */
function ring([x0, x1, z0, z1], rad, seg = 6) {
  const out = [], r = Math.min(rad, (x1 - x0) / 2 - 0.01, (z1 - z0) / 2 - 0.01);
  for (const [cx, cz, a0] of [[x1 - r, z1 - r, 0], [x0 + r, z1 - r, 1], [x0 + r, z0 + r, 2], [x1 - r, z0 + r, 3]]) {
    for (let k = 0; k <= seg; k++) { const a = (a0 + k / seg) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); out.push([cx + c * r, cz + s * r, c, s]); }
  }
  return out;
}
/** ふちにそって断面 [[外へ, 高さ]…] を1周させた面 */
function sweep(path, profile, open = false, base = 0) {
  const prof = profile.map(([o, y]) => [o, y + base]);
  const pos = [], uv = [], n = path.length;
  let run = 0;
  for (let i = 0; i < n - (open ? 1 : 0); i++) {
    const a = path[i], b = path[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let k = 0; k < prof.length - 1; k++) {
      const [o0, y0] = prof[k], [o1, y1] = prof[k + 1], P = (q, o, y) => [q[0] + q[2] * o, y, q[1] + q[3] * o], A = P(a, o0, y0), B = P(b, o0, y0), C = P(b, o1, y1), D = P(a, o1, y1);
      pos.push(...A, ...D, ...C, ...A, ...C, ...B);
      uv.push(run, y0, run, y1, run + L, y1, run, y0, run + L, y1, run + L, y0);
    }
    run += L;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
/** 角の丸い床板（穴つき）。上の面が y */
function slab(R, rad, y, th, holes = []) {
  const s = new THREE.Shape(ring(R, rad).map(([x, z]) => new THREE.Vector2(x, -z)));
  for (const [a, b, c, d] of holes) s.holes.push(new THREE.Path([[a, -c], [b, -c], [b, -d], [a, -d]].map(([x, z]) => new THREE.Vector2(x, z))));
  return new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y - th, 0);
}
/** 長方形から、穴をのぞいた残りを、長方形に分ける */
function minus(R, holes) {
  let list = [R];
  for (const [a, b, c, d] of holes) list = list.flatMap(([x0, x1, z0, z1]) => {
    if (a >= x1 || b <= x0 || c >= z1 || d <= z0) return [[x0, x1, z0, z1]];
    const out = [], u = Math.max(x0, a), v = Math.min(x1, b);
    if (x0 < a) out.push([x0, a, z0, z1]);
    if (x1 > b) out.push([b, x1, z0, z1]);
    if (z0 < c) out.push([u, v, z0, c]);
    if (z1 > d) out.push([u, v, d, z1]);
    return out;
  });
  return list;
}

// ---------- 尾道市役所（2020年、日建設計） ----------
// 尾道水道にうかぶ客船のような、白い鋼板の庁舎。上の階ほど海（+Z）へせり出し、白いベランダが階ごとにずれる。
// 西（-X）は、木の段の正面と広場（吊りの大屋根・旗・駐車場の案内）、その先が駐車場。
// 1階と2階のテラスと屋上は階段でつながり、いつでも上がれる。屋上は、まん中の設備のまわりを1周できる
const F1 = 1.2, FH = 4, F2 = F1 + 4.4, ROOF = F2 + FH * 3;
export function buildCityHall(town) {
  const { c, u, n, at } = CITY, y0 = groundY(c[0] + n[0] * 26, c[1] + n[1] * 26) + 0.02, yaw = Math.atan2(n[0], n[1]);   // +Z が海（南）、+X が東
  const angX = Math.atan2(u[1], u[0]), angZ = Math.atan2(n[1], n[0]);
  const g = new THREE.Group();
  g.position.set(c[0], y0, c[1]); g.rotation.y = yaw;
  const white = lam(0xe4e2da, { plain: true, roughness: 0.55 }), soffit = lam(0xa2a4a0, { plain: true }), glass = litMaterial({ color: 0x46545a, emissive: 0xffd6a0, emissiveIntensity: 0, plain: true, roughness: 0.22, metalness: 0.25 });
  const steel = lam(0x5a6064, { plain: true, roughness: 0.6 }), wood = skin('wood', { color: 0xa98a66 }), conc = skin('concrete', { color: 0xb8b5ac }), lampM = litMaterial({ color: 0xfff2d8, emissive: 0xffd9a0, emissiveIntensity: 0.1, plain: true });
  town.glowMats.push({ mat: glass, base: 0, add: 0.42 }, { mat: lampM, base: 0.1, add: 2.2 });
  const put = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };
  const band = (x0, x1, z0, z1, h) => { const [x, z] = at((x0 + x1) / 2, (z0 + z1) / 2); addUpper(x, z, x1 - x0 + 0.06, z1 - z0 + 0.06, angX, y0 + h); };
  /** 階段の1続き。axis に沿って s0→s1 へ、高さ h0→h1。w0〜w1 は幅の向き */
  const treads = [], sides = [], rails = [];
  const flight = (axis, s0, s1, w0, w1, h0, h1, color) => {
    const len = Math.abs(s1 - s0), sg = Math.sign(s1 - s0), k = Math.round((h1 - h0) / 0.167), X = axis === 'x', wm = (w0 + w1) / 2, wd = w1 - w0;
    for (let i = 0; i < k; i++) { const s = s0 + sg * (i + 0.5) * len / k, h = h0 + (i + 1) * (h1 - h0) / k; treads.push(X ? { x: s, y: h - 0.04, z: wm, sx: len / k + 0.03, sy: color ? 0.18 : 0.08, sz: wd, color } : { x: wm, y: h - 0.04, z: s, sx: wd, sy: 0.08, sz: len / k + 0.03 }); }
    const P = (s, w, h) => (X ? V(s, h, w) : V(w, h, s));
    for (const w of [w0, w1]) {
      const a = P(s0, w, h0), b = P(s1, w, h1);
      const st = box(Math.hypot(len, h1 - h0), 0.34, 0.07, 0, 0, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), V().subVectors(b, a).normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2 - 0.12, (a.z + b.z) / 2);
      sides.push(st);
      rails.push(bar(P(s0, w, h0 + 0.98), P(s1, w, h1 + 0.98), 0.028));
      for (let i = 0; i <= 5; i++) { const t = i / 5, h = h0 + (h1 - h0) * t, s = s0 + (s1 - s0) * t; rails.push(bar(P(s, w, h), P(s, w, h + 0.98), 0.018, 5)); }
    }
    const [x, z] = X ? at((s0 + s1) / 2, wm) : at(wm, (s0 + s1) / 2), up = sg > 0;
    addUpper(x, z, len + 0.04, wd - 0.3, X ? angX : angZ, y0 + (up ? h0 : h1), y0 + (up ? h1 : h0));
  };
  const railLine = (a, b, y) => { for (const h of [0.4, 0.7, 1.05]) rails.push(bar(V(a[0], y + h, a[1]), V(b[0], y + h, b[1]), h > 1 ? 0.03 : 0.014, 5)); const m = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.6)); for (let i = 0; i <= m; i++) { const x = a[0] + (b[0] - a[0]) * i / m, z = a[1] + (b[1] - a[1]) * i / m; rails.push(bar(V(x, y, z), V(x, y + 1.05, z), 0.02, 5)); } };

  // 中庭（2階のテラスから屋上まで吹き抜け）と、屋上のまん中の設備・エレベーターの棟
  const YARD = [-9, 9, -5, 7], PLANT = [14, 33, -7, 9], LIFT = [-19, -13, -4, 3];
  // 各階：[北のふち, 南（海）のふち]。上へ行くほど海へ
  const FL = [
    { y: F1, R: [-44.4, 41, -21, 22.6], gl: [-35, 37, -19.5, 8.5] },
    { y: F2, R: [-46, 41, -22, 15], gl: [-38, 38, -19.4, 10.4] },
    { y: F2 + FH, R: [-42.4, 41.6, -19.8, 17.6], gl: [-39.4, 38.6, -17.6, 14.6] },
    { y: F2 + FH * 2, R: [-42.6, 42.2, -17.6, 20.4], gl: [-39.6, 39.2, -15.4, 17.4] },
    { y: ROOF, R: [-43, 42.8, -15.4, 23.2] },
  ];
  const S2 = [12, 21.2, 17.2, 20];   // 1階テラスから2階へ（東へのぼる）
  const skinG = [], floorG = [], soffitG = [], railW = [], glassG = [], frames = [], cols = [];
  FL.forEach((f, i) => {
    const roof = i === 4, holes = i >= 2 ? [YARD] : [];
    if (i === 0) floorG.push(slab(f.R, 3, f.y, 1.4));
    else {
      soffitG.push(slab([f.R[0] + 0.4, f.R[1] - 0.4, f.R[2] + 0.4, f.R[3] - 0.4], 4.6, f.y - 0.04, 0.5, holes));
      // 船の外板のような、背の高い白い鋼板の帯（下のふちは内へすぼまる）と、その上の、横桟の手すり
      skinG.push(sweep(ring(f.R, 5, 12), [[-1.5, -0.52], [-0.75, -0.95], [-0.45, -1.0], [-0.3, -0.92], [0.12, 0.12], [0.08, 0.2], [-0.16, 0.2], [-0.18, -0.03]], false, f.y));
      floorG.push(slab([f.R[0] + 0.2, f.R[1] - 0.2, f.R[2] + 0.2, f.R[3] - 0.2], 5, f.y, 0.03, holes));
      let p = ring([f.R[0] + 0.08, f.R[1] - 0.08, f.R[2] + 0.08, f.R[3] - 0.08], 5);
      const gap = i === 1;   // 2階は、外の階段の踊り場のところで手すりが切れる
      if (gap) p = [[S2[1], p[6][1], 0, 1], ...p.slice(7), ...p.slice(0, 7), [S2[1] + 3, p[6][1], 0, 1]];
      const R1 = (h, w) => sweep(p, [[-w, h], [0, h + w], [w, h], [0, h - w], [-w, h]], gap, f.y);
      railW.push(R1(1.16, 0.035), ...[0.4, 0.58, 0.76, 0.94].map((h) => R1(h, 0.013)));
      for (let k = 0; k < p.length - (gap ? 1 : 0); k++) { const a = p[k], b = p[(k + 1) % p.length], m = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.9)); for (let q = 0; q < m; q++) { const t = q / m; frames.push({ x: a[0] + (b[0] - a[0]) * t, y: f.y + 0.68, z: a[1] + (b[1] - a[1]) * t, sx: 0.04, sy: 0.96, sz: 0.04, color: '#e2e2dc' }); } }
    }
    if (roof) return;
    const h = (FL[i + 1].y - 0.56) - f.y, pass = i === 1, gp = [[0, f.y], [0, f.y + h]];
    let gl = ring(f.gl, 3.5);
    // 2階だけは、海側のテラスから中庭へ、通りぬけられる
    if (pass) gl = [[YARD[0], f.gl[3], 0, 1], ...gl.slice(7), ...gl.slice(0, 7), [YARD[1], f.gl[3], 0, 1]];
    glassG.push(sweep(gl, gp, pass));
    // 中庭に面した窓
    if (i >= 1) for (const [w, d, x, z] of [[18, 0.1, 0, YARD[2] - 0.06], ...(pass ? [] : [[18, 0.1, 0, YARD[3] + 0.06]]), ...[YARD[0] - 0.06, YARD[1] + 0.06].map((x) => (pass ? [0.1, f.gl[3] - YARD[2], x, (f.gl[3] + YARD[2]) / 2] : [0.1, 12, x, 1]))]) {
      glassG.push(box(w, h, d, x, f.y + h / 2, z));
      const len = Math.max(w, d), m = Math.round(len / 2.1), in_ = w > d ? [0, z < 1 ? 0.09 : -0.09] : [x < 0 ? 0.09 : -0.09, 0];
      for (let q = 0; q <= m; q++) { const t = (q / m - 0.5) * len; frames.push({ x: x + in_[0] + (w > d ? t : 0), y: f.y + h / 2, z: z + in_[1] + (w > d ? 0 : t), sx: 0.08, sy: h, sz: 0.08, color: '#e6e5de' }); }
      frames.push({ x: x + in_[0], y: f.y + 1, z: z + in_[1], sx: Math.max(w, 0.09), sy: 0.07, sz: Math.max(d, 0.09), color: '#e6e5de' });
    }
    // 窓の桟：縦は 2.1m ごと、横は1本
    for (let k = 0; k < gl.length - (pass ? 1 : 0); k++) {
      const a = gl[k], b = gl[(k + 1) % gl.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.round(len / 2.1)), ry = -Math.atan2(b[1] - a[1], b[0] - a[0]);
      const ox = Math.sin(ry), oz = Math.cos(ry), sg = (a[2] * ox + a[3] * oz) < 0 ? -1 : 1;   // 外の向き
      for (let q = 0; q < m; q++) {
        const t = q / m, t2 = (q + 0.5) / m, v = Math.sin(k * 12.9 + q * 78.2 + i * 37.7) * 43758.5, e = v - Math.floor(v);
        frames.push({ x: a[0] + (b[0] - a[0]) * t, y: f.y + h / 2, z: a[1] + (b[1] - a[1]) * t, sx: 0.07, sy: h, sz: 0.16, ry, color: '#2e3438' });
        // 半分ほどの窓は、白いロールカーテンが下りている（2階から上）
        if (i > 0 && e < 0.5 && len > 2) { const hh = h * (e < 0.25 ? 0.82 : 0.5); frames.push({ x: a[0] + (b[0] - a[0]) * t2 + ox * sg * 0.02, y: f.y + h - 0.06 - hh / 2, z: a[1] + (b[1] - a[1]) * t2 + oz * sg * 0.02, sx: len / m - 0.1, sy: hh, sz: 0.03, ry, color: '#a3aaaa' }); }
      }
      frames.push({ x: (a[0] + b[0]) / 2, y: f.y + 1.0, z: (a[1] + b[1]) / 2, sx: len, sy: 0.06, sz: 0.12, ry, color: '#2e3438' }, { x: (a[0] + b[0]) / 2, y: f.y + h - 0.12, z: (a[1] + b[1]) / 2, sx: len, sy: 0.24, sz: 0.1, ry, color: '#54595a' });
    }
  });
  // 1階のテラスの上は、2階の床を支える丸い柱
  for (let z = -17; z <= 13; z += 7.5) cols.push(new THREE.CylinderGeometry(0.24, 0.24, F2 - F1 - 0.5, 12).translate(-42.4, (F1 + F2) / 2 - 0.25, z));
  for (let x = -33; x <= 36; x += 9) if (Math.abs(x - 3) > 1) cols.push(new THREE.CylinderGeometry(0.24, 0.24, F2 - F1 - 0.5, 12).translate(x, (F1 + F2) / 2 - 0.25, 14.4));
  put(join(skinG), lam(0xe4e2da, { plain: true, roughness: 0.55, side: THREE.DoubleSide })); put(join(soffitG), soffit); put(join(railW), lam(0xe2e2dc, { plain: true, side: THREE.DoubleSide }), false); put(join(glassG), glass, false); put(join(cols), white);

  // ---- 階段：遊歩道 → 1階テラス → 2階テラス → 中庭の折り返し階段 → 屋上 ----
  const zs = 25, gs = surfaceY(...at(0, zs + 0.1)) - y0;
  flight('z', zs, 22.5, -7, 7, gs, F1);
  band(...[-39, 39, 8.8, S2[2]], F1); for (const R of minus([-39, 39, S2[2], 22.5], [[S2[0], S2[1] + 3, S2[2], S2[3]]])) band(...R, F1);
  flight('x', S2[0], S2[1], S2[2], S2[3], F1, F2);
  band(S2[1], S2[1] + 3, 14, S2[3], F2); floorG.push(box(3, 0.24, S2[3] - 14.9, S2[1] + 1.5, F2 - 0.12, (S2[3] + 14.9) / 2));
  railLine([S2[1] + 3, 15], [S2[1] + 3, S2[3]], F2); railLine([S2[1], S2[3]], [S2[1] + 3, S2[3]], F2);
  // 西の正面：木の段を上がって1階テラスへ
  const gw = surfaceY(...at(-47.7, 3)) - y0;
  flight('x', -47.6, -44.4, -12, 18, gw, F1, '#a5845f');
  band(-44.4, -35.4, -20, 22.5, F1);
  for (const [a, b] of [[-21, -12.1], [18.1, 22.5]]) railLine([-44.2, a], [-44.2, b], F1);
  { const [x, z] = at(-42.6, 0.8); addSolid(x, z, 3.4, 43, -angX); }   // 地面から、テラスの下へは入れない
  // 2階テラス：海側の帯と、中庭
  const sx0 = -2.1, sx1 = 2.1, la = [-2.6, -0.5], lb = [-0.1, 2.0], ST = [sx0, sx1 + 2, la[0], lb[1]];
  band(-37, 38, 11, 14.5, F2); band(-45.4, -38.5, -18, 11.2, F2); band(-42, -37, 11, 14.5, F2); band(-8.6, 8.6, 6.4, 11.2, F2);
  for (const R of minus([-8.6, 8.6, -4.6, 6.6], [ST])) band(...R, F2);
  const land = (x0, x1, y) => { band(x0, x1, la[0] + 0.12, lb[1] - 0.12, y); sides.push(box(x1 - x0, 0.2, lb[1] - la[0], (x0 + x1) / 2, y - 0.13, (la[0] + lb[1]) / 2)); treads.push({ x: (x0 + x1) / 2, y: y - 0.015, z: (la[0] + lb[1]) / 2, sx: x1 - x0 - 0.04, sy: 0.05, sz: lb[1] - la[0] - 0.12 }); };
  for (let k = 0; k < 3; k++) {
    const y = F2 + FH * k;
    flight('x', sx0, sx1, la[0], la[1], y, y + FH / 2); land(sx1, sx1 + 2, y + FH / 2);
    railLine([sx1 + 2, la[0]], [sx1 + 2, lb[1]], y + FH / 2); railLine([sx1, la[0]], [sx1 + 2, la[0]], y + FH / 2); railLine([sx1, lb[1]], [sx1 + 2, lb[1]], y + FH / 2);
    flight('x', sx1, sx0, lb[0], lb[1], y + FH / 2, y + FH);
    land(k === 2 ? YARD[0] - 0.3 : sx0 - 2, sx0, y + FH);
    for (const z of [la[0], lb[1]]) railLine([k === 2 ? YARD[0] : sx0 - 2, z], [sx0, z], y + FH);
    if (k < 2) railLine([sx0 - 2, la[0]], [sx0 - 2, lb[1]], y + FH);
  }
  railLine([sx0, la[0]], [sx0, la[1]], ROOF);
  for (const x of [sx0 - 1.9, sx1 + 1.9]) for (const z of [la[0] + 0.1, lb[1] - 0.1]) sides.push(box(0.16, ROOF - F2, 0.16, x, (ROOF + F2) / 2, z));
  // 屋上の、中庭の吹き抜けの手すり（橋のところをのぞく）
  for (const [a, b] of [[[YARD[0], YARD[2]], [YARD[1], YARD[2]]], [[YARD[1], YARD[2]], [YARD[1], YARD[3]]], [[YARD[1], YARD[3]], [YARD[0], YARD[3]]], [[YARD[0], YARD[3]], [YARD[0], lb[1]]], [[YARD[0], la[0]], [YARD[0], YARD[2]]]]) railLine(a, b, ROOF);

  // ---- 屋上 ----
  const grow = ([a, b, d, e], m) => [a - m, b + m, d - m, e + m], RF = FL[4].R, trees = [-34, -26, 0, 9, 20, 31].map((x) => [x, -11.6]);
  const planters = trees.map(([x, z]) => [x - 1.7, x + 1.7, z - 1.7, z + 1.7]), front = [[-32, 16], [-20, 16], [-4, 16], [10, 16], [24, 16], [35, 16]];
  // 角の丸いところ（四すみ）は、内がわの長方形で近似する
  const K = 1.8, clear = [grow(YARD, 0.25), grow(PLANT, 0.35), grow(LIFT, 0.35), ...planters.map((p) => grow(p, 0.3)), ...front.map(([x, z]) => [x - 1.3, x + 1.3, z - 0.5, z + 0.5])];
  for (const R of minus([RF[0] + 0.5, RF[1] - 0.5, RF[2] + 0.5, RF[3] - 0.5], [...clear, ...[[RF[0], RF[0] + K], [RF[1] - K, RF[1]]].flatMap(([a, b]) => [[a, b, RF[2], RF[2] + K], [a, b, RF[3] - K, RF[3]]])])) band(...R, ROOF);
  band(YARD[0] - 0.8, YARD[0] + 0.3, la[0] + 0.12, lb[1] - 0.12, ROOF);
  // まん中の設備の棟（白い横のルーバー）と、エレベーターの棟
  const plant = [box(19, 0.2, 16, 23.5, ROOF + 3.3, 1), box(18.4, 3.2, 15.4, 23.5, ROOF + 1.6, 1)];
  put(join(plant), steel);
  for (let k = 0; k < 13; k++) { const y = ROOF + 0.25 + k * 0.25; for (const z of [PLANT[2], PLANT[3]]) frames.push({ x: 23.5, y, z, sx: 19, sy: 0.13, sz: 0.1, rx: z > 0 ? 0.5 : -0.5, color: '#eeede6' }); for (const x of [PLANT[0], PLANT[1]]) frames.push({ x, y, z: 1, sx: 0.1, sy: 0.13, sz: 16, color: '#eeede6' }); }
  put(join([box(6, 3.1, 7, -16, ROOF + 1.55, -0.5), box(7.4, 0.22, 9.4, -16, ROOF + 3.2, 0.2)]), white);
  put(join([box(2.4, 2.2, 0.08, -16, ROOF + 1.12, 3.03), box(2.4, 2.4, 0.1, -16, F1 + 1.22, 8.56)]), lampM, false);
  for (const [y, z] of [[ROOF, 3.09], [F1, 8.64]]) for (const x of [-17.2, -16, -14.8]) frames.push({ x, y: y + 1.15, z, sx: 0.07, sy: 2.3, sz: 0.07, color: '#4a5054' });
  // ベンチつきの植えますと木（北がわ）、海を向いたベンチ（南がわ）
  const r = seededRandom('cityhall'), soil = [], seats = [], legs = [], crown = [], trunk = [];
  for (const [x, z] of trees) {
    legs.push(box(2.3, 0.42, 2.3, x, ROOF + 0.21, z)); soil.push(box(2.1, 0.06, 2.1, x, ROOF + 0.43, z));
    seats.push(box(3.3, 0.07, 0.5, x, ROOF + 0.45, z - 1.4), box(3.3, 0.07, 0.5, x, ROOF + 0.45, z + 1.4), box(0.5, 0.07, 2.3, x - 1.4, ROOF + 0.45, z), box(0.5, 0.07, 2.3, x + 1.4, ROOF + 0.45, z));
    for (const a of [-1.4, 1.4]) for (const b of [-1.4, 1.4]) legs.push(box(0.3, 0.42, 0.3, x + a, ROOF + 0.21, z + b));
    const H = 2 + r() * 0.5; trunk.push(new THREE.CylinderGeometry(0.05, 0.08, H, 7).translate(x, ROOF + 0.4 + H / 2, z));
    for (let k = 0; k < 4; k++) crown.push({ x: x + (r() - 0.5) * 1.1, y: ROOF + 0.5 + H + (r() - 0.3) * 0.9, z: z + (r() - 0.5) * 1.1, sx: 1.25 + r() * 0.5, sy: 1.1 + r() * 0.4, sz: 1.25 + r() * 0.5, ry: r() * 6, color: new THREE.Color().setHSL(0.26 + r() * 0.04, 0.36, 0.24 + r() * 0.05) });
  }
  // 中庭の植え込み
  for (const [x, z] of [[-6.6, -3], [6.6, -3], [6.6, 5]]) { legs.push(box(2.2, 0.5, 2.2, x, F2 + 0.25, z)); soil.push(box(2, 0.05, 2, x, F2 + 0.51, z)); trunk.push(new THREE.CylinderGeometry(0.05, 0.08, 3, 7).translate(x, F2 + 2, z)); for (let k = 0; k < 4; k++) crown.push({ x: x + (r() - 0.5), y: F2 + 3.6 + r() * 1.1, z: z + (r() - 0.5), sx: 1.3, sy: 1.2, sz: 1.3, ry: r() * 6, color: new THREE.Color().setHSL(0.27, 0.36, 0.24 + r() * 0.05) }); }
  for (const [x, z] of front) { for (const d of [-0.17, 0, 0.17]) seats.push(box(2.2, 0.06, 0.14, x, ROOF + 0.45, z + d)); for (const a of [-0.8, 0.8]) legs.push(box(0.08, 0.42, 0.42, x + a, ROOF + 0.21, z)); }
  put(join(floorG), wood, false); put(join(seats), wood); put(join(legs), conc); put(join(soil), lam(0x5a4a36), false); put(join(trunk), lam(0x5e4a38));
  if (crown.length) g.add(town._leafy(crown, 'crown'));
  put(join(sides), white); put(join(rails), lam(0x5a6064, { plain: true, roughness: 0.6, side: THREE.DoubleSide }), false);
  g.add(instancedBoxes(treads.map((t) => ({ ...t, color: t.color || '#b7b3a8' })), lam(0xffffff)), instancedBoxes(frames, lam(0xffffff, { plain: true }), { cast: false }));
  // 足もとの明かり：屋上のふちにそって（夜だけ光る）
  const foot = [];
  for (let x = -38; x <= 38; x += 4) for (const z of [RF[2] + 0.36, RF[3] - 0.36]) foot.push(box(0.5, 0.07, 0.05, x, ROOF + 0.22, z));
  for (let z = -9; z <= 17; z += 4) for (const x of [RF[0] + 0.36, RF[1] - 0.36]) foot.push(box(0.05, 0.07, 0.5, x, ROOF + 0.22, z));
  for (let x = -34; x <= 34; x += 8.5) foot.push(box(0.9, 0.05, 0.9, x, F2 - 0.6, 12), box(0.9, 0.05, 0.9, x, F2 + FH - 0.6, 14));
  put(join(foot), lampM, false);
  // 庁舎の名：2階の海側の白い帯と、入口のわき
  const tex = labelTexture('尾道市役所', { w: 1024, h: 192, size: 130, bg: '#e4e2da', fg: '#38424a' });
  const sm = litMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.05 });
  for (const [w, x, y, z, ry] of [[3.6, -26, F2 - 0.36, 15.06, 0], [3.6, -22, F2 - 0.36, -22.06, Math.PI]]) { const s = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.1875), sm); s.position.set(x, y, z); s.rotation.y = ry; g.add(s); }
  plaza(town, { g, put, y0, frames: null, white, steel, lampM });
  town.group.add(g);
  const W = (x, z, lookX, lookZ, up) => { const [wx, wz] = at(x, z), [lx, lz] = at(lookX, lookZ); return { x: wx, z: wz, yaw: Math.atan2(-(lx - wx), -(lz - wz)), upper: up === undefined ? undefined : y0 + up }; };
  LANDMARKS.city = town.cityHall = {
    y0, at, view: { ...W(-69, -26.5, -30, 2), pitch: 0.1 }, sea: { ...W(-60, 28.6, -12, 8), pitch: 0.12 }, deck: { ...W(-8, 20.4, -14, 60, ROOF), pitch: -0.05 },
    lifts: [
      { ...W(-16, 10.2, -16, 30, F1), label: 'エレベーターで屋上へ', to: { ...W(-16, 5.4, -16, 40, ROOF), pitch: -0.04 }, say: '5階　屋上展望デッキ' },
      { ...W(-16, 4.6, -16, 30, ROOF), label: 'エレベーターで1階へ', to: { ...W(-16, 10.8, -16, 40, F1), pitch: 0 }, say: '1階' },
    ],
    benches: front.map(([x, z]) => { const p = W(x, z, x, z + 10, ROOF); return { x: p.x, z: p.z, y: p.upper + 0.05, yaw: p.yaw, upper: p.upper, style: 'classic' }; }),
  };
  return g;
}

// 市役所の西：広場（吊りの大屋根、旗、駐車場の案内）と、平らな駐車場。広さは地図の空き地、区画の並びは推定
export const PARKING = { x0: -109, x1: -63, stall: 2.5, deep: 5, rows: [[-23, 1], [-12, -1], [-7, 1], [4, -1], [9, 1], [20, -1]], gate: [-89, -82] };
function plaza(town, { g, put, y0, white, steel, lampM }) {
  const { at } = CITY, P = PARKING;
  /** 地面にそわせた面（局所の長方形 [x0,x1,z0,z1] たち） */
  const drape = (rects, lift, step, mat) => {
    const pos = [], uv = [], Y = (x, z) => surfaceY(...at(x, z)) - y0 + lift;
    for (const [x0, x1, z0, z1] of rects) {
      const nx = Math.max(1, Math.ceil((x1 - x0) / step)), nz = Math.max(1, Math.ceil((z1 - z0) / step));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const X = [i, i + 1].map((k) => x0 + (x1 - x0) * k / nx), Z = [j, j + 1].map((k) => z0 + (z1 - z0) * k / nz), q = [[X[0], Z[0]], [X[0], Z[1]], [X[1], Z[1]], [X[1], Z[0]]].map(([x, z]) => [x, Y(x, z), z]);
        for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...q[k]); uv.push(q[k][0] / 3, q[k][2] / 3); }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.computeVertexNormals();
    return put(geo, mat, false);
  };
  const over = (k) => ({ polygonOffset: true, polygonOffsetFactor: -k, polygonOffsetUnits: -k });
  drape([[-62, -44.4, -27, 25.5]], 0.05, 1.5, skin('granite', { color: 0xb9b2a6, ...over(1) }));
  drape([[-110.5, -62, -25, 25.5], [P.gate[0], P.gate[1], -30, -25]], 0.05, 1.5, surf('asphalt', { color: 0x6a6c6e, ...over(1) }, { by: 'xz', tile: 2.4 }));
  const lines = [], n = Math.floor((P.x1 - P.x0) / P.stall), stops = [];
  for (const [z, dir] of P.rows) for (let k = 0; k <= n; k++) {
    const x = P.x0 + k * P.stall, inGate = z < -20 && x > P.gate[0] - 0.1 && x < P.gate[1] + 0.1;
    if (!inGate) lines.push([x - 0.05, x + 0.05, z, z + P.deep]);
    if (k < n && !(z < -20 && x + P.stall > P.gate[0] && x < P.gate[1])) for (const e of [-0.55, 0.55]) stops.push({ x: x + P.stall / 2 + e, z: dir > 0 ? z + 0.75 : z + P.deep - 0.75 });
  }
  drape(lines, 0.075, 2.5, lam(0xe8e8e2, over(2)));
  g.add(instancedBoxes(stops.map((q) => ({ ...q, y: surfaceY(...at(q.x, q.z)) - y0 + 0.1, sx: 0.6, sy: 0.12, sz: 0.14, color: '#b8b6ae' })), lam(0xffffff), { cast: false }));
  // 吊りの大屋根：2本の柱から、うすい鋼板の屋根を吊る
  const cx = -54, cz = 3, G = 12, half = 6.5, gy = surfaceY(...at(cx, cz)) - y0, cp = [], roofY = (a, b) => gy + 4.7 + 0.42 * (a * a + b * b) + 0.5 * a * a * b * b + 0.35 * Math.exp(-(a * a * 5 + b * b * 5));
  for (const th of [0, -0.09]) for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) {
    const V4 = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]].map(([k, l]) => { const a = k / G * 2 - 1, b = l / G * 2 - 1; return [cx + a * half, roofY(a, b) + th, cz + b * half]; });
    for (const k of th ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) cp.push(...V4[k]);
  }
  const canopy = new THREE.BufferGeometry(); canopy.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); canopy.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(cp.length / 3 * 2), 2)); canopy.computeVertexNormals();
  const wires = [], masts = [canopy];
  for (const s of [-1, 1]) {
    masts.push(new THREE.CylinderGeometry(0.17, 0.2, 7.6, 14).translate(cx, gy + 3.8, cz + s * 0.9));
    for (const [a, b] of [[-0.75, 0.2], [-0.75, 0.75], [0, 0.85], [0.75, 0.75], [0.75, 0.2]]) wires.push(bar(V(cx, gy + 7.4, cz + s * 0.9), V(cx + a * half, roofY(a, b * s), cz + b * s * half), 0.02, 5));
  }
  // 旗のポール（日の丸と、市の旗のかわりの紅白の旗）、駐車場の案内、車止めの柱
  const posts = [], bol = [], H = 11;
  const flagTex = (draw) => canvasTexture(192, 128, (q) => { q.fillStyle = '#f6f4ee'; q.fillRect(0, 0, 192, 128); draw(q); });
  [[-59, 12, (q) => { q.fillStyle = '#c0202c'; q.beginPath(); q.arc(96, 64, 38, 0, 7); q.fill(); }], [-59, 16, (q) => { q.fillStyle = '#c8303a'; q.fillRect(0, 22, 192, 30); q.fillRect(0, 76, 192, 30); }]].forEach(([x, z, draw]) => {
    const y = surfaceY(...at(x, z)) - y0;
    posts.push(new THREE.CylinderGeometry(0.045, 0.08, H, 10).translate(x, y + H / 2, z), new THREE.SphereGeometry(0.1, 10, 8).translate(x, y + H, z));
    const f = new THREE.PlaneGeometry(1.8, 1.2, 10, 1), p = f.attributes.position;
    for (let k = 0; k < p.count; k++) { const w = (p.getX(k) + 0.9) / 1.8; p.setZ(k, Math.sin(w * 6) * 0.13 * w); p.setY(k, p.getY(k) - w * w * 0.35); }
    f.computeVertexNormals();
    const m = put(f.translate(0.96, 0, 0), litMaterial({ map: flagTex(draw), side: THREE.DoubleSide })); m.position.set(x, y + H - 0.8, z);
  });
  const sg = labelTexture('P', { w: 256, h: 256, size: 190, bg: '#f2f1ec', fg: '#24292c' }), st = labelTexture('駐車場', { w: 256, h: 96, size: 66, bg: '#f2f1ec', fg: '#24292c' });
  { const x = -61, z = -21, y = surfaceY(...at(x, z)) - y0; masts.push(box(1.1, 3.4, 0.4, x, y + 1.7, z));
    for (const s of [-1, 1]) for (const [t, w, h, yy] of [[sg, 0.8, 0.8, 2.75], [st, 0.9, 0.34, 2.05]]) { const m = put(new THREE.PlaneGeometry(w, h), litMaterial({ map: t }), false); m.position.set(x, y + yy, z + s * 0.21); m.rotation.y = s < 0 ? Math.PI : 0; } }
  for (let z = -18; z <= 24; z += 3) { const y = surfaceY(...at(-62, z)) - y0; bol.push(new THREE.CylinderGeometry(0.11, 0.11, 0.75, 12).translate(-62, y + 0.37, z)); }
  // 精算機と、出入口のバー
  const [ga, gb] = P.gate, yg = surfaceY(...at(ga, -25)) - y0;
  bol.push(box(0.5, 1.5, 0.5, ga - 0.6, yg + 0.75, -24.4), box(0.35, 1.05, 0.35, gb + 0.5, yg + 0.52, -24.4)); posts.push(box(3, 0.09, 0.05, ga + 1.3, yg + 1.0, -24.4));
  // 広場と駐車場の明かり
  for (const [x, z] of [[-60, -4], [-60, 21], [-74, -1.9], [-98, -1.9], [-74, 14], [-98, 14]]) { const y = surfaceY(...at(x, z)) - y0; bol.push(new THREE.CylinderGeometry(0.05, 0.07, 4.4, 10).translate(x, y + 2.2, z)); g.add(new THREE.Mesh(box(0.7, 0.1, 0.3, x, y + 4.42, z), lampM)); addSolid(...at(x, z), 0.1, 0.1); }
  put(join(masts), lam(0xe4e2da, { plain: true, side: THREE.DoubleSide })); put(join(wires), steel, false); put(join(posts), white); put(join(bol), steel);
  for (const s of [-1, 1]) addSolid(...at(cx, cz + s * 0.9), 0.2, 0.2);
  addSolid(...at(-61, -21), 1.1, 0.5); addSolid(...at(ga - 0.6, -24.4), 0.4, 0.4);
  // 海側と西のはしの、低い生け垣と木
  const bush = [], crown = [], trunk = [], r = seededRandom('cityplaza');
  const hedge = (x, z) => bush.push({ x, y: surfaceY(...at(x, z)) - y0 + 0.34, z, sx: 1.25, sy: 0.85 + r() * 0.2, sz: 1, ry: r() * 6, color: new THREE.Color().setHSL(0.28 + r() * 0.03, 0.38, 0.2 + r() * 0.04) });
  for (let x = -109; x < -64; x += 0.8) if (x < ga - 1.4 || x > gb + 1.2) hedge(x, -24.6);
  for (let z = -23.5; z < 12; z += 0.8) hedge(-110.2, z);
  for (const [x, z] of [[-106, -24.9], [-96, -24.9], [-78, -24.9], [-50, -20], [-50, 21], [-110.4, -12], [-110.4, 0]]) { const y = surfaceY(...at(x, z)) - y0, Ht = 2.4 + r() * 0.6; trunk.push(new THREE.CylinderGeometry(0.06, 0.1, Ht, 8).translate(x, y + Ht / 2, z)); addSolid(...at(x, z), 0.1, 0.1); for (let k = 0; k < 4; k++) crown.push({ x: x + (r() - 0.5) * 1.2, y: y + Ht + 0.4 + r() * 0.8, z: z + (r() - 0.5) * 1.2, sx: 1.7, sy: 1.5, sz: 1.7, ry: r() * 6, color: new THREE.Color().setHSL(0.27 + r() * 0.03, 0.36, 0.23 + r() * 0.05) }); }
  put(join(trunk), lam(0x5e4a38)); g.add(town._leafy(bush, 'ball'), town._leafy(crown, 'crown'));
  // とめてある車（車は town.js の _parkedCars がならべる）
  town.lotCars = [];
  for (const [z, dir] of P.rows) for (let k = 0; k < n; k++) {
    const x = P.x0 + (k + 0.5) * P.stall, q = r(), a = r(), b = r(), e = r();
    if (q > 0.5 || (z < -20 && x + P.stall > ga && x - P.stall < gb)) continue;
    const [wx, wz] = at(x + (a - 0.5) * 0.2, z + 2.5), [ux, uz] = at(x, z + 2.5 + (e < 0.75 ? dir : -dir)), [vx, vz] = at(x, z + 2.5);
    town.lotCars.push({ x: wx, z: wz, ang: Math.atan2(uz - vz, ux - vx), pick: b, sedan: a < 0.45 });
  }
}

// ---------- 尾道市立美術館 ----------
// 南：1980年の本館。西郷寺の本堂にならった、寄棟の瓦屋根の2階建て。海側は大きなガラスのロビー。
// 北：2003年に安藤忠雄が足した新館（いまの入口）。打ち放しの箱を、縦桟だけの高いガラスの回廊がかこみ、深くうすい軒が出る。
//     道との間には、型枠の穴が並ぶ長い打ち放しの塀。高さは本館の軒にそろえる
export function buildMuseum(town, polys) {
  const pts = polys.map((b) => { const a = []; for (let k = 0; k < b.p.length; k += 2) a.push([b.p[k], b.p[k + 1]]); return a; }).sort((a, b) => a.reduce((s, p) => s + p[1], 0) / a.length - b.reduce((s, p) => s + p[1], 0) / b.length);
  const all = pts.flat(), xs = all.map((p) => p[0]), zs = all.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const conc = skin('concrete', { color: 0xbdbab2 }), slabM = skin('concrete', { color: 0xaaa79f }), plaster = skin('plaster', { color: 0xe4dfd2 }), dark = lam(0x33363a, { plain: true, roughness: 0.6 }), pave = skin('granite', { color: 0xb4b0a6 });
  const glass = litMaterial({ color: 0x4a5a62, emissive: 0xffd8a0, emissiveIntensity: 0, transparent: true, opacity: 0.62, depthWrite: false, plain: true, roughness: 0.15 }), pane = litMaterial({ color: 0x64808c, emissive: 0xffd8a0, emissiveIntensity: 0, plain: true, roughness: 0.2, metalness: 0.2 });
  town.glowMats.push({ mat: glass, base: 0, add: 0.3 }, { mat: pane, base: 0, add: 0.7 });
  const F = 56.75 - 0.6, H = 5.7;   // 床の高さ（この場所の地面は 55〜57m）と、新館の高さ（本館の軒）
  const mk = (parent) => (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };

  // ---- 本館 ----
  {
    const g = new THREE.Group(), put = mk(g), P = pts[0];
    const s = P.reduce((a, p) => (p[1] < a[1] ? p : a)), w = P.reduce((a, p) => (p[0] < a[0] ? p : a));   // 南のふちの東西の端
    const yaw = Math.atan2(s[1] - w[1], s[0] - w[0]), c = Math.cos(yaw), sn = Math.sin(yaw), W = 27, D = 18.6;
    // 局所：+Z が海（南）、+X が東…南のふちにそう
    const mid = [(s[0] + w[0]) / 2 - sn * D / 2 + c * 0.5, (s[1] + w[1]) / 2 + c * D / 2 + sn * 0.5];
    g.position.set(mid[0], F, mid[1]); g.rotation.y = Math.PI - yaw;
    put(box(W + 1.6, 4, D + 1.6, 0, -2.02, 0), slabM);
    put(join([box(W, 2.9, D, 0, 1.45, 0), box(W, 0.55, D, 0, 5.45, 0), box(W, 2.6, D * 0.6, 0, 4.2, -D * 0.2), box(9, 5, 8, -W / 2 - 3.6, 2.5, 1)]), plaster);
    // 2階：海側へ少し張り出した、ガラスのロビー。1階は海の見えるカフェの窓
    put(join([box(W - 2, 2.25, D * 0.46, 0, 4.05, D * 0.3), box(9, 2, 0.1, -6, 1.3, D / 2 + 0.03), box(7, 2, 0.1, 6.5, 1.3, D / 2 + 0.03), box(5.5, 1.9, 0.1, -W / 2 - 3.6, 1.5, 5.04), ...[-8, 0, 8].map((x) => box(3.2, 1.2, 0.1, x, 4.2, -D / 2 - 0.03)), ...[-3, 3].map((z) => box(0.1, 1.2, 3, W / 2 + 0.03, 4.2, z))]), pane, false);
    const fr = [];
    for (let x = -W / 2 + 1; x <= W / 2 - 1 + 0.01; x += 25 / 12) fr.push({ x, y: 4.05, z: D * 0.53 + 0.04, sx: 0.12, sy: 2.3, sz: 0.12 });
    for (const y of [2.92, 5.2]) fr.push({ x: 0, y, z: D * 0.53 + 0.04, sx: W - 1.8, sy: 0.16, sz: 0.2 });
    for (const [a, n, w2] of [[-10.5, 5, 9], [3, 4, 7]]) for (let k = 0; k <= n; k++) fr.push({ x: a + w2 * k / n, y: 1.3, z: D / 2 + 0.08, sx: 0.09, sy: 2.1, sz: 0.09 });
    for (let x = -W / 2; x <= W / 2 + 0.01; x += W / 6) for (const z of [-D / 2, D / 2 + (Math.abs(x) > 13 ? 0 : 0.02)]) fr.push({ x, y: 2.85, z, sx: 0.36, sy: 5.7, sz: 0.3 });
    // 軒の下の垂木
    for (let x = -W / 2 - 1.8; x <= W / 2 + 1.8; x += 0.62) for (const z of [-1, 1]) fr.push({ x, y: 5.72, z: z * (D / 2 + 0.95), sx: 0.11, sy: 0.14, sz: 1.9 });
    g.add(instancedBoxes(fr.map((f) => ({ ...f, color: '#4c3d31' })), lam(0xffffff)));
    const roof = town._tiledRoof(W, D, 2.1, 6.4, 0x454a50); roof.position.y = 5.86; g.add(roof);
    const low = town._tiledRoof(9, 8, 0.9, 1.9, 0x454a50); low.position.set(-W / 2 - 3.6, 5, 1); g.add(low);
    put(join([box(W + 1, 0.06, 0.06, 0, 1, D / 2 + 0.72), ...Array.from({ length: 19 }, (_, k) => box(0.05, 1, 0.05, -W / 2 - 0.4 + k * (W + 0.8) / 18, 0.5, D / 2 + 0.72))]), dark, false);
    town.group.add(g);
  }

  // ---- 新館：地図の輪郭（くの字）のまま ----
  const g = new THREE.Group(), put = mk(g), P = pts[1], ccw = P.reduce((a, p, i) => { const q = P[(i + 1) % P.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) > 0;
  g.position.y = F;
  const inset = (m) => P.map((p, i) => {   // 辺を m だけ内がわへ
    const a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length], e = (u, v) => { const L = Math.hypot(v[0] - u[0], v[1] - u[1]); return [(v[0] - u[0]) / L, (v[1] - u[1]) / L]; }, s = ccw ? 1 : -1;
    const d1 = e(a, p), d2 = e(p, b), n1 = [-d1[1] * s, d1[0] * s], n2 = [-d2[1] * s, d2[0] * s], k = m / Math.max(0.3, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
  });
  const prism = (Q, y, h) => new THREE.ExtrudeGeometry(new THREE.Shape(Q.map(([x, z]) => new THREE.Vector2(x, -z))), { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y, 0);
  put(prism(inset(-0.5), -3, 3.02), slabM);
  put(prism(inset(-1.35), H - 0.36, 0.3), slabM);        // うすい屋根の板。軒を深く出し、ふちは黒っぽい金物
  put(prism(inset(-1.42), H - 0.08, 0.14), lam(0x8797a3, { plain: true, roughness: 0.5 }));
  put(join([prism(inset(1.7), 0, H - 0.42), prism(inset(2.2), H, 0.75)]), conc);   // 打ち放しの展示室。回廊のガラスごしに見える
  // 屋上の、黒っぽいルーバー（一段上がったところの内がわ）
  put(prism(inset(2.6), H + 0.7, 0.08), dark);
  const wall = [], fr = [], edge = inset(0.05);
  edge.forEach((a, i) => {
    const b = edge[(i + 1) % edge.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ry = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (L < 1 || (a[1] + b[1]) / 2 < 30 && L < 12) return;       // 本館とくっつくところは、ガラスにしない
    wall.push(box(L, H - 0.42, 0.05, 0, (H - 0.42) / 2, 0).rotateY(ry).translate((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2));
    const m = Math.max(1, Math.round(L / 0.95));
    for (let k = 0; k <= m; k++) fr.push({ x: a[0] + (b[0] - a[0]) * k / m, y: (H - 0.36) / 2, z: a[1] + (b[1] - a[1]) * k / m, sx: 0.055, sy: H - 0.36, sz: 0.15, ry, color: '#33383b' });
    fr.push({ x: (a[0] + b[0]) / 2, y: 0.06, z: (a[1] + b[1]) / 2, sx: L, sy: 0.12, sz: 0.14, ry, color: '#33383b' });
  });
  put(join(wall), glass, false);
  // 北の道ぞい：角 K で折れる正面にそって、長い塀 → とぎれたところが入口。t は K から西への距離（東はマイナス）
  const K = P.reduce((a, p) => (Math.abs(p[0] - 325) + Math.abs(p[1] - 37) < Math.abs(a[0] - 325) + Math.abs(a[1] - 37) ? p : a)), Wt = P.reduce((a, p) => (p[0] > a[0] ? p : a)), Et = P.filter((p) => p[1] > cz + 8).reduce((a, p) => (p[0] < a[0] ? p : a));
  const dW = [(Wt[0] - K[0]), (Wt[1] - K[1])], lw = Math.hypot(...dW), le = K[0] - Et[0];
  const along = (t, off) => (t < 0 ? [K[0] + t, K[1] + off] : [K[0] + dW[0] / lw * t - dW[1] / lw * off, K[1] + dW[1] / lw * t + dW[0] / lw * off]);
  const seg = (t0, t1, off, h, y, th) => { const a = along(t0, off), b = along(t1, off), L = Math.hypot(b[0] - a[0], b[1] - a[1]), ry = -Math.atan2(b[1] - a[1], b[0] - a[0]); return { g: box(L, h, th, 0, 0, 0).rotateY(ry).translate((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2), x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, L, ry }; };
  const OFF = 1.75, WH = 3.1, top = 2.3, walls = [seg(-le - 1.2, -0.001, OFF, WH + 1.4, top - (WH + 1.4) / 2, 0.3), seg(0, 9, OFF, WH + 1.4, top - (WH + 1.4) / 2, 0.3)];
  put(join([...walls.map((w) => w.g), box(0.45, H + 0.2, 3.2, Et[0] - 0.4, (H + 0.2) / 2 - 0.6, Et[1] - 6)]), conc);
  put(join([seg(-le - 1.25, -0.001, OFF, 0.07, top + 0.03, 0.38).g, seg(0, 9.05, OFF, 0.07, top + 0.03, 0.38).g]), slabM);
  for (const w of walls) addSolid(w.x, w.z - 0.1, w.L, 3, w.ry);   // 塀と、その前の植えこみの帯（木を置かない）
  // 型枠の穴と、板の継ぎ目
  for (const w of walls) { const c = Math.cos(w.ry), sn = -Math.sin(w.ry); for (let q = -w.L / 2 + 0.45; q < w.L / 2; q += 0.9) for (const y of [top - 0.45, top - 1.35, top - 2.25]) fr.push({ x: w.x + c * q - sn * 0.152, y, z: w.z + sn * q + c * 0.152, sx: 0.045, sy: 0.045, sz: 0.012, ry: w.ry, color: '#77746c' }); for (let q = -w.L / 2 + 1.8; q < w.L / 2; q += 1.8) fr.push({ x: w.x + c * q - sn * 0.151, y: top - 1.5, z: w.z + sn * q + c * 0.151, sx: 0.014, sy: 3, sz: 0.006, ry: w.ry, color: '#98958c' }); }
  // 入口：石の床と、うすい庇、ガラスの戸
  const door = along(15, 0), nd = [-dW[1] / lw, dW[0] / lw], dry = -Math.atan2(dW[1], dW[0]);
  put(seg(9.3, 23, 1.2, 1, -0.48, 2.4).g, pave); put(seg(12, 18, 1.0, 0.16, 2.75, 2.0).g, dark);
  for (const q of [-1.8, -0.02, 0.02, 1.8]) { const [x, z] = along(15 + q, 0.1); fr.push({ x, y: 1.32, z, sx: 0.09, sy: 2.64, sz: 0.12, ry: dry, color: '#22272a' }); }
  for (const q of [-0.2, 0.2]) { const [x, z] = along(15 + q, 0.2); fr.push({ x, y: 1.15, z, sx: 0.04, sy: 1, sz: 0.04, ry: dry, color: '#c8ccce' }); }
  g.add(instancedBoxes(fr, lam(0xffffff, { plain: true }), { cast: false }));
  // 塀につけた館名と、展覧会の幕（架空の絵）、掲示板
  const plate = (t, w, h, y, map) => { const [x, z] = along(t, OFF + 0.17), m = put(new THREE.PlaneGeometry(w, h), litMaterial({ map, plain: true }), false); m.position.set(x, y, z); m.rotation.y = t < 0 ? 0 : dry; };
  plate(-7.5, 2.5, 0.39, 1.25, labelTexture('尾道市立美術館', { w: 1024, h: 160, size: 96, bg: '#bdbab2', fg: '#33363a' }));
  plate(-11.5, 1.9, 1.9, 1.05, canvasTexture(256, 256, (q) => {
    q.fillStyle = '#f1ead9'; q.fillRect(0, 0, 256, 256); q.strokeStyle = '#a8402f'; q.lineWidth = 9; q.strokeRect(5, 5, 246, 246);
    q.fillStyle = '#c9653f'; q.beginPath(); q.arc(178, 84, 30, 0, 7); q.fill(); q.fillStyle = '#7d9aa6'; q.beginPath(); q.moveTo(16, 200); q.quadraticCurveTo(70, 118, 128, 176); q.quadraticCurveTo(190, 130, 240, 196); q.lineTo(240, 238); q.lineTo(16, 238); q.fill();
    q.fillStyle = '#2f3438'; q.beginPath(); q.ellipse(88, 190, 34, 25, 0, 0, 7); q.arc(120, 168, 17, 0, 7); q.fill(); q.beginPath(); q.moveTo(106, 160); q.lineTo(108, 140); q.lineTo(120, 153); q.lineTo(132, 140); q.lineTo(136, 162); q.fill();   // 海をながめる黒猫
  }));
  plate(-3.6, 1.7, 1.5, 0.95, canvasTexture(192, 160, (q) => { q.fillStyle = '#2c3235'; q.fillRect(0, 0, 192, 160); for (const [k, c] of [[0, '#e6dfcc'], [1, '#c9d6d4'], [2, '#e2c9b4']]) { q.fillStyle = c; q.fillRect(12 + k * 58, 14, 50, 132); q.fillStyle = 'rgba(40,44,46,.55)'; for (let y = 0; y < 6; y++) q.fillRect(20 + k * 58, 72 + y * 10, 34, 3); } }));
  town.group.add(g);
  addSolid(cx, cz, x1 - x0, z1 - z0, 0);
  { const [x, z] = along(16, 1.2); addSolid(x, z, 13, 1.6, dry); }   // 入口の前（木や岩を置かない）
  LANDMARKS.museum = { north: { x: along(-8, 2)[0], z: along(-8, 2)[1], nx: -0.3, nz: 0.95 } };
  town.museumBox = { x: cx, z: cz, y: F, face: 0, along: x1 - x0, deep: z1 - z0, rows: ['w', 'e'] };
}

// ---------- 尾道商業会議所記念館（1923年、鉄筋コンクリートの3階建て） ----------
// 洗い出しの壁に、1階は石の飾り。柱形と縦長の窓で、上へのびる線を強調した大正モダニズム。窓の数や寸法は推定
export function buildChamber(town, poly) {
  const g = new THREE.Group(), y0 = Math.min(...poly.map(([x, z]) => groundY(x, z))), c = poly.reduce((s, p) => [s[0] + p[0] / poly.length, s[1] + p[1] / poly.length], [0, 0]);
  g.position.set(c[0], y0, c[1]);
  const wash = [], stone = [], glassG = [], fr = [], H = 11.2, F = [0.5, 4.3, 7.7];
  const wallM = skin('plaster', { color: 0xc9c0ae }), stoneM = skin('granite', { color: 0xaaa497 }), pane = litMaterial({ color: 0x3f4d52, emissive: 0xffd8a0, emissiveIntensity: 0, plain: true, roughness: 0.25 });
  town.glowMats.push({ mat: pane, base: 0, add: 0.6 });
  const street = poly.map((p, i) => { const q = poly[(i + 1) % poly.length]; return nearestRoad((p[0] + q[0]) / 2, (p[1] + q[1]) / 2).inside; }), front = street.indexOf(Math.min(...street));
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), mx = (p[0] + q[0]) / 2 - c[0], mz = (p[1] + q[1]) / 2 - c[1];
    let ox = -(q[1] - p[1]) / L, oz = (q[0] - p[0]) / L; if (ox * mx + oz * mz < 0) { ox = -ox; oz = -oz; }
    const ry = Math.atan2(ox, oz), M = new THREE.Matrix4().makeRotationY(ry).setPosition(mx, 0, mz), put = (list, w, h, d, x, y, z) => list.push(box(w, h, d, x, y, z).applyMatrix4(M));   // 局所：X は壁にそって、+Z が外
    const n = Math.max(2, Math.round(L / 3)), bay = L / n, f = i === front;
    put(wash, L, H - 4 + 1.5, 0.3, 0, (4 + H + 1.5) / 2 - 0.75, -0.15);
    put(stone, L + 0.1, 5, 0.36, 0, 1.6, -0.13); put(stone, L + 0.3, 0.22, 0.6, 0, 4.1, 0.02); put(stone, L + 0.24, 0.5, 0.5, 0, 0.05, 0.02);
    put(wash, L + 0.5, 0.26, 0.75, 0, H - 0.55, 0.06); put(wash, L + 0.2, 0.16, 0.5, 0, H + 0.02, 0.02);
    for (let k = 0; k <= n; k++) { const x = -L / 2 + k * bay, w = k && k < n ? 0.44 : 0.6; put(wash, w, H - 4.7, 0.24, x, (4.2 + H - 0.6) / 2, 0.1); put(stone, w + 0.12, 3.6, 0.28, x, 2.2, 0.12); put(wash, w + 0.1, 0.5, 0.3, x, H + 0.25, 0.06); }
    for (let k = 0; k < n; k++) {
      const x = -L / 2 + (k + 0.5) * bay, W = bay - 0.95, door = f && k === Math.floor(n / 2);
      for (const [y, h] of [[door ? 0.35 : 1.15, door ? 3.1 : 2.3], [F[1] + 0.75, 2.05], [F[2] + 0.55, 2.0]]) {
        put(glassG, W, h, 0.06, x, y + h / 2, 0.06);
        const P = (sx, sy, dx, dy, z = 0.11) => { const v = V(x + dx, y + h / 2 + dy, z).applyMatrix4(M); fr.push({ x: v.x, y: v.y, z: v.z, sx, sy, sz: 0.07, ry, color: '#4a3a2c' }); };
        P(W, 0.08, 0, h / 2); P(W, 0.08, 0, -h / 2); for (const u of [-1, 0, 1]) P(0.07, h, u * W / 2, 0); P(W, 0.05, 0, h * 0.2);
        put(stone, W + 0.3, 0.14, 0.3, x, y - 0.07, 0.12); if (y > 4) put(wash, W + 0.2, 0.18, 0.22, x, y + h + 0.12, 0.1);
      }
      if (door) { put(stone, W + 1.1, 0.3, 1.1, x, 3.75, 0.5); put(stone, W + 0.9, 0.34, 1.0, x, 0.12, 0.5); for (const s of [-1, 1]) put(stone, 0.34, 3.4, 0.34, x + s * (W / 2 + 0.3), 1.95, 0.28);
        const tex = labelTexture('尾道商業会議所記念館', { w: 1024, h: 128, size: 82, bg: '#aaa497', fg: '#2e2a24' }), m = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 0.52), litMaterial({ map: tex })), v = V(x, 4.62, 0.27).applyMatrix4(M); m.position.copy(v); m.rotation.y = ry; g.add(m);
        const e = V(x, 0, 0.6).applyMatrix4(M); LANDMARKS.chamber = { x: c[0] + e.x, z: c[1] + e.z, nx: ox, nz: oz }; }
    }
  });
  const sh = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x - c[0], -(z - c[1]))));
  const top = new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, H - 0.1, 0);
  for (const [geo, mat] of [[join(wash), wallM], [join(stone), stoneM], [join(glassG), pane], [top, lam(0x8d8a85)]]) { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; g.add(m); }
  g.add(instancedBoxes(fr, lam(0xffffff), { cast: false }));
  town.group.add(g);
}
