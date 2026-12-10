/** Game actions, from the keyboard or the on-screen buttons. */
export type Action =
  | "throttleUp"
  | "throttleDown"
  | "rotateLeft"
  | "rotateRight"
  | "fullThrottle"
  | "cutEngine"
  | "warpUp"
  | "warpDown"
  | "pause"
  | "restart";

/** Keys for each action. */
export const KEYMAP: Record<string, Action> = {
  ArrowUp: "throttleUp",
  KeyW: "throttleUp",
  ArrowDown: "throttleDown",
  KeyS: "throttleDown",
  ArrowLeft: "rotateLeft",
  KeyA: "rotateLeft",
  ArrowRight: "rotateRight",
  KeyD: "rotateRight",
  ShiftLeft: "fullThrottle",
  ShiftRight: "fullThrottle",
  KeyZ: "fullThrottle",
  KeyX: "cutEngine",
  Period: "warpUp",
  Equal: "warpUp",
  NumpadAdd: "warpUp",
  Comma: "warpDown",
  Minus: "warpDown",
  NumpadSubtract: "warpDown",
  KeyP: "pause",
  Escape: "pause",
  KeyR: "restart",
};

/** Actions that repeat while held; the others fire once per press. */
const HELD: ReadonlySet<Action> = new Set(["throttleUp", "throttleDown", "rotateLeft", "rotateRight"]);

/**
 * Tracks which actions are held and which were pressed since the last
 * frame. Sources (keyboard, touch buttons) call press/release.
 */
export class Input {
  private held = new Set<Action>();
  private pressed: Action[] = [];
  /** Called on any press (to unlock audio and to take over from the demo). */
  onPress: ((action: Action) => void) | null = null;

  press(action: Action): void {
    if (!this.held.has(action) || !HELD.has(action)) this.pressed.push(action);
    this.held.add(action);
    this.onPress?.(action);
  }

  release(action: Action): void {
    this.held.delete(action);
  }

  isHeld(action: Action): boolean {
    return this.held.has(action);
  }

  /** Presses since the last call (one-shot actions). */
  takePressed(): Action[] {
    const out = this.pressed;
    this.pressed = [];
    return out;
  }

  releaseAll(): void {
    this.held.clear();
  }

  /** Listen to the keyboard. Returns a function that stops listening. */
  attachKeyboard(target: Window): () => void {
    const down = (e: KeyboardEvent) => {
      const action = KEYMAP[e.code];
      if (!action || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as { tagName?: string } | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      e.preventDefault();
      if (e.repeat && !HELD.has(action)) return;
      this.press(action);
    };
    const up = (e: KeyboardEvent) => {
      const action = KEYMAP[e.code];
      if (action) this.release(action);
    };
    const blur = () => this.releaseAll();
    target.addEventListener("keydown", down);
    target.addEventListener("keyup", up);
    target.addEventListener("blur", blur);
    return () => {
      target.removeEventListener("keydown", down);
      target.removeEventListener("keyup", up);
      target.removeEventListener("blur", blur);
    };
  }
}
