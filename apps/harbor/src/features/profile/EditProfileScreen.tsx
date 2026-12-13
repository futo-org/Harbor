import { FetchMode } from '@polycentric/react-native-sdk';
import { Link, router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';
import { ProfileEditAvatar } from '@/src/common/components/Avatar/ProfileEditAvatar';
import { CharCount } from '@/src/common/components/composites/CharCount';
import Icon from '@/src/common/components/Icon';
import { Button } from '@/src/common/components/primitives/Button';
import { Text } from '@/src/common/components/primitives/Text';
import { TextInput } from '@/src/common/components/primitives/TextInput';
import { Sheet } from '@/src/common/components/sheet/Sheet';
import { Tooltip } from '@/src/common/components/Tooltip';
import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { Atoms } from '@/src/common/theme/tokens';
import { useProfile } from '@/src/features/profile/hooks/useProfile';
import { useProfileEdit } from '@/src/features/profile/hooks/useProfileEdit';
import {
  MAX_BIO_LENGTH,
  MAX_NAME_LENGTH,
} from '@/src/features/profile/lib/decodeProfile';

function EditProfileSheet({ identityKey }: { identityKey: string }) {
  const profile = useProfile(identityKey, { fetchMode: FetchMode.Default });
  const edit = useProfileEdit(profile.name ?? '', profile, identityKey);
  const navigation = useNavigation();

  const close = useCallback(() => {
    if (router.canGoBack()) router.back();
  }, []);

  const handleSave = useCallback(async () => {
    // Keep the sheet open on a rejected save (e.g. alias failed verification)
    // so the error stays visible.
    if (!(await edit.handleSave())) return;
    // The user may have dismissed the sheet while the save was in flight —
    // going back then would pop whatever screen they're on now instead.
    if (navigation.isFocused()) close();
  }, [edit, close, navigation]);

  return (
    <Sheet detents={[1]} dismissible>
      <Sheet.Header
        title="Edit profile"
        right={
          <View style={[Atoms.flex_row, Atoms.gap_sm, Atoms.justify_end]}>
            <Button
              title={edit.saving ? 'Saving...' : 'Save'}
              onPress={handleSave}
              variant="primary"
              size="sm"
              disabled={edit.saving}
            />
          </View>
        }
        onClose={close}
      />
      <Sheet.Content style={[Atoms.gap_xl]}>
        <View style={[Atoms.items_center, Atoms.gap_md]}>
          <ProfileEditAvatar
            identityKey={identityKey}
            size="massive"
            onSelect={edit.setAvatarUri}
          />
        </View>

        <View style={Atoms.gap_md}>
          <View style={Atoms.gap_xs}>
            <Text variant="small" color="muted">
              DISPLAY NAME
            </Text>
            <TextInput
              value={edit.nameDraft}
              onChangeText={edit.setNameDraft}
              placeholder="Display name"
              spellCheck={false}
              maxLength={MAX_NAME_LENGTH}
              autoFocus
              disabled={edit.saving}
            />
            <CharCount count={edit.nameDraft.length} max={MAX_NAME_LENGTH} />
          </View>

          <View style={Atoms.gap_xs}>
            <Text variant="small" color="muted">
              BIO
            </Text>
            <TextInput
              value={edit.descriptionDraft}
              onChangeText={edit.setDescriptionDraft}
              placeholder="Bio"
              maxLength={MAX_BIO_LENGTH}
              numberOfLines={3}
              disabled={edit.saving}
            />
            <CharCount
              count={edit.descriptionDraft.length}
              max={MAX_BIO_LENGTH}
            />
          </View>

          <View style={Atoms.gap_xs}>
            <View style={[Atoms.flex_row, Atoms.items_center, Atoms.gap_xs]}>
              <Text variant="small" color="muted">
                ALIAS
              </Text>
              <Tooltip text="An alias like you@yourdomain.com (or just yourdomain.com) that points to this profile. Your domain must be set up to link back here before it can be saved.">
                <Icon name="infoOutline" size={15} color="muted" />
              </Tooltip>
            </View>
            <TextInput
              value={edit.aliasDraft}
              onChangeText={edit.setAliasDraft}
              placeholder="user@domain.com"
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              disabled={edit.saving}
            />
            {edit.aliasError ? (
              <Text variant="small" color="danger">
                {edit.aliasError}
              </Text>
            ) : null}
            <Link
              href="https://join.harbor.social/docs/guides/setting-up-an-alias"
              target="_blank"
              accessibilityRole="link"
            >
              <Text variant="small" color="muted">
                How to set up an alias ↗
              </Text>
            </Link>
          </View>
        </View>
      </Sheet.Content>
    </Sheet>
  );
}

export default function EditProfileScreen() {
  const { identityKey: selfKey } = useCurrentIdentity();
  const { identityId } = useLocalSearchParams<{ identityId: string }>();

  const identityKey = identityId && identityId === selfKey ? selfKey : null;

  if (!identityKey) return null;

  return <EditProfileSheet identityKey={identityKey} />;
}
