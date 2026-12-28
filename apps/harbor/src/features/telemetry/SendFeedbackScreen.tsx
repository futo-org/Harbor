import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CharCount } from '@/src/common/components/composites/CharCount';
import { FormField } from '@/src/common/components/composites/FormField';
import { Screen } from '@/src/common/components/layout/Layout';
import Topbar from '@/src/common/components/layout/Topbar';
import { Button } from '@/src/common/components/primitives/Button';
import { Text } from '@/src/common/components/primitives/Text';
import { TextArea } from '@/src/common/components/TextArea';
import { useToast } from '@/src/common/components/toast/useToast';
import { usePageTitle } from '@/src/common/lib/navigation/usePageTitle';
import { useCurrentIdentity } from '@/src/common/lib/polycentric-hooks/PolycentricProvider';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms, Spacing } from '@/src/common/theme/tokens';
import {
  buildFeedback,
  MAX_FEEDBACK_LENGTH,
  sendFeedback,
} from './lib/feedback';
import { getTelemetryIdentity } from './lib/identity';

export default function SendFeedbackScreen() {
  usePageTitle('Send feedback');
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();

  const { identityKey } = useCurrentIdentity();

  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [includeLogs, setIncludeLogs] = useState(true);
  const [sending, setSending] = useState(false);

  const canSend = message.trim().length > 0 && !sending;

  const onSubmit = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      const feedback = buildFeedback({
        message,
        email,
        identityKey,
        signingKey: getTelemetryIdentity().signingKey,
        includeLogs,
      });
      if (await sendFeedback(feedback)) {
        toast.success('Thanks for your feedback');
        router.back();
      } else {
        toast.error('Could not send feedback. Please try again.');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen keyboardAvoiding>
      <Screen.PrimaryColumn>
        <View style={[Atoms.flex_1, theme.atoms.box.primary.bg]}>
          <Topbar
            title="Send feedback"
            right={
              <Button
                title={sending ? 'Sending…' : 'Send'}
                variant="primary"
                size="sm"
                disabled={!canSend}
                onPress={() => void onSubmit()}
                testID="feedback-submit"
              />
            }
          />
          <ScrollView
            style={Atoms.flex_1}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[
              Atoms.p_lg,
              Atoms.gap_lg,
              { paddingBottom: insets.bottom + Spacing['2xl'] },
            ]}
          >
            <View style={Atoms.gap_xs}>
              <TextArea
                value={message}
                onChangeText={setMessage}
                placeholder="What went wrong, or what would you like to see improved?"
                maxLength={MAX_FEEDBACK_LENGTH}
                minHeight={120}
                autoFocus
                testID="feedback-message"
              />
              <CharCount count={message.length} max={MAX_FEEDBACK_LENGTH} />
            </View>

            <FormField
              label="Email (optional)"
              value={email}
              onChangeText={setEmail}
              placeholder="If you want a reply"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              spellCheck={false}
              testID="feedback-email"
            />

            <ToggleRow
              label="Include logs"
              description="Attach recent logs from this device. Review them under Settings → View logs."
              value={includeLogs}
              onValueChange={setIncludeLogs}
              testID="feedback-include-logs"
            />

            <Text variant="small" color="muted" fontWeight="regular">
              App version, device details and your identity are always attached.
            </Text>
          </ScrollView>
        </View>
      </Screen.PrimaryColumn>
    </Screen>
  );
}

function ToggleRow({
  label,
  description,
  value,
  onValueChange,
  testID,
}: {
  label: string;
  description: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
  testID?: string;
}) {
  return (
    <View
      style={[
        Atoms.flex_row,
        Atoms.align_center,
        Atoms.justify_between,
        Atoms.gap_md,
      ]}
    >
      <View style={[Atoms.flex_1, Atoms.gap_xs]}>
        <Text variant="body">{label}</Text>
        <Text variant="small" color="muted" fontWeight="regular">
          {description}
        </Text>
      </View>
      <Switch value={value} onValueChange={onValueChange} testID={testID} />
    </View>
  );
}
