jest.mock('@polycentric/react-native-sdk', () => ({
  v2: jest.requireActual('../../../../../../packages/js/js-sdk/src/proto/v2'),
  COLLECTION: jest.requireActual(
    '../../../../../../packages/js/js-sdk/src/constants',
  ).COLLECTION,
}));
jest.mock('@/src/common/query/hooks/useQuery', () => ({}));

// Replaced in each test with the event type the quote should resolve to.
let mockKind: { kind: string | null; isLoading: boolean } = {
  kind: null,
  isLoading: false,
};
const mockUseEventContentKind = jest.fn((_key: unknown) => mockKind);
jest.mock('@/src/common/lib/polycentric-hooks/useEventContentKind', () => ({
  useEventContentKind: (key: unknown) => mockUseEventContentKind(key),
}));

function mockStub(name: string) {
  const react = require('react');
  const { Text } = require('react-native');
  return () => react.createElement(Text, null, name);
}
jest.mock('@/src/features/calendar-events/card/CalendarEventEmbed', () => ({
  CalendarEventEmbed: mockStub('calendar event'),
}));
jest.mock('@/src/features/verifications/claims/ClaimEmbed', () => ({
  ClaimEmbed: mockStub('claim'),
}));
jest.mock('./QuotedPost', () => ({
  QuotedPost: mockStub('post'),
}));
jest.mock('./QuoteUnavailable', () => ({
  QuoteUnavailable: mockStub('unavailable'),
}));

import { COLLECTION, v2 } from '@polycentric/react-native-sdk';
import { render } from '@testing-library/react-native';
import { eventKeyId } from '@/src/common/lib/polycentric-hooks/helpers';
import { PostContentQuote } from './PostContentQuote';

const quoteIdIn = (collection: number) =>
  eventKeyId(
    v2.EventKey.create({ collection, identity: 'alice', sequence: 1n }),
  );

describe('PostContentQuote', () => {
  beforeEach(() => {
    mockKind = { kind: null, isLoading: false };
    mockUseEventContentKind.mockClear();
  });

  it.each([
    ['post', 'post'],
    ['calendar event', 'calendarEvent'],
    ['claim', 'verificationClaim'],
  ])('shows a quoted %s as its own embed', async (embed, kind) => {
    mockKind = { kind, isLoading: false };
    const screen = await render(
      <PostContentQuote quoteId={quoteIdIn(COLLECTION.FEED)} />,
    );
    expect(screen.getByText(embed)).toBeTruthy();
  });

  it('goes by the event content, not the collection it sits in', async () => {
    mockKind = { kind: 'follow', isLoading: false };
    const screen = await render(
      <PostContentQuote quoteId={quoteIdIn(COLLECTION.VERIFICATIONS)} />,
    );
    expect(screen.getByText('unavailable')).toBeTruthy();
  });

  it('shows a post hinted by the feed without waiting for its type', async () => {
    const screen = await render(
      <PostContentQuote
        quoteId={quoteIdIn(COLLECTION.FEED)}
        quotePost={{} as never}
      />,
    );
    expect(screen.getByText('post')).toBeTruthy();
    expect(mockUseEventContentKind).not.toHaveBeenCalled();
  });
});
