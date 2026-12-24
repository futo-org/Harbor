import { downloadImageToCache } from './downloadImageToCache';

const mockExistingFileNames = new Set<string>();
const mockDownloadFileAsync = jest.fn();
const mockMove = jest.fn();
jest.mock('expo-file-system', () => {
  class MockFile {
    static downloadFileAsync = (...args: unknown[]) =>
      mockDownloadFileAsync(...args);
    name: string;
    constructor(_directory: string, fileName: string) {
      this.name = fileName;
    }
    get exists() {
      return mockExistingFileNames.has(this.name);
    }
    move(destination: MockFile) {
      return mockMove(this.name, destination.name);
    }
  }

  return { File: MockFile, Paths: { cache: 'file:///cache' } };
});

const source = (digest: string, mimeType = 'image/jpeg') => ({
  uris: [
    `https://a.example/blob/${digest}`,
    `https://b.example/blob/${digest}`,
  ],
  mimeType,
});

beforeEach(() => {
  mockExistingFileNames.clear();
  mockDownloadFileAsync.mockReset().mockResolvedValue(undefined);
  mockMove.mockReset().mockResolvedValue(undefined);
});

describe('downloadImageToCache', () => {
  it('downloads to a partial file, then moves it into place', async () => {
    const file = await downloadImageToCache(source('digest'));

    expect(file.name).toBe('digest.jpg');
    expect(mockDownloadFileAsync).toHaveBeenCalledWith(
      'https://a.example/blob/digest',
      expect.objectContaining({ name: 'digest.jpg.part' }),
      { idempotent: true },
    );
    expect(mockMove).toHaveBeenCalledWith('digest.jpg.part', 'digest.jpg');
  });

  it.each([
    ['image/jpeg', 'jpg'],
    ['image/png', 'png'],
    ['image/webp', 'webp'],
    ['image/gif', 'gif'],
  ])('names a %s file with .%s', async (mimeType, extension) => {
    const file = await downloadImageToCache(source('digest', mimeType));

    expect(file.name).toBe(`digest.${extension}`);
  });

  it.each([
    ['an unsupported image type', 'image/svg+xml'],
    ['no image type', undefined],
  ])('rejects %s without downloading', async (_, mimeType) => {
    await expect(
      downloadImageToCache({ ...source('digest'), mimeType }),
    ).rejects.toThrow(`Unsupported image type: ${mimeType}`);
    expect(mockDownloadFileAsync).not.toHaveBeenCalled();
  });

  it('reuses an earlier download of the same image', async () => {
    mockExistingFileNames.add('digest.jpg');

    const file = await downloadImageToCache(source('digest'));

    expect(file.name).toBe('digest.jpg');
    expect(mockDownloadFileAsync).not.toHaveBeenCalled();
  });

  it('falls back to the next server when a download fails', async () => {
    mockDownloadFileAsync.mockRejectedValueOnce(new Error('status 404'));

    await downloadImageToCache(source('digest'));

    expect(mockDownloadFileAsync).toHaveBeenCalledTimes(2);
    expect(mockDownloadFileAsync).toHaveBeenLastCalledWith(
      'https://b.example/blob/digest',
      expect.anything(),
      expect.anything(),
    );
    expect(mockMove).toHaveBeenCalledTimes(1);
  });

  it('rejects with the last error when every server fails', async () => {
    mockDownloadFileAsync
      .mockRejectedValueOnce(new Error('status 404'))
      .mockRejectedValueOnce(new Error('status 503'));

    await expect(downloadImageToCache(source('digest'))).rejects.toThrow(
      'status 503',
    );
    expect(mockMove).not.toHaveBeenCalled();
  });
});
