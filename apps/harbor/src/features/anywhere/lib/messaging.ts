import type {
  AppToExtensionMessage,
  ExtensionToAppMessage,
  MessagePrefix,
} from 'harbor-browser-extension/message-types';

const MESSAGE_PREFIX: MessagePrefix = 'harbor-browser-extension:';
const EXTENSION_ORIGIN = /^(chrome|moz|safari-web)-extension:\/\//;

// In the panel, framed by the extension.

export function postToShell(message: AppToExtensionMessage) {
  // The extension's origin differs per browser and install.
  window.parent.postMessage(encodeMessage(message), '*');
}

export function onShellMessage(
  handler: (message: ExtensionToAppMessage) => void,
) {
  const onMessage = (event: MessageEvent) => {
    // Any site can frame the panel route, so nothing else is to be believed.
    if (event.source !== window.parent || !EXTENSION_ORIGIN.test(event.origin))
      return;
    const message = decodeMessage<ExtensionToAppMessage>(event.data);
    if (message) handler(message);
  };
  window.addEventListener('message', onMessage);
  return () => window.removeEventListener('message', onMessage);
}

// In a Harbor tab, through the extension's content script, which shares the
// page's window.

export function postToContentScript(message: AppToExtensionMessage) {
  window.postMessage(encodeMessage(message), window.location.origin);
}

export function onContentScriptMessage(
  handler: (message: ExtensionToAppMessage) => void,
) {
  const onMessage = (event: MessageEvent) => {
    if (event.source !== window || event.origin !== window.location.origin)
      return;
    const message = decodeMessage<ExtensionToAppMessage>(event.data);
    if (message) handler(message);
  };
  window.addEventListener('message', onMessage);
  return () => window.removeEventListener('message', onMessage);
}

function encodeMessage(message: { type: string }) {
  return { ...message, type: MESSAGE_PREFIX + message.type };
}

function decodeMessage<M>(data: unknown): M | undefined {
  const type = (data as { type?: unknown } | null)?.type;
  if (typeof type !== 'string' || !type.startsWith(MESSAGE_PREFIX)) return;
  return { ...(data as object), type: type.slice(MESSAGE_PREFIX.length) } as M;
}
