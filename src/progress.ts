import pc from "picocolors";
import type { ProgressFn } from "./collect.js";

/**
 * Reassuring, slightly playful narration shown beside the loading bar so the
 * wait feels like something is happening *for* you. Every line frames this as
 * *counting* — tokens, cache, cost — and is deliberately kept clear of any
 * "snooping" language: we never claim to read your conversations, and one line
 * states the privacy promise plainly (tokens & totals only, never prompts or
 * code). The bar cycles through these; the last one lands as we wrap up.
 */
const LOADING_VIBES = [
  "counting up your token usage, right here on your machine…",
  "tallying tokens across every coding agent you use…",
  "adding up cache reads, writes & all the burn…",
  "tokens & totals only — never your prompts or code…",
  "summing up your usage, model by model…",
  "working out what all that burn cost you 🔥",
  "crunching your daily token totals…",
  "almost there — adding it all up…",
];

/**
 * A determinate loading bar shown while we read local usage. It paints instantly
 * at 0% and eases smoothly toward each stage's target as `onProgress` fires, so
 * it never looks frozen. Alongside it we narrate what's happening (see
 * LOADING_VIBES), rotating the line every ~1.1s to keep the wait lively. On a
 * non-TTY it logs one quiet loading message instead. Never prompts.
 */
export function startProgress(): { onProgress: ProgressFn; stop: () => void } {
  if (!process.stdout.isTTY) {
    // No cursor control off a TTY (piped, CI, some npx wrappers), so an animated
    // bar would smear into many lines. Print exactly ONE quiet line the first
    // time progress ticks and nothing more — a single loading indicator, no
    // percentage spam cluttering the terminal.
    let announced = false;
    return {
      onProgress: () => {
        if (announced) return;
        announced = true;
        console.log(pc.dim("  Counting your token usage…"));
      },
      stop: () => {},
    };
  }
  const width = 24;
  let target = 0; // 0..1 fraction we're easing toward
  let shown = 0; // 0..1 currently rendered fraction
  let ticks = 0; // render ticks, for rotating the narration line
  process.stdout.write("\x1b[?25l"); // hide cursor
  const vibe = () => {
    // Rotate every ~1.1s (≈18 ticks @ 60ms); pin to the final "almost there"
    // line once the bar is nearly full so the close-out reads naturally.
    if (shown >= 0.9) return LOADING_VIBES[LOADING_VIBES.length - 1];
    const i = Math.floor(ticks / 18) % (LOADING_VIBES.length - 1);
    return LOADING_VIBES[i];
  };
  const render = () => {
    ticks++;
    shown += (target - shown) * 0.3;
    if (target - shown < 0.004) shown = target;
    const filled = Math.min(width, Math.max(0, Math.round(shown * width)));
    const bar = pc.yellow("█".repeat(filled)) + pc.dim("░".repeat(width - filled));
    const pct = String(Math.round(shown * 100)).padStart(3);
    process.stdout.write(`\r  ${bar} ${pct}%  ${pc.dim(vibe())}\x1b[K`);
  };
  render();
  const timer = setInterval(render, 60);
  return {
    // Stage labels are no longer surfaced (the narration is friendlier); we only
    // consume the done/total fraction to drive the bar.
    onProgress: (done, total) => {
      // A reader can overrun the advertised stage count; keep rendering bounded.
      target = Number.isFinite(done) && Number.isFinite(total) && total > 0
        ? Math.min(1, Math.max(0, done / total))
        : 0;
    },
    stop: () => {
      clearInterval(timer);
      process.stdout.write("\r\x1b[2K\x1b[?25h"); // clear the line + restore cursor
    },
  };
}

