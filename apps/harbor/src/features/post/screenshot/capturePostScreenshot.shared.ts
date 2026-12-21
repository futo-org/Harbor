import { buildPhysChunk } from './replacePngChunks';

// 2x is typical for Retina-like desktop environments. Another benefit over 3x
// is that viewers such as macOS Preview open 144 DPI (2x) images at 1x
// correctly but ignore other DPIs (216 at 3x opens at full pixel size). It's a
// minor issue, and we can switch to 3x for more sharpness at the cost of
// bigger files.
export const SCREENSHOT_SCALE = 2;
export const PHYS_CHUNK = buildPhysChunk(SCREENSHOT_SCALE);
