import * as ImagePicker from 'expo-image-picker';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  ActionMenu,
  type ActionMenuProps,
} from '@/src/common/components/ActionMenu/ActionMenu';
import type { ActionMenuItem } from '@/src/common/components/ActionMenu/ActionMenuSheet';
import { AVATAR_SIZE_MAP, Avatar } from '@/src/common/components/Avatar/Avatar';
import { ProfileAvatar } from '@/src/common/components/Avatar/ProfileAvatar';
import Icon from '@/src/common/components/Icon';
import { Text } from '@/src/common/components/primitives/Text';
import { toast } from '@/src/common/components/toast/useToast';
import { IMAGE_PICKER_DEFAULT_OPTIONS } from '@/src/common/lib/images/loadBoundedImage';
import { createThemedStyles } from '@/src/common/theme/createThemedStyles';
import { Atoms, Spacing } from '@/src/common/theme/tokens';
import { isAndroid, isWeb } from '@/src/common/util/platform';
import { useProfile } from './hooks/useProfile';
import type { ProfileEditState } from './hooks/useProfileEdit';
import { BANNER_HEIGHT, ProfileBanner } from './ProfileBanner';

const CAMERA_ICON_SIZE = 28;

const AVATAR_PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  ...IMAGE_PICKER_DEFAULT_OPTIONS,
  allowsEditing: true,
  aspect: [1, 1],
};

const BANNER_PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  ...IMAGE_PICKER_DEFAULT_OPTIONS,
  // No crop step on iOS: its crop frame is always square, ignoring `aspect`
  allowsEditing: isAndroid,
  aspect: [3, 1],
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

  const pickBanner = (uri: string) =>
    edit.setBannerDraft({ kind: 'picked', uri });

  return (
    <View pointerEvents={edit.saving ? 'none' : 'auto'}>
      <ImagePickMenu
        accessibilityLabel="Change banner"
        align="center"
        items={[
          !isWeb && {
            label: 'Take photo',
            icon: 'camera',
            onPress: () => takePhoto(BANNER_PICKER_OPTIONS, pickBanner),
          },
          {
            label: 'Choose from library',
            icon: 'images',
            onPress: () => chooseFromLibrary(BANNER_PICKER_OPTIONS, pickBanner),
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

      <ImagePickMenu
        accessibilityLabel="Change avatar"
        items={[
          !isWeb && {
            label: 'Take photo',
            icon: 'camera',
            onPress: () => takePhoto(AVATAR_PICKER_OPTIONS, edit.setAvatarUri),
          },
          {
            label: 'Choose from library',
            icon: 'images',
            onPress: () =>
              chooseFromLibrary(AVATAR_PICKER_OPTIONS, edit.setAvatarUri),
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

      <Text variant="small" color="muted" style={Atoms.mt_md}>
        Your banner is cropped to fit each screen, so the edges may be cut off
        on some devices.
      </Text>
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
  onPick: (uri: string) => void,
) {
  const permission = await ImagePicker.requestCameraPermissionsAsync();

  if (!permission.granted) {
    toast.error('Camera permission is required to take a photo.');
    return;
  }

  const result = await ImagePicker.launchCameraAsync(options);

  if (!result.canceled && result.assets[0]) onPick(result.assets[0].uri);
}

async function chooseFromLibrary(
  options: ImagePicker.ImagePickerOptions,
  onPick: (uri: string) => void,
) {
  const result = await ImagePicker.launchImageLibraryAsync(options);
  if (!result.canceled && result.assets[0]) onPick(result.assets[0].uri);
}

const useStyles = createThemedStyles((theme, define) =>
  define({
    banner: {
      height: BANNER_HEIGHT,
      // Reaches past the sheet's content padding to its edges
      marginHorizontal: -Spacing.lg,
      marginTop: -Spacing.lg,
    },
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
