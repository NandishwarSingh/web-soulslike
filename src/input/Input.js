const KEY_ACTIONS = {
  KeyW: 'forward', ArrowUp: 'forward',
  KeyS: 'back', ArrowDown: 'back',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  ShiftLeft: 'sprint', ShiftRight: 'sprint',
  AltLeft: 'walk', AltRight: 'walk',
  ControlLeft: 'crouch', KeyC: 'crouch',
  Space: 'jump',
  KeyQ: 'roll',
};

const PRESS_ACTIONS = {
  KeyE: 'upperAction',
  KeyR: 'collapse',
  KeyB: 'toggleColliders',
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.held = new Set();
    this.pressed = new Set();
    this.lookX = 0;
    this.lookY = 0;
    this.zoom = 0;
    this.pointerLocked = false;

    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const a = KEY_ACTIONS[e.code];
      if (a) { this.held.add(a); e.preventDefault(); }
      const p = PRESS_ACTIONS[e.code];
      if (p) { this.pressed.add(p); e.preventDefault(); }
      if (KEY_ACTIONS[e.code] === 'jump') this.pressed.add('jump');
      if (KEY_ACTIONS[e.code] === 'roll') this.pressed.add('roll');
    });

    addEventListener('keyup', (e) => {
      const a = KEY_ACTIONS[e.code];
      if (a) this.held.delete(a);
    });

    addEventListener('blur', () => this.held.clear());

    canvas.addEventListener('click', () => {
      if (!this.pointerLocked) canvas.requestPointerLock();
    });

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === canvas;
    });

    addEventListener('mousemove', (e) => {
      if (!this.pointerLocked) return;
      this.lookX += e.movementX;
      this.lookY += e.movementY;
    });

    canvas.addEventListener('wheel', (e) => {
      this.zoom += Math.sign(e.deltaY);
      e.preventDefault();
    }, { passive: false });
  }

  down(action) { return this.held.has(action); }

  consume(action) {
    if (!this.pressed.has(action)) return false;
    this.pressed.delete(action);
    return true;
  }

  moveAxis(out) {
    out.x = (this.down('right') ? 1 : 0) - (this.down('left') ? 1 : 0);
    out.y = (this.down('forward') ? 1 : 0) - (this.down('back') ? 1 : 0);
    const len = Math.hypot(out.x, out.y);
    if (len > 1) { out.x /= len; out.y /= len; }
    return out;
  }

  takeLook() {
    const x = this.lookX, y = this.lookY;
    this.lookX = 0; this.lookY = 0;
    return [x, y];
  }

  takeZoom() {
    const z = this.zoom;
    this.zoom = 0;
    return z;
  }

  endFrame() { this.pressed.clear(); }
}
