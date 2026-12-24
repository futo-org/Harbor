let mockIsStoreBuild = true;
jest.mock('@/src/common/util/application', () => ({
  get IS_STORE_BUILD() {
    return mockIsStoreBuild;
  },
}));
jest.mock('@/src/common/theme/provider', () => ({
  useTheme: () => ({ theme: { atoms: { accent: {} } } }),
}));
jest.mock('@/src/common/constants/constants', () => ({
  CONTENT_POLICY_URL: 'https://example.test/content-policy',
  PRIVACY_POLICY_URL: 'https://example.test/privacy-policy',
}));
jest.mock('@/src/common/components/primitives/Text', () => {
  const react = require('react');
  const { Text } = require('react-native');
  return {
    Text: (props: { children?: unknown; testID?: string }) =>
      react.createElement(Text, { testID: props.testID }, props.children),
  };
});
jest.mock('@/src/common/components/primitives/InlineLink', () => {
  const react = require('react');
  const { Text } = require('react-native');
  return {
    InlineLink: (props: { href: string; children?: unknown }) =>
      react.createElement(Text, { href: props.href }, props.children),
  };
});

import { render } from '@testing-library/react-native';
import { TermsAgreement } from './TermsAgreement';

test('store installs see the terms and the policy links', async () => {
  mockIsStoreBuild = true;
  const screen = await render(<TermsAgreement action="Pair" />);

  expect(screen.getByTestId('terms-agreement')).toHaveTextContent(
    /By tapping "Pair", you agree to the Content Policy and Privacy Policy\. The App Store requires zero tolerance for objectionable content and abusive users, so content that breaks the policy is removed from this app\./,
  );
  expect(screen.getByText('Content Policy').props.href).toBe(
    'https://example.test/content-policy',
  );
});

test('other installs see nothing', async () => {
  mockIsStoreBuild = false;
  const screen = await render(<TermsAgreement action="Pair" />);

  expect(screen.queryByTestId('terms-agreement')).toBeNull();
});
