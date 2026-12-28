import { FetchMode } from '@polycentric/react-native-sdk';
import { Fragment, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Text } from '@/src/common/components/primitives/Text';
import { TextInput } from '@/src/common/components/primitives/TextInput';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import { ProfileRow } from '@/src/features/profile/ProfileRow';
import {
  type ProfileSuggestion,
  useProfileSuggestions,
} from './useProfileSuggestions';

/**
 * Autocomplete input for picking a person: type a name, an alias
 * (`user@domain`), or paste an identity id.
 */
export function ProfileSearchInput({
  onSelect,
  placeholder = 'Search by name, alias, or identity id',
  exclude,
  pendingIdentity,
  disabled = false,
  autoFocus = false,
}: {
  onSelect: (identity: string) => void;
  placeholder?: string;
  /** Identities to omit from suggestions (e.g. the current user). */
  exclude?: readonly string[];
  /** Row to decorate with a spinner while the parent acts on it. */
  pendingIdentity?: string | null;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const { theme } = useTheme();
  const [query, setQuery] = useState('');
  const { suggestions, isLoading, isSearching } = useProfileSuggestions(query, {
    exclude,
  });

  const trimmed = query.trim();
  const showFollowingLabel =
    !trimmed && suggestions.some((s) => s.source === 'following');
  const showEmpty = suggestions.length === 0 && !isLoading && !isSearching;

  return (
    <View style={Atoms.gap_sm}>
      <View style={Atoms.px_lg}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={placeholder}
          editable={!disabled}
          disabled={disabled}
          autoFocus={autoFocus}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType="search"
          accessibilityLabel="Search profiles"
        />
      </View>

      {isSearching && suggestions.length === 0 && (
        <View style={[Atoms.align_center, Atoms.p_md]}>
          <ActivityIndicator
            size="small"
            color={theme.colors.muted}
            accessibilityLabel="Searching"
          />
        </View>
      )}

      {showFollowingLabel && (
        <Text
          variant="small"
          fontWeight="semibold"
          color="secondary"
          style={Atoms.px_lg}
        >
          People you follow
        </Text>
      )}

      <View>
        {suggestions.map((suggestion, i) => (
          <Fragment key={suggestion.identity}>
            {i > 0 && (
              <View style={[theme.atoms.box.primary.border, Atoms.border_t]} />
            )}
            <SuggestionRow
              suggestion={suggestion}
              pending={pendingIdentity === suggestion.identity}
              disabled={disabled || !!pendingIdentity}
              onPress={() => onSelect(suggestion.identity)}
            />
          </Fragment>
        ))}
      </View>

      {showEmpty && (
        <Text variant="small" color="muted" style={Atoms.px_lg}>
          {trimmed
            ? 'No matches. Try a full alias (user@domain) or identity id.'
            : 'Not following anyone yet — enter an alias (user@domain) or identity id.'}
        </Text>
      )}
    </View>
  );
}

function SuggestionRow({
  suggestion,
  onPress,
  pending,
  disabled,
}: {
  suggestion: ProfileSuggestion;
  onPress: () => void;
  pending: boolean;
  disabled: boolean;
}) {
  const { theme } = useTheme();

  return (
    <ProfileRow
      identity={suggestion.identity}
      onPress={onPress}
      disabled={disabled}
      // Followed profiles read from cache like every other list; search
      // matches are usually strangers, so fetch their profile to show a name.
      fetchMode={
        suggestion.source === 'following'
          ? FetchMode.OfflineOnly
          : FetchMode.Default
      }
      fallbackName={suggestion.name}
      trailing={
        pending ? (
          <ActivityIndicator
            size="small"
            color={theme.colors.accent}
            accessibilityLabel="Working"
          />
        ) : undefined
      }
    />
  );
}
