import * as THREE from 'three';
import { CONFIG } from '../config.js';

export class BlendSpace {
  constructor(mixer, clips, samples) {
    this.mixer = mixer;
    this.samples = [];
    this.phase = 0;
    this.weightScale = 1;

    for (const s of samples) {
      const clip = clips.get(s.clip);
      if (!clip) continue;
      const action = mixer.clipAction(clip);
      action.play();
      action.setEffectiveWeight(0);
      action.enabled = true;
      action.paused = true;
      this.samples.push({
        name: s.clip,
        action,
        clip,
        speed: s.speed,
        plantPhase: s.plantPhase ?? 0,
        weight: 0,
      });
    }
    this.samples.sort((a, b) => a.speed - b.speed);
    this.minSpeed = this.samples[0]?.speed ?? 0;
    this.maxSpeed = this.samples[this.samples.length - 1]?.speed ?? 0;
  }

  computeWeights(speed) {
    const n = this.samples.length;
    for (const s of this.samples) s.weight = 0;
    if (n === 0) return;
    if (n === 1) { this.samples[0].weight = 1; return; }

    const v = THREE.MathUtils.clamp(speed, this.minSpeed, this.maxSpeed);
    let hi = 1;
    while (hi < n - 1 && this.samples[hi].speed < v) hi++;
    const lo = hi - 1;
    const a = this.samples[lo], b = this.samples[hi];
    const span = b.speed - a.speed;
    const f = span > 1e-6 ? (v - a.speed) / span : 0;
    a.weight = 1 - f;
    b.weight = f;
  }

  advancePhase(dt, speed) {
    let weightedDuration = 0;
    let weightedSpeed = 0;
    let total = 0;
    for (const s of this.samples) {
      if (s.weight <= 1e-5) continue;
      weightedDuration += s.clip.duration * s.weight;
      weightedSpeed += s.speed * s.weight;
      total += s.weight;
    }
    if (total <= 1e-5 || weightedDuration <= 1e-6) return;
    weightedDuration /= total;
    weightedSpeed /= total;

    let rate = 1;
    if (weightedSpeed > 1e-3) {
      const [lo, hi] = CONFIG.locomotion.warpRange;
      rate = THREE.MathUtils.clamp(speed / weightedSpeed, lo, hi);
    }

    this.phase = (this.phase + (dt * rate) / weightedDuration) % 1;
    if (this.phase < 0) this.phase += 1;
  }

  update(dt, speed, weight) {
    this.weightScale = weight;
    this.computeWeights(speed);
    this.advancePhase(dt, speed);

    for (const s of this.samples) {
      const w = s.weight * weight;
      s.action.setEffectiveWeight(w);
      if (w <= 1e-5) continue;
      let p = this.phase + s.plantPhase;
      p -= Math.floor(p);
      s.action.time = p * s.clip.duration;
    }
  }

  mute() {
    for (const s of this.samples) {
      s.weight = 0;
      s.action.setEffectiveWeight(0);
    }
  }

  get dominant() {
    let best = null;
    for (const s of this.samples) if (!best || s.weight > best.weight) best = s;
    return best;
  }
}
