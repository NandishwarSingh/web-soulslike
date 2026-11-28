import * as THREE from 'three';

const SURFACE = { color: 0x6b7280, roughness: 0.95, metalness: 0.0 };
const ACCENT = { color: 0x8b6f47, roughness: 0.9, metalness: 0.0 };
const LOOSE = { color: 0xa8763e, roughness: 0.8, metalness: 0.0 };

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _h = new THREE.Vector3();

export class ProvingGround {
  constructor(scene, physics) {
    this.scene = scene;
    this.physics = physics;
    this.group = new THREE.Group();
    this.dynamic = [];
    scene.add(this.group);

    this.surfaceMat = new THREE.MeshStandardMaterial(SURFACE);
    this.accentMat = new THREE.MeshStandardMaterial(ACCENT);
    this.looseMat = new THREE.MeshStandardMaterial(LOOSE);

    this.buildGround();
    this.buildSlopes();
    this.buildStairs();
    this.buildLedges();
    this.buildRubble();
    this.buildLaunchRamp();
  }

  box(halfExtents, position, euler, material) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(halfExtents.x * 2, halfExtents.y * 2, halfExtents.z * 2),
      material,
    );
    mesh.position.copy(position);
    if (euler) mesh.rotation.copy(euler);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    _q.setFromEuler(euler ?? _e.set(0, 0, 0));
    this.physics.addStaticCuboid(halfExtents, position, { x: _q.x, y: _q.y, z: _q.z, w: _q.w });
    return mesh;
  }

  buildGround() {
    this.box(
      _h.set(60, 0.5, 60).clone(),
      _p.set(0, -0.5, 0).clone(),
      null,
      this.surfaceMat,
    );

    const grid = new THREE.GridHelper(120, 120, 0x3b4252, 0x2c313c);
    grid.position.y = 0.002;
    this.group.add(grid);
  }

  buildSlopes() {
    const degrees = [10, 20, 30, 40, 50];
    const width = 3.2;
    const run = 6.0;
    const thickness = 0.25;
    const buried = 1.4;
    degrees.forEach((deg, i) => {
      const rad = deg * Math.PI / 180;
      const rise = run * Math.tan(rad);
      const surfaceLength = run / Math.cos(rad);
      const halfLength = (surfaceLength + buried) / 2;
      const x = -18 + i * (width + 1.4);

      const centreOnSurface = rise / 2 - (buried / 2) * Math.sin(rad);
      const zCentre = -14 + (buried / 2) * Math.cos(rad);
      const dropY = thickness / Math.cos(rad);

      this.box(
        _h.set(width / 2, thickness, halfLength).clone(),
        _p.set(x, centreOnSurface - dropY, zCentre).clone(),
        _e.set(rad, 0, 0).clone(),
        i % 2 ? this.accentMat : this.surfaceMat,
      );
      this.box(
        _h.set(width / 2, (rise + 0.4) / 2, 1.2).clone(),
        _p.set(x, (rise + 0.4) / 2, -14 - run / 2 - 1.2).clone(),
        null,
        this.surfaceMat,
      );
    });
  }

  buildStairs() {
    const rises = [0.10, 0.16, 0.22, 0.28];
    const tread = 0.42;
    const width = 2.6;
    rises.forEach((rise, i) => {
      const steps = Math.ceil(1.9 / rise);
      const x = 6 + i * (width + 1.6);
      for (let s = 0; s < steps; s++) {
        const h = rise * (s + 1);
        this.box(
          _h.set(width / 2, h / 2, tread / 2).clone(),
          _p.set(x, h / 2, -10 - s * tread).clone(),
          null,
          s % 2 ? this.accentMat : this.surfaceMat,
        );
      }
      const top = rise * steps;
      this.box(
        _h.set(width / 2, top / 2, 1.6).clone(),
        _p.set(x, top / 2, -10 - steps * tread - 1.6).clone(),
        null,
        this.surfaceMat,
      );
    });
  }

  buildLedges() {
    const widths = [0.7, 0.45, 0.3];
    widths.forEach((w, i) => {
      const y = 0.9 + i * 0.7;
      this.box(
        _h.set(w / 2, 0.2, 7).clone(),
        _p.set(-6 + i * 2.4, y, 10).clone(),
        null,
        this.accentMat,
      );
      this.box(
        _h.set(1.4, y / 2, 1.0).clone(),
        _p.set(-6 + i * 2.4, y / 2, 3.4).clone(),
        null,
        this.surfaceMat,
      );
    });
  }

  buildRubble() {
    let seed = 20250830;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let i = 0; i < 34; i++) {
      const s = 0.16 + rand() * 0.26;
      const pos = new THREE.Vector3(
        8 + rand() * 9,
        s + rand() * 1.6,
        7 + rand() * 9,
      );
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(s * 2, s * 2, s * 2),
        this.looseMat,
      );
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      const body = this.physics.addDynamicCuboid(
        new THREE.Vector3(s, s, s), pos, s * s * s * 900,
      );
      this.dynamic.push({ mesh, body });
    }
  }

  buildLaunchRamp() {
    const rad = 28 * Math.PI / 180;
    this.box(
      _h.set(2.0, 0.25, 4.5).clone(),
      _p.set(18, 4.5 * Math.sin(rad) / 2 + 0.1, 0).clone(),
      _e.set(rad, 0, 0).clone(),
      this.accentMat,
    );
    this.box(
      _h.set(2.0, 1.4, 1.2).clone(),
      _p.set(18, 1.4, 4.6).clone(),
      null,
      this.surfaceMat,
    );
  }

  syncDynamic() {
    for (const { mesh, body } of this.dynamic) {
      const t = body.translation();
      const r = body.rotation();
      mesh.position.set(t.x, t.y, t.z);
      mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }
}
