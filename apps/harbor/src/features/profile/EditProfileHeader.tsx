import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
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
import { Text } from '@/src/common/components/primitives/Text';
import { toast } from '@/src/common/components/toast/useToast';
import { IMAGE_PICKER_DEFAULT_OPTIONS } from '@/src/common/lib/images/loadBoundedImage';
import { createThemedStyles } from '@/src/common/theme/createThemedStyles';
import { Atoms, Spacing } from '@/src/common/theme/tokens';
import { isWeb } from '@/src/common/util/platform';
import { useProfile } from './hooks/useProfile';
import type { ProfileEditState } from './hooks/useProfileEdit';
import {
  BANNER_ASPECT_RATIO,
  ProfileBanner,
  WEB_BANNER_MAX_HEIGHT,
} from './ProfileBanner';

const CAMERA_ICON_SIZE = 28;

const AVATAR_PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  ...IMAGE_PICKER_DEFAULT_OPTIONS,
  allowsEditing: true,
  aspect: [1, 1],
};

export function EditProfileHeader({
  identityKey,
  edit,
}: {
  identityKey: string;
  edit: ProfileEditState;
}) {
  const styles = useStyles();
  const profile = useProfile(identityKey);

  const hasBanner =
    edit.bannerDraft.kind === 'picked' ||
    (edit.bannerDraft.kind === 'unchanged' && !!profile.banner);

  // Kept after closing, so the sheet still shows the image while it animates away
  const [bannerCropSource, setBannerCropSource] =
    useState<ImageCropSource | null>(null);

  const [bannerCropOpen, setBannerCropOpen] = useState(false);

  const cropBanner = (asset: ImageCropSource) => {
    setBannerCropSource(asset);
    setBannerCropOpen(true);
  };

  return (
    <View pointerEvents={edit.saving ? 'none' : 'auto'}>
      <ImageCropSheet
        open={bannerCropOpen}
        source={bannerCropSource}
        aspectRatio={BANNER_ASPECT_RATIO}
        onClose={() => setBannerCropOpen(false)}
        onCrop={(uri) => {
          setBannerCropOpen(false);
          edit.setBannerDraft({ kind: 'picked', uri });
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
              onPress: () =>
                takePhoto(IMAGE_PICKER_DEFAULT_OPTIONS, cropBanner),
            },
            {
              label: 'Choose from library',
              icon: 'images',
              onPress: () =>
                chooseFromLibrary(IMAGE_PICKER_DEFAULT_OPTIONS, cropBanner),
            },
            hasBanner && {
              label: 'Remove banner',
              icon: 'trash',
              destructive: true,
              onPress: () => edit.setBannerDraft({ kind: 'removed' }),
            },
          ]}
          style={styles.banner}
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
              onPress: () =>
                takePhoto(AVATAR_PICKER_OPTIONS, (asset) =>
                  edit.setAvatarUri(asset.uri),
                ),
            },
            {
              label: 'Choose from library',
              icon: 'images',
              onPress: () =>
                chooseFromLibrary(AVATAR_PICKER_OPTIONS, (asset) =>
                  edit.setAvatarUri(asset.uri),
                ),
            },
          ]}
          style={styles.avatar}
        >
          {edit.avatarUri ? (
            <Avatar size="xl" source={{ uri: edit.avatarUri }} />
          ) : (
            <ProfileAvatar identityKey={identityKey} size="xl" />
          )}
          <CameraOverlay round />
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

function CameraOverlay({ round = false }: { round?: boolean }) {
  const styles = useStyles();
  return (
    <View
      pointerEvents="none"
      style={[styles.overlay, round && Atoms.rounded_full]}
    >
      <Icon name="camera" color="light" size={CAMERA_ICON_SIZE} />
    </View>
  );
}

async function takePhoto(
  options: ImagePicker.ImagePickerOptions,
  onPick: (asset: ImagePicker.ImagePickerAsset) => void,
) {
  const permission = await ImagePicker.requestCameraPermissionsAsync();

  if (!permission.granted) {
    toast.error('Camera permission is required to take a photo.');
    return;
  }

  const result = await ImagePicker.launchCameraAsync(options);

  if (!result.canceled && result.assets[0]) onPick(result.assets[0]);
}

async function chooseFromLibrary(
  options: ImagePicker.ImagePickerOptions,
  onPick: (asset: ImagePicker.ImagePickerAsset) => void,
) {
  const result = await ImagePicker.launchImageLibraryAsync(options);
  if (!result.canceled && result.assets[0]) onPick(result.assets[0]);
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
      theme.atoms.backdrop.modal,
    ],
  }),
);
