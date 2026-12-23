// 「尾道さんぽの質感」で使う材質の入口。
// 旧表示（やわらかい絵・アニメの絵・元の絵）では、これまでどおりの Lambert をそのまま返す。
// 新しい質感では、空の環境マップの光も受ける Standard（粗さ・金属感のある材質）にする
import * as THREE from 'three';
import { ONOMICHI } from './look.js';

/** new THREE.MeshLambertMaterial(opts) の代わり */
export function litMaterial(opts = {}) {
  if (!ONOMICHI) return new THREE.MeshLambertMaterial(opts);
  return new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...opts });
}

/** 部屋の中：空の光は窓からしか入らないので、環境マップの光を弱める */
export function dimEnvironment(root, k = 0.25) {
  if (!ONOMICHI) return;
  root.traverse((o) => { for (const m of [].concat(o.material || [])) if (m.isMeshStandardMaterial) m.envMapIntensity = k; });
}
