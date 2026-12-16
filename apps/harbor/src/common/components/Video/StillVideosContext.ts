import { createContext } from 'react';

// Screenshots can't capture a playing video on every platform (Android
// renders it into a SurfaceView), so they show its still image instead
export const StillVideosContext = createContext(false);
