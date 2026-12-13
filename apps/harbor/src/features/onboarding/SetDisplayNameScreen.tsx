import { useState } from 'react';
import { View } from 'react-native';
import { CharCount } from '@/src/common/components/composites/CharCount';
import { Button } from '@/src/common/components/primitives/Button';
import { Text } from '@/src/common/components/primitives/Text';
import { TextInput } from '@/src/common/components/primitives/TextInput';
import { Atoms } from '@/src/common/theme/tokens';
import { useSignup } from '@/src/features/onboarding/signup/SignupContext';
import {
  AGREE_AND_CONTINUE,
  TermsAgreement,
} from '@/src/features/onboarding/TermsAgreement';
import { MAX_NAME_LENGTH } from '@/src/features/profile/lib/decodeProfile';

export default function SetDisplayNameScreen() {
  const { data, setDisplayName, finish, submitting } = useSignup();
  const [error, setError] = useState<string | null>(null);

  const canContinue = data.displayName.trim().length > 0;

  const handleChangeText = (text: string) => {
    if (error) {
      setError(null);
    }
    setDisplayName(text);
  };

  const handleContinue = () => {
    if (!data.displayName.trim()) {
      setError('Display name is required');
      return;
    }
    finish();
  };

  return (
    <View style={[Atoms.flex_col, Atoms.flex_1]}>
      <View style={[Atoms.flex_1, Atoms.gap_lg, Atoms.min_h_0]}>
        <Text variant="title">Set a display name</Text>
        <View style={Atoms.gap_xs}>
          <TextInput
            placeholder="Enter display name"
            value={data.displayName}
            onChangeText={handleChangeText}
            error={!!error}
            maxLength={MAX_NAME_LENGTH}
            autoCapitalize="words"
            spellCheck={false}
            autoFocus
            disabled={submitting}
          />
          <CharCount count={data.displayName.length} max={MAX_NAME_LENGTH} />
          {error && <Text color="danger">{error}</Text>}
        </View>
      </View>
      <View style={[Atoms.mt_auto, Atoms.mb_md]}>
        <TermsAgreement action={AGREE_AND_CONTINUE} />
      </View>
      <Button
        style={Atoms.mb_md}
        title={submitting ? 'Creating identity...' : AGREE_AND_CONTINUE}
        variant="primary"
        disabled={!canContinue || submitting}
        fullWidth
        onPress={handleContinue}
      />
    </View>
  );
}
