jest.mock('node:http', () => ({
  createServer: jest.fn(() => ({ listen: jest.fn() })),
}));
jest.mock('expo-server/adapter/http', () => ({
  createRequestHandler: jest.fn(),
}));

const { createServer } = require('node:http');

delete process.env.HARBOR_STATIC_ASSETS_URL;
require('./server');

const [[handleRequest]] = createServer.mock.calls;

test.each(['/%', '/%00'])('returns 400 for GET %s', (url) => {
  const res = { setHeader: jest.fn(), end: jest.fn() };

  handleRequest({ method: 'GET', url, headers: { host: 'localhost' } }, res);

  expect(res.statusCode).toBe(400);
  expect(res.end).toHaveBeenCalled();
});
