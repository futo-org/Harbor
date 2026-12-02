import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

let consent: typeof import('./consent');

beforeEach(async () => {
  fakeBrowser.reset();
  // Session approvals live in the module, for as long as the panel.
  vi.resetModules();
  consent = await import('./consent');
});

describe('isPageApproved', () => {
  it('approves Harbor pages without asking', async () => {
    expect(
      await consent.isPageApproved(new URL(`${__HARBOR_APP_URL__}/feed`)),
    ).toBe(true);
  });

  it('approves nothing else until asked', async () => {
    expect(await consent.isPageApproved(new URL('https://example.com/'))).toBe(
      false,
    );
  });

  it('approves one page, whatever its fragment', async () => {
    await consent.approvePage(
      new URL('https://example.com/a#intro'),
      'page',
      true,
    );

    expect(
      await consent.isPageApproved(new URL('https://example.com/a#end')),
    ).toBe(true);
    expect(await consent.isPageApproved(new URL('https://example.com/b'))).toBe(
      false,
    );
  });

  it('approves a whole site, with or without www', async () => {
    await consent.approvePage(
      new URL('https://www.example.com/a'),
      'site',
      true,
    );

    expect(
      await consent.isPageApproved(new URL('http://example.com/b?c=d')),
    ).toBe(true);
    expect(
      await consent.isPageApproved(new URL('https://news.example.com/')),
    ).toBe(false);
  });

  it('approves every page', async () => {
    await consent.approvePage(
      new URL('https://example.com/a'),
      'everywhere',
      true,
    );

    expect(await consent.isPageApproved(new URL('https://other.org/'))).toBe(
      true,
    );
  });
});

describe('approvePage', () => {
  it('keeps a remembered approval after the panel closes', async () => {
    await consent.approvePage(new URL('https://example.com/'), 'site', true);
    vi.resetModules();
    const reopened = await import('./consent');

    expect(
      await reopened.isPageApproved(new URL('https://example.com/a')),
    ).toBe(true);
  });

  it('drops an approval it was not to remember when the panel closes', async () => {
    await consent.approvePage(new URL('https://example.com/'), 'site', false);

    expect(await consent.isPageApproved(new URL('https://example.com/a'))).toBe(
      true,
    );
    vi.resetModules();
    const reopened = await import('./consent');
    expect(
      await reopened.isPageApproved(new URL('https://example.com/a')),
    ).toBe(false);
  });
});
