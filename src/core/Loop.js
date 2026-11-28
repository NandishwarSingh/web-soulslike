import { CONFIG } from '../config.js';

export class Loop {
  constructor({ step, render }) {
    this.step = step;
    this.render = render;
    this.accumulator = 0;
    this.last = 0;
    this.running = false;
    this.frame = this.frame.bind(this);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now() / 1000;
    requestAnimationFrame(this.frame);
  }

  stop() {
    this.running = false;
  }

  frame(now) {
    if (!this.running) return;
    requestAnimationFrame(this.frame);

    const t = now / 1000;
    const delta = Math.min(t - this.last, CONFIG.loop.maxFrameDelta);
    this.last = t;

    const dt = CONFIG.loop.fixedStep;
    this.accumulator += delta;

    let steps = 0;
    while (this.accumulator >= dt && steps < CONFIG.loop.maxSubSteps) {
      this.step(dt);
      this.accumulator -= dt;
      steps++;
    }
    if (steps === CONFIG.loop.maxSubSteps) this.accumulator = 0;

    this.render(this.accumulator / dt, delta);
  }
}
