// The messages between the extension and the Harbor app, both the panel it
// frames and a Harbor tab. Types only: the app imports this file too.

/**
 * Put before each message's `type` on the wire (src/messaging.ts, and
 * apps/harbor/src/features/anywhere/lib/messaging.ts). Never
 * change it: the Harbor site and installed extensions update separately.
 */
export type MessagePrefix = 'harbor-browser-extension:';

/** How much an approval covers, as the app's consent prompt offers it. */
export type ApprovalScope = 'page' | 'site' | 'everywhere';

/** Signing the extension in, between the panel and a Harbor tab. */
type LoginMessage =
  /** Panel to tab: asks to be signed in. */
  | { type: 'login-request' }
  /** Tab to panel: the tab has loaded, and can be asked. */
  | { type: 'login-ready' }
  /** Tab to panel: the pairing session to claim. */
  | { type: 'login-session'; code: string }
  /** Either way: the session was dropped, denied, or failed. */
  | { type: 'login-cancel' };

export type AppToExtensionMessage =
  /** The panel can receive the tab's page. */
  | { type: 'ready' }
  /** The user allowed the pending page. */
  | { type: 'approve'; scope: ApprovalScope }
  /** Open the extension's options, where the approved sites are listed. */
  | { type: 'open-options' }
  /** Open the Harbor site at `path`, to sign up or log in there. */
  | { type: 'open-site'; path: string }
  // Passed on to the other side.
  | LoginMessage;

export type ExtensionToAppMessage =
  /** The tab's page. */
  | {
      type: 'url';
      url?: string;
      title?: string;
      /** As the page describes itself, where the extension can read it. */
      description?: string;
      image?: string;
      /** Its path, when it is on the Harbor site. */
      sitePath?: string;
    }
  /** In place of the page, until the user allows it. */
  | { type: 'pending' }
  /** To a Harbor tab: go to `path` on the site, without reloading it. */
  | { type: 'navigate'; path: string }
  | LoginMessage;
