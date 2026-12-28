import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import Icon from '@/src/common/components/Icon';
import { IconButton } from '@/src/common/components/primitives/IconButton';
import { Text } from '@/src/common/components/primitives/Text';
import { TextInput } from '@/src/common/components/primitives/TextInput';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';

interface AddServerFormProps {
  isBusy: boolean;
  error: Error | null;
  onSubmit: (url: string) => Promise<boolean>;
}

export function AddServerForm({ isBusy, error, onSubmit }: AddServerFormProps) {
  const { theme } = useTheme();
  const [url, setUrl] = useState('');
  const [showErrorLogs, setShowErrorLogs] = useState(false);

  const handleSubmit = async () => {
    setShowErrorLogs(false);
    if (await onSubmit(url.trim())) {
      setUrl('');
    }
  };

  return (
    <View style={Atoms.gap_md}>
      <View style={[Atoms.flex_row, Atoms.gap_sm, Atoms.items_center]}>
        <View style={Atoms.flex_1}>
          <TextInput
            rounded="lg"
            placeholder="https://server.example.com"
            value={url}
            onChangeText={setUrl}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            keyboardType="url"
            disabled={isBusy}
          />
        </View>
        {isBusy ? (
          <ActivityIndicator accessibilityLabel="Adding server" />
        ) : (
          <IconButton
            variant="ghost"
            icon={() => (
              <Icon
                name="addOutline"
                size={28}
                color={url.trim() ? 'accent' : 'muted'}
              />
            )}
            onPress={handleSubmit}
          />
        )}
      </View>
      {error && (
        <Pressable
          onPress={() => setShowErrorLogs((v) => !v)}
          style={[
            Atoms.p_md,
            Atoms.rounded_lg,
            theme.atoms.box.danger.bg_subtle,
            theme.atoms.box.danger.border_subtle,
            Atoms.border,
          ]}
        >
          <Text color="danger">
            Could not add server.
            <Text fontWeight="bold" color="danger">
              {' '}
              {showErrorLogs ? 'Hide logs' : 'Show logs'}.
            </Text>
          </Text>
          {showErrorLogs && (
            <Text color="muted" monospace>
              {error.stack ?? error.message}
            </Text>
          )}
        </Pressable>
      )}
    </View>
  );
}
