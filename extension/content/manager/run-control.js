import { sleep } from "../core/runtime.js";

/** Stop flag shared by the long-running loop and its interruptible waits. */
export class RunControl {
  #stopped = false;

  get stopped() {
    return this.#stopped;
  }

  reset() {
    this.#stopped = false;
  }

  stop() {
    this.#stopped = true;
  }

  /**
   * Waits `ms`, one second at a time, so Pause and Cancel act right away.
   * @param {(secondsLeft: number) => void} [onTick]
   */
  async countdown(ms, onTick) {
    const end = Date.now() + ms;
    while (!this.#stopped) {
      const left = end - Date.now();
      if (left <= 0) return;
      onTick?.(Math.ceil(left / 1000));
      await sleep(Math.min(1000, left));
    }
  }
}
