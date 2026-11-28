import * as THREE from 'three';

const _delta = new THREE.Vector3();

export class AnimState {
  constructor(name) {
    this.name = name;
    this.weight = 0;
  }
  enter() {}
  exit() {}
  update() {}
  consumeRootMotion() { return null; }
  get finished() { return false; }
  get normalizedTime() { return 0; }
}

export class BlendSpaceState extends AnimState {
  constructor(name, blendSpace, readSpeed) {
    super(name);
    this.blendSpace = blendSpace;
    this.readSpeed = readSpeed;
  }
  enter() { this.blendSpace.phase = 0; }
  exit() { this.blendSpace.mute(); }
  update(dt, weight, ctx) {
    this.weight = weight;
    this.blendSpace.update(dt, this.readSpeed(ctx), weight);
  }
  get dominantClip() { return this.blendSpace.dominant?.name ?? '-'; }
}

export class ClipState extends AnimState {
  constructor(name, action, rootMotionTrack, { loop = false, clampWhenFinished = true } = {}) {
    super(name);
    this.action = action;
    this.track = rootMotionTrack;
    this.loop = loop;
    this.prevTime = 0;
    this.loopCount = 0;

    action.loop = loop ? THREE.LoopRepeat : THREE.LoopOnce;
    action.clampWhenFinished = clampWhenFinished;
  }

  enter() {
    this.action.reset();
    this.action.enabled = true;
    this.action.setEffectiveTimeScale(1);
    this.action.setEffectiveWeight(0);
    this.action.play();
    this.prevTime = 0;
    this.loopCount = 0;
  }

  exit() {
    this.action.setEffectiveWeight(0);
    this.action.stop();
  }

  update(dt, weight) {
    this.weight = weight;
    this.action.setEffectiveWeight(weight);
  }

  consumeRootMotion(out) {
    if (!this.track || !this.track.hasMotion) return null;
    const t = this.action.time;
    const loops = t < this.prevTime ? 1 : 0;
    this.track.deltaBetween(this.prevTime, t, loops, out);
    this.prevTime = t;
    return out;
  }

  get finished() {
    return !this.loop && this.action.time >= this.action.getClip().duration - 1e-4;
  }

  get normalizedTime() {
    const d = this.action.getClip().duration;
    return d > 0 ? this.action.time / d : 0;
  }
}

export class StateMachine {
  constructor() {
    this.states = new Map();
    this.current = null;
    this.previous = null;
    this.blend = 1;
    this.blendDuration = 0.2;
    this.rootMotion = new THREE.Vector3();
  }

  add(state) {
    this.states.set(state.name, state);
    return state;
  }

  play(name, fade = 0.2, restart = false) {
    const next = this.states.get(name);
    if (!next) return false;
    if (this.current === next && !restart) return false;

    const restarting = this.current === next;
    if (this.previous && this.previous !== next && this.previous !== this.current) {
      this.previous.exit();
    }
    this.previous = restarting ? null : this.current;
    this.current = next;
    next.enter();

    this.blendDuration = Math.max(fade, 1e-4);
    this.blend = restarting || fade <= 1e-4 ? 1 : 0;
    if (this.blend >= 1 && this.previous) {
      this.previous.exit();
      this.previous = null;
    }
    return true;
  }

  update(dt, ctx) {
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / this.blendDuration);
      if (this.blend >= 1 && this.previous) {
        this.previous.exit();
        this.previous = null;
      }
    }

    const w = this.blend;
    if (this.previous) this.previous.update(dt, 1 - w, ctx);
    if (this.current) this.current.update(dt, this.previous ? w : 1, ctx);

    this.rootMotion.set(0, 0, 0);
    if (this.current) {
      const d = this.current.consumeRootMotion(_delta);
      if (d) this.rootMotion.addScaledVector(d, this.previous ? w : 1);
    }
    if (this.previous) {
      const d = this.previous.consumeRootMotion(_delta);
      if (d) this.rootMotion.addScaledVector(d, 1 - w);
    }
  }

  get transitioning() { return this.blend < 1; }
  get currentName() { return this.current?.name ?? '-'; }
}
