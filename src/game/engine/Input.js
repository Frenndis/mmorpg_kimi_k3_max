// Keyboard + mouse input state, WoW-style:
// WASD move, hold right-mouse (or left on empty space) to steer camera,
// wheel zoom, space jump. Digit keys map to action bar via callback.

// Pixels of right-drag before the press counts as a camera turn instead of a click.
const RMB_CLICK_SLOP = 5;

export class Input {
  constructor(domElement) {
    this.dom = domElement;
    this.keys = new Set();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    this.rmb = false;
    this.lmb = false;
    this.rmbNdc = { x: 0, y: 0 }; // cursor at right-press, captured before pointer lock
    this.rmbDrag = 0;
    this.pointerLocked = false;
    this.onAction = null;   // (slotIndex) => {}
    this.onTab = null;      // () => {}
    this.onClick = null;    // (ndcX, ndcY, button) => {}
    this.onRightClick = null; // (ndcX, ndcY) => {} — WoW smart action: attack/interact/loot
    this.onKey = null;      // (code) => {} for UI toggles

    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      this.keys.add(e.code);
      if (e.code === 'Tab') { e.preventDefault(); this.onTab?.(); }
      if (/^Digit[0-9]$/.test(e.code)) {
        const d = parseInt(e.code.slice(5), 10);
        this.onAction?.(d === 0 ? 9 : d - 1); // keys 1-9,0 → slots 0-9
      }
      this.onKey?.(e.code, e);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.rmb = false; this.lmb = false; });

    this.dom.addEventListener('mousedown', (e) => {
      const r = this.dom.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * 2 - 1;
      const y = -(((e.clientY - r.top) / r.height) * 2 - 1);
      if (e.button === 2) {
        // The smart action fires on mouseup, and only if the press didn't turn
        // the camera. NDC must be captured here: pointer lock freezes clientX/Y.
        this.rmb = true;
        this.rmbNdc.x = x; this.rmbNdc.y = y;
        this.rmbDrag = 0;
        try {
          const p = this.dom.requestPointerLock?.();
          if (p?.catch) p.catch(() => {});
        } catch { /* headless/unsupported */ }
      }
      if (e.button === 0) {
        this.lmb = true;
        this.onClick?.(x, y, e.button);
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) {
        const wasDown = this.rmb;
        this.rmb = false;
        document.exitPointerLock?.();
        if (wasDown && this.rmbDrag < RMB_CLICK_SLOP) this.onRightClick?.(this.rmbNdc.x, this.rmbNdc.y);
      }
      if (e.button === 0) this.lmb = false;
    });
    window.addEventListener('mousemove', (e) => {
      if (this.rmb) this.rmbDrag += Math.abs(e.movementX) + Math.abs(e.movementY);
      if (this.rmb || document.pointerLockElement === this.dom) {
        this.mouseDX += e.movementX;
        this.mouseDY += e.movementY;
      }
    });
    this.dom.addEventListener('wheel', (e) => { this.wheel += e.deltaY; e.preventDefault(); }, { passive: false });
    this.dom.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.dom;
    });
  }

  down(code) { return this.keys.has(code); }

  // Consume accumulated deltas once per frame.
  consumeLook() {
    const d = { dx: this.mouseDX, dy: this.mouseDY, wheel: this.wheel };
    this.mouseDX = 0; this.mouseDY = 0; this.wheel = 0;
    return d;
  }
}
