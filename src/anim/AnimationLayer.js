import * as THREE from 'three';

const _q = new THREE.Quaternion();

function collectSubtree(bone, out, weight) {
  out.set(bone.name, weight);
  for (const child of bone.children) {
    if (child.isBone) collectSubtree(child, out, weight);
  }
}

export function upperBodyMask(bones, spineChain, falloff) {
  const mask = new Map();
  const root = bones.get(spineChain[0]);
  if (!root) return mask;
  collectSubtree(root, mask, 1);
  spineChain.forEach((name, i) => {
    if (mask.has(name)) mask.set(name, falloff[i] ?? 1);
  });
  return mask;
}

export class AnimationLayer {
  constructor(bones, mask) {
    this.bones = bones;
    this.mask = mask;
    this.clip = null;
    this.tracks = [];
    this.time = 0;
    this.weight = 0;
    this.target = 0;
    this.loop = false;
    this.blendIn = 0.12;
    this.blendOut = 0.18;
    this.name = '-';
  }

  get active() { return this.clip !== null || this.weight > 1e-4; }

  get finished() {
    return this.clip !== null && !this.loop && this.time >= this.clip.duration - 1e-4;
  }

  play(name, clip, { loop = false, blendIn = 0.12, blendOut = 0.18 } = {}) {
    if (!clip) return false;
    this.name = name;
    this.clip = clip;
    this.loop = loop;
    this.blendIn = blendIn;
    this.blendOut = blendOut;
    this.time = 0;
    this.target = 1;

    this.tracks.length = 0;
    for (const track of clip.tracks) {
      if (!track.name.endsWith('.quaternion')) continue;
      const boneName = track.name.slice(0, -'.quaternion'.length).split('/').pop();
      const weight = this.mask.get(boneName);
      if (!weight) continue;
      const bone = this.bones.get(boneName);
      if (!bone) continue;
      this.tracks.push({ bone, weight, interpolant: track.createInterpolant() });
    }
    return this.tracks.length > 0;
  }

  stop(blendOut) {
    if (blendOut !== undefined) this.blendOut = blendOut;
    this.target = 0;
  }

  update(dt) {
    if (this.clip) {
      this.time += dt;
      if (this.time >= this.clip.duration) {
        if (this.loop) this.time %= this.clip.duration;
        else {
          this.time = this.clip.duration;
          this.target = 0;
        }
      }
    }

    const rate = this.target > this.weight ? this.blendIn : this.blendOut;
    this.weight += (this.target - this.weight) * (1 - Math.exp(-dt / Math.max(rate, 1e-4)));
    if (this.target === 0 && this.weight < 1e-3) {
      this.weight = 0;
      this.clip = null;
      this.tracks.length = 0;
      this.name = '-';
    }
  }

  apply() {
    if (!this.clip || this.weight <= 1e-4) return;
    for (const { bone, weight, interpolant } of this.tracks) {
      const v = interpolant.evaluate(this.time);
      _q.set(v[0], v[1], v[2], v[3]);
      bone.quaternion.slerp(_q, weight * this.weight);
    }
  }
}
