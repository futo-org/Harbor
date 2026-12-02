import { storage } from 'wxt/utils/storage';
import type { ApprovalScope } from './message-types';
import { bareHost, withoutFragment } from './page';

/** The pages whose address the app may be told. */
type Approvals = { everywhere: boolean; sites: string[]; pages: string[] };

const emptyApprovals = (): Approvals => ({
  everywhere: false,
  sites: [],
  pages: [],
});

// Local, not sync: sync would upload the approved sites to Google or Mozilla.
const rememberedApprovals = storage.defineItem<Approvals>('local:approvals', {
  fallback: emptyApprovals(),
});
// Until the panel (the popup in Safari) closes.
let sessionApprovals = emptyApprovals();

/** Whether the user let the app be told of `page`. Harbor's own pages need no approval. */
export async function isPageApproved(page: URL): Promise<boolean> {
  if (page.origin === __HARBOR_APP_URL__) return true;
  return (
    isCoveredBy(page, sessionApprovals) ||
    isCoveredBy(page, await rememberedApprovals.getValue())
  );
}

export async function approvePage(
  page: URL,
  scope: ApprovalScope,
  remember: boolean,
) {
  if (!remember) {
    sessionApprovals = addApproval(sessionApprovals, page, scope);
    return;
  }
  const remembered = await rememberedApprovals.getValue();
  await rememberedApprovals.setValue(addApproval(remembered, page, scope));
}

function isCoveredBy(page: URL, approvals: Approvals): boolean {
  return (
    approvals.everywhere ||
    approvals.sites.includes(bareHost(page)) ||
    approvals.pages.includes(withoutFragment(page.href))
  );
}

function addApproval(
  approvals: Approvals,
  page: URL,
  scope: ApprovalScope,
): Approvals {
  if (scope === 'everywhere') return { ...approvals, everywhere: true };
  if (scope === 'site') {
    return { ...approvals, sites: [...approvals.sites, bareHost(page)] };
  }
  if (scope === 'page') {
    return {
      ...approvals,
      pages: [...approvals.pages, withoutFragment(page.href)],
    };
  }
  return approvals;
}
