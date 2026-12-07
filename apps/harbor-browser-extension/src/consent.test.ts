import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  approvedSites,
  approvePage,
  isPageApproved,
  listInvalidLines,
} from './consent';

beforeEach(() => {
  fakeBrowser.reset();
});

describe('isPageApproved', () => {
  it('approves Harbor pages without asking', async () => {
    expect(await isPageApproved(new URL(`${__HARBOR_APP_URL__}/feed`))).toBe(
      true,
    );
  });

  it('approves nothing else until asked', async () => {
    expect(await isPageApproved(new URL('https://example.com/'))).toBe(false);
  });

  it('follows the list as edited by hand, skipping invalid lines', async () => {
    await approvedSites.setValue(`
      example.com
      # https://other.org/
      *://*.example.com/*
    `);

    expect(await isPageApproved(new URL('https://example.com/a'))).toBe(true);
    expect(await isPageApproved(new URL('https://other.org/'))).toBe(false);
  });
});

describe('approvePage', () => {
  it('approves one page, whatever its fragment and port, but not its other queries', async () => {
    await approvePage(new URL('https://example.com:8443/a?id=1#intro'), 'page');

    expect(
      await isPageApproved(new URL('https://example.com:8443/a?id=1')),
    ).toBe(true);

    expect(
      await isPageApproved(new URL('https://example.com/a?id=1#end')),
    ).toBe(true);
    expect(await isPageApproved(new URL('https://example.com/a?id=2'))).toBe(
      false,
    );
  });

  it('approves a page without a query, but not the same page with one', async () => {
    await approvePage(new URL('https://example.com/a'), 'page');

    expect(await isPageApproved(new URL('https://example.com/a?x=1'))).toBe(
      false,
    );
  });

  it('approves a whole site, its subdomains included', async () => {
    await approvePage(new URL('https://www.example.com/a'), 'site');

    expect(await isPageApproved(new URL('http://example.com/b?c=d'))).toBe(
      true,
    );
    expect(await isPageApproved(new URL('https://news.example.com/'))).toBe(
      true,
    );
    expect(await isPageApproved(new URL('https://example.org/'))).toBe(false);
    expect(
      await isPageApproved(new URL('https://evil.com/x.example.com/')),
    ).toBe(false);
  });

  it('approves every page', async () => {
    await approvePage(new URL('https://example.com/a'), 'everywhere');

    expect(await isPageApproved(new URL('https://other.org/'))).toBe(true);
  });

  it.each([
    ['without a final newline', ['# mine', 'https://a.org/']],
    ['ending in a line of spaces', ['# mine', 'https://a.org/', '  ']],
  ])('adds a line below what the list already has, %s', async (_, lines) => {
    await approvedSites.setValue(lines.join('\n'));
    await approvePage(new URL('https://example.com/a'), 'site');

    expect(await approvedSites.getValue()).toBe(
      ['# mine', 'https://a.org/', '*://*.example.com/*', ''].join('\n'),
    );
  });
});

describe('listInvalidLines', () => {
  it('names each invalid line, counting comments and blank lines', () => {
    const list = `
      # comment

      <all_urls>
      example.com
    `;

    expect(listInvalidLines(list)).toEqual([
      expect.stringMatching(/^Line 5: /),
    ]);
  });

  it('finds nothing wrong with the initial list', async () => {
    expect(listInvalidLines(await approvedSites.getValue())).toEqual([]);
  });
});
