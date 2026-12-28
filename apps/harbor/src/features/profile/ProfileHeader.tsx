import { router } from 'expo-router';
import { memo, useCallback, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import Animated, {
  type SharedValue,
  useAnimatedStyle,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AVATAR_SIZE_MAP } from '@/src/common/components/Avatar/Avatar';
import { ProfileAvatar } from '@/src/common/components/Avatar/ProfileAvatar';
import { BackButton } from '@/src/common/components/composites/BackButton';
import Icon from '@/src/common/components/Icon';
import { Button } from '@/src/common/components/primitives/Button';
import { IconButton } from '@/src/common/components/primitives/IconButton';
import { Text } from '@/src/common/components/primitives/Text';
import { Routes } from '@/src/common/constants/routes';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms, Breakpoints } from '@/src/common/theme/tokens';
import { isWeb } from '@/src/common/util/platform';
import { useIdentityHandle } from '@/src/features/profile/hooks/useIdentityHandle';
import { useProfile } from '@/src/features/profile/hooks/useProfile';
import { useProfileModeration } from '@/src/features/profile/hooks/useProfileModeration';
import { openProfileBanner } from '@/src/features/profile/ProfileBannerScreen';
import { openProfilePhoto } from '@/src/features/profile/ProfilePhotoScreen';
import { Username } from '@/src/features/profile/Username';
import FollowButton from '../follow/FollowButton';
import { FollowCounts } from './FollowCounts';
import { IdentityHandle } from './IdentityHandle';
import {
  BANNER_ASPECT_RATIO,
  BANNER_MIN_HEIGHT_BELOW_INSET,
  ProfileBanner,
  WEB_BANNER_MAX_HEIGHT,
} from './ProfileBanner';
import { useProfileContext } from './ProfileContext';
import ProfileMenu from './ProfileMenu';
import ProfileShareSheet from './ProfileShareSheet';
import { ProfileVerifiedPlatforms } from './ProfileVerifiedPlatforms';

const HEADER_ROW_ICON_SIZE = 13;

export interface ProfileHeaderProps {
  onBack: () => void;
  /** The showing page's scroll offset, which stretches the banner on overscroll. */
  scrollY: SharedValue<number>;
}

function ProfileHeaderInner({ onBack, scrollY }: ProfileHeaderProps) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { identityKey, isSelf } = useProfileContext();

  const profile = useProfile(identityKey);
  const { obscured } = useProfileModeration(identityKey);
  const handle = useIdentityHandle(identityKey);
  const [showShareSheet, setShowShareSheet] = useState<boolean>(false);

  const displayKey = identityKey ? identityKey.slice(0, 64) : '...';

  const handleEdit = useCallback(() => {
    if (identityKey) router.navigate(Routes.tabs.editProfile(identityKey));
  }, [identityKey]);

  const handleIdentityPress = useCallback(() => {
    if (identityKey) router.navigate(Routes.tabs.profileIdentity(identityKey));
  }, [identityKey]);

  const openShareSheet = useCallback(() => setShowShareSheet(true), []);

  const handleAvatarPress = useCallback(() => {
    if (!identityKey) return;
    openProfilePhoto(identityKey);
  }, [identityKey]);

  const handleBannerPress = useCallback(() => {
    if (identityKey) openProfileBanner(identityKey);
  }, [identityKey]);

  const bannerHeight = Math.max(
    Math.min(windowWidth, Breakpoints.sm) / BANNER_ASPECT_RATIO,
    insets.top + BANNER_MIN_HEIGHT_BELOW_INSET,
  );
  // iOS overscroll at the top pulls the header down; the banner grows up into the gap.
  const bannerStretchStyle = useAnimatedStyle(() => ({
    transform: [{ scale: Math.max(1, 1 - scrollY.value / bannerHeight) }],
  }));

  if (profile.isLoading && !profile.name) return undefined;

  return (
    <View style={theme.atoms.box.primary.bg}>
      <View style={{ position: 'relative' }}>
        <Animated.View
          style={[
            isWeb
              ? {
                  // The web column's width isn't the window's, so the ratio sets the height
                  width: '100%',
                  aspectRatio: BANNER_ASPECT_RATIO,
                  maxHeight: WEB_BANNER_MAX_HEIGHT,
                }
              : {
                  // Extends under the status bar; the screen draws under it.
                  height: bannerHeight,
                  // Stretches from its bottom edge, keeping the top at the screen's.
                  transformOrigin: 'bottom',
                },
            bannerStretchStyle,
          ]}
        >
          <ProfileBanner
            identityKey={identityKey}
            onPress={handleBannerPress}
            style={Atoms.flex_1}
          />
        </Animated.View>
        <View
          style={[
            Atoms.absolute,
            { top: insets.top, left: 0 },
            Atoms.mx_lg,
            Atoms.mt_md,
          ]}
        >
          <BackButton
            onPress={onBack}
            overlay={!!profile.banner && !obscured}
          />
        </View>
      </View>

      <View
        // The row overlaps the banner's bottom half; let taps beside the avatar reach it
        pointerEvents="box-none"
        style={[
          Atoms.mx_lg,
          Atoms.flex_row,
          Atoms.justify_between,
          Atoms.items_end,
          Atoms.gap_md,
          { marginTop: -AVATAR_SIZE_MAP.xl / 2 },
        ]}
      >
        {identityKey ? (
          <ProfileAvatar
            identityKey={identityKey}
            size="xl"
            onPress={obscured ? undefined : handleAvatarPress}
          />
        ) : (
          <View />
        )}
        <View
          style={[
            Atoms.flex_row,
            Atoms.items_center,
            Atoms.gap_sm,
            { flexShrink: 0 },
          ]}
        >
          {isSelf ? (
            <Button
              title="Edit profile"
              onPress={handleEdit}
              variant="tertiary"
              size="sm"
            />
          ) : (
            <FollowButton identity={identityKey!} />
          )}
          {identityKey ? (
            <IconButton
              size="sm"
              accessibilityLabel="Share profile"
              variant="ghost"
              icon="share"
              onPress={openShareSheet}
            />
          ) : null}
          <ProfileMenu onSharePress={openShareSheet} />
        </View>
      </View>

      <View style={[Atoms.mx_lg, Atoms.mt_md, Atoms.pb_lg, Atoms.gap_xs]}>
        <Username
          identity={identityKey}
          numberOfLines={2}
          variant="title"
          fontWeight="bold"
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="View identity details"
          onPress={handleIdentityPress}
          style={({ pressed }) => [
            Atoms.flex_row,
            Atoms.items_center,
            Atoms.gap_xs,
            pressed && Atoms.faded,
          ]}
        >
          <Icon name="key" size={HEADER_ROW_ICON_SIZE} color="muted" />
          <IdentityKeyText value={displayKey} />
        </Pressable>
        {/* The full key is right above, so no hash fallback here. */}
        {!obscured &&
        (handle.kind === 'alias' || handle.kind === 'alias-pending') ? (
          <AliasLabel identity={identityKey} />
        ) : null}
        {identityKey ? (
          <ProfileVerifiedPlatforms identityKey={identityKey} />
        ) : null}
        {profile.description && !obscured ? (
          <View style={Atoms.mt_sm}>
            <Text variant="body" fontSize="sm" color="primary">
              {profile.description}
            </Text>
          </View>
        ) : null}
        {identityKey ? (
          <FollowCounts
            identityKey={identityKey}
            following={profile.followingCount}
            followers={profile.followersCount}
          />
        ) : null}
      </View>

      {identityKey ? (
        <ProfileShareSheet
          identityKey={identityKey}
          open={showShareSheet}
          onClose={() => setShowShareSheet(false)}
        />
      ) : null}
    </View>
  );
}

const KEY_TAIL_LENGTH = 8;

// Web has no middle ellipsis, so the tail is kept in its own Text.
function IdentityKeyText({ value }: { value: string }) {
  if (!isWeb) {
    return (
      <Text
        color="muted"
        numberOfLines={1}
        ellipsizeMode="middle"
        style={{ flexShrink: 1 }}
      >
        {value}
      </Text>
    );
  }

  return (
    <View style={[Atoms.flex_row, { flexShrink: 1, minWidth: 0 }]}>
      <Text
        color="muted"
        numberOfLines={1}
        style={{ flexShrink: 1, minWidth: 0 }}
      >
        {value.slice(0, -KEY_TAIL_LENGTH)}
      </Text>
      <Text color="muted" style={{ flexShrink: 0 }}>
        {value.slice(-KEY_TAIL_LENGTH)}
      </Text>
    </View>
  );
}

function AliasLabel({ identity }: { identity: string | null }) {
  return (
    <View style={[Atoms.flex_row, Atoms.items_center, Atoms.gap_xs]}>
      <Icon name="at" size={HEADER_ROW_ICON_SIZE} color="muted" />
      <IdentityHandle
        identity={identity}
        // No line limit, so a long alias shows in full
        numberOfLines={0}
        style={{ flexShrink: 1 }}
      />
    </View>
  );
}

export const ProfileHeader = memo(ProfileHeaderInner);
