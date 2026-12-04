jest.mock('@/src/common/theme/provider', () => ({
  useTheme: () => ({
    theme: {
      atoms: {
        box: new Proxy({}, { get: () => new Proxy({}, { get: () => ({}) }) }),
      },
    },
  }),
}));
jest.mock('@/src/common/theme/tokens', () => ({
  Atoms: new Proxy({}, { get: () => ({}) }),
  Spacing: new Proxy({}, { get: () => 0 }),
}));

jest.mock('@/src/common/components/layout/Layout', () => {
  const react = require('react');
  const rn = require('react-native');
  const passthrough = ({ children }: { children?: unknown }) =>
    react.createElement(rn.View, null, children);
  const Screen = passthrough as unknown as { PrimaryColumn: unknown };
  Screen.PrimaryColumn = passthrough;
  return {
    Screen,
  };
});
jest.mock('@/src/common/components/layout/ScreenHeader', () => {
  const react = require('react');
  const rn = require('react-native');
  return {
    ScreenHeader: ({ title }: { title: string }) =>
      react.createElement(rn.Text, null, title),
  };
});
jest.mock('@/src/common/components/composites/ListItemGroup', () => {
  const react = require('react');
  const rn = require('react-native');
  return {
    ListItemGroup: ({
      label,
      children,
    }: {
      label: string;
      children?: unknown;
    }) =>
      react.createElement(
        rn.View,
        null,
        react.createElement(rn.Text, null, label),
        children,
      ),
  };
});
jest.mock('@/src/common/components/primitives/ListItem', () => {
  const react = require('react');
  const rn = require('react-native');
  const passthrough = ({ children }: { children?: unknown }) =>
    react.createElement(rn.View, null, children);
  const Screen = passthrough as unknown as { PrimaryColumn: unknown };
  Screen.PrimaryColumn = passthrough;
  return {
    ListItem: passthrough,
  };
});
jest.mock('@/src/common/components/primitives/LinkButton', () => {
  const react = require('react');
  const rn = require('react-native');
  return {
    LinkButton: ({ title }: { title: string }) =>
      react.createElement(rn.Text, null, title),
  };
});
jest.mock('@/src/common/components/primitives/Text', () => {
  const react = require('react');
  const rn = require('react-native');
  return {
    Text: ({ children }: { children?: unknown }) =>
      react.createElement(rn.Text, null, children),
  };
});

jest.mock('@/src/common/lib/navigation/usePageTitle', () => ({
  usePageTitle: () => {},
}));
jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { render } from '@testing-library/react-native';
import LegalNoticesScreen from './LegalNoticesScreen';
import { LEGAL_NOTICES } from './legalNotices';

describe('LegalNoticesScreen', () => {
  it('lists every required attribution', async () => {
    const { getByText, getAllByText } = await render(<LegalNoticesScreen />);
    getByText('Legal notices');
    for (const notice of LEGAL_NOTICES) {
      getAllByText(notice.name);
      getByText(notice.attribution);
    }
  });
});
