export type FixtureName =
  | 'four-colors'
  | 'muybridge-race-horse'
  | 'transparent';

export type FixtureManifest = {
  file: string;
  byteSize: number;
  width: number;
  height: number;
  frameCount: number;
  delaysMs: number[];
  sampleTimes: number[];
};

export const FIXTURES: Record<FixtureName, FixtureManifest> = {
  'four-colors': {
    file: 'four-colors.gif',
    byteSize: 489,
    width: 64,
    height: 48,
    frameCount: 4,
    delaysMs: [100, 100, 200, 100],
    sampleTimes: [0.05, 0.15, 0.25, 0.45],
  },
  'muybridge-race-horse': {
    file: 'muybridge-race-horse.gif',
    byteSize: 568_203,
    width: 300,
    height: 200,
    frameCount: 15,
    delaysMs: Array.from({ length: 15 }, () => 100),
    sampleTimes: [0.05, 0.75],
  },
  transparent: {
    file: 'transparent.gif',
    byteSize: 265,
    width: 64,
    height: 48,
    frameCount: 2,
    delaysMs: [150, 150],
    sampleTimes: [0.05, 0.2],
  },
};
