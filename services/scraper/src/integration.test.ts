import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { createBrowserlessFetcher } from './fetch.js';
import { type PageFetcher, scrape } from './scrape.js';

type ProviderCase = { name: string; url: string; image?: boolean };

const PROVIDERS: ProviderCase[] = [
  {
    name: 'YouTube (watch)',
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    image: true,
  },
  {
    name: 'YouTube (youtu.be)',
    url: 'https://youtu.be/dQw4w9WgXcQ',
    image: true,
  },
  { name: 'X', url: 'https://x.com/jack/status/20' },
  { name: 'Vimeo', url: 'https://vimeo.com/76979871', image: true },
  { name: 'BitChute', url: 'https://www.bitchute.com/channel/bitchute/' },
  { name: 'Twitch', url: 'https://www.twitch.tv/twitch', image: true },
  {
    name: 'Spotify',
    url: 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
    image: true,
  },
  { name: 'Dailymotion', url: 'https://www.dailymotion.com/dailymotion' },
  { name: 'Nebula', url: 'https://nebula.tv' },
  { name: 'Kick', url: 'https://kick.com/xqc' },
  { name: 'Odysee', url: 'https://odysee.com/@Odysee:8' },
  { name: 'PeerTube (FUTO)', url: 'https://peertube.futo.org' },
  { name: 'Generic OG', url: 'https://www.bbc.com/news' },
  // Rumble and SoundCloud block CI at times; uncomment depending on how
  // https://code.futo.org/harbor/harbor/issues/1550 gets solved.
  // { name: 'Rumble', url: 'https://rumble.com/c/Rumble' },
  // {
  //   name: 'SoundCloud',
  //   url: 'https://soundcloud.com/forss/flickermood',
  //   image: true,
  // },
];

// Only test:integration should launch Chromium and contact live sites.
describe('LOCAL: provider unfurl smoke', {
  skip: process.env.SCRAPER_INTEGRATION !== '1',
}, () => {
  let render: PageFetcher;
  let close: () => Promise<void>;

  before(async () => {
    ({ render, close } = await createBrowserlessFetcher());
  });
  after(() => close());

  for (const c of PROVIDERS) {
    test(`LOCAL: unfurls ${c.name}`, async ({ signal }) => {
      const meta = await scrape(c.url, render, signal);

      assert.ok(meta.title, `${c.name}: expected a title (${c.url})`);

      if (c.image) {
        assert.ok(meta.image, `${c.name}: expected an image (${c.url})`);
      }
    });
  }
});
