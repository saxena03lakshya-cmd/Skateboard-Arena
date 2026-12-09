import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const BASE_URL = (import.meta.env && import.meta.env.BASE_URL) || './';

/*
 * Kit scenery (Quaternius Ultimate Space Kit / Ultimate Stylized Nature, CC0).
 * Each model is loaded once and drawn with one InstancedMesh per part, however many copies are placed.
 */

const loader = new GLTFLoader();
const cache = new Map();

export const kitUrl = (kit, name) => `${BASE_URL}kits/${kit}/${name}.glb`;

function loadKit(url) {
  if (!cache.has(url)) cache.set(url, loader.loadAsync(url));
  return cache.get(url);
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();

/**
 * Place copies of one kit model. items: [{ x, z, y = 0, s = 1, rot = 0 }].
 * Options: shadows (default true), noFog (for far-away sky objects), spin (radians/s, for planets).
 * Returns the group the instances go into (filled once the file has loaded).
 */
// While an arena is being built its loads are collected here and only started when the arena is shown.
let collector = null;
export function collectKitLoads(list) {
  collector = list;
}

export function placeKit(parent, kit, name, items, { shadows = true, noFog = false } = {}) {
  const holder = new THREE.Group();
  parent.add(holder);
  if (!items.length) return holder;
  const job = () => loadKit(kitUrl(kit, name))
    .then((gltf) => {
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        let material = o.material;
        if (noFog) {
          material = Array.isArray(material) ? material.map((mm) => Object.assign(mm.clone(), { fog: false })) : Object.assign(material.clone(), { fog: false });
        }
        const inst = new THREE.InstancedMesh(o.geometry, material, items.length);
        items.forEach((it, i) => {
          _e.set(it.tilt || 0, it.rot || 0, 0);
          _q.setFromEuler(_e);
          _m.compose(_p.set(it.x, it.y || 0, it.z), _q, _s.setScalar(it.s || 1));
          _m.multiply(o.matrixWorld);
          inst.setMatrixAt(i, _m);
        });
        inst.castShadow = shadows;
        inst.receiveShadow = shadows;
        inst.frustumCulled = false;
        holder.add(inst);
      });
    })
    .catch(() => {
      cache.delete(kitUrl(kit, name)); // try again next time the arena is shown
    });
  if (collector) collector.push(job);
  else job();
  return holder;
}
