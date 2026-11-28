import * as THREE from 'three';
import { CONFIG } from './config.js';
import { Loop } from './core/Loop.js';
import { loadCharacter } from './core/Assets.js';
import { Input } from './input/Input.js';
import { FollowCamera } from './camera/FollowCamera.js';
import { Physics } from './world/Physics.js';
import { ProvingGround } from './world/ProvingGround.js';
import { Character } from './char/Character.js';
import { FootIK } from './anim/FootIK.js';
import { Hud } from './ui/Hud.js';

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x11141a);
scene.fog = new THREE.Fog(0x11141a, 45, 105);

const camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, innerWidth / innerHeight, 0.1, 400);

const hemi = new THREE.HemisphereLight(0x9fb4d0, 0x3a3226, 1.15);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffe9c8, 2.1);
sun.position.set(14, 22, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 90;
sun.shadow.camera.left = -35;
sun.shadow.camera.right = 35;
sun.shadow.camera.top = 35;
sun.shadow.camera.bottom = -35;
sun.shadow.bias = -0.0009;
scene.add(sun);
scene.add(sun.target);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

async function boot() {
  const physics = await Physics.create();
  const model = await loadCharacter();

  const ground = new ProvingGround(scene, physics);
  const character = new Character(physics, scene, model);
  const input = new Input(renderer.domElement);
  const follow = new FollowCamera(camera, physics);
  follow.exclude = character.collider;
  character.footIK = new FootIK(character);
  character.footIK.calibrate();
  const hud = new Hud();
  character.onActionEvent = (event, action) => hud.note(`${action}: ${event}`);

  document.getElementById('loading')?.remove();

  const loop = new Loop({
    step: (dt) => {
      handleActions(input, character);
      character.update(dt, input, follow);
      physics.step();
      input.endFrame();
    },
    render: (_alpha, delta) => {
      const [dx, dy] = input.takeLook();
      follow.applyLook(dx, dy, input.takeZoom());

      character.syncTransform();
      character.updateAnimation(delta, input);
      if (!character.grounding) character.footIK.update(delta);
      ground.syncDynamic();
      hud.update(character);

      const ratio = character.horizontalSpeed / CONFIG.locomotion.sprintSpeed;
      const focus = character.feetPosition;
      follow.update(delta, focus, THREE.MathUtils.clamp(ratio, 0, 1));

      const p = focus;
      sun.position.set(p.x + 14, p.y + 22, p.z + 10);
      sun.target.position.copy(p);

      renderer.render(scene, camera);
    },
  });

  loop.start();

  Object.assign(globalThis, { scene, character, physics, model, follow, CONFIG });
}

function handleActions(input, character) {
  if (input.consume('collapse')) character.collapse();
  if (input.consume('upperAction')) character.playUpperBody('Punch_Jab');

  if (input.consume('toggleColliders')) {
    CONFIG.debug.showColliders = !CONFIG.debug.showColliders;
  }
}

boot().catch((err) => {
  console.error(err);
  const el = document.getElementById('loading');
  if (el) el.textContent = 'failed: ' + err.message;
});
