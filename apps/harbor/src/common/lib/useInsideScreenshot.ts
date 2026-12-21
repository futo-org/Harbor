import { useContext } from 'react';
import { ScreenshotContext } from './ScreenshotContext';

export function useInsideScreenshot() {
  return { insideScreenshot: useContext(ScreenshotContext) !== null };
}
