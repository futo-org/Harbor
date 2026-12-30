import { useEffect, useRef, useState } from 'react';
import { Switch, View } from 'react-native';
import Icon from '@/src/common/components/Icon';
import { Button } from '@/src/common/components/primitives/Button';
import { Text } from '@/src/common/components/primitives/Text';
import { Sheet } from '@/src/common/components/sheet/Sheet';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import type { ServerRemoval } from './useServerSettings';

type ServerRemovalSheetProps = {
  /** The removal in progress; `null` closes the sheet. */
  removal: ServerRemoval | null;
  isBusy: boolean;
  /** Deletes the identity from the server, then removes it. */
  onConfirm: () => void;
  onRemoveAnyway: () => void;
  /** Closing the sheet keeps the server. */
  onClose: () => void;
};

/** Confirms removing a server. When the server then does not confirm that it
 *  deleted the identity, offers to retry, or to remove it anyway once the
 *  user accepts that their data may stay. */
export function ServerRemovalSheet({
  removal,
  isBusy,
  onConfirm,
  onRemoveAnyway,
  onClose,
}: ServerRemovalSheetProps) {
  const { theme } = useTheme();
  const [accepted, setAccepted] = useState(false);
  // Keeps the content on screen while the sheet animates away.
  const shown = useRef(removal);

  if (removal) shown.current = removal;

  const server = shown.current?.server;
  const deletionFailed = shown.current?.deletionFailed ?? false;

  useEffect(() => {
    if (!removal) setAccepted(false);
  }, [removal]);

  return (
    <Sheet
      open={removal !== null}
      onClose={onClose}
      detents={[0.5]}
      dismissible={!isBusy}
      maxWidth={480}
      header={
        <Sheet.Header
          title={
            deletionFailed ? 'Could not delete your data' : 'Remove server?'
          }
          onClose={onClose}
          disabled={isBusy}
        />
      }
      footer={
        <Sheet.Footer
          left={
            <View style={[Atoms.flex_row, Atoms.gap_md]}>
              {deletionFailed ? (
                <Button
                  testID="server-removal-retry"
                  variant="tertiary"
                  title="Try again"
                  disabled={isBusy}
                  onPress={onConfirm}
                />
              ) : (
                <Button
                  testID="server-removal-cancel"
                  variant="tertiary"
                  title="Cancel"
                  disabled={isBusy}
                  onPress={onClose}
                />
              )}
              <View style={Atoms.flex_1}>
                {deletionFailed ? (
                  <Button
                    testID="server-removal-remove-anyway"
                    variant="destructive"
                    title="Remove anyway"
                    fullWidth
                    disabled={isBusy || !accepted}
                    onPress={onRemoveAnyway}
                  />
                ) : (
                  <Button
                    testID="server-removal-confirm"
                    variant="destructive"
                    title={isBusy ? 'Removing…' : 'Remove'}
                    fullWidth
                    disabled={isBusy}
                    onPress={onConfirm}
                  />
                )}
              </View>
            </View>
          }
        />
      }
    >
      <Sheet.Content style={Atoms.gap_lg}>
        <View
          style={[
            Atoms.flex_row,
            Atoms.align_center,
            Atoms.gap_md,
            Atoms.p_md,
            Atoms.rounded_md,
            theme.atoms.box.secondary.bg,
          ]}
        >
          <Icon
            name={deletionFailed ? 'warning' : 'infoOutline'}
            size={24}
            color="secondary"
          />
          <View style={[Atoms.flex_1, Atoms.gap_2xs]}>
            <Text monospace fontWeight="bold" color="secondary">
              {server}
            </Text>
            <Text color="muted">
              {deletionFailed
                ? 'This server did not confirm the deletion, so your data may still be stored on it.'
                : 'Your data on this server will be deleted.'}
            </Text>
          </View>
        </View>

        {deletionFailed ? (
          <View
            style={[
              Atoms.flex_row,
              Atoms.align_center,
              Atoms.justify_between,
              Atoms.gap_md,
            ]}
          >
            <Text color="muted" style={Atoms.flex_1}>
              I understand my data may stay on this server
            </Text>
            <Switch
              testID="server-removal-accept"
              value={accepted}
              onValueChange={setAccepted}
              disabled={isBusy}
              accessibilityLabel="I understand my data may stay on this server"
            />
          </View>
        ) : null}
      </Sheet.Content>
    </Sheet>
  );
}
