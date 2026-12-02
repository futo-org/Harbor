import { browser } from 'wxt/browser';
import type {
  AppToExtensionMessage,
  ExtensionToAppMessage,
  MessagePrefix,
} from './message-types';

const MESSAGE_PREFIX: MessagePrefix = 'harbor-browser-extension:';

declare global {
  /** The Harbor site the extension signs in from (see wxt.config.ts). */
  const __HARBOR_APP_URL__: string;
}

// In the shell, with the app framed in `frame`.

export function postToPanel(
  frame: HTMLIFrameElement,
  message: ExtensionToAppMessage,
) {
  frame.contentWindow?.postMessage(
    encodeMessage(message),
    new URL(frame.src).origin,
  );
}

export function onPanelMessage(
  frame: HTMLIFrameElement,
  handler: (message: AppToExtensionMessage) => void,
) {
  window.addEventListener('message', (event) => {
    // The frame may have navigated away from the app.
    if (event.source !== frame.contentWindow) return;
    if (event.origin !== new URL(frame.src).origin) return;
    const message = decodeMessage<AppToExtensionMessage>(event.data);
    if (message) handler(message);
  });
}

/** Rejects in a tab that was open before the extension was installed. */
export function sendToContentScript(
  tabId: number,
  message: ExtensionToAppMessage,
) {
  return browser.tabs.sendMessage(tabId, encodeMessage(message));
}

/** What a Harbor tab posts, as its content script passes it on. */
export function onContentScriptMessage(
  handler: (message: AppToExtensionMessage) => void,
) {
  browser.runtime.onMessage.addListener((data, sender) => {
    if (!sender.tab?.url?.startsWith(`${__HARBOR_APP_URL__}/`)) return;
    const message = decodeMessage<AppToExtensionMessage>(data);
    if (message) handler(message);
  });
}

// In the content script of a Harbor tab.

export function postToPage(message: ExtensionToAppMessage) {
  window.postMessage(encodeMessage(message), location.origin);
}

export function onPageMessage(
  handler: (message: AppToExtensionMessage) => void,
) {
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const message = decodeMessage<AppToExtensionMessage>(event.data);
    if (message) handler(message);
  });
}

/** Rejects when the extension is not open to hear it. */
export function sendToShell(message: AppToExtensionMessage) {
  return browser.runtime.sendMessage(encodeMessage(message));
}

export function onShellMessage(
  handler: (message: ExtensionToAppMessage) => void,
) {
  browser.runtime.onMessage.addListener((data) => {
    const message = decodeMessage<ExtensionToAppMessage>(data);
    if (message) handler(message);
  });
}

function encodeMessage(message: { type: string }) {
  return { ...message, type: MESSAGE_PREFIX + message.type };
}

function decodeMessage<M>(data: unknown): M | undefined {
  const type = (data as { type?: unknown } | null)?.type;
  if (typeof type !== 'string' || !type.startsWith(MESSAGE_PREFIX)) return;
  return { ...(data as object), type: type.slice(MESSAGE_PREFIX.length) } as M;
}
