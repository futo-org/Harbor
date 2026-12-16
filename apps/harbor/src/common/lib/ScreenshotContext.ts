import { createContext } from 'react';

export const ScreenshotContext = createContext<Set<string> | null>(null);
