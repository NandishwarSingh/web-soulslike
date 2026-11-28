import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { GROUP } from '../world/Physics.js';

const _A = new THREE.Vector3();
const _B = new THREE.Vector3();
const _C = new THREE.Vector3();
const _T = new THREE.Vector3();
const _u = new THREE.Vector3();
const _v = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _pq = new THREE.Quaternion();
const _bq = new THREE.Quaternion();
const _origin = new THREE.Vector3();
const _down = new THREE.Vector3(0, -1, 0);
const _up = new THREE.Vector3(0, 1, 0);
const _n = new THREE.Vector3();
const _dirAT = new THREE.Vector3();
const _kneeDir = new THREE.Vector3();
const _knee = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _identity = new THREE.Quaternion();

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const worldPos = (bone, out) => out.setFromMatrixPosition(bone.matrixWorld);

function rotateBoneWorld(bone, q) {
  bone.parent.getWorldQuaternion(_pq);
  bone.getWorldQuaternion(_bq);
  _bq.premultiply(q);
  bone.quaternion.copy(_pq.invert().multiply(_bq));
  bone.updateMatrixWorld(true);
}

function solveTwoBone(upper, lower, end, target, pole) {
  worldPos(upper, _A);
  worldPos(lower, _B);
  worldPos(end, _C);

  const l1 = _A.distanceTo(_B);
  const l2 = _B.distanceTo(_C);
  if (l1 < 1e-5 || l2 < 1e-5) return;

  const reach = clamp(
    _A.distanceTo(target), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3,
  );
  _dirAT.subVectors(target, _A);
  if (_dirAT.lengthSq() < 1e-10) return;
  _dirAT.normalize();

  _n.crossVectors(_dirAT, pole);
  if (_n.lengthSq() < 1e-8) {
    _n.crossVectors(_dirAT, _u.subVectors(_B, _A));
    if (_n.lengthSq() < 1e-8) return;
  }
  _n.normalize();

  const hip = Math.acos(
    clamp((l1 * l1 + reach * reach - l2 * l2) / (2 * l1 * reach), -1, 1),
  );

  _q.setFromAxisAngle(_n, hip);
  _kneeDir.copy(_dirAT).applyQuaternion(_q);
  _q.setFromAxisAngle(_n, -hip);
  _u.copy(_dirAT).applyQuaternion(_q);
  if (_u.dot(pole) > _kneeDir.dot(pole)) _kneeDir.copy(_u);

  _knee.copy(_A).addScaledVector(_kneeDir, l1);

  _u.subVectors(_B, _A);
  _v.subVectors(_knee, _A);
  if (_u.lengthSq() > 1e-10 && _v.lengthSq() > 1e-10) {
    _q.setFromUnitVectors(_u.normalize(), _v.normalize());
    rotateBoneWorld(upper, _q);
  }

  worldPos(lower, _B);
  worldPos(end, _C);
  _u.subVectors(_C, _B);
  _v.subVectors(target, _B);
  if (_u.lengthSq() > 1e-10 && _v.lengthSq() > 1e-10) {
    _q.setFromUnitVectors(_u.normalize(), _v.normalize());
    rotateBoneWorld(lower, _q);
  }
}

function limitReachVertically(target, hip, maxReach) {
  const dx = target.x - hip.x;
  const dz = target.z - hip.z;
  const h = Math.sqrt(dx * dx + dz * dz);
  if (h >= maxReach) {
    _T.subVectors(target, hip);
    const d = _T.length();
    if (d > maxReach) target.copy(hip).addScaledVector(_T.divideScalar(d), maxReach);
    return;
  }
  const maxDrop = Math.sqrt(maxReach * maxReach - h * h);
  const lowest = hip.y - maxDrop;
  if (target.y < lowest) target.y = lowest;
}

class Leg {
  constructor(bones, side) {
    const B = CONFIG.bones;
    this.thigh = bones.get(B.thigh[side]);
    this.calf = bones.get(B.calf[side]);
    this.foot = bones.get(B.foot[side]);
    this.ball = bones.get(B.ball[side]);
    this.ankleHeight = 0.12;
    this.weight = 0;
    this.target = new THREE.Vector3();
    this.normal = new THREE.Vector3(0, 1, 0);
    this.groundY = 0;
    this.delta = 0;
    this.clearance = 0;
    this.reach = 0.8;
    this.soleNormalLocal = new THREE.Vector3(0, 0, -1);
    this.hit = false;
  }

  get valid() { return this.thigh && this.calf && this.foot; }
}

export class FootIK {
  constructor(character) {
    this.character = character;
    this.physics = character.physics;
    this.pelvis = character.bones.get(CONFIG.bones.pelvis);
    this.legs = {
      l: new Leg(character.bones, 'l'),
      r: new Leg(character.bones, 'r'),
    };
    this.pelvisOffset = 0;
    this.pelvisRest = this.pelvis ? this.pelvis.position.y : 0;
    this.enabled = true;
    this.calibrated = false;
  }

  calibrate() {
    const character = this.character;
    const restY = character.root.position.y;

    character.machine.play('locomotion', 0, true);
    character.machine.update(0, { speed: 0, crouched: false });
    character.mixer.update(0);
    character.root.position.y = 0;
    character.model.updateMatrixWorld(true);

    for (const side of ['l', 'r']) {
      const leg = this.legs[side];
      if (!leg.valid) continue;
      worldPos(leg.foot, _A);
      leg.ankleHeight = Math.max(0.04, _A.y);
      worldPos(leg.thigh, _B);
      worldPos(leg.calf, _C);
      leg.reach = _B.distanceTo(_C) + _C.distanceTo(_A);
      leg.foot.getWorldQuaternion(_bq);
      leg.soleNormalLocal.set(0, 1, 0).applyQuaternion(_bq.invert()).normalize();
    }

    character.root.position.y = restY;
    character.model.updateMatrixWorld(true);
    this.calibrated = true;
  }

  probe(leg) {
    const F = CONFIG.footIK;
    worldPos(leg.foot, _A);
    _origin.set(_A.x, _A.y + F.probeUp, _A.z);

    const hit = this.physics.raycast(
      _origin, _down, F.probeUp + F.probeDown, GROUP.WORLD_ONLY, this.character.collider,
    );
    if (!hit) {
      leg.hit = false;
      return null;
    }

    leg.hit = true;
    leg.normal.copy(hit.normal);
    if (leg.normal.dot(_up) < 0) leg.normal.negate();
    return hit;
  }

  update(dt) {
    if (!this.enabled || !this.pelvis) return;
    if (!this.calibrated) this.calibrate();

    const F = CONFIG.footIK;
    const character = this.character;
    const model = character.model;
    model.updateMatrixWorld(true);

    _pole.set(0, 0, CONFIG.model.forwardSign)
      .applyAxisAngle(_up, character.facing);

    const airborne = character.settledAirborne;

    let drop = 0;
    for (const side of ['l', 'r']) {
      const leg = this.legs[side];
      if (!leg.valid) continue;

      const hit = airborne ? null : this.probe(leg);
      worldPos(leg.foot, _A);

      if (!hit) {
        leg.hit = false;
        leg.weight = THREE.MathUtils.damp(
          leg.weight, 0, airborne ? F.airborneFade : F.unplantRate, dt,
        );
        leg.clearance = 0;
        continue;
      }

      leg.groundY = hit.point.y;
      const sole = _A.y - leg.ankleHeight;
      const clearance = sole - leg.groundY;
      leg.clearance = clearance;

      const animLift = sole - character.root.position.y;
      const [near, far] = F.plantRange;
      const stance = 1 - clamp((animLift - near) / (far - near), 0, 1);
      const reachStart = F.maxCorrection * F.reachFadeStart;
      const reachable = 1 - clamp(
        (Math.abs(clearance) - reachStart) / (F.maxCorrection - reachStart), 0, 1,
      );
      const planted = stance * reachable;
      const rate = planted < leg.weight ? F.unplantRate : F.blendRate;
      leg.weight = THREE.MathUtils.damp(leg.weight, planted, rate, dt);

      drop = Math.max(drop, clamp(clearance, 0, F.maxPelvisDrop) * leg.weight);
    }

    const wantOffset = clamp(-drop, -F.maxPelvisDrop, 0);
    this.pelvisOffset = THREE.MathUtils.damp(this.pelvisOffset, wantOffset, F.pelvisRate, dt);

    if (Math.abs(this.pelvisOffset) > 1e-5) {
      const scale = this.pelvis.getWorldScale(_u).y || 1;
      this.pelvis.parent.getWorldQuaternion(_pq);
      _v.set(0, this.pelvisOffset / scale, 0).applyQuaternion(_pq.invert());
      this.pelvis.position.add(_v);
      this.pelvis.updateMatrixWorld(true);
      model.updateMatrixWorld(true);
    }

    for (const side of ['l', 'r']) {
      const leg = this.legs[side];
      if (!leg.valid || leg.weight <= 1e-3 || !leg.hit) continue;

      worldPos(leg.thigh, _B);
      worldPos(leg.foot, _A);

      _origin.set(_A.x, _A.y + F.probeUp, _A.z);
      const settled = this.physics.raycast(
        _origin, _down, F.probeUp + F.probeDown, GROUP.WORLD_ONLY, this.character.collider,
      );
      if (settled) {
        leg.groundY = settled.point.y;
        leg.normal.copy(settled.normal);
        if (leg.normal.dot(_up) < 0) leg.normal.negate();
      }

      const wantY = leg.groundY + leg.ankleHeight;
      const lift = clamp(wantY - _A.y, -F.maxCorrection, F.maxCorrection);
      leg.target.set(_A.x, _A.y + lift * leg.weight, _A.z);

      limitReachVertically(leg.target, _B, leg.reach * 0.99);

      solveTwoBone(leg.thigh, leg.calf, leg.foot, leg.target, _pole);

      for (let pass = 0; pass < F.settlePasses; pass++) {
        worldPos(leg.foot, _A);
        _origin.set(_A.x, _A.y + F.probeUp, _A.z);
        const under = this.physics.raycast(
          _origin, _down, F.probeUp + F.probeDown, GROUP.WORLD_ONLY, this.character.collider,
        );
        if (!under) break;
        const penetration = under.point.y + leg.ankleHeight - _A.y;
        if (penetration <= F.penetrationSlack) break;
        leg.target.y += penetration;
        worldPos(leg.thigh, _B);
        limitReachVertically(leg.target, _B, leg.reach * 0.99);
        solveTwoBone(leg.thigh, leg.calf, leg.foot, leg.target, _pole);
      }

      if (F.normalWeight > 0) {
        leg.foot.getWorldQuaternion(_bq);
        _u.copy(leg.soleNormalLocal).applyQuaternion(_bq).normalize();
        _q.setFromUnitVectors(_u, leg.normal);
        _q.slerp(_identity, 1 - F.normalWeight * leg.weight);
        rotateBoneWorld(leg.foot, _q);
      }
    }
  }

  reset() {
    this.pelvisOffset = 0;
    this.legs.l.weight = 0;
    this.legs.r.weight = 0;
  }
}
