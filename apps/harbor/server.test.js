jest.mock('node:http', () => ({
  createServer: jest.fn(() => ({ listen: jest.fn() })),
}));
jest.mock('expo-server/adapter/http', () => ({
  createRequestHandler: () => mockExpoHandler,
}));

const fs = require('node:fs');
const { createServer } = require('node:http');
const mockExpoHandler = jest.fn();

delete process.env.HARBOR_STATIC_ASSETS_URL;
require('./server');

const [[handleRequest]] = createServer.mock.calls;

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

test.each(['/%', '/%00'])('returns 400 for GET %s', async (url) => {
  const res = await getResponse(url);

  expect(res.statusCode).toBe(400);
  expect(res.end).toHaveBeenCalled();
});

test('returns 500 for an unexpected synchronous request error', async () => {
  const res = {
    setHeader() {
      throw new Error('Header failed');
    },
    end: jest.fn(),
  };

  await handleRequest({ method: 'GET', url: '/', headers: {} }, res);

  expect(res.statusCode).toBe(500);
  expect(res.end).toHaveBeenCalledWith('Internal Server Error');
});

test('returns 500 for an unexpected file lookup error', async () => {
  jest.spyOn(fs.promises, 'stat').mockRejectedValue({ code: 'EIO' });

  const res = await getResponse('/favicon.ico');

  expect(res.statusCode).toBe(500);
  expect(res.end).toHaveBeenCalledWith('Internal Server Error');
});

test.each(['ENOENT', 'ENOTDIR', 'ENAMETOOLONG'])(
  'falls back to Expo when the static lookup fails with %s',
  async (code) => {
    jest.spyOn(fs.promises, 'stat').mockRejectedValue({ code });
    mockExpoHandler.mockImplementationOnce((_req, res) => res.end('Page'));

    const res = await getResponse('/feed');

    expect(res.end).toHaveBeenCalledWith('Page');
  },
);

test('closes a partial response if Expo fails after sending headers', async () => {
  jest.spyOn(fs.promises, 'stat').mockRejectedValue({ code: 'ENOENT' });
  mockExpoHandler.mockImplementationOnce(async (_req, response, next) => {
    response.headersSent = true;
    next(new Error('Render failed'));
  });

  const res = await getResponse('/feed');

  expect(res.destroy).toHaveBeenCalled();
  expect(res.end).not.toHaveBeenCalled();
});

async function getResponse(url) {
  const res = { setHeader: jest.fn(), end: jest.fn(), destroy: jest.fn() };

  await handleRequest(
    { method: 'GET', url, headers: { host: 'localhost' } },
    res,
  );
  return res;
}
