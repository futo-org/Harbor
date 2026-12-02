import { defineContentScript } from 'wxt/utils/define-content-script';
import type { AppToExtensionMessage } from '../message-types';
import {
  onShellMessage,
  onPageMessage,
  postToPage,
  sendToShell,
} from '../messaging';

/** The sign-in messages a Harbor tab sends; the rest go to it. */
const TAB_MESSAGES: AppToExtensionMessage['type'][] = [
  'login-ready',
  'login-session',
  'login-cancel',
];

// Runs in Harbor tabs, passing messages between the extension and the page.
export default defineContentScript({
  matches: [`${__HARBOR_APP_URL__}/*`],
  // Before the site's scripts, which read the mark below.
  runAt: 'document_start',
  main() {
    // Tells the site the extension is installed.
    document.documentElement.dataset.harborBrowserExtension = '';
    onShellMessage(postToPage);
    onPageMessage((message) => {
      if (!TAB_MESSAGES.includes(message.type)) return;
      sendToShell(message).catch(() => {});
    });
  },
});
