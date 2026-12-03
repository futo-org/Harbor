jest.mock('@/src/common/theme/provider', () => ({
  useTheme: () => ({
    theme: {
      colors: new Proxy({}, { get: () => '#000' }),
      atoms: {
        box: new Proxy({}, { get: () => new Proxy({}, { get: () => ({}) }) }),
      },
    },
  }),
}));
jest.mock('@/src/common/theme/createThemedStyles', () => ({
  createThemedStyles: () => () => ({}),
}));
jest.mock('@/src/common/theme/tokens', () => ({
  Atoms: new Proxy({}, { get: () => ({}) }),
  Spacing: new Proxy({}, { get: () => 8 }),
  typography: { lineHeight: new Proxy({}, { get: () => 20 }) },
  ZIndex: { raised: 10 },
}));

jest.mock('@/src/common/components/primitives/Text', () => {
  const react = require('react');
  const { Text } = require('react-native');
  return {
    Text: ({ children }: { children?: unknown }) =>
      react.createElement(Text, null, children),
  };
});

jest.mock('@/src/common/components/primitives/InlineLink', () => ({
  InlineLink: ({ children }: { children?: unknown }) => children,
}));

jest.mock('@/src/common/components/layout/Layout', () => {
  const react = require('react');
  const Screen = ({ children }: { children?: unknown }) =>
    react.createElement(react.Fragment, null, children);
  Screen.PrimaryColumn = ({ children }: { children?: unknown }) =>
    react.createElement(react.Fragment, null, children);
  return {
    Screen,
  };
});

jest.mock('@/src/common/components/layout/Topbar', () => {
  const react = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: ({ center }: { center?: unknown }) =>
      react.createElement(View, { testID: 'topbar' }, center),
  };
});

// Renders rows, headers, and footers so list composition is observable.
type ListProps = {
  HeaderComponent?: (() => unknown) | unknown;
  ListHeaderComponent?: unknown;
  ListEmptyComponent?: unknown;
  ListFooterComponent?: unknown;
  data: { identity: string }[];
  renderItem: (info: { item: unknown; index: number }) => unknown;
  onEndReached?: () => void;
};
let mockListProps: ListProps | null = null;
jest.mock('@/src/common/components/List/List', () => {
  const react = require('react');
  const { View } = require('react-native');
  return {
    List: (props: ListProps) => {
      mockListProps = props;
      return react.createElement(
        View,
        null,
        // Mirrors the real `List`, which takes an element or a component.
        typeof props.HeaderComponent === 'function'
          ? props.HeaderComponent()
          : (props.HeaderComponent ?? null),
        props.ListHeaderComponent,
        props.data.length === 0
          ? props.ListEmptyComponent
          : props.data.map((item, index) =>
              react.createElement(
                View,
                { key: item.identity },
                props.renderItem({ item, index }),
              ),
            ),
        props.ListFooterComponent,
      );
    },
  };
});

jest.mock('@/src/common/components/ListEmpty', () => {
  const react = require('react');
  const { Text } = require('react-native');
  return {
    ListEmpty: ({ children }: { children?: unknown }) =>
      react.createElement(Text, null, children),
  };
});

jest.mock('@/src/common/components/tabs/Tabs', () => {
  const react = require('react');
  const { Text, View } = require('react-native');
  const Tabs = ({ children }: { children?: unknown }) =>
    react.createElement(View, null, children);
  Tabs.Tab = ({
    children,
    active,
    onPress,
  }: {
    children: string;
    active?: boolean;
    onPress: () => void;
  }) =>
    react.createElement(
      Text,
      { onPress, accessibilityState: { selected: active } },
      children,
    );
  return {
    Tabs,
  };
});

jest.mock('@/src/common/components/Avatar/ProfileAvatar', () => ({
  ProfileAvatar: () => null,
}));

const mockNavigate = jest.fn();
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  router: {
    navigate: (...args: unknown[]) => mockNavigate(...args),
    replace: (...args: unknown[]) => mockReplace(...args),
  },
  Link: { resolveHref: (href: string) => href },
  useLocalSearchParams: () => ({ identityId: 'profile-id' }),
  useFocusEffect: () => undefined,
  useIsFocused: () => true,
}));

jest.mock('@/src/features/follow/FollowingBadge', () => ({
  __esModule: true,
  FollowingBadge: () => null,
}));

jest.mock('@polycentric/react-native-sdk', () => ({
  FetchMode: { Default: 'd' },
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('@/src/common/lib/polycentric-hooks/helpers', () => ({
  ...jest.requireActual('@/src/common/lib/polycentric-hooks/helpers'),
  shortenIdentityId: (id: string) => `short-${id}`,
}));
jest.mock('@/src/common/util/truncateText', () => ({
  ...jest.requireActual('@/src/common/util/truncateText'),
  truncateText: (name: string) => name,
}));
jest.mock('@/src/common/lib/polycentric-hooks/PolycentricProvider', () => ({
  useCurrentIdentity: () => ({ identityKey: 'me' }),
  useUsername: () => 'Alice',
}));

let mockProfileAlias: string | null = null;
jest.mock('@/src/features/profile/hooks/useProfile', () => ({
  useProfile: () => ({
    name: 'Alice',
    alias: mockProfileAlias,
    isLoading: false,
  }),
}));

jest.mock('./FollowButton', () => {
  const react = require('react');
  const { Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ identity }: { identity: string }) =>
      react.createElement(Text, { testID: `follow-${identity}` }, 'Follow'),
  };
});

const mockLoadMore = jest.fn();
let mockEntries: { identity: string; createdAt: bigint }[] = [];
let mockHasMore = false;
// Both pages are mounted, so only the active one reports entries.
jest.mock('./hooks/useFollowList', () => ({
  useFollowList: (_mode: string, _identityId: unknown, active = true) => ({
    entries: active ? mockEntries : [],
    isLoading: false,
    isRefreshing: false,
    error: null,
    hasMore: active && mockHasMore,
    loadMore: mockLoadMore,
    refresh: jest.fn(),
  }),
}));

import { fireEvent, render } from '@testing-library/react-native';
import * as React from 'react';
import { useAliasResolutionStore } from '@/src/features/profile/alias/useAliasResolutionStore';
import FollowListScreen from './FollowListScreen';

function entry(identity: string) {
  return { identity, createdAt: 0n };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockListProps = null;
  mockEntries = [];
  mockHasMore = false;
  mockProfileAlias = null;
  useAliasResolutionStore.setState({
    identityByAlias: {},
    identityPromiseByAlias: {},
    resolveAlias: jest.fn(),
  });
});

describe('FollowListScreen header', () => {
  it('shows the display name and identity prefix', async () => {
    const screen = await render(<FollowListScreen mode="following" />);

    expect(screen.getByText('Alice')).toBeTruthy();
    expect(screen.getByText(/short-profile-id/)).toBeTruthy();
  });

  it('shows the verified alias instead of the identity prefix', async () => {
    mockProfileAlias = 'alice@domain.com';
    useAliasResolutionStore.setState({
      identityByAlias: { 'alice@domain.com': 'profile-id' },
    });
    const screen = await render(<FollowListScreen mode="following" />);

    expect(screen.getByText('alice@domain.com')).toBeTruthy();
    expect(screen.queryByText(/short-profile-id/)).toBeNull();
  });
});

describe('FollowListScreen tabs', () => {
  it('switches pages in place instead of navigating', async () => {
    const screen = await render(<FollowListScreen mode="following" />);

    await fireEvent.press(screen.getByText('Followers'));

    expect(mockReplace).not.toHaveBeenCalled();
    expect(screen.getByText('No followers yet.')).toBeTruthy();
  });

  it('opens on the page the route asked for', async () => {
    const screen = await render(<FollowListScreen mode="followers" />);

    expect(screen.getByText('No followers yet.')).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});

describe('FollowListScreen rows', () => {
  it('renders a row per identity linking to their profile', async () => {
    mockEntries = [entry('alice-id'), entry('bob-id')];
    const screen = await render(<FollowListScreen mode="followers" />);

    await fireEvent.press(screen.getByText('short-alice-id'));
    expect(mockNavigate).toHaveBeenCalledWith('/alice-id');
    expect(screen.getByTestId('follow-bob-id')).toBeTruthy();
  });

  it('hides the follow button on your own row', async () => {
    mockEntries = [entry('me')];
    const screen = await render(<FollowListScreen mode="followers" />);

    expect(screen.queryByTestId('follow-me')).toBeNull();
  });

  it('shows an empty state per mode', async () => {
    const following = await render(<FollowListScreen mode="following" />);
    expect(following.getByText('Not following anyone yet.')).toBeTruthy();

    const followers = await render(<FollowListScreen mode="followers" />);
    expect(followers.getByText('No followers yet.')).toBeTruthy();
  });
});

describe('FollowListScreen paging', () => {
  it('wires end-reached to loadMore and shows the footer spinner', async () => {
    mockEntries = [entry('alice-id')];
    mockHasMore = true;
    const screen = await render(<FollowListScreen mode="followers" />);

    expect(screen.getByLabelText('Loading more')).toBeTruthy();
    mockListProps!.onEndReached!();
    expect(mockLoadMore).toHaveBeenCalled();
  });

  it('does not page when there is no more data', async () => {
    mockEntries = [entry('alice-id')];
    const screen = await render(<FollowListScreen mode="followers" />);

    expect(screen.queryByLabelText('Loading more')).toBeNull();
    expect(mockListProps!.onEndReached).toBeUndefined();
  });
});
