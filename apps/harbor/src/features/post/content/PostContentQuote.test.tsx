jest.mock('@polycentric/react-native-sdk', () => ({
  v2: jest.requireActual('../../../../../../packages/js/js-sdk/src/proto/v2'),
  COLLECTION: jest.requireActual(
    '../../../../../../packages/js/js-sdk/src/constants',
  ).COLLECTION,
}));
jest.mock('@/src/common/query/hooks/useQuery', () => ({}));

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

describe('PostContentQuote', () => {
  it.each([
    ['post', COLLECTION.FEED],
    ['calendar event', COLLECTION.CALENDAR],
    ['claim', COLLECTION.VERIFICATIONS],
  ])('shows a quoted %s as its own embed', async (embed, collection) => {
    const quoteId = eventKeyId(
      v2.EventKey.create({ collection, identity: 'alice', sequence: 1n }),
    );
    const screen = await render(<PostContentQuote quoteId={quoteId} />);
    expect(screen.getByText(embed)).toBeTruthy();
  });
});
