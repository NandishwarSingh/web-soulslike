import * as THREE from 'three';
import { CONFIG } from '../config.js';

const _target = new THREE.Vector3();
const _desired = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _offset = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _dirBack = new THREE.Vector3();

export class FollowCamera {
  constructor(camera, physics) {
    this.camera = camera;
    this.physics = physics;
    this.yaw = 0;
    this.pitch = -0.15;
    this.distance = CONFIG.camera.distance;
    this.currentDistance = this.distance;
    this.position = new THREE.Vector3();
    this.exclude = null;
    this.initialised = false;
  }

  applyLook(dx, dy, zoomSteps) {
    const C = CONFIG.camera;
    this.yaw -= dx * C.sensitivity;
    this.pitch -= dy * C.sensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch, C.minPitch, C.maxPitch);
    if (zoomSteps) {
      this.distance = THREE.MathUtils.clamp(
        this.distance + zoomSteps * 0.4, C.minDistance, C.maxDistance,
      );
    }
  }

  forward(out) {
    return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).normalize();
  }

  right(out) {
    return out.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw)).normalize();
  }

  update(dt, focusPosition, speedRatio) {
    const C = CONFIG.camera;

    _target.copy(focusPosition);
    _target.y += C.height;
    this.right(_right);
    _target.addScaledVector(_right, -C.shoulder);

    const cp = Math.cos(this.pitch);
    _dir.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp).normalize();

    let dist = this.distance;
    const hit = this.physics.sphereCastFromTarget(
      _target, _dirBack.copy(_dir).negate(), dist, C.collisionRadius, this.exclude,
    );
    if (hit !== null) dist = Math.max(C.minDistance, hit);

    this.currentDistance = this.initialised
      ? THREE.MathUtils.damp(this.currentDistance, dist, 12, dt)
      : dist;

    _desired.copy(_target).addScaledVector(_dir, -this.currentDistance);

    if (!this.initialised) {
      this.position.copy(_desired);
      this.initialised = true;
    } else {
      const t = 1 - Math.exp(-C.lagPosition * dt);
      this.position.lerp(_desired, t);
    }

    this.camera.position.copy(this.position);
    this.camera.lookAt(_target);

    const targetFov = C.fov + C.fovSprintBoost * speedRatio;
    if (Math.abs(this.camera.fov - targetFov) > 0.01) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    }
  }
}
