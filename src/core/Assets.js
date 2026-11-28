import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CONFIG } from '../config.js';

function disposeSubtree(object) {
  object.traverse((n) => {
    if (n.geometry) n.geometry.dispose();
    if (n.material) {
      const mats = Array.isArray(n.material) ? n.material : [n.material];
      for (const m of mats) m.dispose();
    }
  });
}

function findSkinnedMesh(root) {
  let found = null;
  root.traverse((n) => { if (!found && n.isSkinnedMesh) found = n; });
  return found;
}

export async function loadCharacter() {
  const loader = new GLTFLoader();
  const base = await loader.loadAsync(CONFIG.model.baseUrl);

  const clips = new Map();
  for (const clip of base.animations) clips.set(clip.name, clip);

  const extras = await Promise.all(
    CONFIG.model.extraClipUrls.map((url) => loader.loadAsync(url)),
  );
  for (const gltf of extras) {
    for (const clip of gltf.animations) {
      if (!clips.has(clip.name)) clips.set(clip.name, clip);
    }
    disposeSubtree(gltf.scene);
  }

  let scene = base.scene;
  if (CONFIG.model.useAlternateMesh) {
    const alt = await loader.loadAsync(CONFIG.model.alternateMeshUrl);
    disposeSubtree(base.scene);
    scene = alt.scene;
  }

  scene.traverse((n) => {
    if (n.isMesh || n.isSkinnedMesh) {
      n.castShadow = true;
      n.receiveShadow = true;
      n.frustumCulled = false;
    }
  });

  const skinnedMesh = findSkinnedMesh(scene);
  const bones = new Map();
  scene.traverse((n) => { if (n.isBone) bones.set(n.name, n); });

  return { scene, skinnedMesh, skeleton: skinnedMesh?.skeleton ?? null, bones, clips };
}
