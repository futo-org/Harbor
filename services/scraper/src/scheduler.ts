import {
  PromisePoolExecutor,
  type PromisePoolGroup,
} from 'promise-pool-executor';

const MAX_HTTP_FETCHES = 4;
const MAX_CHROMIUM_RENDERS = 1;
const MAX_IMAGE_DOWNLOADS = 4;

const scheduler = new PromisePoolExecutor();

export const httpFetchGroup = scheduler.addGroup({
  concurrencyLimit: MAX_HTTP_FETCHES,
});
export const chromiumRenderGroup = scheduler.addGroup({
  concurrencyLimit: MAX_CHROMIUM_RENDERS,
});
export const imageDownloadGroup = scheduler.addGroup({
  concurrencyLimit: MAX_IMAGE_DOWNLOADS,
});

export const runScheduledTask = async <T>(
  group: PromisePoolGroup,
  signal: AbortSignal,
  generator: () => Promise<T>,
): Promise<T> => {
  signal.throwIfAborted();

  const task = scheduler.addSingleTask({ groups: [group], generator });
  const cancel = () => task.end();

  signal.addEventListener('abort', cancel);

  try {
    const result = await task.promise();

    // Ending a queued task resolves its promise with undefined.
    signal.throwIfAborted();

    return result;
  } finally {
    signal.removeEventListener('abort', cancel);
  }
};
