import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { GROUP } from '../world/Physics.js';
import { BlendSpace } from '../anim/BlendSpace.js';
import { StateMachine, BlendSpaceState, ClipState } from '../anim/StateMachine.js';
import { buildRootMotionTracks } from '../anim/RootMotion.js';
import { AnimationLayer, upperBodyMask } from '../anim/AnimationLayer.js';
import { ActionRunner } from '../anim/ActionRunner.js';

export const MODE = {
  NORMAL: 'normal',
  ROOT_MOTION: 'rootMotion',
  COLLAPSING: 'collapsing',
  GETTING_UP: 'gettingUp',
};

const ROOT_MOTION_STATES = new Set(['roll', 'getUp', 'collapse']);

const _wish = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _move = new THREE.Vector3();
const _rm = new THREE.Vector3();
const _axis = new THREE.Vector2();
const _tmp = new THREE.Vector3();
const _feet = new THREE.Vector3();
const _down = new THREE.Vector3(0, -1, 0);

export class Character {
  constructor(physics, scene, model) {
    this.physics = physics;
    this.RAPIER = physics.RAPIER;
    this.world = physics.world;
    this.scene = scene;

    this.model = model.scene;
    this.skinnedMesh = model.skinnedMesh;
    this.skeleton = model.skeleton;
    this.bones = model.bones;
    this.clips = model.clips;

    this.root = new THREE.Object3D();
    this.root.add(this.model);
    scene.add(this.root);

    const P = CONFIG.physics;
    this.body = this.world.createRigidBody(
      this.RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 2, 6),
    );
    this.collider = this.world.createCollider(
      this.RAPIER.ColliderDesc
        .capsule(P.capsuleHalfHeight, P.capsuleRadius)
        .setCollisionGroups(GROUP.CHARACTER),
      this.body,
    );
    this.controller = physics.createCharacterController();

    this.velocity = new THREE.Vector3();
    this.horizontalSpeed = 0;
    this.grounded = false;
    this.wasGrounded = false;
    this.crouched = false;
    this.mode = MODE.NORMAL;
    this.facing = 0;
    this.timeSinceGrounded = 0;
    this.jumpBuffer = 0;
    this.rootMotionDelta = new THREE.Vector3();
    this.footIK = null;

    this.mixer = new THREE.AnimationMixer(this.model);
    this.buildAnimation();
  }

  buildAnimation() {
    const L = CONFIG.locomotion;
    this.rootMotion = buildRootMotionTracks(this.clips, CONFIG.bones.root);

    const standing = new BlendSpace(this.mixer, this.clips, L.standing);
    const crouched = new BlendSpace(this.mixer, this.clips, L.crouched);

    this.machine = new StateMachine();
    this.machine.add(new BlendSpaceState('locomotion', standing, (c) => c.speed));
    this.machine.add(new BlendSpaceState('crouch', crouched, (c) => c.speed));

    const clipState = (name, clipName, opts) => {
      const clip = this.clips.get(clipName);
      if (!clip) return null;
      return this.machine.add(new ClipState(
        name, this.mixer.clipAction(clip), this.rootMotion.get(clipName), opts,
      ));
    };

    clipState('jumpStart', 'Jump_Start', { loop: false });
    clipState('jumpLoop', 'Jump_Loop', { loop: true });
    clipState('jumpLand', 'Jump_Land', { loop: false });
    clipState('roll', 'Roll', { loop: false });
    clipState('hitChest', 'Hit_Chest', { loop: false });
    clipState('hitHead', 'Hit_Head', { loop: false });
    clipState('collapse', 'Death01', { loop: false });
    clipState('getUp', 'LayToIdle', { loop: false });

    this.machine.play('locomotion', 0);

    this.upperBody = new AnimationLayer(
      this.bones,
      upperBodyMask(this.bones, CONFIG.bones.spine, CONFIG.layers.spineFalloff),
    );
    this.action = new ActionRunner();
    this.onActionEvent = null;
  }

  get actionTime() {
    if (this.action.source === 'layer') {
      const clip = this.upperBody.clip;
      return clip ? this.upperBody.time / clip.duration : 1;
    }
    const state = this.machine.current;
    return state ? state.normalizedTime : 0;
  }

  timeToLand() {
    const P = CONFIG.physics;
    if (this.velocity.y >= 0) return Infinity;

    _feet.copy(this.feetPosition);
    _feet.y += 0.05;
    const hit = this.physics.raycast(
      _feet, _down, P.landProbeDistance, GROUP.WORLD_ONLY, this.collider,
    );
    if (!hit) return Infinity;

    const speed = -this.velocity.y;
    const gravity = -P.gravity;
    const distance = Math.max(0, hit.distance - 0.05);
    return (Math.sqrt(speed * speed + 2 * gravity * distance) - speed) / gravity;
  }

  canCancel(kind) {
    if (!this.action.running) return true;
    return this.action.allows(kind, this.actionTime);
  }

  playUpperBody(clipName, options) {
    const clip = this.clips.get(clipName);
    if (!clip) return false;
    if (this.action.running && !this.canCancel('action')) return false;
    const started = this.upperBody.play(clipName, clip, {
      blendIn: CONFIG.layers.actionBlendIn,
      blendOut: CONFIG.layers.actionBlendOut,
      ...options,
    });
    if (started) this.action.begin(clipName, CONFIG.actions[clipName], 'layer');
    return started;
  }

  get position() {
    const t = this.body.translation();
    return _move.set(t.x, t.y, t.z);
  }

  get feetPosition() {
    const t = this.body.translation();
    const P = CONFIG.physics;
    const half = this.crouched ? P.crouchHalfHeight : P.capsuleHalfHeight;
    return _tmp.set(t.x, t.y - half - P.capsuleRadius, t.z);
  }

  desiredSpeed(input) {
    const L = CONFIG.locomotion;
    if (this.crouched) return L.crouchSpeed;
    if (input.down('walk')) return L.walkSpeed;
    if (input.down('sprint')) return L.sprintSpeed;
    return L.jogSpeed;
  }

  canAct() { return this.mode === MODE.NORMAL && this.grounded; }

  collapse() {
    if (this.mode !== MODE.NORMAL || !this.machine.states.has('collapse')) return false;
    this.mode = MODE.COLLAPSING;
    this.horizontalSpeed = 0;
    this.velocity.x = 0;
    this.velocity.z = 0;
    this.machine.play('collapse', CONFIG.locomotion.collapseBlend, true);
    this.footIK?.reset();
    return true;
  }

  get grounding() {
    return this.mode === MODE.COLLAPSING || this.mode === MODE.GETTING_UP;
  }

  get settledAirborne() {
    return !this.grounded && this.timeSinceGrounded > CONFIG.physics.groundedGrace;
  }

  startRoll() {
    if (!this.machine.states.has('roll')) return false;
    if (this.mode !== MODE.NORMAL || !this.grounded) return false;
    if (!this.canCancel('dodge')) return false;
    this.upperBody.stop(CONFIG.layers.cancelBlendOut);
    this.mode = MODE.ROOT_MOTION;
    this.machine.play('roll', 0.09, true);
    this.action.begin('Roll', CONFIG.actions.Roll, 'state');
    return true;
  }

  update(dt, input, camera) {
    const P = CONFIG.physics;
    const L = CONFIG.locomotion;

    input.moveAxis(_axis);
    const hasInput = _axis.lengthSq() > 1e-6;
    const rootMotionDriven = this.mode !== MODE.NORMAL;

    camera.forward(_fwd);
    camera.right(_right);
    _wish.set(0, 0, 0)
      .addScaledVector(_fwd, _axis.y)
      .addScaledVector(_right, _axis.x);
    if (_wish.lengthSq() > 1e-8) _wish.normalize();

    if (!rootMotionDriven) {
      this.crouched = input.down('crouch') && this.grounded;
      if (input.consume('roll') && hasInput) {
        if (this.startRoll()) return this.integrate(dt, P);
      }
    }

    if (rootMotionDriven) {
      this.horizontalSpeed = 0;
      this.velocity.x = 0;
      this.velocity.z = 0;
    } else {
      const target = hasInput ? this.desiredSpeed(input) : 0;
      const control = this.grounded ? 1 : L.airControl;
      const heft = clamp01(this.horizontalSpeed / L.sprintSpeed);
      const base = target > this.horizontalSpeed
        ? L.accel + (L.accelSprint - L.accel) * heft
        : L.decel + (L.decelSprint - L.decel) * heft;
      const blend = 1 - Math.exp(-base * control * dt);

      this.velocity.x += (_wish.x * target - this.velocity.x) * blend;
      this.velocity.z += (_wish.z * target - this.velocity.z) * blend;

      this.horizontalSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      if (this.horizontalSpeed < 0.02) {
        this.horizontalSpeed = 0;
        this.velocity.x = 0;
        this.velocity.z = 0;
      }

      if (hasInput) {
        const ratio = clamp01(this.horizontalSpeed / L.sprintSpeed);
        const turn = L.turnRateStill + (L.turnRateSprint - L.turnRateStill) * ratio;
        this.facing = dampAngle(this.facing, Math.atan2(_wish.x, _wish.z), turn, dt);
      }
    }

    this.timeSinceGrounded = this.grounded ? 0 : this.timeSinceGrounded + dt;
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    if (input.consume('jump')) this.jumpBuffer = P.jumpBufferTime;

    const canJump = !rootMotionDriven && !this.crouched
      && this.jumpBuffer > 0 && this.timeSinceGrounded < P.coyoteTime;

    if (canJump) {
      this.velocity.y = P.jumpVelocity;
      this.jumpBuffer = 0;
      this.timeSinceGrounded = P.coyoteTime;
      this.grounded = false;
    } else if (this.grounded && this.velocity.y < 0) {
      this.velocity.y = -P.groundStick;
    } else {
      this.velocity.y = Math.max(this.velocity.y + P.gravity * dt, P.terminalVelocity);
    }

    return this.integrate(dt, P);
  }

  integrate(dt, P) {
    this.wasGrounded = this.grounded;

    _move.copy(this.velocity).multiplyScalar(dt).add(this.rootMotionDelta);
    this.rootMotionDelta.set(0, 0, 0);

    this.controller.computeColliderMovement(
      this.collider, { x: _move.x, y: _move.y, z: _move.z }, undefined, GROUP.CHARACTER,
    );
    const corrected = this.controller.computedMovement();
    this.grounded = this.controller.computedGrounded();

    const t = this.body.translation();
    this.body.setNextKinematicTranslation({
      x: t.x + corrected.x, y: t.y + corrected.y, z: t.z + corrected.z,
    });
  }

  selectState(input) {
    const L = CONFIG.locomotion;
    const current = this.machine.currentName;

    if (this.mode === MODE.COLLAPSING) {
      if (this.machine.current?.finished) {
        this.mode = MODE.GETTING_UP;
        this.machine.play('getUp', CONFIG.locomotion.getUpBlend, true);
      }
      return;
    }

    if (this.mode === MODE.GETTING_UP) {
      if (this.machine.current?.finished) {
        this.mode = MODE.NORMAL;
        this.machine.play('locomotion', CONFIG.locomotion.rootMotionExitFade);
      }
      return;
    }

    if (this.mode === MODE.ROOT_MOTION) {
      const state = this.machine.current;
      const holding = input.down('forward') || input.down('back')
        || input.down('left') || input.down('right');
      if (state.finished || (holding && this.canCancel('move'))) {
        this.mode = MODE.NORMAL;
        this.action.end();
        this.machine.play(this.crouched ? 'crouch' : 'locomotion', L.rootMotionExitFade);
      }
      return;
    }

    if (this.mode !== MODE.NORMAL) return;

    if (this.settledAirborne) {
      if (current !== 'jumpLand' && this.timeToLand() <= CONFIG.physics.landLeadTime) {
        this.machine.play('jumpLand', 0.12, true);
      } else if (this.velocity.y > 0.5 && current !== 'jumpLoop' && current !== 'jumpStart') {
        this.machine.play('jumpStart', 0.08, true);
      } else if (current === 'jumpStart' && this.machine.current.finished) {
        this.machine.play('jumpLoop', 0.12);
      } else if (current !== 'jumpStart' && current !== 'jumpLoop' && current !== 'jumpLand') {
        this.machine.play('jumpLoop', 0.14);
      }
      return;
    }

    if (!this.settledAirborne && (current === 'jumpLoop' || current === 'jumpStart')) {
      this.machine.play('jumpLand', 0.08, true);
      return;
    }

    if (current === 'jumpLand' && !this.machine.current.finished) {
      const moving = this.horizontalSpeed > L.walkSpeed * 0.6;
      if (!moving && this.machine.current.normalizedTime < 0.55) return;
    }

    this.machine.play(this.crouched ? 'crouch' : 'locomotion', 0.18);
  }

  updateAnimation(dt, input) {
    this.selectState(input);
    this.machine.update(dt, { speed: this.horizontalSpeed, crouched: this.crouched });

    const rm = this.machine.rootMotion;
    if (rm.lengthSq() > 1e-12 && ROOT_MOTION_STATES.has(this.machine.currentName)) {
      _rm.copy(rm).multiplyScalar(CONFIG.model.forwardSign);
      _rm.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.facing);
      this.rootMotionDelta.x += _rm.x;
      this.rootMotionDelta.z += _rm.z;
    }

    this.mixer.update(dt);
    this.upperBody.update(dt);
    this.upperBody.apply();

    if (this.action.running) {
      this.action.update(this.actionTime, this.onActionEvent);
      const done = this.action.source === 'layer'
        ? this.upperBody.clip === null
        : this.mode === MODE.NORMAL;
      if (done) this.action.end();
    }
  }

  syncTransform() {
    const t = this.body.translation();
    const P = CONFIG.physics;
    const half = this.crouched ? P.crouchHalfHeight : P.capsuleHalfHeight;
    this.root.position.set(t.x, t.y - half - P.capsuleRadius, t.z);
    this.root.rotation.y = this.facing;
  }
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

function dampAngle(current, target, lambda, dt) {
  let diff = (target - current + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  diff -= Math.PI;
  return current + diff * (1 - Math.exp(-lambda * dt));
}
