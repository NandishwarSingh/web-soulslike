import { CONFIG } from '../config.js';

const STYLE = `
#hud {
  position: fixed; top: 12px; left: 12px; pointer-events: none;
  font: 12px/1.55 ui-monospace, SFMono-Regular, Menlo, monospace;
  color: #cdd6e4; background: rgba(12, 15, 20, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.09); border-radius: 6px;
  padding: 10px 13px; min-width: 210px;
}
#hud b { color: #f0f4fa; font-weight: 600; }
#hud .row { display: flex; justify-content: space-between; gap: 18px; }
#hud .k { color: #8a94a6; }
#hud .on { color: #7fd88f; }
#hud .warn { color: #f0b352; }
#hud hr { border: none; border-top: 1px solid rgba(255,255,255,0.08); margin: 6px 0; }
#help {
  position: fixed; bottom: 12px; left: 12px; pointer-events: none;
  font: 11px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace;
  color: #7c8698; background: rgba(12, 15, 20, 0.6);
  border-radius: 6px; padding: 8px 11px;
}
`;

const HELP = [
  'WASD move · Shift sprint · Alt walk · Ctrl/C crouch',
  'Space jump · Q roll · click to capture mouse',
  'R collapse and get up · E upper body action',
].join('<br>');

export class Hud {
  constructor() {
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.appendChild(style);

    this.el = document.createElement('div');
    this.el.id = 'hud';
    document.body.appendChild(this.el);

    const help = document.createElement('div');
    help.id = 'help';
    help.innerHTML = HELP;
    document.body.appendChild(help);

    this.accum = 0;
    this.event = '-';
    this.eventAt = 0;
  }

  note(text) {
    this.event = text;
    this.eventAt = performance.now();
  }

  update(character) {
    this.accum++;
    if (this.accum % 4) return;

    const row = (k, v, cls = '') =>
      `<div class="row"><span class="k">${k}</span><span class="${cls}">${v}</span></div>`;

    const state = character.machine.currentName
      + (character.machine.transitioning ? ' →' : '');

    let html = '';
    html += row('mode', character.mode, character.mode === 'normal' ? '' : 'warn');
    html += row('state', state);
    html += row('speed', `${character.horizontalSpeed.toFixed(2)} m/s`);
    html += row('grounded', character.grounded ? 'yes' : 'no', character.grounded ? 'on' : 'warn');
    html += row('crouched', character.crouched ? 'yes' : 'no');

    const layer = character.upperBody;
    const action = character.action;
    html += '<hr>';
    html += row('upper layer', layer.name);
    html += row('layer weight', layer.weight.toFixed(2), layer.weight > 0.01 ? 'on' : '');
    html += row('action', action.name, action.running ? 'warn' : '');
    if (action.running) {
      html += row('action time', character.actionTime.toFixed(2));
      html += row('can dodge', character.canCancel('dodge') ? 'yes' : 'no',
        character.canCancel('dodge') ? 'on' : 'warn');
    }
    const fresh = performance.now() - this.eventAt < 1200;
    html += row('event', fresh ? this.event : '-', fresh ? 'on' : '');

    const ik = character.footIK;
    html += '<hr>';
    html += row('ik pelvis', `${ik.pelvisOffset.toFixed(3)} m`);
    html += row('ik foot L/R', `${ik.legs.l.weight.toFixed(2)} / ${ik.legs.r.weight.toFixed(2)}`);

    this.el.innerHTML = html;
  }
}
