import { InlineLink } from '@/src/common/components/primitives/InlineLink';
import { Text } from '@/src/common/components/primitives/Text';
import {
  CONTENT_POLICY_URL,
  PRIVACY_POLICY_URL,
} from '@/src/common/constants/constants';
import { useTheme } from '@/src/common/theme/provider';
import { IS_STORE_BUILD } from '@/src/common/util/application';
import { isIOS } from '@/src/common/util/platform';

/** Label for the button that accepts the terms and moves on. */
export const AGREE_AND_CONTINUE = IS_STORE_BUILD
  ? 'Agree and continue'
  : 'Continue';

/**
 * The terms a store install accepts before getting an identity. The app
 * stores require them of apps with user-generated content. Renders nothing
 * elsewhere.
 */
export function TermsAgreement({
  action,
  altAction,
}: {
  action: string;
  /** A second button that accepts the same terms. */
  altAction?: string;
}) {
  const { theme } = useTheme();

  if (!IS_STORE_BUILD) return null;

  return (
    <Text variant="small" color="muted" testID="terms-agreement">
      {`By tapping "${action}"${altAction ? ` or "${altAction}"` : ''}, you agree to the `}
      <InlineLink
        href={CONTENT_POLICY_URL}
        target="_blank"
        style={theme.atoms.accent}
      >
        Content Policy
      </InlineLink>
      {' and '}
      <InlineLink
        href={PRIVACY_POLICY_URL}
        target="_blank"
        style={theme.atoms.accent}
      >
        Privacy Policy
      </InlineLink>
      {`. ${isIOS ? 'The App Store requires' : 'Google Play requires'} zero tolerance for objectionable content and abusive users, so content that breaks the policy is removed from this app.`}
    </Text>
  );
}
