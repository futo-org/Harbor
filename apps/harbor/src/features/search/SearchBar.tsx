import { router } from 'expo-router';
import Icon from '@/src/common/components/Icon';
import { Text } from '@/src/common/components/primitives/Text';
import { Routes } from '@/src/common/constants/routes';
import { Atoms } from '@/src/common/theme/tokens';
import { SearchField } from './SearchField';

export function SearchBar() {
  return (
    <SearchField
      accessibilityRole="button"
      accessibilityLabel="Search"
      onPress={() => router.navigate(Routes.tabs.explore.search)}
    >
      <Icon name="search" size={16} color="muted" />
      <Text color="muted" style={Atoms.flex_1} numberOfLines={1}>
        Search
      </Text>
    </SearchField>
  );
}
