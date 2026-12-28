import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ActionMenu,
  type ActionMenuProps,
} from '@/src/common/components/ActionMenu/ActionMenu';
import type { ActionMenuItem } from '@/src/common/components/ActionMenu/ActionMenuSheet';
import { AVATAR_SIZE_MAP, Avatar } from '@/src/common/components/Avatar/Avatar';
import { ProfileAvatar } from '@/src/common/components/Avatar/ProfileAvatar';
import Icon from '@/src/common/components/Icon';
import {
  ImageCropSheet,
  type ImageCropSource,
} from '@/src/common/components/ImageCrop/ImageCropSheet';
import { GALLERY_APP_NAME } from '@/src/common/components/ImageViewer/openGalleryApp';
import { Text } from '@/src/common/components/primitives/Text';
import { pickImage } from '@/src/common/lib/images/pickImage';
import { createThemedStyles } from '@/src/common/theme/createThemedStyles';
import { Atoms, Spacing } from '@/src/common/theme/tokens';
import { isWeb } from '@/src/common/util/platform';
import { useProfile } from './hooks/useProfile';
import type { ProfileEditState } from './hooks/useProfileEdit';
import {
  BANNER_ASPECT_RATIO,
  BANNER_MIN_HEIGHT_BELOW_INSET,
  ProfileBanner,
  WEB_BANNER_MAX_HEIGHT,
} from './ProfileBanner';

export function EditProfileHeader({
  identityKey,
  edit,
}: {
  identityKey: string;
  edit: ProfileEditState;
}) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const profile = useProfile(identityKey);

  const hasBanner =
    edit.bannerDraft.kind === 'picked' ||
    (edit.bannerDraft.kind === 'unchanged' && !!profile.banner);

  // Kept after closing, so the sheet still shows the image while it animates away
  const [cropRequest, setCropRequest] = useState<{
    source: ImageCropSource;
    target: 'banner' | 'avatar';
  } | null>(null);

  const [cropOpen, setCropOpen] = useState(false);

  const pickAndCrop = async (
    from: 'camera' | 'library' | 'files',
    target: 'banner' | 'avatar',
  ) => {
    const asset = await pickImage(from);
    if (!asset) return;

    setCropRequest({ source: asset, target });
    setCropOpen(true);
  };

  return (
    <View pointerEvents={edit.saving ? 'none' : 'auto'}>
      <ImageCropSheet
        open={cropOpen}
        source={cropRequest?.source ?? null}
        aspectRatio={cropRequest?.target === 'avatar' ? 1 : BANNER_ASPECT_RATIO}
        round={cropRequest?.target === 'avatar'}
        onClose={() => setCropOpen(false)}
        onCrop={(uri) => {
          setCropOpen(false);

          if (cropRequest?.target === 'avatar') edit.setAvatarUri(uri);
          else edit.setBannerDraft({ kind: 'picked', uri });
        }}
      />
      <View style={styles.bannerFrame}>
        <ImagePickMenu
          accessibilityLabel="Change banner"
          align="center"
          items={[
            !isWeb && {
              label: 'Take photo',
              icon: 'camera',
              onPress: () => pickAndCrop('camera', 'banner'),
            },
            {
              label: isWeb ? 'Choose image' : `Choose from ${GALLERY_APP_NAME}`,
              icon: 'images',
              onPress: () => pickAndCrop('library', 'banner'),
            },
            !isWeb && {
              label: 'Choose file',
              icon: 'document',
              onPress: () => pickAndCrop('files', 'banner'),
            },
            hasBanner && {
              label: 'Remove banner',
              icon: 'trash',
              destructive: true,
              onPress: () => edit.setBannerDraft({ kind: 'removed' }),
            },
          ]}
          style={[
            styles.banner,
            // Matches the profile header's banner, which reaches under the status bar
            !isWeb && { minHeight: insets.top + BANNER_MIN_HEIGHT_BELOW_INSET },
          ]}
        >
          <ProfileBanner
            identityKey={identityKey}
            draft={edit.bannerDraft}
            style={StyleSheet.absoluteFill}
          />
          <CameraOverlay />
        </ImagePickMenu>
      </View>

      <View style={styles.avatarRow}>
        <ImagePickMenu
          accessibilityLabel="Change avatar"
          items={[
            !isWeb && {
              label: 'Take photo',
              icon: 'camera',
              onPress: () => pickAndCrop('camera', 'avatar'),
            },
            {
              label: isWeb ? 'Choose image' : `Choose from ${GALLERY_APP_NAME}`,
              icon: 'images',
              onPress: () => pickAndCrop('library', 'avatar'),
            },
            !isWeb && {
              label: 'Choose file',
              icon: 'document',
              onPress: () => pickAndCrop('files', 'avatar'),
            },
          ]}
          style={styles.avatar}
        >
          {edit.avatarUri ? (
            <Avatar size="xl" source={{ uri: edit.avatarUri }} />
          ) : (
            <ProfileAvatar identityKey={identityKey} size="xl" />
          )}
          <CameraOverlay />
        </ImagePickMenu>

        <View style={styles.bannerNotice}>
          <Icon name="infoOutline" size={15} color="muted" />
          <Text variant="small" color="muted" style={Atoms.flex_shrink_1}>
            Your banner may look slightly different on different screens.
          </Text>
        </View>
      </View>
    </View>
  );
}

// Opens the file picker straight away when the menu would have one item (web, where there's no camera)
function ImagePickMenu({
  items,
  align,
  ...triggerProps
}: Omit<ActionMenuProps, 'asChild' | 'side'>) {
  const [onlyItem, ...otherItems] = items.filter(
    (item): item is ActionMenuItem => item !== false,
  );

  if (onlyItem && otherItems.length === 0) {
    return (
      <Pressable
        accessibilityRole="button"
        {...triggerProps}
        onPress={onlyItem.onPress}
      />
    );
  }

  return <ActionMenu items={items} align={align} {...triggerProps} />;
}

function CameraOverlay() {
  const styles = useStyles();
  return (
    <View pointerEvents="none" style={styles.overlay}>
      <View style={styles.cameraBadge}>
        <Icon name="camera" color="light" size={26} />
      </View>
    </View>
  );
}

const useStyles = createThemedStyles((theme, define) =>
  define({
    bannerFrame: {
      // Reaches past the sheet's content padding to its edges
      marginHorizontal: -Spacing.lg,
      marginTop: -Spacing.lg,
    },
    banner: {
      // Set, not stretched: Yoga lays out a stretched aspect-ratio box with negative margins wider than its parent
      width: '100%',
      aspectRatio: BANNER_ASPECT_RATIO,
      maxHeight: isWeb ? WEB_BANNER_MAX_HEIGHT : undefined,
    },
    avatarRow: [Atoms.flex_row, Atoms.gap_md],
    // Centered in the part of the row below the banner: the avatar's negative margin keeps the row that tall
    bannerNotice: [
      Atoms.flex_1,
      Atoms.self_center,
      Atoms.flex_row,
      Atoms.items_center,
      Atoms.gap_xs,
    ],
    avatar: [
      Atoms.self_start,
      {
        width: AVATAR_SIZE_MAP.xl,
        height: AVATAR_SIZE_MAP.xl,
        marginTop: -AVATAR_SIZE_MAP.xl / 2,
      },
    ],
    overlay: [
      StyleSheet.absoluteFill,
      Atoms.items_center,
      Atoms.justify_center,
    ],
    cameraBadge: [
      Atoms.rounded_full,
      Atoms.items_center,
      Atoms.justify_center,
      theme.atoms.backdrop.modal,
      { width: 48, height: 48 },
    ],
  }),
);
