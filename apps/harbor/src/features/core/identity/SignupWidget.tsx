import { Image } from 'expo-image';
import { View } from 'react-native';
import { Button } from '@/src/common/components/primitives/Button';
import { Text } from '@/src/common/components/primitives/Text';
import { APP_TAGLINE } from '@/src/common/constants/constants';
import { Routes } from '@/src/common/constants/routes';
import { useIsStoragePersistent } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms, Spacing, ZIndex } from '@/src/common/theme/tokens';
import { useCurrentHref } from '@/src/features/onboarding/hooks/useCurrentHref';
import { useOnboardingLinks } from '@/src/features/onboarding/hooks/useOnboardingLinks';
import SCENE_SPLASH from '../../../common/assets/images/harbor-scene-splash.svg';

export const PRIVATE_BROWSING_NOTICE =
  'Sign up is unavailable in private browsing: this browser cannot store identity keys.';

type SignupWidgetProps = {
  /** Fires before either button navigates, e.g. to close a host sheet. */
  onAction?: () => void;
};

/** Sidebar signup prompt shown to signed-out visitors on web. */
export function SignupWidget({ onAction }: SignupWidgetProps = {}) {
  const { theme } = useTheme();
  const isStoragePersistent = useIsStoragePersistent();
  const links = useOnboardingLinks(useCurrentHref());

  return (
    <View
      style={[
        Atoms.rounded_xl,
        Atoms.overflow_hidden,
        theme.atoms.box.secondary.bg,
      ]}
    >
      <Image
        source={SCENE_SPLASH}
        contentFit="cover"
        contentPosition={{ top: 0, left: 'center' }}
        style={{ width: '100%', height: 150 }}
      />
      <View style={[Atoms.p_md, Atoms.gap_md]}>
        <View>
          <Text fontWeight="bold">Join Harbor</Text>
          <Text variant="small" color="muted">
            {APP_TAGLINE}
          </Text>
        </View>
        {isStoragePersistent ? (
          <View style={Atoms.gap_sm}>
            <Button
              title="Create new identity"
              variant="primary"
              fullWidth
              href={links.signup}
              onPress={onAction}
            />
            <Button
              title="I already have an identity"
              variant="tertiary"
              fullWidth
              href={links.login}
              onPress={onAction}
            />
          </View>
        ) : (
          <Text variant="small" color="muted">
            {PRIVATE_BROWSING_NOTICE}
          </Text>
        )}
      </View>
    </View>
  );
}

/**
 * Fixed bottom signup bar for signed-out visitors on narrow web
 * viewports, where the right sidebar (and its SignupWidget) is hidden.
 */
export function SignupBar({
  onNavigate,
}: {
  /** Takes over from in-app navigation to the given onboarding route. */
  onNavigate?: (route: string) => void;
} = {}) {
  const { theme } = useTheme();
  const isStoragePersistent = useIsStoragePersistent();
  const links = useOnboardingLinks(useCurrentHref());

  return (
    <View
      style={[
        Atoms.flex_row,
        Atoms.align_center,
        Atoms.justify_between,
        Atoms.gap_md,
        Atoms.px_lg,
        Atoms.pt_md,
        {
          // Clears the rounded screen corners once the browser toolbar hides
          // and the page reaches the bottom edge (needs viewport-fit=cover).
          paddingBottom: `calc(${Spacing.md}px + env(safe-area-inset-bottom))`,
          position: 'fixed' as 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: ZIndex.raised,
        },
        theme.atoms.box.primary.bg,
        theme.atoms.box.primary.border,
        Atoms.border_t,
      ]}
    >
      <View style={Atoms.flex_shrink_1}>
        <Text fontWeight="bold">Join Harbor</Text>
        <Text variant="small" color="muted">
          {APP_TAGLINE}
        </Text>
        {!isStoragePersistent && (
          <Text variant="small" color="muted" style={Atoms.mt_sm}>
            {PRIVATE_BROWSING_NOTICE}
          </Text>
        )}
      </View>
      {isStoragePersistent ? (
        <View style={[Atoms.flex_row, Atoms.gap_sm]}>
          <Button
            title="Sign up"
            variant="primary"
            {...(onNavigate
              ? { onPress: () => onNavigate(Routes.onboarding.signup.index) }
              : { href: links.signup })}
          />
          <Button
            title="Log in"
            variant="tertiary"
            {...(onNavigate
              ? { onPress: () => onNavigate(Routes.onboarding.login) }
              : { href: links.login })}
          />
        </View>
      ) : null}
    </View>
  );
}
