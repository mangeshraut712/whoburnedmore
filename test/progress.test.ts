import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startProgress } from "../src/progress.js";

const ttyDescriptor = Object.getOwnPropertyDescriptor(process.stdout, "isTTY");
let writes: string[];

beforeEach(() => {
  writes = [];
  vi.useFakeTimers();
  Object.defineProperty(process.stdout, "isTTY", { configurable: true, value: true });
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    writes.push(String(chunk));
    return true;
  });
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  if (ttyDescriptor) Object.defineProperty(process.stdout, "isTTY", ttyDescriptor);
  else Reflect.deleteProperty(process.stdout, "isTTY");
});

function lastFrame(): string {
  // Remove color/cursor escapes; keep the actual rendered bar and percentage.
  return writes.filter((chunk) => chunk.startsWith("\r")).at(-1)!
    .replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");
}

describe("terminal collection progress", () => {
  it.each([
    [36, 35, 100],
    [200, 100, 100],
    [-1, 10, 0],
    [1, 0, 0],
    [1, -1, 0],
    [NaN, 10, 0],
    [Infinity, 10, 0],
    [-Infinity, 10, 0],
    [1, NaN, 0],
    [1, Infinity, 0],
    [Number.MAX_VALUE, Number.MIN_VALUE, 100],
    [5, 10, 50],
  ])("renders done=%s, total=%s safely at %s%%", (done, total, expected) => {
    const progress = startProgress();
    try {
      progress.onProgress(done, total, "");
      expect(() => vi.advanceTimersByTime(3_000)).not.toThrow();
      expect(lastFrame()).toMatch(new RegExp(`^\\r  [█░]{24} +${expected}%`));
    } finally {
      progress.stop();
    }
  });

  it("stops repainting and restores the cursor after an overflowing update", () => {
    const progress = startProgress();
    progress.onProgress(36, 35, "");
    vi.advanceTimersByTime(1_000);
    progress.stop();
    const count = writes.length;
    expect(writes.at(-1)).toContain("\x1b[?25h");
    vi.advanceTimersByTime(1_000);
    expect(writes).toHaveLength(count);
  });

  it("announces only once off a TTY, without starting an animation", () => {
    Object.defineProperty(process.stdout, "isTTY", { configurable: true, value: false });
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const progress = startProgress();
    progress.onProgress(1, 10, "");
    progress.onProgress(36, 35, "");
    progress.stop();
    expect(log).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(writes).toHaveLength(0);
  });
});
