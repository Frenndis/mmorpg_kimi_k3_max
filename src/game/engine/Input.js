// Keyboard + mouse input state, WoW-style:
// WASD move, hold right-mouse to steer the character (pointer-locked), hold
// left-mouse to orbit the camera around it, wheel zoom, space jump. Digit keys
// map to the action bar via callback.

// Pixels of drag before a press counts as a camera move instead of a click.
// Both buttons drive the camera now (RMB steers the character, LMB orbits), so
// both discriminate the same way: the click fires on mouseup, or not at all.
const CLICK_SLOP = 5;

export class Input {
  constructor(domElement) {
    this.dom = domElement;
    this.keys = new Set();
    // Last known client-space cursor position (page px), tracked independent
    // of camera/click logic. Used by the loot window to open under the
    // cursor, WoW-style — including when loot is triggered via keyboard,
    // where it's just "last known position".
    this.mouseX = typeof window !== 'undefined' ? window.innerWidth / 2 : 0;
    this.mouseY = typeof window !== 'undefined' ? window.innerHeight / 2 : 0;
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    this.rmb = false;
    this.lmb = false;
    this.rmbNdc = { x: 0, y: 0 }; // cursor at right-press, captured before pointer lock
    this.rmbDrag = 0;
    this.lmbNdc = { x: 0, y: 0 };
    this.lmbDrag = 0;
    this.manualDrag = false;
    this.pointerLocked = false;
    this.onAction = null;   // (slotIndex) => {}
    this.onTab = null;      // () => {}
    this.onClick = null;    // (ndcX, ndcY, button) => {}
    this.onRightClick = null; // (ndcX, ndcY) => {} — WoW smart action: attack/interact/loot
    this.onKey = null;      // (code) => {} for UI toggles

    window.addEventListener('keydown', (e) => {
      // Auto-repeat only ever re-adds to `keys` (a no-op on an already-held
      // key — movement reads the Set, not repeat events) and would otherwise
      // spam onTab/onAction/onKey (rapid target-cycling, window toggling)
      // while a key is held. Safe to ignore for the whole handler.
      if (e.repeat) return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      this.keys.add(e.code);
      if (e.code === 'Tab') { e.preventDefault(); this.onTab?.(); }
      // Cmd/Ctrl/Alt+digit are OS/browser shortcuts (e.g. Cmd+1 switches tabs)
      // — don't hijack them into casting.
      if (/^Digit[0-9]$/.test(e.code) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const d = parseInt(e.code.slice(5), 10);
        this.onAction?.(d === 0 ? 9 : d - 1); // keys 1-9,0 → slots 0-9
      }
      this.onKey?.(e.code, e);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.rmb = false; this.lmb = false; });

    this.dom.addEventListener('mousedown', (e) => {
      this.mouseX = e.clientX; this.mouseY = e.clientY;
      const r = this.dom.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * 2 - 1;
      const y = -(((e.clientY - r.top) / r.height) * 2 - 1);
      if (e.button === 2) {
        // The smart action fires on mouseup, and only if the press didn't turn
        // the camera. NDC must be captured here: pointer lock freezes clientX/Y.
        this.rmb = true;
        this.rmbNdc.x = x; this.rmbNdc.y = y;
        this.rmbDrag = 0;
        this.manualDrag = false;
        try {
          const p = this.dom.requestPointerLock?.();
          if (p?.catch) p.catch(() => {});
        } catch { /* headless/unsupported */ }
      }
      if (e.button === 0) {
        // Same deal on the left: a press that ends up orbiting the camera must
        // not also pick a target, so targeting waits for mouseup.
        this.lmb = true;
        this.lmbNdc.x = x; this.lmbNdc.y = y;
        this.lmbDrag = 0;
        this.manualDrag = false;
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) {
        const wasDown = this.rmb;
        this.rmb = false;
        document.exitPointerLock?.();
        if (wasDown && this.rmbDrag < CLICK_SLOP) this.onRightClick?.(this.rmbNdc.x, this.rmbNdc.y);
      }
      if (e.button === 0) {
        const wasDown = this.lmb;
        this.lmb = false;
        if (wasDown && this.lmbDrag < CLICK_SLOP) this.onClick?.(this.lmbNdc.x, this.lmbNdc.y, 0);
      }
    });
    window.addEventListener('mousemove', (e) => {
      this.mouseX = e.clientX; this.mouseY = e.clientY;
      if (this.rmb) this.rmbDrag += Math.abs(e.movementX) + Math.abs(e.movementY);
      if (this.lmb) this.lmbDrag += Math.abs(e.movementX) + Math.abs(e.movementY);
      if (this.rmbDrag >= CLICK_SLOP || this.lmbDrag >= CLICK_SLOP) this.manualDrag = true;
      // Either button feeds the same delta; Game routes it (LMB orbits the
      // camera, RMB turns the character).
      if (this.rmb || this.lmb || document.pointerLockElement === this.dom) {
        this.mouseDX += e.movementX;
        this.mouseDY += e.movementY;
      }
    });
    // Wheel deltas are unitless garbage across devices: normalize to notches
    // (deltaMode 0 = pixels, 1 = lines, 2 = pages) and cap what one event can
    // contribute, so a trackpad flick can't hurl the camera to max zoom.
    this.dom.addEventListener('wheel', (e) => {
      const notch = e.deltaMode === 1 ? e.deltaY / 3 : e.deltaMode === 2 ? e.deltaY : e.deltaY / 100;
      this.wheel += Math.max(-3, Math.min(3, notch));
      e.preventDefault();
    }, { passive: false });
    this.dom.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.dom;
    });
  }

  down(code) { return this.keys.has(code); }

  // A click may move by a pixel or two without meaning to orbit/steer. Only
  // the same threshold that suppresses click actions counts as a real manual
  // camera drag, which is what breaks explicit lock-on.
  isManualDrag() { return this.manualDrag; }

  // Consume accumulated deltas once per frame.
  consumeLook() {
    const d = { dx: this.mouseDX, dy: this.mouseDY, wheel: this.wheel };
    this.mouseDX = 0; this.mouseDY = 0; this.wheel = 0;
    return d;
  }
}
