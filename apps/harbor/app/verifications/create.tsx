import { AuthGateScreen } from '@/src/features/core/identity/AuthGateScreen';
import VerificationsScreen from '@/src/features/verifications/VerificationsScreen';

// Where claim links land: Verifications, with the link's claim form open.
export default function ClaimLinkRoute() {
  return (
    <AuthGateScreen>
      <VerificationsScreen claimLink />
    </AuthGateScreen>
  );
}
