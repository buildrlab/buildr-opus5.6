import { clamp } from './math';

export type Action = 'help' | 'jump' | 'use' | 'whistle' | 'photo' | 'pause' | 'mute' | 'confirm' | 'chart' | 'album' | 'walk' | 'skip';
export type Device = 'keyboard' | 'touch' | 'gamepad';

const KEYS: Record<string, Action> = {
  Space: 'jump', KeyE: 'use', KeyF: 'use', Enter: 'confirm', NumpadEnter: 'confirm', KeyQ: 'whistle',
  KeyP: 'photo', Escape: 'pause', KeyM: 'mute', KeyH: 'help', Slash: 'help', Tab: 'chart', KeyB: 'album',
};
const PAD: Record<number, Action> = { 0: 'jump', 2: 'use', 3: 'whistle', 8: 'photo', 9: 'pause', 12: 'chart', 13: 'walk', 15: 'skip' };

/** No finger. Any number at all can be a finger's, so this is one that never is. */
const NONE = Infinity;
/** Pixels a thumb slides on a button before it is walking her, and no longer pressing. */
const SLIDE = 12;
/** Where a touch is always for what is under it. */
const THEIRS = '.layer, .menu, .card, .answers, .g-games, input, select, textarea';

/** Keyboard and mouse, touch, and gamepad folded into one set of intentions. */
export class Input {
  /** Movement in the camera's frame: x right, y forward, length 0..1. */
  readonly move = { x: 0, y: 0 };
  /** Look movement since the last frame, radians. */
  readonly look = { x: 0, y: 0 };
  run = false;
  shield = false;
  jumpHeld = false;
  /** E, F, left mouse, X on a pad, or the touch button. For the pitch, where it is held for power. */
  useHeld = false;
  zoom = 0;
  device: Device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard';
  sensitivity = 1;
  invertY = false;
  /** While false, clicks do not take the mouse. Menus and cards set this. */
  captureMouse = false;
  /** While the chart is open, Tab closes it again. */
  tabOpensChart = false;
  /** On foot. In a boat, on a bicycle or in a game both hands may be steering. */
  arrowsLook = false;
  onDevice: (device: Device) => void = () => {};

  private pressed = new Set<Action>();
  private keys = new Set<string>();
  private dragging = false;
  private touchMove = { id: NONE, x0: 0, y0: 0, x: 0, y: 0 };
  private touchLook = { id: NONE, x: 0, y: 0 };
  /** A left thumb that came down on a button over the picture. */
  private onButton = { id: NONE, x: 0, y: 0 };
  /** It slid away to walk, so letting go of it presses nothing. */
  private slid = false;
  private touchShield = false;
  private touchJump = false;
  private touchUse = false;
  private mouseUse = false;
  private mouseShield = false;
  private lookX = 0;
  private lookY = 0;
  private padButtons: boolean[] = [];
  /** Set by scripted play, for tests. */
  script: { x: number; y: number; run: boolean; jumpHeld: boolean; shield: boolean; useHeld?: boolean } | null = null;

  /** Pushes the stick for her while the player leaves it alone. */
  auto: { x: number; y: number; run: boolean } | null = null;
  /** The player is pushing it. */
  pushed = false;
  /** As if the button had been pressed. */
  nudge(action: Parameters<Input['take']>[0]): void {
    this.pressed.add(action);
  }

  constructor(private surface: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.matches?.('input, select, textarea') && e.code !== 'Escape') return;
      this.setDevice('keyboard');
      this.keys.add(e.code);
      // In a menu, Tab moves between the buttons as it does anywhere else.
      if (e.code === 'Tab' && !this.captureMouse && !this.tabOpensChart) return;
      const action = KEYS[e.code];
      // A focused button already answers Enter and Space by itself.
      if (action && !(target?.matches?.('button, a') && (action === 'jump' || action === 'confirm'))) {
        this.pressed.add(action);
        if (action === 'jump' || action === 'chart') e.preventDefault();
      }
      if (e.code.startsWith('Arrow')) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => document.hidden && this.releaseAll());

    surface.addEventListener('contextmenu', (e) => e.preventDefault());
    surface.addEventListener('pointerdown', (e) => this.down(e));
    addEventListener('pointerdown', (e) => this.downOnButton(e), { capture: true, passive: true });
    addEventListener('click', (e) => {
      if (!this.slid) return;
      this.slid = false;
      e.preventDefault();
      e.stopPropagation();
    }, { capture: true });
    addEventListener('pointermove', (e) => this.moved(e));
    addEventListener('pointerup', (e) => this.up(e));
    addEventListener('pointercancel', (e) => this.up(e));
    surface.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.wheel(e);
    }, { passive: false });
    // Safari has events of its own for two fingers pinching a trackpad.
    let pinch = 1;
    surface.addEventListener('gesturestart', (e) => {
      e.preventDefault();
      pinch = 1;
    });
    surface.addEventListener('gesturechange', (e) => {
      e.preventDefault();
      const { scale } = e as Event & { scale?: number };
      if (!scale || this.device === 'touch') return;
      this.zoom -= Math.log(scale / pinch) * 8;
      pinch = scale;
    });
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement !== this.surface) this.dragging = false;
    });
  }

  press(action: Action): void {
    this.pressed.add(action);
  }

  /** True once for each press. */
  take(action: Action): boolean {
    return this.pressed.delete(action);
  }

  peek(action: Action): boolean {
    return this.pressed.has(action);
  }

  clear(): void {
    this.pressed.clear();
    this.lookX = this.lookY = this.zoom = 0;
  }

  /** Menus are being worked with a gamepad. */
  onPad(): void {
    this.setDevice('gamepad');
  }
  /** Whatever is held on the gamepad now has already been dealt with. */
  swallowPad(): void {
    const pad = navigator.getGamepads?.().find((p) => p && p.mapping === 'standard');
    pad?.buttons.forEach((b, i) => (this.padButtons[i] = b.pressed));
  }

  setTouchShield(on: boolean): void {
    this.touchShield = on;
  }

  /** After a game the jump button is back where the game's own was, with a thumb still going on it. */
  settle(ms = 900): void {
    this.calmAt = performance.now() + ms;
  }
  private calmAt = 0;

  setTouchJump(on: boolean): void {
    if (on && performance.now() < this.calmAt) return;
    this.touchJump = on;
    if (on) this.pressed.add('jump');
  }

  setTouchUse(on: boolean): void {
    this.touchUse = on;
  }

  releaseMouse(): void {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  get mouseLocked(): boolean {
    return document.pointerLockElement === this.surface;
  }

  /** Where the thumb stick is, for drawing it. Null when not touched. */
  get stick(): { x0: number; y0: number; x: number; y: number } | null {
    return this.touchMove.id !== NONE ? this.touchMove : null;
  }

  update(dt: number): void {
    const k = this.keys;
    let x = +k.has('KeyD') - +k.has('KeyA');
    let y = +k.has('KeyW') - +k.has('KeyS');
    const [ax, ay] = [+k.has('ArrowRight') - +k.has('ArrowLeft'), +k.has('ArrowUp') - +k.has('ArrowDown')];
    // The arrows walk by themselves. With the other hand already walking, they look about.
    if (this.arrowsLook && (x || y)) {
      this.lookX -= ax * 1.9 * dt * this.sensitivity;
      this.lookY += ay * 1.1 * dt * this.sensitivity * (this.invertY ? -1 : 1);
    } else [x, y] = [clamp(x + ax, -1, 1), clamp(y + ay, -1, 1)];
    this.run = k.has('ShiftLeft') || k.has('ShiftRight');
    this.shield = k.has('KeyC') || this.mouseShield || this.touchShield;
    this.jumpHeld = k.has('Space') || this.touchJump;
    this.useHeld = k.has('KeyE') || k.has('KeyF') || this.mouseUse || this.touchUse;

    if (this.touchMove.id !== NONE) {
      x = (this.touchMove.x - this.touchMove.x0) / 52;
      y = -(this.touchMove.y - this.touchMove.y0) / 52;
      this.run = Math.hypot(x, y) > 1.25;
    }
    this.look.x = this.lookX;
    this.look.y = this.lookY;
    this.lookX = this.lookY = 0;

    const pad = navigator.getGamepads?.().find((p) => p && p.mapping === 'standard');
    if (pad) {
      const [lx, ly, rx, ry] = pad.axes;
      if (Math.hypot(lx, ly) > 0.18) {
        this.setDevice('gamepad');
        x = lx;
        y = -ly;
      }
      if (Math.hypot(rx, ry) > 0.14) {
        this.setDevice('gamepad');
        this.look.x -= rx * Math.abs(rx) * 3.2 * dt * this.sensitivity;
        this.look.y -= ry * Math.abs(ry) * 2.2 * dt * this.sensitivity * (this.invertY ? -1 : 1);
      }
      pad.buttons.forEach((b, i) => {
        if (b.pressed && !this.padButtons[i]) {
          this.setDevice('gamepad');
          if (PAD[i]) this.pressed.add(PAD[i]);
          if (i === 0) this.pressed.add('confirm');
        }
        this.padButtons[i] = b.pressed;
      });
      this.run ||= pad.buttons[7]?.pressed || pad.buttons[10]?.pressed;
      this.shield ||= pad.buttons[6]?.pressed;
      this.jumpHeld ||= pad.buttons[0]?.pressed;
      this.useHeld ||= pad.buttons[2]?.pressed;
    }

    if (this.script) {
      ({ x, y } = this.script);
      this.run = this.script.run;
      this.jumpHeld = this.script.jumpHeld;
      this.shield = this.script.shield;
      this.useHeld = this.script.useHeld ?? false;
    }
    this.pushed = Math.hypot(x, y) > 0.25;
    if (this.auto && !this.pushed) ({ x, y, run: this.run } = this.auto);
    const length = Math.hypot(x, y);
    const scale = length > 1 ? 1 / length : 1;
    this.move.x = clamp(x * scale, -1, 1);
    this.move.y = clamp(y * scale, -1, 1);
  }

  private setDevice(device: Device): void {
    if (this.device === device) return;
    this.device = device;
    this.onDevice(device);
  }

  private swiped = -Infinity;
  /** A mouse's wheel zooms. Two fingers on a trackpad look about, as a thumb does on a phone, and pinching zooms. */
  private wheel(e: WheelEvent): void {
    // A wheel turns in notches of 120, or tells of whole lines. A trackpad does neither.
    const { wheelDeltaX = 0, wheelDeltaY = 0 } = e as WheelEvent & { wheelDeltaX?: number; wheelDeltaY?: number };
    const notch = Math.abs(wheelDeltaY || wheelDeltaX);
    const notched = e.deltaMode !== 0 || (notch ? notch % 120 === 0 : Math.abs(e.deltaY || e.deltaX) >= 50);
    if (e.ctrlKey) {
      this.zoom += clamp(e.deltaY * 0.12, -1, 1);
    } else if (notched && e.timeStamp - this.swiped > 400) {
      this.zoom += Math.sign(e.deltaY);
    } else if (this.captureMouse) {
      this.swiped = e.timeStamp;
      this.turn(-e.deltaX, -e.deltaY, 0.0032);
    }
  }

  private down(e: PointerEvent): void {
    if (e.pointerType === 'touch') {
      this.setDevice('touch');
      if (e.clientX < innerWidth * 0.45 && this.touchMove.id === NONE) {
        Object.assign(this.touchMove, { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY });
      } else if (this.touchLook.id === NONE) {
        Object.assign(this.touchLook, { id: e.pointerId, x: e.clientX, y: e.clientY });
      }
      return;
    }
    this.setDevice('keyboard');
    if (e.button === 2) this.mouseShield = true;
    if (!this.captureMouse) return;
    this.dragging = true;
    // The click that takes the mouse is not a kick.
    if (e.button === 0 && this.mouseLocked) this.mouseUse = true;
    if (e.button === 0 && !document.pointerLockElement) {
      this.lockMouse();
    }
  }

  /** Buttons lie where a left thumb lands. Pressed, they are buttons. Pushed, they are the stick. */
  private downOnButton(e: PointerEvent): void {
    this.slid = false;
    if (e.pointerType !== 'touch' || e.target === this.surface || e.clientX >= innerWidth * 0.45 || this.touchMove.id !== NONE) return;
    const at = e.target as Element;
    if (!at.closest?.('#ui.playing:not(.scene, .quiet)') || at.closest(THEIRS)) return;
    // Pads that are held or drummed on say so themselves.
    const button = at.closest('button');
    if (button && getComputedStyle(button).touchAction === 'none') return;
    Object.assign(this.onButton, { id: e.pointerId, x: e.clientX, y: e.clientY });
  }

  lockMouse(): void {
    // Refused in some embedded frames; dragging works there instead.
    try {
      const asked = this.surface.requestPointerLock() as unknown as Promise<void> | undefined;
      asked?.catch?.(() => {});
    } catch { /* dragging still works */ }
  }

  private moved(e: PointerEvent): void {
    if (e.pointerType === 'touch') {
      const { onButton } = this;
      if (e.pointerId === onButton.id && this.touchMove.id === NONE && Math.hypot(e.clientX - onButton.x, e.clientY - onButton.y) > SLIDE) {
        Object.assign(this.touchMove, { id: onButton.id, x0: onButton.x, y0: onButton.y });
        onButton.id = NONE;
        this.slid = true;
      }
      if (e.pointerId === this.touchMove.id) {
        this.touchMove.x = e.clientX;
        this.touchMove.y = e.clientY;
      } else if (e.pointerId === this.touchLook.id) {
        this.turn(e.clientX - this.touchLook.x, e.clientY - this.touchLook.y, 0.0052);
        this.touchLook.x = e.clientX;
        this.touchLook.y = e.clientY;
      }
      return;
    }
    if (this.mouseLocked || this.dragging) this.turn(e.movementX, e.movementY, this.mouseLocked ? 0.0023 : 0.004);
  }

  private turn(dx: number, dy: number, scale: number): void {
    // Some browsers report one huge jump as the mouse is captured.
    if (Math.abs(dx) > 260 || Math.abs(dy) > 260) return;
    this.lookX -= dx * scale * this.sensitivity;
    this.lookY -= dy * scale * this.sensitivity * (this.invertY ? -1 : 1);
  }

  private up(e: PointerEvent): void {
    if (e.pointerId === this.touchMove.id) this.touchMove.id = NONE;
    if (e.pointerId === this.onButton.id) this.onButton.id = NONE;
    if (e.pointerId === this.touchLook.id) this.touchLook.id = NONE;
    if (e.pointerType !== 'touch') {
      if (e.button === 2) this.mouseShield = false;
      if (e.button === 0) this.mouseUse = false;
      this.dragging = false;
    }
  }

  private releaseAll(): void {
    this.keys.clear();
    this.mouseShield = this.touchShield = this.touchJump = this.mouseUse = this.touchUse = this.dragging = false;
    this.touchMove.id = this.touchLook.id = this.onButton.id = NONE;
  }
}
