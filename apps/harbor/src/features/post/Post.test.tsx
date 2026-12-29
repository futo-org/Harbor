let mockIsWeb = true;
jest.mock('@/src/common/util/platform', () => ({
  get isWeb() {
    return mockIsWeb;
  },
}));

jest.mock('@/src/common/theme/provider', () => ({
  useTheme: () => ({
    theme: {
      atoms: new Proxy({}, { get: () => new Proxy({}, { get: () => ({}) }) }),
    },
  }),
}));
jest.mock('@/src/common/theme/tokens', () => ({
  Atoms: new Proxy({}, { get: () => ({}) }),
  BorderRadius: {},
  typography: { lineHeight: { xs: 16 } },
}));

// Plain RN Texts; the link stand-in exposes its href.
jest.mock('@/src/common/components/Avatar/ProfileAvatar', () => {
  const react = require('react');
  const { View } = require('react-native');
  return {
    ProfileAvatar: (props: object) =>
      react.createElement(View, { ...props, testID: 'avatar' }),
  };
});
let mockAvatarSource: { uri: string } | undefined;
jest.mock('@/src/common/components/Avatar/useProfileAvatarSource', () => ({
  useProfileAvatarSource: () => ({ source: mockAvatarSource }),
}));
jest.mock('expo-image', () => {
  const react = require('react');
  const { View } = require('react-native');
  return {
    Image: (props: object) =>
      react.createElement(View, { ...props, testID: 'backdropImage' }),
  };
});
jest.mock('@/src/common/components/primitives/Text', () => {
  const react = require('react');
  const { Text } = require('react-native');
  return {
    Text: (props: { children?: unknown }) =>
      react.createElement(Text, null, props.children),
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
jest.mock('@/src/common/components/TimeAgo', () => ({ TimeAgo: () => '5m' }));
jest.mock('@/src/common/lib/navigation/eventRoute', () => ({
  eventRoute: () => '/alice-id/post/1',
}));
jest.mock('@/src/common/lib/navigation/useCardLinkPress', () => ({
  useCardLinkPress: () => ({}),
}));
jest.mock('@/src/features/moderation/hooks/useLabelModeration', () => ({
  useLabelModeration: () => ({ hasWarnContent: false, warnLabels: [] }),
}));
jest.mock('./content/PostContent', () => ({ PostContent: () => null }));
jest.mock('./PostAuthor', () => ({ PostAuthor: () => null }));
jest.mock('./PostHeader', () => ({ PostHeader: () => null }));
jest.mock('./PostMenu', () => ({ __esModule: true, default: () => null }));
jest.mock('./toolbar/PostToolbar', () => ({ PostToolbar: () => null }));
jest.mock('@/src/features/moderation/LabelWarnOverlay', () => ({
  LabelWarnOverlay: () => null,
}));
jest.mock('@polycentric/react-native-sdk', () => ({ COLLECTION: { FEED: 1 } }));

import { render } from '@testing-library/react-native';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { Post } from './Post';

const post = { identity: 'alice-id', createdAt: 1 } as unknown as PostData;

beforeEach(() => {
  mockIsWeb = true;
  mockAvatarSource = { uri: 'alice.png' };
});

test('on web, the timestamp links to the post', async () => {
  const screen = await render(<Post post={post} />);

  expect(screen.getByText('5m').props.href).toBe('/alice-id/post/1');
});

test('on native, only the card links to the post', async () => {
  mockIsWeb = false;
  const screen = await render(<Post post={post} />);

  expect(screen.getByText('5m').props.href).toBeUndefined();
});

// The backdrop is hidden from screen readers, and so from queries by default.
const HIDDEN = { includeHiddenElements: true };

test('shows only the avatar beside the post by default', async () => {
  const screen = await render(<Post post={post} />);

  expect(screen.getByTestId('avatar').props.size).toBe('md');
  expect(screen.queryByTestId('backdropImage', HIDDEN)).toBeNull();
});

test('avatarBackdrop shows the avatar behind the post as well as beside it', async () => {
  const screen = await render(<Post post={post} avatarBackdrop />);

  expect(screen.getByTestId('avatar').props.size).toBe('md');
  expect(screen.getByTestId('backdropImage', HIDDEN).props.source).toEqual({
    uri: 'alice.png',
  });
});

test('avatarBackdrop shows nothing behind the post for a profile without a visible avatar', async () => {
  mockAvatarSource = undefined;
  const screen = await render(<Post post={post} avatarBackdrop />);

  expect(screen.queryByTestId('postAvatarBackdrop', HIDDEN)).toBeNull();
});
