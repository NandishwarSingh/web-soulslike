import * as THREE from 'three';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

export class RootMotionTrack {
  constructor(clip, boneName, threshold = 0.02) {
    this.clip = clip;
    this.duration = clip.duration;
    this.hasMotion = false;
    this.totalDisplacement = new THREE.Vector3();

    const track = clip.tracks.find(
      (t) => t.name === `${boneName}.position` || t.name.endsWith(`/${boneName}.position`),
    );
    if (!track) return;

    this.times = Float32Array.from(track.times);
    this.values = Float32Array.from(track.values);

    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < this.values.length; i += 3) {
      const x = this.values[i], z = this.values[i + 2];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const span = Math.max(maxX - minX, maxZ - minZ);
    if (span < threshold) return;

    this.hasMotion = true;
    this.sampleAt(0, _a);
    this.sampleAt(this.duration, _b);
    this.totalDisplacement.subVectors(_b, _a);

    const x0 = this.values[0], y0 = this.values[1], z0 = this.values[2];
    const flat = new track.values.constructor(track.values.length);
    for (let i = 0; i < flat.length; i += 3) {
      flat[i] = x0;
      flat[i + 1] = y0;
      flat[i + 2] = z0;
    }
    track.values = flat;
  }

  sampleAt(time, out) {
    if (!this.times) return out.set(0, 0, 0);
    const t = THREE.MathUtils.clamp(time, this.times[0], this.times[this.times.length - 1]);
    let hi = 1;
    while (hi < this.times.length - 1 && this.times[hi] < t) hi++;
    const lo = hi - 1;
    const span = this.times[hi] - this.times[lo];
    const f = span > 1e-8 ? (t - this.times[lo]) / span : 0;
    const i = lo * 3, j = hi * 3;
    return out.set(
      this.values[i] + (this.values[j] - this.values[i]) * f,
      this.values[i + 1] + (this.values[j + 1] - this.values[i + 1]) * f,
      this.values[i + 2] + (this.values[j + 2] - this.values[i + 2]) * f,
    );
  }

  deltaBetween(prevTime, time, loops, out) {
    out.set(0, 0, 0);
    if (!this.hasMotion) return out;

    if (loops > 0) {
      this.sampleAt(this.duration, _a);
      this.sampleAt(prevTime, _b);
      out.add(_a).sub(_b);
      this.sampleAt(time, _a);
      this.sampleAt(0, _b);
      out.add(_a).sub(_b);
      if (loops > 1) out.addScaledVector(this.totalDisplacement, loops - 1);
      return out;
    }

    this.sampleAt(time, _a);
    this.sampleAt(prevTime, _b);
    return out.subVectors(_a, _b);
  }
}

export function buildRootMotionTracks(clips, boneName) {
  const tracks = new Map();
  for (const [name, clip] of clips) tracks.set(name, new RootMotionTrack(clip, boneName));
  return tracks;
}
