import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ListItemGroup } from '@/src/common/components/composites/ListItemGroup';
import { Screen } from '@/src/common/components/layout/Layout';
import { ScreenHeader } from '@/src/common/components/layout/ScreenHeader';
import { LinkButton } from '@/src/common/components/primitives/LinkButton';
import { ListItem } from '@/src/common/components/primitives/ListItem';
import { Text } from '@/src/common/components/primitives/Text';
import { usePageTitle } from '@/src/common/lib/navigation/usePageTitle';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms, Spacing } from '@/src/common/theme/tokens';
import { LEGAL_NOTICES, type LegalNotice } from './legalNotices';

function NoticeGroup({ notice }: { notice: LegalNotice }) {
  return (
    <ListItemGroup label={notice.name}>
      <ListItem pressable={false}>
        <View style={[Atoms.gap_sm, Atoms.pl_xs]}>
          <Text variant="body">{notice.attribution}</Text>
          <View style={[Atoms.flex_row, Atoms.gap_lg]}>
            <LinkButton
              title={notice.name}
              href={notice.url}
              underlineOnHover
            />
            <LinkButton
              title={notice.license}
              href={notice.licenseUrl}
              underlineOnHover
            />
          </View>
          {notice.licenseText ? (
            <Text variant="small" fontWeight="regular" color="secondary">
              {notice.licenseText}
            </Text>
          ) : null}
        </View>
      </ListItem>
    </ListItemGroup>
  );
}

export default function LegalNoticesScreen() {
  usePageTitle('Legal notices');
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Screen>
      <Screen.PrimaryColumn>
        <View style={[Atoms.px_lg, Atoms.flex_1, theme.atoms.box.primary.bg]}>
          <ScreenHeader title="Legal notices" onBack={() => router.back()} />
          <ScrollView
            style={Atoms.flex_1}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              Atoms.gap_xl,
              { paddingBottom: insets.bottom + Spacing['4xl'] },
            ]}
          >
            {LEGAL_NOTICES.map((notice) => (
              <NoticeGroup key={notice.name} notice={notice} />
            ))}
          </ScrollView>
        </View>
      </Screen.PrimaryColumn>
    </Screen>
  );
}
