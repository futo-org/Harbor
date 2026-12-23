import { PromisePoolExecutor } from 'promise-pool-executor';

const MAX_HTTP_FETCHES = 4;
const MAX_CHROMIUM_RENDERS = 1;
const MAX_IMAGE_DOWNLOADS = 4;

export const scheduler = new PromisePoolExecutor();

export const httpFetchGroup = scheduler.addGroup({
  concurrencyLimit: MAX_HTTP_FETCHES,
});
export const chromiumRenderGroup = scheduler.addGroup({
  concurrencyLimit: MAX_CHROMIUM_RENDERS,
});
export const imageDownloadGroup = scheduler.addGroup({
  concurrencyLimit: MAX_IMAGE_DOWNLOADS,
});
