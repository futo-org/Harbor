import { CharCount } from '@/src/common/components/composites/CharCount';
import { Button } from '@/src/common/components/primitives/Button';
import { Text } from '@/src/common/components/primitives/Text';
import { TextInput } from '@/src/common/components/primitives/TextInput';
import { Atoms } from '@/src/common/theme/tokens';
import { useSignup } from '@/src/features/onboarding/signup/SignupContext';
import { MAX_BIO_LENGTH } from '@/src/features/profile/lib/decodeProfile';
import { router } from 'expo-router';
import { View } from 'react-native';

export default function SetAboutScreen() {
  const { data, setAbout, goToNextStep } = useSignup();

  return (
    <View style={[Atoms.flex_col, Atoms.flex_1]}>
      <View style={[Atoms.flex_1, Atoms.gap_lg, Atoms.min_h_0]}>
        <Text variant="title">About this identity</Text>
        <TextInput
          placeholder="Tell others a bit about yourself"
          value={data.about}
          onChangeText={setAbout}
          maxLength={MAX_BIO_LENGTH}
          numberOfLines={4}
          autoFocus
        />
        <CharCount count={data.about.length} max={MAX_BIO_LENGTH} />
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
