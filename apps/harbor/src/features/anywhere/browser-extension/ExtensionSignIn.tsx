import { isWeb } from '@/src/common/util/platform';
import { SignupBar } from '@/src/features/core/identity/SignupWidget';
import { ExtensionLoginCode } from './ExtensionLoginCode';
import { postToShell } from '../lib/messaging';
import { useExtensionLogin } from './hooks/useExtensionLogin';

/**
 * The signed-out extension's bottom bar: the code to match once a Harbor
 * tab offers to sign it in, otherwise where to sign up or log in.
 */
export function ExtensionSignIn({ tabUrl }: { tabUrl: string | undefined }) {
  const login = useExtensionLogin(tabUrl);

  if (login.session) {
    return (
      <ExtensionLoginCode session={login.session} onCancel={login.cancel} />
    );
  }

  return (
    // Identities live on the Harbor site; the extension signs in from it.
    <SignupBar
      onNavigate={
        isWeb && window.parent !== window
          ? (path) => postToShell({ type: 'open-site', path })
          : undefined
      }
    />
  );
}
