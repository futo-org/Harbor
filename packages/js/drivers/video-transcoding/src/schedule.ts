import type { ScheduledFrame, SourceFrameInfo } from './types';
import { isPositiveReal } from './utils';

/** GIF's convention for a missing or invalid delay. */
const DEFAULT_DELAY_MS = 100;

/**
 * Computes the desired output video frame schedule by reading input file headers, before encoding
 * runs.
 */
export function buildFrameSchedule(
  frames: SourceFrameInfo[],
  maxFps: number,
): ScheduledFrame[] {
  if (frames.length === 0) {
    return [];
  }

  const safeMaxFps = isPositiveReal(maxFps) ? maxFps : 30;
  const minFrameDurationMicroseconds = 1_000_000 / safeMaxFps;
  const schedule: ScheduledFrame[] = [];
  let timestampMicroseconds = 0;
  let pendingDurationMicroseconds = 0;
  let pendingSourceIndex = 0;

  for (let i = 0; i < frames.length; i++) {
    const delayMs = frames[i]?.delayMs;
    const durationMs = isPositiveReal(delayMs) ? delayMs : DEFAULT_DELAY_MS;
    pendingDurationMicroseconds += durationMs * 1000;
    pendingSourceIndex = i;
    // We skip GIF frames until we have acculumated enough duration that we satisfy `maxFps`.
    if (pendingDurationMicroseconds >= minFrameDurationMicroseconds) {
      schedule.push({
        sourceFrameIndex: pendingSourceIndex,
        timestampMicroseconds,
        durationMicroseconds: pendingDurationMicroseconds,
      });
      timestampMicroseconds += pendingDurationMicroseconds;
      pendingDurationMicroseconds = 0;
    }
  }

  if (pendingDurationMicroseconds > 0) {
    const last = schedule[schedule.length - 1];
    // If there's some remaining time in the GIF, nudge the last frame back so that the total
    // duration of the video is the same as the GIF
    if (last) {
      last.durationMicroseconds += pendingDurationMicroseconds;

      // If the GIF was so short that the `for` loop above never created a frame, we should at least
      // add one frame.
    } else {
      schedule.push({
        sourceFrameIndex: pendingSourceIndex,
        timestampMicroseconds: 0,
        durationMicroseconds: pendingDurationMicroseconds,
      });
    }
  }

  return schedule;
}
