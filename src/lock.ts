import { mkdirSync, rmdirSync, statSync } from "node:fs";

const STALE_MS = 10_000;

/**
 * Run `fn` while holding a lock directory, so the server and the command line never write the same file
 * at once. A lock left behind by a crash is taken over after ten seconds.
 */
export function withLock<T>(path: string, fn: () => T): T {
  const deadline = Date.now() + STALE_MS * 2;
  for (;;) {
    try {
      mkdirSync(path);
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      try {
        if (Date.now() - statSync(path).mtimeMs > STALE_MS) rmdirSync(path);
      } catch {
        /* another process released it first */
      }
      if (Date.now() > deadline) throw new Error(`could not lock ${path}`, { cause: e });
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
    }
  }
  try {
    return fn();
  } finally {
    rmdirSync(path);
  }
}
