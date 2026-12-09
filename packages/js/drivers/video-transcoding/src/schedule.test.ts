import { describe, expect, it } from 'vitest';

import { buildFrameSchedule } from './schedule';
import type { SourceFrameInfo } from './types';

function frame(delayMs: number): SourceFrameInfo {
  return { left: 0, top: 0, width: 64, height: 48, delayMs };
}

describe('buildFrameSchedule', () => {
  it('keeps one output frame per GIF frame when delays fit the frame rate', () => {
    const schedule = buildFrameSchedule(
      [frame(100), frame(100), frame(200), frame(100)],
      30,
    );
    expect(schedule).toEqual([
      {
        sourceFrameIndex: 0,
        timestampMicroseconds: 0,
        durationMicroseconds: 100_000,
      },
      {
        sourceFrameIndex: 1,
        timestampMicroseconds: 100_000,
        durationMicroseconds: 100_000,
      },
      {
        sourceFrameIndex: 2,
        timestampMicroseconds: 200_000,
        durationMicroseconds: 200_000,
      },
      {
        sourceFrameIndex: 3,
        timestampMicroseconds: 400_000,
        durationMicroseconds: 100_000,
      },
    ]);
  });

  it('merges short frames into the next output frame', () => {
    const schedule = buildFrameSchedule(
      [frame(100), frame(100), frame(200), frame(100)],
      5,
    );
    expect(schedule).toEqual([
      {
        sourceFrameIndex: 1,
        timestampMicroseconds: 0,
        durationMicroseconds: 200_000,
      },
      {
        sourceFrameIndex: 2,
        timestampMicroseconds: 200_000,
        durationMicroseconds: 300_000,
      },
    ]);
  });

  it('extends the last output frame with trailing short frames', () => {
    const schedule = buildFrameSchedule([frame(100), frame(10)], 30);
    expect(schedule).toEqual([
      {
        sourceFrameIndex: 0,
        timestampMicroseconds: 0,
        durationMicroseconds: 110_000,
      },
    ]);
  });

  it('emits a lone short frame when there is nothing to merge with', () => {
    const schedule = buildFrameSchedule([frame(10)], 30);
    expect(schedule).toEqual([
      {
        sourceFrameIndex: 0,
        timestampMicroseconds: 0,
        durationMicroseconds: 10_000,
      },
    ]);
  });

  it('treats invalid delays as the GIF default of 100 ms', () => {
    const schedule = buildFrameSchedule(
      [frame(0), frame(-10), frame(Number.NaN), frame(100)],
      30,
    );
    expect(schedule.map((entry) => entry.durationMicroseconds)).toEqual([
      100_000, 100_000, 100_000, 100_000,
    ]);
  });

  it('returns an empty schedule for no frames', () => {
    expect(buildFrameSchedule([], 30)).toEqual([]);
  });

  it('falls back to 30 fps for invalid frame rates', () => {
    expect(buildFrameSchedule([frame(100), frame(100)], 0)).toHaveLength(2);
    expect(
      buildFrameSchedule([frame(100), frame(100)], Number.NaN),
    ).toHaveLength(2);
  });
});
