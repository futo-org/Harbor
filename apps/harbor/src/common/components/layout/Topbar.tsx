import { Image } from 'expo-image';
import { router, useIsFocused } from 'expo-router';
import { memo, type ReactNode, useRef } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import Icon from '@/src/common/components/Icon';
import HARBOR_LOGO from '../../assets/images/harbor-logo-256.png';
import { useIsTabRoot } from '../../lib/navigation/useIsTabRoot';
import { useCurrentIdentity } from '../../lib/polycentric-hooks/PolycentricProvider';
import { useTheme } from '../../theme/provider';
import { Atoms, Spacing } from '../../theme/tokens';
import { isBrowserExtension, isWeb } from '../../util/platform';
import { ProfileAvatar } from '../Avatar/ProfileAvatar';
import { LAYOUT_SIZES, TOPBAR_HEIGHT } from '../metrics';
import { Text } from '../primitives/Text';
import { useNavDrawerStore } from './nav/drawer/hooks/useNavDrawerStore';

const SIDE_WIDTH = 32;

type TopbarProps = {
  title?: string;
  left?: ReactNode;
  /**
   * Replaces the default centred title/logo. Use this when the centre
   * slot needs a non-navigational element (e.g. a search bar).
   */
  center?: ReactNode;
  /** Content rendered on the right side, mirroring the avatar slot. */
  right?: ReactNode;
  /**
   * In the browser extension, spans the whole panel instead of the centered
   * post column the bar sits in.
   */
  spansExtensionPanel?: boolean;
  /** Replaces the back button's `router.back()`. */
  onBack?: () => void;
};

function Topbar({
  title,
  left,
  center,
  right,
  spansExtensionPanel = false,
  onBack = () => router.back(),
}: TopbarProps) {
  const { identity: currentIdentity } = useCurrentIdentity();
  const { theme } = useTheme();

  const isFocused = useIsFocused();
  const isTabRoot = useIsTabRoot();
  const isTabRootRef = useRef(isTabRoot);

  if (isFocused) isTabRootRef.current = isTabRoot;

  const canGoBack = !isTabRootRef.current;

  const identityKey = currentIdentity?.identityKey ?? null;
  const { width: windowWidth } = useWindowDimensions();
  const columnWidth = Math.min(windowWidth, LAYOUT_SIZES.primaryColumnMaxWidth);

  return (
    <View
      style={[
        Atoms.w_full,
        isBrowserExtension &&
          spansExtensionPanel && {
            width: windowWidth,
            marginLeft: (columnWidth - windowWidth) / 2,
          },
        Atoms.align_center,
        Atoms.flex_row,
        Atoms.px_md,
        Atoms.py_sm,
        Atoms.gap_md,
        { height: TOPBAR_HEIGHT },
        theme.atoms.box.primary.bg,
        theme.atoms.box.primary.border,
        Atoms.border_b,
      ]}
    >
      <View
        style={[
          Atoms.flex_1,
          { minWidth: SIDE_WIDTH },
          Atoms.justify_center,
          Atoms.items_start,
        ]}
      >
        {left ??
          (canGoBack ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              onPress={onBack}
              hitSlop={Spacing['lg']}
              style={({ pressed }) => [pressed && Atoms.faded]}
            >
              <Icon name="chevronBack" size={24} color="primary" />
            </Pressable>
          ) : (
            <ProfileAvatar
              identityKey={identityKey ?? ''}
              size="sm"
              containerProps={{ hitSlop: Spacing['lg'] }}
              accessibilityLabel={isWeb ? undefined : 'Open menu'}
              onPress={
                !isWeb
                  ? useNavDrawerStore.getState().show
                  : identityKey
                    ? () =>
                        router.navigate({
                          pathname: '/[identityId]',
                          params: { identityId: identityKey },
                        })
                    : undefined
              }
            />
          ))}
      </View>
      <View
        style={[
          Atoms.flex_shrink_1,
          Atoms.align_center,
          Atoms.flex_row,
          Atoms.justify_center,
        ]}
      >
        {center ??
          (title ? (
            <Text variant="title" numberOfLines={1}>
              {title}
            </Text>
          ) : (
            <Image
              source={HARBOR_LOGO}
              contentFit="contain"
              style={[{ width: 36, height: 36 }, Atoms.self_center]}
            />
          ))}
      </View>
      <View
        style={[
          Atoms.flex_1,
          { minWidth: SIDE_WIDTH },
          Atoms.justify_center,
          Atoms.items_end,
        ]}
      >
        {right}
      </View>
    </View>
  );
}

export default memo(Topbar);
