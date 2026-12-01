import type { ScheduledFrame, SourceFrameInfo } from './types';

/** GIF's convention for a missing or invalid delay. */
const DEFAULT_DELAY_MS = 100;

/**
 * Computes the desired output video frame schedule by reading input file headers, before encoding
 * runs.
 *
 * GIF delays are cumulative and may be shorter than the output's frame interval. Consecutive short
 * frames are merged into one output frame, using the last source frame in the group so the output
 * samples the most recent visual state. Leading short frames merge into the first emitted frame;
 * trailing short frames extend the last emitted frame. The total duration is preserved. Invalid
 * delays use the GIF convention of 100 ms.
 */
export function buildFrameSchedule(
  frames: SourceFrameInfo[],
  maxFps: number,
): ScheduledFrame[] {
  if (frames.length === 0) {
    return [];
  }

  const safeMaxFps = Number.isFinite(maxFps) && maxFps > 0 ? maxFps : 30;
  const minFrameDurationUs = 1_000_000 / safeMaxFps;
  const schedule: ScheduledFrame[] = [];
  let timestampUs = 0;
  let pendingDurationUs = 0;
  let pendingSourceIndex = 0;

  for (let i = 0; i < frames.length; i++) {
    const delayMs = frames[i]?.delayMs;
    const durationMs =
      typeof delayMs === 'number' && Number.isFinite(delayMs) && delayMs > 0
        ? delayMs
        : DEFAULT_DELAY_MS;
    pendingDurationUs += durationMs * 1000;
    pendingSourceIndex = i;
    if (pendingDurationUs >= minFrameDurationUs) {
      schedule.push({
        sourceFrameIndex: pendingSourceIndex,
        timestampUs,
        durationUs: pendingDurationUs,
      });
      timestampUs += pendingDurationUs;
      pendingDurationUs = 0;
    }
  }

  if (pendingDurationUs > 0) {
    const last = schedule[schedule.length - 1];
    if (last) {
      last.durationUs += pendingDurationUs;
    } else {
      schedule.push({
        sourceFrameIndex: pendingSourceIndex,
        timestampUs: 0,
        durationUs: pendingDurationUs,
      });
    }
  }

  return schedule;
}
