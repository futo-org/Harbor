import { browser } from 'wxt/browser';
import { approvePage, isPageApproved } from './consent';
import type { ExtensionToAppMessage } from './message-types';
import {
  onPanelMessage,
  onContentScriptMessage,
  postToPanel,
  sendToContentScript,
} from './messaging';
import { canonicalUrl, pageMeta } from './page';
import './shell.css';

// Dev frames the Expo dev server so the app hot reloads; builds frame the
// web export packaged into the extension (see modules/harbor-app.ts). On
// 127.0.0.1 rather than localhost, so the framed app has its own storage and
// identity as a build does, apart from the Harbor tab's.
const appUrl = import.meta.env.DEV
  ? `${import.meta.env.WXT_HARBOR_DEV_URL ?? 'http://127.0.0.1:8081'}/anywhere/browser-extension/panel`
  : '/browser-extension.html';

const frame = document.createElement('iframe');
frame.src = appUrl;
document.body.append(frame);

let sends = 0;
// The page the app's consent prompt was last shown for.
let pendingPage: URL | undefined;

async function sendPageUrl() {
  const send = ++sends;
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const page = tab?.url && URL.canParse(tab.url) ? new URL(tab.url) : undefined;
  // The app shows only web pages, so the browser's own are not sent at all.
  if (!page || !/^https?:$/.test(page.protocol)) {
    if (send === sends) postToPanel(frame, { type: 'url' });
    return;
  }
  // Nothing about a page is read or sent until the user allows it.
  if (!(await isPageApproved(page))) {
    if (send !== sends) return;
    pendingPage = page;
    postToPanel(frame, { type: 'pending' });
    return;
  }
  // The app treats the Harbor site's own pages as what they show.
  const sitePath =
    page.origin === __HARBOR_APP_URL__ ? page.pathname : undefined;
  const meta = tab?.id && !sitePath ? await pageMeta(tab.id) : {};
  // A later call has the tab as it is now; a slow page must not undo it.
  if (send !== sends) return;
  postToPanel(frame, {
    type: 'url',
    url: canonicalUrl(page.href, meta.canonical),
    title: tab?.title,
    description: meta.description,
    image: meta.image,
    sitePath,
  });
}

/** The active tab, when it is on the Harbor site. */
async function harborTab() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || !URL.canParse(tab.url)) return undefined;
  return new URL(tab.url).origin === __HARBOR_APP_URL__ ? tab : undefined;
}

// Signing in goes through the Harbor tab the extension is open beside.
async function sendToHarborTab(message: ExtensionToAppMessage) {
  const tab = await harborTab();
  if (tab?.id) sendToContentScript(tab.id, message).catch(() => {});
}

/** Opens a Harbor page in the tab, if it is on Harbor, else in a new one. */
async function openSite(url: URL) {
  const tabId = (await harborTab())?.id;
  if (!tabId) {
    browser.tabs.create({ url: url.href });
    return;
  }
  // The site moves itself, without a reload. A tab that was open before the
  // extension was installed cannot hear it, and is sent there instead.
  sendToContentScript(tabId, {
    type: 'navigate',
    path: url.pathname + url.search,
  }).catch(() => browser.tabs.update(tabId, { url: url.href }));
}

onPanelMessage(frame, (message) => {
  switch (message.type) {
    // The app asks for the page once it can receive it.
    case 'ready':
      sendPageUrl();
      break;
    case 'approve':
      if (pendingPage)
        approvePage(pendingPage, message.scope).then(sendPageUrl);
      break;
    case 'open-options':
      browser.runtime.openOptionsPage();
      break;
    case 'open-site': {
      const url = new URL(message.path, __HARBOR_APP_URL__);
      if (url.origin === __HARBOR_APP_URL__) openSite(url);
      break;
    }
    case 'login-request':
    case 'login-cancel':
      sendToHarborTab(message);
  }
});
onContentScriptMessage((message) => {
  switch (message.type) {
    case 'login-ready':
    case 'login-session':
    case 'login-cancel':
      postToPanel(frame, message);
  }
});
browser.tabs.onActivated.addListener(sendPageUrl);
browser.tabs.onUpdated.addListener((_tabId, change) => {
  sendPageUrl();
  // Single-page apps change their canonical link after the address.
  if (change.url) setTimeout(sendPageUrl, 1000);
});
