import * as THREE from 'three';
import { CONFIG } from '../config.js';

export const GROUP = {
  WORLD: (0x0001 << 16) | 0xffff,
  RAGDOLL: (0x0002 << 16) | 0x0001,
  WORLD_ONLY: (0x0001 << 16) | 0x0001,
  CHARACTER: (0x0004 << 16) | 0x0001,
};

const _origin = new THREE.Vector3();
const _dirTmp = new THREE.Vector3();

export class Physics {
  constructor(RAPIER) {
    this.RAPIER = RAPIER;
    this.world = new RAPIER.World({ x: 0, y: CONFIG.physics.gravity, z: 0 });
    this.world.timestep = CONFIG.loop.fixedStep;
    this.eventQueue = new RAPIER.EventQueue(true);
  }

  static async create() {
    const RAPIER = await import('@dimforge/rapier3d-compat');
    await RAPIER.init();
    return new Physics(RAPIER);
  }

  step() {
    this.world.step(this.eventQueue);
  }

  createCharacterController() {
    const P = CONFIG.physics;
    const c = this.world.createCharacterController(P.characterOffset);
    c.setUp({ x: 0, y: 1, z: 0 });
    c.setMaxSlopeClimbAngle(P.maxSlopeClimbAngle);
    c.setMinSlopeSlideAngle(P.minSlopeSlideAngle);
    c.enableAutostep(P.autostepHeight, P.autostepMinWidth, true);
    c.enableSnapToGround(P.snapToGround);
    c.setApplyImpulsesToDynamicBodies(true);
    c.setCharacterMass(P.characterMass);
    return c;
  }

  addStaticTrimesh(geometry, matrix) {
    const g = geometry.clone().applyMatrix4(matrix);
    const pos = g.attributes.position.array;
    const idx = g.index
      ? new Uint32Array(g.index.array)
      : new Uint32Array(Array.from({ length: pos.length / 3 }, (_, i) => i));
    const body = this.world.createRigidBody(this.RAPIER.RigidBodyDesc.fixed());
    const desc = this.RAPIER.ColliderDesc.trimesh(new Float32Array(pos), idx)
      .setCollisionGroups(GROUP.WORLD);
    this.world.createCollider(desc, body);
    g.dispose();
    return body;
  }

  addStaticCuboid(halfExtents, position, quaternion) {
    const body = this.world.createRigidBody(
      this.RAPIER.RigidBodyDesc.fixed()
        .setTranslation(position.x, position.y, position.z)
        .setRotation(quaternion),
    );
    const desc = this.RAPIER.ColliderDesc
      .cuboid(halfExtents.x, halfExtents.y, halfExtents.z)
      .setCollisionGroups(GROUP.WORLD);
    this.world.createCollider(desc, body);
    return body;
  }

  addDynamicCuboid(halfExtents, position, mass) {
    const body = this.world.createRigidBody(
      this.RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(position.x, position.y, position.z)
        .setLinearDamping(0.05)
        .setAngularDamping(0.2),
    );
    const desc = this.RAPIER.ColliderDesc
      .cuboid(halfExtents.x, halfExtents.y, halfExtents.z)
      .setMass(mass)
      .setFriction(0.7)
      .setCollisionGroups(GROUP.WORLD);
    this.world.createCollider(desc, body);
    return body;
  }

  raycast(origin, direction, maxDistance, groups, excludeCollider) {
    const ray = new this.RAPIER.Ray(
      { x: origin.x, y: origin.y, z: origin.z },
      { x: direction.x, y: direction.y, z: direction.z },
    );
    const hit = this.world.castRayAndGetNormal(
      ray, maxDistance, true, undefined, groups, excludeCollider,
    );
    if (!hit) return null;
    return {
      distance: hit.timeOfImpact,
      point: new THREE.Vector3(
        origin.x + direction.x * hit.timeOfImpact,
        origin.y + direction.y * hit.timeOfImpact,
        origin.z + direction.z * hit.timeOfImpact,
      ),
      normal: new THREE.Vector3(hit.normal.x, hit.normal.y, hit.normal.z),
    };
  }

  sphereCastFromTarget(origin, direction, maxDistance, radius, excludeCollider) {
    const shape = new this.RAPIER.Ball(radius);
    const hit = this.world.castShape(
      { x: origin.x, y: origin.y, z: origin.z },
      { x: 0, y: 0, z: 0, w: 1 },
      { x: direction.x, y: direction.y, z: direction.z },
      shape,
      0,
      maxDistance,
      true,
      undefined,
      GROUP.WORLD,
      excludeCollider,
    );
    if (!hit) return null;
    const toi = hit.time_of_impact ?? hit.timeOfImpact;
    return typeof toi === 'number' ? toi : null;
  }
}
