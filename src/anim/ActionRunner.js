export class ActionRunner {
  constructor() {
    this.name = '-';
    this.def = null;
    this.source = null;
    this.previous = 0;
    this.fired = new Set();
    this.lastEvent = '-';
  }

  get running() { return this.def !== null; }

  begin(name, def, source) {
    this.name = name;
    this.def = def ?? null;
    this.source = source;
    this.previous = 0;
    this.fired.clear();
    this.lastEvent = '-';
  }

  end() {
    this.name = '-';
    this.def = null;
    this.source = null;
    this.previous = 0;
    this.fired.clear();
  }

  update(normalizedTime, emit) {
    if (!this.def) return;
    const events = this.def.events;
    if (events) {
      for (const event of events) {
        if (this.fired.has(event.name)) continue;
        if (normalizedTime < event.at && normalizedTime >= this.previous) continue;
        if (normalizedTime >= event.at) {
          this.fired.add(event.name);
          this.lastEvent = event.name;
          emit?.(event.name, this.name);
        }
      }
    }
    this.previous = normalizedTime;
  }

  allows(kind, normalizedTime) {
    if (!this.def) return true;
    const at = this.def.cancel?.[kind];
    if (at === undefined) return false;
    return normalizedTime >= at;
  }

  window(kind) {
    return this.def?.cancel?.[kind];
  }
}
