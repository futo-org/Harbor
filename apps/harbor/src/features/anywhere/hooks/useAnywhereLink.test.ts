import { renderHook, waitFor } from '@testing-library/react-native';
import { useAnywhereLink } from './useAnywhereLink';

const mockClient = {
  urlInfo: jest.fn(async () => undefined),
  resolveServersFor: () => [],
};

jest.mock('@polycentric/react-native-sdk', () => ({
  v2: { Link: { create: (link: unknown) => link } },
}));
jest.mock('@/src/common/lib/polycentric-hooks/context', () => ({
  usePolycentric: () => ({ client: mockClient, actor: null }),
}));
jest.mock('@/src/common/link-previews/provider', () => ({
  useLinkPreviews: () => ({ enabled: true }),
}));

async function previewImage(url: string): Promise<string | undefined> {
  const { result, unmount } = await renderHook(() => useAnywhereLink(url));
  await waitFor(() => expect(result.current.loading).toBe(false));
  const image = result.current.link?.image;
  await unmount();
  return image;
}

// Use distinct page URLs for each scenario because the hook caches settled links.
describe('useAnywhereLink fallback images', () => {
  const fetchMock = jest.fn();
  const realFetch = global.fetch;

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });

  afterAll(() => {
    global.fetch = realFetch;
  });

  it('finds the video in each kind of YouTube address', async () => {
    for (const url of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10',
      'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtu.be/dQw4w9WgXcQ?si=abc',
      'https://youtube.com/shorts/dQw4w9WgXcQ',
    ]) {
      expect(await previewImage(url)).toBe(
        'https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg',
      );
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('asks Rumble for the thumbnail of its videos', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ thumbnail_url: 'https://cdn.example/thumb.jpg' }),
    });
    expect(await previewImage('https://rumble.com/v1abcd-a-video.html')).toBe(
      'https://cdn.example/thumb.jpg',
    );
    expect(fetchMock).toHaveBeenCalledWith(
      'https://rumble.com/api/Media/oembed.json?url=https%3A%2F%2Frumble.com%2Fv1abcd-a-video.html',
    );
  });

  it('is nothing when Rumble does not answer', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    expect(
      await previewImage('https://rumble.com/v2abcd-a-video.html'),
    ).toBeUndefined();
  });

  it('is nothing for other addresses', async () => {
    expect(
      await previewImage('https://example.com/watch?v=abc'),
    ).toBeUndefined();
    expect(
      await previewImage('https://www.youtube.com/@channel'),
    ).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
