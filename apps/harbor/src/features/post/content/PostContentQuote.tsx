import { COLLECTION, v2 } from '@polycentric/react-native-sdk';
import { useMemo } from 'react';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { hexToBytes } from '@/src/common/lib/polycentric-hooks/helpers';
import { CalendarEventEmbed } from '@/src/features/calendar-events/card/CalendarEventEmbed';
import { ClaimEmbed } from '@/src/features/verifications/claims/ClaimEmbed';
import { QuotedPost } from './QuotedPost';
import { QuoteUnavailable } from './QuoteUnavailable';

/** Embedded preview of what a post quotes. Rendered inside a parent Post
 *  when its `quoteId` is set. */
export function PostContentQuote({
  quoteId,
  quotePost,
}: {
  quoteId: string;
  /** Quoted post already resolved from the feed's `event_hints`;
   *  when set the fetch is skipped and the box renders immediately. */
  quotePost?: PostData;
}) {
  const eventKey = useMemo(() => {
    try {
      return v2.EventKey.fromBinary(hexToBytes(quoteId));
    } catch {
      return null;
    }
  }, [quoteId]);

  switch (eventKey?.collection) {
    case COLLECTION.FEED:
      return <QuotedPost eventKey={eventKey} quotePost={quotePost} />;

    case COLLECTION.CALENDAR:
      return <CalendarEventEmbed eventKey={eventKey} />;

    case COLLECTION.VERIFICATIONS:
      return <ClaimEmbed eventKey={eventKey} />;

    default:
      return <QuoteUnavailable />;
  }
}
