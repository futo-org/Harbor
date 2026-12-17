import * as ImagePicker from 'expo-image-picker';
import { View } from 'react-native';
import { Avatar } from '@/src/common/components/Avatar/Avatar';
import { GALLERY_APP_NAME } from '@/src/common/components/ImageViewer/openGalleryApp';
import { Button } from '@/src/common/components/primitives/Button';
import { useImagePicker } from '@/src/common/lib/fs-pickers/useImagePicker';
import { Atoms } from '@/src/common/theme/tokens';
import { isWeb } from '@/src/common/util/platform';
import { useSignup } from '@/src/features/onboarding/signup/SignupContext';

export default function SetAvatarScreen() {
  const { data, setAvatarUri, goToNextStep } = useSignup();

  const { pickPhoto } = useImagePicker({
    allowsEditing: true,
    aspect: [1, 1],
    onSelect: setAvatarUri,
  });

  const takePhoto = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();

    if (status !== 'granted') {
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
    });

    if (!result.canceled && result.assets?.[0]) {
      setAvatarUri(result.assets[0].uri);
    }
  };

  const removePhoto = () => {
    setAvatarUri(null);
  };

  return (
    <View style={[Atoms.flex_col, Atoms.flex_1]}>
      <View
        style={[Atoms.flex_1, Atoms.items_center, Atoms.mt_2xl, Atoms.min_h_0]}
      >
        <Avatar
          size="massive"
          source={data.avatarUri ? { uri: data.avatarUri } : undefined}
        />
      </View>
      <View style={[Atoms.gap_md, Atoms.mb_md]}>
        <Button
          title="Take Photo"
          variant="secondary"
          fullWidth
          onPress={takePhoto}
          icon="camera"
        />
        <Button
          title={isWeb ? 'Choose Image' : `Choose from ${GALLERY_APP_NAME}`}
          variant="secondary"
          fullWidth
          onPress={pickPhoto}
          icon="images"
        />
        {data.avatarUri && (
          <Button
            title="Remove Photo"
            variant="destructive"
            fullWidth
            onPress={removePhoto}
            icon="trash"
          />
        )}
      </View>
      <Button
        style={Atoms.mt_auto}
        title="Continue"
        variant="primary"
        fullWidth
        onPress={goToNextStep}
      />
    </View>
  );
}
