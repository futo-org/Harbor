import { matchPattern } from 'browser-extension-url-match';
import { storage } from 'wxt/utils/storage';
import type { ApprovalScope } from './message-types';
import { bareHost } from './page';

const INITIAL_LIST = `# Examples:
#
# <all_urls>                  every site
# *://*.example.com/*         example.com and its subdomains
# https://example.com/page    only this page

`;

/** The pages whose address the app may be told, as the user can edit them. */
export const approvedSites = storage.defineItem<string>(
  // Local, not sync: sync would upload the approved sites to Google or Mozilla.
  'local:approved-sites',
  { fallback: INITIAL_LIST },
);

/** Whether the user let the app be told of `page`. Harbor's own pages need no approval. */
export async function isPageApproved(page: URL): Promise<boolean> {
  if (page.origin === __HARBOR_APP_URL__) return true;
  return listPatterns(await approvedSites.getValue()).some(({ pattern }) => {
    const matcher = matchPattern(pattern);
    return matcher.valid && matcher.match(page.href);
  });
}

export async function approvePage(page: URL, scope: ApprovalScope) {
  const lines = (await approvedSites.getValue())
    .split('\n')
    .map((line) => line.trim());
  // A blank last line takes the pattern; otherwise it goes below.
  if (lines.at(-1) === '') lines.pop();
  lines.push(patternFor(page, scope), '');
  await approvedSites.setValue(lines.join('\n'));
}

/** What is wrong with each line of `list` that is not a valid pattern. */
export function listInvalidLines(list: string): string[] {
  return listPatterns(list).flatMap(({ pattern, line }) => {
    const matcher = matchPattern(pattern);
    return matcher.valid ? [] : [`Line ${line}: ${matcher.error.message}`];
  });
}

function listPatterns(list: string) {
  return list
    .split('\n')
    .map((text, index) => ({ pattern: text.trim(), line: index + 1 }))
    .filter(({ pattern }) => pattern !== '' && !pattern.startsWith('#'));
}

function patternFor(page: URL, scope: ApprovalScope): string {
  if (scope === 'everywhere') return '<all_urls>';
  if (scope === 'site') return `*://*.${bareHost(page)}/*`;
  const exact = new URL(page);
  exact.hash = '';
  // Patterns take no port, and match every port.
  exact.port = '';
  return exact.href;
}
